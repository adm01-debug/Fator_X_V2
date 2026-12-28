import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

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

describe('arity de z.record nas edges', () => {
  it('nenhuma edge usa a forma de 1 argumento do zod 3', () => {
    const infratores: string[] = [];
    for (const arq of arquivosTs(RAIZ)) {
      const src = readFileSync(arq, 'utf8');
      const usaShared = /from ['"]\.\.\/_shared\/mod\.ts['"]/.test(src);
      const usaZod4 = /zod@[4-9]\./.test(src);
      if (!usaShared && !usaZod4) continue;
      // Edge que pina zod 3 no proprio import usa a aridade antiga legitimamente.
      if (src.includes("zod@3.")) continue;
      const linhas = src.split('\n');
      linhas.forEach((l, i) => {
        if (/z\.record\(\s*z\.(unknown|any)\(\)\s*\)/.test(l)) {
          infratores.push(`${arq.replace(RAIZ, '')}:${i + 1}`);
        }
      });
    }
    expect(infratores).toEqual([]);
  });
});
