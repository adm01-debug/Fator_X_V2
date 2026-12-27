import { useState, useEffect } from 'react';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { estimateTokens, getModelPrice } from '@/lib/llmPricing';
import { invokeWithRetry } from '@/lib/invokeWithRetry';
import { logger } from '@/lib/logger';
import { useDebounce } from '@/hooks/use-debounce';

export interface CostEstimateInput {
  model?: string | null;
  systemPrompt?: string;
  userInput?: string;
  maxTokens?: number;
  toolsCount?: number;
}

export interface CostEstimateResult {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  /** `null` = modelo sem preço cadastrado em `model_pricing` (etapa 125). */
  costUsd: number | null;
  costBrl: number | null;
  estLatencyMs: number;
  pricing: {
    label: string;
    context_window: number;
  } | null;
  loading: boolean;

  error?: string;
}

/**
 * Estimate cost for a single LLM call using the Edge Function (Single Source of Truth).
 */
export function useCostEstimate(input: CostEstimateInput): CostEstimateResult {
  const [result, setResult] = useState<CostEstimateResult>({
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    costUsd: 0,
    costBrl: 0,
    estLatencyMs: 500,
    pricing: null,
    loading: false,
  });

  // Etapa 248 do docs/qa/04-PLANO.md (PERF-04): `input.systemPrompt` e
  // `input.userInput` sao texto cru de campo de digitação. Sem esta camada,
  // cada tecla reexecutava o efeito e invocava `cost-calculator` -- escrever um
  // prompt de 500 caracteres disparava ~500 invocacoes de edge function.
  // `model`, `maxTokens` e `toolsCount` mudam por clique/seletor e continuam
  // imediatos: atrasá-los pareceria bug. O `isMounted` abaixo permanece --
  // debounce reduz volume, nao elimina a corrida entre respostas.
  const debouncedSystemPrompt = useDebounce(input.systemPrompt ?? '', 400);
  const debouncedUserInput = useDebounce(input.userInput ?? '', 400);

  useEffect(() => {
    let isMounted = true;

    const calculate = async () => {
      const sysTokens = estimateTokens(debouncedSystemPrompt);
      const userTokens = estimateTokens(debouncedUserInput);
      const toolsOverhead = (input.toolsCount ?? 0) * 50;
      const inputTokens = sysTokens + userTokens + toolsOverhead;
      const outputTokens = Math.max(100, Math.floor((input.maxTokens ?? 1000) * 0.6));
      const model = input.model || 'google/gemini-2.5-flash';

      setResult((prev) => ({ ...prev, loading: true }));

      try {
        // Só calcula (não grava nem chama LLM): repetir em falha transitória é seguro.
        const { data, error } = await invokeWithRetry<{
          costUsd: number | null;
          costBrl: number | null;
          estLatencyMs?: number;
          modelLabel?: string;
          contextWindow?: number;
        }>(supabaseExternal, 'cost-calculator', {
          body: {
            model,
            inputTokens,
            outputTokens,
          },
        });

        if (error || !data) throw error ?? new Error('cost-calculator respondeu sem corpo');
        if (!isMounted) return;

        setResult({
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          costUsd: data.costUsd,
          costBrl: data.costBrl,
          estLatencyMs: data.estLatencyMs || 800,
          pricing: {
            label: data.modelLabel || model.split('/').pop() || model,
            context_window: data.contextWindow || 1000000,
          },
          loading: false,
        });
      } catch (err) {
        logger.error('Error calculating cost on backend in useCostEstimate:', err);
        if (!isMounted) return;

        // O preço vem só da edge (`model_pricing`). Sem ela o custo é desconhecido
        // (null): o front não estima por conta própria. O catálogo local só dá
        // nome, janela e latência.
        const catalogo = getModelPrice(model);

        setResult({
          inputTokens,
          outputTokens,
          totalTokens: inputTokens + outputTokens,
          costUsd: null,
          costBrl: null,
          estLatencyMs: catalogo?.avg_latency_ms ?? 500,
          pricing: catalogo
            ? {
                label: catalogo.label,
                context_window: catalogo.context_window,
              }
            : null,
          loading: false,
          error: 'Cálculo de custo indisponível',
        });
      }
    };

    calculate();
    return () => {
      isMounted = false;
    };
  }, [input.model, debouncedSystemPrompt, debouncedUserInput, input.maxTokens, input.toolsCount]);

  return result;
}
