/**
 * Nexus Agents Studio — Credential Vault Service
 */

import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';

export type {
  CredentialType,
  CredentialStatus,
  CredentialEntry,
  CredentialData,
  CreateCredentialInput,
  CredentialAuditLog,
  VaultStats,
} from './types/credentialVaultTypes';

import type {
  CredentialType,
  CredentialStatus,
  CredentialEntry,
  CredentialData,
  CreateCredentialInput,
  CredentialAuditLog,
  VaultStats,
} from './types/credentialVaultTypes';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';

/* Encryption (Supabase Vault, server-side)
 *
 * A chave mestra fica no servidor. Antes, a chave AES era derivada de
 * constantes escritas neste arquivo, que vai para o bundle publico: qualquer
 * visitante decifrava o cofre inteiro. Agora o cliente so recebe um
 * identificador `vault:<uuid>` e nunca a chave.
 */

export async function encryptData(data: CredentialData): Promise<string> {
  const { data: ref, error } = await supabaseExternal.rpc('vault_create_credential', {
    _name: `credential-vault-${crypto.randomUUID()}`,
    _plaintext: JSON.stringify(data),
  });
  if (error) throw error;
  if (typeof ref !== 'string') throw new Error('vault_create_credential nao retornou referencia');
  return ref;
}

export async function decryptData(ref: string): Promise<CredentialData> {
  const { data: plaintext, error } = await supabaseExternal.rpc('vault_read_credential', {
    _ref: ref,
  });
  if (error) throw error;
  if (typeof plaintext !== 'string') throw new Error('credencial indisponivel no Vault');
  return JSON.parse(plaintext) as CredentialData;
}

async function reencryptData(ref: string, data: CredentialData): Promise<string> {
  const { data: next, error } = await supabaseExternal.rpc('vault_update_credential', {
    _ref: ref,
    _plaintext: JSON.stringify(data),
  });
  if (error) throw error;
  return typeof next === 'string' ? next : ref;
}

/* ── Audit Logging ── */

async function logAudit(
  credentialId: string,
  workspaceId: string | null | undefined,
  action: CredentialAuditLog['action'],
  actorId: string | null,
  actorType: CredentialAuditLog['actor_type'],
  details: Record<string, unknown>,
): Promise<void> {
  try {
    const { error } = await supabaseExternal.from('credential_audit_logs').insert({
      ...(await carimboDoInquilino(workspaceId)),
      credential_id: credentialId,
      action,
      actor_id: actorId,
      actor_type: actorType,
      details: asJson(details),
    });
    if (error) throw new Error(error.message);
  } catch (e: unknown) {
    logger.error('[credentialVault] Audit log failed:', e instanceof Error ? e.message : String(e));
  }
}

/* ── CRUD Operations ── */

export async function createCredential(input: CreateCredentialInput): Promise<CredentialEntry> {
  // Antes do segredo: sem inquilino o insert é recusado e sobraria segredo órfão no Vault.
  const carimbo = await carimboDoInquilino();
  const userId = carimbo.user_id;
  const encrypted = await encryptData(input.data);
  let nextRotation: string | null = null;
  if (input.rotation_interval_days) {
    const d = new Date();
    d.setDate(d.getDate() + input.rotation_interval_days);
    nextRotation = d.toISOString();
  }
  const { data, error } = await supabaseExternal
    .from('credential_vault')
    .insert({
      ...carimbo,
      name: input.name,
      description: input.description ?? '',
      credential_type: input.credential_type,
      service_name: input.service_name,
      encrypted_data: encrypted,
      status: 'active' as CredentialStatus,
      expires_at: input.expires_at ?? null,
      rotation_interval_days: input.rotation_interval_days ?? null,
      last_rotated_at: null,
      next_rotation_at: nextRotation,
      allowed_agents: input.allowed_agents ?? [],
      allowed_workflows: input.allowed_workflows ?? [],
      access_count: 0,
      tags: input.tags ?? [],
      created_by: userId,
    })
    .select()
    .single();
  if (error) throw error;
  await logAudit(data.id, data.workspace_id, 'created', userId, 'user', {
    credential_type: input.credential_type,
    service_name: input.service_name,
  });
  return data as unknown as CredentialEntry;
}

export async function getCredential(
  id: string,
  requesterId?: string,
  requesterType: CredentialAuditLog['actor_type'] = 'user',
): Promise<CredentialData> {
  const { data, error } = await supabaseExternal
    .from('credential_vault')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  const entry = data as CredentialEntry;
  const workspaceId = data.workspace_id;
  if (
    requesterType === 'agent' &&
    requesterId &&
    entry.allowed_agents.length > 0 &&
    !entry.allowed_agents.includes(requesterId)
  )
    throw new Error('Agent not authorized');
  if (
    requesterType === 'workflow' &&
    requesterId &&
    entry.allowed_workflows.length > 0 &&
    !entry.allowed_workflows.includes(requesterId)
  )
    throw new Error('Workflow not authorized');
  if (entry.status === 'revoked') throw new Error('Credential has been revoked');
  if (entry.status === 'expired') throw new Error('Credential has expired');
  if (entry.expires_at && new Date(entry.expires_at) < new Date()) {
    await supabaseExternal.from('credential_vault').update({ status: 'expired' }).eq('id', id);
    throw new Error('Credential has expired');
  }
  const { error: accessCountError } = await supabaseExternal
    .from('credential_vault')
    .update({ access_count: entry.access_count + 1, last_accessed_at: new Date().toISOString() })
    .eq('id', id);
  if (accessCountError) {
    // GUARD: best-effort deliberado (telemetria) — não bloqueia o uso da credencial,
    // mas não pode sumir sem log.
    logger.error('[credentialVault] Falha ao registrar acesso', {
      credentialId: id,
      error: accessCountError.message,
    });
  }
  await logAudit(id, workspaceId, 'accessed', requesterId ?? null, requesterType, {});
  return decryptData(entry.encrypted_data);
}

export async function listCredentials(filters?: {
  credential_type?: CredentialType;
  service_name?: string;
  status?: CredentialStatus;
  tag?: string;
}): Promise<Omit<CredentialEntry, 'encrypted_data'>[]> {
  let query = supabaseExternal
    .from('credential_vault')
    .select(
      'id, name, description, credential_type, service_name, status, expires_at, rotation_interval_days, last_rotated_at, next_rotation_at, allowed_agents, allowed_workflows, access_count, last_accessed_at, tags, created_by, created_at, updated_at',
    )
    .order('name', { ascending: true });
  if (filters?.credential_type) query = query.eq('credential_type', filters.credential_type);
  if (filters?.service_name) query = query.eq('service_name', filters.service_name);
  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.tag) query = query.contains('tags', [filters.tag]);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Omit<CredentialEntry, 'encrypted_data'>[];
}

export async function updateCredential(
  id: string,
  updates: {
    name?: string;
    description?: string;
    data?: CredentialData;
    expires_at?: string;
    rotation_interval_days?: number;
    allowed_agents?: string[];
    allowed_workflows?: string[];
    tags?: string[];
  },
): Promise<CredentialEntry> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id ?? null;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.description !== undefined) patch.description = updates.description;
  if (updates.expires_at !== undefined) patch.expires_at = updates.expires_at;
  if (updates.rotation_interval_days !== undefined) {
    patch.rotation_interval_days = updates.rotation_interval_days;
    const d = new Date();
    d.setDate(d.getDate() + updates.rotation_interval_days);
    patch.next_rotation_at = d.toISOString();
  }
  if (updates.allowed_agents !== undefined) patch.allowed_agents = updates.allowed_agents;
  if (updates.allowed_workflows !== undefined) patch.allowed_workflows = updates.allowed_workflows;
  if (updates.tags !== undefined) patch.tags = updates.tags;
  if (updates.data) {
    const current = await supabaseExternal
      .from('credential_vault')
      .select('encrypted_data')
      .eq('id', id)
      .single();
    if (current.error) throw current.error;
    patch.encrypted_data = await reencryptData(
      (current.data as { encrypted_data: string }).encrypted_data,
      updates.data,
    );
  }
  const { data, error } = await supabaseExternal
    .from('credential_vault')
    .update(asJson(patch))
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  await logAudit(id, data.workspace_id, 'updated', userId, 'user', { fields_updated: Object.keys(updates) });
  return data as unknown as CredentialEntry;
}

export async function rotateCredential(
  id: string,
  newData: CredentialData,
): Promise<CredentialEntry> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id ?? null;
  const now = new Date();
  const existing = await supabaseExternal
    .from('credential_vault')
    .select('rotation_interval_days, encrypted_data')
    .eq('id', id)
    .single();
  if (existing.error) throw existing.error;
  const encrypted = await reencryptData(
    (existing.data as { encrypted_data: string }).encrypted_data,
    newData,
  );
  let nextRotation: string | null = null;
  const interval = (existing.data as Record<string, unknown>).rotation_interval_days as
    number | null;
  if (interval) {
    const d = new Date(now);
    d.setDate(d.getDate() + interval);
    nextRotation = d.toISOString();
  }
  const { data, error } = await supabaseExternal
    .from('credential_vault')
    .update({
      encrypted_data: encrypted,
      status: 'active',
      last_rotated_at: now.toISOString(),
      next_rotation_at: nextRotation,
      updated_at: now.toISOString(),
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  await logAudit(id, data.workspace_id, 'rotated', userId, 'user', {});
  return data as unknown as CredentialEntry;
}

export async function revokeCredential(id: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const { data, error } = await supabaseExternal
    .from('credential_vault')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, workspace_id');
  if (error) throw error;
  if (!data?.length) throw new Error('Credencial não encontrada ou sem permissão para revogar');
  await logAudit(id, data[0].workspace_id, 'revoked', userData?.user?.id ?? null, 'user', {});
}

export async function deleteCredential(id: string): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  await logAudit(id, undefined, 'deleted', userData?.user?.id ?? null, 'user', {});
  const { error } = await supabaseExternal.from('credential_vault').delete().eq('id', id);
  if (error) throw error;
}

export async function getAuditLogs(
  credentialId: string,
  limit: number = 50,
): Promise<CredentialAuditLog[]> {
  const { data, error } = await supabaseExternal
    .from('credential_audit_logs')
    .select('*')
    .eq('credential_id', credentialId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as CredentialAuditLog[];
}

export async function getVaultStats(): Promise<VaultStats> {
  const creds = await listCredentials();
  const now = new Date();
  const sevenDays = new Date(now);
  sevenDays.setDate(now.getDate() + 7);
  const byType = {} as Record<CredentialType, number>;
  let totalAccess = 0,
    expiringSoon = 0,
    rotationDue = 0;
  for (const c of creds) {
    byType[c.credential_type] = (byType[c.credential_type] ?? 0) + 1;
    totalAccess += c.access_count;
    if (c.expires_at && new Date(c.expires_at) <= sevenDays && c.status === 'active')
      expiringSoon++;
    if (c.next_rotation_at && new Date(c.next_rotation_at) <= now) rotationDue++;
  }
  return {
    total_credentials: creds.length,
    active: creds.filter((c) => c.status === 'active').length,
    expired: creds.filter((c) => c.status === 'expired').length,
    expiring_soon: expiringSoon,
    rotation_due: rotationDue,
    by_type: byType,
    total_access_count: totalAccess,
  };
}

export { CREDENTIAL_TEMPLATES } from './presets/credentialPresets';
