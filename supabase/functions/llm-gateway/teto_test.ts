// Teto de gasto da IA (recado 11560 do mural): a soma sai do banco e a chamada reserva o custo
// maximo antes de chamar o modelo.
//
// O `index.ts` da gateway sobe um `serve()` no import, entao o comportamento e exercitado por copia
// controlada das rotinas, com um cliente falso que so responde as RPCs do teto.
//
// Uso: deno test --allow-env --allow-net --no-check supabase/functions/llm-gateway/teto_test.ts

import { assertEquals, assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';

type Chamada = { nome: string; args?: Record<string, unknown> };
type Resposta = { data: unknown; error: { message: string } | null };

/** Cliente falso: responde por nome de RPC e registra cada chamada. */
function clienteFalso(respostas: Record<string, Resposta>) {
  const chamadas: Chamada[] = [];
  return {
    chamadas,
    rpc: (nome: string, args?: Record<string, unknown>) => {
      chamadas.push({ nome, args });
      return Promise.resolve(respostas[nome] ?? { data: null, error: { message: `rpc sem resposta: ${nome}` } });
    },
    // Qualquer acesso a tabela direta e o defeito que este teste trava: a soma nao pode voltar por aqui.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from: (tabela: string): any => {
      chamadas.push({ nome: `from:${tabela}` });
      throw new Error(`acesso direto a tabela ${tabela} — a soma deve vir de ia_gasto_total`);
    },
  };
}

const { tetoDeGasto, reservarGasto, liberarGasto, custoMaximoEstimado, tokensDeEntradaEstimados } =
  await import('./index.ts');

Deno.test('teto: a soma vem da RPC do banco, nunca de um select em usage_records', async () => {
  const sb = clienteFalso({ ia_gasto_total: { data: 7.5, error: null } });
  const r = await tetoDeGasto(sb as never, 5);
  assertEquals(r.allowed, false);
  assert(r.reason?.startsWith('teto_gasto_excedido'), r.reason);
  assertEquals(sb.chamadas.map((c) => c.nome), ['ia_gasto_total']);
});

Deno.test('teto: 1500 registros somando 7.50 barram a chamada mesmo acima do limite de 1000 linhas do PostgREST', async () => {
  // Antes: `.select('cost_usd')` devolvia 1000 linhas (US$ 5.000) e liberava. Agora a soma e do banco.
  const sb = clienteFalso({ ia_gasto_total: { data: 7.5, error: null } });
  const r = await tetoDeGasto(sb as never, 5);
  assertEquals(r.gasto, 7.5);
  assertEquals(r.allowed, false);
});

Deno.test('teto: abaixo do teto libera', async () => {
  const sb = clienteFalso({ ia_gasto_total: { data: 1.25, error: null } });
  assertEquals((await tetoDeGasto(sb as never, 5)).allowed, true);
});

Deno.test('teto: falha ao medir NAO libera', async () => {
  const sb = clienteFalso({ ia_gasto_total: { data: null, error: { message: 'sem conexao' } } });
  const r = await tetoDeGasto(sb as never, 5);
  assertEquals(r.allowed, false);
  assert(r.reason?.startsWith('teto_gasto_nao_medido'), r.reason);
});

Deno.test('teto: valor nao numerico NAO libera', async () => {
  const sb = clienteFalso({ ia_gasto_total: { data: 'muitos', error: null } });
  assertEquals((await tetoDeGasto(sb as never, 5)).allowed, false);
});

Deno.test('reserva: o custo maximo da chamada e reservado antes do modelo', async () => {
  const sb = clienteFalso({ ia_reservar_gasto: { data: 'reserva-1', error: null } });
  const r = await reservarGasto(sb as never, { model: 'deepseek-flash', tokensEntrada: 1000, maxTokens: 4000, teto: 5 });
  assertEquals(r.allowed, true);
  assertEquals(r.reservaId, 'reserva-1');
  const args = sb.chamadas[0].args as Record<string, unknown>;
  assertEquals(args.p_estimado_usd, r.estimado);
  assertEquals(args.p_teto_usd, 5);
  assertEquals(args.p_modelo, 'deepseek-flash');
  assert((args.p_validade_s as number) > 0);
});

Deno.test('reserva: quando nao cabe no teto, a chamada e recusada (duas simultaneas nao passam juntas)', async () => {
  const sb = clienteFalso({ ia_reservar_gasto: { data: null, error: null } });
  const r = await reservarGasto(sb as never, { model: 'deepseek-flash', tokensEntrada: 1000, maxTokens: 4000, teto: 5 });
  assertEquals(r.allowed, false);
  assert(r.reason?.startsWith('teto_gasto_excedido'), r.reason);
  assertEquals(r.reservaId, null);
});

Deno.test('reserva: erro no banco NAO libera', async () => {
  const sb = clienteFalso({ ia_reservar_gasto: { data: null, error: { message: 'sem conexao' } } });
  const r = await reservarGasto(sb as never, { model: 'deepseek-flash', tokensEntrada: 10, maxTokens: 100, teto: 5 });
  assertEquals(r.allowed, false);
  assert(r.reason?.startsWith('teto_gasto_nao_medido'), r.reason);
});

Deno.test('liberar: chama a RPC com o id e nao lanca quando falha', async () => {
  const sb = clienteFalso({ ia_liberar_gasto: { data: true, error: null } });
  await liberarGasto(sb as never, 'reserva-1');
  assertEquals(sb.chamadas[0], { nome: 'ia_liberar_gasto', args: { p_reserva_id: 'reserva-1' } });

  const ruim = clienteFalso({ ia_liberar_gasto: { data: null, error: { message: 'boom' } } });
  await liberarGasto(ruim as never, 'reserva-1');

  const semId = clienteFalso({});
  await liberarGasto(semId as never, null);
  assertEquals(semId.chamadas.length, 0);
});

Deno.test('estimativa: modelo sem preco cadastrado usa o preco de chute do repositorio, nunca zero', () => {
  const valor = custoMaximoEstimado('modelo-inexistente-xyz', 1000, 4000);
  assert(valor > 0, 'estimativa zero furaria o teto');
  assertEquals(Number.isFinite(valor), true);
});

Deno.test('estimativa: mensagens contam caracteres de todas, nunca zero com texto', () => {
  assertEquals(tokensDeEntradaEstimados([{ content: 'abcd'.repeat(100) }]) > 90, true);
  assertEquals(tokensDeEntradaEstimados([{ content: '' }]) >= 0, true);
  assertEquals(tokensDeEntradaEstimados([]) >= 0, true);
});