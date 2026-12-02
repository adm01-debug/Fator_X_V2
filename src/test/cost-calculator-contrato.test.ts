import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A chamada do front para a edge `cost-calculator` ficou errada em três pontos
 * ao mesmo tempo (chave anon, nomes de campo do pedido e nome do campo da
 * resposta), e o `catch` escondia tudo caindo no preço local. Este teste trava
 * o contrato nos dois sentidos.
 */
const invoke = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

describe('estimateCost — contrato com a edge cost-calculator', () => {
  beforeEach(() => {
    invoke.mockReset();
    vi.resetModules();
  });

  it('manda inputTokens/outputTokens, os nomes que o schema da edge exige', async () => {
    invoke.mockResolvedValue({ data: { costUsd: 1.25 }, error: null });
    const { estimateCost } = await import('@/lib/otel-genai');
    await estimateCost('gpt-4o', 1000, 500);
    expect(invoke).toHaveBeenCalledWith('cost-calculator', {
      body: { model: 'gpt-4o', inputTokens: 1000, outputTokens: 500 },
    });
  });

  it('lê costUsd da resposta, não cost_usd', async () => {
    invoke.mockResolvedValue({ data: { costUsd: 1.25 }, error: null });
    const { estimateCost } = await import('@/lib/otel-genai');
    await expect(estimateCost('gpt-4o', 1000, 500)).resolves.toBe(1.25);
  });

  it('resposta no formato antigo (cost_usd) cai no preço local, não devolve 0', async () => {
    invoke.mockResolvedValue({ data: { cost_usd: 1.25 }, error: null });
    const { estimateCost } = await import('@/lib/otel-genai');
    const valor = await estimateCost('gpt-4o', 1000, 500);
    expect(valor).toBeGreaterThan(0);
  });

  it('401 da edge cai no preço local em vez de propagar erro', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('401') });
    const { estimateCost } = await import('@/lib/otel-genai');
    const valor = await estimateCost('gpt-4o', 1000, 500);
    expect(valor).toBeGreaterThan(0);
  });
});
