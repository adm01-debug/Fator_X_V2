/**
 * Etapa 057 do `docs/qa/04-PLANO.md` — atribuir papel a um membro.
 *
 * O que estes testes protegem, e por que importa:
 *
 * 1. `setMemberRole` tem de escrever nas DUAS tabelas de papel. `user_roles.role_key`
 *    e o que o `useRBAC` le e portanto o que abre as rotas com `ProtectedRoute`;
 *    `workspace_members.role` e o que a tela mostra. Escrever so em um deixa a tela
 *    dizendo uma coisa e a permissao fazendo outra.
 * 2. `removeMember` tem de apagar tambem a linha de `user_roles` (achado RBAC-08).
 *    Antes, o membro saia da lista e continuava com o privilegio — com a atribuicao
 *    ligada, conceder sem conseguir revogar seria pior do que nao conceder.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('papel-local').client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('papel-external').client };
});

import { setMemberRole, removeMember } from '@/services/teamsService';

const external = getSharedSupabaseMock('papel-external');
const local = getSharedSupabaseMock('papel-local');

/** O mock expoe `client` como Record<string, unknown>; mesmo cast de supabase-mock-simulation.test.ts. */
const localAuth = () => local.client.auth as { getUser: ReturnType<typeof vi.fn> };

beforeEach(() => {
  external.reset();
  local.reset();
  localAuth().getUser = vi
    .fn()
    .mockResolvedValue({ data: { user: { id: 'admin-1' } }, error: null });
});

describe('setMemberRole', () => {
  it('grava o papel em user_roles (a tabela que decide acesso) e em workspace_members', async () => {
    await setMemberRole('ws1', 'u2', 'agent_editor');

    expect(external.calls.from).toHaveBeenCalledWith('user_roles');
    expect(external.calls.from).toHaveBeenCalledWith('workspace_members');

    expect(external.calls.upsert).toHaveBeenCalledWith(
      {
        user_id: 'u2',
        workspace_id: 'ws1',
        role_key: 'agent_editor',
        assigned_by: 'admin-1',
      },
      { onConflict: 'user_id,workspace_id' },
    );
    // `workspace_members.role` tem CHECK: recebe o equivalente legado, não a chave.
    expect(external.calls.update).toHaveBeenCalledWith({ role: 'editor' });
  });

  it.each([
    ['workspace_admin', 'admin'],
    ['agent_editor', 'editor'],
    ['auditor', 'viewer'],
    ['operator', 'operator'],
    ['editor', 'editor'],
    ['viewer', 'viewer'],
  ])('%s grava %s em workspace_members (CHECK de role)', async (roleKey, memberRole) => {
    await setMemberRole('ws1', 'u2', roleKey);
    expect(external.calls.update).toHaveBeenCalledWith({ role: memberRole });
  });

  it('aceita chave do catálogo que não está no tipo RoleKey (a FK é com roles(key))', async () => {
    // Medido em produção: o catálogo tem `viewer` e não tem `agent_viewer`. O serviço
    // não pode restringir ao tipo, senão a tela oferece o que o banco recusa.
    await setMemberRole('ws1', 'u2', 'viewer');
    expect(external.calls.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ role_key: 'viewer' }),
      { onConflict: 'user_id,workspace_id' },
    );
  });

  it('escreve user_roles antes de workspace_members', async () => {
    const order: string[] = [];
    external.calls.upsert.mockImplementation(() => {
      order.push('user_roles');
      return undefined as unknown as never;
    });
    external.calls.update.mockImplementation(() => {
      order.push('workspace_members');
      return undefined as unknown as never;
    });

    await setMemberRole('ws1', 'u2', 'workspace_admin');

    // Se a segunda escrita falhar, o acesso fica correto e o rotulo desatualizado —
    // visivel e corrigivel. Na ordem inversa, a tela mentiria sobre o acesso.
    expect(order).toEqual(['user_roles', 'workspace_members']);
  });

  it('não grava nada quando não há usuário autenticado', async () => {
    localAuth().getUser = vi.fn().mockResolvedValue({ data: { user: null }, error: null });

    await expect(setMemberRole('ws1', 'u2', 'agent_viewer')).rejects.toThrow('Not authenticated');
    expect(external.calls.upsert).not.toHaveBeenCalled();
    expect(external.calls.update).not.toHaveBeenCalled();
  });

  it('propaga erro de user_roles sem alterar workspace_members', async () => {
    external.setTableResult('user_roles', { data: null, error: { message: 'rls denied' } });

    await expect(setMemberRole('ws1', 'u2', 'agent_viewer')).rejects.toMatchObject({
      message: 'rls denied',
    });
    expect(external.calls.update).not.toHaveBeenCalled();
  });
});

describe('removeMember', () => {
  it('apaga o membro e também a linha de user_roles (RBAC-08)', async () => {
    external.setTableResult('workspace_members', { data: [{ id: 'm2' }], error: null });
    await removeMember('ws1', 'u2');

    expect(external.calls.from).toHaveBeenCalledWith('workspace_members');
    expect(external.calls.from).toHaveBeenCalledWith('user_roles');
    expect(external.calls.delete).toHaveBeenCalledTimes(2);
    expect(external.calls.eq).toHaveBeenCalledWith('workspace_id', 'ws1');
    expect(external.calls.eq).toHaveBeenCalledWith('user_id', 'u2');
  });
});
