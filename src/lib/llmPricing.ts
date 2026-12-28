/**
 * Custo de LLM no front.
 *
 * Etapa 125 do `docs/qa/04-PLANO.md` (COST-03): **nao existe tabela de preco aqui**.
 * A tabela que existia (`LLM_PRICING`) precificava 10 modelos do Google/OpenAI/
 * Anthropic que o sistema nao chama — o padrao real e `deepseek/deepseek-chat-v3-0324`
 * via OpenRouter (`supabase/functions/_shared/ai-provider.ts:3`) — e devolvia numero
 * mesmo para modelo sem preco. A fonte e `model_pricing` no banco, lida por
 * `cost-calculator`/`llm-gateway`; o front usa o valor medido que eles devolvem.
 *
 * `label` e `context_window` continuam aqui: sao catalogo para a UI, nao preco.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export interface ModelPrice {
  model: string;
  label: string;
  provider: 'google' | 'openai' | 'anthropic';
  /** USD por 1M de tokens. `null` = sem preço cadastrado (nunca inventar). */
  input_per_million: number | null;
  output_per_million: number | null;
  avg_latency_ms: number;
  context_window: number;
}

export const LLM_MODELS: ModelPrice[] = [
  // Google Gemini
  {
    model: 'google/gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    provider: 'google',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 800,
    context_window: 1_000_000,
  },
  {
    model: 'google/gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    provider: 'google',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 500,
    context_window: 1_000_000,
  },
  {
    model: 'google/gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    provider: 'google',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 2200,
    context_window: 2_000_000,
  },
  {
    model: 'google/gemini-3-flash-preview',
    label: 'Gemini 3 Flash',
    provider: 'google',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 700,
    context_window: 1_000_000,
  },
  {
    model: 'google/gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro',
    provider: 'google',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 2400,
    context_window: 2_000_000,
  },
  // OpenAI
  {
    model: 'openai/gpt-5',
    label: 'GPT-5',
    provider: 'openai',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 2800,
    context_window: 400_000,
  },
  {
    model: 'openai/gpt-5-mini',
    label: 'GPT-5 Mini',
    provider: 'openai',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 1200,
    context_window: 200_000,
  },
  {
    model: 'openai/gpt-5-nano',
    label: 'GPT-5 Nano',
    provider: 'openai',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 600,
    context_window: 128_000,
  },
  {
    model: 'openai/gpt-5.2',
    label: 'GPT-5.2',
    provider: 'openai',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 3000,
    context_window: 400_000,
  },
  // Anthropic
  {
    model: 'anthropic/claude-3.7-sonnet',
    label: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    input_per_million: null,
    output_per_million: null,
    avg_latency_ms: 1800,
    context_window: 200_000,
  },
];

export function listModelPrices(): ModelPrice[] {
  return LLM_MODELS;
}

/** Cotação de referência, sem data nem fonte em tempo real (etapa 125). */
export const USD_TO_BRL = 5.75;
export const USD_TO_BRL_LABEL = 'cotação de referência: R$ 5,75';

/**
 * Preço do modelo, **ou `null`** quando não há preço cadastrado.
 *
 * Antes devolvia sempre `google/gemini-2.5-flash` por fallback: bastava o modelo
 * não estar na tabela para o custo sair inventado (e errado) na tela. Preço do
 * modelo real vem medido pelo gateway (`cost_usd`); aqui é só catálogo offline.
 */
export function getModelPrice(modelId: string | undefined | null): ModelPrice | null {
  if (!modelId) return null;
  return LLM_MODELS.find((m) => m.model === modelId) ?? null;
}

/**
 * Custo em USD a partir de preço por 1M de tokens — a única fórmula do front.
 */
export function costFromTokens(
  price: Pick<ModelPrice, 'input_per_million' | 'output_per_million'> | null | undefined,
  inputTokens: number,
  outputTokens: number,
): number {
  // Sem preço cadastrado o custo é desconhecido, não zero: quem exibe precisa
  // mostrar "sem preço cadastrado" em vez de $0,00.
  if (!price || price.input_per_million === null || price.output_per_million === null) {
    return Number.NaN;
  }
  return (
    (inputTokens / 1_000_000) * price.input_per_million +
    (outputTokens / 1_000_000) * price.output_per_million
  );
}

/** Preço por 1M de tokens que veio de `model_pricing` no banco (etapa 125). */
export interface PricedModel {
  model: string;
  label: string;
  provider: string;
  input_per_million: number;
  output_per_million: number;
  /** `model_pricing` não guarda latência; quem exibe trata como desconhecida. */
  avg_latency_ms?: number;
  context_window?: number;
}

/**
 * Catálogo de modelos com o preço **do banco** (`model_pricing`, via
 * `getAllPricing`). Modelo sem linha na tabela sai com preço `null` — a UI
 * mostra "sem preço cadastrado" e nunca projeta custo em cima de preço inventado.
 */
export async function listPricedModels(): Promise<Array<ModelPrice | PricedModel>> {
  const { getAllPricing } = await import('@/services/costCalculatorService');
  const rows = await getAllPricing();
  return rows.map((r) => ({
    model: r.model,
    label: r.model,
    provider: r.provider,
    input_per_million: r.inputPricePerMToken,
    output_per_million: r.outputPricePerMToken,
  }));
}

/**
 * Server-side cost calculation via Edge Function.
 */
export async function calculateCostOnBackend(
  model: string,
  inputTokens: number,
  outputTokens: number,
) {
  const { data, error } = await supabaseExternal.functions.invoke('cost-calculator', {
    body: { model, inputTokens, outputTokens },
  });
  if (error) throw error;
  return data;
}

/** Rough char→token estimation. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Note: Standardize char/token ratio to 4 consistently across the platform
  return Math.ceil(text.length / 4);
}
