/**
 * Nexus Agents Studio — Security Service
 * API keys, security events, audit trail, guardrails, sessions, posture.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { resolveWorkspaceId } from '@/hooks/useCurrentWorkspace';
import type { Json } from '@/integrations/supabase/types';
import { invokeTracedFunction } from '@/services/llmGatewayService';
import { asJson } from '@/lib/supabaseExtended';
import { carimboDoInquilino } from '@/lib/inquilino';
import { getUserPermissions, getUserRole } from '@/services/rbacService';

export async function listApiKeys() {
  const { data, error } = await supabaseExternal
    .from('api_keys')
    .select('id, name, key_prefix, scopes, is_active, last_used_at, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * Grava um evento na trilha de auditoria (security_events).
 *
 * A tabela so aceita escrita por service_role, entao o front nao pode fazer
 * insert direto -- usa a RPC `registrar_evento_seguranca`, que valida o
 * usuario e o vinculo com o workspace. Falha de auditoria nunca derruba a
 * operacao de negocio que a originou, mas tambem nunca fica silenciosa.
 */
export async function logSecurityEvent(
  eventType: string,
  options?: { severity?: string; workspaceId?: string | null; details?: Json },
): Promise<void> {
  try {
    const { error } = await supabaseExternal.rpc('registrar_evento_seguranca', {
      p_event_type: eventType,
      p_severity: options?.severity ?? 'info',
      p_workspace: options?.workspaceId ?? undefined,
      p_details: asJson(options?.details ?? {}),
    });
    if (error) throw error;
  } catch (err) {
    logger.error('logSecurityEvent failed', { eventType, error: String(err) });
  }
}

export async function createApiKey(name: string, scopes: string[] = ['read', 'execute']) {
  const rawKey = `nxs_${crypto.randomUUID().replace(/-/g, '')}`;
  const keyPrefix = rawKey.substring(0, 12);

  // Hash the key for storage (simple sha-256 via SubtleCrypto)
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(rawKey));
  const keyHash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // Etapa 102 do `docs/qa/04-PLANO.md`: a chave nasce no workspace canonico do usuario.
  const workspaceId = await resolveWorkspaceId(user.id);

  // Auditor/viewer não emitem chave. Passa quem tem `workspace_admin` ou
  // `settings.api_keys`, e o dono/admin que a RLS de `api_keys` aceita mesmo
  // sem linha em `user_roles` (`is_workspace_admin`).
  if (
    workspaceId &&
    (await getUserRole(user.id, workspaceId))?.role_key !== 'workspace_admin' &&
    !(await getUserPermissions(user.id, workspaceId)).has('settings.api_keys')
  ) {
    const { data: admin, error: adminError } = await supabaseExternal.rpc('is_workspace_admin', {
      _user_id: user.id,
      _workspace_id: workspaceId,
    });
    if (adminError) throw adminError;
    if (admin !== true) throw new Error('Sem permissão para gerar chave de API');
  }

  const { error } = await supabaseExternal.from('api_keys').insert({
    user_id: user.id,
    workspace_id: workspaceId,
    name,
    key_prefix: keyPrefix,
    key_hash: keyHash,
    scopes,
  });

  if (error) throw error;

  await logSecurityEvent('api_key_created', {
    severity: 'low',
    workspaceId,
    details: { name, key_prefix: keyPrefix, scopes },
  });

  return { raw_key: rawKey, key_prefix: keyPrefix };
}

export async function revokeApiKey(id: string) {
  const { data, error } = await supabaseExternal
    .from('api_keys')
    .update({ is_active: false })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  // Sem linha devolvida nada foi alterado: a chave continua valendo.
  if (!data?.length) throw new Error('A chave não foi revogada: sem permissão ou já removida.');

  await logSecurityEvent('api_key_revoked', {
    severity: 'medium',
    details: { api_key_id: id },
  });
}

/**
 * Linha de `public.security_events`. `ip_address` e `user_agent` existem no DDL
 * (20260405000001_shared_security_infrastructure.sql) mas não no `types.ts`
 * gerado — por isso são opcionais aqui e o resultado entra por cast.
 */
export interface SecurityEventRow {
  id: string;
  event_type: string;
  severity: string;
  user_id: string | null;
  workspace_id: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

/**
 * Eventos de segurança de verdade (`security_events`), escritos só pelo
 * service_role — hoje por `lgpd-manager`, que registra toda ação LGPD.
 * A RLS libera a leitura apenas para admin do workspace, então lista vazia
 * pode significar "sem eventos" ou "sem permissão": quem chama deve dizer qual.
 */
export async function getSecurityEvents(options?: {
  severity?: string;
  eventType?: string;
  limit?: number;
}): Promise<SecurityEventRow[]> {
  try {
    let query = supabaseExternal
      .from('security_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(options?.limit || 50);

    if (options?.severity) query = query.eq('severity', options.severity);
    if (options?.eventType) query = query.eq('event_type', options.eventType);

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as unknown as SecurityEventRow[];
  } catch (err) {
    logger.error('getSecurityEvents failed', { error: String(err) });
    // O `SecurityEventsPanel` mostra o erro; lista vazia diria "nenhum evento".
    throw err;
  }
}

export async function getSecurityAlerts(options?: { unresolvedOnly?: boolean; limit?: number }) {
  try {
    let query = supabaseExternal
      .from('security_alerts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(options?.limit || 50);

    if (options?.unresolvedOnly) {
      query = query.eq('is_resolved', false);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  } catch (err) {
    logger.error('getSecurityAlerts failed', { error: String(err) });
    throw err;
  }
}

export async function resolveSecurityAlert(id: string) {
  const { error } = await supabaseExternal
    .from('security_alerts')
    .update({ is_resolved: true, resolved_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function getAuditLog(options?: { userId?: string; limit?: number }) {
  let query = supabaseExternal
    .from('audit_log_v2')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(options?.limit || 100);

  if (options?.userId) query = query.eq('user_id', options.userId);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Array<Record<string, unknown>>;
}

/**
 * Uma página da trilha de auditoria, com o total real.
 * A consulta antiga cortava em `limit` e escondia o resto: quem investigava via
 * só o recorte mais recente sem saber que havia mais eventos atrás.
 */
export async function getAuditLogPage(options?: {
  userId?: string;
  limit?: number;
  offset?: number;
}) {
  const limit = options?.limit || 25;
  const offset = options?.offset || 0;
  let query = supabaseExternal
    .from('audit_log_v2')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (options?.userId) query = query.eq('user_id', options.userId);
  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as Array<Record<string, unknown>>, total: count ?? 0 };
}

export async function invokeGuardrailsCheck(text: string) {
  return invokeTracedFunction(
    'guardrails-engine',
    { action: 'check_full', text },
    {
      spanKind: 'guardrail',
    },
  );
}

export async function getAuthSession() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session;
}

export async function getAuthUser() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

// ──────── Guardrail Policies ────────

/** Sem `workspaceId`, devolve as políticas de todos os workspaces que o usuário enxerga. */
export async function listGuardrailPolicies(workspaceId?: string) {
  let query = supabaseExternal
    .from('guardrail_policies')
    .select('*')
    .order('created_at', { ascending: false });
  if (workspaceId) query = query.eq('workspace_id', workspaceId);
  const { data, error } = await query;
  if (error) {
    logger.error('listGuardrailPolicies failed', { error: error.message });
    throw error;
  }
  return data ?? [];
}

export async function createGuardrailPolicy(
  name: string,
  type: string,
  workspaceId: string | null,
) {
  const { error } = await supabaseExternal
    .from('guardrail_policies')
    .insert({ name, type, ...(await carimboDoInquilino(workspaceId)) });
  if (error) {
    logger.error('createGuardrailPolicy failed', { error: error.message });
    throw error;
  }
}

export async function toggleGuardrailPolicy(id: string, enabled: boolean) {
  const { data, error } = await supabaseExternal
    .from('guardrail_policies')
    .update({ is_enabled: enabled })
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('toggleGuardrailPolicy failed', { error: error.message });
    throw error;
  }
  // A RLS filtra a linha sem devolver erro: zero linhas = nada mudou.
  if (!data?.length) throw new Error('Sem permissão para alterar este guardrail');
}

export async function deleteGuardrailPolicy(id: string) {
  const { data, error } = await supabaseExternal
    .from('guardrail_policies')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('deleteGuardrailPolicy failed', { error: error.message });
    throw error;
  }
  if (!data?.length) throw new Error('Sem permissão para remover este guardrail');

  await logSecurityEvent('guardrail_deleted', {
    severity: 'medium',
    details: { guardrail_id: id },
  });
}

export async function installGuardrailPreset(
  preset: {
    id: string;
    name: string;
    type: string;
    config: Record<string, unknown>;
    severity?: string;
    tags?: string[];
  },
  workspaceId: string | null,
) {
  const { error } = await supabaseExternal.from('guardrail_policies').insert({
    name: preset.name,
    type: preset.type as
      'content_filter' | 'pii_detection' | 'prompt_injection' | 'toxicity' | 'custom',
    ...(await carimboDoInquilino(workspaceId)),
    is_enabled: true,
    config: {
      ...preset.config,
      preset_id: preset.id,
      severity: preset.severity,
      tags: preset.tags,
    },
  });
  if (error) {
    logger.error('installGuardrailPreset failed', { error: error.message, preset: preset.id });
    throw error;
  }

  await logSecurityEvent('guardrail_installed', {
    severity: 'low',
    workspaceId,
    details: { preset_id: preset.id, name: preset.name, type: preset.type },
  });
}

export type GuardrailMode = 'check_input' | 'check_output' | 'check_full';

export interface GuardrailRailResult {
  rail: string;
  layer: 'input' | 'dialog' | 'output' | 'runtime';
  action: 'allow' | 'block' | 'warn' | 'modify';
  confidence: number;
  reason: string;
}

export interface GuardrailsCheckResult {
  action: 'allow' | 'warn' | 'block';
  results: GuardrailRailResult[];
  blocked: number;
  warnings: number;
  passed: number;
}

export interface GuardrailsEngineCatalog {
  rails: string[];
  layers: string[];
  actions: string[];
}

export interface GuardrailsEngineConfig {
  /** Regras que o motor de fato aplica (as salvas, ou os defaults). */
  effective_rules: {
    rail: string;
    layer: string;
    enabled: boolean;
    threshold: number;
    action: string;
  }[];
  /** Vocabulário aceito. Desde a etapa 176 não inclui camadas não implementadas. */
  catalog: GuardrailsEngineCatalog;
  used_defaults: boolean;
}

export async function testGuardrails(
  text: string,
  mode: GuardrailMode = 'check_full',
): Promise<GuardrailsCheckResult> {
  return invokeTracedFunction<GuardrailsCheckResult>(
    'guardrails-engine',
    { action: mode, text },
    {
      spanKind: 'guardrail',
    },
  );
}

export async function getGuardrailsEngineConfig(): Promise<GuardrailsEngineConfig> {
  return invokeTracedFunction<GuardrailsEngineConfig>(
    'guardrails-engine',
    { action: 'get_config' },
    {
      spanKind: 'guardrail',
    },
  );
}

// ──────── Session Management ────────

/** Só a sessão deste aparelho: a API do cliente não lista as demais, apenas as encerra. */
export async function getActiveSessions() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return [];
  return [
    {
      id: session.access_token.substring(0, 8),
      device: navigator.userAgent,
      lastActive: new Date().toISOString(),
      current: true,
    },
  ];
}

export async function signOutOtherSessions() {
  const { error } = await supabase.auth.signOut({ scope: 'others' });
  if (error) throw error;
}

// ──────── Security Posture ────────

export async function getSecurityPosture() {
  const checks: Array<{ id: string; title: string; desc: string; status: 'pass' | 'warn' }> = [];

  // TLS — only truly passes in production HTTPS
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  checks.push({
    id: 'tls',
    title: 'Criptografia em transito',
    desc: isHttps ? 'TLS ativo (HTTPS)' : 'Ambiente sem HTTPS — apenas dev',
    status: isHttps ? 'pass' : 'warn',
  });

  // API Keys — real check
  try {
    const keys = await listApiKeys();
    const active = keys.filter((k) => k.is_active === true);
    checks.push({
      id: 'api_keys',
      title: 'Gestao de API Keys',
      desc: `${active.length} chave(s) ativa(s)`,
      status: active.length > 0 ? 'pass' : 'warn',
    });
  } catch {
    checks.push({
      id: 'api_keys',
      title: 'Gestao de API Keys',
      desc: 'Tabela nao configurada',
      status: 'warn',
    });
  }

  // Guardrails — real check
  try {
    const guardrails = await listGuardrailPolicies();
    const enabled = guardrails.filter((g) => g.is_enabled === true).length;
    checks.push({
      id: 'guardrails',
      title: 'Guardrails Ativos',
      desc: `${enabled}/${guardrails.length} habilitada(s)`,
      status: enabled > 0 ? 'pass' : 'warn',
    });
  } catch {
    checks.push({
      id: 'guardrails',
      title: 'Guardrails Ativos',
      desc: 'Sem politicas',
      status: 'warn',
    });
  }

  // PII Masking — verify guardrail policy exists for PII
  try {
    const guardrails = await listGuardrailPolicies();
    const piiPolicy = guardrails.find((g) => g.type === 'pii_detection' && g.is_enabled);
    checks.push({
      id: 'pii',
      title: 'Mascaramento de PII',
      desc: piiPolicy ? 'CPF, CNPJ, email, cartao detectados' : 'Nenhuma politica de PII ativa',
      status: piiPolicy ? 'pass' : 'warn',
    });
  } catch {
    checks.push({
      id: 'pii',
      title: 'Mascaramento de PII',
      desc: 'Verificacao indisponivel',
      status: 'warn',
    });
  }

  // Anti-Jailbreak — verify guardrail policy exists for injection
  try {
    const guardrails = await listGuardrailPolicies();
    const injectionPolicy = guardrails.find((g) => g.type === 'prompt_injection' && g.is_enabled);
    checks.push({
      id: 'jailbreak',
      title: 'Anti-Jailbreak',
      desc: injectionPolicy
        ? 'Deteccao de prompt injection ativa'
        : 'Nenhuma politica anti-injection ativa',
      status: injectionPolicy ? 'pass' : 'warn',
    });
  } catch {
    checks.push({
      id: 'jailbreak',
      title: 'Anti-Jailbreak',
      desc: 'Verificacao indisponivel',
      status: 'warn',
    });
  }

  // Audit logging — real check
  try {
    const logs = await getAuditLog({ limit: 1 });
    checks.push({
      id: 'audit',
      title: 'Audit Logging',
      desc: logs.length > 0 ? 'Acoes registradas' : 'Sem logs',
      status: logs.length > 0 ? 'pass' : 'warn',
    });
  } catch {
    checks.push({
      id: 'audit',
      title: 'Audit Logging',
      desc: 'View nao disponivel',
      status: 'warn',
    });
  }

  return checks;
}

// ──────── Rate Limiting Stats ────────

/**
 * `audit_log_v2` não guarda endpoint nem bloqueio, então só o volume de ações é
 * real aqui. Estouros por endpoint vêm de `rateLimitInsightsService`.
 */
export async function getRateLimitStats() {
  const { count, error } = await supabaseExternal
    .from('audit_log_v2')
    .select('*', { count: 'exact', head: true })
    .gte('created_at', new Date(Date.now() - 60000).toISOString());
  if (error) throw error;
  return [{ name: 'Ações registradas', current: count ?? 0, unit: '/min' }];
}
