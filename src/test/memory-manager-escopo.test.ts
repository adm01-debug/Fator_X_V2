/**
 * memory-manager (edge Deno, não roda aqui): trava no fonte o dono gravado, o
 * escopo aplicado nas consultas e o papel exigido para apagar tudo.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(
  join(process.cwd(), 'supabase/functions/memory-manager/index.ts'),
  'utf-8',
);
const trecho = (de: string, ate: string) => src.slice(src.indexOf(de), src.indexOf(ate));

describe('memory-manager', () => {
  it('add grava o dono e recusa escopo sem id', () => {
    const add = trecho("case 'add'", "case 'search'");
    expect(add).toContain('user_id: user.id');
    expect(add).toContain('if (!effectiveScopeId)');
  });

  it('search, list e forget_all aplicam o escopo pedido', () => {
    const search = trecho("case 'search'", "case 'list'");
    expect(search.match(/\.match\(scopeFilter\)/g)).toHaveLength(2);
    expect(trecho("case 'list'", "case 'forget'")).toContain('.match(scopeFilter)');
    expect(trecho("case 'forget_all'", "case 'promote_to_fact'")).toContain('.match(scopeFilter)');
  });

  it('forget_all confere o papel antes de apagar', () => {
    const bloco = trecho("case 'forget_all'", "case 'promote_to_fact'");
    expect(bloco).toContain("rpc('is_workspace_admin'");
    expect(bloco.indexOf('if (!isAdmin)')).toBeGreaterThan(0);
    expect(bloco.indexOf('if (!isAdmin)')).toBeLessThan(bloco.indexOf('.delete()'));
  });
});
