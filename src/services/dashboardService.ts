/**
 * Nexus Agents Studio — Dashboard Service
 * Aggregates queries used by the main dashboard.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { buscarEmPaginas } from '@/services/buscarEmPaginas';

export interface AgentSummary {
  id: string;
  name: string;
  mission: string | null;
  avatar_emoji: string | null;
  status: string;
  model: string | null;
  tags: string[] | null;
  version: number | null;
  updated_at: string;
}

export interface UsageRecord {
  date: string;
  total_cost_usd: number | null;
  requests: number | null;
  avg_latency_ms: number | null;
  tokens_input: number | null;
  tokens_output: number | null;
}

/**
 * Lists agents for the dashboard view (most recently updated first).
 */
export async function listAgentsForDashboard(): Promise<AgentSummary[]> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('id, name, mission, avatar_emoji, status, model, tags, version, updated_at')
    .order('updated_at', { ascending: false });
  // Sobe: lista vazia faz a tela convidar a "Criar Primeiro Agente".
  if (error) {
    logger.error('Failed to list dashboard agents', { error: error.message });
    throw error;
  }
  return (data ?? []) as AgentSummary[];
}

/**
 * Returns usage records for the last N days.
 */
export async function getUsageInRange(days: number): Promise<UsageRecord[]> {
  const fromDate = new Date();
  fromDate.setDate(fromDate.getDate() - days);
  try {
    const { linhas } = await buscarEmPaginas((inicio, fim) =>
      supabaseExternal
        .from('agent_usage')
        .select('*')
        .gte('date', fromDate.toISOString().split('T')[0])
        .order('id', { ascending: true })
        .range(inicio, fim),
    );
    return linhas as UsageRecord[];
  } catch (error) {
    logger.error('Failed to fetch usage range', { days, error: (error as { message?: string })?.message });
    throw error;
  }
}

/**
 * Uso entre duas datas (`yyyy-MM-dd`, inclusive). Serve ao "vs anterior" dos gráficos.
 */
export async function getUsageBetween(de: string, ate: string): Promise<UsageRecord[]> {
  const { linhas } = await buscarEmPaginas((inicio, fim) =>
    supabaseExternal
      .from('agent_usage')
      .select('date, total_cost_usd, requests, avg_latency_ms, tokens_input, tokens_output')
      .gte('date', de)
      .lte('date', ate)
      .order('id', { ascending: true })
      .range(inicio, fim),
  );
  return linhas;
}

/**
 * Subscribes to realtime alert changes. Returns an unsubscribe fn.
 */
export function subscribeToAlerts(onChange: () => void): () => void {
  const channel = supabaseExternal
    .channel('dashboard-alerts')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, () => {
      onChange();
    })
    .subscribe();
  return () => {
    supabaseExternal.removeChannel(channel);
  };
}

/**
 * Recent unresolved alerts for the dashboard banner.
 */
export async function getUnresolvedAlerts(limit = 5) {
  const { data, error } = await supabaseExternal
    .from('alerts')
    .select('id, title, severity, created_at, is_resolved')
    .eq('is_resolved', false)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('Failed to fetch unresolved alerts', { error: error.message });
    throw error;
  }
  return data ?? [];
}

/** Total de alertas em aberto: a lista do banner traz só os mais recentes. */
export async function countUnresolvedAlerts(): Promise<number> {
  const { count, error } = await supabaseExternal
    .from('alerts')
    .select('id', { count: 'exact', head: true })
    .eq('is_resolved', false);
  if (error) {
    logger.error('Failed to count unresolved alerts', { error: error.message });
    throw error;
  }
  return count ?? 0;
}

/** Quantos traces houve no período e quantos deles são erro. */
export async function countTraceErrors(horas = 24): Promise<{ total: number; erros: number }> {
  const desde = new Date(Date.now() - horas * 3_600_000).toISOString();
  const contar = () =>
    supabaseExternal
      .from('agent_traces')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', desde);
  const [total, erros] = await Promise.all([contar(), contar().in('level', ['error', 'critical'])]);
  const falha = total.error ?? erros.error;
  if (falha) {
    logger.error('Failed to count traces', { error: falha.message });
    throw falha;
  }
  return { total: total.count ?? 0, erros: erros.count ?? 0 };
}

/**
 * Recent traces for the dashboard activity feed.
 */
export interface DashboardTrace {
  id: string;
  event: string;
  level: string | null;
  latency_ms: number | null;
  created_at: string;
}

export async function getRecentDashboardTraces(limit = 5): Promise<DashboardTrace[]> {
  const { data, error } = await supabaseExternal
    .from('agent_traces')
    .select('id, event, level, latency_ms, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('Failed to fetch recent traces', { error: error.message });
    throw error;
  }
  return (data ?? []).map((t: { event?: string | null; [key: string]: unknown }) => ({
    ...t,
    event: t.event || 'agent.execution',
  })) as DashboardTrace[];
}
