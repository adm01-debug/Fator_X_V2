/** Aba Tracing lê `traces` + `spans` e monta a árvore no formato do painel. */
import { describe, it, expect, vi } from 'vitest';

const tables: Record<string, unknown[]> = {
  traces: [
    {
      id: '1',
      trace_id: 't1',
      root_name: 'llm-gateway.handle',
      status: 'ok',
      start_time: '2026-01-01T00:00:00.000Z',
      end_time: '2026-01-01T00:00:00.250Z',
      created_at: '2026-01-01T00:00:01.000Z',
    },
  ],
  spans: [
    {
      trace_id: 't1',
      span_id: 's1',
      parent_span_id: 's0',
      name: 'llm',
      kind: 'llm',
      status: 'ok',
      start_time: '2026-01-01T00:00:00.000Z',
      end_time: '2026-01-01T00:00:00.250Z',
      duration_ms: 250,
      attributes: { 'gen_ai.usage.input_tokens': 10, 'gen_ai.usage.output_tokens': 5 },
    },
    // O llm-gateway repete o uso no span raiz: não pode somar duas vezes.
    {
      trace_id: 't1',
      span_id: 's0',
      parent_span_id: null,
      name: 'llm-gateway.handle',
      kind: 'server',
      status: 'ok',
      start_time: '2026-01-01T00:00:00.000Z',
      end_time: '2026-01-01T00:00:00.250Z',
      duration_ms: 250,
      attributes: { 'gen_ai.usage.input_tokens': 10, 'gen_ai.usage.output_tokens': 5 },
    },
  ],
};

vi.mock('@/integrations/supabase/externalClient', () => {
  const query = (table: string) => {
    const q = {
      select: () => q,
      in: () => q,
      order: () => q,
      range: () =>
        Promise.resolve({ data: tables[table], error: null, count: tables[table].length }),
    };
    return q;
  };
  return { supabaseExternal: { from: query } };
});

import { getRecentTraceEvents } from '@/services/monitoringService';

describe('getRecentTraceEvents', () => {
  it('junta os spans ao trace sem inventar custo ausente', async () => {
    const [trace] = await getRecentTraceEvents();
    expect(trace.event_type).toBe('llm-gateway.handle');
    expect(trace.data).toMatchObject({ trace_id: 't1', duration_ms: 250, token_count: 15 });
    expect(trace.data.cost_usd).toBeUndefined();
    expect(trace.data.spans).toHaveLength(2);
  });
});
