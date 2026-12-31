#!/usr/bin/env node
/**
 * Gate de tolerancia zero da CI (job Lint & Typecheck): as regras protegidas valem em todo o
 * TypeScript do repo, nao so em src/. Qualquer violacao reprova.
 *
 *   node scripts/ci/check-eslint-protegidas.mjs
 *
 * Grava eslint-report.json (anexado ao run quando o job falha).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ESLint } from 'eslint';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const ALVOS = ['src', 'supabase/functions', 'scripts', 'e2e', 'tests'];

export const REGRAS_PROTEGIDAS = [
  '@typescript-eslint/no-explicit-any',
  'nexus-design/no-hardcoded-colors',
  'nexus-design/no-adhoc-typography',
  'nexus-design/no-adhoc-shadows',
];

export function criarLinter() {
  return new ESLint({
    cwd: RAIZ,
    overrideConfig: {
      files: ['**/*.{ts,tsx}'],
      rules: Object.fromEntries(REGRAS_PROTEGIDAS.map((regra) => [regra, 'error'])),
    },
    errorOnUnmatchedPattern: false,
  });
}

/** Erro fatal conta: arquivo que nao foi lido pelo parser nao passou por regra nenhuma. */
export function violacoes(resultados) {
  return resultados.flatMap((arquivo) => arquivo.messages
    .filter((m) => m.fatal || REGRAS_PROTEGIDAS.includes(m.ruleId))
    .map((m) => ({ arquivo: arquivo.filePath, linha: m.line, regra: m.ruleId ?? 'parse', msg: m.message })));
}

async function main() {
  const resultados = await criarLinter().lintFiles(ALVOS);
  fs.writeFileSync(path.join(RAIZ, 'eslint-report.json'), JSON.stringify(resultados));
  const achadas = violacoes(resultados);
  if (achadas.length) {
    console.error(`❌ ${achadas.length} violação(ões) das regras protegidas detectada(s):`);
    for (const v of achadas.slice(0, 50)) console.error(`  ${v.regra} — ${v.arquivo}:${v.linha} — ${v.msg}`);
    if (achadas.length > 50) console.error(`  … +${achadas.length - 50} outras`);
    process.exit(1);
  }
  console.log(`✅ Nenhuma violação de nexus-design ou no-explicit-any em ${ALVOS.join(', ')}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`ERRO: ${error.message}`);
    process.exit(2);
  });
}
