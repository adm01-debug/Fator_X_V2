import { beforeEach, describe, it, expect, vi } from 'vitest';

// Sem o mock o teste batia na rede (placeholder.supabase.co) e só media o cálculo de reserva.
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke } },
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

beforeEach(() => invoke.mockReset());

describe('OTel GenAI Semantic Conventions', () => {
  it('creates attributes with correct keys', async () => {
    const { createGenAIAttributes, GEN_AI } = await import('@/lib/otel-genai');
    
    const attrs = createGenAIAttributes({
      system: 'anthropic',
      model: 'claude-sonnet-4-20250514',
      inputTokens: 1000,
      outputTokens: 500,
      temperature: 0.7,
    });
    
    expect(attrs[GEN_AI.SYSTEM]).toBe('anthropic');
    expect(attrs[GEN_AI.REQUEST_MODEL]).toBe('claude-sonnet-4-20250514');
    expect(attrs[GEN_AI.USAGE_INPUT_TOKENS]).toBe(1000);
    expect(attrs[GEN_AI.USAGE_OUTPUT_TOKENS]).toBe(500);
    expect(attrs[GEN_AI.USAGE_TOTAL_TOKENS]).toBe(1500);
  });

  it('estimates cost for known models', async () => {
    const { estimateCost } = await import('@/lib/otel-genai');

    // Edge no ar: o valor é o dela, e o payload usa os nomes que o schema dela aceita.
    invoke.mockResolvedValueOnce({ data: { costUsd: 0.4242 }, error: null });
    expect(await estimateCost('claude-sonnet-4-20250514', 1000, 500)).toBe(0.4242);
    expect(invoke).toHaveBeenCalledWith('cost-calculator', {
      body: { model: 'claude-sonnet-4-20250514', inputTokens: 1000, outputTokens: 500 },
    });
    // Zero é resposta válida (modelo gratuito), não motivo para cair na reserva.
    invoke.mockResolvedValueOnce({ data: { costUsd: 0 }, error: null });
    expect(await estimateCost('claude-sonnet-4-20250514', 1000, 500)).toBe(0);
  });

  it('com a edge fora do ar, usa a tabela local; sem preço, devolve null', async () => {
    const { estimateCost, localCostUsd } = await import('@/lib/otel-genai');
    invoke.mockResolvedValue({ data: null, error: new Error('edge fora') });

    const cost = await estimateCost('claude-sonnet-4-20250514', 1000, 500);
    // 3 e 15 dólares por 1M de tokens (llm-price-table.generated).
    expect(cost).toBeCloseTo(0.0105, 10);
    expect(cost).toBe(localCostUsd('claude-sonnet-4-20250514', 1000, 500));
    expect(await estimateCost('modelo-que-nao-existe', 1000, 500)).toBeNull();
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(1); // Should be fraction of a dollar for small usage
    
    // Opus should be more expensive
    const opusCost = await estimateCost('claude-opus-4-6', 1000, 500);
    expect(opusCost).toBeGreaterThan(cost ?? Infinity);
  });
});
