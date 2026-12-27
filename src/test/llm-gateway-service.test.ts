import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRpc = vi.fn();
const mockInvoke = vi.fn().mockResolvedValue({ data: { content: 'response', usage: { input_tokens: 10, output_tokens: 20 } }, error: null });

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    functions: { invoke: mockInvoke },
    from: vi.fn(() => {
      const chain: Record<string, ReturnType<typeof vi.fn>> = {
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnValue({ error: null }),
      };
      Object.values(chain).forEach(fn => fn.mockReturnValue(chain));
      chain.eq.mockReturnValue({ error: null });
      chain.insert.mockReturnValue({ error: null });
      return chain;
    }),
    rpc: (...a: unknown[]) => mockRpc(...a),
  },
}));

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/tracing', () => ({
  startTrace: () => ({
    traceId: 'trace-1',
    startSpan: () => ({
      id: 'span-1',
      setAttribute: vi.fn(),
      setInput: vi.fn(),
      setOutput: vi.fn(),
      setStatus: vi.fn(),
      snapshot: () => ({ status: 'ok' }),
    }),
    endSpan: vi.fn(),
    end: vi.fn(),
  }),
}));

/** Segundo argumento do invoke: o corpo pedido e o traceparent W3C que a edge continua. */
const envio = (body: Record<string, unknown>) => ({
  body: expect.objectContaining(body),
  headers: { traceparent: expect.stringMatching(/^00-[0-9a-z-]{32}-[0-9a-z-]{16}-01$/) },
});

describe('llmGatewayService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockResolvedValue({ data: [{ name: 'openai', masked: 'sk-…abcd' }], error: null });
  });

  it('invokeLLMGateway calls llm-gateway', async () => {
    const { invokeLLMGateway } = await import('@/services/llmGatewayService');
    const result = await invokeLLMGateway({ model: 'test', messages: [{ role: 'user', content: 'hi' }] });
    expect(result).toHaveProperty('content');
    expect(mockInvoke).toHaveBeenCalledWith('llm-gateway', envio({ model: 'test', messages: [{ role: 'user', content: 'hi' }] }));
  });

  it('invokeGuardrailsEngine calls guardrails-engine', async () => {
    const { invokeGuardrailsEngine } = await import('@/services/llmGatewayService');
    await invokeGuardrailsEngine({ text: 'test' });
    expect(mockInvoke).toHaveBeenCalledWith('guardrails-engine', envio({ text: 'test' }));
  });

  it('invokeTestRunner calls test-runner', async () => {
    const { invokeTestRunner } = await import('@/services/llmGatewayService');
    await invokeTestRunner({ test_cases: [] });
    expect(mockInvoke).toHaveBeenCalledWith('test-runner', envio({ test_cases: [] }));
  });

  it('invokeOracleResearch calls oracle-research', async () => {
    const { invokeOracleResearch } = await import('@/services/llmGatewayService');
    await invokeOracleResearch({ query: 'test' });
    expect(mockInvoke).toHaveBeenCalledWith('oracle-research', envio({ query: 'test' }));
  });

  it('getMaskedSecrets calls RPC', async () => {
    const { getMaskedSecrets } = await import('@/services/llmGatewayService');
    const result = await getMaskedSecrets('ws-1');
    expect(result).toEqual([{ name: 'openai', masked: 'sk-…abcd' }]);
    expect(mockRpc).toHaveBeenCalledWith('get_masked_secrets', { p_workspace_id: 'ws-1' });

    mockRpc.mockResolvedValue({ data: null, error: { message: 'sem permissão' } });
    await expect(getMaskedSecrets('ws-1')).rejects.toMatchObject({ message: 'sem permissão' });
  });

  it('throws on invoke error', async () => {
    // invokeLLMGateway self-heals by retrying with fallback models, so every
    // attempt (initial + fallbacks) must fail for it to ultimately reject.
    vi.useFakeTimers();
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'gateway error' } });
    try {
      const { invokeLLMGateway } = await import('@/services/llmGatewayService');
      const falha = expect(
        invokeLLMGateway({ model: 'x', messages: [] }),
      ).rejects.toMatchObject({ message: 'gateway error' });
      await vi.runAllTimersAsync();
      await falha;
      const modelos = mockInvoke.mock.calls.map(([, o]) => o.body.model);
      expect(modelos).toHaveLength(3);
      expect(modelos[0]).toBe('x');
      expect(new Set(modelos).size, 'cada tentativa troca de modelo').toBe(3);
    } finally {
      vi.useRealTimers();
      mockInvoke.mockResolvedValue({ data: { content: 'response', usage: { input_tokens: 10, output_tokens: 20 } }, error: null });
    }
  });

  it('avisa quem chamou quando a resposta veio do modelo reserva', async () => {
    vi.useFakeTimers();
    try {
      mockInvoke.mockResolvedValueOnce({ data: null, error: { message: 'fora do ar' } });
      const { invokeLLMGateway } = await import('@/services/llmGatewayService');
      const resposta = invokeLLMGateway({ model: 'x', messages: [] });
      await vi.runAllTimersAsync();
      expect(await resposta).toMatchObject({ requested_model: 'x', model_replaced: true });
      expect(mockInvoke).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
