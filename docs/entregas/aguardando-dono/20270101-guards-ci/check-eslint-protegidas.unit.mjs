import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALVOS, criarLinter, violacoes } from './check-eslint-protegidas.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('o gate cobre src, edges, scripts e os testes de ponta a ponta', async () => {
  assert.deepEqual(ALVOS, ['src', 'supabase/functions', 'scripts', 'e2e', 'tests']);
  const linter = criarLinter();
  for (const alvo of ALVOS) {
    const resultado = await linter.lintText('export const a: any = 1;\n', {
      filePath: path.join(raiz, alvo, 'prova-do-gate.ts'),
    });
    assert.deepEqual(violacoes(resultado).map((v) => v.regra), ['@typescript-eslint/no-explicit-any'], alvo);
  }
});

test('arquivo que nao parseia reprova em vez de passar sem regra nenhuma', async () => {
  const resultado = await criarLinter().lintText('export const = ;\n', {
    filePath: path.join(raiz, 'supabase/functions/prova-do-gate.ts'),
  });
  assert.equal(violacoes(resultado)[0]?.regra, 'parse');
});

test('o ci.yml chama este gate', () => {
  const ci = fs.readFileSync(path.join(raiz, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /run: node scripts\/ci\/check-eslint-protegidas\.mjs/);
});
