/**
 * Avaliação: a tela do RAGAS manda só as perguntas e o agente responde na edge (A0679); no
 * eval-judge, recusa do gateway não vira nota 0 do agente (A0726).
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
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const AGENTE = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';

let ragas: Handler;
let juiz: Handler;

beforeAll(async () => {
  ragas = await carregarEdge('eval-engine-v2');
  juiz = await carregarEdge('eval-judge');
});

let seq = 0;
const usuario = () => {
  const id = `u-aval-${seq++}`;
  estado.tabelas.workspace_members.push({ id, user_id: id, workspace_id: WS });
  return `Bearer usuario:${id}`;
};

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    workspace_members: [],
    agents: [{ id: AGENTE, name: 'Vendas', workspace_id: WS, config: { system_prompt: 'Você vende canecas.' } }], // prettier-ignore
  };
  estado.rpc.get_user_workspace_ids = () => ({ data: [WS], error: null });
});

const mensagens = (init: RequestInit) =>
  JSON.parse(String(init.body)).messages as Array<{ role: string; content: string }>;
const ehJuiz = (init: RequestInit) => mensagens(init)[0].content.includes('evaluation judge');
const notas = {
  faithfulness: 0.9,
  answer_relevancy: 0.8,
  context_precision: 0.7,
  context_recall: 0.6,
  answer_correctness: 0.5,
};

describe('RAGAS só com a pergunta', () => {
  // Exatamente o que RAGASMetricsPanel manda.
  const corpo = {
    workspace_id: WS,
    agent_id: AGENTE,
    test_cases: [{ query: 'Qual o prazo?', answer: '', contexts: [] }],
    run_ragas: true,
  };
  let respostaDoAgente: () => Response;
  let chamadas: Array<{ url: string; init: RequestInit }>;

  beforeEach(() => {
    respostaDoAgente = () => new Response(JSON.stringify({ content: 'O prazo é 10 dias.' }));
    chamadas = interceptarFetch((_url, init) =>
      ehJuiz(init)
        ? new Response(JSON.stringify({ content: JSON.stringify(notas) }))
        : respostaDoAgente(),
    );
  });

  it('o agente responde com a base dele e a resposta é avaliada e gravada', async () => {
    estado.rpc.agent_knowledge_context = () => ({
      data: [{ contexto: 'Prazo: 10 dias.\n\n---\n\nFrete por conta do cliente.', regras_fixas: ['Não prometa desconto'] }],
      error: null,
    }); // prettier-ignore
    const res = await ragas(pedido(corpo, usuario()));
    expect(res.status).toBe(200);
    const { persisted, ragas: medidas } = await res.json();
    expect(persisted).toBe(true);
    expect(medidas).toMatchObject({ faithfulness: 0.9, context_recall: 0.6, sample_count: 1 });

    const [aoAgente, aoJuiz] = chamadas.map((c) => mensagens(c.init));
    expect(aoAgente[0].content).toContain('Você vende canecas.');
    expect(aoAgente[0].content).toContain('Não prometa desconto');
    expect(aoAgente[0].content).toContain('Prazo: 10 dias.');
    expect(aoJuiz[0].content).toContain('ANSWER: O prazo é 10 dias.');
    expect(aoJuiz[0].content).toContain('[2] Frete por conta do cliente.');
  });

  it('sem base e sem resposta esperada, o que não foi medido volta nulo e fora da média', async () => {
    const { ragas: medidas } = await (await ragas(pedido(corpo, usuario()))).json();
    expect(medidas).toMatchObject({
      answer_relevancy: 0.8,
      faithfulness: null,
      context_precision: null,
      context_recall: null,
      answer_correctness: null,
      overall_score: 0.8,
    });
  });

  it.each([
    ['recusa do gateway', () => new Response('{}', { status: 402 })],
    ['resposta vazia', () => new Response(JSON.stringify({ content: '' }))],
  ])('%s não gera nota nem linha', async (_caso, resposta) => {
    respostaDoAgente = resposta;
    expect((await ragas(pedido(corpo, usuario()))).status).toBe(502);
    expect(gravado('eval_runs', 'insert')).toEqual([]);
  });

  it('agente que o usuário não enxerga responde 404', async () => {
    estado.tabelas.agents = [];
    expect((await ragas(pedido(corpo, usuario()))).status).toBe(404);
  });

  it('caso com resposta pronta segue sem chamar o agente', async () => {
    const pronto = { test_cases: [{ query: 'q', answer: 'a', contexts: ['c'] }] };
    expect((await ragas(pedido(pronto, usuario()))).status).toBe(200);
    expect(chamadas).toHaveLength(1);
  });
});

describe('eval-judge', () => {
  const corpo = {
    agent_id: AGENTE,
    evaluation_run_id: RUN,
    test_cases: [
      { id: 'c1', input: 'primeira' },
      { id: 'c2', input: 'segunda' },
      { id: 'c3', input: 'terceira' },
    ],
  };
  const doJuiz = () =>
    new Response(JSON.stringify({ choices: [{ message: { content: '{"overall": 4}' } }] }));
  const rodar = (gateway: (entrada: string) => Response) => {
    const chamadas = interceptarFetch((url, init) =>
      url.endsWith('/llm-gateway') ? gateway(mensagens(init)[1].content) : doJuiz(),
    );
    return { chamadas, resposta: juiz(pedido(corpo, usuario())) };
  };
  const ok = () => new Response(JSON.stringify({ content: 'resposta' }));

  it.each([402, 403])('%i do gateway encerra a execução como falha, sem nota', async (status) => {
    const { chamadas, resposta } = rodar((entrada) =>
      entrada === 'primeira' ? ok() : new Response('{}', { status }),
    );
    expect((await resposta).status).toBe(502);
    // Parou na recusa: a terceira pergunta nem foi enviada.
    expect(chamadas.filter((c) => c.url.endsWith('/llm-gateway'))).toHaveLength(2);
    expect(gravado('evaluation_runs', 'update')[0]).toMatchObject({
      status: 'failed',
      pass_rate: null,
      results: { judge_average: null, cases_without_score: 2 },
    });
  });

  it('falha de um caso só não puxa a média dos outros para baixo', async () => {
    const { resposta } = rodar((entrada) =>
      entrada === 'segunda' ? new Response('{}', { status: 500 }) : ok(),
    );
    expect(await (await resposta).json()).toMatchObject({
      average_score: 4,
      cases_without_score: 1,
    });
    expect(gravado('evaluation_runs', 'update')[0]).toMatchObject({ status: 'completed', pass_rate: 0.8 }); // prettier-ignore
  });
});
