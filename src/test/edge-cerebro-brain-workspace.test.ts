/** cerebro-brain lê só o workspace escolhido (header), não todos os que a RLS libera. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';

type Handler = (req: Request) => Promise<Response>;
type Consulta = { tabela: string; chamadas: unknown[][] };

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  consultas: [] as Array<{ tabela: string; chamadas: unknown[][] }>,
  membroDe: ['ws-antigo', 'ws-escolhido'] as string[],
}));

vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: Handler) => {
    estado.handler = h;
  },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => {
  const consultar = (tabela: string) => {
    const consulta: Consulta = { tabela, chamadas: [] };
    estado.consultas.push(consulta);
    const resposta = () => {
      if (tabela !== 'workspace_members') return { data: [], count: 0, error: null };
      const pedido = consulta.chamadas.find((c) => c[0] === 'eq' && c[1] === 'workspace_id');
      const id = pedido ? estado.membroDe.find((w) => w === pedido[2]) : estado.membroDe[0];
      return { data: id ? { workspace_id: id } : null, error: null };
    };
    const builder: unknown = new Proxy(
      {},
      {
        get: (_alvo, nome) => {
          if (nome === 'then') {
            return (ok: (v: unknown) => unknown) => Promise.resolve(resposta()).then(ok);
          }
          return (...args: unknown[]) => {
            consulta.chamadas.push([nome, ...args]);
            return builder;
          };
        },
      },
    );
    return builder;
  };
  return {
    createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
      from: consultar,
    }),
  };
});
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  checkRateLimit: () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'id',
  RATE_LIMITS: { heavy: {} },
}));
vi.mock('../../supabase/functions/_shared/validation.ts', async () => {
  const { z } = await import('zod');
  return {
    z,
    parseBody: async (
      req: Request,
      schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } },
    ) => {
      const lido = schema.safeParse(await req.json());
      return lido.success
        ? { data: lido.data }
        : { error: new Response('payload', { status: 400 }) };
    },
  };
});

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'x' } });
  // Caminho montado em runtime: o `tsc` do app não entra nos imports Deno das edges.
  const funcoes = join(process.cwd(), 'supabase/functions');
  await import(/* @vite-ignore */ join(funcoes, 'cerebro-brain/index.ts'));
});

beforeEach(() => {
  estado.consultas.length = 0;
});

const post = (corpo: unknown, headers: Record<string, string> = {}) =>
  estado.handler!(
    new Request('http://edge', {
      method: 'POST',
      headers: { Authorization: 'Bearer t', ...headers },
      body: JSON.stringify(corpo),
    }),
  );

const leituras = () => estado.consultas.filter((c) => c.tabela !== 'workspace_members');
const filtroDe = (ws: string) => ['or', `workspace_id.eq.${ws},workspace_id.is.null`];

describe('cerebro-brain — workspace ativo', () => {
  it.each(['knowledge_graph', 'knowledge_health', 'stats', 'temporal_graph', 'entity_resolution'])(
    '%s filtra todas as leituras pelo workspace do header',
    async (action) => {
      const res = await post({ action }, { 'x-workspace-id': 'ws-escolhido' });
      expect(res.status).toBe(200);
      expect(leituras().length).toBeGreaterThan(0);
      for (const c of leituras()) expect(c.chamadas).toContainEqual(filtroDe('ws-escolhido'));
    },
  );

  it('header de workspace alheio cai na filiação do próprio usuário', async () => {
    await post({ action: 'memory_manager' }, { 'x-workspace-id': 'ws-de-outro' });
    for (const c of leituras()) expect(c.chamadas).toContainEqual(filtroDe('ws-antigo'));
  });

  it('o consumo do modelo vai para o mesmo workspace das leituras', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ content: 'ok' })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const res = await post(
      { action: 'brain_sandbox', query: 'oi', context_mode: 'no_context' },
      { 'x-workspace-id': 'ws-escolhido' },
    );
    expect(res.status).toBe(200);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).workspace_id).toBe('ws-escolhido');
  });

  it('knowledge_decay, que não tem ramo, é recusada na validação', async () => {
    const res = await post({ action: 'knowledge_decay' });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe('payload');
  });
});
