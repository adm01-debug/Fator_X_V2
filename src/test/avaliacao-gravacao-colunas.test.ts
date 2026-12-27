/**
 * eval-run-colunas — a avaliação pela tela gravava colunas que não existem
 * (`dataset_id`, `judge_model`, `judge_scores`), o erro era ignorado, e o
 * `agent-eval-runner` gravava resultados sem workspace (invisíveis pela RLS).
 */
import { join } from 'node:path';
import type { z } from 'zod';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;
type Handler = (req: Request) => Promise<Response>;

const estado = vi.hoisted(() => ({
  handlers: {} as Record<string, unknown>,
  atual: '',
  escritas: [] as Array<{ tabela: string; valores: Record<string, unknown> }>,
  erroNoUpdate: false,
}));

/** Colunas de `evaluation_runs` medidas na produção; fora delas o PostgREST recusa. */
const COLUNAS_RUN = [
  'id', 'agent_id', 'workspace_id', 'name', 'status', 'test_cases', 'pass_rate', 'results',
  'created_at', 'completed_at', 'user_id', 'updated_at', 'version',
]; // prettier-ignore

const banco = vi.hoisted(() => {
  const linhas: Record<string, unknown> = {
    agents: { id: 'a1', name: 'Agente', config: {}, model: 'm', workspace_id: 'ws1' },
    agent_eval_datasets: {
      workspace_id: 'ws1',
      items: [{ input: 'oi', expected_output: 'olá' }],
    },
    evaluation_datasets: { id: 'ds1', workspace_id: 'ws1' },
    workspace_members: { workspace_id: 'ws1' },
    agent_eval_runs: { id: 'run1' },
  };
  const casos = [{ id: 'tc1', input: 'oi', expected_output: 'olá' }];
  return { linhas, casos };
});

const cliente = vi.hoisted(() => () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
  rpc: async () => ({ data: 'chave-de-teste', error: null }),
  from(tabela: string) {
    let escrita = false;
    const resposta = () => {
      if (escrita) {
        const ultima = estado.escritas.at(-1)!;
        const desconhecida =
          tabela === 'evaluation_runs' &&
          Object.keys(ultima.valores).find((c) => !COLUNAS_RUN.includes(c));
        if (desconhecida) return { data: null, error: { message: `coluna ${desconhecida}` } };
        if (estado.erroNoUpdate) return { data: null, error: { message: 'recusado' } };
      }
      return { data: banco.linhas[tabela] ?? null, error: null };
    };
    const q = {
      select: () => q,
      eq: () => q,
      limit: () => q,
      lte: () => q,
      order: () => (tabela === 'test_cases' ? Promise.resolve({ data: banco.casos }) : q),
      insert(valores: Record<string, unknown>) {
        estado.escritas.push({ tabela, valores });
        escrita = true;
        return q;
      },
      update(valores: Record<string, unknown>) {
        estado.escritas.push({ tabela, valores });
        escrita = true;
        return q;
      },
      single: async () => resposta(),
      maybeSingle: async () => resposta(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(resposta()).then(ok),
    };
    return q;
  },
}));

vi.mock('@/integrations/supabase/externalClient', () => ({ supabaseExternal: cliente() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: cliente() }));
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: unknown) => {
    estado.handlers[estado.atual] = h;
  },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({ createClient: () => cliente() }));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/workspaceSecrets.ts', () => ({
  workspaceSecret: async () => 'chave-de-teste',
}));
vi.mock('../../supabase/functions/_shared/idempotency.ts', () => ({
  claimIdempotencyKey: async () => true,
  saveWebhookIdempotency: async () => undefined,
}));
vi.mock('../../supabase/functions/_shared/retry.ts', () => ({
  fetchWithTimeout: (url: string, init: RequestInit) => fetch(url, init),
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
      supabase: cliente(),
      supabaseAdmin: cliente(),
      workspaceId: 'ws1',
      error: null,
    }),
    exigirCota: async () => null,
    checkRateLimit: () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: () => 'id',
    RATE_LIMITS: {},
    // Contrato versionado (`{ v1, v2 }`) ou schema solto, como o helper real aceita.
    parseBody: async (req: Request, schema: z.ZodType | { v1: z.ZodType }) => ({
      data: ('v1' in schema ? schema.v1 : schema).parse(await req.json()),
    }),
    requireEnv: (nome: string) => (nome === 'HF_API_TOKEN' ? '' : 'valor'),
    validateRequiredEnv: () => undefined,
    fetchWithTimeout: (url: string, init: RequestInit) => fetch(url, init),
  };
});

const AGENTE = '11111111-1111-4111-8111-111111111111';
const DATASET = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';

const chamar = async (funcao: string, corpo: unknown) => {
  const handler = estado.handlers[funcao] as Handler;
  return handler(
    new Request('http://edge', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt' },
      body: JSON.stringify(corpo),
    }),
  );
};
const gravado = (tabela: string) => estado.escritas.filter((e) => e.tabela === tabela);

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: { get: () => 'valor' },
    serve: (h: unknown) => {
      estado.handlers[estado.atual] = h;
    },
  });
  for (const funcao of ['eval-judge', 'test-runner', 'agent-eval-runner']) {
    estado.atual = funcao;
    // Caminho em variável: os módulos são Deno e não entram no typecheck do front.
    const caminho = join(process.cwd(), 'supabase/functions', funcao, 'index.ts');
    await import(/* @vite-ignore */ caminho);
  }
});

beforeEach(() => {
  estado.escritas = [];
  estado.erroNoUpdate = false;
  // Atende o gateway (`content`), o juiz (`content[0].text`) e o DeepSeek (`choices`).
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const nota = JSON.stringify({ overall: 4, score: 0.9, passed: true });
      if (url.includes('llm-gateway')) return new Response(JSON.stringify({ content: 'olá' }));
      return new Response(
        JSON.stringify({ content: [{ text: nota }], choices: [{ message: { content: nota } }] }),
      );
    }),
  );
});

describe('gravação da avaliação', () => {
  it('a criação pela tela guarda o dataset dentro de results', async () => {
    const { createEvaluationRun } = await import('@/services/evaluationsService');
    await createEvaluationRun({
      name: 'n',
      agent_id: AGENTE,
      dataset_id: DATASET,
      test_cases: 5,
      workspace_id: 'ws1',
    });
    expect(gravado('evaluation_runs')[0].valores.results).toEqual({ dataset_id: DATASET });
  });

  const corpoJudge = { agent_id: AGENTE, dataset_id: DATASET, evaluation_run_id: RUN };

  it('eval-judge grava o juiz e os casos no formato que a tela lê', async () => {
    expect((await chamar('eval-judge', corpoJudge)).status).toBe(200);
    expect(gravado('evaluation_runs')[0].valores.results).toMatchObject({
      dataset_id: DATASET,
      judge_average: 4,
      cases: [{ input: 'oi', expected: 'olá', actual: 'olá', passed: true, score: 0.8 }],
    });
  });

  it('eval-judge não responde sucesso quando a gravação falha', async () => {
    estado.erroNoUpdate = true;
    expect((await chamar('eval-judge', corpoJudge)).status).toBe(500);
  });

  it('test-runner mantém o dataset e grava results.cases', async () => {
    expect((await chamar('test-runner', corpoJudge)).status).toBe(200);
    expect(gravado('evaluation_runs')[0].valores.results).toMatchObject({
      dataset_id: DATASET,
      cases: [{ input: 'oi', expected: 'olá', actual: 'olá', passed: true }],
    });
  });

  it.each([402, 403, 500])('test-runner não aprova caso com %i do gateway', async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'recusado' }), { status })),
    );
    const resposta = await chamar('test-runner', corpoJudge);
    expect(await resposta.json()).toMatchObject({ passed: 0, failed: 1, pass_rate: 0 });
    expect(gravado('evaluation_runs')[0].valores).toMatchObject({
      pass_rate: 0,
      results: {
        cases: [{ status: 'error', passed: false, actual: `llm-gateway respondeu ${status}` }],
      },
    });
  });

  it('agent-eval-runner grava o resultado com workspace e usuário', async () => {
    expect((await chamar('agent-eval-runner', corpoJudge)).status).toBe(200);
    await vi.waitFor(() => expect(gravado('agent_eval_results')).toHaveLength(1));
    expect(gravado('agent_eval_results')[0].valores as Linha).toMatchObject({
      workspace_id: 'ws1',
      user_id: 'u1',
    });
  });
});
