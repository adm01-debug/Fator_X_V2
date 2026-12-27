import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { LLM_PRICE_PER_1M } from '@/lib/llm-price-table.generated';
/**
 * OpenTelemetry GenAI Semantic Conventions for Nexus
 * Spec: https://opentelemetry.io/docs/specs/semconv/gen-ai/
 *
 * Standard attribute names for LLM tracing, compatible with
 * Langfuse, Arize Phoenix, Weights & Biases, Datadog LLM.
 */

// GenAI Semantic Convention attribute keys
export const GEN_AI = {
  // System
  SYSTEM: 'gen_ai.system', // 'anthropic', 'openai', 'openrouter'
  REQUEST_MODEL: 'gen_ai.request.model', // 'claude-sonnet-4-20250514'
  RESPONSE_MODEL: 'gen_ai.response.model', // actual model used

  // Token usage
  REQUEST_MAX_TOKENS: 'gen_ai.request.max_tokens',
  USAGE_INPUT_TOKENS: 'gen_ai.usage.input_tokens',
  USAGE_OUTPUT_TOKENS: 'gen_ai.usage.output_tokens',
  USAGE_TOTAL_TOKENS: 'gen_ai.usage.total_tokens',

  // Request params
  REQUEST_TEMPERATURE: 'gen_ai.request.temperature',
  REQUEST_TOP_P: 'gen_ai.request.top_p',
  REQUEST_STOP_SEQUENCES: 'gen_ai.request.stop_sequences',
  REQUEST_FREQUENCY_PENALTY: 'gen_ai.request.frequency_penalty',

  // Response
  RESPONSE_FINISH_REASON: 'gen_ai.response.finish_reasons',
  RESPONSE_ID: 'gen_ai.response.id',

  // Content (for logging prompt/completion)
  PROMPT: 'gen_ai.prompt',
  COMPLETION: 'gen_ai.completion',

  // Tool use
  TOOL_NAME: 'gen_ai.tool.name',
  TOOL_CALL_ID: 'gen_ai.tool.call_id',

  // Nexus-specific extensions
  NEXUS_AGENT_ID: 'nexus.agent.id',
  NEXUS_AGENT_NAME: 'nexus.agent.name',
  NEXUS_WORKSPACE_ID: 'nexus.workspace.id',
  NEXUS_ORACLE_MODE: 'nexus.oracle.mode',
  NEXUS_COST_USD: 'nexus.cost.usd',
  NEXUS_GUARDRAIL_TRIGGERED: 'nexus.guardrail.triggered',
  NEXUS_RAG_CHUNKS_USED: 'nexus.rag.chunks_used',
  NEXUS_CONTEXT_TIER: 'nexus.context.tier', // L0, L1, L2
  NEXUS_SKILL_USED: 'nexus.skill.used', // Self-evolution skill
} as const;

// Create a span-compatible attributes object for LLM calls
export function createGenAIAttributes(params: {
  system: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  temperature?: number;
  finishReason?: string;
  agentId?: string;
  agentName?: string;
  costUsd?: number;
}): Record<string, string | number | boolean> {
  const attrs: Record<string, string | number | boolean> = {
    [GEN_AI.SYSTEM]: params.system,
    [GEN_AI.REQUEST_MODEL]: params.model,
  };

  if (params.inputTokens !== undefined) attrs[GEN_AI.USAGE_INPUT_TOKENS] = params.inputTokens;
  if (params.outputTokens !== undefined) attrs[GEN_AI.USAGE_OUTPUT_TOKENS] = params.outputTokens;
  if (params.inputTokens && params.outputTokens)
    attrs[GEN_AI.USAGE_TOTAL_TOKENS] = params.inputTokens + params.outputTokens;
  if (params.temperature !== undefined) attrs[GEN_AI.REQUEST_TEMPERATURE] = params.temperature;
  if (params.finishReason) attrs[GEN_AI.RESPONSE_FINISH_REASON] = params.finishReason;
  if (params.agentId) attrs[GEN_AI.NEXUS_AGENT_ID] = params.agentId;
  if (params.agentName) attrs[GEN_AI.NEXUS_AGENT_NAME] = params.agentName;
  if (params.costUsd !== undefined) attrs[GEN_AI.NEXUS_COST_USD] = params.costUsd;

  return attrs;
}

/**
 * LLM Cost Estimator (Frontend Fallback)
 *
 * Devolve `null` quando não há preço conhecido para o modelo.
 *
 * IMPORTANT: This is for UI preview only. The "Single Source of Truth"
 * is the 'cost-calculator' Edge Function.
 */
export async function estimateCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): Promise<number | null> {
  try {
    // Três defeitos no mesmo caminho, que faziam esta chamada SEMPRE cair no
    // fallback local sem ninguém perceber:
    //  1. mandava a chave anon, e a edge passou a exigir JWT de usuário (401);
    //  2. mandava input_tokens/output_tokens, e o schema da edge é
    //     inputTokens/outputTokens (400 de payload inválido);
    //  3. lia cost_usd, e a edge devolve costUsd (0 mesmo quando dava 200).
    // `functions.invoke` repassa o JWT da sessão automaticamente.
    const { data, error } = await supabaseExternal.functions.invoke('cost-calculator', {
      body: { model, inputTokens, outputTokens },
    });
    if (!error && typeof data?.costUsd === 'number') return data.costUsd;
    if (error) throw error;
  } catch (err) {
    logger.error(
      'Failed to fetch from cost-calculator edge function, falling back to local estimation in otel-genai',
      err,
    );
  }

  // Etapa 123: a tabela do front não é mais uma lista própria — ela *deriva* da fonte única
  // (`_shared/ai-provider.ts`), a mesma que a edge `cost-calculator` usa. Antes esta era a quarta
  // tabela do sistema, com `gemini-2.5-pro` de saída a 10 em vez de 5 e `deepseek-chat` num id que
  // não existe; e quando o modelo não casava, aplicava `{input: 1, output: 3}` — preço inventado
  // apresentado como se fosse real.
  //
  // `calculateCostOnBackend` abaixo chama a MESMA edge, então não serve de reserva: se ela está
  // fora, ele falha igual. A reserva real é a fonte única, local e sem rede.
  const reserva = localCostUsd(model, inputTokens, outputTokens);
  if (reserva !== null) return reserva;

  logger.warn('estimateCost: modelo sem preço na fonte única e edge cost-calculator indisponível', {
    model,
  });
  return null;
}

/**
 * Custo em USD pela tabela local, GERADA da fonte única das edges
 * (`scripts/llm-price-table.mjs`). O front não tem cliente de banco nem pode importar de
 * `supabase/` (quebra o bundle), então a lista é gerada — nunca escrita à mão, nunca uma
 * segunda verdade.
 *
 * Devolve `null` quando o modelo não tem preço conhecido — nunca chuta.
 */
export function localCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null {
  const id = model.toLowerCase();
  const preco =
    LLM_PRICE_PER_1M[id] ??
    // A tela manda o id completo (`claude-sonnet-4-20250514`) e a tabela guarda a família
    // (`claude-sonnet-4`). Casamento por prefixo mais longo, determinístico.
    Object.keys(LLM_PRICE_PER_1M)
      .filter((k) => id.includes(k))
      .sort((a, b) => b.length - a.length)
      .map((k) => LLM_PRICE_PER_1M[k])[0];
  if (!preco) return null;
  return (inputTokens / 1_000_000) * preco[0] + (outputTokens / 1_000_000) * preco[1];
}
