#!/usr/bin/env node
// Ratchet: o número de `as unknown as` em `src/` (fora de teste) só pode descer. O cast duplo desliga
// a checagem de tipos no ponto em que é usado; o gate de `no-explicit-any` não o enxerga.
//
// Quem roda no CI é o caso "repositório real" de `unsafe-cast-ratchet.unit.mjs` (guards.yml).
//
// Uso: node scripts/ci/unsafe-cast-ratchet.mjs [--update-baseline]
//      node scripts/ci/unsafe-cast-ratchet.mjs [--root <dir>] [--baseline <path>]

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { listSourceFiles, stripComments } from './math-random-ratchet.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASELINE = path.join(AQUI, 'unsafe-cast-baseline.json');
const DEFAULT_ROOT = path.join(AQUI, '..', '..');

const CAST = /\bas\s+unknown\s+as\b/gu;
const TESTE = /^src\/test\/|\.(test|spec)\.(tsx?|jsx?)$/u;

export function contar(root) {
  let total = 0;
  for (const arquivo of listSourceFiles(root)) {
    const rel = path.relative(root, arquivo).split(path.sep).join('/');
    if (TESTE.test(rel)) continue;
    total += stripComments(readFileSync(arquivo, 'utf8')).match(CAST)?.length ?? 0;
  }
  return total;
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      root: { type: 'string', default: DEFAULT_ROOT },
      baseline: { type: 'string', default: DEFAULT_BASELINE },
      'update-baseline': { type: 'boolean', default: false },
    },
  });
  const total = contar(path.resolve(values.root));

  if (values['update-baseline']) {
    writeFileSync(values.baseline, `${JSON.stringify({ baseline: total }, null, 2)}\n`);
    console.log(`Baseline atualizado: ${total} em ${values.baseline}`);
    return 0;
  }

  // Sem baseline o teto é zero: apagar o arquivo não pode afrouxar a catraca.
  const teto = existsSync(values.baseline)
    ? JSON.parse(readFileSync(values.baseline, 'utf8')).baseline
    : 0;
  console.log(`"as unknown as" em src/ fora de teste: ${total} (baseline: ${teto})`);

  if (total > teto) {
    console.error(
      `\nERROR: ${total - teto} cast(s) duplo(s) novo(s). Tipe o valor (schema Zod, type guard ou o ` +
        'tipo gerado do banco) em vez de forçar. Veja onde com: git diff origin/main -- src',
    );
    return 1;
  }
  if (total < teto) console.log(`Aperte a catraca: --update-baseline grava ${total}.`);
  return 0;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}
