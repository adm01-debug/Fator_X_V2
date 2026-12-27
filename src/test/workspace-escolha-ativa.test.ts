/** A escolha do WorkspaceSwitcher vale também para `resolveWorkspaceId`/`useCurrentWorkspace`. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

let membros: string[] = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => {
      const filtros: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (coluna: string, valor: unknown) => ((filtros[coluna] = valor), q),
        order: () => q,
        limit: () => q,
        maybeSingle: () => {
          const id = filtros.workspace_id
            ? membros.find((m) => m === filtros.workspace_id)
            : membros[0];
          return Promise.resolve({ data: id ? { workspace_id: id } : null, error: null });
        },
        // `listUserWorkspaces` espera a consulta direto, e ordena pelo nome.
        then: (ok: (r: unknown) => unknown) =>
          Promise.resolve({
            data: membros.map((id) => ({ workspace_id: id, workspaces: { id, name: id } })),
            error: null,
          }).then(ok),
      };
      return q;
    },
  },
}));

const { resolveWorkspaceId } = await import('@/hooks/useCurrentWorkspace');
const { clearStoredWorkspaceId, storeWorkspaceId, subscribeActiveWorkspace } =
  await import('@/lib/activeWorkspace');
const { clearWorkspaceCache, getWorkspaceId, setActiveWorkspace } =
  await import('@/lib/agentService');

describe('workspace escolhido', () => {
  beforeEach(() => {
    clearStoredWorkspaceId();
    clearWorkspaceCache();
    membros = ['ws-a', 'ws-b'];
  });

  it('vale sobre a ordem padrão e avisa quem assina', async () => {
    const aviso = vi.fn();
    const sair = subscribeActiveWorkspace(aviso);
    storeWorkspaceId('ws-b');
    sair();
    expect(aviso).toHaveBeenCalledTimes(1);
    await expect(resolveWorkspaceId('u1')).resolves.toBe('ws-b');
  });

  it('é ignorado quando o usuário não é membro', async () => {
    storeWorkspaceId('de-outro-usuario');
    await expect(resolveWorkspaceId('u1')).resolves.toBe('ws-a');
  });

  it('sem escolha, os dois resolvedores ficam no mesmo workspace', async () => {
    // Ordem de convite e ordem alfabética discordam: quem resolve primeiro fixa o ativo.
    membros = ['ws-z', 'ws-a'];
    await expect(resolveWorkspaceId('u1')).resolves.toBe('ws-z');
    await expect(getWorkspaceId()).resolves.toBe('ws-z');

    clearStoredWorkspaceId();
    await expect(getWorkspaceId()).resolves.toBe('ws-a');
    await expect(resolveWorkspaceId('u1')).resolves.toBe('ws-a');
  });

  it('a troca feita em outra aba vale para quem grava', async () => {
    setActiveWorkspace('ws-a');
    window.localStorage.setItem('nexus.activeWorkspaceId', 'ws-b');
    await expect(getWorkspaceId()).resolves.toBe('ws-b');
  });

  it('sem storage, a escolha vale na sessão para os dois', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    setActiveWorkspace('ws-b');
    setItem.mockRestore();
    await expect(getWorkspaceId()).resolves.toBe('ws-b');
    await expect(resolveWorkspaceId('u1')).resolves.toBe('ws-b');
  });
});
