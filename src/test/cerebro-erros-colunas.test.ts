/**
 * Super Cérebro: falha do banco precisa chegar à tela, e documentos se ligam à
 * base de conhecimento via `collections` (não há `documents.knowledge_base_id`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

interface Consulta {
  table: string;
  select: string;
  filters: string[];
}
type Resposta = { data?: unknown; count?: number | null; error: { message: string } | null };

const db = vi.hoisted(() => ({
  responder: (() => ({ error: null })) as (q: Consulta) => Resposta,
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (table: string) => {
      const q: Consulta = { table, select: '', filters: [] };
      const builder: Record<string, unknown> = {};
      for (const m of ['order', 'limit', 'maybeSingle']) builder[m] = () => builder;
      for (const m of ['eq', 'in', 'or']) {
        builder[m] = (column: string) => {
          q.filters.push(column);
          return builder;
        };
      }
      builder.select = (columns: string) => {
        q.select = columns;
        return builder;
      };
      builder.then = (resolve: (r: Resposta) => unknown) =>
        Promise.resolve(db.responder(q)).then(resolve);
      return builder;
    },
  },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));

import {
  getHealthScore,
  getKnowledgeAreaStats,
  invokeCerebroQuery,
} from '@/services/cerebroService';

/** Banco como o de produção: `documents` não tem a coluna `knowledge_base_id`. */
function producaoComUmaBase(q: Consulta): Resposta {
  if (q.table === 'documents' && q.filters.includes('knowledge_base_id')) {
    return { error: { message: 'column documents.knowledge_base_id does not exist' } };
  }
  if (q.table === 'knowledge_bases') return { data: [{ id: 'kb-1', name: ' RH ' }], error: null };
  if (q.table === 'chunks') return { count: 7, error: null };
  if (q.select.startsWith('updated_at')) {
    return { data: { updated_at: '2026-12-01T00:00:00Z' }, error: null };
  }
  return { count: 3, error: null };
}

beforeEach(() => {
  db.responder = producaoComUmaBase;
});

describe('cerebroService — erros e colunas reais', () => {
  it('conta documentos pela coleção quando existe base no domínio', async () => {
    const stats = await getKnowledgeAreaStats();
    expect(stats.rh).toMatchObject({
      documents: 3,
      chunks: 7,
      knowledge_bases: 1,
      last_updated_at: '2026-12-01T00:00:00Z',
    });
  });

  it('conta a base marcada com a área, não só a de nome igual ao domínio', async () => {
    db.responder = (q) =>
      q.table === 'knowledge_bases'
        ? {
            data: [
              { id: 'kb-1', name: 'Políticas internas', metadata: { domain: 'rh' } },
              { id: 'kb-2', name: 'Jurídico', metadata: null },
            ],
            error: null,
          }
        : producaoComUmaBase(q);
    const stats = await getKnowledgeAreaStats();
    expect(stats.rh.knowledge_bases).toBe(1);
    expect(stats.juridico.knowledge_bases).toBe(1);
    expect(stats.compras.knowledge_bases).toBe(0);
  });

  it.each(['knowledge_bases', 'documents', 'chunks'])(
    'áreas: erro em %s não vira zero',
    async (table) => {
      db.responder = (q) =>
        q.table === table ? { error: { message: 'permission denied' } } : producaoComUmaBase(q);
      await expect(getKnowledgeAreaStats()).rejects.toMatchObject({ message: 'permission denied' });
    },
  );

  it.each(['documents', 'chunks', 'collections'])(
    'health score: erro em %s não vira score 0',
    async (table) => {
      db.responder = (q) =>
        q.table === table ? { error: { message: 'permission denied' } } : { count: 1, error: null };
      await expect(getHealthScore()).rejects.toMatchObject({ message: 'permission denied' });
    },
  );

  it('streaming sem sessão falha antes de chamar a função', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, body: null });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(invokeCerebroQuery({ query: 'x', stream: true })).rejects.toThrow(
      'Not authenticated',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
