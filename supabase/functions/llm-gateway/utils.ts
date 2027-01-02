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
    // Etapa 446: o status viaja no erro para a recusa de chave ser reconhecida.
    status,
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
