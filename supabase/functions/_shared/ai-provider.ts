/**
 * Provedor de IA (chat) das edge functions: OpenRouter (API compatível com OpenAI).
 * Substitui o DeepSeek direto (DEEPSEEK_API_KEY) e o Lovable AI Gateway (LOVABLE_API_KEY),
 * que não existem mais no projeto.
 *
 * Hermes: o código existe, mas o provedor NÃO está provisionado (nem HERMES_API_KEY nem
 * HERMES_BASE_URL existem nos secrets de Actions nem no runtime — etapa 105). Enquanto o
 * segredo não existir, o elo simplesmente não entra na cadeia e o llm-gateway registra
 * `provider_not_configured` uma vez por execução. A URL default vive só em HERMES_CHAT_COMPLETIONS_URL,
 * para os dois pontos de uso não divergirem.
 *
 * Secret obrigatório: OPENROUTER_API_KEY.
 * Opcionais: OPENROUTER_MODEL (padrão deepseek/deepseek-chat-v3-0324) e
 *            OPENROUTER_MODEL_PRO (padrão deepseek/deepseek-reasoner).
 */

export const AI_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions';

/** URL do Hermes (provedor OpenAI-compatível). Única fonte do literal — etapa 105. */
export const HERMES_CHAT_COMPLETIONS_URL = 'https://api.hermes.ai/v1/chat/completions';
export const HERMES_API_KEY_ENV = 'HERMES_API_KEY';
export const AI_API_KEY_ENV = 'OPENROUTER_API_KEY';

// Modelos "topo de linha" vão para o modelo pro; o resto para o flash.
const DIRECT_MODELS = new Set([
  'deepseek/deepseek-chat-v3-0324',
  'deepseek/deepseek-reasoner',
  'anthropic/claude-3.5-haiku',
]);
const PRO_HINT = /(-pro\b|\bpro\b|gpt-5(?!-(mini|nano))|opus|sonnet|reasoner)/i;

/** Converte qualquer id de modelo legado (deepseek-flash, google/…, openai/…, anthropic/…) para OpenRouter. */
export function aiModel(requested?: string | null): string {
  const flash = Deno.env.get('OPENROUTER_MODEL') || 'deepseek/deepseek-chat-v3-0324';
  const pro = Deno.env.get('OPENROUTER_MODEL_PRO') || 'deepseek/deepseek-reasoner';
  if (!requested) return flash;
  // Só repassa nomes aceitos pela API (ids OpenRouter completos); ids legados são convertidos.
  if (DIRECT_MODELS.has(requested.toLowerCase())) return requested.toLowerCase();
  if (/^deepseek-reasoner$/i.test(requested)) return pro;
  if (/^(deepseek-flash|deepseek-v4-flash)$/i.test(requested)) return flash;
  if (/^deepseek-v4-pro$/i.test(requested)) return pro;
  return PRO_HINT.test(requested) ? pro : flash;
}

// USD por 1M tokens na OpenRouter (entrada sem cache, saída) — conservador; via ai-restricted no pico.
// Fonte: https://openrouter.ai/models (consultada em 21/11/2026).
const PRICES_PER_1M: Record<string, [number, number]> = {
  'deepseek/deepseek-chat-v3-0324': [0.28, 0.42],
  'deepseek/deepseek-reasoner': [0.55, 2.19],
  'anthropic/claude-3.5-haiku': [0.8, 4.0],
};

/** Custo em USD de uma chamada; null se o modelo não estiver na tabela OpenRouter conhecida. */
export function aiCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number | null {
  const p = PRICES_PER_1M[model.toLowerCase()];
  if (!p) return null;
  return (promptTokens / 1_000_000) * p[0] + (completionTokens / 1_000_000) * p[1];
}

// ---------------------------------------------------------------------------------------------
// Gravação de consumo (etapa 126 do docs/qa).
//
// Só o `llm-gateway` gravava: as 17 edges que falam com a OpenRouter direto (importando deste
// arquivo) chamavam a API paga e não deixavam rastro em `usage_records` — o custo do produto era
// invisível para o relatório de gasto. Em vez de espalhar um INSERT por 17 arquivos, o registro
// fica aqui, no único módulo que todas elas já importam.
//
// Chamada: `registrarConsumoLlm({ model, usage, caller, ... })` logo depois do `fetch` da API.
// Nunca lança: consumo não pode derrubar a resposta do usuário.
// ---------------------------------------------------------------------------------------------

/** Formato do campo `usage` da resposta da API (OpenAI-compatível). */
export interface AiUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

/** Contexto que só a edge conhece: quem chamou e de qual inquilino. */
export interface ConsumoLlmContexto {
  /** Nome da edge, gravado em `metadata.caller`. */
  caller: string;
  workspaceId?: string | null;
  agentId?: string | null;
  userId?: string | null;
}

interface QueryBuilder {
  insert: (row: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
}

interface ClienteRegistro {
  from: (table: string) => QueryBuilder;
}

/**
 * Grava uma chamada de LLM em `usage_records`.
 *
 * `model` é o id efetivamente enviado à OpenRouter (passe por `aiModel()` antes). Quando o modelo
 * não está na tabela de preços, o custo é `null` e `tokens` continua gravado — preferimos "gastou N
 * tokens, custo desconhecido" a inventar número.
 *
 * Sem `workspaceId` não há linha: `workspace_id` é a chave da RLS e o relatório é por inquilino.
 */
export async function registrarConsumoLlm(
  supabase: ClienteRegistro,
  ctx: ConsumoLlmContexto,
  model: string,
  usage: AiUsage | null | undefined,
  latencyMs?: number,
): Promise<void> {
  if (!ctx.workspaceId || !usage) return;
  const promptTokens = usage.prompt_tokens ?? 0;
  const completionTokens = usage.completion_tokens ?? 0;
  const totalTokens = usage.total_tokens ?? promptTokens + completionTokens;
  if (totalTokens <= 0) return;
  try {
    const { error } = await supabase.from('usage_records').insert({
      workspace_id: ctx.workspaceId,
      agent_id: ctx.agentId ?? null,
      user_id: ctx.userId ?? null,
      record_type: 'llm_call',
      tokens: totalTokens,
      cost_usd: aiCostUsd(model, promptTokens, completionTokens),
      metadata: {
        model,
        provider: 'openrouter',
        caller: ctx.caller,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        ...(latencyMs === undefined ? {} : { latency_ms: latencyMs }),
      },
    });
    if (error) console.error('[ai-provider] falha ao gravar usage_records', error);
  } catch (err) {
    console.error('[ai-provider] falha ao gravar usage_records', err);
  }
}
