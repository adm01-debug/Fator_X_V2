/**
 * Cobre a semÃ¢ntica booleana de `installSkill`:
 * `true` = linha realmente inserida, `false` = jÃ¡ estava instalada (no-op).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const upsertSelect = vi.fn();
const deleteSelect = vi.fn();
const rpc = vi.fn().mockResolvedValue({ data: null, error: null });

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (_tabela: string) => ({
      // A RLS de insert exige o workspace do agente: o servico le antes de gravar.
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: { workspace_id: 'ws-1' }, error: null }),
        }),
      }),
      upsert: () => ({ select: upsertSelect }),
      delete: () => ({
        eq: () => ({ in: () => ({ select: deleteSelect }) }),
      }),
    }),
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' } } } }) } },
}));

import { installSkill, bulkInstallSkills } from '@/services/skillsRegistryService';

beforeEach(() => {
  upsertSelect.mockReset();
  deleteSelect.mockReset();
  rpc.mockClear();
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('installSkill', () => {
  it('retorna true quando a linha Ã© inserida', async () => {
    upsertSelect.mockResolvedValue({ data: [{ skill_id: 's1' }], error: null });
    await expect(installSkill('a1', 's1')).resolves.toBe(true);
  });

  it('retorna false quando a skill jÃ¡ estava instalada', async () => {
    upsertSelect.mockResolvedValue({ data: [], error: null });
    await expect(installSkill('a1', 's1')).resolves.toBe(false);
  });

  it('propaga erro real do banco', async () => {
    upsertSelect.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    await expect(installSkill('a1', 's1')).rejects.toBeTruthy();
  });

  it('nÃ£o chama o contador quando nada foi inserido', async () => {
    upsertSelect.mockResolvedValue({ data: [], error: null });
    await installSkill('a1', 's1');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('telemetria com falha nÃ£o invalida a instalaÃ§Ã£o', async () => {
    upsertSelect.mockResolvedValue({ data: [{ skill_id: 's1' }], error: null });
    rpc.mockRejectedValue(new Error('rpc down'));
    await expect(installSkill('a1', 's1')).resolves.toBe(true);
  });
});

describe('bulkInstallSkills', () => {
  it('separa instaladas de puladas', async () => {
    upsertSelect.mockResolvedValue({ data: [{ skill_id: 's2' }], error: null });
    const res = await bulkInstallSkills('a1', ['s1', 's2', 's2']);
    expect(res.installed).toEqual(['s2']);
    expect(res.skipped).toEqual(['s1']);
    expect(res.rejected).toEqual([]);
  });

  it('lista vazia Ã© no-op sem tocar no banco', async () => {
    const res = await bulkInstallSkills('a1', []);
    expect(res).toEqual({ installed: [], skipped: [], rejected: [] });
    expect(upsertSelect).not.toHaveBeenCalled();
  });
});

describe('bulkUninstallSkills', () => {
  it('remove em uma Ãºnica chamada e retorna os ids removidos', async () => {
    deleteSelect.mockResolvedValue({ data: [{ skill_id: 'a' }, { skill_id: 'b' }], error: null });
    const { bulkUninstallSkills } = await import('@/services/skillsRegistryService');
    await expect(bulkUninstallSkills('a1', ['a', 'b', 'b'])).resolves.toEqual(['a', 'b']);
    expect(deleteSelect).toHaveBeenCalledTimes(1);
  });

  it('lista vazia Ã© no-op sem tocar no banco', async () => {
    const { bulkUninstallSkills } = await import('@/services/skillsRegistryService');
    await expect(bulkUninstallSkills('a1', [])).resolves.toEqual([]);
    expect(deleteSelect).not.toHaveBeenCalled();
  });

  it('propaga erro do banco', async () => {
    deleteSelect.mockResolvedValue({ data: null, error: { message: 'rls' } });
    const { bulkUninstallSkills } = await import('@/services/skillsRegistryService');
    await expect(bulkUninstallSkills('a1', ['a'])).rejects.toBeTruthy();
  });
});
