/**
 * Conhecimento e modelos: lacunas da base (KG-4, KG-5), tradução inteira (KT-4), busca por imagem com a
 * sessão da pessoa (SEC-10), fork que roda o agente (F28), treino restrito e pares DPO (HF-10, HF-6),
 * widget com histórico (I16), voz como áudio (P20) e latência no roteador (P10).
 */
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
  carregarEdge,
  CHAVE_DE_SERVICO,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore
// Cota por minuto não é o assunto destes testes.
vi.mock('../../supabase/functions/_shared/rate-limiter.ts', async (original) => ({
  ...(await original<object>()),
  checkRateLimit: () => ({ allowed: true, remaining: 1, resetMs: 0 }),
}));

const WS = '22222222-2222-4222-8222-222222222222';
const EU = '44444444-4444-4444-8444-444444444444';
const eu = `Bearer usuario:${EU}`;
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));

const BASE = '55555555-5555-4555-8555-555555555555';
const AGENTE = '66666666-6666-4666-8666-666666666666';
const FORK = '77777777-7777-4777-8777-777777777777';

let chamadas: ReturnType<typeof interceptarFetch>;
const autorizacao = (i: number) => new Headers(chamadas[i].init.headers).get('Authorization');
const chamar = async (edge: string, corpo: Linha, segredos: Record<string, string> = {}) => {
  const r = await (await carregarEdge(edge, segredos))(pedido(corpo, eu));
  return { status: r.status, corpo: (await r.json()) as Linha };
};

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    workspace_members: [{ id: 'm1', user_id: EU, workspace_id: WS }],
    knowledge_bases: [{ id: BASE, workspace_id: WS }],
    agents: [
      { id: AGENTE, name: 'Vendas', status: 'production', workspace_id: WS, config: { system_prompt: 'Venda.' } }, // prettier-ignore
    ],
  };
  estado.rpc.check_rate_limit_shared = () => ({ data: { allowed: true }, error: null });
  chamadas = interceptarFetch(() => json({ content: 'resposta', cost_usd: 0.01, model: 'm' }));
});

describe('lacunas da base de conhecimento', () => {
  const h = (query: string, confidence_score: number | null, created_at: string) => ({
    query,
    confidence_score,
    created_at,
  });

  it('usa a escala de 0 a 100 e não trata "não medido" como lacuna', async () => {
    const { agruparLacunas } = await carregar('kb-analyze-gaps/lacunas.ts');
    const lacunas = agruparLacunas(
      [h('Prazo?', 35, '2026-12-02'), h('Frete?', 80, '2026-12-02'), h('Cor?', null, '2026-12-02')],
      [],
    );
    expect(lacunas).toEqual([
      { query: 'Prazo?', query_normalized: 'prazo?', occurrences: 1, last_seen_at: '2026-12-02' },
    ]);
  });

  it('soma só o que apareceu depois da última análise', async () => {
    const { agruparLacunas } = await carregar('kb-analyze-gaps/lacunas.ts');
    const historico = [h('prazo?', 10, '2026-12-03'), h('Prazo? ', 10, '2026-12-01')];
    const [primeira] = agruparLacunas(historico, []);
    expect(primeira).toMatchObject({ occurrences: 2, last_seen_at: '2026-12-03' });
    expect(agruparLacunas(historico, [primeira])[0].occurrences).toBe(2);
    const comNova = [h('prazo?', 10, '2026-12-04'), ...historico];
    expect(agruparLacunas(comNova, [primeira])[0].occurrences).toBe(3);
  });

  it('grava em um lote só, com o trecho mais próximo da base', async () => {
    estado.tabelas.oracle_history = [
      { user_id: EU, ...h('prazo?', 10, '2026-12-03') },
      { user_id: EU, ...h('frete?', 20, '2026-12-03') },
    ];
    estado.rpc.match_documents = () => ({ data: [{ id: 'ch1', similarity: 0.31 }], error: null });
    chamadas = interceptarFetch((url) =>
      url.endsWith('/rag-embed-v2')
        ? json({ embeddings: [[1], [2]], model: 'q' })
        : json({ content: '{"topic":"Prazo","outline":[]}' }),
    );
    const { status } = await chamar('kb-analyze-gaps', { knowledge_base_id: BASE });
    expect(status).toBe(200);
    expect(gravado('kb_query_gaps', 'upsert')).toEqual([
      expect.objectContaining({ best_match_chunk_id: 'ch1', best_match_score: 0.31, occurrences: 1 }), // prettier-ignore
      expect.objectContaining({ query_normalized: 'frete?', workspace_id: WS }),
    ]);
    expect(chamadas.filter((c) => c.url.endsWith('/rag-embed-v2'))).toHaveLength(1);
  });
});

describe('tradução de artigo', () => {
  const doc = (text: string) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  const traduzir = (content: string) => {
    estado.tabelas.kb_articles = [
      { id: BASE, title: 'Prazo', language: 'pt', content_json: doc('Olá'), knowledge_bases: { workspace_id: WS } }, // prettier-ignore
    ];
    chamadas = interceptarFetch(() => json({ content }));
    return chamar('kb-translate-article', { article_id: BASE, target_language: 'en' });
  };

  it.each([
    ['cortada no meio', '{"title":"Deadline","content":{"type":"doc","content":[{"ty'],
    ['sem o corpo', '{"title":"Deadline","content":{}}'],
    ['sem o título', JSON.stringify({ content: doc('Hello') })],
    ['com nó sem tipo', '{"title":"D","content":{"type":"doc","content":[{"text":"x"}]}}'],
  ])('resposta %s não vira tradução salva', async (_caso, content) => {
    expect((await traduzir(content)).status).toBe(502);
    expect(gravado('kb_translations')).toHaveLength(0);
  });

  it('tradução inteira é salva', async () => {
    const inteira = JSON.stringify({ title: 'Deadline', content: doc('Hello') });
    expect((await traduzir(inteira)).status).toBe(200);
    expect(gravado('kb_translations')[0]).toMatchObject({ translated_title: 'Deadline' });
  });
});

describe('busca por imagem', () => {
  const imagem = { image: 'QUJD'.repeat(40) };
  const responder = (busca: () => Response) => {
    chamadas = interceptarFetch((url) =>
      url.endsWith('/semantic-search')
        ? busca()
        : json({ choices: [{ message: { content: 'caneca branca' } }] }),
    );
  };

  it('busca com a sessão da pessoa, não com a chave de serviço', async () => {
    responder(() => json({ results: [{ chunk_id: 'c' }], total: 1 }));
    expect((await chamar('visual-search', imagem)).corpo).toMatchObject({ total: 1 });
    expect(autorizacao(1)).toBe(eu);
  });

  it('busca recusada aparece como erro, não como zero resultados', async () => {
    responder(() => json({ error: 'Unauthorized' }, 401));
    expect((await chamar('visual-search', imagem)).status).toBe(502);
  });
});

describe('fork de execução', () => {
  const comFork = (resto: Linha = {}) => {
    estado.tabelas.replay_forks = [
      {
        id: FORK,
        user_id: EU,
        workspace_id: WS,
        parent_agent_id: AGENTE,
        status: 'pending',
        override_input: 'e se forem 500?',
        state_snapshot: [
          { step_index: 0, decision_type: 'tool_call', decision_rationale: 'consultou preço', state_after: { preco: 5 }, chain_hash: 'abc' }, // prettier-ignore
        ],
        ...resto,
      },
    ];
  };

  it('roda o agente original com o contexto e a entrada nova', async () => {
    comFork();
    const { corpo } = await chamar('replay-fork-execute', { fork_id: FORK });
    expect(corpo).toMatchObject({ success: true, total_steps: 2, cost_usd: 0.01 });
    const enviado = chamadas[0].corpo as { messages: Linha[]; temperature: number };
    expect(enviado).toMatchObject({ agent_id: AGENTE, workspace_id: WS, temperature: 0 });
    expect(String(enviado.messages[0].content)).toMatch(/Venda\.[\s\S]*consultou preço/);
    expect(enviado.messages[1].content).toBe('e se forem 500?');
    const fork = estado.tabelas.replay_forks[0] as { result: { steps: Linha[] } } & Linha;
    expect(fork.status).toBe('completed');
    expect(fork.result.steps[0]).toMatchObject({ previous_hash: 'abc', state_after: { output: 'resposta' } }); // prettier-ignore
  });

  it('falha do modelo e agente inexistente deixam o fork como falho, com o motivo', async () => {
    comFork();
    chamadas = interceptarFetch(() => json({ error: 'x' }, 402));
    const recusado = await chamar('replay-fork-execute', { fork_id: FORK });
    expect(recusado.corpo).toMatchObject({ success: false, error: expect.stringMatching(/Orçamento/) }); // prettier-ignore
    expect(estado.tabelas.replay_forks[0]).toMatchObject({ status: 'failed' });
    comFork({ parent_agent_id: FORK });
    expect((await chamar('replay-fork-execute', { fork_id: FORK })).corpo.success).toBe(false);
    comFork({ status: 'running' });
    expect((await chamar('replay-fork-execute', { fork_id: FORK })).status).toBe(409);
  });
});

describe('treino no Hugging Face', () => {
  it('só administrador inicia, e com orçamento', async () => {
    let admin = false;
    estado.rpc.is_workspace_admin = (a, chave) => ({
      data: admin && chave === `usuario:${a._user_id}`,
      error: null,
    });
    expect((await chamar('hf-autotrain', { action: 'start_training' })).status).toBe(403);
    admin = true;
    estado.rpc.check_budget = () => ({ data: { configured: true, allowed: false }, error: null });
    expect((await chamar('hf-autotrain', { action: 'start_training' })).status).toBe(402);
    expect(chamadas).toHaveLength(0);
  });

  it('o par DPO junta a resposta aprovada e a reprovada da mesma pergunta', async () => {
    const { paresDeDpo } = await carregar('hf-autotrain/dpo.ts');
    const t = (user_message: string, content: string, user_feedback: string) => ({
      input: { user_message },
      output: { content },
      metadata: { user_feedback },
    });
    const { completePairs, partialPairs } = paresDeDpo([
      t('Qual o prazo?', '10 dias', 'positive'),
      t('qual o  prazo?', 'não sei', 'negative'),
      t('Tem azul?', 'tem', 'positive'),
      t('Tem verde?', 'tem', 'positive'),
      t('Tem verde?', 'tem', 'negative'),
    ]);
    expect(completePairs).toEqual([
      { prompt: 'Qual o prazo?', chosen: '10 dias', rejected: 'não sei' },
    ]);
    expect(partialPairs.map((p: Linha) => p.prompt)).toEqual(['Tem azul?', 'Tem verde?']);
  });
});

describe('widget de chat', () => {
  const SESSAO = '88888888-8888-4888-8888-888888888888';
  const conversar = async (session_id?: string) => {
    const edge = await carregarEdge('widget-proxy');
    const corpo = JSON.stringify({ agent_id: AGENTE, message: 'e em azul?', session_id });
    const url = 'https://p.supabase.co/functions/v1/widget-proxy/chat';
    return (await edge(new Request(url, { method: 'POST', body: corpo }))).json() as Promise<Linha>;
  };
  const enviadas = () => (chamadas.at(-1)!.corpo.messages as Linha[]).map((m) => m.content);

  beforeEach(() => {
    estado.tabelas.sessions = [{ id: SESSAO, agent_id: AGENTE, workspace_id: WS }];
    estado.tabelas.session_traces = [
      { session_id: SESSAO, agent_id: AGENTE, input: { message: 'Sistema de origem: widget-proxy\n\nPedido: tem caneca?' }, output: { content: 'temos' } }, // prettier-ignore
    ];
  });

  it('a segunda mensagem leva a conversa anterior, pela porta de serviço', async () => {
    expect(await conversar(SESSAO)).toEqual({ response: 'resposta', session_id: SESSAO });
    expect(enviadas().slice(1, 3)).toEqual(['tem caneca?', 'temos']);
    expect(autorizacao(0)).toBe(`Bearer ${CHAVE_DE_SERVICO}`);
    expect(chamadas[0].corpo).toMatchObject({ workspace_id: WS, session_id: SESSAO });
  });

  it('sessão de outro agente ou inventada começa conversa nova', async () => {
    estado.tabelas.sessions[0].agent_id = FORK;
    expect((await conversar(SESSAO)).session_id).not.toBe(SESSAO);
    expect(enviadas()).toHaveLength(2);
    expect((await conversar('widget-test-1')).session_id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('voz', () => {
  it('manda a gravação no campo de áudio, com o formato lido dos bytes', async () => {
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64');
    chamadas = interceptarFetch(() => json({ choices: [{ message: { content: 'oi' } }] }));
    await chamar('voice-transcribe', { audio_base64: webm }, { OPENROUTER_API_KEY: 'or' });
    const mensagens = chamadas[0].corpo.messages as Array<{ content: unknown }>;
    expect(mensagens[1].content).toContainEqual({
      type: 'input_audio',
      input_audio: { data: webm, format: 'webm' },
    });
  });
});

describe('roteador de modelos', () => {
  it('a latência medida desempata a favor do mais rápido; sem medida vale o preço', async () => {
    const { ordenarPorCustoELatencia } = await carregar('smart-model-router/index.ts');
    const modelos = [{ id: 'barato' }, { id: 'rapido' }];
    const preco = (id: string) => (id === 'barato' ? 1 : 1.2);
    const primeiro = (medidas: Array<[string, number]>) =>
      ordenarPorCustoELatencia(modelos, new Map(medidas), preco)[0].id;
    expect(primeiro([])).toBe('barato');
    expect(primeiro([['barato', 9000], ['rapido', 1000]])).toBe('rapido'); // prettier-ignore
  });
});
