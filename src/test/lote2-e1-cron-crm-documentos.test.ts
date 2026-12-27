/**
 * Cron, CRM e documentos: cron-executor (A0685/A0720), crm-cadence-runner (A0719), crm-bitrix-sync
 * (A0690), graph-execute (A0761/A0762/A0763) e doc-rechunk (A0725/DOC-RECHUNK-03).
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
  segredos,
  type Handler,
  type Linha,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '33333333-3333-4333-8333-333333333333';
const ID = '11111111-1111-4111-8111-111111111111';
const ONTEM = new Date(Date.now() - 86_400_000).toISOString();

const edges = {} as Record<'cron' | 'cadencia' | 'bitrix' | 'grafo' | 'rechunk', Handler>;

beforeAll(async () => {
  edges.cron = await carregarEdge('cron-executor');
  edges.cadencia = await carregarEdge('crm-cadence-runner');
  edges.bitrix = await carregarEdge('crm-bitrix-sync');
  edges.grafo = await carregarEdge('graph-execute');
  edges.rechunk = await carregarEdge('doc-rechunk');
});

let seq = 0;
const membro = () => {
  const id = `u-cron-${seq++}`;
  estado.tabelas.workspace_members = [
    ...(estado.tabelas.workspace_members ?? []),
    { id, user_id: id, workspace_id: WS },
  ];
  return `Bearer usuario:${id}`;
};

beforeEach(limparEstado);

describe('cron-executor', () => {
  const executar = async (agendamento: Linha, resposta: () => Response) => {
    estado.tabelas.cron_schedules = [
      { id: 's1', name: 'Diário', status: 'active', next_run_at: ONTEM, max_runs: null, workspace_id: WS, target_type: 'workflow', target_id: ID, target_config: {}, ...agendamento },
    ]; // prettier-ignore
    estado.rpc.verify_cron_token = () => ({ data: true, error: null });
    const chamadas = interceptarFetch(resposta);
    await edges.cron(pedido({}, '', { 'x-cron-secret': 's' }));
    return { chamadas, historico: gravado('cron_schedule_executions', 'insert')[0] };
  };

  it('manda o workspace do agendamento ao runner e grava o histórico visível', async () => {
    const { chamadas, historico } = await executar({}, () => new Response('{}'));
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({
      workflow_id: ID,
      workspace_id: WS,
    });
    expect(historico).toMatchObject({ workspace_id: WS, status: 'success' });
    expect(Date.parse(String(historico.started_at))).not.toBeNaN();
  });

  it('agendamento sem workspace falha sem chamar o runner', async () => {
    const { chamadas, historico } = await executar({ workspace_id: null }, () => new Response('{}'));
    expect(chamadas).toEqual([]);
    expect(historico).toMatchObject({ status: 'failed', error: 'Agendamento sem workspace' });
  });

  it('falha do runner fica como falha no histórico', async () => {
    const { historico } = await executar({}, () => new Response('{}', { status: 502 }));
    expect(historico).toMatchObject({ status: 'failed', error: 'Workflow runner returned 502' });
  });
});

describe('crm-cadence-runner', () => {
  beforeEach(() => {
    const inscricao = { status: 'active', next_run_at: ONTEM, cadence_id: 'cad1', deal_id: 'd1', contact_id: null, current_step: 1 }; // prettier-ignore
    estado.tabelas = {
      crm_cadence_enrollments: [
        { id: 'minha', workspace_id: WS, attempts: 0, ...inscricao },
        { id: 'alheia', workspace_id: OUTRO_WS, attempts: 0, ...inscricao },
      ],
      crm_cadences: [{ id: 'cad1', is_active: true, daily_send_cap: 0 }],
      crm_deals: [{ id: 'd1', title: 'Venda', status: 'open' }],
      crm_cadence_steps: [],
    };
  });
  const tentativas = (id: string) =>
    estado.tabelas.crm_cadence_enrollments.find((e) => e.id === id)?.attempts;

  it('rodada manual não toca na inscrição de outro workspace', async () => {
    const res = await edges.cadencia(pedido({ workspace_id: WS }, membro()));
    expect(await res.json()).toMatchObject({ summary: { claimed: 1, capped: 1 } });
    expect(estado.rpcChamadas).toEqual([]);
    expect(tentativas('alheia')).toBe(0);
    const alheia = estado.tabelas.crm_cadence_enrollments.find((e) => e.id === 'alheia');
    expect(alheia?.next_run_at).toBe(ONTEM);
  });

  it('teto diário adia sem gastar tentativa', async () => {
    await edges.cadencia(pedido({ workspace_id: WS }, membro()));
    expect(tentativas('minha')).toBe(0);
  });

  it('o cron continua reivindicando a fila de todos pela função do banco', async () => {
    estado.rpc.claim_due_cadence_enrollments = () => ({ data: [], error: null });
    await edges.cadencia(pedido({}, `Bearer ${CHAVE_DE_SERVICO}`));
    expect(estado.rpcChamadas.map((c) => c.fn)).toEqual(['claim_due_cadence_enrollments']);
  });
});

describe('crm-bitrix-sync — sonda', () => {
  const sondar = () => edges.bitrix(pedido({ workspace_id: WS, entities: [] }, membro()));

  it('com credencial responde o domínio sem consultar o Bitrix nem gravar atividade', async () => {
    segredos.BITRIX24_DOMAIN = 'promo.bitrix24.com.br';
    estado.rpc.workspace_secret_value = () => ({ data: 'token', error: null });
    const chamadas = interceptarFetch(() => new Response('{}'));
    const res = await sondar();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, domain: 'promo.bitrix24.com.br' });
    expect(chamadas).toEqual([]);
    expect(estado.gravacoes).toEqual([]);
  });

  it('sem credencial não diz que está conectado', async () => {
    segredos.BITRIX24_DOMAIN = 'promo.bitrix24.com.br';
    expect((await sondar()).ok).toBe(false);
  });
});

describe('graph-execute', () => {
  beforeEach(() => {
    estado.tabelas.agent_graphs = [
      { id: ID, workspace_id: WS, nodes: [{ id: 'n1', label: 'A' }], edges: [], entry_node_id: 'n1' }, // prettier-ignore
    ];
  });
  const corpo = { graph_id: ID, input: 'oi' };

  it('falha do modelo fecha a execução como falha, com o motivo', async () => {
    interceptarFetch(() => new Response('sem saldo', { status: 402 }));
    expect((await edges.grafo(pedido(corpo, membro()))).status).toBe(500);
    expect(gravado('graph_executions', 'update').at(-1)).toMatchObject({
      status: 'failed',
      error_message: 'LLM error 402: sem saldo',
    });
    expect(gravado('graph_executions', 'update').at(-1)?.ended_at).toBeTruthy();
  });

  it('custo sai da tabela de preço e a coluna inteira recebe o total arredondado', async () => {
    interceptarFetch(
      () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'fim' } }],
            usage: { prompt_tokens: 100_000, completion_tokens: 10_000, total_tokens: 110_000 },
          }),
        ),
    );
    const res = await edges.grafo(pedido(corpo, membro()));
    // 100 mil de entrada a US$ 0,15/1M + 10 mil de saída a US$ 0,60/1M = 2,1 centavos.
    expect((await res.json()).total_cost_cents).toBeCloseTo(2.1);
    expect(gravado('graph_executions', 'update').at(-1)).toMatchObject({ total_cost_cents: 2 });
  });

  it('um usuário que estoura a cota não bloqueia outro', async () => {
    interceptarFetch(
      () => new Response(JSON.stringify({ choices: [{ message: { content: 'fim' } }] })),
    );
    const primeiro = membro();
    const cabecalho = { apikey: 'chave-publica' };
    const status: number[] = [];
    for (let i = 0; i < 6; i++)
      status.push((await edges.grafo(pedido(corpo, primeiro, cabecalho))).status);
    expect(status).toEqual([200, 200, 200, 200, 200, 429]);
    expect((await edges.grafo(pedido(corpo, membro(), cabecalho))).status).toBe(200);
  });
});

describe('doc-rechunk', () => {
  beforeEach(() => {
    estado.tabelas = {
      documents: [
        {
          id: ID,
          title: 'Manual',
          chunk_size: 1000,
          chunk_overlap: 100,
          chunk_strategy: 'fixed',
          chunk_version: 1,
          parsed_text: 'Texto do manual de trocas. '.repeat(40),
          collection_id: 'col1',
          metadata: {},
          collections: { name: 'Trocas', knowledge_bases: { workspace_id: WS } },
        },
      ],
      chunks: [{ id: 'velho', document_id: ID, chunk_version: 1, is_active: true }],
    };
  });
  const rechunkar = () => edges.rechunk(pedido({ document_id: ID, chunk_size: 300 }, membro()));
  const ativos = () => estado.tabelas.chunks.filter((c) => c.is_active);

  it('os trechos novos nascem com dono e substituem os antigos', async () => {
    expect((await rechunkar()).status).toBe(200);
    expect(ativos().length).toBeGreaterThan(1);
    for (const c of ativos()) {
      expect(c).toMatchObject({ workspace_id: WS, chunk_version: 2 });
      expect(c.user_id).toMatch(/^u-cron-/);
    }
    expect(estado.tabelas.chunks.find((c) => c.id === 'velho')).toMatchObject({ is_active: false });
  });

  it('grava os novos antes de arquivar os antigos', async () => {
    await rechunkar();
    expect(estado.gravacoes.filter((g) => g.tabela === 'chunks').at(0)?.op).toBe('insert');
    expect(estado.gravacoes.filter((g) => g.tabela === 'chunks').at(-1)?.op).toBe('update');
  });

  it('sobra de tentativa interrompida não divide a versão com a nova', async () => {
    estado.tabelas.chunks.push({ id: 'sobra', document_id: ID, chunk_version: 2, is_active: true });
    await rechunkar();
    expect(new Set(ativos().map((c) => c.chunk_version))).toEqual(new Set([3]));
  });
});
