/**
 * Conhecimento e busca: cerebro-brain grava relações, junta duplicadas e busca pela pergunta
 * (CB-03/06/09/10/12, P11), global-search aceita qualquer texto e diz o que falhou (GS-03/04, P32),
 * datahub-query confere a permissão no servidor (DQ-12), datahub-mcp-server cruza bancos (DM-01),
 * eval-judge escopo e modo pareado (EJ-05/06/07) e eval-engine-v2 diz como mediu (EVAL2-03).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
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

const edges = {} as Record<'cerebro' | 'busca' | 'datahub' | 'mcp' | 'juiz' | 'ragas', Handler>;

beforeAll(async () => {
  edges.cerebro = await carregarEdge('cerebro-brain');
  edges.busca = await carregarEdge('global-search');
  edges.datahub = await carregarEdge('datahub-query');
  edges.mcp = await carregarEdge('datahub-mcp-server');
  edges.juiz = await carregarEdge('eval-judge');
  edges.ragas = await carregarEdge('eval-engine-v2');
});

beforeEach(limparEstado);

describe('cerebro-brain', () => {
  const chamar = async (corpo: Linha, quem = membro()) => {
    const res = await edges.cerebro(pedido(corpo, quem));
    return { status: res.status, corpo: await res.json() };
  };

  it('grava só relação entre entidades extraídas, sem força inventada', async () => {
    const relacoes = [
      { origem: 'João', relacao: 'Trabalha em', destino: 'ACME' },
      { origem: 'João', relacao: 'conhece', destino: 'Fulano que não está no texto' },
      { origem: 'ACME', relacao: 'é', destino: 'ACME' },
    ];
    interceptarFetch((_url, init) => {
      const [sistema] = JSON.parse(String(init.body)).messages;
      return sistema.content.includes('Você liga entidades')
        ? json({ content: JSON.stringify(relacoes), cost_usd: 0.002 })
        : json({ content: 'Pessoa: João\nEmpresa: ACME', cost_usd: 0.001 });
    });
    const { corpo } = await chamar({ action: 'auto_extract', text: 'João trabalha na ACME.', extract_type: 'facts' }); // prettier-ignore
    expect(corpo.graph).toEqual({ novas: 2, atualizadas: 0, relacoes: 1 });
    expect(corpo.cost_usd).toBeCloseTo(0.003);
    const gravadas = gravado('knowledge_relations', 'insert');
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]).toMatchObject({ relation_type: 'trabalha em', workspace_id: WS });
    expect(gravadas[0]).not.toHaveProperty('strength');
  });

  it('sem o modelo, a extração segue e o grafo liga quem está na mesma frase', async () => {
    interceptarFetch((_url, init) =>
      String(init.body).includes('Você liga entidades')
        ? json({}, 402)
        : json({ content: 'Pessoa: João\nEmpresa: ACME' }),
    );
    const { status, corpo } = await chamar({ action: 'auto_extract', text: 'João e ACME', extract_type: 'facts' }); // prettier-ignore
    expect(status).toBe(200);
    expect(corpo.graph).toMatchObject({ novas: 2, relacoes: 1 });
    expect(gravado('knowledge_relations', 'insert')[0]).toMatchObject({
      relation_type: 'mencionado_junto',
      workspace_id: WS,
    });
  });

  it('duplicada por acento ou caixa é apontada, e juntar move a relação sem apagar ninguém', async () => {
    estado.tabelas.knowledge_entities = [
      { id: ID, name: 'Gráfica São João', entity_type: 'Empresa', workspace_id: WS },
      { id: AGENTE, name: 'grafica  sao joao', entity_type: 'empresa', workspace_id: WS },
    ];
    estado.tabelas.knowledge_relations = [{ id: 'r1', source_id: AGENTE, target_id: 'x', workspace_id: WS }];
    const antes = await chamar({ action: 'entity_resolution' });
    expect(antes.corpo.conflicts).toEqual([expect.objectContaining({ id: AGENTE, primary_id: ID })]);

    const juncao = await chamar({ action: 'merge_entities', primary_id: ID, merged_ids: [AGENTE] });
    expect(juncao.corpo).toMatchObject({ merged: 1 });
    expect(estado.tabelas.knowledge_relations[0].source_id).toBe(ID);
    expect(estado.tabelas.knowledge_entities).toHaveLength(2);
    expect(gravado('entity_resolution_logs', 'insert')[0]).toMatchObject({
      primary_entity_id: ID,
      merged_entity_id: AGENTE,
    });
    expect((await chamar({ action: 'entity_resolution' })).corpo.conflicts).toEqual([]);
  });

  it('o sandbox responde com o trecho que tem a ver com a pergunta', async () => {
    estado.tabelas.chunks = [
      { id: 'c1', content: 'Trecho qualquer.', is_active: true, workspace_id: WS },
      { id: 'c2', content: 'Troca em 7 dias.', is_active: true, workspace_id: WS, document_id: 'd1' },
    ];
    estado.tabelas.documents = [{ id: 'd1', title: 'Trocas', workspace_id: WS }];
    estado.rpc.match_chunks = () => ({ data: [{ id: 'c2', document_id: 'd1' }], error: null });
    const chamadas = interceptarFetch((url) =>
      url.endsWith('/rag-embed-v2')
        ? json({ embeddings: [[0.1]], degraded: false })
        : json({ content: 'Sete dias.' }),
    );
    const { corpo } = await chamar({ action: 'brain_sandbox', query: 'prazo de troca', context_mode: 'rag_only' }); // prettier-ignore
    expect(corpo.sources[0]).toEqual({ chunk_id: 'c2', document_title: 'Trocas' });
    expect(String(chamadas.at(-1)?.init.body)).toContain('Troca em 7 dias.');
  });

  it('especialistas vêm por assunto, incluindo o nome da base que consultam', async () => {
    estado.tabelas.agents = [
      { id: 'a1', name: 'Atendente', mission: 'Fala com cliente', workspace_id: WS, config: {} },
      { id: 'a2', name: 'Assistente', mission: 'Ajuda', workspace_id: WS, config: { rag_knowledge_bases: ['kb1'] } },
    ]; // prettier-ignore
    estado.tabelas.knowledge_bases = [{ id: 'kb1', name: 'Gravação a laser', workspace_id: WS }];
    const { corpo } = await chamar({ action: 'expert_discovery', query: 'gravacao laser' });
    expect(corpo.experts.map((e: Linha) => e.id)).toEqual(['a2']);
  });

  it('knowledge_decay responde, em vez de "ação desconhecida"', async () => {
    expect((await chamar({ action: 'knowledge_decay' })).status).toBe(200);
  });
});

describe('global-search', () => {
  const buscar = async (query: string) => {
    const res = await edges.busca(pedido({ query, semantic: true }, membro()));
    return { status: res.status, corpo: await res.json() };
  };

  it('vírgula, parêntese e aspas no texto não quebram o filtro', async () => {
    await buscar('Silva, João (SP) "VIP"');
    const filtros = estado.filtrosOr.filter((f) => f.includes('ilike'));
    expect(filtros.length).toBeGreaterThan(5);
    // Tirando os valores entre aspas, sobra só a gramática do filtro.
    for (const f of filtros) expect(f.replace(/"[^"]*"/g, '')).toMatch(/^[\w.]+(,[\w.]+)*$/);
  });

  it('fonte que falhou aparece na resposta, e as outras seguem', async () => {
    estado.comErro.add('documents');
    const { status, corpo } = await buscar('caneca');
    expect(status).toBe(200);
    expect(corpo.failed_sources).toEqual(['documents']);
  });

  it('acha em trechos, notas e memórias', async () => {
    estado.tabelas.chunks = [{ id: 'c1', content: 'A caneca azul esgotou.', is_active: true }];
    estado.tabelas.agent_memories = [{ id: 'm1', content: 'Cliente gosta de caneca.' }];
    interceptarFetch(() => json({}, 503));
    const { corpo } = await buscar('caneca');
    expect(corpo.results.map((r: Linha) => r.type).sort()).toEqual(['chunk', 'memory']);
  });

  it('sem orçamento a busca continua, sem o re-rank pago', async () => {
    estado.tabelas.agents = [{ id: 'a1', name: 'x' }];
    estado.tabelas.chunks = [
      { id: 'c1', content: 'caneca 1', is_active: true },
      { id: 'c2', content: 'caneca 2', is_active: true },
    ];
    semOrcamento();
    const chamadas = interceptarFetch(() => ia('x'));
    expect((await buscar('caneca')).corpo).toMatchObject({ mode: 'lexical-fallback-budget' });
    expect(chamadas).toEqual([]);
  });
});

describe('DataHub', () => {
  beforeEach(() => {
    for (const s of ['BANCODADOSCLIENTES', 'FUCHSIAKITE', 'GESTAO', 'BACKUP']) {
      segredos[`DATAHUB_URL_${s}`] = 'https://outro.supabase.co';
      segredos[`DATAHUB_ANON_KEY_${s}`] = 'chave';
    }
    estado.tabelas.products = [{ id: 'p1', name: 'Caneca' }];
  });
  const consultar = async () =>
    (await edges.datahub(pedido({ action: 'query_entity', entity: 'produto' }, membro()))).status;

  it('quem só está logado não lê registro; administrador e quem tem datahub.read leem', async () => {
    expect(await consultar()).toBe(403);
    estado.rpc.is_workspace_admin = () => ({ data: true, error: null });
    expect(await consultar()).toBe(200);
    estado.rpc.is_workspace_admin = () => ({ data: false, error: null });
    estado.rpc.user_has_permission = (a) => ({ data: a.p_permission_key === 'datahub.read', error: null });
    expect(await consultar()).toBe(200);
  });
});

describe('eval-judge', () => {
  const julgar = async (corpo: Linha, juizDiz = '{"winner":"A"}') => {
    interceptarFetch((url) =>
      url.includes('/llm-gateway') ? json({ content: 'resposta do agente' }) : ia(juizDiz),
    );
    const res = await edges.juiz(pedido({ agent_id: AGENTE, ...corpo }, membro()));
    return { status: res.status, corpo: await res.json() };
  };
  beforeEach(() => {
    estado.tabelas.agents = [{ id: AGENTE, name: 'Vendas', workspace_id: WS, config: {} }];
  });

  it('pareado: alterna a posição e mede taxa de vitória', async () => {
    const caso = (id: string) => ({ id, input: 'oi', expected_output: 'referência' });
    const { corpo } = await julgar({ mode: 'pairwise', test_cases: [caso('1'), caso('2')] });
    // O juiz sempre escolhe A: no 1º caso A é o agente; no 2º, a referência.
    expect(corpo.results.map((r: Linha) => (r.scores as Linha).winner)).toEqual(['agent', 'reference']);
    expect(corpo.pass_rate).toBe(0.5);
  });

  it('registra o gasto do juiz no workspace do agente', async () => {
    await julgar({ test_cases: [{ input: 'oi' }] }, '{"overall": 4}');
    expect(gravado('usage_records', 'insert')[0]).toMatchObject({
      workspace_id: WS,
      metadata: { caller: 'eval-judge', provider: 'huggingface' },
    });
  });

  it('dataset de outro cliente não é avaliado com o agente deste', async () => {
    estado.tabelas.evaluation_datasets = [{ id: ID, workspace_id: OUTRO_WS }];
    estado.tabelas.test_cases = [{ id: 't', dataset_id: ID, input: 'segredo' }];
    expect((await julgar({ dataset_id: ID })).status).toBe(404);
  });

  it('sem HF_API_TOKEN usa a chave do workspace em vez de cair', async () => {
    const token = segredos.HF_API_TOKEN;
    delete segredos.HF_API_TOKEN;
    estado.rpc.workspace_secret_value = (a) => ({
      data: a.p_key_name === 'openai_api_key' ? 'chave-do-cliente' : null,
      error: null,
    });
    try {
      const { corpo } = await julgar({ test_cases: [{ input: 'oi' }] }, '{"overall": 4}');
      expect(corpo).toMatchObject({ judge_model: 'gpt-4o-mini', cases_without_score: 0 });
    } finally {
      segredos.HF_API_TOKEN = token;
    }
  });
});

describe('eval-engine-v2', () => {
  it('diz quando a nota saiu de comparação de palavras, e não do juiz', async () => {
    interceptarFetch(() => json({}, 503));
    const caso = { query: 'prazo?', answer: 'prazo de 10 dias', contexts: ['prazo de 10 dias'] };
    const res = await edges.ragas(pedido({ test_cases: [caso] }, membro()));
    expect(await res.json()).toMatchObject({
      judge: { method: 'lexical', llm_cases: 0, lexical_cases: 1 },
      cases: [{ query: 'prazo?', method: 'lexical' }],
    });
  });
});

describe('datahub-mcp-server — cross_reference', () => {
  it('é recusado para quem não é administrador da plataforma', async () => {
    const corpo = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cross_reference', arguments: {} } }; // prettier-ignore
    expect((await edges.mcp(pedido(corpo, membro()))).status).toBe(401);
  });

  it('devolve os registros com a mesma chave nas duas entidades', async () => {
    estado.rpc.is_platform_admin = () => ({ data: true, error: null });
    estado.tabelas.profiles = [
      { id: 'col1', email: 'ana@promo.com' },
      { id: 'col2', email: 'beto@promo.com' },
    ];
    estado.tabelas.contacts = [{ id: 'con9', email: 'ana@promo.com' }];
    const args = { source_entity: 'Colaboradores', target_entity: 'Contatos', match_field: 'email' };
    const corpo = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cross_reference', arguments: args } }; // prettier-ignore
    const { result } = await (await edges.mcp(pedido(corpo, membro()))).json();
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      matches: [{ value: 'ana@promo.com', source_ids: ['col1'], target_id: 'con9' }],
      truncated: false,
    });
  });
});
