/**
 * cerebroService tests
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

const h = vi.hoisted(() => ({
  sessao: null as null | { access_token: string },
  invoke: vi.fn(),
}));

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  const { client } = m.getSharedSupabaseMock('cerebro');
  return { supabaseExternal: { ...client, functions: { invoke: h.invoke } } };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: h.sessao } }) } },
}));

const db = getSharedSupabaseMock('cerebro');
const negado = { message: 'negado pela RLS' };

beforeEach(() => {
  db.reset();
  h.sessao = { access_token: 'jwt-do-usuario' };
  h.invoke.mockReset();
  h.invoke.mockResolvedValue({ data: { ok: true }, error: null });
});
afterEach(() => vi.unstubAllGlobals());

describe('cerebroService exports', () => {
  it('module exports the documented public surface', async () => {
    const mod = await import('@/services/cerebroService');
    expect(typeof mod.getHealthScore).toBe('function');
    expect(typeof mod.queryBrain).toBe('function');
    expect(typeof mod.getMemories).toBe('function');
    expect(typeof mod.invokeCerebroBrain).toBe('function');
    expect(typeof mod.invokeCerebroQuery).toBe('function');
    expect(typeof mod.getKnowledgeAreaStats).toBe('function');
  });

  it('exports at least 6 functions', async () => {
    const mod = await import('@/services/cerebroService');
    const fns = Object.values(mod).filter((v) => typeof v === 'function');
    expect(fns.length).toBeGreaterThanOrEqual(6);
  });
});

describe('getHealthScore', () => {
  it.each([
    ['vazio', 0, 0, 0, 0],
    ['um de cada', 1, 1, 1, 60],
    ['volume alto', 11, 101, 4, 100],
  ])('%s', async (_caso, docs, chunks, collections, score) => {
    db.setTableResult('documents', { data: null, error: null, count: docs });
    db.setTableResult('chunks', { data: null, error: null, count: chunks });
    db.setTableResult('collections', { data: null, error: null, count: collections });
    const { getHealthScore } = await import('@/services/cerebroService');
    expect(await getHealthScore()).toEqual({ score, docs, chunks, collections });
  });

  it('falha do banco não vira nota 0', async () => {
    db.setTableResult('chunks', { data: null, error: negado });
    const { getHealthScore } = await import('@/services/cerebroService');
    await expect(getHealthScore()).rejects.toMatchObject(negado);
  });
});

describe('chamadas às edges do Cérebro', () => {
  it('queryBrain leva o token do usuário e recusa sem sessão ou com resposta de erro', async () => {
    const rede = vi.fn(async () => new Response('{"answer":"42"}', { status: 200 }));
    vi.stubGlobal('fetch', rede);
    const { queryBrain } = await import('@/services/cerebroService');

    expect(await queryBrain('prazo?', { top_k: 3 })).toEqual({ answer: '42' });
    const [url, init] = rede.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/functions\/v1\/cerebro-query$/);
    expect(init.headers).toMatchObject({ Authorization: 'Bearer jwt-do-usuario' });
    expect(JSON.parse(init.body as string)).toEqual({ query: 'prazo?', top_k: 3 });

    rede.mockResolvedValueOnce(new Response('erro', { status: 500 }));
    await expect(queryBrain('x')).rejects.toThrow('Brain query failed');

    h.sessao = null;
    rede.mockClear();
    await expect(queryBrain('x')).rejects.toThrow('Not authenticated');
    expect(rede).not.toHaveBeenCalled();
  });

  it('invokeCerebroBrain e invokeCerebroQuery chamam cada uma a sua edge e propagam a falha', async () => {
    const { invokeCerebroBrain, invokeCerebroQuery } = await import('@/services/cerebroService');
    await invokeCerebroBrain({ action: 'a' });
    await invokeCerebroQuery({ query: 'q' });
    expect(h.invoke.mock.calls).toEqual([
      ['cerebro-brain', { body: { action: 'a' } }],
      ['cerebro-query', { body: { query: 'q' } }],
    ]);
    h.invoke.mockResolvedValue({ data: null, error: new Error('edge fora') });
    await expect(invokeCerebroBrain({})).rejects.toThrow('edge fora');
    await expect(invokeCerebroQuery({})).rejects.toThrow('edge fora');
  });
});

describe('getMemories', () => {
  it('filtra pelo tipo, com teto, e propaga a falha', async () => {
    db.setTableResult('agent_memories', { data: [{ id: 'm1' }], error: null });
    const { getMemories } = await import('@/services/cerebroService');
    expect(await getMemories({ type: 'episodic', limit: 5 })).toEqual([{ id: 'm1' }]);
    expect(db.calls.eq).toHaveBeenCalledWith('memory_type', 'episodic');
    expect(db.calls.limit).toHaveBeenCalledWith(5);
    db.setTableResult('agent_memories', { data: null, error: negado });
    await expect(getMemories()).rejects.toMatchObject(negado);
  });
});

describe('getKnowledgeAreaStats', () => {
  it('KnowledgeAreaStats interface shape is consistent', async () => {
    db.setTableResult('knowledge_bases', {
      data: [
        { id: 'kb-1', name: 'Jurídico', metadata: null },
        { id: 'kb-2', name: 'Contratos', metadata: { domain: 'compras' } },
      ],
      error: null,
    });
    db.setTableResult('chunks', { data: null, error: null, count: 9 });
    db.setTableResult('documents', { data: [], error: null, count: 3 });
    const { getKnowledgeAreaStats } = await import('@/services/cerebroService');
    const areas = await getKnowledgeAreaStats();
    expect(Object.keys(areas)).toHaveLength(8);
    // Base reconhecida pelo nome (sem acento) e pela marcação em metadata.
    for (const area of ['juridico', 'compras']) {
      expect(areas[area]).toMatchObject({ domain: area, documents: 3, chunks: 9, knowledge_bases: 1 });
    }
    expect(areas.rh).toEqual({
      domain: 'rh',
      documents: 0,
      chunks: 0,
      knowledge_bases: 0,
      last_updated_at: null,
    });

    db.setTableResult('chunks', { data: null, error: negado });
    await expect(getKnowledgeAreaStats()).rejects.toMatchObject(negado);
  });
});
