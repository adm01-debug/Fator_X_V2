/**
 * Mídia e leitura: transcrição (AT-03/06/07), OCR (DOC-OCR-01/03), navegador (BA-03/05/07), rechunk
 * sem base (DOC-RECHUNK-01) e guardrails-ml com a política do agente (GML-03).
 */
import { legenda, tipoDoAudio } from '../../supabase/functions/audio-transcribe/formatos.ts';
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

const edges = {} as Record<'audio' | 'ocr' | 'navegador' | 'rechunk' | 'guardrails', Handler>;

beforeAll(async () => {
  edges.audio = await carregarEdge('audio-transcribe');
  edges.ocr = await carregarEdge('doc-ocr');
  edges.navegador = await carregarEdge('browser-agent-run');
  edges.rechunk = await carregarEdge('doc-rechunk');
  edges.guardrails = await carregarEdge('guardrails-ml');
});

beforeEach(limparEstado);
const base64 = (bytes: number[]) =>
  btoa(String.fromCharCode(...bytes, ...new Array(120).fill(0)));
const MP3 = [0x49, 0x44, 0x33];

describe('audio-transcribe', () => {
  it.each([
    ['audio/mpeg', MP3],
    ['audio/mpeg', [0xff, 0xfb, 0x90]],
    ['audio/flac', [0x66, 0x4c, 0x61, 0x43]],
    ['audio/ogg', [0x4f, 0x67, 0x67, 0x53]],
    ['audio/webm', [0x1a, 0x45, 0xdf, 0xa3]],
    ['audio/wav', [0x52, 0x49, 0x46, 0x46]],
  ])('reconhece %s pelos bytes', (tipo, bytes) => {
    expect(tipoDoAudio(Uint8Array.from(bytes))).toBe(tipo);
  });

  it('monta a legenda com os tempos do modelo', () => {
    const trechos = [
      { text: ' Bom dia.', timestamp: [0, 1.5] as [number, number] },
      { text: ' Tudo bem?', timestamp: [3661.25, null] as [number, null] },
    ];
    expect(legenda(trechos, 'srt')).toBe(
      '1\n00:00:00,000 --> 00:00:01,500\nBom dia.\n\n2\n01:01:01,250 --> 01:01:03,250\nTudo bem?',
    );
    expect(legenda(trechos, 'vtt')).toMatch(/^WEBVTT\n\n00:00:00\.000/);
    expect(legenda([{ text: 'sem tempo' }], 'srt')).toBeNull();
  });

  const transcrever = (extra: Linha) =>
    edges.audio(pedido({ audio_base64: base64(MP3), ...extra }, membro()));

  it('manda o tipo real do áudio e registra a chamada paga', async () => {
    const chamadas = interceptarFetch(() => json({ text: 'Bom dia.' }));
    expect(await (await transcrever({})).json()).toMatchObject({ text: 'Bom dia.' });
    expect(chamadas[0].init.headers).toMatchObject({ 'Content-Type': 'audio/mpeg' });
    // Custo 0, não nulo: o gatilho do orçamento soma o valor direto.
    expect(gravado('usage_records', 'insert')[0]).toMatchObject({ workspace_id: WS, cost_usd: 0 });
  });

  it('legenda sem tempos é erro, não texto com outro nome', async () => {
    interceptarFetch(() => json({ text: 'Bom dia.' }));
    expect((await transcrever({ format: 'srt' })).status).toBe(502);
  });

  it('traduzir devolve a tradução; se ela falha, não devolve o original como tradução', async () => {
    let gateway = () => json({ content: 'Good morning.' });
    interceptarFetch((url) => (url.includes('/llm-gateway') ? gateway() : json({ text: 'Bom dia.' })));
    expect(await (await transcrever({ action: 'translate' })).json()).toMatchObject({
      text: 'Good morning.',
    });
    gateway = () => json({ error: 'x' }, 402);
    expect((await transcrever({ action: 'translate' })).status).toBe(502);
  });
});

describe('doc-ocr', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  it('manda o tipo real da imagem e registra o consumo', async () => {
    const chamadas = interceptarFetch(() => ia('texto'));
    const corpo = { image_base64: `data:image/jpeg;base64,${base64(PNG)}` };
    expect(await (await edges.ocr(pedido(corpo, membro()))).json()).toMatchObject({ text: 'texto' });
    const url = JSON.parse(String(chamadas[0].init.body)).messages[0].content[1].image_url.url;
    expect(url).toMatch(/^data:image\/png;base64,iVBOR/);
    expect(gravado('usage_records', 'insert')[0]).toMatchObject({
      workspace_id: WS,
      metadata: { provider: 'huggingface', caller: 'doc-ocr' },
    });
  });

  it('arquivo que não é imagem e workspace sem orçamento não chegam ao modelo', async () => {
    const chamadas = interceptarFetch(() => ia('x'));
    expect((await edges.ocr(pedido({ image_base64: base64(MP3) }, membro()))).status).toBe(415);
    semOrcamento();
    expect((await edges.ocr(pedido({ image_base64: base64(PNG) }, membro()))).status).toBe(402);
    expect(chamadas).toEqual([]);
  });
});

describe('browser-agent-run', () => {
  const navegar = async (acao: string, extra: Linha = {}) => {
    interceptarFetch((url) =>
      url.includes('site.com')
        ? new Response('<title>ok</title>')
        : json({
            choices: [
              {
                message: {
                  tool_calls: [
                    { function: { arguments: JSON.stringify({ action: acao, result: 'preço 10', reasoning: 'x' }) } },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 1_000_000, completion_tokens: 0 },
          }),
    );
    const corpo = { goal: 'ler o preço', start_url: 'https://site.com/', max_steps: 2, ...extra };
    return edges.navegador(pedido(corpo, membro()));
  };

  it('sem done() a sessão falha, mas guarda o que foi extraído e o custo medido', async () => {
    const corpo = await (await navegar('extract')).json();
    // 2 passos de 1 milhão de tokens de entrada a US$ 0,15 = 30 centavos.
    expect(corpo).toMatchObject({ status: 'failed', steps_count: 2, cost_cents: 30 });
    expect(corpo.final_result).toContain('preço 10');
    expect(gravado('usage_records', 'insert')).toHaveLength(2);
  });

  it('a sessão nasce no workspace da pessoa, e o de outro cliente é recusado', async () => {
    await navegar('done');
    expect(gravado('browser_sessions', 'insert')[0]).toMatchObject({ workspace_id: WS });
    expect((await navegar('done', { workspace_id: OUTRO_WS })).status).toBe(403);
    expect(gravado('browser_sessions', 'insert')).toHaveLength(1);
  });
});

describe('doc-rechunk — coleção sem base de conhecimento', () => {
  const documento = (collections: Linha) => {
    estado.tabelas.documents = [
      { id: ID, title: 'Manual', chunk_size: 1000, chunk_overlap: 100, chunk_strategy: 'fixed', chunk_version: 1, parsed_text: 'Texto do manual. '.repeat(60), metadata: {}, collections }, // prettier-ignore
    ];
  };
  const rechunkar = () => edges.rechunk(pedido({ document_id: ID, chunk_size: 300 }, membro()));

  it('vale o workspace da coleção', async () => {
    documento({ name: 'Notas', workspace_id: WS, knowledge_bases: null });
    expect((await rechunkar()).status).toBe(200);
    expect(estado.tabelas.chunks[0]).toMatchObject({ workspace_id: WS });
  });

  it('coleção de outro cliente continua recusada', async () => {
    documento({ name: 'Notas', workspace_id: OUTRO_WS, knowledge_bases: null });
    expect((await rechunkar()).status).toBe(403);
    expect(estado.gravacoes).toEqual([]);
  });
});

describe('guardrails-ml — política do agente', () => {
  const politica = (regra: Linha) => {
    estado.tabelas.guardrail_policies = [
      { id: 'p', type: 'agent_rails', name: `agent:${AGENTE}`, is_enabled: true, config: { rules: [{ rail: 'pii_detection', ...regra }] } }, // prettier-ignore
    ];
  };
  const avaliar = async (agent_id?: string) => {
    interceptarFetch(() => new Response('x', { status: 503 }));
    const corpo = { text: 'Meu CPF é 123.456.789-09', direction: 'input', mode: 'Council', agent_id };
    return (await edges.guardrails(pedido(corpo, membro()))).json();
  };

  it.each([
    ['block', false],
    ['warn', true],
  ])('regra "%s" do agente decide se o texto passa', async (action, allowed) => {
    politica({ enabled: true, threshold: 0.1, action });
    expect(await avaliar(AGENTE)).toMatchObject({ allowed });
  });

  it('camada desligada pelo usuário não é avaliada', async () => {
    politica({ enabled: false });
    const { results } = await avaliar(AGENTE);
    expect(results.map((r: Linha) => r.layer)).not.toContain('pii_detection');
  });

  it('avisa quais camadas ficaram sem o modelo', async () => {
    expect((await avaliar()).degraded).toEqual(['injection_ml', 'toxicity_ml']);
  });
});
