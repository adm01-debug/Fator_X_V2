// Shared utilities for the LLM Gateway

import type { LLMResult, LLMToolCall, LLMToolDefinition } from "./types.ts";

/**
 * Converte `tools` do contrato v2 (formato plano: name/description/parameters) para o
 * array `tools` do formato OpenAI/chat-completions. Vazio quando nao ha ferramenta.
 */
export function toolPayload(
  params: {
    tools?: LLMToolDefinition[];
    tool_choice?: "auto" | "none" | "required";
  },
): Record<string, unknown> {
  if (!params.tools || params.tools.length === 0) return {};
  const out: Record<string, unknown> = {
    tools: params.tools.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        ...(t.description ? { description: t.description } : {}),
        parameters: t.parameters ?? { type: "object", properties: {} },
      },
    })),
  };
  if (params.tool_choice) out.tool_choice = params.tool_choice;
  return out;
}

/**
 * Mesmo conteudo no formato Anthropic (tools com `input_schema`, tool_choice em objeto).
 */
export function toolPayloadAnthropic(
  params: {
    tools?: LLMToolDefinition[];
    tool_choice?: "auto" | "none" | "required";
  },
): Record<string, unknown> {
  if (!params.tools || params.tools.length === 0) return {};
  const out: Record<string, unknown> = {
    tools: params.tools.map((t) => ({
      name: t.name,
      ...(t.description ? { description: t.description } : {}),
      input_schema: t.parameters ?? { type: "object", properties: {} },
    })),
  };
  if (params.tool_choice === "required") out.tool_choice = { type: "any" };
  else if (params.tool_choice === "none") out.tool_choice = { type: "none" };
  else if (params.tool_choice === "auto") out.tool_choice = { type: "auto" };
  return out;
}

/** Erro HTTP do provedor vira exceção: o gateway passa para o próximo da cadeia. */
export async function assertProviderOk(
  response: Response,
  provider: string,
): Promise<void> {
  if (response.ok) return;
  const body = await response.text().catch(() => "");
  const { status } = response;
  // 4xx (fora 408/429) é o pedido ou a chave, não o provedor fora do ar: não conta no circuit breaker.
  const countsForBreaker = status < 400 || status >= 500 || status === 408 ||
    status === 429;
  throw Object.assign(
    new Error(`${provider} HTTP ${status}: ${body.slice(0, 200)}`),
    {
      countsForBreaker,
    },
  );
}

export function normalizeOpenAIResponse(
  result: Record<string, unknown>,
): LLMResult {
  const choices = result.choices as
    | Array<{
      message?: { content?: string; tool_calls?: LLMToolCall[] };
      finish_reason?: string;
    }>
    | undefined;
  const usage = result.usage as {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  } | undefined;
  const error = result.error as { message?: string } | undefined;

  // Ha provedor que devolve o erro com HTTP 200 e sem `choices`.
  if (!choices?.[0] && error) {
    throw new Error(error.message || "Erro do provedor sem mensagem");
  }

  let content = choices?.[0]?.message?.content || "";
  content = content.replace(/<think>[\s\S]*?<\/think>\s*/g, "").trim();

  // Sem isto as ferramentas pedidas pelo modelo eram descartadas e a porta devolvia
  // `stop` com texto vazio, embora o contrato v2 ja aceitasse `tools` (etapa 016).
  const toolCalls = choices?.[0]?.message?.tool_calls;
  const finishReason = choices?.[0]?.finish_reason || "stop";

  return {
    content,
    usage: {
      prompt_tokens: usage?.prompt_tokens || 0,
      completion_tokens: usage?.completion_tokens || 0,
      total_tokens: usage?.total_tokens ||
        (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0),
    },
    finish_reason: finishReason,
    ...(Array.isArray(toolCalls) && toolCalls.length > 0
      ? { tool_calls: toolCalls }
      : {}),
  };
}
