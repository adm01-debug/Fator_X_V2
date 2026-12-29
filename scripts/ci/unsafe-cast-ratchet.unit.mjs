import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'unsafe-cast-ratchet.mjs');

function rodar(arquivos, baseline) {
  const raiz = mkdtempSync(join(tmpdir(), 'unsafe-cast-'));
  try {
    for (const [rel, conteudo] of Object.entries(arquivos)) {
      mkdirSync(dirname(join(raiz, rel)), { recursive: true });
      writeFileSync(join(raiz, rel), conteudo);
    }
    const alvo = join(raiz, 'baseline.json');
    if (baseline !== undefined) writeFileSync(alvo, JSON.stringify({ baseline }));
    return spawnSync(process.execPath, [SCRIPT, '--root', raiz, '--baseline', alvo], {
      encoding: 'utf8',
    });
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
}

const CAST = 'export const a = x as unknown as string;\n';

test('cast novo acima do baseline falha, inclusive quebrado em duas linhas', () => {
  const r = rodar({ 'src/a.ts': CAST, 'src/b.ts': 'export const b = x as unknown\n  as string;\n' }, 1);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /: 2 \(baseline: 1\)/);
});

test('comentário e arquivo de teste não contam', () => {
  const r = rodar(
    { 'src/a.ts': `// ${CAST}`, 'src/a.test.ts': CAST, 'src/test/setup.ts': CAST },
    0,
  );
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('sem arquivo de baseline o teto é zero', () => {
  assert.equal(rodar({ 'src/a.ts': CAST }).status, 1);
});

test('repositório real não passa do baseline', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
