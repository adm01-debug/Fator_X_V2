// E101: o que vai ao provedor nao leva senha, chave nem segredo; o dado do cliente fica (D21).
//
// Fica fora do index.ts porque o index sobe o servidor no import; assim o teste consegue
// exercitar exatamente estas funcoes, que sao as que callWithFallback usa em cada tentativa.

import { barrarSegredos } from "../_shared/security.ts";
import type { ProviderOption } from "./types.ts";

/** Nomes dos padroes barrados em um lote de mensagens (para a trace; nunca o valor). */
export function acharSegredos(
  mensagens: Array<{ content?: unknown }>,
): string[] | undefined {
  const nomes: string[] = [];
  for (const m of mensagens) {
    if (typeof m.content !== "string") continue;
    for (const a of barrarSegredos(m.content).achados) nomes.push(a.nome);
  }
  return nomes.length > 0 ? nomes : undefined;
}

/**
 * Mascara segredo em toda mensagem (system, historico, usuario). Nome, CPF, telefone e
 * e-mail seguem reais: o atendimento precisa do dado (D21).
 */
export function safeMessagesParaProvider<
  T extends { role?: string; content?: unknown },
>(
  mensagens: T[],
): T[] {
  return mensagens.map((m) => {
    if (typeof m.content !== "string") return m;
    const r = barrarSegredos(m.content);
    return r.barrou ? { ...m, content: r.texto } : m;
  });
}

/** O que vai ao provedor: a mensagem barrada e o modelo do provedor da vez. */
export function montarCallParams<
  T extends { messages: Array<{ content?: unknown }> },
>(
  callParams: T,
  provider: ProviderOption,
): T {
  return {
    ...callParams,
    messages: safeMessagesParaProvider(callParams.messages),
    model: provider.model,
  };
}
