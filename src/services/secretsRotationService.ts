import { supabaseExternal } from '@/integrations/supabase/externalClient';

import { z } from 'zod/v3';

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;

export type SecretCategory =
  | 'api_key'
  | 'oauth_client'
  | 'db_password'
  | 'jwt_signing'
  | 'webhook_secret'
  | 'encryption_key'
  | 'ssh_key'
  | 'certificate';

export type SecretEnvironment = 'prod' | 'staging' | 'dev';
export type SecretStatus = 'active' | 'pending_rotation' | 'overdue' | 'retired';
export type RotationReason =
  'scheduled' | 'compromised' | 'employee_offboarding' | 'manual' | 'policy_change';

export interface ManagedSecret {
  id: string;
  workspace_id: string;
  name: string;
  category: SecretCategory;
  provider: string | null;
  environment: SecretEnvironment;
  rotation_interval_days: number;
  last_rotated_at: string | null;
  next_rotation_due: string | null;
  status: SecretStatus;
  owner_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
}

export interface SecretRotationEvent {
  id: string;
  secret_id: string;
  rotated_by: string;
  rotated_at: string;
  reason: RotationReason;
  previous_age_days: number | null;
  notes: string | null;
  created_at: string;
}

export interface SecretsSummary {
  total: number;
  active: number;
  pending: number;
  overdue: number;
  retired: number;
  by_category: Record<string, number>;
}

export interface RegisterSecretInput {
  workspace_id: string;
  name: string;
  category: SecretCategory;
  provider?: string;
  environment?: SecretEnvironment;
  rotation_interval_days?: number;
  owner_id?: string;
  notes?: string;
  last_rotated_at?: string;
}

const registerSecretInputSchema = z.object({
  name: z.string().trim().min(1, 'Nome é obrigatório').max(200, 'Nome muito longo'),
  category: z.enum([
    'api_key',
    'oauth_client',
    'db_password',
    'jwt_signing',
    'webhook_secret',
    'encryption_key',
    'ssh_key',
    'certificate',
  ]),
  provider: z.string().max(100, 'Provedor muito longo').optional(),
  environment: z.enum(['prod', 'staging', 'dev']).optional(),
  rotation_interval_days: z
    .number()
    .int()
    .min(1, 'Mínimo 1 dia')
    .max(3650, 'Máximo 10 anos')
    .optional(),
  notes: z.string().max(2000, 'Notas muito longas').optional(),
});

export async function listManagedSecrets(
  workspaceId: string,
  limite: number = GRC_PAGE_SIZE,
): Promise<ManagedSecret[]> {
  const { data, error } = await supabaseExternal
    .from('managed_secrets')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('next_rotation_due', { ascending: true, nullsFirst: false }).limit(limite);
  if (error) throw error;
  return (data ?? []) as ManagedSecret[];
}

type SegredoParaResumo = Pick<ManagedSecret, 'category' | 'status' | 'next_rotation_due'>;

/**
 * Indicadores da tela, contados sobre o cadastro com os critérios originais do resumo
 * (migration 20260418130622).
 *
 * Não usa a RPC `get_secrets_status_summary`: a versão que está no banco conta pendentes por
 * `status = 'pending'`, valor que ninguém grava (o cadastro usa `pending_rotation`), soma segredo
 * aposentado em atraso e não devolve a contagem por categoria.
 */
export async function getSecretsSummary(workspaceId: string): Promise<SecretsSummary> {
  const segredos: SegredoParaResumo[] = [];
  for (let from = 0; ; from += GRC_PAGE_SIZE) {
    const { data, error } = await supabaseExternal
      .from('managed_secrets')
      .select('category, status, next_rotation_due')
      .eq('workspace_id', workspaceId)
      .order('id')
      .range(from, from + GRC_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as SegredoParaResumo[];
    segredos.push(...page);
    if (page.length < GRC_PAGE_SIZE) break;
  }

  const agora = Date.now();
  const emSeteDias = agora + 7 * 86_400_000;
  const resumo: SecretsSummary = {
    total: segredos.length,
    active: 0,
    pending: 0,
    overdue: 0,
    retired: 0,
    by_category: {},
  };
  for (const { status, category, next_rotation_due } of segredos) {
    if (status === 'retired') {
      resumo.retired += 1;
      continue;
    }
    resumo.by_category[category] = (resumo.by_category[category] ?? 0) + 1;
    const vence = next_rotation_due ? new Date(next_rotation_due).getTime() : Infinity;
    if (vence < agora) resumo.overdue += 1;
    else if (vence <= emSeteDias) resumo.pending += 1;
    else resumo.active += 1;
  }
  return resumo;
}

export async function registerManagedSecret(input: RegisterSecretInput): Promise<string> {
  registerSecretInputSchema.parse(input);
  const { data, error } = await supabaseExternal.rpc('register_managed_secret', {
    p_workspace_id: input.workspace_id,
    p_name: input.name,
    p_category: input.category,
    p_provider: input.provider ?? undefined,
    p_environment: input.environment ?? 'prod',
    p_rotation_interval_days: input.rotation_interval_days ?? 90,
    p_owner_id: input.owner_id ?? undefined,
    p_notes: input.notes ?? undefined,
    p_last_rotated_at: input.last_rotated_at ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function recordSecretRotation(
  secretId: string,
  reason: RotationReason,
  notes?: string,
): Promise<string> {
  const { data, error } = await supabaseExternal.rpc('record_secret_rotation', {
    p_secret_id: secretId,
    p_reason: reason,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
  return data as string;
}

export async function markSecretRetired(secretId: string, notes?: string): Promise<void> {
  const { error } = await supabaseExternal.rpc('mark_secret_retired', {
    p_secret_id: secretId,
    p_notes: notes ?? undefined,
  });
  if (error) throw error;
}

export async function listRotationEvents(secretId: string): Promise<SecretRotationEvent[]> {
  const { data, error } = await supabaseExternal
    .from('secret_rotation_events')
    .select('*')
    .eq('secret_id', secretId)
    .order('rotated_at', { ascending: false }).limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []) as SecretRotationEvent[];
}

/**
 * Recalcula o status de um workspace a partir de `next_rotation_due`.
 *
 * Não usa `refresh_secrets_status()`: aquela RPC varre `managed_secrets`
 * de todos os tenants e por isso é restrita a `service_role`. A contagem
 * por workspace vem da mesma fonte que a listagem já lê (RLS).
 */
export async function refreshSecretsStatus(workspaceId: string): Promise<{
  marked_overdue: number;
  marked_pending: number;
}> {
  const summary = await getSecretsSummary(workspaceId);
  return {
    marked_overdue: summary.overdue,
    marked_pending: summary.pending,
  };
}

export const SECRET_CATEGORY_LABELS: Record<SecretCategory, string> = {
  api_key: 'API Key',
  oauth_client: 'OAuth Client',
  db_password: 'Senha de DB',
  jwt_signing: 'JWT Signing',
  webhook_secret: 'Webhook Secret',
  encryption_key: 'Chave de Criptografia',
  ssh_key: 'Chave SSH',
  certificate: 'Certificado',
};

export const ROTATION_REASON_LABELS: Record<RotationReason, string> = {
  scheduled: 'Agendada',
  compromised: 'Comprometida',
  employee_offboarding: 'Offboarding',
  manual: 'Manual',
  policy_change: 'Mudança de Política',
};

export const SECRET_TEMPLATES: Array<{
  name: string;
  category: SecretCategory;
  rotation_interval_days: number;
  provider?: string;
}> = [
  { name: 'OpenAI API Key', category: 'api_key', rotation_interval_days: 90, provider: 'OpenAI' },
  {
    name: 'Anthropic API Key',
    category: 'api_key',
    rotation_interval_days: 90,
    provider: 'Anthropic',
  },
  { name: 'Database Password (prod)', category: 'db_password', rotation_interval_days: 180 },
  { name: 'JWT Signing Key', category: 'jwt_signing', rotation_interval_days: 30 },
  { name: 'OAuth Client Secret', category: 'oauth_client', rotation_interval_days: 365 },
  { name: 'Webhook Signing Secret', category: 'webhook_secret', rotation_interval_days: 90 },
];

export function getDaysUntilRotation(nextDue: string | null): number | null {
  if (!nextDue) return null;
  const ms = new Date(nextDue).getTime() - Date.now();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}

export function getStatusVariant(
  status: SecretStatus,
  daysUntil: number | null,
): 'overdue' | 'urgent' | 'soon' | 'ok' | 'retired' {
  if (status === 'retired') return 'retired';
  if (status === 'overdue' || (daysUntil !== null && daysUntil < 0)) return 'overdue';
  if (daysUntil !== null && daysUntil < 7) return 'urgent';
  if (daysUntil !== null && daysUntil < 30) return 'soon';
  return 'ok';
}
