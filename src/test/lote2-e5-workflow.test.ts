/**
 * workflow-engine-v2: a execução fica registrada (G1-NOVO-1, C1-COL-07), todo bloco do editor é
 * executado ou acusa erro (PR #654) e a aprovação humana não se contorna (G1-A1).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NODE_TYPES } from '@/components/workflows/nodes';
import {
  carregar,
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Handler,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore
// Cota por minuto não é o assunto destes testes.
vi.mock('../../supabase/functions/_shared/rate-limiter.ts', async (original) => ({
  ...(await original<object>()),
  checkRateLimit: () => ({ allowed: true, remaining: 1, resetMs: 0 }),
}));

const WF = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';

let motor: Handler;
let chamadas: ReturnType<typeof interceptarFetch>;
let responder: (url: string, corpo: Linha) => Response;

const no = (id: string, type: string, config: Linha = {}, label = id) => ({
  id,
  type,
  data: { label, type, config },
});
const liga = (source: string, target: string, sourceHandle?: string) => ({
  source,
  target,
  ...(sourceHandle && { sourceHandle }),
});
const desenhar = (nodes: Linha[], edges: Linha[]) => {
  estado.tabelas.workflows = [{ id: WF, workspace_id: WS, config: { nodes, edges } }];
};
const rodar = async (corpo: Linha = {}, quem = 'Bearer usuario:u1') => {
  const resp = await motor(pedido({ workflow_id: WF, input: 'oi', ...corpo }, quem));
  return { status: resp.status, corpo: (await resp.json()) as Linha };
};
const fecho = () => gravado('workflow_runs', 'update').at(-1);

beforeAll(async () => {
  motor = await carregarEdge('workflow-engine-v2');
});

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    workspace_members: [
      { id: 'm1', user_id: 'u1', workspace_id: WS },
      { id: 'm2', user_id: 'u2', workspace_id: WS },
    ],
  };
  responder = (_url, corpo) => {
    const mensagens = corpo.messages as Array<{ content: string }> | undefined;
    return json({
      content: `feito: ${mensagens?.[1].content}`,
      tokens: { total: 7 },
      cost_usd: 0.5,
    });
  };
  chamadas = interceptarFetch((url, init) =>
    responder(url, typeof init.body === 'string' ? JSON.parse(init.body) : {}),
  );
});

describe('workflow-engine-v2 — registro da execução', () => {
  it('grava inquilino, dono, custo e término nas colunas que existem', async () => {
    desenhar(
      [no('a', 'start'), no('b', 'llm_call'), no('c', 'output')],
      [liga('a', 'b'), liga('b', 'c')],
    );
    const { corpo } = await rodar();
    expect(corpo).toMatchObject({ status: 'completed', output: 'feito: oi', stepsExecuted: 2 });
    expect(gravado('workflow_runs')[0]).toMatchObject({ workspace_id: WS, user_id: 'u1' });
    expect(fecho()).toMatchObject({ status: 'completed', total_cost_usd: 0.5, total_tokens: 7 });
    expect(fecho()?.completed_at).toEqual(expect.any(String));
    // O gasto é do workspace do workflow, não de um workspace qualquer de quem executou.
    expect(chamadas[0].corpo.workspace_id).toBe(WS);
  });

  it('não executa nada quando a execução não pôde ser registrada', async () => {
    desenhar([no('b', 'llm_call')], []);
    estado.erros['workflow_runs:insert'] = { message: 'row-level security' };
    expect((await rodar()).status).toBe(500);
    expect(chamadas).toHaveLength(0);
  });

  it('bloco que falha encerra a execução como falha, com o motivo', async () => {
    desenhar([no('b', 'llm_call', {}, 'Resumo'), no('c', 'llm_call')], [liga('b', 'c')]);
    responder = () => json({ error: 'sem saldo' }, 402);
    const { corpo } = await rodar();
    expect(corpo.status).toBe('failed');
    expect(corpo.error).toContain('"Resumo"');
    expect(chamadas).toHaveLength(1);
    expect(fecho()).toMatchObject({ status: 'failed', error: expect.stringContaining('402') });
  });
});

describe('workflow-engine-v2 — paridade com o editor', () => {
  it('nenhum bloco do editor é desconhecido do motor', async () => {
    const { NODE_ALIAS } = await carregar('workflow-engine-v2/grafo.ts');
    const { executarNo } = await carregar('workflow-engine-v2/nos.ts');
    const doMotor = ['conditional', 'loop', 'hitl_gate', 'end'];
    const semExecucao: string[] = [];
    for (const tipo of Object.keys(NODE_TYPES)) {
      const type = NODE_ALIAS[tipo] ?? tipo;
      if (doMotor.includes(type)) continue;
      // Sem configuração cada bloco pode recusar, mas por falta de dado, nunca por não existir.
      const erro = await executarNo(
        { id: 'n', type, label: tipo, config: {} },
        { _output: '', input: '', _history: [], _iteration_count: {}, _current_node: 'n' },
        { supabaseUrl: 'https://x', supabase: {}, admin: {} },
      ).then(
        () => '',
        (e: Error) => e.message,
      );
      if (/não sabe executar/.test(erro)) semExecucao.push(tipo);
    }
    expect(semExecucao).toEqual([]);
  });

  it('a condição segue a saída Sim ou Não que foi ligada', async () => {
    desenhar(
      [
        no('c', 'condition', { expression: 'input.valor > 10' }),
        no('s', 'llm_call', { user_prompt: 'ramo sim' }),
        no('n', 'llm_call', { user_prompt: 'ramo não' }),
      ],
      [liga('c', 's', 'sim'), liga('c', 'n', 'nao')],
    );
    expect(String((await rodar({ input: '{"valor":5}' })).corpo.output)).toContain('ramo não');
    expect(String((await rodar({ input: '{"valor":50}' })).corpo.output)).toContain('ramo sim');
  });

  it('o laço roda o corpo uma vez por item e devolve todos os resultados', async () => {
    desenhar(
      [
        no('l', 'loop'),
        no('m', 'llm_call'),
        no('f', 'transform', { transform_type: 'template', expression: 'fim {{input}}' }),
      ],
      [liga('l', 'm'), liga('m', 'l'), liga('l', 'f')],
    );
    const { corpo } = await rodar({ input: '["a","b","c"]' });
    expect(chamadas).toHaveLength(3);
    expect(corpo.output).toBe('fim ["feito: a","feito: b","feito: c"]');
  });

  it('o laço sem ligação de volta repete o que vem depois dele', async () => {
    desenhar(
      [no('l', 'loop'), no('m', 'llm_call'), no('o', 'output')],
      [liga('l', 'm'), liga('m', 'o')],
    );
    const { corpo } = await rodar({ input: '["a","b"]' });
    expect(corpo).toMatchObject({ status: 'completed', output: '["feito: a","feito: b"]' });
  });

  it('a ação de CRM grava com o inquilino e despacha o evento', async () => {
    desenhar([no('d', 'crm_action', { operation: 'deal.create', fields: { title: 'Copo' } })], []);
    responder = () => json({ ok: true });
    expect((await rodar()).corpo.status).toBe('completed');
    expect(gravado('crm_deals')[0]).toMatchObject({ title: 'Copo', workspace_id: WS, user_id: 'u1', status: 'open' }); // prettier-ignore
    expect(chamadas[0].corpo).toMatchObject({ event_type: 'deal.created', workspace_id: WS });
  });

  it('a ferramenta por HTTP recusa endereço da rede interna', async () => {
    desenhar([no('t', 'tool', { tool_type: 'http', url: 'https://169.254.169.254/latest' })], []);
    const { corpo } = await rodar();
    expect(corpo).toMatchObject({ status: 'failed', error: expect.stringContaining('recusado') });
    expect(chamadas).toHaveLength(0);
  });

  it('workflow que chama a si mesmo para no limite, em vez de gastar sem fim', async () => {
    desenhar([no('s', 'sub_workflow', { workflow_id: WF })], []);
    const { corpo } = await rodar();
    expect(corpo).toMatchObject({ status: 'failed', error: expect.stringContaining('encadeados') });
    expect(gravado('workflow_runs').length).toBeLessThan(10);
  });
});

describe('workflow-engine-v2 — aprovação humana', () => {
  const comPortao = (approvers: string[] = []) =>
    desenhar([no('p', 'human_approval', { approvers }), no('b', 'llm_call')], [liga('p', 'b')]);
  const parada = (status = 'awaiting_approval', approvers: string[] = []) => {
    estado.tabelas.workflow_runs = [
      {
        id: RUN,
        workflow_id: WF,
        workspace_id: WS,
        user_id: 'u1',
        status,
        total_cost_usd: 1,
        output: {
          state: {
            _current_node: 'p',
            _history: ['p'],
            _iteration_count: {},
            _output: 'pedido',
            input: 'oi',
          },
          pending_approval: { node_id: 'p', approvers },
        },
      },
    ];
  };

  it('para no portão, grava a pausa e não anuncia conclusão', async () => {
    comPortao();
    expect((await rodar()).corpo.status).toBe('awaiting_approval');
    expect(fecho()).toMatchObject({ status: 'awaiting_approval' });
    expect(chamadas).toHaveLength(0);
  });

  it('pausa que o banco recusou vira falha, não "aguardando aprovação"', async () => {
    comPortao();
    estado.erros['workflow_runs:update'] = { message: 'workflow_runs_status_check' };
    expect((await rodar()).corpo).toMatchObject({
      status: 'failed',
      error: expect.stringContaining('pausa'),
    });
  });

  it('membro sem papel não aprova; administrador aprova e o fluxo segue depois do portão', async () => {
    comPortao();
    parada();
    estado.rpc.is_workspace_admin = (a) => ({ data: a._user_id === 'u2', error: null });
    expect((await rodar({ resume_run_id: RUN })).status).toBe(403);
    expect(chamadas).toHaveLength(0);
    const { corpo } = await rodar({ resume_run_id: RUN }, 'Bearer usuario:u2');
    expect(corpo).toMatchObject({ status: 'completed', output: 'feito: pedido', cost: 1.5 });
  });

  it('quem o bloco nomeou aprova sem ser administrador', async () => {
    comPortao(['u2@x.br']);
    parada('awaiting_approval', ['u2@x.br']);
    const { corpo } = await rodar({ resume_run_id: RUN }, 'Bearer usuario:u2');
    expect(corpo.status).toBe('completed');
  });

  it('execução que não espera aprovação não é retomada', async () => {
    comPortao();
    parada('failed');
    estado.rpc.is_workspace_admin = () => ({ data: true, error: null });
    expect((await rodar({ resume_run_id: RUN })).status).toBe(409);
  });
});
