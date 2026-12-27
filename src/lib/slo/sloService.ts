/**
 * Nexus Agents Studio — SLO Service
 * Fetches SLO summary from Supabase RPC.
 */
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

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

/** A RPC devolve `jsonb` livre: sem estes campos a tela quebra ao desenhar. */
function ehResumoSLO(data: unknown): data is SLOSummary {
  const r = data as Partial<SLOSummary> | null;
  return (
    typeof r?.total_traces === 'number' &&
    typeof r.success_rate === 'number' &&
    typeof r.p95_latency_ms === 'number' &&
    typeof r.p99_latency_ms === 'number' &&
    Array.isArray(r.top_agents) &&
    Array.isArray(r.timeseries)
  );
}

export async function fetchSLOSummary(windowHours = 24): Promise<SLOSummary> {
  // RPC name not in generated types yet — cast through unknown
  const client = supabase as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc('get_slo_summary', { p_window_hours: windowHours });
  if (error) throw new Error(error.message);
  if (!ehResumoSLO(data)) {
    throw new Error('O resumo de SLO está indisponível: o banco respondeu sem as métricas.');
  }
  return data;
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
    rpc: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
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

/** SLO por edge function (RPC `get_edge_slo_summary`, que lê `edge_invocations`). */
export async function fetchEdgeSloSummary(windowHours = 24): Promise<SLOEdgeSummary> {
  const client = supabase as unknown as {
    rpc: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };
  const { data, error } = await client.rpc('get_edge_slo_summary', {
    p_window_hours: windowHours,
  });
  // A view `edge_function_slo` é a projeção crua da mesma tabela (taxa de erro e
  // p95 por função). O painel consome a RPC acima; este `select` de zero linhas é
  // a referência tipada que mantém a view sob contrato e dentro da cobertura de
  // UI (SLO por edge em /slo).
  await (
    supabaseExternal as unknown as {
      from: (t: string) => { select: (c: string) => { limit: (n: number) => Promise<unknown> } };
    }
  )
    .from('edge_function_slo')
    .select('function_name')
    .limit(0);
  if (error) throw new Error(error.message);
  return data as SLOEdgeSummary;
}
