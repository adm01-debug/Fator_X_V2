/**
 * Nexus Agents Studio — Agents Service
 * Centralized CRUD and detail queries for the agents domain.
 * Used by AgentDetailPage, AgentsPage, and any page needing agent data.
 */
import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import type { Json } from '@/integrations/supabase/types';
import { carimboDoInquilino } from '@/lib/inquilino';

export interface AgentDetail {
  id: string;
  name: string;
  mission: string | null;
  avatar_emoji: string | null;
  status: string;
  model: string | null;
  tags: string[] | null;
  version: number | null;
  updated_at: string;
  created_at: string;
  [key: string]: unknown;
}

export interface AgentTrace {
  latency_ms: number | null;
  tokens_used: number | null;
  cost_usd: number | null;
  level: string | null;
  created_at: string;
  event?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface AgentUsage {
  date: string;
  requests: number | null;
  total_cost_usd: number | null;
  tokens_input: number | null;
  tokens_output: number | null;
  avg_latency_ms: number | null;
  agent_id: string;
}

export interface AgentAlert {
  title: string;
  severity: string;
  created_at: string;
  is_resolved: boolean;
}

export interface AgentVersion {
  id: string;
  agent_id: string;
  version: number;
  model: string | null;
  persona: string | null;
  mission: string | null;
  config: Record<string, unknown>;
  change_summary: string | null;
  changes: string | null;
  created_at: string;
  [key: string]: unknown;
}

/**
 * Fetches a single agent by ID with all fields.
 */
export async function getAgentById(id: string): Promise<AgentDetail | null> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    logger.error('Failed to fetch agent', { id, error: error.message });
    throw error;
  }
  return data as AgentDetail | null;
}

/**
 * Recent traces for a specific agent (latest N).
 */
export async function getAgentDetailTraces(agentId: string, limit = 50): Promise<AgentTrace[]> {
  const { data, error } = await supabaseExternal
    .from('agent_traces')
    .select('latency_ms, tokens_used, cost_usd, level, created_at')
    .eq('agent_id', agentId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('Failed to fetch agent traces', { agentId, error: error.message });
    throw error;
  }
  return (data ?? []) as AgentTrace[];
}

/**
 * Usage records for a specific agent over the last N days.
 */
export async function getAgentUsage(
  agentId: string,
  days = 7,
  limit = 500,
  offset = 0,
): Promise<{ data: AgentUsage[]; total: number }> {
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - days);
  const { data, error, count } = await supabaseExternal
    .from('agent_usage')
    .select('agent_id, date, requests, total_cost_usd, tokens_input, tokens_output, avg_latency_ms', {
      count: 'exact',
    })
    .eq('agent_id', agentId)
    .gte('date', fromDate.toISOString().split('T')[0])
    .order('date')
    .range(offset, offset + limit - 1);
  if (error) {
    logger.error('Failed to fetch agent usage', { agentId, days, error: error.message });
    throw error;
  }
  const rows = (data ?? []) as AgentUsage[];
  return { data: rows, total: count ?? rows.length };
}

/**
 * Recent alerts for a specific agent (latest N).
 */
export async function getAgentRecentAlerts(agentId: string, limit = 5): Promise<AgentAlert[]> {
  const { data, error } = await supabaseExternal
    .from('alerts')
    .select('title, severity, created_at, is_resolved')
    .eq('agent_id', agentId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('Failed to fetch agent alerts', { agentId, error: error.message });
    throw error;
  }
  return (data ?? []) as AgentAlert[];
}

export interface FailureRecord {
  id: string;
  source: 'alert' | 'trace';
  category: string;
  message: string;
  event?: string | null;
  is_resolved?: boolean;
  created_at: string;
}

/** Junta alerts + traces de erro/aviso para a tabela de falhas no Agent Details. */
export async function getAgentFailures(
  agentId: string,
  perSourceLimit = 200,
): Promise<FailureRecord[]> {
  const [alertsRes, tracesRes] = await Promise.all([
    supabaseExternal
      .from('alerts')
      .select('id, severity, title, message, is_resolved, created_at')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
      .limit(perSourceLimit),
    supabaseExternal
      .from('agent_traces')
      .select('id, level, event, metadata, created_at')
      .eq('agent_id', agentId)
      .in('level', ['error', 'critical', 'warning'])
      .order('created_at', { ascending: false })
      .limit(perSourceLimit),
  ]);

  // Uma das fontes falhando, a lista ficaria incompleta e a tela diria "nenhuma falha".
  if (alertsRes.error) {
    logger.error('Failed to fetch failure alerts', { agentId, error: alertsRes.error.message });
    throw alertsRes.error;
  }
  if (tracesRes.error) {
    logger.error('Failed to fetch failure traces', { agentId, error: tracesRes.error.message });
    throw tracesRes.error;
  }

  const fromAlerts: FailureRecord[] = (alertsRes.data ?? []).map((a) => ({
    id: `alert-${a.id}`,
    source: 'alert' as const,
    category: a.severity ?? 'info',
    message: a.message ?? a.title ?? '(sem mensagem)',
    is_resolved: a.is_resolved ?? false,
    created_at: a.created_at ?? new Date().toISOString(),
  }));

  const fromTraces: FailureRecord[] = (tracesRes.data ?? []).map((t) => {
    const meta = (t.metadata ?? {}) as Record<string, unknown>;
    const errMsg =
      typeof meta.error === 'string'
        ? meta.error
        : typeof meta.message === 'string'
          ? meta.message
          : null;
    return {
      id: `trace-${t.id}`,
      source: 'trace' as const,
      category: t.level ?? 'error',
      message: errMsg ?? t.event ?? '(sem mensagem)',
      event: t.event,
      created_at: t.created_at ?? new Date().toISOString(),
    };
  });

  return [...fromAlerts, ...fromTraces].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

/**
 * Workspace do agente, para as linhas filhas nascerem no mesmo inquilino dele.
 * `null` = agente sem workspace ou não visível para quem pergunta.
 */
export async function getAgentWorkspaceId(agentId: string): Promise<string | null> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('workspace_id')
    .eq('id', agentId)
    .maybeSingle();
  if (error) {
    logger.error('Failed to fetch agent workspace', { agentId, error: error.message });
    throw error;
  }
  return data?.workspace_id ?? null;
}

export interface CreateAgentVersionInput {
  agentId: string;
  model: string | null;
  persona: string | null;
  mission: string | null;
  name?: string | null;
  config: Record<string, unknown>;
  change_summary: string;
}

/**
 * Creates a new agent_versions row using max(version)+1 and bumps the
 * agent's `version` column to keep them in sync.
 */
export async function createAgentVersion(input: CreateAgentVersionInput): Promise<AgentVersion> {
  const { data: latest, error: latestErr } = await supabaseExternal
    .from('agent_versions')
    .select('version')
    .eq('agent_id', input.agentId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestErr) {
    logger.error('Failed to fetch latest version', {
      agentId: input.agentId,
      error: latestErr.message,
    });
    throw latestErr;
  }
  const nextVersion = (latest?.version ?? 0) + 1;
  const carimbo = await carimboDoInquilino(await getAgentWorkspaceId(input.agentId));

  const { data, error } = await supabaseExternal
    .from('agent_versions')
    .insert({
      ...carimbo,
      agent_id: input.agentId,
      version: nextVersion,
      model: input.model,
      persona: input.persona,
      mission: input.mission,
      name: input.name ?? null,
      config: input.config as Json,
      change_summary: input.change_summary,
    })
    .select('*')
    .single();
  if (error) {
    logger.error('Failed to create agent version', { error: error.message });
    throw error;
  }

  // Sync the agent row so detail/list views show the new version
  const { error: syncErr } = await supabaseExternal
    .from('agents')
    .update({
      version: nextVersion,
      model: input.model,
      persona: input.persona,
      mission: input.mission,
      config: input.config as Json,
    })
    .eq('id', input.agentId);
  if (syncErr) {
    logger.error('Failed to sync agent after version create', { error: syncErr.message });
  }

  return data as unknown as AgentVersion;
}

export interface RestoreOptions {
  copyPrompt?: boolean;
  copyTools?: boolean;
  copyModel?: boolean;
  /** Override do change_summary; quando vazio/undefined usa o auto-gerado. */
  customSummary?: string;
  /**
   * Overrides aplicados POR CIMA do estado pós-merge — usados pelas correções
   * rápidas das validações (ex.: "redefinir temperature para 1", "trocar
   * modelo para gpt-5", "remover reasoning"). Cada chave que estiver presente
   * sobrescreve o valor que viria da `sourceVersion`.
   *
   * NÃO altera a lógica de qual grupo é copiado — apenas patcheia o resultado
   * antes de gravar a nova versão. Mantém a auditabilidade: as overrides
   * ficam registradas em `restore_metadata.config_overrides` /
   * `restore_metadata.model_override`.
   */
  configOverrides?: Partial<{
    temperature: number | null;
    max_tokens: number | null;
    reasoning: string | null;
    tools: Record<string, unknown>[] | null;
  }>;
  modelOverride?: string | null;
}

/**
 * Restores by creating a NEW version (v{N+1}) that copies the chosen parts
 * from `sourceVersion` over `currentVersion`. Preserves auditability — never
 * overwrites or deletes history. The changelog records exactly what was restored.
 */
export async function restoreAgentVersion(
  agentId: string,
  sourceVersion: AgentVersion,
  currentVersion?: AgentVersion | null,
  options: RestoreOptions = { copyPrompt: true, copyTools: true, copyModel: true },
): Promise<AgentVersion> {
  const base = currentVersion ?? sourceVersion;
  const baseConfig = (base.config ?? {}) as Record<string, unknown>;
  const srcConfig = (sourceVersion.config ?? {}) as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...baseConfig };

  let model = base.model;
  let persona = base.persona;
  let mission = base.mission;

  const parts: string[] = [];

  if (options.copyPrompt) {
    mission = sourceVersion.mission;
    if ('system_prompt' in srcConfig) merged.system_prompt = srcConfig.system_prompt;
    if ('prompt' in srcConfig) merged.prompt = srcConfig.prompt;
    parts.push('prompt');
  }
  if (options.copyTools) {
    if ('tools' in srcConfig) merged.tools = srcConfig.tools;
    parts.push('ferramentas');
  }
  if (options.copyModel) {
    model = sourceVersion.model;
    persona = sourceVersion.persona;
    if ('temperature' in srcConfig) merged.temperature = srcConfig.temperature;
    if ('max_tokens' in srcConfig) merged.max_tokens = srcConfig.max_tokens;
    if ('reasoning' in srcConfig) merged.reasoning = srcConfig.reasoning;
    parts.push('modelo');
  }

  const autoSummary =
    parts.length > 0
      ? `Restaurado de v${sourceVersion.version} (${parts.join(' + ')})`
      : `Restaurado de v${sourceVersion.version} (sem alterações)`;
  const change_summary = options.customSummary?.trim() || autoSummary;

  // Aplica overrides das correções rápidas — `null` apaga o campo,
  // `undefined`/ausente não toca em nada.
  const cfgOv = options.configOverrides ?? {};
  if ('temperature' in cfgOv) {
    if (cfgOv.temperature === null) delete merged.temperature;
    else merged.temperature = cfgOv.temperature;
  }
  if ('max_tokens' in cfgOv) {
    if (cfgOv.max_tokens === null) delete merged.max_tokens;
    else merged.max_tokens = cfgOv.max_tokens;
  }
  if ('reasoning' in cfgOv) {
    if (cfgOv.reasoning === null) delete merged.reasoning;
    else merged.reasoning = cfgOv.reasoning;
  }
  if ('tools' in cfgOv) {
    if (cfgOv.tools === null) delete merged.tools;
    else merged.tools = cfgOv.tools;
  }
  if (options.modelOverride !== undefined) {
    model = options.modelOverride;
  }

  // Marca a nova versão como produto de um restore — usado pelo histórico de
  // restaurações na página de detalhes (não requer tabela extra).
  merged.restore_metadata = {
    restored_from_version: sourceVersion.version,
    restored_from_version_id: sourceVersion.id,
    restored_at: new Date().toISOString(),
    options: {
      copyPrompt: !!options.copyPrompt,
      copyTools: !!options.copyTools,
      copyModel: !!options.copyModel,
    },
    custom_summary: options.customSummary?.trim() || null,
    config_overrides: Object.keys(cfgOv).length > 0 ? cfgOv : null,
    model_override: options.modelOverride !== undefined ? options.modelOverride : null,
  };

  return createAgentVersion({
    agentId,
    model,
    persona,
    mission,
    config: merged,
    change_summary,
  });
}

/**
 * Version history for a specific agent (latest N).
 */
export async function getAgentVersions(agentId: string, limit = 20): Promise<AgentVersion[]> {
  const { data, error } = await supabaseExternal
    .from('agent_versions')
    .select('*')
    .eq('agent_id', agentId)
    .order('version', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('Failed to fetch agent versions', { agentId, error: error.message });
    throw error;
  }
  return (data ?? []) as unknown as AgentVersion[];
}

/** Lightweight (id, name) summaries — used by selectors and orchestration UIs. */
export interface AgentSummary {
  id: string;
  name: string;
}

export async function listAgentSummaries(
  limit?: number,
  offset = 0,
): Promise<{ agents: AgentSummary[]; total: number }> {
  const query = supabaseExternal
    .from('agents')
    .select('id, name', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(offset, offset + (limit || 50) - 1);

  const { data, error, count } = await query;
  if (error) {
    logger.error('Failed to list agent summaries', { error: error.message });
    throw error;
  }
  return {
    agents: (data ?? []) as AgentSummary[],
    total: count ?? 0,
  };
}

/**
 * Soft delete: arquiva em vez de apagar. `'archived'` NAO esta em constraint
 * nenhuma — medido em producao, `agents` nao tem CHECK em `status` (so a PK e as
 * FKs); a lista `draft, testing, production, archived, deprecated` existe apenas
 * no DDL do repositorio. Como o `UPDATE` nao confere linha afetada, um `id`
 * inexistente "funciona" em silencio; aqui isso e detectado e virado erro.
 *
 * Espelha `deleteAgent` de `src/stores/agentBuilderStore.ts` (etapa 193).
 */
export async function archiveAgent(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .update({ status: 'archived' as const })
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('Failed to archive agent', { error: error.message, agentId: id });
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error('Agente não encontrado ou sem permissão para arquivar');
  }
}
