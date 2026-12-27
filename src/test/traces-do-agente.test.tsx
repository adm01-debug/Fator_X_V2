/**
 * Aba Traces do agente: `agent_traces` tem toda execução dele. As chamadas do gateway com
 * sessão também estão em `session_traces` e não podem aparecer duas vezes.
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
  it('mostra cada execução uma vez só, lida de agent_traces', async () => {
    const db = getSharedSupabaseMock('traces-ag');
    db.setTableResult('session_traces', {
      data: [{ id: 'st1', agent_id: 'a1', created_at: '2026-12-02T10:00:00Z' }],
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
    expect(result.current.total).toBe(1);
    expect(result.current.traces.map((t) => t.id)).toEqual(['at1']);
    expect(result.current.traces[0]).toMatchObject({
      status: 'blocked',
      user_input: 'oi',
      final_output: 'negado',
      total_tokens: 7,
    });
  });
});
