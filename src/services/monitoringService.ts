/**
 * Nexus Agents Studio — Monitoring Service
 * Traces, metrics, alerts, sessions, and observability data.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import { resolveWorkspaceIdAtual } from '@/hooks/useCurrentWorkspace';
import { logger } from '@/lib/logger';
import type { Tables } from '@/integrations/supabase/types';
import { carimboDoInquilino } from '@/lib/inquilino';
import { buscarEmPaginas } from '@/services/buscarEmPaginas';
import { usoDosSpans } from '@/lib/tracing/usoDosSpans';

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
  if (data?.length) return data;
  // Sem evento de agente, a lista mostra os traces das edges (`traces`), na mesma forma.
  return (await getEdgeTraces({ agentId, limit })).map((t) => ({
    id: t.id,
    agent_id: t.agent_id,
    created_at: t.created_at,
    event: t.root_name ?? 'trace',
    level: t.status === 'error' ? 'error' : 'info',
    latency_ms: duracaoMs(t.start_time, t.end_time),
    cost_usd: null,
    tokens_used: null,
    session_id: t.session_id,
    input: null,
    output: null,
    metadata: { trace_id: t.trace_id, source: t.source, span_count: t.span_count },
  }));
}

// ═══ Traces OpenTelemetry (`traces` + `spans`) ═══

async function getEdgeTraces({ agentId, limit }: { agentId?: string; limit: number }) {
  let query = supabaseExternal
    .from('traces')
    .select(
      'id, trace_id, agent_id, session_id, root_name, source, status, span_count, start_time, end_time, created_at',
    )
    // O navegador grava a outra metade da mesma execução.
    .eq('source', 'edge')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (agentId && agentId !== 'all') query = query.eq('agent_id', agentId);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

function duracaoMs(inicio: string | null, fim: string | null): number | null {
  return inicio && fim ? new Date(fim).getTime() - new Date(inicio).getTime() : null;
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
    ...(await carimboDoInquilino(workspaceId)),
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

type SpanLido = Pick<
  Tables<'spans'>,
  | 'id'
  | 'trace_id'
  | 'span_id'
  | 'parent_span_id'
  | 'name'
  | 'kind'
  | 'start_time'
  | 'end_time'
  | 'duration_ms'
  | 'status'
  | 'status_message'
  | 'attributes'
  | 'events'
>;

/**
 * Execuções recentes com a árvore de spans. Lê `traces` + `spans`, onde as edges
 * (`_shared/otel.ts`) e o navegador (`tracingExporters.ts`) gravam; `trace_events` guarda só o
 * detalhe das sessões do gateway. O navegador e a edge compartilham o `trace_id`, por isso a
 * mesma execução pode ter uma linha de cada lado e aparece uma vez só.
 */
export async function listarTraces(limit = 50): Promise<{ data: TraceEvent[]; total: number }> {
  let total = 0;
  const { linhas } = await buscarEmPaginas(async (de, ate) => {
    const pagina = await supabaseExternal
      .from('traces')
      .select(
        'id, trace_id, root_name, agent_id, session_id, workflow_id, start_time, end_time, status, created_at',
        { count: 'exact' },
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(de, ate);
    if (pagina.error) logger.error('Failed to fetch traces', { error: pagina.error.message });
    total = pagina.count ?? 0;
    return pagina;
  }, limit);
  const porTrace = new Map<string, (typeof linhas)[number]>();
  for (const t of linhas) {
    const chave = t.trace_id ?? t.id;
    const atual = porTrace.get(chave);
    // A linha que começou antes é a de fora: ela cobre a duração inteira.
    if (!atual || (t.start_time ?? '') < (atual.start_time ?? '')) porTrace.set(chave, t);
  }
  // A outra metade de uma execução (navegador ou edge) não conta como execução a mais.
  total -= linhas.length - porTrace.size;

  const ids = [...porTrace.keys()];
  const spansPorTrace = new Map<string, SpanLido[]>();
  // Em blocos: a lista de ids vai na URL, que tem tamanho máximo.
  for (let i = 0; i < ids.length; i += 100) {
    const { linhas: spans } = await buscarEmPaginas((de, ate) =>
      supabaseExternal
        .from('spans')
        .select(
          'id, trace_id, span_id, parent_span_id, name, kind, start_time, end_time, duration_ms, status, status_message, attributes, events',
        )
        .in('trace_id', ids.slice(i, i + 100))
        .order('start_time', { ascending: true })
        .order('id', { ascending: true })
        .range(de, ate),
    );
    for (const s of spans) {
      const chave = s.trace_id ?? '';
      spansPorTrace.set(chave, [...(spansPorTrace.get(chave) ?? []), s]);
    }
  }

  const data = [...porTrace].map(([traceId, t]) => {
    const doTrace = spansPorTrace.get(traceId) ?? [];
    const duracao = duracaoMs(t.start_time, t.end_time);
    const { tokens, custo } = usoDosSpans(doTrace);
    return {
      id: t.id,
      event_type: t.root_name ?? 'trace',
      created_at: t.created_at ?? t.start_time ?? '',
      data: {
        trace_id: traceId,
        agent_id: t.agent_id,
        session_id: t.session_id,
        workflow_id: t.workflow_id,
        status: t.status,
        duration_ms: duracao,
        latency_ms: duracao,
        // Sem medição, o campo fica fora e a tela mostra traço em vez de zero.
        ...(tokens > 0 ? { token_count: tokens } : {}),
        ...(custo > 0 ? { cost_usd: custo } : {}),
        spans: doTrace.map((s) => ({
          ...s,
          start_time: s.start_time ? Date.parse(s.start_time) : 0,
          end_time: s.end_time ? Date.parse(s.end_time) : null,
        })),
      },
    };
  });
  return { data, total };
}

export async function getRecentTraceEvents(limit = 50): Promise<TraceEvent[]> {
  return (await listarTraces(limit)).data;
}
