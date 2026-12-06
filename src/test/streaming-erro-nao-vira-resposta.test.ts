/**
 * Etapa 245 do `docs/qa/04-PLANO.md` (STR-ERR-01).
 *
 * O `catch` do leitor de SSE tratava **qualquer** linha não-JSON como token de
 * texto do agente. Quando o gateway devolvia o erro em texto (HTML de 502,
 * `{"error": ...}` sem formatar, texto de rate limit), esse texto ia para o
 * `fullText` e aparecia na tela como se o agente tivesse dito aquilo — e ainda
 * era entregue ao `onComplete` como resposta.
 *
 * O que se tranca aqui: erro do gateway encerra com erro (não vira resposta),
 * lixo não aparece na tela, e o caso legítimo (token JSON) segue funcionando.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'tok' } } }),
    },
  },
}));

import { useStreamingResponse } from '@/hooks/useStreamingResponse';

function respostaSSE(linhas: string[]) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () =>
          i < linhas.length
            ? { done: false, value: enc.encode(linhas[i++]) }
            : { done: true, value: undefined },
      }),
    },
  };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('streaming — erro do gateway não vira fala do agente', () => {
  it('HTML de proxy (502) encerra com erro e não é exibido como resposta', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(respostaSSE(['data: <html><body>502 Bad Gateway</body></html>\n'])),
    );
    const onComplete = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() => useStreamingResponse());

    await act(async () => {
      await result.current.stream(
        '/functions/v1/agent',
        {},
        { onComplete, onError, maxRetries: 0 },
      );
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(result.current.text).toBe('');
    expect(result.current.text).not.toContain('502');
    expect(result.current.error).toBeTruthy();
  });

  it('linha `{"error": ...}` crua encerra com erro em vez de virar token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(respostaSSE(['data: {"error": "rate limit exceeded"}\n'])),
    );
    const onComplete = vi.fn();
    const { result } = renderHook(() => useStreamingResponse());

    await act(async () => {
      await result.current.stream('/functions/v1/agent', {}, { onComplete, maxRetries: 0 });
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(result.current.text).toBe('');
  });

  it('token JSON legítimo continua sendo exibido normalmente', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          respostaSSE([
            'data: {"token": "Olá"}\n',
            'data: {"token": " mundo"}\n',
            'data: {"done": true}\n',
          ]),
        ),
    );
    const onComplete = vi.fn();
    const { result } = renderHook(() => useStreamingResponse());

    await act(async () => {
      await result.current.stream('/functions/v1/agent', {}, { onComplete, maxRetries: 0 });
    });

    expect(result.current.text).toBe('Olá mundo');
    expect(onComplete).toHaveBeenCalledWith('Olá mundo');
  });
});
