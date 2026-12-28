/**
 * `workflow-engine-v2` contra um banco em memória com as regras de `workflow_runs`: colunas,
 * RLS de insert (workspace + usuário) e o CHECK de status.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  verificarCadeia,
  type RetratoGravado,
} from '../../supabase/functions/_shared/forensicSnapshot';

type Linha = Record<string, unknown>;

const banco = vi.hoisted(() => ({
  runs: [] as Array<Record<string, unknown>>,
  workflow: {} as Record<string, unknown>,
  statusAceitos: [] as string[],
  cliente: null as unknown,
  retratos: [] as Array<Record<string, unknown>>,
  retratoRecusado: false,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: (req: Request) => Promise<Response>) => vi.stubGlobal('__motor', h),
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => {
  const COLUNAS = [
    'id', 'agent_id', 'workflow_id', 'workspace_id', 'user_id', 'status', 'input', 'output',
    'error', 'current_step', 'total_steps', 'total_tokens', 'total_cost_usd', 'started_at',
    'completed_at', 'created_at', 'updated_at', 'version',
  ]; // prettier-ignore
  const from = (tabela: string) => {
    const filtros: Array<[string, unknown]> = [];
    let operacao: 'select' | 'insert' | 'update' = 'select';
    let valores: Linha = {};
    const executar = () => {
      if (tabela === 'forensic_snapshots') {
        if (operacao === 'select') return { data: banco.retratos.slice(-1), error: null };
        if (banco.retratoRecusado) return { data: null, error: { message: 'recusado' } };
        banco.retratos.push(structuredClone(valores));
        return { data: null, error: null };
      }
      if (tabela !== 'workflow_runs') {
        return { data: tabela === 'workflows' ? [banco.workflow] : [], error: null };
      }
      const fora = Object.keys(valores).find((c) => !COLUNAS.includes(c));
      if (fora) return { data: null, error: { message: `coluna ${fora} não existe` } };
      if (valores.status && !banco.statusAceitos.includes(valores.status as string)) {
        return { data: null, error: { message: 'workflow_runs_status_check' } };
      }
      if (operacao === 'insert') {
        if (!valores.workspace_id || !valores.user_id) {
          return { data: null, error: { message: 'row-level security' } };
        }
        const linha = { id: `run${banco.runs.length + 1}`, ...valores };
        banco.runs.push(linha);
        return { data: [linha], error: null };
      }
      const achadas = banco.runs.filter((r) => filtros.every(([c, v]) => r[c] === v));
      if (operacao === 'update') achadas.forEach((r) => Object.assign(r, valores));
      return { data: structuredClone(achadas), error: null };
    };
    const q = {
      select: () => q,
      order: () => q,
      limit: () => q,
      eq: (coluna: string, valor: unknown) => {
        if (tabela === 'workflow_runs') filtros.push([coluna, valor]);
        return q;
      },
      insert: (v: Linha) => ((operacao = 'insert'), (valores = v), q),
      update: (v: Linha) => ((operacao = 'update'), (valores = v), q),
      single: async () => {
        const { data, error } = executar();
        return { data: data?.[0] ?? null, error };
      },
      maybeSingle: async () => q.single(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(executar()).then(ok),
    };
    return q;
  };
  const rpc = async () => ({ data: true, error: null });
  banco.cliente = { from, rpc };
  return { createClient: () => banco.cliente };
});
vi.mock('https://esm.sh/zod@4.6.6', async () => await import('zod'));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: () => false,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  redactPIIFromObject: (valor: unknown) => valor,
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  jsonResponse: (_req: Request, corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status }),
  checkRateLimit: () => ({ allowed: true }),
  getRateLimitIdentifier: async () => 'id',
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  RATE_LIMITS: {},
  deliverWebhook: async () => ({ success: true }),
  fetchWithTimeout: (url: string, init: RequestInit) => fetch(url, init),
  authenticateRequest: async () => ({
    user: { id: 'u1' },
    workspaceId: 'ws1',
    supabaseAdmin: banco.cliente,
    error: null,
  }),
  parseBody: async (req: Request) => ({ data: await req.json(), error: null }),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/contracts.ts', () => ({ WorkflowEngineV2Contracts: {} }));

const gateway = vi.fn(async (_url: string, _init: RequestInit) =>
  Response.json({ content: 'ok', tokens: { total: 10 }, cost_usd: 0.5 }),
);

/** Exatamente o que o formulário de criação grava: `executor` com o rótulo em `data`. */
const no = (i: number, type = 'executor') => ({
  id: `step_${i}`,
  type,
  position: { x: i * 200, y: 100 },
  data: { label: `Etapa ${i}` },
});
const fluxo = (...tipos: string[]) => ({
  id: 'wf1',
  workspace_id: 'ws1',
  config: {
    nodes: tipos.map((t, i) => no(i, t)),
    edges: tipos.slice(1).map((_, i) => ({ source: `step_${i}`, target: `step_${i + 1}` })),
  },
});

const chamar = (corpo: Linha, accept = 'application/json') => {
  const motor = (globalThis as unknown as { __motor: (req: Request) => Promise<Response> }).__motor;
  return motor(
    new Request('http://edge', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt', accept },
      body: JSON.stringify({ workflow_id: 'wf1', input: 'oi', ...corpo }),
    }),
  );
};

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'valor' } });
  vi.stubGlobal('fetch', gateway);
  // Caminho em variável: um import literal levaria a edge Deno para o tsc do app.
  const edge = '../../supabase/functions/workflow-engine-v2/index.ts';
  await import(/* @vite-ignore */ edge);
});

beforeEach(() => {
  banco.runs = [];
  banco.retratos = [];
  banco.retratoRecusado = false;
  banco.statusAceitos = ['running', 'completed', 'failed', 'cancelled', 'awaiting_approval'];
  gateway.mockClear();
});

describe('workflow-engine-v2: histórico da execução', () => {
  it('executa as etapas do formulário e grava workspace, usuário, custo e conclusão', async () => {
    banco.workflow = fluxo('executor', 'executor');

    const res = await chamar({});

    expect(await res.json()).toMatchObject({ status: 'completed', stepsExecuted: 2 });
    expect(gateway).toHaveBeenCalledTimes(2);
    expect(String(gateway.mock.calls[0]?.[1].body)).toContain('Etapa 0');
    expect(banco.runs).toEqual([
      expect.objectContaining({
        workspace_id: 'ws1',
        user_id: 'u1',
        status: 'completed',
        completed_at: expect.any(String),
        current_step: 2,
        total_cost_usd: 1,
        total_tokens: 20,
      }),
    ]);
  });

  it('recusa do llm-gateway encerra a execução como falha, com o motivo', async () => {
    banco.workflow = fluxo('executor', 'executor');
    gateway.mockResolvedValueOnce(Response.json({ error: 'Budget exceeded' }, { status: 402 }));

    const corpo = await (await chamar({})).json();

    expect(corpo.status).toBe('failed');
    expect(gateway).toHaveBeenCalledTimes(1);
    expect(banco.runs[0]).toMatchObject({ status: 'failed', error: corpo.error });
    expect(corpo.error).toContain('"Etapa 0": llm-gateway respondeu 402');
  });

  it('não executa nada quando o registro da execução é recusado', async () => {
    banco.workflow = fluxo('executor');
    banco.statusAceitos = [];

    const res = await chamar({});

    expect(res.status).toBe(500);
    expect(gateway).not.toHaveBeenCalled();
  });

  it('conclusão que o banco não gravou não é anunciada como concluída', async () => {
    banco.workflow = fluxo('executor');
    banco.statusAceitos = ['running', 'failed'];

    const corpo = await (await chamar({})).json();

    expect(corpo).toMatchObject({ status: 'failed', error: expect.stringContaining('conclusão') });
    expect(banco.runs[0].status).toBe('failed');
  });
});

// O canvas grava `human_approval`; workflow antigo pode trazer `hitl_gate`.
describe.each(['human_approval', 'hitl_gate'])('workflow-engine-v2: aprovação (%s)', (portao) => {
  beforeEach(() => {
    banco.workflow = fluxo('executor', portao, 'executor');
  });

  it('aprovar passa do portão, roda o restante e soma ao que já tinha rodado', async () => {
    expect(await (await chamar({})).json()).toMatchObject({ status: 'awaiting_approval' });
    expect(gateway).toHaveBeenCalledTimes(1);

    const res = await chamar({ resume_run_id: 'run1' });

    expect(await res.json()).toMatchObject({ status: 'completed' });
    expect(gateway).toHaveBeenCalledTimes(2);
    expect(banco.runs[0]).toMatchObject({ current_step: 2, total_cost_usd: 1, total_tokens: 20 });
    expect(banco.runs[0].output).not.toHaveProperty('pending_approval');
  });

  it('no streaming a pausa não é sobrescrita por "completed"', async () => {
    const eventos = await (await chamar({}, 'text/event-stream')).text();

    expect(eventos).toContain('hitl_paused');
    expect(eventos).not.toContain('run_completed');
    expect(banco.runs[0].status).toBe('awaiting_approval');
  });

  it('execução rejeitada não é retomada', async () => {
    await chamar({});
    banco.runs[0].status = 'failed';

    const res = await chamar({ resume_run_id: 'run1' });

    expect(res.status).toBe(409);
    expect(gateway).toHaveBeenCalledTimes(1);
  });

  it('pausa que o banco não gravou vira falha', async () => {
    banco.statusAceitos = ['running', 'completed', 'failed'];

    expect(await (await chamar({})).json()).toMatchObject({ status: 'failed' });
    expect(banco.runs[0]).toMatchObject({ status: 'failed', error: expect.any(String) });
    expect(gateway).toHaveBeenCalledTimes(1);
  });
});

describe('workflow-engine-v2: retrato da execução', () => {
  const tipos = () => banco.retratos.map((r) => r.decision_type);
  const integra = async () =>
    (await verificarCadeia(banco.retratos as unknown as RetratoGravado[])).integra;

  it('grava cada nó, a pausa e a aprovação em uma cadeia só', async () => {
    banco.workflow = fluxo('executor', 'human_approval', 'executor');
    await chamar({});
    expect(tipos()).toEqual(['llm_inference', 'approval_request']);

    await chamar({ resume_run_id: 'run1' });
    expect(tipos()).toEqual([
      'llm_inference',
      'approval_request',
      'approval_request',
      'llm_inference',
    ]);
    expect(banco.retratos[2].decision_rationale).toContain('aprovado');
    expect(new Set(banco.retratos.map((r) => r.execution_id))).toEqual(new Set(['run1']));
    expect(await integra()).toBe(true);
  });

  it('grava a falha com o motivo', async () => {
    banco.workflow = fluxo('executor');
    gateway.mockResolvedValueOnce(Response.json({ error: 'x' }, { status: 500 }));
    await chamar({});
    expect(tipos()).toEqual(['state_mutation']);
    expect(banco.retratos[0].decision_rationale).toContain('Etapa 0');
    expect(await integra()).toBe(true);
  });

  it('retrato recusado vai para o log e a execução termina', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    banco.retratoRecusado = true;
    banco.workflow = fluxo('executor');
    expect(await (await chamar({})).json()).toMatchObject({ status: 'completed' });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
