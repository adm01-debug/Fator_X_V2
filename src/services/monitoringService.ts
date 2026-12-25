/**
 * Nexus Agents Studio — Monitoring Service
 * Traces, metrics, alerts, sessions, and observability data.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import { resolveWorkspaceIdAtual } from '@/hooks/useCurrentWorkspace';
import { logger } from '@/lib/logger';

// ═══ Agent Traces ═══

export async function getAgentTraces(options: { agentId?: string; limit?: number }) {
  const { agentId, limit = 50 } = options;
  let query = supabaseExternal
    .from('agent_traces')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (agentId && agentId !== 'all') query = query.eq('agent_id', agentId);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

// ═══ Sessions ═══

export async function getSessions(options: { agentId?: string; limit?: number }) {
  const { agentId, limit = 50 } = options;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  let query = supabaseExternal
    .from('sessions')
    .select('*')
    .eq('user_id', user.id)
    .order('started_at', { ascending: false })
    .limit(limit);
  if (agentId && agentId !== 'all') query = query.eq('agent_id', agentId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Array<{
    id: string;
    agent_id: string | null;
    status: string;
    started_at: string;
    ended_at: string | null;
    metadata: Record<string, unknown>;
  }>;
}

export async function getSessionTraces(sessionId: string, limit = 500, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('session_traces')
    .select('*', { count: 'exact' })
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as Array<{
    id: string;
    trace_type: string;
    input: unknown;
    output: unknown;
    latency_ms: number | null;
    tokens_used: number | null;
    cost_usd: number | null;
    created_at: string;
    metadata: Record<string, unknown>;
  }>;
  return { data: rows, total: count ?? rows.length };
}

export async function getTraceEvents(traceId: string, limit = 500, offset = 0) {
  const { data, error, count } = await supabaseExternal
    .from('trace_events')
    .select('*', { count: 'exact' })
    .eq('session_trace_id', traceId)
    .order('created_at', { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as Array<{
    id: string;
    event_type: string;
    data: Record<string, unknown>;
    created_at: string;
  }>;
  return { data: rows, total: count ?? rows.length };
}

// ═══ Alerts ═══

export async function getAlerts(options: {
  severity?: string;
  acknowledged?: boolean;
  limit?: number;
}) {
  const { severity, acknowledged, limit = 50 } = options;
  let query = supabaseExternal
    .from('alerts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (severity) query = query.eq('severity', severity);
  if (acknowledged !== undefined) query = query.eq('is_resolved', acknowledged);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function resolveAlert(alertId: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('alerts')
    .update({ is_resolved: true, resolved_at: new Date().toISOString() })
    .eq('id', alertId);
  if (error) throw error;
}

// ═══ Agents list (for filter dropdown) ═══

export async function getAgentsForFilter(search?: string, limit = 50, offset = 0) {
  let query = supabaseExternal.from('agents').select('id, name', { count: 'exact' }).order('name');
  if (search) query = query.ilike('name', `%${search}%`);
  const { data, error, count } = await query.range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as Array<{ id: string; name: string | null }>;
  return { data: rows, total: count ?? rows.length };
}

// ═══ Alert Rules ═══

export async function listAlertRules(limit = 50, offset = 0) {
  // Etapa 101 do `docs/qa/04-PLANO.md` (RBAC-04): esta consulta não tinha
  // `.eq('user_id', ...)` — o workspace saía arbitrário entre TODAS as linhas de
  // `workspace_members` que a consulta enxergasse, e virava filtro de leitura na
  // linha seguinte. Agora vem do resolvedor canônico, que filtra pelo usuário
  // autenticado e ordena.
  const workspaceId = await resolveWorkspaceIdAtual();
  if (!workspaceId) return { data: [] as Array<Record<string, unknown>>, total: 0 };
  const { data, error, count } = await supabaseExternal
    .from('alert_rules')
    .select('*', { count: 'exact' })
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return { data: rows, total: count ?? rows.length };
}

export async function createAlertRule(rule: {
  name: string;
  metric: string;
  operator: string;
  threshold: number;
  severity: string;
}) {
  // Etapa 101: aqui era pior que leitura — o workspace arbitrário era GRAVADO
  // como dono da regra de alerta.
  const workspaceId = await resolveWorkspaceIdAtual();
  if (!workspaceId) throw new Error('Workspace não identificado');
  const { error } = await supabaseExternal.from('alert_rules').insert({
    workspace_id: workspaceId,
    name: rule.name,
    metric: rule.metric,
    operator: rule.operator,
    threshold: rule.threshold,
    severity: rule.severity,
  });
  if (error) throw error;
}

export async function deleteAlertRule(id: string) {
  const { error } = await supabaseExternal.from('alert_rules').delete().eq('id', id);
  if (error) throw error;
}

export async function toggleAlertRule(id: string, enabled: boolean) {
  const { error } = await supabaseExternal
    .from('alert_rules')
    .update({ is_enabled: enabled })
    .eq('id', id);
  if (error) throw error;
}

// ═══ Dashboard Metrics ═══

// O PostgREST corta a resposta no teto do servidor (1000 linhas) sem avisar:
// a soma do custo precisa ler até o fim, senão sai parcial.
async function sumUsageCostSince(since: string): Promise<number> {
  let total = 0;
  let from = 0;
  for (;;) {
    const { data, count, error } = await supabaseExternal
      .from('usage_records')
      .select('cost_usd', { count: 'exact' })
      .gte('created_at', since)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    total += rows.reduce((s, r) => s + Number(r.cost_usd || 0), 0);
    from += rows.length;
    if (rows.length === 0 || from >= (count ?? 0)) return total;
  }
}

export async function getDashboardMetrics() {
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [tracesResult, alertsResult, dailyCost] = await Promise.all([
    supabaseExternal
      .from('trace_events')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', dayAgo.toISOString()),
    supabaseExternal
      .from('alerts')
      .select('*', { count: 'exact', head: true })
      .eq('is_resolved', false),
    sumUsageCostSince(dayAgo.toISOString()),
  ]);
  if (tracesResult.error) throw tracesResult.error;
  if (alertsResult.error) throw alertsResult.error;
  return {
    executions24h: tracesResult.count || 0,
    activeAlerts: alertsResult.count || 0,
    dailyCost,
  };
}

// ═══ Trace Events ═══

export interface TraceEvent {
  id: string;
  event_type: string;
  data: Record<string, unknown>;
  created_at: string;
}

export async function getRecentTraceEvents(limit = 50): Promise<TraceEvent[]> {
  const { data, error } = await supabaseExternal
    .from('trace_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    logger.error('Failed to fetch trace events', { error: error.message });
    throw error;
  }
  return (data ?? []) as TraceEvent[];
}
