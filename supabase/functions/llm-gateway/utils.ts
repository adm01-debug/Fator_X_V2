// Shared utilities for the LLM Gateway

import type { LLMResult } from './types.ts';

/** Erro HTTP do provedor vira exceção: o gateway passa para o próximo da cadeia. */
export async function assertProviderOk(response: Response, provider: string): Promise<void> {
  if (response.ok) return;
  const body = await response.text().catch(() => '');
  const { status } = response;
  // 4xx (fora 408/429) é o pedido ou a chave, não o provedor fora do ar: não conta no circuit breaker.
  const countsForBreaker = status < 400 || status >= 500 || status === 408 || status === 429;
  throw Object.assign(new Error(`${provider} HTTP ${status}: ${body.slice(0, 200)}`), {
    countsForBreaker,
  });
}

export function normalizeOpenAIResponse(result: Record<string, unknown>): LLMResult {
  const choices = result.choices as
    Array<{ message?: { content?: string }; finish_reason?: string }> | undefined;
  const usage = result.usage as
    { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined;
  const error = result.error as { message?: string } | undefined;

  // Há provedor que devolve o erro com HTTP 200 e sem `choices`.
  if (!choices?.[0] && error) throw new Error(error.message || 'Erro do provedor sem mensagem');

  let content = choices?.[0]?.message?.content || '';
  content = content.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();

  return {
    content,
    usage: {
      prompt_tokens: usage?.prompt_tokens || 0,
      completion_tokens: usage?.completion_tokens || 0,
      total_tokens:
        usage?.total_tokens || (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0),
    },
    finish_reason: choices?.[0]?.finish_reason || 'stop',
  };
}

/**
 * `workspace_secrets.encrypted_value` é `bytea` e `workspace_secret_value()` devolve a coluna
 * como texto, ou seja `\x736b…`. Sem decodificar, a chave do workspace ia ao provedor em hexa.
 */
export function decodeByteaText(value: string): string {
  if (!/^\\x(?:[0-9a-f]{2})+$/i.test(value)) return value;
  const bytes = value
    .slice(2)
    .match(/../g)!
    .map((h) => parseInt(h, 16));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/**
 * Remove blocos `<think>…</think>` de uma resposta que chega em pedaços: a tag pode vir
 * partida entre dois tokens, então o sufixo que ainda pode virar tag fica retido.
 * Mesmo recorte de `normalizeOpenAIResponse` na chamada sem streaming.
 */
export function createThinkFilter(): { push: (token: string) => string; flush: () => string } {
  const OPEN = '<think>';
  const CLOSE = '</think>';
  let buffer = '';
  let inside = false;
  let trimNext = false;

  const partialTag = (text: string, tag: string) => {
    for (let n = Math.min(tag.length - 1, text.length); n > 0; n--) {
      if (tag.startsWith(text.slice(-n))) return n;
    }
    return 0;
  };
  const visible = (segment: string) => {
    if (!trimNext) return segment;
    const trimmed = segment.trimStart();
    if (trimmed) trimNext = false;
    return trimmed;
  };

  return {
    push(token) {
      buffer += token;
      let out = '';
      for (;;) {
        const tag = inside ? CLOSE : OPEN;
        const at = buffer.indexOf(tag);
        if (at >= 0) {
          if (!inside) out += visible(buffer.slice(0, at));
          else trimNext = true;
          buffer = buffer.slice(at + tag.length);
          inside = !inside;
          continue;
        }
        const cut = buffer.length - partialTag(buffer, tag);
        if (!inside) out += visible(buffer.slice(0, cut));
        buffer = buffer.slice(cut);
        return out;
      }
    },
    flush() {
      const rest = inside ? '' : visible(buffer);
      buffer = '';
      return rest;
    },
  };
}

/**
 * Redige PII em toda a conversa, não só na última pergunta: o histórico também vai para o
 * provedor. A mensagem de sistema fica de fora (é instrução escrita pelo operador).
 */
export function redactConversation<T extends { role: string; content: string }>(
  messages: T[],
  redact: (text: string) => string,
): T[] {
  return messages.map((m) => (m.role === 'system' ? m : { ...m, content: redact(m.content) }));
}
