/**
 * Provedor de IA (chat) das edge functions: DeepSeek direto (API compatível com OpenAI).
 *
 * Só o Flash: o modelo Pro/reasoner foi vetado pelo dono por custo. Qualquer id de modelo — o que
 * está no código e o que o agente traz gravado no banco — vira `AI_CHAT_MODEL` no envio.
 *
 * Continua na OpenRouter só o que o chat do DeepSeek não atende: transcrição de áudio
 * (`voice-transcribe`), voz do podcast em português (`notebook-podcast-generate`) e embeddings
 * (`rag-embed-v2`).
 *
 * Hermes: o código existe, mas o provedor NÃO está provisionado (nem HERMES_API_KEY nem
 * HERMES_BASE_URL existem nos secrets de Actions nem no runtime — etapa 105). Enquanto o
 * segredo não existir, o elo simplesmente não entra na cadeia e o llm-gateway registra
 * `provider_not_configured` uma vez por execução. A URL default vive só em HERMES_CHAT_COMPLETIONS_URL,
 * para os dois pontos de uso não divergirem.
 *
 * Secret obrigatório: DEEPSEEK_API_KEY.
 */

export const AI_CHAT_COMPLETIONS_URL = 'https://api.deepseek.com/chat/completions';
export const AI_API_KEY_ENV = 'DEEPSEEK_API_KEY';
export const AI_CHAT_MODEL = 'deepseek-flash';

/**
 * Campos que toda chamada de chat envia ao DeepSeek. O raciocínio vem ligado por padrão e é
 * cobrado como saída; aqui ele fica desligado.
 */
export const AI_CHAT_DEFAULTS = {
  model: AI_CHAT_MODEL,
  thinking: { type: 'disabled' },
} as const;

/** OpenRouter: só áudio e embeddings (ver o cabeçalho). */
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_API_KEY_ENV = 'OPENROUTER_API_KEY';

/** URL do Hermes (provedor OpenAI-compatível). Única fonte do literal — etapa 105. */
export const HERMES_CHAT_COMPLETIONS_URL = 'https://api.hermes.ai/v1/chat/completions';
export const HERMES_API_KEY_ENV = 'HERMES_API_KEY';

/** Modelo realmente enviado ao DeepSeek, seja qual for o pedido (ids legados, Pro, outro provedor). */
export function aiModel(_requested?: string | null): string {
  return AI_CHAT_MODEL;
}

// ÚNICA tabela de preço das edge functions (etapa 123 do docs/qa). Unidade vencedora: **USD por
// 1M tokens**, porque é a unidade em que o provedor publica o preço. Conversão para BRL é
// apresentação e fica no front — não entra nesta camada.
//
// As chaves são o id do modelo **realmente chamado**, o mesmo que `model_pricing.model_pattern` usa e
// o mesmo que `aiCostUsd` recebe: `AI_CHAT_MODEL` quando a chamada foi ao DeepSeek, e o id original
// quando foi a outro provedor (chave própria do workspace) ou é só comparação de catálogo.
// `aiCostUsd` já normaliza caixa (`toLowerCase`).
//
// Fonte única de cada linha: `public.model_pricing` (migration 20260401200000, em USD por 1k —
// aqui multiplicado por 1000). O que só existia em tabela local e não tem preço publicado lá
// permanece com a fonte anotada na linha.
const PRICES_PER_1M: Record<string, [number, number]> = {
  // DeepSeek direto — api-docs.deepseek.com (21/12/2026), fora do pico; no pico custa o dobro.
  'deepseek-flash': [0.15, 0.6],
  // DeepSeek via OpenRouter — https://openrouter.ai/models (consultada em 21/11/2026).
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
  // Preço da OpenRouter em 21/12/2026 (texto; áudio de entrada custa 1.0).
  'google/gemini-3-flash-preview': [0.5, 3.0],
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
  // Haiku 4.5 e Opus 4.6: preço oficial da Anthropic (platform.claude.com, 31/12/2026). As linhas de
  // `claude-haiku-4` e `claude-opus-4` acima são da geração anterior e não valem para estes.
  'claude-haiku-4-5': [1.0, 5.0],
  // Ids de API (com a versao datada) que o `smart-model-router` entrega. Sem a chave o
  // custo da chamada saia indefinido e a carteira de creditos nao debitava.
  'claude-haiku-4-5-20251001': [1.0, 5.0],
  'claude-sonnet-4-6': [3.0, 15.0],
  'claude-opus-4-6': [5.0, 25.0],
  'claude-sonnet-4': [3.0, 15.0],
  'claude-opus-4': [15.0, 75.0],
  'gemini-2.0-flash': [0.075, 0.3],
  'gemini-2.5-flash': [0.075, 0.3],
  'gemini-2.5-pro': [1.25, 5.0],
  'gpt-4o': [5.0, 15.0],
  'gpt-4o-mini': [0.15, 0.6],
  'llama-4': [0.2, 0.8],
  // Oferecidos no assistente de criação ou chamados pelas edges de NLP/RAG sem linha aqui: o
  // custo saía indefinido e a carteira não debitava. `gemini-3.1-pro-preview` usa o da família.
  'anthropic/claude-3.7-sonnet': [3.0, 15.0],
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
  const id = model.toLowerCase();
  // O mesmo modelo chega como `anthropic/claude-haiku-4-5`, `claude-haiku-4-5` ou, gravado pelo
  // seletor do agente, `claude-haiku-4.5`.
  const semProvedor = id.slice(id.lastIndexOf('/') + 1);
  const p =
    PRICES_PER_1M[id] ??
    PRICES_PER_1M[semProvedor] ??
    PRICES_PER_1M[semProvedor.replace(/(\d)\.(\d)/, '$1-$2')];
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
// Só o `llm-gateway` gravava: as edges que falam com o provedor direto (importando deste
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
 * `model` é o id efetivamente enviado ao provedor (no DeepSeek, `AI_CHAT_MODEL`). Quando o modelo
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
        provider: model === AI_CHAT_MODEL ? 'deepseek' : 'openrouter',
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
