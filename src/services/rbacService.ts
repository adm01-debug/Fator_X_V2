/**
 * Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â
 * Nexus Agents Studio Ã¢â‚¬â€ RBAC Service
 * Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â
 * Data access layer for roles, permissions, and user role management.
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';

// Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â Types Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â

export interface Role {
  id: string;
  key: string;
  name: string;
  description: string | null;
  level: number;
  color: string;
  icon: string;
  is_system: boolean;
  is_active: boolean;
  /** Papel sem workspace vale para a plataforma inteira. */
  workspace_id?: string | null;
}

export interface Permission {
  id: string;
  key: string;
  name: string;
  description: string | null;
  module: string;
  category: string | null;
  is_system: boolean;
}

export interface UserRole {
  id: string;
  user_id: string;
  role_key: string;
  workspace_id: string;
  assigned_by: string | null;
  created_at: string;
}

export interface UserRoleWithDetails extends UserRole {
  role: Role;
}

export type PermissionKey =
  | 'agents.create'
  | 'agents.read'
  | 'agents.update'
  | 'agents.delete'
  | 'agents.deploy'
  | 'agents.test'
  | 'workflows.create'
  | 'workflows.read'
  | 'workflows.update'
  | 'workflows.delete'
  | 'workflows.execute'
  | 'knowledge.read'
  | 'knowledge.write'
  | 'knowledge.delete'
  | 'knowledge.manage'
  | 'oracle.query'
  | 'oracle.configure'
  | 'oracle.history'
  | 'oracle.write'
  | 'datahub.read'
  | 'datahub.write'
  | 'datahub.connections'
  | 'team.read'
  | 'team.invite'
  | 'team.remove'
  | 'team.roles'
  | 'settings.read'
  | 'settings.write'
  | 'settings.api_keys'
  | 'settings.billing'
  | 'monitoring.read'
  | 'monitoring.traces'
  | 'monitoring.audit'
  | 'tools.read'
  | 'tools.write'
  | 'integrations.read'
  | 'integrations.write'
  | 'security.read'
  | 'security.write'
  | 'compliance.read'
  | 'compliance.manage'
  | 'governance.write'
  | 'code.execute'
  | 'payouts.manage';

export type RoleKey =
  | 'workspace_admin'
  | 'agent_editor'
  | 'agent_viewer'
  | 'operator'
  | 'auditor'
  | 'editor'
  | 'viewer';

// Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â Roles Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â

export async function listRoles(): Promise<Role[]> {
  const { data, error } = await supabaseExternal
    .from('roles')
    .select('*')
    .eq('is_active', true)
    .order('level', { ascending: false });

  if (error) throw error;
  return (data ?? []) as Role[];
}

// Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â Permissions Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â

export async function listPermissions(): Promise<Permission[]> {
  const { data, error } = await supabaseExternal
    .from('permissions')
    .select('*')
    .order('module', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Permission[];
}

export async function getPermissionsForRole(roleKey: string): Promise<Permission[]> {
  const roleResult = await supabaseExternal
    .from('roles')
    .select('id')
    .eq('key', roleKey)
    .maybeSingle();
  if (roleResult.error) throw roleResult.error;
  const roleId = (roleResult.data as { id: string } | null)?.id;
  if (!roleId) return [];

  const { data, error } = await supabaseExternal
    .from('role_permissions')
    .select('permission_id')
    .eq('role_id', roleId);

  if (error) throw error;

  // Fetch permissions by IDs
  const permIds = (data ?? []).map((rp: { permission_id: string | null }) =>
    String(rp.permission_id),
  );
  if (permIds.length === 0) return [];

  const { data: perms, error: permsError } = await supabaseExternal
    .from('permissions')
    .select('*')
    .in('id', permIds);
  if (permsError) throw permsError;
  return (perms ?? []) as Permission[];
}

// Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â User Roles Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â

export async function getUserRole(
  userId: string,
  workspaceId: string,
): Promise<Pick<UserRole, 'user_id' | 'workspace_id' | 'role_key'> | null> {
  const { data, error } = await supabaseExternal
    .from('user_roles')
    .select('*')
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (error) throw error;
  if (data) return data as UserRole;

  // Sem linha em `user_roles`, vale `workspace_members.role` (ADR-007), que Ã© o que o
  // servidor consulta: `admin`/`owner` ali jÃ¡ sÃ£o admin para `is_workspace_admin`.
  // workspace-members: uso legitimo (papel no workspace jÃ¡ resolvido).
  const { data: member, error: memberError } = await supabaseExternal
    .from('workspace_members')
    .select('role')
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();
  if (memberError) throw memberError;
  const role = (member as { role: string | null } | null)?.role;
  // `workspace_admin` escrito sÃ³ na equipe nÃ£o Ã© admin no servidor: nÃ£o promove aqui.
  if (!role || role === 'workspace_admin') return null;
  return {
    user_id: userId,
    workspace_id: workspaceId,
    role_key: role === 'admin' || role === 'owner' ? 'workspace_admin' : role,
  };
}

export async function getUserPermissions(
  userId: string,
  workspaceId: string,
): Promise<Set<PermissionKey>> {
  const userRole = await getUserRole(userId, workspaceId);
  if (!userRole) return new Set();

  const roleResult = await supabaseExternal
    .from('roles')
    .select('id')
    .eq('key', userRole.role_key)
    .maybeSingle();
  // Sem o `throw`, um erro na consulta de `roles` (rede, RLS, chave inexistente)
  // virava roleId '' e o usuario ficava SEM nenhuma permissao, em silencio.
  if (roleResult.error) throw roleResult.error;
  // `workspace_members.role` Ã© texto livre: papel fora do catÃ¡logo nÃ£o tem permissÃ£o.
  const roleId = (roleResult.data as { id: string } | null)?.id;
  if (!roleId) return new Set();

  const { data, error } = await supabaseExternal
    .from('role_permissions')
    .select('permission_id')
    .eq('role_id', roleId);

  if (error) throw error;

  const permIds = (data ?? []).map((rp: { permission_id: string | null }) =>
    String(rp.permission_id),
  );
  if (permIds.length === 0) return new Set();

  const { data: perms, error: permsError } = await supabaseExternal
    .from('permissions')
    .select('key')
    .in('id', permIds);
  if (permsError) throw permsError;
  const permissions = new Set<PermissionKey>();
  ((perms ?? []) as Array<{ key: string | null }>).forEach((p) => {
    if (p.key) permissions.add(String(p.key) as PermissionKey);
  });

  return permissions;
}

export async function assignRole(
  userId: string,
  roleKey: RoleKey,
  workspaceId: string,
  assignedBy: string,
): Promise<UserRole> {
  const { data, error } = await supabaseExternal
    .from('user_roles')
    .upsert(
      {
        user_id: userId,
        role_key: roleKey,
        workspace_id: workspaceId,
        assigned_by: assignedBy,
      },
      { onConflict: 'user_id,workspace_id' },
    )
    .select()
    .maybeSingle();

  if (error) throw error;
  return data as UserRole;
}

export async function removeRole(userId: string, workspaceId: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('user_roles')
    .delete()
    .eq('user_id', userId)
    .eq('workspace_id', workspaceId);

  if (error) throw error;
}

export async function listWorkspaceMembers(workspaceId: string) {
  const { data, error } = await supabaseExternal
    .from('user_roles')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

// Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â Permission Check (client-side) Ã¢â€¢ÂÃ¢â€¢ÂÃ¢â€¢Â

export function hasPermission(
  userPermissions: Set<PermissionKey>,
  required: PermissionKey | PermissionKey[],
  mode: 'any' | 'all' = 'any',
): boolean {
  const requiredList = Array.isArray(required) ? required : [required];

  if (mode === 'all') {
    return requiredList.every((p) => userPermissions.has(p));
  }
  return requiredList.some((p) => userPermissions.has(p));
}

/**
 * Concede ou retira uma permissao de um papel.
 *
 * `role_permissions` so aceita escrita de `service_role`, por isso a escrita
 * passa pela funcao do banco `set_role_permission` (migration
 * 20261215010000_rbac_escrita_de_permissoes.sql). O erro do banco e propagado
 * para a tela nao exibir sucesso que nao aconteceu.
 */
export async function setRolePermission(
  roleId: string,
  permissionId: string,
  granted: boolean,
): Promise<void> {
  const { error } = await supabaseExternal.rpc('set_role_permission', {
    p_role_id: roleId,
    p_permission_id: permissionId,
    p_granted: granted,
  });
  if (error) throw error;
}
