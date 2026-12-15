#!/usr/bin/env node
/**
 * importar-material-de-vendas.mjs — carrega o material comercial na base de
 * conhecimento do agente do Fator X.
 *
 * Por que um script e não uma migration: o material (TECNICAS-DE-VENDAS-PROMO.md)
 * traz alçada de desconto, margem e política comercial. Este repositório é
 * público — o conteúdo nunca entra nele. A migration 20261215050000 cria a base
 * `promo-vendas`, as coleções e as regras fixas do agente; este script carrega
 * o texto, lendo o arquivo do disco do coordenador.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/importar-material-de-vendas.mjs --arquivo <caminho.md>
 *
 *   --aplicar   grava de verdade (sem a flag, só mostra o plano — dry-run)
 *   --agente    nome ou uuid do agente que recebe a base (default: procura
 *               "assistente comercial"/"vendedor")
 *   --colecao   coleção de destino (default: tecnica-de-vendas)
 *   --secao     carrega só a seção cujo título casa com o texto (regex)
 *
 * O documento é quebrado por `## ` (uma seção = um documento), e cada seção
 * vira um documento com status `processing`; o `rag-ingest` gera os chunks e
 * marca `indexed` quando todos têm vetor.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const argv = process.argv.slice(2);
const flag = (nome, padrao = null) => {
  const i = argv.indexOf(`--${nome}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : padrao;
};
const tem = (nome) => argv.includes(`--${nome}`);

const arquivo = flag('arquivo');
const aplicar = tem('aplicar');
const colecaoNome = flag('colecao', 'tecnica-de-vendas');
const agenteRef = flag('agente', null);
const secaoFiltro = flag('secao', null);
const CHUNK = 1200;
const OVERLAP = 150;

if (!arquivo) {
  console.error('uso: node scripts/importar-material-de-vendas.mjs --arquivo <caminho.md> [--aplicar]');
  process.exit(2);
}
const caminho = resolve(arquivo);
if (!existsSync(caminho)) {
  console.error(`arquivo não encontrado: ${caminho}`);
  process.exit(2);
}

const bruto = readFileSync(caminho, 'utf8');
const linhas = bruto.split(/\r?\n/);

// Quebra por "## " preservando o título no corpo do documento.
const secoes = [];
let atual = { titulo: 'Introdução', corpo: [] };
for (const linha of linhas) {
  const m = /^##\s+(.+)$/.exec(linha);
  if (m) {
    if (atual.corpo.join('\n').trim()) secoes.push(atual);
    atual = { titulo: m[1].trim(), corpo: [linha] };
  } else {
    atual.corpo.push(linha);
  }
}
if (atual.corpo.join('\n').trim()) secoes.push(atual);

// Seções que descrevem o próprio material ou o processo de validação não
// ensinam nada ao assistente e só gastam contexto: ficam fora.
const RUIDO = /^(introdu[çc][ãa]o|como ler as marca[çc][õo]es|\d+\.\s*fontes|\d+\.\s*refer[êe]ncias)/i;

// A seção 11 é a lista de pontos que o dono ainda vai confirmar: ela não vira
// material do agente (responderia com número não confirmado). O que ela
// determina, o assistente já obedece pela regra fixa RC-07 da migration
// 20261215050000.
const PENDENTE = /^11\./;

const selecionadas = secaoFiltro
  ? secoes.filter((s) => new RegExp(secaoFiltro, 'i').test(s.titulo))
  : secoes.filter((s) => !RUIDO.test(s.titulo) && !PENDENTE.test(s.titulo));

const plano = selecionadas
  .map((s) => ({
    titulo: s.titulo,
    conteudo: s.corpo.join('\n').trim(),
  }))
  .filter((d) => d.conteudo.length > 40);

console.log(`arquivo: ${basename(caminho)}`);
console.log(`seções no arquivo: ${secoes.length} | a carregar: ${plano.length}`);
for (const d of plano) {
  console.log(`  · ${d.titulo.slice(0, 80)} (${d.conteudo.length} chars)`);
}

if (!aplicar) {
  console.log('\nDRY-RUN — nada foi gravado. Repita com --aplicar para carregar.');
  process.exit(0);
}

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !chave) {
  console.error('faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente');
  process.exit(2);
}

const admin = createClient(url, chave, { auth: { persistSession: false } });

const { data: base, error: erroBase } = await admin
  .from('knowledge_bases')
  .select('id, workspace_id')
  .eq('name', 'promo-vendas')
  .maybeSingle();
if (erroBase) throw erroBase;
if (!base) {
  console.error('base "promo-vendas" não existe: rode a migration 20261215050000 primeiro');
  process.exit(3);
}

const { data: col, error: erroCol } = await admin
  .from('collections')
  .select('id, name')
  .eq('knowledge_base_id', base.id)
  .eq('name', colecaoNome)
  .maybeSingle();
if (erroCol) throw erroCol;
if (!col) {
  console.error(`coleção "${colecaoNome}" não existe em promo-vendas`);
  process.exit(3);
}

let carregados = 0;
for (const doc of plano) {
  // Idempotente: o mesmo título na mesma coleção é a mesma seção.
  const { data: existente } = await admin
    .from('documents')
    .select('id')
    .eq('collection_id', col.id)
    .eq('title', doc.titulo)
    .maybeSingle();

  let documentId = existente?.id ?? null;
  if (!documentId) {
    const { data: criado, error: erroDoc } = await admin
      .from('documents')
      .insert({
        collection_id: col.id,
        title: doc.titulo,
        source_type: 'text',
        mime_type: 'text/markdown',
        size_bytes: Buffer.byteLength(doc.conteudo, 'utf8'),
        status: 'processing',
        metadata: { origem: 'TECNICAS-DE-VENDAS-PROMO.md', versao: '1', data: '2026-12-14' },
      })
      .select('id')
      .single();
    if (erroDoc) throw erroDoc;
    documentId = criado.id;
  }

  const resp = await fetch(`${url}/functions/v1/rag-ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${chave}`,
      apikey: chave,
    },
    body: JSON.stringify({
      document_id: documentId,
      content: doc.conteudo,
      chunk_size: CHUNK,
      chunk_overlap: OVERLAP,
    }),
  });
  const texto = await resp.text();
  if (!resp.ok) {
    console.error(`  ✗ ${doc.titulo}: ${resp.status} ${texto.slice(0, 200)}`);
    continue;
  }
  carregados += 1;
  console.log(`  ✓ ${doc.titulo} → documento ${documentId}`);
}

console.log(`\n${carregados}/${plano.length} seções carregadas na coleção "${colecaoNome}".`);

// Liga a base ao agente, se ele ainda não estiver ligado.
if (agenteRef) {
  const ehUuid = /^[0-9a-f-]{36}$/i.test(agenteRef);
  const consulta = admin.from('agents').select('id, name, knowledge_base_ids').limit(1);
  const { data: agentes } = ehUuid
    ? await consulta.eq('id', agenteRef)
    : await consulta.eq('name', agenteRef);
  const agente = agentes?.[0];
  if (!agente) {
    console.error(`agente "${agenteRef}" não encontrado`);
    process.exit(4);
  }
  const atuais = agente.knowledge_base_ids ?? [];
  if (!atuais.includes(base.id)) {
    const { error } = await admin
      .from('agents')
      .update({ knowledge_base_ids: [...atuais, base.id] })
      .eq('id', agente.id);
    if (error) throw error;
    console.log(`base ligada ao agente "${agente.name}".`);
  } else {
    console.log(`agente "${agente.name}" já está ligado à base.`);
  }
}
