import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { z } from 'zod';

/**
 * E05-QW-c: o `queue-worker` chamava, com a service_role, qualquer function que o
 * item (escrito pelo usuário) indicasse em `_target_function`, com o `workspace_id`
 * que o item quisesse.
 */
const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  fetch: vi.fn(),
  items: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
  lockedRows: [{ id: 'item-1' }] as Array<{ id: string }>,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    h.handler = fn;
  },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    from: (table: string) => {
      let patch: Record<string, unknown> | null = null;
      let columns = '';
      const rows = () => {
        if (patch) return patch.status === 'processing' ? h.lockedRows : [];
        if (table === 'task_queues') return [{ id: 'q1', name: 'fila', workspace_id: 'ws-fila' }];
        return columns === '*' ? h.items : [];
      };
      const builder = {
        select: (c: string) => ((columns = c), builder),
        update: (p: Record<string, unknown>) => {
          patch = p;
          h.updates.push({ table, ...p });
          return builder;
        },
        eq: () => builder,
        is: () => builder,
        lte: () => builder,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        order: () => builder,
        limit: () => builder,
        then: (ok: (v: unknown) => unknown) => ok({ data: rows(), error: null }),
      };
      return builder;
    },
  }),
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  z,
  handleCorsPreflight: () => new Response(null),
  getCorsHeaders: () => ({}),
  checkRateLimit: async () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  RATE_LIMITS: { standard: {} },
  // A edge valida pelo contrato v1; aqui ele roda de verdade, sem o envelope 422.
  parseBody: async (req: Request, contratos: { v1: z.ZodType }) => ({
    data: contratos.v1.parse(await req.json()),
    error: null,
  }),
}));
vi.mock('../../supabase/functions/_shared/callerIdentity.ts', () => ({
  identifyCaller: async () => ({
    kind: 'user',
    userId: 'u1',
    workspaceId: 'ws-fila',
    error: null,
  }),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, fn: unknown) => fn,
}));
vi.mock('../../supabase/functions/_shared/retry.ts', () => ({ fetchWithTimeout: h.fetch }));
vi.mock('../../supabase/functions/_shared/queueTargets.ts', () => ({
  QUEUE_TARGET_FUNCTIONS: new Set(['destino-permitido']),
}));

const rodar = async () => {
  const res = await h.handler!(new Request('http://edge', { method: 'POST', body: '{}' }));
  return (await res.json()) as { results: Array<{ successes: number; failures: number }> };
};
const item = (payload: Record<string, unknown>) => ({ id: 'item-1', payload, attempt: 0 });

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'valor' } });
  // Caminho em variável: o tsc do app não deve seguir o código Deno da edge.
  const edge = '../../supabase/functions/queue-worker/index.ts';
  await import(/* @vite-ignore */ edge);
});

beforeEach(() => {
  h.fetch.mockReset().mockResolvedValue(new Response('{}'));
  h.updates.length = 0;
  h.lockedRows = [{ id: 'item-1' }];
});

describe('queue-worker — destino e escopo do item', () => {
  it.each(['lgpd-manager', '../../rest/v1/workspaces'])(
    'não chama destino fora da lista (%s)',
    async (alvo) => {
      h.items = [item({ _target_function: alvo })];
      const { results } = await rodar();
      expect(h.fetch).not.toHaveBeenCalled();
      expect(results[0]).toMatchObject({ successes: 0, failures: 1 });
    },
  );

  it('envia o workspace da fila, não o do item', async () => {
    h.items = [
      item({ _target_function: 'destino-permitido', workspace_id: 'ws-alheio', workspaceId: 'x' }),
    ];
    await rodar();
    const corpo = JSON.parse(h.fetch.mock.calls[0][1].body as string);
    expect(corpo).toEqual({ _target_function: 'destino-permitido', workspace_id: 'ws-fila' });
  });

  it('não processa item que outro worker já travou', async () => {
    h.lockedRows = [];
    h.items = [item({ _target_function: 'destino-permitido' })];
    const { results } = await rodar();
    expect(h.fetch).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({ successes: 0, failures: 0 });
    expect(h.updates.filter((u) => u.table === 'queue_items')).toHaveLength(1);
  });
});
