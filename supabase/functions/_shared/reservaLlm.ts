/**
 * Etapa 028 do Plano de IA — plano de contingencia.
 *
 * Quando **todos** os provedores de IA falham (fora do ar, disjuntor aberto, sem
 * chave), a porta nao pode cair em cima de quem chamou: o sistema tem de continuar
 * respondendo, sem IA. Durante a transicao ha uma reserva local, que nao chama
 * modelo nenhum e por isso nao custa nada.
 *
 * A reserva e deterministica de proposito: mesma pergunta devolve a mesma resposta,
 * auditavel e sem gasto. Ela nunca finge ser o modelo — o corpo sai com
 * `reserva: true` e `provider: 'reserva_local'` para o chamador saber que aquilo
 * nao veio do provedor.
 */

export interface TurnoDaReserva {
  role: string;
  content: string;
}

/** Motivos de recusa conhecidos de quando a IA nao pode ser chamada. */
export const MOTIVOS_SEM_IA = {
  todos_falharam: 'todos_os_provedores_falharam',
  nenhum_configurado: 'nenhum_provedor_configurado',
  credito_esgotado: 'credito_esgotado',
  trava_degradada: 'guardrails_unavailable',
} as const;

/**
 * Texto de contingencia: explica, em portugues, que a IA esta fora no momento e
 * o que a pessoa deve fazer. Nao inventa resposta de negocio.
 */
/** Trecho do pedido citado na contingencia, normalizado e cortado em 200 caracteres. */
export function assuntoDaReserva(pedido: string): string {
  return pedido.replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function respostaDaReserva(motivo: string, ultimoPedido: string): string {
  const assunto = assuntoDaReserva(ultimoPedido);
  const abertura =
    motivo === MOTIVOS_SEM_IA.credito_esgotado
      ? 'Os creditos de IA deste colaborador acabaram.'
      : motivo === MOTIVOS_SEM_IA.trava_degradada
        ? 'As travas de seguranca da IA estao fora do ar; por seguranca a IA foi desligada.'
        : 'A IA esta fora do ar neste momento.';
  const pedido = assunto ? ` Sobre "${assunto}":` : '';
  return (
    `${abertura}${pedido} a solicitacao foi registrada e sera respondida assim que a IA ` +
    'voltar. Nenhuma resposta automatica foi gerada pelo modelo.'
  );
}

/** Corpo de resposta com a mesma forma da resposta normal, marcado como reserva. */
export function corpoDaReserva(motivo: string, ultimoPedido: string, traceId: string) {
  return {
    content: respostaDaReserva(motivo, ultimoPedido),
    model: 'reserva_local',
    provider: 'reserva_local',
    reserva: true,
    motivo,
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    cost_usd: 0,
    latency_ms: 0,
    trace_id: traceId,
  };
}

/** Ultimo turno de pessoa na conversa — o que a reserva usa para citar o pedido. */
export function ultimoPedido(messages: TurnoDaReserva[] | undefined): string {
  if (!Array.isArray(messages)) return '';
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.role === 'user' && typeof m.content === 'string') return m.content;
  }
  return '';
}

/** A reserva esta liberada? Padrao: sim (o sistema segue sem IA). */
export function reservaLiberada(env: (k: string) => string | undefined): boolean {
  return env('LLM_RESERVE_DISABLED') !== 'true';
}
