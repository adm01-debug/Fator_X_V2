/** Janela de freeze ativa barra a promoção de versão do agente; o rollback segue livre. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  freezes: [] as Array<Record<string, unknown>>,
  updates: [] as string[],
}));

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {} } }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from(tabela: string) {
      const q: Record<string, unknown> = {
        single: async () => ({
          data: { config: {}, workspace_id: 'ws', version: 2 },
          error: null,
        }),
        update: () => {
          estado.updates.push(tabela);
          return q;
        },
        then: (ok: (r: unknown) => unknown) =>
          Promise.resolve({
            data: tabela === 'freeze_windows' ? estado.freezes : [{ id: 'l1' }],
            error: null,
          }).then(ok),
      };
      for (const m of ['select', 'eq', 'lte', 'gte', 'order', 'limit']) q[m] = () => q;
      return q;
    },
  },
}));

import { promoverVersao, reverterParaVersao } from '@/services/canaryService';

beforeEach(() => {
  estado.freezes = [];
  estado.updates = [];
});

describe('promoção x janela de freeze', () => {
  it('com freeze ativo não promove nem grava nada', async () => {
    estado.freezes = [{ ends_at: '2099-01-01T00:00:00Z' }];
    await expect(promoverVersao('a1', 3)).rejects.toThrow(/freeze/);
    expect(estado.updates).toEqual([]);
  });

  it('sem freeze promove', async () => {
    await promoverVersao('a1', 3);
    expect(estado.updates).toEqual(['agent_versions', 'agents']);
  });

  it('rollback funciona mesmo com freeze', async () => {
    estado.freezes = [{ ends_at: '2099-01-01T00:00:00Z' }];
    await reverterParaVersao('a1', 2);
    expect(estado.updates).toEqual(['agents', 'agent_versions']);
  });
});
