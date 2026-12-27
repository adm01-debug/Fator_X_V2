/**
 * Aba Traces do agente: o que o gateway registra só tem `agent_id` em `agent_traces`,
 * então a lista precisa juntar essa fonte aos traces exportados pelo navegador.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('traces-ag').client };
});

import { useTracesData } from '@/hooks/useTracesData';

describe('useTracesData', () => {
  it('mostra as execuções do gateway junto com os traces do navegador', async () => {
    const db = getSharedSupabaseMock('traces-ag');
    db.setTableResult('trace_events', {
      data: [
        {
          id: 'ev1',
          created_at: '2026-12-01T10:00:00Z',
          data: { agent_id: 'a1', status: 'ok' },
        },
      ],
      error: null,
      count: 1,
    });
    db.setTableResult('agent_traces', {
      data: [
        {
          id: 'at1',
          agent_id: 'a1',
          created_at: '2026-12-02T10:00:00Z',
          event: 'injection_block',
          level: 'critical',
          input: { user_message: 'oi' },
          output: { content: 'negado' },
          tokens_used: 7,
          cost_usd: 0.002,
          latency_ms: 30,
        },
      ],
      error: null,
      count: 1,
    });

    const { result } = renderHook(() => useTracesData('a1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeNull();
    expect(result.current.total).toBe(2);
    expect(result.current.traces.map((t) => t.id)).toEqual(['at1', 'ev1']);
    expect(result.current.traces[0]).toMatchObject({
      status: 'blocked',
      user_input: 'oi',
      final_output: 'negado',
      total_tokens: 7,
    });
  });
});
