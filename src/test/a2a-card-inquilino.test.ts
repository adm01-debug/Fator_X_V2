import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { z } from 'zod';

/**
 * a2a-card-vaza: o Agent Card lia `agents` com service_role, sem login e sem filtro
 * de workspace, e anunciava streaming e histórico que não existem.
 */
const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
}));

const AGENTES = [
  { id: 'ag-a', name: 'Agente A', mission: 'm', workspace_id: 'ws-a', status: 'production' },
  { id: 'ag-b', name: 'Segredo B', mission: 'm', workspace_id: 'ws-b', status: 'production' },
];

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    h.handler = fn;
  },
}));
vi.mock('https://esm.sh/zod@4.6.6', () => ({ z }));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: () => false,
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    from: () => {
      let rows: Array<Record<string, unknown>> = AGENTES;
      const builder = {
        select: () => builder,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), builder),
        limit: () => builder,
        single: async () => ({ data: rows[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => ok({ data: rows, error: null }),
      };
      return builder;
    },
  }),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, fn: unknown) => fn,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  z,
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  jsonResponse: (_req: Request, body: unknown) => new Response(JSON.stringify(body)),
  errorResponse: (_req: Request, error: string, status: number) =>
    new Response(JSON.stringify({ error }), { status }),
  checkRateLimit: () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  RATE_LIMITS: { standard: {} },
  // Como o helper real: só o JWT de um membro passa; a chave anon é recusada.
  authenticateRequest: async (req: Request) =>
    req.headers.get('Authorization') === 'Bearer membro-de-a'
      ? { workspaceId: 'ws-a', user: { id: 'u-a' }, error: null }
      : { workspaceId: null, error: new Response(null, { status: 401 }) },
}));

const card = async (token?: string, query = '') => {
  const res = await h.handler!(
    new Request(`http://edge/a2a-server${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
  );
  expect(res.status).toBe(200);
  return (await res.json()) as {
    skills: Array<{ id: string }>;
    capabilities: Record<string, boolean>;
  };
};

beforeAll(async () => {
  // Caminho em variável: o tsc do app não deve seguir o código Deno da edge.
  const edge = '../../supabase/functions/a2a-server/index.ts';
  await import(/* @vite-ignore */ edge);
});

beforeEach(() => {
  vi.stubGlobal('Deno', { env: { get: () => 'valor' } });
});

describe('a2a-server — Agent Card por workspace', () => {
  it.each([
    ['sem token', undefined, ''],
    ['com a chave anon', 'anon', ''],
    ['com a chave anon e agent_id', 'anon', '?agent_id=ag-b'],
  ])('não lista agente nenhum %s', async (_caso, token, query) => {
    expect((await card(token, query)).skills).toEqual([]);
  });

  it('lista só os agentes do workspace do membro', async () => {
    expect((await card('membro-de-a')).skills.map((s) => s.id)).toEqual(['ag-a']);
  });

  it('agent_id de outro workspace não devolve o agente', async () => {
    const skills = (await card('membro-de-a', '?agent_id=ag-b')).skills;
    expect(skills.map((s) => s.id)).toEqual(['ag-a']);
  });

  it.each(['', '?agent_id=ag-a'])('não anuncia o que não existe %s', async (query) => {
    expect((await card('membro-de-a', query)).capabilities).toEqual({
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    });
  });
});
