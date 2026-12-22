// ARQUIVO GERADO — nao editar. Fonte: supabase/functions/_shared/ai-provider.ts.
// Regenere com: node scripts/llm-price-table.mjs
//
// Reserva local do front quando a edge cost-calculator esta indisponivel. Mesma unidade da fonte:
// USD por 1 milhao de tokens.

export const LLM_PRICE_PER_1M: Record<string, [number, number]> = {
  "deepseek-flash": [0.15, 0.6],
  "deepseek/deepseek-chat-v3-0324": [0.28, 0.42],
  "deepseek/deepseek-reasoner": [0.55, 2.19],
  "anthropic/claude-3.5-haiku": [0.8, 4],
  "anthropic/claude-haiku-4": [0.8, 4],
  "anthropic/claude-sonnet-4": [3, 15],
  "anthropic/claude-opus-4": [15, 75],
  "google/gemini-2.5-flash": [0.075, 0.3],
  "google/gemini-2.5-pro": [1.25, 5],
  "google/gemini-2.5-flash-lite": [0.0375, 0.15],
  "google/gemini-2.0-flash": [0.075, 0.3],
  "google/gemini-3-flash-preview": [0.5, 3],
  "openai/gpt-4o": [5, 15],
  "openai/gpt-4o-mini": [0.15, 0.6],
  "openai/gpt-5": [2.5, 10],
  "openai/gpt-5-mini": [0.25, 1],
  "openai/gpt-5-nano": [0.05, 0.2],
  "meta-llama/llama-4": [0.2, 0.8],
  "claude-haiku-4-5": [0.8, 4],
  "claude-sonnet-4": [3, 15],
  "claude-opus-4": [15, 75],
  "gemini-2.0-flash": [0.075, 0.3],
  "gemini-2.5-flash": [0.075, 0.3],
  "gemini-2.5-pro": [1.25, 5],
  "gpt-4o": [5, 15],
  "gpt-4o-mini": [0.15, 0.6],
  "llama-4": [0.2, 0.8],
  "anthropic/claude-3.7-sonnet": [3, 15],
  "claude-haiku-4-5-20251001": [0.8, 4],
  "claude-sonnet-4-6": [3, 15],
  "claude-opus-4-6": [15, 75],
  "Qwen/Qwen3-30B-A3B": [0.03, 0.12],
  "openai/gpt-5.2": [1.75, 14],
  "google/gemini-3.1-pro-preview": [1.25, 5],
};
