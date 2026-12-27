/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — useTracesData Hook
 * ═══════════════════════════════════════════════════════════════
 * Fetches real execution traces from Supabase.
 * Replaces MOCK_TRACES in ObservabilityModule.
 */

import { useState, useEffect } from 'react';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { mapAgentTrace, mapSessionTrace } from '@/lib/tracing/traceEventMapper';

interface ExecutionTrace {
  id: string;
  agent_id: string;
  session_id: string;
  user_input: string;
  final_output: string;
  context_retrieved: { source: string; chunk: string; score: number }[];
  memories_used: { type: string; content: string }[];
  total_tokens: number;
  total_cost: number;
  latency_ms: number;
  status: string;
  tool_calls: {
    tool: string;
    input: unknown;
    output: unknown;
    latency_ms: number;
    success: boolean;
  }[];
  guardrails_triggered: Record<string, unknown>[];
  error_details?: string;
  created_at: string;
}

interface TracesState {
  traces: ExecutionTrace[];
  loading: boolean;
  error: string | null;
  total: number;
  avgLatency: number;
  avgCost: number;
  successRate: number;
}

export function useTracesData(
  agentId?: string,
  options: { limit?: number; offset?: number } = {},
): TracesState {
  const { limit = 20, offset = 0 } = options;
  const [state, setState] = useState<TracesState>({
    traces: [],
    loading: true,
    error: null,
    total: 0,
    avgLatency: 0,
    avgCost: 0,
    successRate: 100,
  });

  useEffect(() => {
    let cancelled = false;

    async function fetchTraces() {
      try {
        // Do agente: `agent_traces` recebe toda execução dele (gateway, agent-invoke, runtimes).
        // `session_traces` repete só as chamadas do gateway que têm sessão; somar as duas duplicaria.
        const { data, error, count } = agentId
          ? await supabaseExternal
              .from('agent_traces')
              .select('*', { count: 'exact' })
              .eq('agent_id', agentId)
              .is('tool_name', null)
              .order('created_at', { ascending: false })
              .range(offset, offset + limit - 1)
          : await supabaseExternal
              .from('session_traces')
              .select('*, trace_events(data)', { count: 'exact' })
              .order('created_at', { ascending: false })
              .range(offset, offset + limit - 1);

        if (error) throw error;

        // `mapAgentTrace`/`mapSessionTrace` concentram a tradução e têm teste próprio.
        const linhas: Record<string, unknown>[] = data ?? [];
        const traces: ExecutionTrace[] = linhas.map(agentId ? mapAgentTrace : mapSessionTrace);

        const successful = traces.filter((t) => t.status === 'success');
        const avgLatency =
          traces.length > 0 ? traces.reduce((s, t) => s + t.latency_ms, 0) / traces.length : 0;
        const avgCost =
          traces.length > 0 ? traces.reduce((s, t) => s + t.total_cost, 0) / traces.length : 0;
        const successRate = traces.length > 0 ? (successful.length / traces.length) * 100 : 100;

        if (!cancelled) {
          setState({
            traces,
            loading: false,
            error: null,
            total: count || traces.length,
            avgLatency: Math.round(avgLatency),
            avgCost: Number(avgCost.toFixed(4)),
            successRate: Math.round(successRate),
          });
        }
      } catch (err) {
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err instanceof Error ? err.message : 'Failed to load traces',
          }));
        }
      }
    }

    fetchTraces();
    return () => {
      cancelled = true;
    };
  }, [agentId, limit, offset]);

  return state;
}
