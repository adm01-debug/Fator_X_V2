/**
 * O playground mostra o motivo real da recusa (guardrail, orcamento, saldo). Esse motivo vem
 * no corpo da resposta, nao na mensagem do erro do client.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeTracedFunction = vi.fn();

vi.mock('@/services/llmGatewayService', () => ({
  invokeTracedFunction: (n: string, b: unknown, o?: unknown) => invokeTracedFunction(n, b, o),
}));
vi.mock('@/hooks/useCurrentWorkspace', () => ({
  resolveWorkspaceIdAtual: vi.fn(async () => 'ws-teste'),
}));

const { MODELO_PADRAO, perguntarAoModelo } = await import('@/lib/aiStudio/llm');

describe('perguntarAoModelo', () => {
  beforeEach(() => {
    invokeTracedFunction.mockReset();
  });

  it('envia modelo padrao, workspace e o system so quando informado', async () => {
    invokeTracedFunction.mockResolvedValue({ content: 'ok' });
    await perguntarAoModelo({ prompt: 'oi', system: '   ' });

    const chamada = invokeTracedFunction.mock.calls[0];
    expect(chamada[0]).toBe('llm-gateway');
    expect(chamada[1].model).toBe(MODELO_PADRAO);
    expect(chamada[1].workspace_id).toBe('ws-teste');
    expect(chamada[1].messages).toEqual([{ role: 'user', content: 'oi' }]);
  });

  it('mostra o motivo que veio no corpo da recusa', async () => {
    const recusa = Object.assign(new Error('FunctionsHttpError'), {
      context: { json: async () => ({ error: 'Orcamento do workspace esgotado' }) },
    });
    invokeTracedFunction.mockImplementation(() => Promise.reject(recusa));

    await expect(perguntarAoModelo({ prompt: 'oi' })).rejects.toThrow(
      'Orcamento do workspace esgotado',
    );
  });

  it('recusa resposta sem texto', async () => {
    invokeTracedFunction.mockResolvedValue({ content: '' });
    await expect(perguntarAoModelo({ prompt: 'oi' })).rejects.toThrow('não devolveu texto');
  });
});