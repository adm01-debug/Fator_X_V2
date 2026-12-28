/**
 * Nexus Agents Studio — Settings Service
 * Workspace settings, API keys (workspace_secrets), and environments.
 *
 * Encapsulates all CRUD for the SettingsPage so pages do not call
 * supabaseExternal directly. All functions log errors via logger.ts.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { carimboDoInquilino } from '@/lib/inquilino';

export interface MaskedSecret {
  id: string;
  key_name: string;
  masked_value: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string | null;
  created_at: string;
  [key: string]: unknown;
}

export interface Environment {
  id: string;
  workspace_id: string;
  name: string;
  created_at: string;
  [key: string]: unknown;
}

// ═══ API Keys / Workspace Secrets ═══

/**
 * Returns workspace secrets with masked values (RPC handles masking).
 */
export async function listMaskedSecrets(workspaceId: string): Promise<MaskedSecret[]> {
  const { data, error } = await supabaseExternal.rpc('get_masked_secrets', {
    p_workspace_id: workspaceId,
  });
  if (error) {
    logger.error('Failed to list masked secrets', { workspaceId, error: error.message });
    throw error;
  }
  return (data ?? []) as MaskedSecret[];
}

/**
 * Inserts a new API key in workspace_secrets.
 * Requires non-empty name and value (caller validates).
 */
export async function createWorkspaceSecret(params: {
  workspaceId: string;
  keyName: string;
  keyValue: string;
}): Promise<void> {
  const { error } = await supabaseExternal.from('workspace_secrets').insert({
    workspace_id: params.workspaceId,
    key_name: params.keyName,
    key_value: '',
    encrypted_value: params.keyValue,
  } as never);
  if (error) {
    logger.error('Failed to create workspace secret', {
      keyName: params.keyName,
      error: error.message,
    });
    throw error;
  }
}

/**
 * Creates a workspace secret.
 * O valor entra por `encrypted_value` (a coluna `key_value` não existe mais); o
 * `key_value` vazio fica apenas porque a coluna ainda é `NOT NULL` no banco.
 */
export async function deleteWorkspaceSecret(id: string): Promise<void> {
  const { error } = await supabaseExternal.from('workspace_secrets').delete().eq('id', id);
  if (error) {
    logger.error('Failed to delete workspace secret', { id, error: error.message });
    throw error;
  }
}

/**
 * Rotates a workspace secret value.
 *
 * Int-001 do `docs/pendencias/_ordem.md`: o UPDATE em `key_value` escrevia numa
 * coluna que a migration `20260405225419` apagou — girar a chave dava erro do
 * PostgREST e nenhuma tela dizia que a chave antiga continuava valendo. O valor
 * agora vai para `encrypted_value` pela função `rotate_workspace_secret()`
 * (SECURITY DEFINER, dono do workspace), e o servidor só devolve o sucesso ou a
 * recusa: o segredo não volta para o navegador.
 */
export async function rotateWorkspaceSecret(id: string, newValue: string): Promise<void> {
  if (!newValue.trim()) throw new Error('Novo valor é obrigatório');
  const { error } = await supabaseExternal.rpc('rotate_workspace_secret', {
    p_secret_id: id,
    p_value: newValue.trim(),
  });
  if (error) {
    logger.error('Failed to rotate workspace secret', { id, error: error.message });
    throw error;
  }
}

// ═══ Workspace ═══

/**
 * Fetches a single workspace by id.
 */
export async function getWorkspace(workspaceId: string): Promise<Workspace | null> {
  const { data, error } = await supabaseExternal
    .from('workspaces')
    .select('*')
    .eq('id', workspaceId)
    .maybeSingle();
  if (error) {
    logger.error('Failed to fetch workspace', { workspaceId, error: error.message });
    throw error;
  }
  return data as Workspace | null;
}

/**
 * Renomeia o workspace. A RLS só deixa o dono atualizar: sem linha devolvida,
 * nada foi gravado.
 */
export async function renameWorkspace(workspaceId: string, name: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('workspaces')
    .update({ name })
    .eq('id', workspaceId)
    .select('id');
  if (error) {
    logger.error('Failed to rename workspace', { workspaceId, error: error.message });
    throw error;
  }
  if (!data?.length) throw new Error('Somente o dono do workspace pode alterar o nome');
}

// ═══ Environments ═══

/**
 * Lists all environments (dev/staging/prod) for a workspace.
 */
export async function listEnvironments(workspaceId: string): Promise<Environment[]> {
  const { data, error } = await supabaseExternal
    .from('environments')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at');
  if (error) {
    logger.error('Failed to list environments', { workspaceId, error: error.message });
    throw error;
  }
  return (data ?? []) as Environment[];
}

/**
 * Creates a new environment (e.g. development, staging, production).
 */
export async function createEnvironment(workspaceId: string, name: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('environments')
    .insert({ ...(await carimboDoInquilino(workspaceId)), name: name.trim() });
  if (error) {
    logger.error('Failed to create environment', { name, error: error.message });
    throw error;
  }
}

/**
 * Deletes an environment by id.
 */
export async function deleteEnvironment(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('environments')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('Failed to delete environment', { id, error: error.message });
    throw error;
  }
  // A RLS filtra a linha sem devolver erro: zero linhas = nada foi removido.
  if (!data?.length) throw new Error('Sem permissão para remover este ambiente');
}

export interface WorkspaceComMembros {
  id: string;
  name: string;
  plan: string | null;
  members: number;
}

/** Workspaces do usuário (a RLS só entrega os que ele é dono), com a contagem de membros. */
export async function listOwnedWorkspaces(): Promise<WorkspaceComMembros[]> {
  const { data, error } = await supabaseExternal
    .from('workspaces')
    .select('id, name, plan, workspace_members(count)')
    .order('name')
    .limit(200);
  if (error) {
    logger.error('Failed to list workspaces', { error: error.message });
    throw error;
  }
  return (data ?? []).map((w) => {
    const row = w as unknown as {
      id: string;
      name: string;
      plan: string | null;
      workspace_members: Array<{ count: number }>;
    };
    return {
      id: row.id,
      name: row.name,
      plan: row.plan,
      members: row.workspace_members[0]?.count ?? 0,
    };
  });
}
