/**
 * agent-workflow-runner: o cron chama com a service_role (A0685), workflow alheio não roda (A0686)
 * e, sem SSE, a execução acontece de verdade antes da resposta (A0687).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHAVE_DE_SERVICO,
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  limparEstado,
  pedido,
  type Handler,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const WF = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '33333333-3333-4333-8333-333333333333';
const SERVICO = `Bearer ${CHAVE_DE_SERVICO}`;

let runner: Handler;
let iaResponde: () => Response;

beforeAll(async () => {
  runner = await carregarEdge('agent-workflow-runner');
});

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    agent_workflows: [
      {
        id: WF,
        workspace_id: WS,
        nodes: [
          { id: 'n1', type: 'trigger', data: {} },
          { id: 'n2', type: 'agent', data: { agent_id: 'ag1', label: 'Atendente' } },
          { id: 'n3', type: 'crm_action', data: { operation: 'contact.create' } },
        ],
        edges: [
          { source: 'n1', target: 'n2' },
          { source: 'n2', target: 'n3' },
        ],
      },
    ],
    agents: [{ id: 'ag1', name: 'Atendente', workspace_id: WS }],
    workspace_members: [{ id: 'm1', user_id: 'u1', workspace_id: WS }],
  };
  estado.tabelas.agent_workflows[0].nodes = [
    { id: 'n1', type: 'trigger', data: {} },
    { id: 'n2', type: 'agent', data: { agent_id: 'ag1', label: 'Atendente' } },
  ];
  estado.tabelas.agent_workflows[0].edges = [{ source: 'n1', target: 'n2' }];
  iaResponde = () => new Response(JSON.stringify({ choices: [{ message: { content: 'pronto' } }] }));
  interceptarFetch(() => iaResponde());
});

const fecho = () => gravado('agent_workflow_runs', 'update').at(-1);

describe('agent-workflow-runner — sem SSE', () => {
  it('executa os nós e só responde depois de gravar o resultado', async () => {
    const res = await runner(pedido({ workflow_id: WF, input: 'oi' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'completed', output: 'pronto' });
    expect(fecho()).toMatchObject({ status: 'completed', output: 'pronto' });
    expect(fecho()?.trace).toHaveLength(2);
  });

  it('falha do provedor de IA fecha a execução como falha e não responde 200', async () => {
    iaResponde = () => new Response('sem saldo', { status: 402 });
    const res = await runner(pedido({ workflow_id: WF, input: 'oi' }));
    expect(res.status).toBe(502);
    expect(fecho()).toMatchObject({
      status: 'failed',
      error_message: 'Atendente: provedor de IA respondeu 402',
    });
  });

  it('nó de ferramenta, que este motor não executa, não conta como sucesso', async () => {
    estado.tabelas.agent_workflows[0].nodes = [{ id: 'n1', type: 'tool', data: { tool_name: 'x' } }];
    estado.tabelas.agent_workflows[0].edges = [];
    expect((await runner(pedido({ workflow_id: WF }))).status).toBe(502);
    expect(fecho()).toMatchObject({ status: 'failed' });
  });

  it('entrada do usuário com campo `error` não é tratada como falha', async () => {
    estado.tabelas.agent_workflows[0].nodes = [{ id: 'n1', type: 'trigger', data: {} }];
    estado.tabelas.agent_workflows[0].edges = [];
    const res = await runner(pedido({ workflow_id: WF, input: { error: 'texto do cliente' } }));
    expect(res.status).toBe(200);
  });
});

describe('agent-workflow-runner — quem pode executar', () => {
  it('membro de outro workspace recebe 404 e nada é gravado', async () => {
    const res = await runner(pedido({ workflow_id: WF }, 'Bearer usuario:intruso'));
    expect(res.status).toBe(404);
    expect(estado.gravacoes).toEqual([]);
  });

  it('sem usuário válido responde 401, não 500', async () => {
    expect((await runner(pedido({ workflow_id: WF }, 'Bearer lixo'))).status).toBe(401);
  });

  it('cron executa o workflow do workspace do agendamento', async () => {
    const res = await runner(pedido({ workflow_id: WF, workspace_id: WS }, SERVICO));
    expect(res.status).toBe(200);
    expect(gravado('agent_workflow_runs', 'insert')[0]).toMatchObject({
      workspace_id: WS,
      user_id: null,
    });
  });

  it.each([
    ['de outro workspace', { workflow_id: WF, workspace_id: OUTRO_WS }],
    ['sem dizer o workspace', { workflow_id: WF }],
  ])('cron não executa workflow %s', async (_caso, corpo) => {
    expect((await runner(pedido(corpo, SERVICO))).status).toBe(404);
    expect(estado.gravacoes).toEqual([]);
  });

  it('cron não usa agente de outro workspace colocado no nó', async () => {
    estado.tabelas.agents[0].workspace_id = OUTRO_WS;
    const res = await runner(pedido({ workflow_id: WF, workspace_id: WS }, SERVICO));
    expect(res.status).toBe(502);
    expect(fecho()).toMatchObject({ error_message: 'Atendente: agent não encontrado' });
  });
});
