import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateExpression, readPath } from '../../supabase/functions/_shared/safe-expression';

const ctx = {
  __input: { amount: 120, tags: ['vip'], name: 'Ana' },
  n1: { branch: true },
  'node-2': { score: 0.8 },
};
const run = (expr: string) => evaluateExpression(expr, { ctx });

describe('avaliador restrito de expressões', () => {
  it.each([
    ['true', true],
    ['ctx.__input.amount > 100', true],
    ['ctx.__input.amount >= 200 || ctx.n1.branch', true],
    ["ctx.__input.name === 'Ana' && !(ctx.__input.amount < 10)", true],
    ["ctx['node-2'].score > 0.75", true],
    ['ctx.__input.tags.length == 1', true],
    ["ctx.__input.tags[0] != 'vip'", false],
    ['ctx.inexistente.campo', undefined],
  ])('%s', (expr, esperado) => {
    expect(run(expr)).toBe(esperado);
  });

  it.each([
    'ctx.__input.name.toUpperCase()',
    'globalThis.x = 1',
    'ctx.n1; 1',
    '(() => 1)()',
    '`a`',
  ])('recusa %s', (expr) => {
    expect(() => run(expr)).toThrow();
  });

  it('não alcança protótipos', () => {
    expect(run('ctx.constructor')).toBeUndefined();
    expect(run("ctx['__proto__']")).toBeUndefined();
    expect(run('ctx.__input.tags.constructor.name')).toBeUndefined();
    expect(run('Function')).toBeUndefined();
  });

  it('lê caminhos do nó transform', () => {
    expect(readPath('.', ctx.__input)).toBe(ctx.__input);
    expect(readPath('.tags[0]', ctx.__input)).toBe('vip');
    expect(() => readPath('.name | length', ctx.__input)).toThrow();
  });
});

describe('edge functions não executam texto como código', () => {
  it('sem new Function nem eval', () => {
    const raiz = join(__dirname, '../../supabase/functions');
    const fontes = (readdirSync(raiz, { recursive: true }) as string[]).filter((f) =>
      f.endsWith('.ts'),
    );
    const achados = fontes.filter((f) =>
      /\bnew Function\s*\(|(^|[^.\w])eval\s*\(/m.test(readFileSync(join(raiz, f), 'utf8')),
    );
    expect(achados).toEqual([]);
  });
});
