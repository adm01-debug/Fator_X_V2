// Testes do guard da etapa 062. Roda com: node --test scripts/ci
import test from 'node:test';
import assert from 'node:assert/strict';
import { check, compareVersions, MIN_VERSION } from './check-edge-zod-pin.mjs';

const ok = [{ arquivo: '_shared/validation.ts', versao: '4.6.6' }];

test('pin único no barril e acima do mínimo não gera violação', () => {
  assert.deepEqual(check(ok), []);
});

test('import direto de zod numa edge é violação', () => {
  const v = check([...ok, { arquivo: 'rag-ingest/index.ts', versao: '4.6.6' }]);
  assert.equal(v.length, 1);
  assert.match(v[0], /rag-ingest\/index\.ts/);
});

test('versão abaixo da faixa corrigida é violação mesmo no barril', () => {
  const v = check([{ arquivo: '_shared/validation.ts', versao: '3.23.8' }]);
  assert.ok(v.some((m) => m.includes('GHSA-mrhx-c7xc-m3w5')));
});

test('duas versões pinadas é violação', () => {
  const v = check([
    { arquivo: '_shared/validation.ts', versao: '4.6.6' },
    { arquivo: '_shared/contracts.ts', versao: '4.7.0' },
  ]);
  assert.ok(v.some((m) => m.includes('mais de uma versão')));
});

test('compareVersions ordena numericamente', () => {
  assert.ok(compareVersions('4.6.6', MIN_VERSION.join('.')) === 0);
  assert.ok(compareVersions('4.10.0', '4.6.6') > 0);
  assert.ok(compareVersions('3.23.8', '4.6.6') < 0);
});
