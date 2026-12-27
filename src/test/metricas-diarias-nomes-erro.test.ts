import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => {
      const resposta =
        tabela === 'agent_daily_metrics'
          ? { data: [{ agent_id: 'a1', day: '2026-12-01' }], error: null }
          : { data: null, error: { message: 'sem acesso a agents' } };
      const chain = {
        select: () => chain,
        gte: () => chain,
        order: () => chain,
        eq: () => chain,
        in: () => chain,
        then: (ok: (v: unknown) => unknown) => Promise.resolve(resposta).then(ok),
      };
      return chain;
    },
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { fetchAgentDailyMetrics } from '@/services/agentDailyMetricsService';

describe('fetchAgentDailyMetrics', () => {
  it('propaga a falha ao ler os nomes dos agentes em vez de chamar todos de desconhecidos', async () => {
    await expect(fetchAgentDailyMetrics({ days: 7 })).rejects.toMatchObject({
      message: 'sem acesso a agents',
    });
  });
});
