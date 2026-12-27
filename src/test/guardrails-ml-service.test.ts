import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockInvoke = vi.fn().mockResolvedValue({
  data: { allowed: true, direction: 'input', results: [], blocked_count: 0, version: '2.2' },
  error: null,
});

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: mockInvoke } },
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

describe('guardrailsMLService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('checkInput returns guardrail response', async () => {
    const { checkInput } = await import('@/services/guardrailsMLService');
    const result = await checkInput('normal text');
    expect(result.allowed).toBe(true);
    expect(result.direction).toBe('input');
    // `result` é o que o mock devolveu; o que o serviço decide é a edge e o sentido.
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith('guardrails-ml', {
      body: expect.objectContaining({ text: 'normal text', direction: 'input' }),
    });
  });

  it('checkOutput returns guardrail response', async () => {
    mockInvoke.mockResolvedValueOnce({
      data: { allowed: false, direction: 'output', results: [{ passed: false, layer: 'pii', score: 0.9, details: 'PII detected' }], blocked_count: 1, version: '2.2' },
      error: null,
    });
    const { checkOutput } = await import('@/services/guardrailsMLService');
    const result = await checkOutput('John Doe CPF 123.456.789-00');
    expect(result.allowed).toBe(false);
    expect(result.blocked_count).toBe(1);
    expect(mockInvoke).toHaveBeenCalledWith('guardrails-ml', {
      body: expect.objectContaining({ text: 'John Doe CPF 123.456.789-00', direction: 'output' }),
    });
  });

  it('isTextSafe returns boolean', async () => {
    const { isTextSafe } = await import('@/services/guardrailsMLService');
    const result = await isTextSafe('safe text');
    expect(typeof result).toBe('boolean');
    expect(result).toBe(true);

    // O veredito é o da edge, no sentido pedido: bloqueado na saída não pode virar "seguro".
    mockInvoke.mockResolvedValueOnce({ data: { allowed: false, results: [], blocked_count: 1 }, error: null });
    expect(await isTextSafe('texto', 'output')).toBe(false);
    expect(mockInvoke.mock.lastCall?.[1].body.direction).toBe('output');
  });

  it('envia só os campos que a edge aceita', async () => {
    const { checkInput } = await import('@/services/guardrailsMLService');
    await checkInput('oi');
    expect(mockInvoke).toHaveBeenCalledWith('guardrails-ml', {
      body: { text: 'oi', direction: 'input' },
    });
  });

  it('throws on edge function error', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { message: 'fail' } });
    const { checkInput } = await import('@/services/guardrailsMLService');
    await expect(checkInput('test')).rejects.toThrow('Guardrails error');
  });
});
