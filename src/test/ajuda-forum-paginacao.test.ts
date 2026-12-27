/**
 * Etapa 260 — ajuda/fórum: a única tela da onda cujo conteúdo cresce por volume
 * de gente (posts de um tópico popular), não por ação de operador interno.
 *
 * Dois tratamentos e o porquê de cada um:
 *  - listagens de operador (`listHelpCenters`, `listArticles`, `listQueryGaps`,
 *    versões, traduções, tópicos) → página de 50;
 *  - posts de um tópico e artigos do help center público → leitura completa em
 *    páginas, porque o cabeçalho do tópico mostra "N respostas" e a busca do
 *    visitante filtra no cliente: página de 50 diria "50 respostas" num tópico
 *    de 200 e faria o termo buscado "não existir" por estar na página 2.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = {
  rows: [] as unknown[],
  ranges: [] as Array<[number, number]>,
  limits: [] as number[],
  queries: [] as string[],
  filters: [] as string[],
};

vi.mock('@/integrations/supabase/externalClient', () => {
  function builder(table: string) {
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = (col: string) => {
      state.filters.push(`${table}.${col}`);
      return b;
    };
    b.order = (col: string, opts?: { ascending?: boolean }) => {
      state.queries.push(`${table}.order:${col}:${opts?.ascending === false ? 'desc' : 'asc'}`);
      return b;
    };
    b.limit = (n: number) => {
      state.limits.push(n);
      return b;
    };
    b.range = (from: number, to: number) => {
      state.ranges.push([from, to]);
      return Promise.resolve({ data: state.rows.slice(from, to + 1), error: null });
    };
    b.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve({ data: state.rows, error: null }).then(res, rej);
    return b;
  }
  return { supabaseExternal: { from: (t: string) => builder(t) } };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: vi.fn() } },
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  listPosts,
  listTranslations,
  KB_PAGE_SIZE,
} from '@/services/knowledgeManagementService';

describe('etapa 260 — ajuda e fórum', () => {
  beforeEach(() => {
    state.rows = [];
    state.ranges = [];
    state.limits = [];
    state.queries = [];
    state.filters = [];
  });

  it('listPosts lê o tópico inteiro em páginas, não só a primeira', async () => {
    state.rows = Array.from({ length: 120 }, (_, i) => ({ id: `p${i}` }));
    const posts = await listPosts('t1');
    expect(posts).toHaveLength(120);
    expect(state.ranges).toEqual([
      [0, 49],
      [50, 99],
      [100, 149],
    ]);
  });

  it('listPosts mantém a ordem cronológica da conversa', async () => {
    state.rows = [{ id: 'p1' }];
    await listPosts('t1');
    expect(state.queries[0]).toBe('forum_posts_safe.order:created_at:asc');
  });

  it('listTranslations pagina com o tamanho padrão da etapa', async () => {
    state.rows = [{ id: 'tr1' }];
    await listTranslations('a1');
    expect(state.limits).toContain(KB_PAGE_SIZE);
  });
});
