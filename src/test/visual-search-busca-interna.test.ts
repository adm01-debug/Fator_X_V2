/** visual-search → semantic-search: vai com a sessão de quem buscou, e falha não vira lista vazia. */
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

type Handler = (req: Request) => Promise<Response>;

const estado = vi.hoisted(() => ({ handler: null as unknown }));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: unknown) => {
    estado.handler = h;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/contracts.ts', () => ({ VisualSearchContracts: {} }));
vi.mock('../../supabase/functions/_shared/cors.ts', () => ({ getCorsHeaders: () => ({}) }));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  authenticateRequest: async () => ({
    user: { id: 'u1' },
    workspaceId: 'ws1',
    supabase: {},
    error: null,
  }),
  sharedRateLimitResponse: async () => null,
  createAdminClient: () => ({
    rpc: async () => ({ data: null }),
    from: () => ({ insert: async () => ({ error: null }) }),
  }),
  parseBody: async (req: Request) => ({ data: await req.json() }),
  checkRateLimit: async () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'id',
  RATE_LIMITS: {},
  requireEnv: (nome: string) => (nome === 'SUPABASE_SERVICE_ROLE_KEY' ? 'chave-servico' : 'valor'),
  fetchWithTimeout: (url: string, init: RequestInit) => fetch(url, init),
}));

const TRECHO = { chunk_id: 'c1', content: 'caneca azul' };

/** Como o `semantic-search` real: só atende token de usuário. */
const rede = (falhaDaBusca?: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (!url.includes('semantic-search'))
        return Response.json({ choices: [{ message: { content: 'caneca azul' } }] });
      if (falhaDaBusca) return Response.json({ error: 'x' }, { status: falhaDaBusca });
      const auth = new Headers(init.headers).get('Authorization');
      if (auth !== 'Bearer jwt-do-usuario')
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      return Response.json({ results: [TRECHO], total: 1 });
    }),
  );

const chamar = () =>
  (estado.handler as Handler)(
    new Request('http://edge', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt-do-usuario' },
      body: JSON.stringify({ image: 'aGk=' }),
    }),
  );

beforeAll(async () => {
  // Caminho em variável: o módulo é Deno e não entra no typecheck do front.
  const caminho = join(process.cwd(), 'supabase/functions/visual-search/index.ts');
  await import(/* @vite-ignore */ caminho);
});

describe('visual-search → semantic-search', () => {
  it('busca com o token de quem chamou e devolve os trechos', async () => {
    rede();
    const resposta = await chamar();
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ results: [TRECHO], total: 1 });
  });

  it.each([
    [401, 502],
    [500, 502],
    [429, 429],
  ])('busca interna com %i vira erro %i, não lista vazia', async (status, esperado) => {
    rede(status);
    const resposta = await chamar();
    expect(resposta.status).toBe(esperado);
    const corpo = await resposta.json();
    expect(corpo).toMatchObject({ error: expect.any(String), description: 'caneca azul' });
    expect(corpo).not.toHaveProperty('results');
  });
});
