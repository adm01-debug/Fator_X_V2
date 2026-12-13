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

// ÚNICA tabela de preço das edge functions (etapa 123 do docs/qa). Unidade vencedora: **USD por
// 1M tokens**, porque é a unidade em que o provedor publica o preço. Conversão para BRL é
// apresentação e fica no front — não entra nesta camada.
//
// As chaves são o id **original** do modelo, o mesmo que `model_pricing.model_pattern` usa e o
// mesmo que `aiCostUsd` recebe. NÃO normalize com `aiModel()` antes de chamar `aiCostUsd`:
// `aiModel()` converte qualquer id desconhecido para deepseek, e aí gemini/gpt-5 nunca casariam.
// `aiCostUsd` já normaliza caixa (`toLowerCase`).
//
// Fonte única de cada linha: `public.model_pricing` (migration 20260401200000, em USD por 1k —
// aqui multiplicado por 1000). O que só existia em tabela local e não tem preço publicado lá
// permanece com a fonte anotada na linha.
const PRICES_PER_1M: Record<string, [number, number]> = {
  // DeepSeek — https://openrouter.ai/models (consultada em 21/11/2026).
  'deepseek/deepseek-chat-v3-0324': [0.28, 0.42],
  'deepseek/deepseek-reasoner': [0.55, 2.19],
  // Anthropic — model_pricing: claude-haiku-4 (0.0008 / 0.004 por 1k). `claude-3.5-haiku` do
  // OpenRouter é a mesma família e o mesmo preço.
  'anthropic/claude-3.5-haiku': [0.8, 4.0],
  'anthropic/claude-haiku-4': [0.8, 4.0],
  'anthropic/claude-sonnet-4': [3.0, 15.0],
  'anthropic/claude-opus-4': [15.0, 75.0],
  // Google — model_pricing: gemini-2.5-flash (0.000075 / 0.0003) e gemini-2.5-pro (0.00125 / 0.005).
  'google/gemini-2.5-flash': [0.075, 0.3],
  'google/gemini-2.5-pro': [1.25, 5.0],
  // Sem linha em model_pricing — preço do provedor, sem fonte versionada.
  'google/gemini-2.5-flash-lite': [0.0375, 0.15],
  'google/gemini-2.0-flash': [0.075, 0.3],
  'google/gemini-3-flash-preview': [0.1, 0.4],
  // OpenAI — model_pricing: gpt-4o (0.005 / 0.015) e gpt-4o-mini (0.00015 / 0.0006).
  'openai/gpt-4o': [5.0, 15.0],
  'openai/gpt-4o-mini': [0.15, 0.6],
  'openai/gpt-5': [2.5, 10.0],
  'openai/gpt-5-mini': [0.25, 1.0],
  'openai/gpt-5-nano': [0.05, 0.2],
  // Meta — model_pricing: llama-4 (0.0002 / 0.0008).
  'meta-llama/llama-4': [0.2, 0.8],
  // Ids que as edges usam SEM prefixo de provedor (`smart-model-router`, `otel-genai`). Mesmo preço
  // da linha com prefixo correspondente — a duplicação é de chave, não de número.
  'claude-haiku-4-5': [0.8, 4.0],
  'claude-sonnet-4': [3.0, 15.0],
  'claude-opus-4': [15.0, 75.0],
  'gemini-2.0-flash': [0.075, 0.3],
  'gemini-2.5-flash': [0.075, 0.3],
  'gemini-2.5-pro': [1.25, 5.0],
  'gpt-4o': [5.0, 15.0],
  'gpt-4o-mini': [0.15, 0.6],
  'llama-4': [0.2, 0.8],
  // Etapa 202: modelos que `smart-model-router` e `quickAgentTemplates` recomendam e que não
  // tinham linha aqui. Sem preço o roteador jogava `FALLBACK_PRICE_PER_1M` (0.1/0.4) e o custo
  // da tela saia inventado — 37x abaixo do real no Opus. Ids com sufixo de data/versão e
  // `gemini-3.1-pro-preview` (sem preço em `model_pricing`) usam o preço da família.
  'anthropic/claude-3.7-sonnet': [3.0, 15.0],
  'claude-haiku-4-5-20251001': [0.8, 4.0],
  'claude-sonnet-4-6': [3.0, 15.0],
  'claude-opus-4-6': [15.0, 75.0],
  // Etapa 202: id que as edges de NLP/RAG chamam (`Qwen/Qwen3-30B-A3B`, 4 chamadas vivas); valor
  // recuperado do catálogo 2026 em `src/config/huggingface-models.ts` (`qwen3-30b-a3b`).
  'Qwen/Qwen3-30B-A3B': [0.03, 0.12],
  'openai/gpt-5.2': [1.75, 14.0],
  'google/gemini-3.1-pro-preview': [1.25, 5.0],
};

/**
 * Preço de chute para modelo fora da tabela — USD por 1M tokens (entrada, saída).
 * É o ÚNICO número de chute do repositório: quem precisa estimar sem preço conhecido usa este,
 * em vez de inventar tabela própria. Nunca é devolvido por `aiCostUsd`, que prefere `null`
 * ("não sei o preço" ≠ "custa zero").
 */
export const FALLBACK_PRICE_PER_1M: readonly [number, number] = [0.1, 0.4];

/** Custo em USD de uma chamada; null se o modelo não estiver na tabela de preço conhecida. */
export function aiCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number | null {
  if (!model) return null;
  const p = PRICES_PER_1M[model.toLowerCase()];
  if (!p) return null;
  return (promptTokens / 1_000_000) * p[0] + (completionTokens / 1_000_000) * p[1];
}

/** Lista de ids com preço conhecido — usada por guard de teste e por diagnóstico. */
export function aiPricedModels(): string[] {
  return Object.keys(PRICES_PER_1M);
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
