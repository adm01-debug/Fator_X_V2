// Anthropic Provider

import type { LLMCallParams, LLMResult } from '../types.ts';
import { TETO_POR_TIPO } from '../types.ts';
import { fetchWithTimeout, withRetry } from '../../_shared/retry.ts';
import { assertProviderOk } from '../utils.ts';

export async function callAnthropic(params: LLMCallParams, apiKey: string): Promise<LLMResult> {
  const systemMsg = params.messages.find((m) => m.role === 'system');
  const nonSystemMsgs = params.messages.filter((m) => m.role !== 'system');
  const response = await withRetry(
    () =>
      fetchWithTimeout('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        timeoutMs: params.timeoutMs ?? TETO_POR_TIPO.texto,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: params.model.replace('anthropic/', ''),
          system: systemMsg?.content || '',
          messages: nonSystemMsgs,
          temperature: params.temperature,
          max_tokens: params.max_tokens,
        }),
      }),
    { attempts: 3, baseMs: 300 },
  );
  await assertProviderOk(response, 'anthropic');
  const anthropicResult = await response.json();
  return {
    content: anthropicResult.content?.[0]?.text || '',
    usage: {
      prompt_tokens: anthropicResult.usage?.input_tokens || 0,
      completion_tokens: anthropicResult.usage?.output_tokens || 0,
      total_tokens:
        (anthropicResult.usage?.input_tokens || 0) + (anthropicResult.usage?.output_tokens || 0),
    },
    finish_reason: 'stop',
  };
}
