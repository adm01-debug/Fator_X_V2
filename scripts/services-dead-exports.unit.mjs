import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { medirExportsMortos } from './services-dead-exports.mjs';

function fixture(arquivos) {
  const raiz = mkdtempSync(join(tmpdir(), 'dead-exports-'));
  for (const [caminho, conteudo] of Object.entries(arquivos)) {
    const alvo = join(raiz, caminho);
    mkdirSync(join(alvo, '..'), { recursive: true });
    writeFileSync(alvo, conteudo);
  }
  return raiz;
}

const BARREL_VAZIO = 'export {};\n';

test('as tres categorias ficam separadas', () => {
  const raiz = fixture({
    'src/services/index.ts': "export * from './soBarril';\n",
    'src/services/morto.ts': 'export function ninguemChama() {}\n',
    'src/services/soBarril.ts': 'export function viveNoBarril() {}\n',
    'src/services/soTeste.ts': 'export function soOTeste() {}\n',
    'src/services/real.ts': 'export function temTela() {}\n',
    'src/pages/Tela.tsx': "import { temTela } from '@/services/real';\n",
    'src/test/soTeste.test.ts': "import { soOTeste } from '@/services/soTeste';\n",
  });
  try {
    const r = medirExportsMortos(raiz);
    const nomes = (chave) => r[chave].map((o) => o.nome);
    assert.deepEqual(nomes('i'), ['ninguemChama']);
    assert.deepEqual(nomes('ii'), ['viveNoBarril']);
    assert.deepEqual(nomes('iii'), ['soOTeste']);
    assert.equal(r.total, 3);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('o barril usa export *, entao o nome nunca aparece nele: conta o modulo, nao o nome', () => {
  // Regressao: a primeira versao procurava o NOME do export dentro de
  // index.ts. Com `export * from` isso nunca casa e todo export do barril
  // caia em (i) — foi o que inflou a medicao de 342 para 594.
  const raiz = fixture({
    'src/services/index.ts': "export * from './soBarril';\n",
    'src/services/soBarril.ts': 'export function a() {}\nexport function b() {}\n',
  });
  try {
    const r = medirExportsMortos(raiz);
    assert.equal(r.i.length, 0, 'nada pode cair em morto quando o modulo esta no barril');
    assert.equal(r.ii.length, 2);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('tipo e interface exportados nao contam: sao erasure, nao funcionalidade', () => {
  const raiz = fixture({
    'src/services/index.ts': BARREL_VAZIO,
    'src/services/tipos.ts':
      'export interface A { x: number }\nexport type B = string;\nexport function valorMorre() {}\n',
  });
  try {
    const nomes = medirExportsMortos(raiz).i.map((o) => o.nome);
    assert.deepEqual(nomes, ['valorMorre']);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('types/ e presets/ ficam de fora da medicao', () => {
  const raiz = fixture({
    'src/services/index.ts': BARREL_VAZIO,
    'src/services/types/modelo.ts': 'export function pareceMorto() {}\n',
    'src/services/presets/preset.ts': 'export function pareceMorto2() {}\n',
  });
  try {
    assert.equal(medirExportsMortos(raiz).total, 0);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('arquivo de teste nunca conta como consumidor de valor real', () => {
  const raiz = fixture({
    'src/services/index.ts': BARREL_VAZIO,
    'src/services/x.ts': 'export function soTestado() {}\n',
    'src/services/outro.test.ts': "import { soTestado } from './x';\n",
  });
  try {
    const r = medirExportsMortos(raiz);
    assert.equal(r.iii.length, 1, 'teste vizinho em src/services/ tambem e teste');
    assert.equal(r.i.length, 0);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('export { nome } e lido; re-export, tipo e alias seguem a regra do consumidor', () => {
  const raiz = fixture({
    'src/services/index.ts': BARREL_VAZIO,
    'src/services/lista.ts': [
      'const morto = 1;',
      'const interno = 2;',
      'const usado = 3;',
      'interface Forma { x: number }',
      'export {',
      '  morto,',
      '  interno as publico, // renomeado',
      '  usado,',
      '  Forma,',
      '  type Forma as OutraForma,',
      '};',
      "export { algo } from '@/lib/algo';",
    ].join('\n'),
    'src/pages/Tela.tsx': "import { usado } from '@/services/lista';\nusado();\n",
  });
  try {
    const r = medirExportsMortos(raiz);
    assert.deepEqual(r.i.map((o) => o.nome).sort(), ['morto', 'publico']);
    assert.equal(r.exportsVarridos, 3);
    assert.equal(r.arquivosVarridos, 2);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});
