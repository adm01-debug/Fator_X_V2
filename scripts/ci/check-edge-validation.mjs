#!/usr/bin/env node
// Guard de contrato das edge functions: nenhum endpoint que lê corpo pode ficar
// sem schema, e o número de edges fora do envelope 422 canônico só pode cair.
//
// Por que existe (medido em 25/12/2026 sobre as 89 functions de
// `supabase/functions/`, auditando `index.ts` uma por uma):
//   - 52 devolviam 400 em payload inválido, não 422;
//   - só 3 liam `x-api-version` (llm-gateway, webhook-receiver, whatsapp-webhook);
//   - 1 (`rag-embed-backfill`) não tinha schema nenhum: `document_id` saía do
//     corpo por type-cast e ia direto para `.eq()`, sem checar formato uuid;
//   - 49 montavam a resposta de erro à mão, cada uma com um shape.
// O teste vivo (`_shared/edge-contract_test.ts`) não pegava nada disso: ele bate
// em produção e toda edge pública responde 401/404/405 antes do Zod.
//
// Dois portões, de severidade diferente:
//   1. BLOQUEIO: edge que lê corpo sem schema Zod algum. Não tem baseline —
//      é a regra "nenhum endpoint fica sem validação".
//   2. CATRACA: edge que lê corpo e não devolve o 422 canônico. Tem baseline em
//      `check-edge-validation-baseline.json`, porque migrar as 89 de uma vez
//      seria um diff impossível de revisar. O número pode cair, nunca subir.
//
// Uso:
//   node scripts/ci/check-edge-validation.mjs            # falha se piorar
//   node scripts/ci/check-edge-validation.mjs --relatorio # lista a situação
//   node scripts/ci/check-edge-validation.mjs --atualizar-baseline

import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = dirname(fileURLToPath(import.meta.url));
export const FUNCTIONS_DIR = join(RAIZ, '..', '..', 'supabase', 'functions');
export const BASELINE_PATH = join(RAIZ, 'check-edge-validation-baseline.json');

/** Chamadas que leem o corpo da requisição. */
const LE_CORPO = [
  /\bparseBody\s*\(/,
  // Com `.clone()` no meio, em `.arrayBuffer()`/`.blob()` ou pelo stream (`req.body`): sem estas
  // formas a edge nem era classificada como leitora de corpo e escapava dos dois portões.
  /\breq(?:uest)?\s*(?:\.\s*clone\s*\(\s*\)\s*)?\.\s*(?:json|text|formData|arrayBuffer|blob|bytes)\s*\(/,
  /\breq(?:uest)?\s*\.\s*body\b/,
  /\bgetRawBody\s*\(/,
  /\blerPostAssinado\s*\(/,
  // `verifySlackSignature` lê o corpo cru e o devolve em `verification.body`.
  /\bverifySlackSignature\s*\(/,
];

/** Validação pelo helper: lê o corpo e aplica o contrato na mesma chamada. */
const PARSE_BODY = /\bparseBody\s*\(/;

/** Marcas do envelope 422 canônico de `_shared/cors.ts`. */
const ENVELOPE_CANONICO = [
  /\bparseBody\s*\(/,
  /\bvalidationErrorResponse\s*\(/,
  /\bbuildValidationErrorBody\s*\(/,
];

/**
 * Edges cujo corpo é lido por um helper compartilhado que já aplica o contrato.
 * Chave = função, valor = onde a validação de fato mora. Serve para o guard não
 * cobrar schema dentro de um `index.ts` que é só a fiação.
 */
export const VALIDACAO_DELEGADA = {
  'eventos-inbox': '_shared/promo-tarefas/eventos.ts (lerEnvelope + EventosInboxContracts)',
};

/**
 * Edges cujo CORPO de erro é ditado por um protocolo de fio, não pela nossa convenção.
 * Elas validam com contrato versionado como todas as outras; o que muda é o envelope,
 * que o cliente desserializa por um campo próprio. Trocar quebraria o protocolo.
 * Chave = função, valor = o protocolo e o campo que o cliente lê.
 */
export const PROTOCOLO_PROPRIO = {
  'datahub-mcp-server': 'JSON-RPC 2.0 — o cliente MCP lê error.code (-32600), não code/fields',
};

/**
 * Tira comentários de linha e de bloco antes de casar. Sem isso o guard lê texto
 * cru: um `// TODO: migrar para parseBody(req, Contracts)` acima de um
 * `await req.json()` sem validação passava nos dois portões — medido.
 * Aproximação deliberada: não entende `//` dentro de string literal, o que no
 * pior caso esconde código real e vira BLOQUEIO, nunca um passe indevido.
 */
export function semComentarios(texto) {
  return texto.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function casa(texto, padroes) {
  return padroes.some((re) => re.test(texto));
}

/** Nomes que carregam o corpo da requisição, seguindo as atribuições (`raw` → `JSON.parse(raw)`). */
function variaveisDoCorpo(texto) {
  const nomes = new Set();
  const atribuicoes = [
    ...texto.matchAll(/(\w+|\{[^{}]*\}|\[[^[\]]*\])\s*(?::[^=;(){}]+)?=(?![=>])\s*([^;]*);/g),
  ].map((m) => ({ alvos: m[1].match(/\w+/g) ?? [], valor: m[2] }));
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const { alvos, valor } of atribuicoes) {
      if (alvos.every((a) => nomes.has(a))) continue;
      const vemDoCorpo =
        casa(valor, LE_CORPO) || [...nomes].some((n) => new RegExp(`\\b${n}\\b`).test(valor));
      if (!vemDoCorpo) continue;
      for (const a of alvos) nomes.add(a);
      mudou = true;
    }
  }
  return nomes;
}

/**
 * O schema é aplicado AO CORPO? `parseBody(…)`, ou `.safeParse(x)`/`.parse(x)` de schema com `x`
 * vindo da requisição. Um `z.object` solto no arquivo não prova nada: pode validar só a resposta.
 */
export function validaOCorpo(texto) {
  if (PARSE_BODY.test(texto)) return true;
  const nomes = variaveisDoCorpo(texto);
  for (const m of texto.matchAll(/(\w+)\s*\.\s*(?:safeParse|parse)(?:Async)?\s*\(([^;]*)/g)) {
    if (m[1] === 'JSON') continue;
    if (casa(m[2], LE_CORPO)) return true;
    const argumento = m[2].split(')')[0];
    if ([...nomes].some((n) => new RegExp(`\\b${n}\\b`).test(argumento))) return true;
  }
  return false;
}

/** Classifica cada `supabase/functions/<fn>/index.ts`. */
export function scan(dir = FUNCTIONS_DIR) {
  const resultado = [];
  for (const nome of readdirSync(dir).sort()) {
    if (nome.startsWith('_')) continue;
    const pasta = join(dir, nome);
    if (!statSync(pasta).isDirectory()) continue;
    const index = join(pasta, 'index.ts');
    if (!existsSync(index)) continue;

    const texto = semComentarios(readFileSync(index, 'utf8'));
    const delegada = Object.prototype.hasOwnProperty.call(VALIDACAO_DELEGADA, nome);
    const protocolo = Object.prototype.hasOwnProperty.call(PROTOCOLO_PROPRIO, nome);
    const leCorpo = casa(texto, LE_CORPO) || delegada;
    const temSchema = validaOCorpo(texto) || delegada;
    const canonico = casa(texto, ENVELOPE_CANONICO) || delegada || protocolo;
    const versionado = /x-api-version/.test(texto) || /Contracts\b/.test(texto) || delegada;

    resultado.push({ nome, leCorpo, temSchema, canonico, versionado, delegada });
  }
  return resultado;
}

/** Edges que leem corpo e não têm schema nenhum — bloqueio duro. */
export function semSchema(funcoes) {
  return funcoes.filter((f) => f.leCorpo && !f.temSchema).map((f) => f.nome);
}

/** Edges que leem corpo e não falam o 422 canônico — vão para a catraca. */
export function foraDoContrato(funcoes) {
  return funcoes.filter((f) => f.leCorpo && f.temSchema && !f.canonico).map((f) => f.nome);
}

export function lerBaseline(caminho = BASELINE_PATH) {
  if (!existsSync(caminho)) return { fora_do_contrato: Number.POSITIVE_INFINITY };
  return JSON.parse(readFileSync(caminho, 'utf8'));
}

export function avaliar(funcoes, baseline) {
  const bloqueios = semSchema(funcoes);
  const fora = foraDoContrato(funcoes);
  const teto = baseline.fora_do_contrato ?? Number.POSITIVE_INFINITY;
  return {
    bloqueios,
    fora,
    teto,
    regrediu: fora.length > teto,
    melhorou: fora.length < teto,
    total: funcoes.length,
  };
}

function relatorio(funcoes) {
  const lecorpo = funcoes.filter((f) => f.leCorpo);
  console.log(`Edge functions: ${funcoes.length} (leem corpo: ${lecorpo.length})`);
  console.log(`  com envelope 422 canônico: ${lecorpo.filter((f) => f.canonico).length}`);
  console.log(`  fora do contrato:          ${foraDoContrato(funcoes).length}`);
  console.log(`  sem schema nenhum:         ${semSchema(funcoes).length}`);
  console.log(`  com contrato versionado:   ${funcoes.filter((f) => f.versionado).length}`);
  const fora = foraDoContrato(funcoes);
  if (fora.length) console.log(`\nFora do contrato:\n  ${fora.join('\n  ')}`);
}

function main() {
  const args = process.argv.slice(2);
  const funcoes = scan();

  if (args.includes('--relatorio')) {
    relatorio(funcoes);
    return;
  }

  if (args.includes('--atualizar-baseline')) {
    const atual = foraDoContrato(funcoes).length;
    const teto = lerBaseline().fora_do_contrato ?? Number.POSITIVE_INFINITY;
    // A catraca só desce: gravar sem comparar deixava `--atualizar-baseline`
    // SUBIR o teto em silêncio e fazer a regressão virar o novo piso, que é
    // exatamente o que o arquivo promete impedir.
    if (atual > teto) {
      console.error(
        `ERRO: baseline não sobe. Guardado: ${teto}. Atual: ${atual}.\n` +
          'Migre a(s) edge(s) nova(s) para `parseBody`/`validationErrorResponse` ' +
          'em vez de subir o teto. Se o aumento for deliberado, edite o JSON à mão ' +
          `(${BASELINE_PATH}) e justifique na PR.`,
      );
      process.exit(1);
    }
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ fora_do_contrato: atual }, null, 2)}\n`);
    console.log(`baseline atualizado: fora_do_contrato = ${atual} (era ${teto})`);
    return;
  }

  const r = avaliar(funcoes, lerBaseline());
  let falhou = false;

  if (r.bloqueios.length) {
    falhou = true;
    console.error(
      `ERRO: ${r.bloqueios.length} edge(s) leem o corpo da requisição sem nenhum schema Zod:\n  ${r.bloqueios.join('\n  ')}\n` +
        'Use `parseBody(req, <Contracts>, { defaultVersion: "v1" })` de `_shared/mod.ts`.',
    );
  }

  if (r.regrediu) {
    falhou = true;
    console.error(
      `ERRO: ${r.fora.length} edge(s) fora do envelope 422 canônico (teto: ${r.teto}).\n` +
        'A catraca só desce. Migre a edge nova para `parseBody` ou `validationErrorResponse`.',
    );
  }

  if (falhou) process.exit(1);

  console.log(
    `ok: ${r.total} edges, ${r.fora.length} fora do contrato (teto ${r.teto})${
      r.melhorou ? ' — baixou; rode --atualizar-baseline para travar o novo piso' : ''
    }`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
