import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 098 do `docs/qa/04-PLANO.md` (SEC-10).
 *
 * O caminho interno do `rag-embed-v2` pegava `workspace_members` com a chave de
 * serviço, sem filtro e sem ordem — a primeira linha de QUALQUER inquilino — e usava
 * esse workspace para ler `workspace_secrets`. Resultado: embedding gerado com a
 * **chave paga de um cliente sorteado** para trabalho que podia ser de outro.
 *
 * Guard no idioma que o repo já usa para edges (ver
 * `embedding-dimension-contract.test.ts`): ler a fonte. O ramo interno não roda sob
 * Vitest (é Deno, com `createAdminClient`), então o que dá para travar aqui é a forma
 * do código — e é justamente a forma que regride quando alguém "simplifica" de volta.
 */
function lerFn(nome: string): string {
  const bruto = readFileSync(
    resolve(process.cwd(), `supabase/functions/${nome}/index.ts`),
    'utf-8',
  );
  // Tira comentários antes de analisar: o próprio comentário que explica o defeito
  // cita o trecho da consulta antiga, e sem isto o guard acusa a si mesmo.
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('rag-embed-v2 — inquilino do caminho interno', () => {
  it('não busca workspace_members sem filtro de usuário', () => {
    const src = lerFn('rag-embed-v2');
    // Toda consulta a workspace_members nesta function tem de ter `.eq('user_id'`
    // antes do `.limit(`. O ramo interno não consulta a tabela mais.
    const consultas = src.split("from('workspace_members')").slice(1);
    expect(
      consultas.length,
      'esperado no máximo 1 consulta a workspace_members',
    ).toBeLessThanOrEqual(1);
    for (const trecho of consultas) {
      const ate = trecho.slice(0, trecho.indexOf('.limit('));
      expect(
        ate,
        'consulta a workspace_members sem .eq("user_id"): volta a sortear inquilino',
      ).toMatch(/\.eq\('user_id'/);
    }
  });

  it('a consulta que sobrou é determinística (tem order estável)', () => {
    const src = lerFn('rag-embed-v2');
    const i = src.indexOf("from('workspace_members')");
    expect(i).toBeGreaterThan(-1);
    const trecho = src.slice(i, src.indexOf('.limit(', i));
    // `id` é o único desempate garantido: invited_at e created_at são nuláveis.
    expect(trecho, 'sem .order("id"), o workspace escolhido é arbitrário').toMatch(/\.order\('id'/);
  });

  it('aceita workspace_id no schema e só honra no caminho interno', () => {
    const src = lerFn('rag-embed-v2');
    expect(src).toMatch(/workspace_id:\s*z\.string\(\)\.uuid\(\)\.optional\(\)/);
    expect(src, 'o workspace do corpo não pode valer no caminho autenticado').toMatch(
      /if\s*\(isInternal\s*&&\s*parsed\.data\.workspace_id\)/,
    );
  });

  it('o chamador interno com workspace em mãos passa o workspace', () => {
    const src = lerFn('rag-embed-backfill');
    expect(src, 'rag-embed-backfill chama com a chave de serviço e sabe o inquilino').toMatch(
      /workspace_id:\s*workspaceId/,
    );
    expect(src).toMatch(/callerWorkspaceId,/);
  });
});
