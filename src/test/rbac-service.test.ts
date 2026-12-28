import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const { getSharedSupabaseMock: get } = await import('@/test/utils/supabaseMock');
  return { supabaseExternal: get('rbac-service').client };
});

import { hasPermission, getUserPermissions, type PermissionKey } from '@/services/rbacService';
import { getSharedSupabaseMock } from '@/test/utils/supabaseMock';

describe('RBAC hasPermission', () => {
  const userPerms = new Set<PermissionKey>([
    'agents.create',
    'agents.read',
    'agents.update',
    'workflows.read',
    'knowledge.read',
  ]);

  it('returns true for single permission the user has', () => {
    expect(hasPermission(userPerms, 'agents.create')).toBe(true);
  });

  it('returns false for single permission the user does NOT have', () => {
    expect(hasPermission(userPerms, 'agents.delete')).toBe(false);
  });

  it('returns true when user has ANY of multiple permissions', () => {
    expect(hasPermission(userPerms, ['agents.delete', 'agents.create'], 'any')).toBe(true);
  });

  it('returns false when user has NONE of multiple permissions', () => {
    expect(hasPermission(userPerms, ['agents.delete', 'agents.deploy'], 'any')).toBe(false);
  });

  it('returns true when user has ALL of multiple permissions', () => {
    expect(hasPermission(userPerms, ['agents.create', 'agents.read'], 'all')).toBe(true);
  });

  it('returns false when user is missing one of ALL required', () => {
    expect(hasPermission(userPerms, ['agents.create', 'agents.delete'], 'all')).toBe(false);
  });

  it('returns false for empty permission set', () => {
    expect(hasPermission(new Set(), 'agents.create')).toBe(false);
  });
});

/**
 * `getUserPermissions` engolia erro de consulta: `roles` vinha com `error` e o codigo
 * seguia com `roleId = ''`, e `permissions` vinha com `error` e o laco simplesmente nao
 * encontrava nada. Nos dois casos a tela mostrava "sem permissao" -- indistinguivel de
 * "o banco nao respondeu" para quem usa o sistema. Agora erro de consulta propaga.
 */
describe('RBAC getUserPermissions -- erro de consulta nao vira "sem permissao"', () => {
  const db = getSharedSupabaseMock('rbac-service');
  const userId = 'user-1';
  const workspaceId = 'ws-1';

  const rotaFeliz = () => {
    db.setTableResult('user_roles', {
      data: { id: 'ur-1', user_id: userId, workspace_id: workspaceId, role_key: 'analyst' },
      error: null,
    });
    db.setTableResult('roles', { data: { id: 'role-1' }, error: null });
    db.setTableResult('role_permissions', {
      data: [{ permission_id: 'p-1' }, { permission_id: 'p-2' }],
      error: null,
    });
    db.setTableResult('permissions', {
      data: [{ key: 'agents.read' }, { key: 'agents.create' }],
      error: null,
    });
  };

  beforeEach(() => {
    db.reset();
  });

  it('caminho feliz continua devolvendo as permissoes do papel', async () => {
    rotaFeliz();
    const perms = await getUserPermissions(userId, workspaceId);
    expect(perms).toEqual(new Set<PermissionKey>(['agents.read', 'agents.create']));
  });

  it('usuario sem papel devolve conjunto vazio sem consultar roles', async () => {
    db.setTableResult('user_roles', { data: null, error: null });
    const perms = await getUserPermissions(userId, workspaceId);
    expect(perms.size).toBe(0);
    expect(db.calls.from).not.toHaveBeenCalledWith('roles');
  });

  it('erro ao ler roles propaga em vez de zerar as permissoes', async () => {
    rotaFeliz();
    db.setTableResult('roles', {
      data: null,
      error: { message: 'permission denied for table roles', code: '42501' },
    });
    await expect(getUserPermissions(userId, workspaceId)).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('erro ao ler permissions propaga em vez de devolver conjunto vazio', async () => {
    rotaFeliz();
    db.setTableResult('permissions', {
      data: null,
      error: { message: 'canceling statement due to statement timeout', code: '57014' },
    });
    await expect(getUserPermissions(userId, workspaceId)).rejects.toMatchObject({
      code: '57014',
    });
  });
});
