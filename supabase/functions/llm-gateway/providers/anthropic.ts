// Anthropic Provider

import type { LLMCallParams, LLMResult } from '../types.ts';
import { fetchWithTimeout, withRetry } from '../../_shared/retry.ts';
import { assertProviderOk, toolPayloadAnthropic } from '../utils.ts';

export async function callAnthropic(params: LLMCallParams, apiKey: string): Promise<LLMResult> {
  const systemMsg = params.messages.find((m) => m.role === 'system');
  const nonSystemMsgs = params.messages.filter((m) => m.role !== 'system');
  const response = await withRetry(
    () =>
      fetchWithTimeout('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        timeoutMs: 60_000,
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
          ...toolPayloadAnthropic(params),
        }),
      }),
    { attempts: 3, baseMs: 300 },
  );
  await assertProviderOk(response, 'anthropic');
  const anthropicResult = await response.json();
  const blocks = (anthropicResult.content || []) as Array<{
    type?: string;
    text?: string;
    id?: string;
    name?: string;
    input?: unknown;
  }>;
  const toolUses = blocks.filter((b) => b.type === 'tool_use');
  return {
    content: blocks
      .filter((b) => b.type === 'text')
      .map((b) => b.text || '')
      .join('')
      .trim(),
    usage: {
      prompt_tokens: anthropicResult.usage?.input_tokens || 0,
      completion_tokens: anthropicResult.usage?.output_tokens || 0,
      total_tokens:
        (anthropicResult.usage?.input_tokens || 0) + (anthropicResult.usage?.output_tokens || 0),
    },
    finish_reason: anthropicResult.stop_reason || 'stop',
    ...(toolUses.length > 0
      ? {
          tool_calls: toolUses.map((b) => ({
            id: b.id || '',
            type: 'function' as const,
            function: { name: b.name || '', arguments: JSON.stringify(b.input ?? {}) },
          })),
        }
      : {}),
  };
}
