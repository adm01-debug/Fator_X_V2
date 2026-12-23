/**
 * Nexus Agents Studio — SLO Service
 * Fetches SLO summary from Supabase RPC.
 */
import { supabase } from '@/integrations/supabase/client';

// Reexporta os modos de falha puros: quem consome a serie temporal do SLO
// precisa classificar o bucket junto com ela.
export * from './failureModes';

export interface SLOTopAgent {
  agent_id: string;
  agent_name: string;
  traces: number;
  errors: number;
  /** Errors emitted as `tool.call` events. */
  tool_errors?: number;
  /** All other errors. */
  non_tool_errors?: number;
  success_rate: number | null;
  p95_ms: number;
}

export interface SLOTimeseriesPoint {
  bucket_hour: string;
  total: number;
  errors: number;
  /** Errors from `tool.call` traces in this bucket. */
  tool_errors?: number;
  /** All other errors in this bucket. */
  non_tool_errors?: number;
  p50_ms: number;
  p95_ms: number;
  /** Latency percentiles excluding `tool.call` traces (for the toggle). */
  p50_ms_no_tools?: number;
  p95_ms_no_tools?: number;
}

export interface SLOSummary {
  window_hours: number;
  since: string;
  total_traces: number;
  error_count: number;
  /** Errors with `event = 'tool.call'`. */
  tool_error_count?: number;
  /** All other errors. */
  non_tool_error_count?: number;
  success_rate: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  p99_latency_ms: number;
  total_cost_usd: number;
  total_tokens: number;
  top_agents: SLOTopAgent[];
  timeseries: SLOTimeseriesPoint[];
}

export async function fetchSLOSummary(windowHours = 24): Promise<SLOSummary> {
  // RPC name not in generated types yet — cast through unknown
  const client = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc('get_slo_summary', { p_window_hours: windowHours });
  if (error) throw new Error(error.message);
  return data as SLOSummary;
}

export interface SLOToolBreakdown {
  tool_name: string;
  chamadas: number;
  falhas: number;
  taxa_erro_pct: number;
  p95_ms: number;
}

export interface SLOToolBucket {
  bucket_hour: string;
  chamadas: number;
  falhas: number;
}

export interface SLOToolFailureSummary {
  window_hours: number;
  since: string;
  chamadas: number;
  falhas: number;
  taxa_erro_pct: number;
  por_ferramenta: SLOToolBreakdown[];
  timeseries: SLOToolBucket[];
  /** `false` quando nenhuma `tool.call` foi instrumentada na janela. */
  disponivel: boolean;
}

/** Falhas por ferramenta (`agent_traces` com `event = 'tool.call'`). */
export async function fetchToolFailureSummary(windowHours = 24): Promise<SLOToolFailureSummary> {
  const client = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc('get_tool_failure_summary', {
    p_window_hours: windowHours,
  });
  if (error) throw new Error(error.message);
  return data as SLOToolFailureSummary;
}

export interface SLOEdgeBreakdown {
  function_name: string;
  invocacoes: number;
  falhas: number;
  taxa_erro_pct: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  ultima_invocacao: string | null;
}

export interface SLOEdgeSummary {
  window_hours: number;
  since: string;
  invocacoes: number;
  falhas: number;
  taxa_erro_pct: number;
  por_funcao: SLOEdgeBreakdown[];
  /** `false` quando nenhuma invocacao instrumentada caiu na janela. */
  disponivel: boolean;
}

/** SLO por edge function (`edge_invocations`). */
export async function fetchEdgeSloSummary(windowHours = 24): Promise<SLOEdgeSummary> {
  const client = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc('get_edge_slo_summary', {
    p_window_hours: windowHours,
  });
  if (error) throw new Error(error.message);
  return data as SLOEdgeSummary;
}
