/**
 * E04-GW-1 — erro HTTP do provedor de IA virava resposta 200 (texto do erro ou vazio),
 * então o gateway não acionava o próximo provedor nem o circuit breaker via a falha.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const FUNCTIONS = join(process.cwd(), 'supabase/functions');
// Caminho em variável: os módulos são Deno e não entram no typecheck do front.
const carregar = (rel: string) => import(/* @vite-ignore */ join(FUNCTIONS, rel));

const params = { model: 'modelo', messages: [], temperature: 0, max_tokens: 10 };
const responder = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );

const PROVEDORES: Array<[string, string, string]> = [
  ['llm-gateway/providers/openai.ts', 'callOpenAICompatible', 'openai'],
  ['llm-gateway/providers/openrouter.ts', 'callOpenRouter', 'https://ref.test'],
  ['llm-gateway/providers/anthropic.ts', 'callAnthropic', ''],
  ['llm-gateway/providers/lovable.ts', 'callLovable', ''],
];

afterEach(() => vi.unstubAllGlobals());

describe('erro do provedor vira exceção', () => {
  it.each(PROVEDORES)('%s rejeita em HTTP 401', async (arquivo, funcao, extra) => {
    responder(401, { error: { message: 'chave inválida' } });
    const modulo = await carregar(arquivo);
    await expect(modulo[funcao](params, 'chave-de-teste', extra)).rejects.toThrow(
      /HTTP 401.*chave inválida/,
    );
  });

  it('erro com HTTP 200 e sem choices também rejeita', async () => {
    responder(200, { error: { message: 'upstream caiu' } });
    const modulo = await carregar('llm-gateway/providers/openrouter.ts');
    await expect(modulo.callOpenRouter(params, 'chave-de-teste', 'ref')).rejects.toThrow(
      'upstream caiu',
    );
  });
});

describe('circuit breaker', () => {
  const erroDe = async (status: number) => {
    const { assertProviderOk } = await carregar('llm-gateway/utils.ts');
    return assertProviderOk(new Response('x', { status }), 'p').catch((e: unknown) => e);
  };

  it('4xx do pedido não abre o breaker compartilhado', async () => {
    const { getBreaker } = await carregar('_shared/circuitBreaker.ts');
    const breaker = getBreaker('teste:4xx');
    const erro = await erroDe(400);
    for (let i = 0; i < 10; i++) breaker.recordFailure(erro);
    expect(breaker.canRequest()).toBe(true);
  });

  it.each([429, 503])('HTTP %i repetido abre o breaker', async (status) => {
    const { getBreaker } = await carregar('_shared/circuitBreaker.ts');
    const breaker = getBreaker(`teste:${status}`);
    const erro = await erroDe(status);
    for (let i = 0; i < 5; i++) breaker.recordFailure(erro);
    expect(breaker.canRequest()).toBe(false);
  });
});
