/**
 * Oráculo: consenso que ninguém mediu não vira número (P01), o modelo mostrado é o que respondeu
 * (P02, ORC-a), as citações abrem a opinião citada (P04), troca de modelo atual (ORC-b) e a pesquisa
 * só lista endereço como fonte e cabe no tempo da edge (ORR-d, ORR-g).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
  carregarEdge,
  estado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Handler,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({ timingSafeEqual: () => true })); // prettier-ignore
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

let proximo = 0;
const meu = (corpo: Linha, cabecalhos: Record<string, string> = {}) =>
  pedido(corpo, `Bearer usuario:o${++proximo}`, cabecalhos);

beforeEach(() => limparEstado());

describe('conselho', () => {
  let conselho: Handler;
  beforeAll(async () => {
    conselho = await carregarEdge('oracle-council');
  });

  const membros = [
    { model: 'openai/gpt-4o', persona: 'Financeiro' },
    { model: 'anthropic/claude-3-5-sonnet', persona: 'Vendas' },
  ];
  type Mensagens = Array<{ role: string; content: string }>;
  const papel = (corpo: Linha) => {
    const sistema = (corpo.messages as Mensagens)[0].content;
    if (sistema.includes('avaliador imparcial')) return 'revisor';
    return sistema.includes('Chairman') ? 'presidente' : 'membro';
  };
  /** Cada papel responde o seu; por padrão tudo sai do modelo da plataforma. */
  const comGateway = (respostas: Partial<Record<string, (c: Linha) => Response>>) =>
    interceptarFetch((_url, init) => {
      const corpo = JSON.parse(String(init.body)) as Linha;
      const quem = papel(corpo);
      return (
        respostas[quem]?.(corpo) ??
        json({ content: `fala do ${quem}`, model: 'deepseek-flash', cost_usd: 0.1, tokens: { total: 10 } }) // prettier-ignore
      );
    });
  const revisao = (extra: object = {}) =>
    json({
      content: JSON.stringify({
        consensus_degree: 60,
        consensus_points: [
          {
            claim: 'vale a pena',
            category: 'opinion',
            consensusLevel: 'strong',
            positions: [{ response: 'B', position: 'agree', detail: 'sim' }],
          },
        ],
        ...extra,
      }),
      cost_usd: 0.1,
    });
  const perguntar = async (extra: Linha = {}) =>
    (await conselho(meu({ query: 'vale a pena?', members: membros, ...extra }))).json();

  it.each([
    ['a revisão falha', () => json({ error: 'fora do ar' }, 500)],
    ['o revisor não devolve JSON', () => json({ content: 'não sei avaliar' })],
    ['o revisor devolve número impossível', () => revisao({ consensus_degree: 900 })],
  ])('quando %s, confiança e consenso ficam sem medir', async (_caso, revisor) => {
    comGateway({ revisor });
    expect(await perguntar()).toMatchObject({
      final_response: 'fala do presidente',
      confidence_score: null,
      consensus_degree: null,
    });
  });

  it('sem revisão pedida também não há número', async () => {
    comGateway({});
    expect((await perguntar({ enable_peer_review: false })).consensus_degree).toBeNull();
  });

  it('com revisão, o número é o do revisor e a matriz sabe de quem é cada posição', async () => {
    comGateway({ revisor: () => revisao() });
    const r = await perguntar();
    expect(r).toMatchObject({ consensus_degree: 60, confidence_score: 64 });
    expect(r.consensus_points[0].modelPositions).toEqual([
      { model: 'Membro 2 · Vendas', position: 'agree', detail: 'sim', confidence: 0 },
    ]);
  });

  it('mostra o modelo que respondeu e avisa que é um só', async () => {
    comGateway({});
    const r = await perguntar();
    expect(r.stage1_results[0]).toMatchObject({
      model: 'deepseek-flash',
      original_model: 'openai/gpt-4o',
      persona: 'Financeiro',
      model_replaced: true,
      failover: false,
    });
    expect(r.single_model).toBe('deepseek-flash');
  });

  it('modelos diferentes não recebem o aviso, e o custo soma revisão e síntese', async () => {
    comGateway({
      membro: (c) => json({ content: 'opinião', model: c.model, cost_usd: 0.1 }),
      revisor: () => revisao(),
    });
    const r = await perguntar();
    expect(r.single_model).toBeNull();
    expect(r.metrics.total_cost_usd).toBeCloseTo(0.4);
    expect(r.metrics.distinct_models).toBe(2);
  });

  it('modelo que falhou é trocado por outro do mesmo porte, de outro provedor', async () => {
    const { proximoModelo } = await carregar('oracle-council/conselho.ts');
    expect(proximoModelo('openai/gpt-4o')).toBe('anthropic/claude-opus-4.6');
    expect(proximoModelo('openai/gpt-4o-mini')).toBe('anthropic/claude-haiku-4.5');
    expect(proximoModelo('google/gemini-1.5-flash')).toBe('openai/gpt-5-mini');

    comGateway({
      membro: (c) =>
        c.model === 'openai/gpt-4o'
          ? json({ error: 'x' }, 500)
          : json({ content: 'ok', model: c.model, cost_usd: 0 }),
    });
    const [primeiro] = (await perguntar()).stage1_results;
    expect(primeiro).toMatchObject({ success: true, failover: true });
  });

  it('o stream manda o mesmo resultado, com o andamento', async () => {
    comGateway({ revisor: () => revisao() });
    const res = await conselho(
      meu({ query: 'vale a pena?', members: membros }, { accept: 'text/event-stream' }),
    );
    const eventos = (await res.text())
      .split('\n\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l.slice(6)) as { type: string; data: Linha });
    expect(eventos.filter((e) => e.type === 'member_response')).toHaveLength(2);
    expect(eventos[eventos.length - 1]).toMatchObject({
      type: 'final',
      data: { consensus_degree: 60, single_model: 'deepseek-flash' },
    });
  });
});

describe('pesquisa profunda', () => {
  let pesquisar: Handler;
  beforeAll(async () => {
    pesquisar = await carregarEdge('oracle-research');
  });
  const WS = '22222222-2222-4222-8222-222222222222';
  const pedir = (extra: Linha = {}) => {
    const req = meu({ query: 'mercado de brindes no Brasil', depth: 'quick', ...extra });
    estado.tabelas.workspace_members = [{ id: 'm', user_id: `o${proximo}`, workspace_id: WS }];
    return pesquisar(req);
  };
  /** Plano, análise e síntese, nesta ordem; a busca devolve o que o teste mandar. */
  const comInternet = (
    busca: object,
    sintese = () => json({ content: 'relatório', cost_usd: 0 }),
  ) => {
    let fala = 0;
    interceptarFetch((url) => {
      if (url.includes('duckduckgo')) return json(busca);
      if (!url.includes('llm-gateway')) return json({}, 500);
      fala++;
      if (fala === 1) return json({ content: '["canecas personalizadas"]' });
      return fala === 2 ? json({ content: '{"findings":"cresce","gaps":[]}' }) : sintese();
    });
  };

  it('só endereço que a busca devolveu é fonte, nunca a própria pergunta', async () => {
    comInternet({ RelatedTopics: [{ Text: 'caneca', FirstURL: 'https://ex.com/a' }, { Text: 'sem link' }] }); // prettier-ignore
    expect((await (await pedir()).json()).sources).toEqual(['https://ex.com/a']);
  });

  it('prazo acima do que a edge aguenta é cortado, e a resposta diz qual valeu', async () => {
    comInternet({});
    const corpo = await (await pedir({ limits: { max_latency_ms: 600_000 } })).json();
    expect(corpo.budgets.maxLatencyMs).toBe(140_000);
  });

  it('síntese que falha não vira relatório no histórico', async () => {
    comInternet({}, () => json({ error: 'sem saldo' }, 402));
    expect((await pedir()).status).toBe(500);
    const [linha] = estado.tabelas.oracle_history as Array<{ results: Linha }>;
    expect(linha.results.report).toBeUndefined();
    expect(linha.results.error).toContain('402');
  });

  it('recall sorteado só de agente com a opção ligada, e o evento é o que a tela conta', async () => {
    estado.tabelas.agents = [
      { id: 'a1', name: 'Ana', workspace_id: WS, 'config->>random_recall_enabled': 'true' },
      { id: 'a2', name: 'Bia', workspace_id: WS },
    ];
    const memoria = (agent_id: string) => ({ id: `mem-${agent_id}`, agent_id, memory_tier: 'archive', content: 'antiga', memory_type: 'episodic' }); // prettier-ignore
    estado.tabelas.agent_memories_v2 = [memoria('a1'), memoria('a2')];
    const sorte = vi.spyOn(Math, 'random').mockReturnValue(0);
    comInternet({});
    await pedir();
    sorte.mockRestore();
    const eventos = (estado.tabelas.audit_events ?? []) as Linha[];
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ event_type: 'random_recall', resource_id: 'mem-a1', workspace_id: WS }); // prettier-ignore
  });
});

describe('tela do resultado', () => {
  const resultado = (extra: object = {}) => ({
    final_response: 'Segundo [Membro 2], vale. Já [Membro 9] não existe.',
    confidence_score: null,
    consensus_degree: null,
    single_model: 'deepseek-flash',
    // Fora de ordem, como chegam pelo stream.
    stage1_results: [1, 0].map((index) => ({
      index,
      model: 'deepseek-flash',
      original_model: 'openai/gpt-4o',
      model_replaced: true,
      persona: `Persona ${index + 1}`,
      content: `opinião ${index + 1}`,
      tokens: { total: 1 },
      cost_usd: 0,
      latency_ms: 1,
      success: true,
    })),
    stage2_results: [],
    metrics: { total_latency_ms: 1, total_cost_usd: 0, total_tokens: 1, models_used: 2 },
    ...extra,
  });

  it('diz que não mediu, avisa o modelo único e abre a opinião citada', async () => {
    const { useOracleStore } = await import('../stores/oracleStore');
    const { OracleResultsPanel } = await import('../components/oracle/OracleResultsPanel');
    useOracleStore.setState({ results: resultado() as never });
    render(<OracleResultsPanel />);
    expect(screen.getAllByText('não medido')).toHaveLength(2);
    expect(screen.getByRole('note').textContent).toContain('deepseek-flash');
    expect(screen.queryByRole('button', { name: '[Membro 9]' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '[Membro 2]' }));
    expect(document.getElementById('oraculo-membro-2')?.textContent).toContain('opinião 2');
  });
});
