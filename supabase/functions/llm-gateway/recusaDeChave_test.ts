/**
 * Etapa 446 — chave recusada nao encerra a cadeia e avisa o gestor de TI.
 *
 * Criterio de comportamento (nao de leitura de codigo): a mensagem que o provedor devolve
 * num HTTP 401 vira "chave recusada", tenta a reserva e o aviso ao gestor sai uma vez por
 * provedor, recusa e dia; a recusa nao conta no disjuntor; a queda do disponivel (5xx)
 * continua contando. Ensaio sem rede: o provedor e de mentira aqui dentro.
 *
 * Local: deno test --allow-read supabase/functions/llm-gateway/recusaDeChave_test.ts
 */

import { assert, assertEquals, assertFalse } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  avisarPelaRecusa,
  avisoDaRecusa,
  diaDaRecusa,
  recusaDeChaveDoErro,
  recusaDeChaveDoStatus,
  recusasDoRelatorio,
} from './recusaDeChave.ts';
import { assertProviderOk } from './utils.ts';
import { getBreaker } from '../_shared/circuitBreaker.ts';

const DIA = new Date('2027-01-01T15:30:00Z'); // 12:30 em Brasilia

Deno.test('401 e 403 sao chave recusada; 402 sem credito; 404 modelo retirado', () => {
  assertEquals(recusaDeChaveDoStatus(401), 'chave_recusada');
  assertEquals(recusaDeChaveDoStatus(403), 'chave_recusada');
  assertEquals(recusaDeChaveDoStatus(402), 'sem_credito');
  assertEquals(recusaDeChaveDoStatus(404), 'modelo_retirado');
});

Deno.test('pedido invalido da pessoa (400/413/422) e falha passageira (429/5xx) nao acendem o gestor', () => {
  for (const s of [400, 413, 422, 429, 500, 503]) {
    assertEquals(recusaDeChaveDoStatus(s), null, `HTTP ${s} nao e recusa de chave`);
  }
});

Deno.test('o erro HTTP do provedor diz a recusa pela propria mensagem', async () => {
  const resp = new Response('{"error":{"message":"invalid api key"}}', { status: 401 });
  let erro: unknown = null;
  try {
    await assertProviderOk(resp, 'deepseek');
  } catch (e) {
    erro = e;
  }
  assert(erro instanceof Error, 'assertProviderOk precisa lancar');
  assertEquals(recusaDeChaveDoErro(erro.message), 'chave_recusada');
  // o HuggingFace diz 'HF API error 401: ...' no lugar de 'HTTP 401'
  assertEquals(recusaDeChaveDoErro('HF API error 401: invalid key'), 'chave_recusada');
  assertEquals(recusaDeChaveDoErro('HF API error 503: overloaded'), null);
  assert((erro as { status?: number }).status === 401, 'o status viaja no erro');
  // etapa 033: recusa de chave nao derruba o disjuntor do provedor
  const breaker = getBreaker('ensaio-446:deepseek', { failureThreshold: 5, openMs: 30000, halfOpenMax: 2 });
  for (let i = 0; i < 6; i++) breaker.recordFailure(erro);
  assert(breaker.canRequest(), 'seis recusas de chave nao abrem o disjuntor');
  // 5xx continua contando: o provedor fora do ar abre o disjuntor
  const resp500 = new Response('upstream error', { status: 503 });
  let erro500: unknown = null;
  try {
    await assertProviderOk(resp500, 'deepseek');
  } catch (e) {
    erro500 = e;
  }
  assert(erro500 instanceof Error, 'assertProviderOk precisa lancar no 503');
  for (let i = 0; i < 5; i++) breaker.recordFailure(erro500);
  assertFalse(breaker.canRequest(), 'cinco 5xx abrem o disjuntor do provedor');
});

Deno.test('relatorio de erros: a primeira recusa de cada provedor conta, na ordem', () => {
  const relatorio = [
    '[deepseek/deepseek-flash] deepseek HTTP 401: invalid api key',
    '[deepseek/deepseek-flash] deepseek HTTP 401: invalid api key',
    '[openrouter/gpt-4o-mini] openrouter HTTP 429: rate limited',
    '[openrouter/gpt-4o-mini] openrouter HTTP 402: insufficient credits',
    '[openai/gpt-4o] openai HTTP 400: bad request',
  ];
  assertEquals(recusasDoRelatorio(relatorio), [
    { provedor: 'deepseek', recusa: 'chave_recusada' },
    { provedor: 'openrouter', recusa: 'sem_credito' },
  ]);
});

Deno.test('o aviso diz a recusa e o que a porta fez, sem carregar chave', () => {
  const seguida = avisoDaRecusa('deepseek', 'chave_recusada', { provedorQueRespondeu: 'openrouter' }, '2027-01-01');
  assertEquals(seguida.origem, 'recusa-de-chave:deepseek:chave_recusada:2027-01-01');
  assert(seguida.texto.includes('deepseek'), seguida.texto);
  assert(seguida.texto.includes('chave recusada'), seguida.texto);
  assert(seguida.texto.includes('seguiu pela reserva (openrouter)'), seguida.texto);
  const semReserva = avisoDaRecusa('deepseek', 'chave_recusada', { provedorQueRespondeu: null }, '2027-01-01');
  assert(semReserva.texto.includes('nenhuma reserva atendeu'), semReserva.texto);
  assertFalse(/sk-|key|token|senha/i.test(seguida.texto + semReserva.texto), 'o texto do aviso nao fala valor de chave');
});

Deno.test('o dia do aviso e o de Brasilia', () => {
  assertEquals(diaDaRecusa(DIA), '2027-01-01');
  assertEquals(diaDaRecusa(new Date('2027-01-01T02:30:00Z')), '2026-12-31'); // 23:30 do dia 31 em Brasilia
});

Deno.test('chave invalida de ensaio gera o aviso ao gestor no mesmo dia, pelo canal da carteira', async () => {
  const chamadas: Array<{ f: string; a?: Record<string, unknown> }> = [];
  const banco = {
    rpc: (f: string, a?: Record<string, unknown>) => {
      chamadas.push({ f, a });
      return Promise.resolve({ error: null });
    },
  };
  const aviso = await avisarPelaRecusa(banco, 'deepseek', 'chave_recusada', { provedorQueRespondeu: null }, DIA);
  assertEquals(chamadas.length, 1);
  assertEquals(chamadas[0].f, 'ia_credito_avisar_gestor');
  assertEquals(chamadas[0].a?.p_origem, aviso?.origem);
  assertEquals(chamadas[0].a?.p_origem, 'recusa-de-chave:deepseek:chave_recusada:2027-01-01');
  assert(String(chamadas[0].a?.p_texto).includes('chave recusada'), 'o texto chega ao gestor');
  // o mesmo dia e a mesma recusa tem a mesma origem: o banco nao repete o aviso
  const repetido = avisoDaRecusa('deepseek', 'chave_recusada', { provedorQueRespondeu: null }, '2027-01-01');
  assertEquals(repetido.origem, chamadas[0].a?.p_origem);
});

Deno.test('o aviso e best-effort: banco fora do ar nao derruba a chamada', async () => {
  const banco = { rpc: () => Promise.resolve({ error: { message: 'permission denied' } }) };
  const aviso = await avisarPelaRecusa(banco, 'deepseek', 'sem_credito', { provedorQueRespondeu: 'openai' }, DIA);
  assert(aviso !== null);
  const bancoQueLanca = {
    rpc: () => {
      throw new Error('sem rede');
    },
  };
  const aviso2 = await avisarPelaRecusa(bancoQueLanca, 'deepseek', 'modelo_retirado', { provedorQueRespondeu: null }, DIA);
  assert(aviso2 !== null);
});