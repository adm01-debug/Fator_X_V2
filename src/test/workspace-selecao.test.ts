import { describe, it, expect, vi, beforeEach } from 'vitest';

let memberRows: Array<{ workspace_id: string; workspaces: { id: string; name: string } | null }> =
  [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
  },
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: memberRows, error: null }),
      }),
      upsert: () => Promise.resolve({ error: null }),
    }),
  },
}));

describe('escolha do workspace ativo', () => {
  beforeEach(async () => {
    memberRows = [];
    window.localStorage.clear();
    const mod = await import('@/lib/agentService');
    mod.clearWorkspaceCache();
  });

  it('ordena por nome, entao o padrao nao varia entre consultas', async () => {
    memberRows = [
      { workspace_id: 'b-id', workspaces: { id: 'b-id', name: 'Zulu' } },
      { workspace_id: 'a-id', workspaces: { id: 'a-id', name: 'Alfa' } },
    ];
    const { listUserWorkspaces } = await import('@/lib/agentService');
    const list = await listUserWorkspaces();
    expect(list.map((w) => w.name)).toEqual(['Alfa', 'Zulu']);
  });

  it('sem escolha salva, usa o primeiro da ordem estavel', async () => {
    memberRows = [
      { workspace_id: 'b-id', workspaces: { id: 'b-id', name: 'Zulu' } },
      { workspace_id: 'a-id', workspaces: { id: 'a-id', name: 'Alfa' } },
    ];
    const { getWorkspaceId } = await import('@/lib/agentService');
    await expect(getWorkspaceId()).resolves.toBe('a-id');
  });

  it('respeita o workspace escolhido pelo usuario', async () => {
    memberRows = [
      { workspace_id: 'b-id', workspaces: { id: 'b-id', name: 'Zulu' } },
      { workspace_id: 'a-id', workspaces: { id: 'a-id', name: 'Alfa' } },
    ];
    const { getWorkspaceId, setActiveWorkspace } = await import('@/lib/agentService');
    setActiveWorkspace('b-id');
    await expect(getWorkspaceId()).resolves.toBe('b-id');
    expect(window.localStorage.getItem('nexus.activeWorkspaceId')).toBe('b-id');
  });

  it('ignora escolha salva de workspace que o usuario nao tem mais', async () => {
    window.localStorage.setItem('nexus.activeWorkspaceId', 'antigo');
    memberRows = [{ workspace_id: 'a-id', workspaces: { id: 'a-id', name: 'Alfa' } }];
    const { getWorkspaceId } = await import('@/lib/agentService');
    await expect(getWorkspaceId()).resolves.toBe('a-id');
  });

  it('falha explicita quando o usuario nao tem workspace', async () => {
    const { getWorkspaceId } = await import('@/lib/agentService');
    await expect(getWorkspaceId()).rejects.toThrow('Workspace not found');
  });
});
