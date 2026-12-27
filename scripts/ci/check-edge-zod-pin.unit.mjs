// Testes do guard da etapa 062. Roda com: node --test scripts/ci
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { check, compareVersions, MIN_VERSION, scan } from './check-edge-zod-pin.mjs';

function arvore(arquivos) {
  const raiz = mkdtempSync(join(tmpdir(), 'zod-pin-'));
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(raiz, nome)), { recursive: true });
    writeFileSync(join(raiz, nome), conteudo);
  }
  return raiz;
}
const PIN = { '_shared/validation.ts': "import { z } from 'https://esm.sh/zod@4.6.6';" };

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

test('toda forma de importar zod no Deno é vista, com ou sem versão', () => {
  const formas = {
    'npm:zod@3.23.8': '3.23.8',
    'npm:zod@^3.23.8': '3.23.8',
    'npm:zod@4.6.6/v4': '4.6.6',
    'npm:zod': '',
    'jsr:@zod/zod@4.0.1': '4.0.1',
    'https://deno.land/x/zod@v3.23.8/mod.ts': '3.23.8',
    'https://esm.sh/v135/zod@3.23.8': '3.23.8',
    'https://esm.sh/zod@3.23.8?target=deno': '3.23.8',
    'https://esm.sh/zod': '',
  };
  for (const [especificador, versao] of Object.entries(formas)) {
    const raiz = arvore({ ...PIN, 'nova/index.ts': `import { z } from "${especificador}";` });
    const achados = scan(raiz).filter((a) => a.arquivo === 'nova/index.ts');
    assert.deepEqual(achados, [{ arquivo: 'nova/index.ts', versao }], especificador);
    assert.ok(check(scan(raiz)).some((v) => v.startsWith('nova/index.ts')), especificador);
  }
});

test('pacote que só começa com zod não é o zod', () => {
  const raiz = arvore({ ...PIN, 'nova/index.ts': "import x from 'npm:zod-to-json-schema@3.0.0';" });
  assert.deepEqual(check(scan(raiz)), []);
});

test('barril que deixa de pinar o zod reprova, em vez de "OK: nenhum"', () => {
  assert.match(check([])[0], /não pina o zod/);
});
