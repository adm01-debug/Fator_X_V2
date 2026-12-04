import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALVO, INJETADO, SPEC, conferirConfiguracao } from './check-e2e-can-fail.mjs';

const configOk = `export default defineConfig({ retries: process.env.CI ? 2 : 0 });`;
const specOk = `test('x', async ({ page }) => {\n  ${ALVO}\n});`;

test('configuração sadia passa', () => {
  assert.deepEqual(conferirConfiguracao(configOk, specOk), []);
});

test('spec sem a asserção-alvo reprova: o guard ficaria cego', () => {
  const problemas = conferirConfiguracao(configOk, 'test("x", () => {});');
  assert.equal(problemas.length, 1);
  assert.match(problemas[0], /asserção-alvo/);
});

test('retry fixo reprova: a falha injetada passaria na retentativa', () => {
  const problemas = conferirConfiguracao(
    'export default defineConfig({ retries: 2 });',
    specOk,
  );
  assert.ok(problemas.some((p) => /retries: 2/.test(p)));
});

test('retry condicional ao CI não reprova', () => {
  // O CI roda com --retries=0 explícito, então a expressão condicional é segura.
  assert.deepEqual(conferirConfiguracao(configOk, specOk), []);
});

test('passWithNoTests reprova', () => {
  const problemas = conferirConfiguracao(
    'export default defineConfig({ passWithNoTests: true });',
    specOk,
  );
  assert.ok(problemas.some((p) => /passWithNoTests/.test(p)));
});

test('a asserção injetada é diferente da original', () => {
  assert.notEqual(ALVO, INJETADO);
  assert.ok(INJETADO.includes('etapa-109'));
});

test('o spec alvo é navigation.spec.ts', () => {
  assert.equal(SPEC, 'e2e/navigation.spec.ts');
});
