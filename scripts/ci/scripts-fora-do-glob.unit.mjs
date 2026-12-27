// Leva para a CI testes de scripts que nenhum workflow executava: o guards.yml só roda
// `scripts/ci/*.unit.mjs`, `scripts/edge-deploy/*.unit.mjs` e o do sincronizador, e estes vivem fora
// dali. Importar registra os casos deles aqui. Teste novo fora do glob: acrescente o import.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { medirComponentesOrfaos } from '../components-orphans.mjs';

import '../lint-gate.unit.mjs';
import '../services-dead-exports.unit.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function raizCom(arquivos) {
  const raiz = mkdtempSync(join(tmpdir(), 'scripts-fora-'));
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(raiz, nome)), { recursive: true });
    writeFileSync(join(raiz, nome), conteudo);
  }
  return raiz;
}

test('components-orphans: a cadeia de codigo morto aparece inteira em transitivos', () => {
  // Topo ninguem importa; Meio so o Topo; Fundo so o Meio. Viva tem consumidor de verdade.
  const raiz = raizCom({
    'src/components/Topo.tsx': "import M from '@/components/Meio';\n",
    'src/components/Meio.tsx': "import F from '@/components/Fundo';\n",
    'src/components/Fundo.tsx': 'export default 1;\n',
    'src/components/Viva.tsx': 'export default 1;\n',
    'src/App.tsx': "import V from '@/components/Viva';\n",
  });
  try {
    const r = medirComponentesOrfaos(raiz);
    assert.deepEqual(r.grau1.map((o) => o.arquivo), ['src/components/Topo.tsx']);
    assert.deepEqual(r.transitivos.map((o) => o.arquivo), ['src/components/Fundo.tsx', 'src/components/Meio.tsx']);
    assert.equal(r.linhasTotais, 6);
    assert.equal(r.candidatos, 4);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

/** Roda o llm-price-table sobre um bloco de precos sintetico. */
function tabelaDePreco(entradas, ...args) {
  const raiz = raizCom({
    'supabase/functions/_shared/ai-provider.ts': `const PRICES_PER_1M: Record<string, [number, number]> = {\n${entradas}\n};\n`,
    'src/lib/.keep': '',
  });
  mkdirSync(join(raiz, 'scripts'));
  cpSync(join(RAIZ, 'scripts', 'llm-price-table.mjs'), join(raiz, 'scripts', 'llm-price-table.mjs'));
  const r = spawnSync(process.execPath, [join(raiz, 'scripts', 'llm-price-table.mjs'), ...args], { encoding: 'utf8' });
  const ler = () => readFileSync(join(raiz, 'src', 'lib', 'llm-price-table.generated.ts'), 'utf8');
  return { status: r.status, saida: r.stdout + r.stderr, ler, limpar: () => rmSync(raiz, { recursive: true, force: true }) };
}

test('llm-price-table: aspas duplas, expoente e entrada quebrada em linhas sao lidas', () => {
  const t = tabelaDePreco("  // 'comentado': [9, 9],\n  'a': [1, 2],\n  \"b\": [1e-1, 2.5e0],\n  'c': [\n    0.05,\n    1_000,\n  ],");
  try {
    assert.equal(t.status, 0, t.saida);
    assert.match(t.ler(), /"a": \[1, 2\],\n {2}"b": \[0\.1, 2\.5\],\n {2}"c": \[0\.05, 1000\],/);
    assert.doesNotMatch(t.ler(), /comentado/);
  } finally {
    t.limpar();
  }
});

test('llm-price-table: entrada que nao da para ler falha, no --check tambem, e diz qual', () => {
  for (const args of [[], ['--check']]) {
    const t = tabelaDePreco("  'a': [1, 2],\n  'calculado': [PRECO, 2],", ...args);
    try {
      assert.equal(t.status, 1, t.saida);
      assert.match(t.saida, /nao lidas: calculado/);
    } finally {
      t.limpar();
    }
  }
});

// 217 repositorios sinteticos contra o gerador do contexto. Inteira so na CI (cerca de 1 min de
// CPU); fora dela roda uma fatia, que ja pega o gerador travando ou deixando de extrair.
test('ai-context: os cenarios do gerador passam', { timeout: 480_000 }, () => {
  const script = join(RAIZ, 'scripts', 'ai-context', 'cenarios.mjs');
  const fatia = process.env.CI ? [] : ['--only', 'fuzz #11'];
  const r = spawnSync(process.execPath, [script, ...fatia], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`.slice(-2000));
  assert.match(r.stdout, /cenários: [1-9]\d* .* fail: 0 /u);
});

test('ai-context: --only sem correspondencia nao sai verde', () => {
  const script = join(RAIZ, 'scripts', 'ai-context', 'cenarios.mjs');
  const r = spawnSync(process.execPath, [script, '--only', 'nenhum-cenario-tem-este-nome'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /nada foi verificado/u);
});
