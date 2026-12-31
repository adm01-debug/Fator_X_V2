// Testes do guard da etapa 062. Roda com: node --test scripts/ci
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, compareVersions, scan, MIN_VERSION } from './check-edge-zod-pin.mjs';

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

test('scan acha o zod em qualquer origem, não só no esm.sh', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zod-pin-'));
  try {
    mkdirSync(join(dir, 'slack'));
    writeFileSync(
      join(dir, 'slack', 'index.ts'),
      [
        "import { z } from 'npm:zod@3.23.8';",
        'import { z as a } from "https://deno.land/x/zod@v3.22.4/mod.ts";',
        "const b = await import('zod');",
        "export { z as c } from 'https://cdn.jsdelivr.net/npm/zod@3/+esm';",
        "import x from 'https://esm.sh/zod-to-json-schema@3.0.0';",
        '// comentário citando o zod por `npm:` não é import',
      ].join('\n'),
    );
    const achados = scan(dir);
    assert.deepEqual(
      achados.map((a) => a.versao),
      ['3.23.8', '3.22.4', '', '3'],
    );
    assert.ok(achados.every((a) => a.arquivo === 'slack/index.ts'));
    assert.ok(check(achados).some((m) => m.includes('GHSA-mrhx-c7xc-m3w5')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compareVersions ordena numericamente', () => {
  assert.ok(compareVersions('4.6.6', MIN_VERSION.join('.')) === 0);
  assert.ok(compareVersions('4.10.0', '4.6.6') > 0);
  assert.ok(compareVersions('3.23.8', '4.6.6') < 0);
});
