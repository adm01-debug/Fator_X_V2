import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

// O `_shared` reexporta zod 4.6.6, onde z.record exige a chave como 1o argumento.
// z.record(z.unknown()) compila so no zod 3 — nas edges que importam de `_shared`
// o builder do schema quebra, e o body inteiro cai no caminho de erro.
const RAIZ = join(process.cwd(), 'supabase', 'functions');

function arquivosTs(dir: string): string[] {
  const out: string[] = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) out.push(...arquivosTs(p));
    else if (nome.endsWith('.ts')) out.push(p);
  }
  return out;
}

/** Linhas de `z.record(…)` com um argumento só, em qualquer schema e em qualquer número de linhas. */
function recordsDeUmArgumento(src: string): number[] {
  const arquivo = ts.createSourceFile('edge.ts', src, ts.ScriptTarget.Latest, true);
  const linhas: number[] = [];
  const visitar = (no: ts.Node): void => {
    if (
      ts.isCallExpression(no) &&
      ts.isPropertyAccessExpression(no.expression) &&
      no.expression.name.text === 'record' &&
      no.expression.expression.getText(arquivo) === 'z' &&
      no.arguments.length < 2
    ) {
      linhas.push(arquivo.getLineAndCharacterOfPosition(no.getStart(arquivo)).line + 1);
    }
    ts.forEachChild(no, visitar);
  };
  visitar(arquivo);
  return linhas;
}

describe('arity de z.record nas edges', () => {
  it('nenhuma edge usa a forma de 1 argumento do zod 3', () => {
    const infratores: string[] = [];
    const comRecord: string[] = [];
    for (const arq of arquivosTs(RAIZ)) {
      const src = readFileSync(arq, 'utf8');
      // Edge que pina zod 3 no proprio import usa a aridade antiga legitimamente. O resto usa o
      // zod 4 do `_shared`, inclusive os arquivos de dentro dele, que importam de './mod.ts'.
      if (src.includes('zod@3.')) continue;
      if (/\bz\s*\.\s*record\b/.test(src)) comRecord.push(arq.replace(RAIZ, ''));
      for (const linha of recordsDeUmArgumento(src)) infratores.push(`${arq.replace(RAIZ, '')}:${linha}`);
    }
    expect(infratores).toEqual([]);
    expect(comRecord, 'o arquivo dos contratos precisa ser examinado').toContain('/_shared/contracts.ts');
  });

  it('pega qualquer schema de valor e a forma quebrada em linhas', () => {
    expect(recordsDeUmArgumento('const a = z.record(z.unknown());')).toEqual([1]);
    expect(recordsDeUmArgumento('const a = 1;\nconst b = z\n  .record(\n    z.string(),\n  );')).toEqual([2]);
    expect(recordsDeUmArgumento('z.record(z.string(), z.unknown()); m.record(x);')).toEqual([]);
  });
});
