/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — useTracesData Hook
 * ═══════════════════════════════════════════════════════════════
 * Fetches real execution traces from Supabase.
 * Replaces MOCK_TRACES in ObservabilityModule.
 */

import { useState, useEffect } from 'react';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { mapAgentTrace, mapTraceEvent } from '@/lib/tracing/traceEventMapper';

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
        // Com duas fontes a paginação é feita depois de juntar: lê do início até o fim da página.
        let query = supabaseExternal
          .from('trace_events')
          .select('*', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(agentId ? 0 : offset, offset + limit - 1);

        if (agentId) {
          // Filter by agent_id inside JSONB data column
          query = query.filter('data->>agent_id', 'eq', agentId);
        }

        const { data, error, count } = await query;

        if (error) throw error;

        // O que roda no servidor (gateway, runtimes) só tem o agente em `agent_traces`.
        const server = agentId
          ? await supabaseExternal
              .from('agent_traces')
              .select('*', { count: 'exact' })
              .eq('agent_id', agentId)
              .neq('event', 'tool.call')
              .order('created_at', { ascending: false })
              .range(0, offset + limit - 1)
          : null;
        if (server?.error) throw server.error;

        // trace_events so tem id/session_trace_id/event_type/data/created_at: os
        // campos do trace vivem dentro de `data` (shape gravado por
        // exportToSupabase). O mapper concentra essa traducao e tem teste proprio.
        const events = (data ?? []).map((row: Record<string, unknown>) => mapTraceEvent(row));
        const traces: ExecutionTrace[] = server
          ? [
              ...events,
              ...(server.data ?? []).map((row: Record<string, unknown>) => mapAgentTrace(row)),
            ]
              .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
              .slice(offset, offset + limit)
          : events;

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
            total: (count ?? 0) + (server?.count ?? 0) || traces.length,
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
