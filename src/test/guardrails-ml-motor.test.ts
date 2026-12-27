/**
 * guardrails-ml: sem o modelo HuggingFace a resposta não dizia que estava só na heurística,
 * e o PII era detectado sem devolver o texto mascarado.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  env: {} as Record<string, string>,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    estado.handler = h;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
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
    authenticateRequest: async () => ({ user: { id: 'u1' }, error: null }),
    checkRateLimit: () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: () => 'id',
    RATE_LIMITS: { standard: {} },
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
    }),
  };
});

const chamar = async (text: string, direction = 'input') => {
  const res = await estado.handler!(
    new Request('http://ml', { method: 'POST', body: JSON.stringify({ text, direction }) }),
  );
  return res.json();
};

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: (n: string) => estado.env[n] } });
  const motor = join(process.cwd(), 'supabase/functions/guardrails-ml/index.ts');
  await import(/* @vite-ignore */ motor);
});

afterEach(() => {
  estado.env = {};
  vi.unstubAllGlobals();
  vi.stubGlobal('Deno', { env: { get: (n: string) => estado.env[n] } });
});

describe('guardrails-ml', () => {
  it('sem HF_API_TOKEN declara as camadas que ficaram só na heurística', async () => {
    const body = await chamar('bom dia');
    expect(body.allowed).toBe(true);
    expect(body.degraded).toEqual(['injection_ml', 'toxicity_ml']);
    expect(body.redacted_text).toBeUndefined();
  });

  it('devolve o texto com o dado pessoal mascarado', async () => {
    const body = await chamar('CPF 123.456.789-09, e-mail ana@exemplo.com', 'output');
    expect(body.redacted_text).toBe('CPF [CPF], e-mail [EMAIL]');
    expect(body.allowed).toBe(false);
  });

  it('o modelo externo recebe o texto sem o dado pessoal', async () => {
    estado.env = { HF_API_TOKEN: 'teste' };
    const enviados: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { body: string }) => {
        enviados.push(init.body);
        return Response.json([[{ label: 'SAFE', score: 0.99 }]]);
      }),
    );
    await chamar('meu CPF é 123.456.789-09');
    expect(enviados.length).toBe(2);
    expect(enviados.join()).not.toContain('123.456.789-09');
  });

  it('com o modelo, toxicidade fora do léxico reprova a camada', async () => {
    estado.env = { HF_API_TOKEN: 'teste' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        Response.json(
          [
            url.includes('toxic-bert')
              ? [{ label: 'toxic', score: 0.97 }]
              : [{ label: 'SAFE', score: 0.99 }],
          ][0],
        ),
      ),
    );
    const body = await chamar('texto ofensivo sem palavra da lista');
    expect(body.allowed).toBe(false);
    expect(body.degraded).toBeUndefined();
    expect(body.results.find((r: { layer: string }) => r.layer === 'toxicity').passed).toBe(false);
  });
});
