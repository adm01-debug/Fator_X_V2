/**
 * Etapa 243 do `docs/qa/04-PLANO.md` (ORA-RETRY-01).
 *
 * O comentário dizia `Auto-retry once for network errors`, mas o `catch` chamava
 * `get().submitQuery()` a cada falha — sem contador, sem teto. Com o serviço fora,
 * eram ~20 requisições por minuto para sempre (e token de LLM a cada volta que
 * passasse do fetch). O teto agora vem por parâmetro e morre com a cadeia.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('sonner', () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/oracleHistory', () => ({ saveOracleHistory: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));

import { toast } from 'sonner';
import { useOracleStore } from '@/stores/oracleStore';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockRejectedValue(new Error('fetch failed')),
  );
  useOracleStore.setState({
    query: 'teste',
    isRunning: false,
    abortController: null,
    error: null,
    results: null,
  } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('oráculo — a re-tentativa automática tem teto', () => {
  it('tenta uma vez e para, em vez de reagendar para sempre', async () => {
    await useOracleStore.getState().submitQuery();
    expect(useOracleStore.getState().error).toBeTruthy();
    expect(toast.info).toHaveBeenCalledTimes(1);

    // Deixa a cadeia rodar até o fim: a fila de timers não pode crescer sem limite.
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(20000);
    }

    const chamadas = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    // 1 tentativa original + no máximo 1 automática.
    expect(chamadas).toBeLessThanOrEqual(2);
  });

  it('depois do teto a mensagem não promete nova tentativa', async () => {
    await useOracleStore.getState().submitQuery();
    await vi.advanceTimersByTimeAsync(20000);
    await vi.advanceTimersByTimeAsync(20000);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining('Não foi possível concluir'),
      expect.anything(),
    );
  });

  it('não re-tenta quando o usuário já iniciou outra consulta', async () => {
    await useOracleStore.getState().submitQuery();
    const antes = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    // Simula outra consulta em andamento no momento do disparo.
    useOracleStore.setState({ isRunning: true } as never);
    await vi.advanceTimersByTimeAsync(20000);
    const depois = (fetch as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    expect(depois).toBe(antes);
  });
});
