import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const GATE = join(RAIZ, 'scripts', 'lint-gate.mjs');

/** Escreve um relatorio do ESLint com as supressoes pedidas. */
function relatorio(supressoes) {
  const pasta = mkdtempSync(join(tmpdir(), 'lint-gate-'));
  const caminho = join(pasta, 'r.json');
  const porArquivo = {};
  for (const { arquivo, regra } of supressoes) {
    porArquivo[arquivo] ??= { filePath: join(RAIZ, arquivo), suppressedMessages: [] };
    porArquivo[arquivo].suppressedMessages.push({ ruleId: regra });
  }
  writeFileSync(caminho, JSON.stringify(Object.values(porArquivo)));
  return caminho;
}

function rodar(caminho) {
  try {
    execFileSync(process.execPath, [GATE, caminho], { encoding: 'utf8', stdio: 'pipe' });
    return { ok: true, saida: '' };
  } catch (e) {
    return { ok: false, saida: `${e.stdout}${e.stderr}` };
  }
}

const baseline = JSON.parse(readFileSync(join(RAIZ, 'scripts', 'ci', 'lint-suppressions-baseline.json'), 'utf8'));
const [regra] = Object.keys(baseline.regras);
const [arquivo, limite] = Object.entries(baseline.regras[regra])[0];

test('baseline cobre o relatorio de referencia do proprio baseline', () => {
  const iguais = [];
  for (const [r, porArquivo] of Object.entries(baseline.regras)) {
    for (const [a, n] of Object.entries(porArquivo)) {
      for (let i = 0; i < n; i += 1) iguais.push({ arquivo: a, regra: r });
    }
  }
  const r = rodar(relatorio(iguais));
  assert.equal(r.ok, true, r.saida);
});

test('supressao nova no mesmo arquivo reprova e nomeia o par', () => {
  const itens = [];
  for (let i = 0; i < limite; i += 1) itens.push({ arquivo, regra });
  itens.push({ arquivo, regra });
  const r = rodar(relatorio(itens));
  assert.equal(r.ok, false);
  assert.match(r.saida, new RegExp(arquivo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(r.saida, new RegExp(`${limite} -> ${limite + 1}`));
});

test('supressao nova em arquivo sem baseline reprova (0 -> 1)', () => {
  const r = rodar(relatorio([{ arquivo: 'src/arquivo-novo.ts', regra }]));
  assert.equal(r.ok, false);
  assert.match(r.saida, /0 -> 1/);
});

test('remover supressao passa', () => {
  const r = rodar(relatorio([]));
  assert.equal(r.ok, true, r.saida);
});

test('--gravar recusa subir o baseline e nao toca no arquivo', () => {
  const caminho = join(RAIZ, 'scripts', 'ci', 'lint-suppressions-baseline.json');
  const antes = readFileSync(caminho, 'utf8');
  const itens = Array.from({ length: limite + 1 }, () => ({ arquivo, regra }));
  assert.throws(
    () => execFileSync(process.execPath, [GATE, relatorio(itens), '--gravar'], { encoding: 'utf8', stdio: 'pipe' }),
    (e) => e.status === 1 && e.stderr.includes(`${limite} -> ${limite + 1}`),
  );
  assert.equal(readFileSync(caminho, 'utf8'), antes);
});
