/**
 * Etapa 028 — ensaio da contingencia (roda com `deno test`, sem rede e sem gasto).
 *
 * Prova o que o dono pediu: porta fora do ar, o sistema segue sem IA, e o que
 * sai nao finge ser resposta do modelo.
 */
import {
  assuntoDaReserva,
  corpoDaReserva,
  MOTIVOS_SEM_IA,
  respostaDaReserva,
  reservaLiberada,
  ultimoPedido,
} from './reservaLlm.ts';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ensaio falhou: ${msg}`);
}

Deno.test('provedor fora do ar: resposta de contingencia, custo zero e marcada', () => {
  const corpo = corpoDaReserva(MOTIVOS_SEM_IA.todos_falharam, 'quanto custa 300 canecas?', 'tr-1');
  assert(corpo.reserva === true, 'deveria vir marcada como reserva');
  assert(corpo.provider === 'reserva_local', 'provider deveria ser reserva_local');
  assert(corpo.cost_usd === 0, 'reserva nao custa nada');
  assert(corpo.usage.total_tokens === 0, 'reserva nao gasta token');
  assert(corpo.content.includes('300 canecas'), 'deveria citar o pedido da pessoa');
  assert(corpo.trace_id === 'tr-1', 'deveria carregar o trace');
});

Deno.test('mesma pergunta, mesma resposta (deterministica)', () => {
  const a = respostaDaReserva(MOTIVOS_SEM_IA.todos_falharam, 'oi');
  const b = respostaDaReserva(MOTIVOS_SEM_IA.todos_falharam, 'oi');
  assert(a === b, 'reserva deveria ser deterministica');
});

Deno.test('credito esgotado e trava degradada tem mensagem propria', () => {
  const credito = respostaDaReserva(MOTIVOS_SEM_IA.credito_esgotado, '');
  const trava = respostaDaReserva(MOTIVOS_SEM_IA.trava_degradada, '');
  assert(credito.includes('creditos'), 'credito esgotado deveria citar os creditos');
  assert(trava.includes('seguranca'), 'trava deveria citar seguranca');
});

Deno.test('ultimo pedido de pessoa e o que a reserva cita', () => {
  const pedido = ultimoPedido([
    { role: 'system', content: 'instrucao' },
    { role: 'user', content: 'primeiro' },
    { role: 'assistant', content: 'resposta' },
    { role: 'user', content: 'ultimo pedido' },
  ]);
  assert(pedido === 'ultimo pedido', 'deveria pegar o ultimo turno de pessoa');
  assert(ultimoPedido(undefined) === '', 'sem mensagens, vazio');
});

Deno.test('assunto longo e cortado para nao virar despejo de texto', () => {
  const corpo = corpoDaReserva(MOTIVOS_SEM_IA.todos_falharam, 'x'.repeat(500), 'tr');
  assert(assuntoDaReserva('x'.repeat(500)).length <= 200, 'assunto deveria ser cortado em 200');
  assert(corpo.content.length < 600, 'mensagem nao deveria crescer sem limite');
});

Deno.test('a reserva vem ligada e so desliga por variavel explicita', () => {
  assert(
    reservaLiberada(() => undefined),
    'padrao deveria ser ligada',
  );
  assert(
    !reservaLiberada((k) => (k === 'LLM_RESERVE_DISABLED' ? 'true' : undefined)),
    'desliga explicitamente',
  );
});
