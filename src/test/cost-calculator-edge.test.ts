/**
 * A edge `cost-calculator` pedia colunas que `model_pricing` não tem, ignorava o
 * erro e cobrava todo modelo pelo preço padrão. O mock imita o PostgREST:
 * coluna desconhecida derruba a consulta.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { USD_TO_BRL } from '@/lib/llmPricing';
import { getExchangeRate } from '@/services/costCalculatorService';

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  erro: null as null | { message: string },
  filtroWorkspace: '',
  balde: '',
}));

const COLUNAS = ['model_pattern', 'input_cost_per_1k', 'output_cost_per_1k'];
const PRECOS = [
  { model_pattern: 'gpt-4o', input_cost_per_1k: 0.005, output_cost_per_1k: 0.015 },
  { model_pattern: 'gpt-4o-mini', input_cost_per_1k: 0.001, output_cost_per_1k: 0.002 },
];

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
  const consulta = (colunas: string) => {
    const desconhecida = colunas.split(',').find((c) => !COLUNAS.includes(c.trim()));
    const erro = desconhecida
      ? { message: `column model_pricing.${desconhecida.trim()} does not exist` }
      : estado.erro;
    const q: Record<string, unknown> = {
      is: () => q,
      or: (filtro: string) => {
        estado.filtroWorkspace = filtro;
        return q;
      },
      then: (ok: (v: unknown) => unknown) =>
        Promise.resolve({ data: erro ? null : PRECOS, error: erro }).then(ok),
    };
    return q;
  };
  return {
    z,
    jsonResponse: json,
    errorResponse: (req: Request, error: string, status: number) => json(req, { error }, status),
    handleCorsPreflight: () => new Response(null),
    getCorsHeaders: () => ({}),
    checkRateLimit: async () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: (_req: Request, userId?: string) => (estado.balde = userId ?? 'apikey'),
    RATE_LIMITS: { heavy: {} },
    authenticateRequest: async () => ({ error: null, workspaceId: 'ws-1', user: { id: 'u-1' } }),
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
      error: null,
    }),
    createAdminClient: () => ({ from: () => ({ select: consulta }) }),
  };
});

const chamar = (model: string) =>
  estado.handler!(
    new Request('http://edge/cost-calculator', {
      method: 'POST',
      body: JSON.stringify({ model, inputTokens: 1000, outputTokens: 1000 }),
    }),
  );

// Caminho em variável: literal no import() faria o tsc do app checar o código Deno da edge.
const EDGE = '../../supabase/functions/cost-calculator/index.ts';
const OTEL = '../../supabase/functions/_shared/otel-edge.ts';

beforeAll(async () => {
  await import(/* @vite-ignore */ EDGE);
});

beforeEach(() => {
  estado.erro = null;
  estado.filtroWorkspace = '';
});

describe('cost-calculator — preço por modelo', () => {
  it('usa o preço do padrão mais específico, só global ou do workspace', async () => {
    const corpo = await (await chamar('openai/gpt-4o-mini')).json();

    expect(corpo.costUsd).toBeCloseTo(0.003, 10);
    expect(estado.filtroWorkspace).toBe('workspace_id.is.null,workspace_id.eq.ws-1');
  });

  it('modelo sem linha no banco usa a tabela única, não o chute', async () => {
    const corpo = await (await chamar('claude-sonnet-4.6')).json();

    // claude-sonnet-4: US$ 3 / 15 por 1M.
    expect(corpo.costUsd).toBeCloseTo(0.018, 10);
  });

  it('id do Builder com ponto na versão acha o preço da tabela', async () => {
    const corpo = await (await chamar('claude-haiku-4.5')).json();

    // claude-haiku-4-5: US$ 0,8 / 4 por 1M.
    expect(corpo.costUsd).toBeCloseTo(0.0048, 10);
  });

  it('o rate limit é por usuário, não pela apikey pública', async () => {
    await chamar('openai/gpt-4o');

    expect(estado.balde).toBe('u-1');
  });

  it('falha de leitura do preço vira erro, não custo inventado', async () => {
    estado.erro = { message: 'timeout' };
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect((await chamar('openai/gpt-4o')).status).toBe(500);
  });

  it('edge e front convertem BRL pela mesma cotação', async () => {
    const corpo = await (await chamar('openai/gpt-4o')).json();

    expect(corpo.costBrl).toBeCloseTo(corpo.costUsd * USD_TO_BRL, 10);
    expect(getExchangeRate()).toBe(USD_TO_BRL);
  });

  it('o uso do agente é gravado em USD, a única coluna de custo da tabela', async () => {
    const { logLlmMetrics } = await import(/* @vite-ignore */ OTEL);
    const insert = vi.fn(async (_linha: { total_cost_usd: number }) => ({ error: null }));
    await logLlmMetrics({ from: () => ({ insert }) } as never, {
      workspaceId: 'ws-1',
      userId: 'u-1',
      model: 'openai/gpt-4o',
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 2,
      durationMs: 1,
      success: true,
    });
    expect(insert.mock.calls[0][0].total_cost_usd).toBe(2);
  });
});
