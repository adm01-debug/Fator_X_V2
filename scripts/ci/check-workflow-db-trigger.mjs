#!/usr/bin/env node
/**
 * Guarda: workflow que recebe segredo do banco nao pode disparar sozinho num push de branch.
 *
 * MOTIVO (medido em 30/12/2026): o `migrations-deploy.yml` roda em `workflow_dispatch`,
 * entao aceita ser disparado de QUALQUER branch. Nesse dia um APLICAR saiu de um ramo de
 * trabalho e chegou em producao antes da marca de liberacao. A trava de ref dentro do
 * proprio migrations-deploy fecha aquele caso; esta guarda impede a volta do padrao:
 * todo workflow que recebe segredo do banco precisa de gatilho manual (`workflow_dispatch`)
 * e, se aceitar `push`, so pode aceitar `push` da main.
 *
 * Tambem acha os workflows ORFAOS que existem so no GitHub: arquivo apagado da main mas
 * o workflow continua registrado, ativo e executavel por `gh workflow run`. Nao da para
 * ver isso sem a rede, entao a checagem de orfao mora no job `Workflows orfaos`
 * (scripts/ci/listar-workflows-orfaos.mjs) e aqui fica so a regra de texto.
 *
 * Uso: node scripts/ci/check-workflow-db-trigger.mjs [pasta]   (sai 1 se achar violacao)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR_PADRAO = '.github/workflows';
const SEGREDO_BANCO = /secrets\.(SUPABASE_DB_URL|SUPABASE_ACCESS_TOKEN|SUPABASE_SERVICE_ROLE_KEY)/;

/** Remove comentarios de linha para nao confundir citacao em prosa com configuracao. */
export function semComentarios(fonte) {
  return fonte
    .split(/\r?\n/u)
    .filter((linha) => !linha.trimStart().startsWith('#'))
    .join('\n');
}

/** Texto do gatilho `push:` dentro da secao `on:`; null quando o workflow nao aceita push. */
export function gatilhoPush(fonte) {
  const linhas = semComentarios(fonte).split('\n');
  const i = linhas.findIndex((l) => /^on:/.test(l));
  if (i < 0) return null;

  const corpo = [];
  if (!/^on:\s*$/.test(linhas[i])) corpo.push(linhas[i].replace(/^on:\s*/, ''));
  for (let j = i + 1; j < linhas.length && !/^\S/.test(linhas[j]); j += 1) corpo.push(linhas[j]);

  // `push` e chave de nivel 2 na secao `on:`. Indentacao maior pertence ao workflow_dispatch.
  const k = corpo.findIndex((l) => /^ {0,2}push:/.test(l));
  if (k < 0) return null;

  const resto = corpo[k].replace(/^\s*push:\s*/, '');
  const filhos = [];
  for (let j = k + 1; j < corpo.length && (/^ {3,}\S/.test(corpo[j]) || corpo[j].trim() === ''); j += 1) {
    filhos.push(corpo[j]);
  }
  return [resto, ...filhos].filter(Boolean).join('\n');
}

/** `push` so da main: lista inline `[main]` ou bloco com o unico item `- main`. */
export function pushSoDaMain(push) {
  if (!push || !/branches:/.test(push) || /branches-ignore/.test(push)) return false;
  const inline = /branches:\s*\[([^\]]*)\]/.exec(push);
  if (inline) {
    const itens = inline[1].split(',').map((x) => x.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    return itens.length === 1 && itens[0] === 'main';
  }
  const itens = (push.match(/^\s*-\s*\S+/gm) ?? []).map((x) => x.replace(/^\s*-\s*/, '').replace(/^['"]|['"]$/g, ''));
  return itens.length === 1 && itens[0] === 'main';
}

/** Devolve a lista de violacoes de UM arquivo (vazia quando esta certo). */
export function violacoes(fonte) {
  const texto = semComentarios(fonte);
  if (!SEGREDO_BANCO.test(texto)) return [];

  const achados = [];
  const soGatilhos = texto.split('\njobs:')[0];
  if (!/workflow_dispatch/.test(soGatilhos)) {
    achados.push('usa segredo do banco e nao tem workflow_dispatch (so manual)');
  }

  const push = gatilhoPush(fonte);
  if (push === null) return achados;
  if (push === '') {
    achados.push('usa segredo do banco e aceita push de qualquer branch');
    return achados;
  }
  if (!pushSoDaMain(push)) {
    achados.push(`usa segredo do banco e aceita push fora da main (${push.replace(/\s+/g, ' ').slice(0, 80)})`);
  }
  return achados;
}

/** Varre a pasta e devolve `{ arquivo, motivo }` de cada violacao. */
export function varrer(dir = DIR_PADRAO) {
  const saida = [];
  let lidos = 0;
  for (const arquivo of readdirSync(dir)) {
    if (!arquivo.endsWith('.yml') && !arquivo.endsWith('.yaml')) continue;
    lidos += 1;
    const fonte = readFileSync(join(dir, arquivo), 'utf8');
    for (const motivo of violacoes(fonte)) saida.push({ arquivo, motivo });
  }
  return { violacoes: saida, lidos };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { violacoes: achadas, lidos } = varrer(process.argv[2] ?? DIR_PADRAO);
  if (achadas.length) {
    console.error('Workflow com acesso ao banco pode disparar fora da main:');
    for (const { arquivo, motivo } of achadas) console.error(`  ${arquivo}: ${motivo}`);
    process.exit(1);
  }
  console.log(`nenhum workflow com acesso ao banco dispara sozinho fora da main (${lidos} arquivos conferidos)`);
}