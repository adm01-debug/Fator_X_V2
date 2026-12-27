// OpenRouter Provider

import type { LLMCallParams, LLMResult } from '../types.ts';
import { assertProviderOk, normalizeOpenAIResponse } from '../utils.ts';
import { ferramentasOpenAI } from '../ferramentas.ts';
import { fetchWithTimeout, withRetry } from '../../_shared/retry.ts';

export async function callOpenRouter(
  params: LLMCallParams,
  apiKey: string,
  referer: string,
): Promise<LLMResult> {
  const response = await withRetry(
    () =>
      fetchWithTimeout('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        timeoutMs: 60_000,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': referer,
          'X-Title': 'Fator X',
        },
        body: JSON.stringify({
          model: params.model,
          messages: params.messages,
          temperature: params.temperature,
          max_tokens: params.max_tokens,
          ...ferramentasOpenAI(params),
        }),
      }),
    { attempts: 3, baseMs: 300 },
  );
  await assertProviderOk(response, 'openrouter');
  const result = await response.json();
  return normalizeOpenAIResponse(result);
}
