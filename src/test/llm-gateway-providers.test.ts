/**
 * LLM Gateway — provedores e contrato de entrada.
 *
 * Importa o código real de `supabase/functions/llm-gateway` e troca só a rede (`fetch`):
 * a versão anterior reimplementava a lógica dentro do teste e passava com a edge quebrada.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** Importado em tempo de execução: o código é Deno e não entra no `tsc` do front. */
const edge = <T>(caminho: string) =>
  vi.importActual<T>(`../../supabase/functions/${caminho}`);

type Params = {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature: number;
  max_tokens: number;
};
type Resposta = { content: string; finish_reason: string; usage: { total_tokens: number } };
type Provedor = (params: Params, chave: string, provedor?: string) => Promise<Resposta>;
type Esquema = { parse(v: unknown): unknown; safeParse(v: unknown): { success: boolean } };

const { callHuggingFace } = await edge<{ callHuggingFace: Provedor }>(
  'llm-gateway/providers/huggingface',
);
const { callLovable } = await edge<{ callLovable: Provedor }>('llm-gateway/providers/lovable');
const { callAnthropic } = await edge<{ callAnthropic: Provedor }>(
  'llm-gateway/providers/anthropic',
);
const { callOpenAICompatible } = await edge<{ callOpenAICompatible: Provedor }>(
  'llm-gateway/providers/openai',
);
const { normalizeOpenAIResponse } = await edge<{
  normalizeOpenAIResponse(r: Record<string, unknown>): Resposta;
}>('llm-gateway/utils');
const { LLMGatewayContracts } = await edge<{ LLMGatewayContracts: { v1: Esquema } }>(
  '_shared/contracts',
);

// `_shared/mod.ts` importa por URL (Deno); o contrato só usa o `z` dele.
vi.mock('../../supabase/functions/_shared/mod.ts', async () => ({ z: (await import('zod')).z }));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const okOpenAI = (content = 'ok') => json({ choices: [{ message: { content } }] });
const corpoDaChamada = (i = 0) =>
  JSON.parse((fetchMock.mock.calls[i][1] as RequestInit).body as string) as Record<string, unknown>;

const params = (model: string) => ({
  model,
  messages: [{ role: 'user', content: 'oi' }],
  temperature: 0.7,
  max_tokens: 100,
});

describe('normalizeOpenAIResponse', () => {
  it('normaliza a resposta completa', () => {
    const r = normalizeOpenAIResponse({
      choices: [{ message: { content: 'Olá' }, finish_reason: 'length' }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
    expect(r.content).toBe('Olá');
    expect(r.usage.total_tokens).toBe(15);
    expect(r.finish_reason).toBe('length');
  });

  it('soma o total quando ausente e remove o bloco de raciocínio', () => {
    const r = normalizeOpenAIResponse({
      choices: [{ message: { content: '<think>rascunho</think> resposta' } }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });
    expect(r.content).toBe('resposta');
    expect(r.usage.total_tokens).toBe(150);
    expect(r.finish_reason).toBe('stop');
  });

  it('erro sem choices chega a quem chamou', () => {
    let visto: string;
    try {
      visto = normalizeOpenAIResponse({ error: { message: 'rate limited' } }).content;
    } catch (e) {
      visto = (e as Error).message;
    }
    expect(visto).toBe('rate limited');
  });
});

describe('callLovable — mapeamento de modelo', () => {
  it.each([
    ['huggingface/gemini-2.5-flash-x', 'google/gemini-2.5-flash'],
    ['google/gemini-2.5-pro', 'google/gemini-2.5-pro'],
    ['google/gemini-3.1-pro-preview', 'google/gemini-3-flash-preview'],
    ['openai/gpt-5-mini', 'openai/gpt-5'],
    ['openai/gpt-4o', 'openai/gpt-5-mini'],
    ['modelo/desconhecido', 'google/gemini-2.5-flash'],
  ])('%s vira %s', async (pedido, enviado) => {
    fetchMock.mockResolvedValue(okOpenAI());
    await callLovable(params(pedido), 'chave');
    expect(corpoDaChamada().model).toBe(enviado);
  });
});

describe('callHuggingFace — fallback e erros', () => {
  it('envia o modelo sem o prefixo huggingface/', async () => {
    fetchMock.mockResolvedValue(okOpenAI());
    await callHuggingFace(params('huggingface/org/modelo'), 'chave');
    expect(corpoDaChamada().model).toBe('org/modelo');
  });

  it.each([503, 429, 500, 502])('%i tenta o próximo modelo gratuito', async (status) => {
    fetchMock.mockResolvedValueOnce(json({}, status)).mockResolvedValueOnce(okOpenAI('reserva'));
    const r = await callHuggingFace(params('huggingface/org/modelo'), 'chave');
    expect(r.content).toBe('reserva');
    expect(corpoDaChamada(1).model).not.toBe('org/modelo');
  });

  it('erro de fila com HTTP 200 também cai no fallback', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ error: 'model is currently loading' }))
      .mockResolvedValueOnce(okOpenAI('reserva'));
    await expect(callHuggingFace(params('org/modelo'), 'chave')).resolves.toMatchObject({
      content: 'reserva',
    });
  });

  it('400 não tenta outro modelo', async () => {
    fetchMock.mockResolvedValue(json({ error: 'pedido inválido' }, 400));
    await expect(callHuggingFace(params('org/modelo'), 'chave')).rejects.toThrow('HF API error 400');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('todos fora do ar: o erro lista as tentativas', async () => {
    fetchMock.mockImplementation(async () => json({}, 503));
    await expect(callHuggingFace(params('org/modelo'), 'chave')).rejects.toThrow(
      /all models failed/,
    );
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
  });
});

describe('callAnthropic', () => {
  it('separa a mensagem de sistema e soma o uso', async () => {
    fetchMock.mockResolvedValue(
      json({ content: [{ type: 'text', text: 'oi' }], usage: { input_tokens: 3, output_tokens: 2 } }),
    );
    const r = await callAnthropic(
      {
        ...params('anthropic/claude-sonnet-4'),
        messages: [
          { role: 'system', content: 'Seja direto' },
          { role: 'user', content: 'oi' },
        ],
      },
      'chave',
    );
    const enviado = corpoDaChamada();
    expect(enviado.model).toBe('claude-sonnet-4');
    expect(enviado.system).toBe('Seja direto');
    expect(enviado.messages).toEqual([{ role: 'user', content: 'oi' }]);
    expect(r.content).toBe('oi');
    expect(r.usage.total_tokens).toBe(5);
  });
});

describe('callOpenAICompatible', () => {
  it.each([
    ['openai', 'openai/gpt-5', 'gpt-5', 'api.openai.com'],
    ['google', 'google/gemini-2.5-flash', 'gemini-2.5-flash', 'generativelanguage.googleapis.com'],
  ])('%s: tira o prefixo e usa o endereço do provedor', async (provedor, pedido, enviado, host) => {
    fetchMock.mockResolvedValue(okOpenAI());
    await callOpenAICompatible(params(pedido), 'chave', provedor);
    expect(corpoDaChamada().model).toBe(enviado);
    expect(new URL(String(fetchMock.mock.calls[0][0])).host).toBe(host);
  });
});

describe('contrato de entrada v1', () => {
  const valido = { model: 'org/modelo', messages: [{ role: 'user', content: 'oi' }] };
  const aceita = (corpo: unknown) => LLMGatewayContracts.v1.safeParse(corpo).success;

  it('aplica os padrões de temperatura, limite e stream', () => {
    const r = LLMGatewayContracts.v1.parse(valido);
    expect(r).toMatchObject({ temperature: 0.7, max_tokens: 4000, stream: false });
  });

  it.each([
    ['corpo nulo', null],
    ['modelo curto', { ...valido, model: 'a' }],
    ['sem mensagens', { ...valido, messages: [] }],
    ['mais de 100 mensagens', { ...valido, messages: Array(101).fill(valido.messages[0]) }],
    ['papel inválido', { ...valido, messages: [{ role: 'root', content: 'oi' }] }],
    ['conteúdo vazio', { ...valido, messages: [{ role: 'user', content: '' }] }],
    ['temperatura fora da faixa', { ...valido, temperature: 3 }],
  ])('recusa %s', (_nome, corpo) => {
    expect(aceita(corpo)).toBe(false);
  });
});
