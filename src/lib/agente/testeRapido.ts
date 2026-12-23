/**
 * Chamada de teste do agente durante o wizard.
 *
 * A prévia do passo "prompt rápido" só desenhava o que já estava no formulário:
 * nenhuma chamada saía, então o botão de testar não provava nada. Aqui ficam a
 * montagem do pedido e a leitura da resposta da function `quick-agent-test`,
 * isoladas para poderem ser testadas sem rede.
 */

export interface PedidoTesteAgente {
  system_prompt: string;
  user_message: string;
  model: string;
}

export interface RespostaTesteAgente {
  texto: string;
  modeloUsado: string | null;
  latenciaMs: number | null;
  tokens: number | null;
  custoUsd: number | null;
}

/** Motivo em português quando a prévia não pode ser executada. */
export function motivoIndisponivel(prompt: string, mensagem: string): string | null {
  if (prompt.trim().length < 10) return 'Escreva ao menos 10 caracteres no system prompt.';
  if (!mensagem.trim()) return 'Digite a mensagem de teste.';
  return null;
}

export function montarPedidoTeste(
  prompt: string,
  mensagem: string,
  modelo: string,
): PedidoTesteAgente {
  return {
    system_prompt: prompt,
    user_message: mensagem,
    model: modelo || 'google/gemini-2.5-flash',
  };
}

/** Lê a resposta da edge, aceitando campo ausente sem inventar valor. */
export function lerRespostaTeste(bruto: unknown): RespostaTesteAgente {
  const b = (bruto ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    texto: typeof b.response === 'string' ? b.response : '',
    modeloUsado: typeof b.model_used === 'string' ? b.model_used : null,
    latenciaMs: num(b.latency_ms),
    tokens: num(b.total_tokens),
    custoUsd: num(b.cost_usd),
  };
}

/** Erro vindo da edge (`{error: "..."}`) ou uma mensagem genérica. */
export function lerErroTeste(bruto: unknown): string {
  const b = (bruto ?? {}) as Record<string, unknown>;
  return typeof b.error === 'string' && b.error ? b.error : 'Falha ao testar o agente.';
}
