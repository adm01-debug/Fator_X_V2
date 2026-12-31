import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const toastError = vi.fn();
const fetchSLOSummary = vi.fn();

vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/slo/sloService', () => ({
  fetchSLOSummary: (...a: unknown[]) => fetchSLOSummary(...a),
}));

import { useSLOAlerts } from '@/hooks/useSLOAlerts';

describe('useSLOAlerts sem números de SLO', () => {
  beforeEach(() => {
    toastError.mockReset();
    fetchSLOSummary.mockReset();
    sessionStorage.clear();
  });

  it('não dispara "SLO violado" quando a RPC responde a versão provisória sem números', async () => {
    // Resposta medida em produção em 24/12/2026 (get_slo_summary provisória).
    fetchSLOSummary.mockResolvedValue({
      window_hours: 1,
      generated_at: '2026-12-24T17:00:00Z',
      note: 'SLO tracking stub',
    });
    renderHook(() => useSLOAlerts());
    await waitFor(() => expect(fetchSLOSummary).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(toastError).not.toHaveBeenCalled();
  });

  it('continua alertando quando os números existem e estouram a meta', async () => {
    fetchSLOSummary.mockResolvedValue({
      window_hours: 1,
      since: '2026-12-24T16:00:00Z',
      total_traces: 10,
      error_count: 5,
      success_rate: 50,
      p50_latency_ms: 100,
      p95_latency_ms: 9000,
      p99_latency_ms: 9500,
    });
    renderHook(() => useSLOAlerts());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    const [, opcoes] = toastError.mock.calls[0] as [string, { description: string }];
    expect(opcoes.description).not.toContain('undefined');
    expect(opcoes.description).toContain('9000ms');
  });
});
