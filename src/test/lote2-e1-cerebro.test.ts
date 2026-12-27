/**
 * Super Cérebro: resposta em texto, não em SSE cru (A0689); resposta sem streaming funciona e traz
 * `answer` (CQ-01/CQ-05); busca acha o conteúdo do notebook por similaridade (CQ-02/CQ-04); e falha
 * de leitura ou do modelo não vira 200 (A0105/A0718).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitCitationsSentinel } from '@/types/cerebroCitations';
import {
  carregarEdge,
  estado,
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
// O contador compartilhado mora no Postgres; aqui ele sempre libera.
vi.mock('../../supabase/functions/_shared/rate-limiter-db.ts', () => ({
  checkRateLimitShared: async () => ({ allowed: true }),
}));

const NOTEBOOK = '11111111-1111-4111-8111-111111111111';
const OUTRO_NOTEBOOK = '22222222-2222-4222-8222-222222222222';
const NOTA = '33333333-3333-4333-8333-333333333333';

let consultar: Handler;
let cerebro: Handler;
let gateway: () => Response;
let vetor: { embeddings: number[][]; degraded: boolean };
let chamadas: Array<{ url: string; init: RequestInit }>;

beforeAll(async () => {
  consultar = await carregarEdge('cerebro-query');
  cerebro = await carregarEdge('cerebro-brain');
});

let seq = 0;
const usuario = () => {
  const id = `u-cerebro-${seq++}`;
  (estado.tabelas.workspace_members ??= []).push({ id, user_id: id, workspace_id: 'ws1' });
  return `Bearer usuario:${id}`;
};

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    collections: [{ id: NOTEBOOK, name: 'Trocas', knowledge_base_id: 'kb1' }],
    documents: [
      { id: 'd1', title: 'Política de trocas', collection_id: NOTEBOOK },
      { id: 'd2', title: 'Folha de pagamento', collection_id: OUTRO_NOTEBOOK },
    ],
    chunks: [
      { id: 'c1', content: 'Troca em 7 dias.', document_id: 'd1', is_active: true, metadata: { page: 3 } },
      { id: 'c1-velho', content: 'Troca em 30 dias.', document_id: 'd1', is_active: false },
      { id: 'c2', content: 'Salários.', document_id: 'd2', is_active: true },
    ], // prettier-ignore
    workspace_members: [],
  };
  estado.rpc.match_chunks = () => ({
    data: [
      { id: 'c2', document_id: 'd2' },
      { id: 'c1-velho', document_id: 'd1' },
      { id: 'c1', document_id: 'd1' },
    ],
    error: null,
  });
  gateway = () => new Response(JSON.stringify({ content: 'São 7 dias [1].' }));
  vetor = { embeddings: [[0.1, 0.2]], degraded: false };
  chamadas = interceptarFetch((url) => {
    if (url.endsWith('/rag-embed-v2')) return new Response(JSON.stringify(vetor));
    if (url.endsWith('/llm-gateway')) return gateway();
    return new Response('fora', { status: 503 });
  });
});

const promptEnviado = () => {
  const ida = chamadas.find((c) => c.url.endsWith('/llm-gateway'));
  return JSON.parse(String(ida?.init.body)).messages[0].content as string;
};

describe('cerebro-query — resposta', () => {
  it('sem streaming devolve 200 com `answer` e as citações', async () => {
    const res = await consultar(pedido({ query: 'prazo de troca', notebook_id: NOTEBOOK }, usuario()));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      answer: 'São 7 dias [1].',
      response: 'São 7 dias [1].',
      citations: [{ n: 1, chunk_id: 'c1', document_title: 'Política de trocas', page: 3 }],
    });
  });

  it('com streaming entrega o texto dos tokens, mesmo com o quadro partido no meio', async () => {
    const sse =
      'data: {"token":"São 7 "}\n\ndata: {"token":"dias — ok"}\n\ndata: {"done":true}\n\ndata: [DONE]\n\n';
    const bytes = new TextEncoder().encode(sse);
    gateway = () =>
      new Response(
        new ReadableStream({
          start(c) {
            for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
            c.close();
          },
        }),
      );
    const res = await consultar(pedido({ query: 'prazo', stream: true, notebook_id: NOTEBOOK }, usuario()));
    // Mesmo corte que a aba Busca faz.
    const { text, citations } = splitCitationsSentinel(await res.text());
    expect(text).toBe('São 7 dias — ok');
    expect(citations).toHaveLength(1);
  });

  it('erro do gateway no meio do stream interrompe a leitura', async () => {
    gateway = () => new Response('data: {"token":"São"}\n\ndata: {"error":"provedor caiu"}\n\n');
    const res = await consultar(pedido({ query: 'prazo', stream: true }, usuario()));
    await expect(res.text()).rejects.toThrow('provedor caiu');
  });

  it.each([
    [402, 402],
    [403, 403],
    [500, 502],
  ])('recusa %i do gateway não vira resposta', async (status, esperado) => {
    gateway = () => new Response(JSON.stringify({ error: 'Budget exceeded' }), { status });
    expect((await consultar(pedido({ query: 'prazo' }, usuario()))).status).toBe(esperado);
  });
});

describe('cerebro-query — coleções, quantidade e similaridade mínima (E02-CQ-06)', () => {
  it('busca só nas coleções pedidas', async () => {
    await consultar(pedido({ query: 'salários', collection_ids: [OUTRO_NOTEBOOK] }, usuario()));
    expect(promptEnviado()).toContain('Salários.');
    expect(promptEnviado()).not.toContain('Troca em 7 dias.');
  });

  it('top_k limita as citações e threshold chega à busca por similaridade', async () => {
    const buscas: Array<Record<string, unknown>> = [];
    const antiga = estado.rpc.match_chunks;
    estado.rpc.match_chunks = (a: Record<string, unknown>, ...resto: never[]) => {
      buscas.push(a);
      return (antiga as (...x: unknown[]) => never)(a, ...resto);
    };
    const corpo = { query: 'tudo', collection_ids: [NOTEBOOK, OUTRO_NOTEBOOK], top_k: 1, threshold: 0.6 };
    const res = await consultar(pedido(corpo, usuario()));
    expect(buscas[0].match_threshold).toBe(0.6);
    expect((await res.json()).citations).toHaveLength(1);
  });
});

describe('cerebro-query — o que entra no prompt', () => {
  it('fato institucional entra na conversa geral, e não na restrita a um notebook', async () => {
    estado.tabelas.agent_memories = [{ content: 'Frete grátis acima de R$ 2 mil', memory_type: 'fact' }];
    const prompt = async (corpo: Record<string, unknown>) => {
      chamadas = interceptarFetch(() => gateway());
      await consultar(pedido({ query: 'tem frete grátis?', ...corpo }, usuario()));
      return String(chamadas.find((c) => c.url.endsWith('/llm-gateway'))?.init.body);
    };
    expect(await prompt({})).toContain('Frete grátis acima');
    expect(await prompt({ notebook_id: NOTEBOOK })).not.toContain('Frete grátis acima');
  });

  it('só trecho ativo do notebook pedido', async () => {
    await consultar(pedido({ query: 'prazo de troca', notebook_id: NOTEBOOK }, usuario()));
    expect(promptEnviado()).toContain('Troca em 7 dias.');
    expect(promptEnviado()).not.toContain('30 dias');
    expect(promptEnviado()).not.toContain('Salários');
    expect(estado.rpcChamadas.find((c) => c.fn === 'match_chunks')?.args).toMatchObject({
      query_embedding: '[0.1,0.2]',
      filter_kb_id: 'kb1',
    });
  });

  it('vetor degradado não é usado como similaridade; a busca textual assume', async () => {
    vetor.degraded = true;
    await consultar(pedido({ query: 'prazo de troca', notebook_id: NOTEBOOK }, usuario()));
    expect(estado.rpcChamadas.map((c) => c.fn)).not.toContain('match_chunks');
    expect(promptEnviado()).toContain('Troca em 7 dias.');
  });

  it('nota escolhida como fonte entra com o próprio texto', async () => {
    estado.tabelas.notebook_notes = [{ id: NOTA, title: 'Reunião', body_md: 'Fechar com o fornecedor.' }];
    await consultar(pedido({ query: 'resuma a nota', notebook_id: NOTEBOOK, source_ids: [NOTA] }, usuario()));
    expect(promptEnviado()).toContain('Fechar com o fornecedor.');
    expect(promptEnviado()).not.toContain('Troca em 7 dias.');
  });
});

describe('cerebro-brain', () => {
  it('tabela que não pôde ser lida não vira grafo vazio', async () => {
    estado.comErro.add('knowledge_entities');
    const res = await cerebro(pedido({ action: 'knowledge_graph' }, usuario()));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ falhas: ['knowledge_entities'] });
  });

  it('grafo sem nada cadastrado continua 200 e vazio', async () => {
    estado.tabelas = {};
    const res = await cerebro(pedido({ action: 'knowledge_graph' }, usuario()));
    expect(await res.json()).toEqual({ nodes: [], edges: [] });
  });

  it.each([
    ['auto_extract', { action: 'auto_extract', text: 'Reunião com a ACME', extract_type: 'facts' }],
    ['brain_sandbox', { action: 'brain_sandbox', query: 'oi', context_mode: 'no_context' }],
  ])('%s devolve o erro do modelo como erro', async (_nome, corpo) => {
    gateway = () => new Response(JSON.stringify({ error: 'Budget exceeded' }), { status: 402 });
    expect((await cerebro(pedido(corpo, usuario()))).status).toBe(402);
  });
});
