/** text-to-speech: a síntese paga deixa linha em `usage_records`; falha do modelo não deixa. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';

type Handler = (req: Request) => Promise<Response>;

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  consumo: [] as Array<Record<string, unknown>>,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: Handler) => {
    estado.handler = h;
  },
}));
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', () => ({
  encode: (b: ArrayBuffer) => Buffer.from(b).toString('base64'),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/rate-limiter-db.ts', () => ({
  sharedRateLimitResponse: async () => null,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', async () => {
  const { z } = await import('zod');
  const json = (_req: Request, corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status });
  return {
    z,
    getCorsHeaders: () => ({}),
    handleCorsPreflight: () => new Response(null),
    jsonResponse: json,
    errorResponse: (req: Request, erro: string, status: number) =>
      json(req, { error: erro }, status),
    authenticateRequest: async () => ({
      user: { id: 'u1' },
      workspaceId: 'ws-1',
      supabase: {},
      supabaseAdmin: {
        from: (tabela: string) => ({
          insert: async (linha: Record<string, unknown>) => {
            estado.consumo.push({ tabela, ...linha });
            return { error: null };
          },
        }),
      },
      error: null,
    }),
    checkRateLimit: () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: () => 'id',
    RATE_LIMITS: { heavy: {} },
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
    }),
  };
});

beforeAll(async () => {
  // Caminho montado em runtime: o `tsc` do app não entra nos imports Deno das edges.
  const funcoes = join(process.cwd(), 'supabase/functions');
  await import(/* @vite-ignore */ join(funcoes, 'text-to-speech/index.ts'));
});

afterEach(() => {
  estado.consumo.length = 0;
  vi.unstubAllGlobals();
});

function chamar(resposta: Response, extra: Record<string, unknown> = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => resposta),
  );
  vi.stubGlobal('Deno', { env: { get: () => 'token' } });
  return estado.handler!(
    new Request('http://edge/text-to-speech', {
      method: 'POST',
      body: JSON.stringify({ text: 'olá', ...extra }),
    }),
  );
}

describe('text-to-speech', () => {
  it('grava o consumo da síntese no workspace de quem pediu', async () => {
    expect((await chamar(new Response(new Uint8Array([1, 2, 3])))).status).toBe(200);
    expect(estado.consumo).toEqual([
      expect.objectContaining({
        tabela: 'usage_records',
        workspace_id: 'ws-1',
        user_id: 'u1',
        cost_usd: 0,
        metadata: expect.objectContaining({ caller: 'text-to-speech', cost_unknown: true }),
      }),
    ]);
  });

  it('a voz devolvida em base64 (ferramenta de agente) também entra no consumo', async () => {
    const res = await chamar(new Response(new Uint8Array([1, 2, 3])), { return_format: 'base64' });
    expect(await res.json()).toMatchObject({ audio_base64: 'AQID' });
    expect(estado.consumo).toHaveLength(1);
  });

  it('erro do modelo não vira consumo', async () => {
    expect((await chamar(new Response('indisponível', { status: 400 }))).status).toBe(400);
    expect(estado.consumo).toHaveLength(0);
  });
});
