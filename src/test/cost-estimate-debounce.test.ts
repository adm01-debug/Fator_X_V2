/**
 * Etapa 248 do `docs/qa/04-PLANO.md` (PERF-04).
 *
 * `useCostEstimate` tinha `input.systemPrompt`/`input.userInput` como
 * dependências do efeito: cada tecla reexecutava o cálculo e invocava a edge
 * `cost-calculator`. Escrever um prompt de 500 caracteres disparava ~500
 * invocações — o sintoma não quebra nada, só gasta.
 *
 * O que se tranca aqui: digitação rápida gera **uma** invocação, e os campos
 * que mudam por clique (modelo) continuam reagindo na hora.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn().mockResolvedValue({ data: { total_cost_usd: 0.01 }, error: null }),
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke } },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
// Catálogo local com preço: prova que o hook não calcula por conta própria quando a edge falha.
vi.mock('@/lib/llmPricing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/llmPricing')>()),
  getModelPrice: () => ({
    label: 'Modelo',
    context_window: 1000,
    avg_latency_ms: 100,
    input_per_million: 1,
    output_per_million: 1,
  }),
}));

import { useCostEstimate } from '@/hooks/useCostEstimate';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const base = { model: 'google/gemini-2.5-flash', maxTokens: 1000, toolsCount: 0 };

describe('useCostEstimate — digitação não dispara requisição por tecla', () => {
  it('10 caracteres digitados em 100 ms geram uma única invocação', async () => {
    const { rerender } = renderHook(
      ({ texto }: { texto: string }) =>
        useCostEstimate({ ...base, systemPrompt: '', userInput: texto }),
      { initialProps: { texto: '' } },
    );

    for (let i = 1; i <= 10; i++) {
      rerender({ texto: 'a'.repeat(i) });
      await act(async () => {
        vi.advanceTimersByTime(10);
      });
    }
    // A montagem dispara uma vez (texto vazio). As 10 teclas nao acrescentam nada.
    const aposMontagem = invoke.mock.calls.length;

    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(invoke.mock.calls.length).toBe(aposMontagem + 1);
    expect(invoke.mock.calls[0][0]).toBe('cost-calculator');
  });

  it('trocar o modelo reage imediatamente (seletor, não digitação)', async () => {
    const { rerender } = renderHook(
      ({ model }: { model: string }) =>
        useCostEstimate({ ...base, systemPrompt: '', userInput: '', model }),
      { initialProps: { model: 'google/gemini-2.5-flash' } },
    );
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    const antes = invoke.mock.calls.length;

    rerender({ model: 'openai/gpt-4o' });
    await act(async () => {
      vi.advanceTimersByTime(0);
    });

    expect(invoke.mock.calls.length).toBeGreaterThan(antes);
  });
});

describe('useCostEstimate — o preço vem só da edge', () => {
  const montar = () =>
    renderHook(() => useCostEstimate({ ...base, systemPrompt: '', userInput: '' }));

  it('edge fora do ar: custo desconhecido, mesmo com o modelo no catálogo local', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('falhou') });
    const { result } = montar();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.costUsd).toBeNull();
    expect(result.current.costBrl).toBeNull();
    expect(result.current.error).toBe('Cálculo de custo indisponível');
  });

  it('falha transitória (503 no cold start) é repetida e o custo chega', async () => {
    invoke
      .mockResolvedValueOnce({ data: null, error: new Error('503') })
      .mockResolvedValue({ data: { costUsd: 0.02, costBrl: 0.1 }, error: null });
    const { result } = montar();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.current.costUsd).toBe(0.02);
  });
});
