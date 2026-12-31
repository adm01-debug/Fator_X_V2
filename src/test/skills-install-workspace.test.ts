// 20260724000004 tornou agent_installed_skills.workspace_id NOT NULL, mas
// bulkInstallSkills seguia inserindo so agent_id/skill_id: todo lote morria
// com 23502 e a UI mostrava 'nenhuma skill instalada'. O teste prova que a
// coluna vai preenchida a partir do agente e que o erro continua visivel.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const upsert = vi.fn();
const rpc = vi.fn();
let agente: { workspace_id?: string } | null = { workspace_id: 'ws-1' };
let erroAgente: unknown = null;

const builder = {
  select: () => builder,
  eq: () => builder,
  order: () => builder,
  limit: () => builder,
  upsert: (...args: unknown[]) => {
    upsert(...args);
    return { select: () => Promise.resolve({ data: [{ skill_id: 's1' }], error: null }) };
  },
  maybeSingle: () => Promise.resolve({ data: agente, error: erroAgente }),
};

// A RLS de insert exige o dono da sessao alem do workspace do agente.
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }) } },
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => builder,
    rpc: (...args: unknown[]) => { rpc(...args); return Promise.resolve({ error: null }); },
  },
}));

const { bulkInstallSkills } = await import('@/services/skillsRegistryService');

describe('bulkInstallSkills', () => {
  beforeEach(() => {
    upsert.mockClear();
    rpc.mockClear();
    agente = { workspace_id: 'ws-1' };
    erroAgente = null;
  });

  it('grava o workspace_id do agente em cada linha', async () => {
    await bulkInstallSkills('ag-1', ['s1']);
    expect(upsert).toHaveBeenCalledTimes(1);
    const [rows] = upsert.mock.calls[0];
    expect(rows).toEqual([
      { agent_id: 'ag-1', skill_id: 's1', workspace_id: 'ws-1', user_id: 'u-1' },
    ]);
  });

  it('falha alto quando o agente nao tem workspace', async () => {
    agente = null;
    await expect(bulkInstallSkills('ag-1', ['s1'])).rejects.toThrow(/sem workspace/);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('propaga erro de leitura do agente em vez de instalar no escuro', async () => {
    erroAgente = new Error('RLS');
    await expect(bulkInstallSkills('ag-1', ['s1'])).rejects.toThrow('RLS');
    expect(upsert).not.toHaveBeenCalled();
  });
});
