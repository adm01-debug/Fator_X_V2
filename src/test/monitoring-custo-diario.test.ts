/** Custo diário: a soma precisa passar do teto de 1000 linhas do PostgREST. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const banco = vi.hoisted(() => ({ linhas: 0, falhaEm: '' }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => {
      let inicio = 0;
      let fim = Infinity;
      const b: Record<string, unknown> = {};
      for (const m of ['select', 'gte', 'eq', 'order']) b[m] = () => b;
      b.range = (de: number, ate: number) => {
        inicio = de;
        fim = ate;
        return b;
      };
      b.then = (ok: (r: unknown) => unknown) => {
        if (tabela === banco.falhaEm) {
          return Promise.resolve({ data: null, count: null, error: { message: 'negado' } }).then(
            ok,
          );
        }
        // Teto do servidor: no máximo 1000 linhas por resposta, com ou sem range.
        const n = Math.max(0, Math.min(banco.linhas, fim + 1, inicio + 1000) - inicio);
        const data = Array.from({ length: n }, () => ({ cost_usd: 1 }));
        return Promise.resolve({ data, count: banco.linhas, error: null }).then(ok);
      };
      return b;
    },
  },
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {} } }));

import { getDashboardMetrics } from '@/services/monitoringService';

beforeEach(() => {
  banco.linhas = 2500;
  banco.falhaEm = '';
});

describe('getDashboardMetrics', () => {
  it('soma todas as linhas, além das primeiras 1000', async () => {
    await expect(getDashboardMetrics()).resolves.toMatchObject({ dailyCost: 2500 });
  });

  it('sem consumo, custo zero', async () => {
    banco.linhas = 0;
    await expect(getDashboardMetrics()).resolves.toMatchObject({ dailyCost: 0 });
  });

  it.each(['usage_records', 'alerts', 'trace_events'])('erro em %s não vira zero', async (t) => {
    banco.falhaEm = t;
    await expect(getDashboardMetrics()).rejects.toMatchObject({ message: 'negado' });
  });
});
