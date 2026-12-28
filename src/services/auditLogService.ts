/**
 * Nexus Agents Studio — Audit Log Service
 * Writes sensitive/destructive actions to the live audit trail (`audit_log_v2`)
 * so admins can review who did what, when, and why.
 *
 * Every destructive action wrapped in <DangerousActionDialog> MUST call
 * logAudit() after successful execution (or with `status: 'failed'` on
 * error) — this is the enforcement layer for T04 RBAC granular.
 */
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { resolveWorkspaceId } from '@/hooks/useCurrentWorkspace';
import { asJson } from '@/lib/supabaseExtended';
import type { Database } from '@/integrations/supabase/types';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type AuditAction =
  | 'delete'
  | 'bulk_delete'
  | 'update'
  | 'create'
  | 'revoke'
  | 'rotate'
  | 'export'
  | 'import'
  | 'deploy'
  | 'undeploy'
  | 'promote'
  | 'role_change'
  | 'permission_grant'
  | 'permission_revoke'
  | 'credential_access'
  | 'data_erasure'
  | 'settings_change';

export type AuditStatus = 'success' | 'failed' | 'denied';

export interface AuditLogEntry {
  id?: string;
  user_id?: string;
  workspace_id?: string | null;
  action: AuditAction;
  resource_type: string;
  resource_id?: string | null;
  resource_name?: string | null;
  reason?: string | null;
  status?: AuditStatus;
  metadata?: Record<string, unknown>;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at?: string;
}

export interface LogAuditInput {
  action: AuditAction;
  resource_type: string;
  resource_id?: string;
  resource_name?: string;
  reason?: string;
  status?: AuditStatus;
  metadata?: Record<string, unknown>;
}

/**
 * Grava na trilha pela RPC `log_audit_entry`: as tabelas `audit_log` e `audit_log_v2` não
 * têm policy de INSERT, então o insert direto daqui era sempre recusado. O que a RPC não
 * tem como parâmetro vai em `metadata`. Best-effort: a falha é logada, nunca lançada.
 */
export async function logAudit(input: LogAuditInput): Promise<void> {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // Etapa 102 do `docs/qa/04-PLANO.md`: resolvedor canonico. Best-effort como
    // o resto da funcao: falha na resolucao nao impede o insert do log.
    let workspaceId: string | null = null;
    if (user?.id) {
      try {
        workspaceId = await resolveWorkspaceId(user.id);
      } catch {
        workspaceId = null;
      }
    }

    const recurso = input.resource_id ?? null;
    const { error } = await supabaseExternal.rpc('log_audit_entry', {
      p_action: input.action,
      p_entity_type: input.resource_type,
      // O parâmetro é uuid; id de outro formato segue só em `metadata`.
      ...(recurso && UUID.test(recurso) ? { p_entity_id: recurso } : {}),
      p_metadata: asJson({
        ...input.metadata,
        workspace_id: workspaceId,
        resource_id: recurso,
        resource_name: input.resource_name ?? null,
        reason: input.reason ?? null,
        status: input.status ?? 'success',
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
      }),
    });

    // GUARD: best-effort deliberado — auditoria nunca bloqueia a acao do usuario.
    if (error) {
      logger.error('audit log insert failed', {
        action: input.action,
        resource: input.resource_type,
        error: error.message,
      });
    }
  } catch (e) {
    logger.error('audit log threw', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

type LinhaDaTrilha = Database['public']['Tables']['audit_log_v2']['Row'];

const STATUS_CONHECIDOS: readonly AuditStatus[] = ['success', 'failed', 'denied'];

const texto = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/**
 * A RPC `log_audit_entry` só preenche a coluna `status` com o default do banco; o resultado
 * real, o motivo e o nome do recurso chegam em `metadata`. O que está em `metadata` manda.
 */
export function paraEntradaDaTrilha(linha: LinhaDaTrilha): AuditLogEntry {
  const meta =
    linha.metadata && typeof linha.metadata === 'object' && !Array.isArray(linha.metadata)
      ? linha.metadata
      : {};
  const declarado = texto(meta.status) ?? linha.status;
  return {
    ...linha,
    action: linha.action as AuditAction,
    status: STATUS_CONHECIDOS.find((s) => s === declarado),
    reason: linha.reason ?? texto(meta.reason),
    resource_id: linha.resource_id ?? linha.entity_id ?? texto(meta.resource_id),
    resource_name: linha.resource_name ?? texto(meta.resource_name),
    metadata: meta,
  };
}

/**
 * Lists recent audit entries for the current workspace. Used by the
 * AdminPage Audit Trail tab.
 */
export async function listAuditEntries(limit = 100): Promise<AuditLogEntry[]> {
  const { data, error } = await supabaseExternal
    .from('audit_log_v2')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    logger.error('list audit entries failed', { error: error.message });
    throw error;
  }
  return (data ?? []).map(paraEntradaDaTrilha);
}

/**
 * Lists audit entries filtered by action type. Used by the Audit Trail
 * tab filter dropdown.
 */
export async function listAuditEntriesByAction(
  action: AuditAction,
  limit = 100,
): Promise<AuditLogEntry[]> {
  const { data, error } = await supabaseExternal
    .from('audit_log_v2')
    .select('*')
    .eq('action', action)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    logger.error('list audit entries by action failed', { error: error.message });
    throw error;
  }
  return (data ?? []).map(paraEntradaDaTrilha);
}
