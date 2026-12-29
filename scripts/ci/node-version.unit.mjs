// A versão de Node do trabalho local (`.nvmrc`) é a mesma que o CI usa para lint, testes e build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ler = (rel) => readFileSync(join(RAIZ, rel), 'utf8');

test('.nvmrc acompanha o node-version de ci.yml e guards.yml', () => {
  const nvmrc = ler('.nvmrc').trim();
  for (const workflow of ['ci.yml', 'guards.yml']) {
    const versoes = [...ler(`.github/workflows/${workflow}`).matchAll(/node-version:\s*['"]?(\d+)/g)]
      .map((m) => m[1]);
    assert.ok(versoes.length > 0, `${workflow} sem node-version`);
    assert.deepEqual([...new Set(versoes)], [nvmrc], `${workflow} diverge do .nvmrc`);
  }
});
