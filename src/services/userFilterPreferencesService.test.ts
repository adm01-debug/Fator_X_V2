import { describe, it, expect, vi, beforeEach } from 'vitest';

const upsert = vi.fn();
const select = vi.fn();

vi.mock('@/lib/supabaseExtended', () => ({
  asJson: (v: unknown) => v,
  fromTable: () => ({
    select: (...a: unknown[]) => {
      select(...a);
      return {
        eq: () => ({
          eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
        }),
      };
    },
    upsert: (...a: unknown[]) => {
      upsert(...a);
      return Promise.resolve({ error: null });
    },
  }),
}));

// O servico usa o client externo (ADR-006); o mock de supabaseExtended nao o alcanca.
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      upsert: (...a: unknown[]) => {
        upsert(...a);
        return Promise.resolve({ error: null });
      },
    }),
  },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getUser: () =>
        Promise.resolve({ data: { user: { id: '11111111-1111-1111-1111-111111111111' } } }),
    },
  },
}));

vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));

import { saveUserFilters } from './userFilterPreferencesService';

describe('saveUserFilters', () => {
  beforeEach(() => {
    upsert.mockClear();
  });

  it('grava a matriz de notificacoes no escopo proprio', async () => {
    const ok = await saveUserFilters('notification_matrix', { errors: false, slack: true });
    expect(ok).toBe(true);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'notification_matrix',
        filters: { errors: false, slack: true },
      }),
      { onConflict: 'user_id,scope' },
    );
  });
});
