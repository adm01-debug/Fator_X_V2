#!/usr/bin/env node
/**
 * Gate do ESLint em modo catraca.
 *
 * O `--max-warnings 0` do CI conta `f.messages`, e o ESLint entrega as
 * violacoes desativadas por comentario numa lista separada, `suppressedMessages`,
 * que o passo padrao nunca abre. Resultado medido antes desta etapa: 124
 * violacoes suprimidas em `src/`, com o CI verde.
 *
 * Este script soma as duas listas, agrupa por par (regra, arquivo) e compara com
 * `lint-suppressions-baseline.json`. Ele falha quando um par SOBE — nunca por o
 * total subir sozinho, que permitiria trocar uma supressao nova por outra
 * removida sem ninguem ver.
 *
 * Uso:
 *   node scripts/lint-gate.mjs <relatorio-eslint.json>
 *   node scripts/lint-gate.mjs <relatorio-eslint.json> --gravar
 *
 * `--gravar` regrava o baseline a partir do relatorio. So use ao BAIXAR o
 * numero (removendo supressao); subir baseline e o oposto do proposito.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(RAIZ, 'scripts/ci/lint-suppressions-baseline.json');

const [relatorioPath, ...flags] = process.argv.slice(2);
if (!relatorioPath) {
  console.error('uso: node scripts/lint-gate.mjs <relatorio-eslint.json> [--gravar]');
  process.exit(2);
}

/** Reduz cada caminho ao relativo da raiz, com barra normal — o JSON do ESLint
 * traz caminho absoluto, que muda de maquina e de runner. */
function relativo(caminho) {
  return caminho.split(RAIZ).pop().replace(/^[\\/]+/, '').replace(/\\/g, '/');
}

const relatorios = JSON.parse(readFileSync(relatorioPath, 'utf8'));

/** @type {Record<string, Record<string, number>>} regra -> arquivo -> contagem */
const contagem = {};
for (const arquivo of relatorios) {
  const alvo = relativo(arquivo.filePath);
  for (const s of arquivo.suppressedMessages ?? []) {
    contagem[s.ruleId] ??= {};
    contagem[s.ruleId][alvo] = (contagem[s.ruleId][alvo] ?? 0) + 1;
  }
}

const total = Object.values(contagem).reduce(
  (a, porArquivo) => a + Object.values(porArquivo).reduce((b, n) => b + n, 0),
  0,
);

function plano(map) {
  const ordenado = {};
  for (const regra of Object.keys(map).sort()) {
    ordenado[regra] = Object.fromEntries(
      Object.entries(map[regra]).sort(([a], [b]) => a.localeCompare(b)),
    );
  }
  return ordenado;
}

const atual = plano(contagem);

if (flags.includes('--gravar')) {
  // A catraca so desce: gravar sem comparar fazia a supressao nova virar o novo piso.
  const anterior = existsSync(BASELINE) ? (JSON.parse(readFileSync(BASELINE, 'utf8')).regras ?? {}) : null;
  const subiu = Object.entries(atual).flatMap(([regra, porArquivo]) =>
    Object.entries(porArquivo)
      .filter(([arquivo, n]) => anterior && n > (anterior[regra]?.[arquivo] ?? 0))
      .map(([arquivo, n]) => `  ${arquivo}  ${regra}  ${anterior[regra]?.[arquivo] ?? 0} -> ${n}`),
  );
  if (subiu.length > 0) {
    console.error(
      `--gravar recusado: ${subiu.length} par(es) (regra, arquivo) subiriam.\n${subiu.join('\n')}\n\n` +
        'Corrija o codigo. Se a supressao for deliberada, edite o JSON a mao e justifique na PR.',
    );
    process.exit(1);
  }
  writeFileSync(
    BASELINE,
    `${JSON.stringify({ eslint: '9.32.0', comando: 'npx eslint src supabase/functions scripts e2e tests --ext .ts,.tsx -f json', total, regras: atual }, null, 2)}\n`,
  );
  console.log(`baseline gravado: ${total} supressoes em ${Object.keys(atual).length} regras`);
  process.exit(0);
}

if (!existsSync(BASELINE)) {
  console.error(`baseline ausente: ${BASELINE}\nGere com: node scripts/lint-gate.mjs <relatorio> --gravar`);
  process.exit(2);
}

const baseline = JSON.parse(readFileSync(BASELINE, 'utf8')).regras ?? {};
const piora = [];
let melhora = 0;

for (const [regra, porArquivo] of Object.entries(atual)) {
  for (const [arquivo, n] of Object.entries(porArquivo)) {
    const limite = baseline[regra]?.[arquivo] ?? 0;
    if (n > limite) piora.push({ regra, arquivo, n, limite });
  }
}
for (const [regra, porArquivo] of Object.entries(baseline)) {
  for (const [arquivo, n] of Object.entries(porArquivo)) {
    const agora = atual[regra]?.[arquivo] ?? 0;
    if (agora < n) melhora += n - agora;
  }
}

if (piora.length > 0) {
  console.error('Supressoes de lint NOVAS (o baseline nao autoriza):\n');
  for (const p of piora) {
    console.error(`  ${p.arquivo}  ${p.regra}  ${p.limite} -> ${p.n}`);
  }
  console.error(
    `\n${piora.length} par(es) (regra, arquivo) acima do baseline. Corrija o codigo ou,\n` +
      'se a supressao for legitima, justifique na PR e edite o baseline a mao (--gravar so baixa).',
  );
  process.exit(1);
}

console.log(
  `OK — ${total} supressoes, nenhuma acima do baseline` +
    (melhora > 0 ? ` (${melhora} removida(s) desde o baseline: regenere com --gravar)` : ''),
);