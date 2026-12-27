/**
 * Motores que gastam IA: agent-workflow-runner (ramo da condição, ciclo, orçamento, consumo),
 * graph-execute (condição como regra, orçamento, inquilino) e agent-eval-runner (idempotência,
 * orçamento, inquilino, códigos HTTP). AWR-06/08, GE-03/04, NOVO-06, AER-05/06/07/08, A1-074/075.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  limparEstado,
  pedido,
  type Handler,
  type Linha,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '33333333-3333-4333-8333-333333333333';
const ID = '11111111-1111-4111-8111-111111111111';
const AGENTE = '44444444-4444-4444-8444-444444444444';

/** Cada pedido usa uma pessoa nova: a cota por minuto não é o assunto daqui. */
let seq = 0;
const membro = (workspace = WS) => {
  const id = `u-e3-${seq++}`;
  (estado.tabelas.workspace_members ??= []).push({ id, user_id: id, workspace_id: workspace });
  return `Bearer usuario:${id}`;
};
const semOrcamento = () => {
  estado.rpc.check_budget = () => ({
    data: { configured: true, allowed: false, reason: 'monthly_limit_exceeded' },
    error: null,
  });
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const ia = (content: string, usage = { prompt_tokens: 100, completion_tokens: 10 }) =>
  json({ choices: [{ message: { content } }], usage });

const edges = {} as Record<'workflow' | 'grafo' | 'avaliador', Handler>;

beforeAll(async () => {
  edges.workflow = await carregarEdge('agent-workflow-runner');
  edges.grafo = await carregarEdge('graph-execute');
  edges.avaliador = await carregarEdge('agent-eval-runner');
});

beforeEach(limparEstado);

describe('agent-workflow-runner', () => {
  const executar = async (nodes: Linha[], arestas: Linha[], input: unknown = { nota: 8 }) => {
    estado.tabelas.agent_workflows = [
      { id: ID, workspace_id: WS, agent_id: AGENTE, nodes, edges: arestas },
    ];
    estado.tabelas.agents = [{ id: AGENTE, name: 'Atendente', workspace_id: WS }];
    const res = await edges.workflow(pedido({ workflow_id: ID, input }, membro()));
    return { res, corpo: await res.json(), fecho: gravado('agent_workflow_runs', 'update').at(-1) };
  };
  const condicao = [
    { id: 'ini', type: 'trigger', data: {} },
    { id: 'se', type: 'condition', data: { expression: 'ctx.__input.nota >= 7' } },
    { id: 'aprovado', type: 'transform', data: { expression: '.nota' } },
    { id: 'reprovado', type: 'transform', data: { expression: '.motivo' } },
  ];
  const ramos = [
    { source: 'ini', target: 'se' },
    { source: 'se', target: 'aprovado', sourceHandle: 'sim' },
    { source: 'se', target: 'reprovado', sourceHandle: 'nao' },
  ];

  it.each([
    [{ nota: 8, motivo: 'x' }, ['ini', 'se', 'aprovado'], 8],
    [{ nota: 3, motivo: 'baixa' }, ['ini', 'se', 'reprovado'], 'baixa'],
  ])('com entrada %j só roda o ramo escolhido e entrega o dado, não o desvio', async (entrada, nos, saida) => {
    const { corpo, fecho } = await executar(condicao, ramos, entrada);
    expect((fecho?.trace as Linha[]).map((p) => p.node_id)).toEqual(nos);
    expect(corpo).toMatchObject({ status: 'completed', output: saida });
  });

  it('aresta sem marca é o "então": condição falsa para o caminho', async () => {
    const { fecho } = await executar(
      condicao.slice(0, 3),
      [ramos[0], { source: 'se', target: 'aprovado' }],
      { nota: 1 },
    );
    expect((fecho?.trace as Linha[]).map((p) => p.node_id)).toEqual(['ini', 'se']);
  });

  it('ciclo é recusado em vez de sumir com os nós', async () => {
    const { res, fecho } = await executar(condicao.slice(0, 3), [
      ...ramos.slice(0, 2),
      { source: 'aprovado', target: 'se' },
    ]);
    expect(res.status).toBe(502);
    expect(fecho?.error_message).toContain('ciclo');
  });

  it('nó de agente sem agente escolhido usa o do workflow, e o gasto é registrado', async () => {
    interceptarFetch(() => ia('pronto'));
    const { corpo } = await executar([{ id: 'a', type: 'agent', data: {} }], []);
    expect(corpo).toMatchObject({ output: 'pronto' });
    expect(gravado('usage_records', 'insert')[0]).toMatchObject({
      workspace_id: WS,
      agent_id: AGENTE,
      tokens: 110,
      metadata: { caller: 'agent-workflow-runner' },
    });
  });

  it('sem orçamento não chama a IA nem abre execução', async () => {
    semOrcamento();
    const chamadas = interceptarFetch(() => ia('pronto'));
    const { res } = await executar([{ id: 'a', type: 'agent', data: {} }], []);
    expect(res.status).toBe(402);
    expect(chamadas).toEqual([]);
    expect(gravado('agent_workflow_runs', 'insert')).toEqual([]);
  });
});

describe('graph-execute', () => {
  const grafo = (workspace_id = WS) => {
    estado.tabelas.agent_graphs = [
      {
        id: ID,
        workspace_id,
        entry_node_id: 'triagem',
        nodes: [
          { id: 'triagem', label: 'Triagem', agent_id: AGENTE },
          { id: 'bom', label: 'Bom' },
          { id: 'ruim', label: 'Ruim' },
        ],
        edges: [
          { from: 'triagem', to: 'ruim', condition: 'output.nota < 7' },
          { from: 'triagem', to: 'bom', condition: 'output.nota >= 7' },
        ],
      },
    ];
    estado.tabelas.agents = [{ id: AGENTE, name: 'Triador', workspace_id: WS }];
  };
  const executar = (autorizacao = membro()) =>
    edges.grafo(pedido({ graph_id: ID, input: 'oi' }, autorizacao));

  it('condição escrita como regra é avaliada, sem perguntar ao modelo', async () => {
    grafo();
    const chamadas = interceptarFetch(() => ia('{"nota": 9}'));
    expect((await executar()).status).toBe(200);
    const fecho = gravado('graph_executions', 'update').at(-1);
    expect((fecho?.trace as Linha[]).map((p) => p.node_id)).toEqual(['triagem', 'bom']);
    // Só os dois nós: a escolha do caminho não gastou chamada.
    expect(chamadas).toHaveLength(2);
    expect(gravado('usage_records', 'insert')).toHaveLength(2);
  });

  it('sem orçamento não abre execução', async () => {
    grafo();
    semOrcamento();
    expect((await executar()).status).toBe(402);
    expect(gravado('graph_executions', 'insert')).toEqual([]);
  });

  it('grafo de outro cliente responde 404 e nada é lido nem gravado dele', async () => {
    grafo(OUTRO_WS);
    const chamadas = interceptarFetch(() => ia('x'));
    expect((await executar()).status).toBe(404);
    expect(chamadas).toEqual([]);
    expect(estado.gravacoes).toEqual([]);
  });

  it.each([
    [400, [false]],
    [503, []],
  ])('recusa %i do provedor registra resultados de skill %j', async (status, esperado) => {
    grafo();
    estado.rpc.read_skillbook = () => ({ data: [{ skill_name: 'triagem', confidence: 0.9 }], error: null }); // prettier-ignore
    interceptarFetch(() => new Response('x', { status }));
    await executar();
    const registrados = estado.rpcChamadas.filter((c) => c.fn === 'record_agent_skill_outcome');
    expect(registrados.map((c) => c.args.p_success)).toEqual(esperado);
  });
});

describe('agent-eval-runner', () => {
  const preparar = (extra: Linha = {}) => {
    estado.tabelas.agent_eval_datasets = [
      { id: ID, workspace_id: WS, items: [{ input: 'oi', expected_output: 'olá' }], ...extra },
    ];
    estado.tabelas.agents = [{ id: AGENTE, workspace_id: WS, config: {} }];
    return interceptarFetch(() => ia('{"score": 1, "passed": true}'));
  };
  const avaliar = (autorizacao = membro(), cabecalhos = {}) =>
    edges.avaliador(pedido({ dataset_id: ID, agent_id: AGENTE }, autorizacao, cabecalhos));
  const fim = () =>
    vi.waitFor(() => expect(gravado('agent_eval_runs', 'update').at(-1)?.status).toBe('completed'));

  it('duas chamadas com a mesma chave pagam uma avaliação só', async () => {
    const chamadas = preparar();
    const quem = membro();
    const [a, b] = await Promise.all([
      avaliar(quem, { 'Idempotency-Key': 'k1' }),
      avaliar(quem, { 'Idempotency-Key': 'k1' }),
    ]);
    await fim();
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(gravado('agent_eval_runs', 'insert')).toHaveLength(1);
    expect(chamadas).toHaveLength(2); // agente e juiz do único item
  });

  it('registra o consumo do agente e o do juiz', async () => {
    preparar();
    await avaliar();
    await vi.waitFor(() => expect(gravado('usage_records', 'insert')).toHaveLength(2));
    await fim();
  });

  it('sem orçamento não cria avaliação', async () => {
    preparar();
    semOrcamento();
    expect((await avaliar()).status).toBe(402);
    expect(gravado('agent_eval_runs', 'insert')).toEqual([]);
  });

  it('dataset de outro cliente responde 404; sem sessão, 401', async () => {
    const chamadas = preparar({ workspace_id: OUTRO_WS });
    expect((await avaliar()).status).toBe(404);
    expect((await avaliar('Bearer lixo')).status).toBe(401);
    expect(chamadas).toEqual([]);
    expect(estado.gravacoes).toEqual([]);
  });

  it('recusa dataset acima do teto em vez de deixar a execução parada', async () => {
    preparar({ items: Array.from({ length: 101 }, () => ({ input: 'a', expected_output: 'b' })) });
    expect((await avaliar()).status).toBe(400);
  });
});
