/**
 * LLM Pricing Table — USD per 1M tokens, mesma unidade de
 * `supabase/functions/_shared/ai-provider.ts` (`PRICES_PER_1M`).
 * DEPRECATED: o preço oficial está em `model_pricing` no banco.
 * Este arquivo é só o catálogo/offline usado quando nada mais responde.
 */
import { supabase } from '@/integrations/supabase/client';

export interface ModelPrice {
  model: string;
  label: string;
  provider: 'google' | 'openai' | 'anthropic';
  input_per_million: number;
  output_per_million: number;
  avg_latency_ms: number;
  context_window: number;
}

export const LLM_PRICING: Record<string, ModelPrice> = {
  // Google Gemini
  'google/gemini-2.5-flash': {
    model: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', provider: 'google',
    input_per_million: 0.15, output_per_million: 0.6, avg_latency_ms: 800, context_window: 1_000_000,
  },
  'google/gemini-2.5-flash-lite': {
    model: 'google/gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite', provider: 'google',
    input_per_million: 0.1, output_per_million: 0.4, avg_latency_ms: 500, context_window: 1_000_000,
  },
  'google/gemini-2.5-pro': {
    model: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro', provider: 'google',
    input_per_million: 1.25, output_per_million: 10, avg_latency_ms: 2200, context_window: 2_000_000,
  },
  'google/gemini-3-flash-preview': {
    model: 'google/gemini-3-flash-preview', label: 'Gemini 3 Flash', provider: 'google',
    input_per_million: 0.2, output_per_million: 0.8, avg_latency_ms: 700, context_window: 1_000_000,
  },
  'google/gemini-3.1-pro-preview': {
    model: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro', provider: 'google',
    input_per_million: 1.5, output_per_million: 12, avg_latency_ms: 2400, context_window: 2_000_000,
  },
  'openai/gpt-5': {
    model: 'openai/gpt-5', label: 'GPT-5', provider: 'openai',
    input_per_million: 2.5, output_per_million: 10, avg_latency_ms: 2800, context_window: 400_000,
  },
  'openai/gpt-5-mini': {
    model: 'openai/gpt-5-mini', label: 'GPT-5 Mini', provider: 'openai',
    input_per_million: 0.5, output_per_million: 2, avg_latency_ms: 1200, context_window: 200_000,
  },
  'openai/gpt-5-nano': {
    model: 'openai/gpt-5-nano', label: 'GPT-5 Nano', provider: 'openai',
    input_per_million: 0.15, output_per_million: 0.6, avg_latency_ms: 600, context_window: 128_000,
  },
  'openai/gpt-5.2': {
    model: 'openai/gpt-5.2', label: 'GPT-5.2', provider: 'openai',
    input_per_million: 2.8, output_per_million: 12, avg_latency_ms: 3000, context_window: 400_000,
  },
  'anthropic/claude-3.7-sonnet': {
    model: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet', provider: 'anthropic',
    input_per_million: 3, output_per_million: 15, avg_latency_ms: 1800, context_window: 200_000,
  },
};


export function listModelPrices(): ModelPrice[] {
  return Object.values(LLM_PRICING);
}

/** Cotação de referência, sem data nem fonte em tempo real (etapa 125). */
export const USD_TO_BRL = 5.75;
export const USD_TO_BRL_LABEL = 'cotação de referência: R$ 5,75';

export function getModelPrice(modelId: string | undefined | null): ModelPrice {
  if (modelId && LLM_PRICING[modelId]) return LLM_PRICING[modelId];
  return LLM_PRICING['google/gemini-2.5-flash'];
}

/**
 * Custo em USD a partir de preço por 1M de tokens — a única fórmula do front.
 */
export function costFromTokens(
  price: Pick<ModelPrice, 'input_per_million' | 'output_per_million'>,
  inputTokens: number,
  outputTokens: number,
): number {
  return (
    (inputTokens / 1_000_000) * price.input_per_million +
    (outputTokens / 1_000_000) * price.output_per_million
  );
}

/**
 * Server-side cost calculation via Edge Function.
 */
export async function calculateCostOnBackend(model: string, inputTokens: number, outputTokens: number) {
  const { data, error } = await supabase.functions.invoke('cost-calculator', {
    body: { model, inputTokens, outputTokens }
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


