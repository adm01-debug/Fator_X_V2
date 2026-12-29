/** A escolha do WorkspaceSwitcher vale também para `resolveWorkspaceId`/`useCurrentWorkspace`. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

let membros: string[] = [];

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
      };
      return q;
    },
  },
}));

const { resolveWorkspaceId } = await import('@/hooks/useCurrentWorkspace');
const { storeWorkspaceId, subscribeActiveWorkspace } = await import('@/lib/activeWorkspace');

describe('workspace escolhido', () => {
  beforeEach(() => {
    window.localStorage.clear();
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
});
