/** Lista de traces do monitoramento: sem evento de agente, mostra os traces das edges. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const tables: Record<string, unknown[]> = {};

vi.mock('@/integrations/supabase/externalClient', () => {
  const query = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      then: (resolve: (v: unknown) => unknown) =>
        resolve({ data: tables[table] ?? [], error: null }),
    };
    return q;
  };
  return { supabaseExternal: { from: query } };
});

import { getAgentTraces } from '@/services/monitoringService';

const trace = {
  id: 't1',
  root_name: 'llm-gateway.handle',
  status: 'error',
  start_time: '2026-01-01T00:00:00.000Z',
  end_time: '2026-01-01T00:00:00.150Z',
  created_at: '2026-01-01T00:00:01.000Z',
};

describe('getAgentTraces', () => {
  beforeEach(() => {
    tables.agent_traces = [];
    tables.traces = [trace];
  });

  it('cai em `traces` quando `agent_traces` está vazia, sem inventar custo', async () => {
    const [linha] = await getAgentTraces({});
    expect(linha).toMatchObject({
      event: 'llm-gateway.handle',
      level: 'error',
      latency_ms: 150,
      cost_usd: null,
      tokens_used: null,
    });
  });

  it('mantém `agent_traces` quando há evento de agente', async () => {
    tables.agent_traces = [{ id: 'a1', event: 'llm.call' }];
    await expect(getAgentTraces({})).resolves.toEqual(tables.agent_traces);
  });
});
