import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A edge `quick-agent-test` fechou a lista de modelos (etapa 042). Se a lista do
 * wizard e a da edge divergirem, o usuário escolhe um modelo que a UI aceita e a
 * edge devolve 400 — foi exatamente o que a revisão pegou: 4 dos 9 ids do wizard
 * (openai/gpt-5*) caíam no `return null`.
 */
const RAIZ = path.resolve(__dirname, '../..');
const edge = readFileSync(path.join(RAIZ, 'supabase/functions/quick-agent-test/index.ts'), 'utf8');
const front = readFileSync(path.join(RAIZ, 'src/lib/validations/quickAgentSchema.ts'), 'utf8');

/** Ids `provedor/modelo` (ou o id da API da Anthropic, sem prefixo) dentro do bloco indicado. */
function idsDe(fonte: string, inicio: string, fim: string): string[] {
  const i = fonte.indexOf(inicio);
  expect(i, `bloco "${inicio}" não encontrado`).toBeGreaterThan(-1);
  const trecho = fonte.slice(i, fonte.indexOf(fim, i));
  return [...trecho.matchAll(/'([a-z0-9.]+\/[a-z0-9.-]+|claude-[a-z0-9-]+)'/gu)].map((m) => m[1]).sort();
}

describe('quick-agent-test — paridade de modelos entre wizard e edge', () => {
  const doFront = idsDe(front, 'export const quickModelSchema', '].includes(m)');
  const daEdge = idsDe(edge, 'const MODELOS_CANONICOS', ']);');

  it('o wizard declara modelos', () => {
    expect(doFront.length).toBeGreaterThanOrEqual(9);
  });

  it('o wizard oferece um modelo da Anthropic e a edge o aceita', () => {
    expect(doFront.filter((id) => id.startsWith('claude-'))).toEqual(['claude-sonnet-4-6']);
    expect(daEdge).toContain('claude-sonnet-4-6');
  });

  it('todo modelo do wizard é aceito pela edge, sem remapeamento', () => {
    expect(daEdge).toEqual(doFront);
  });

  it('a edge não inventa modelo que o wizard não oferece', () => {
    for (const id of daEdge) expect(doFront).toContain(id);
  });
});
