import { supabaseExternal } from '@/integrations/supabase/externalClient';
/**
 * Nexus Agents Studio — Oracle Service
 * Multi-LLM Council queries, history, and analytics.
 */

import { supabase } from '@/integrations/supabase/client';

export interface OracleQuery {
  id: string;
  query: string;
  mode: string;
  preset_name: string;
  result: Record<string, unknown>;
  total_cost: number;
  total_tokens: number;
  latency_ms: number;
  consensus_score: number;
  models_used: string[];
  created_at: string;
}

export async function queryOracle(params: {
  query: string;
  /** Contrato da `oracle-council`: de 2 a 10 membros. */
  members: Array<{ model: string; persona?: string }>;
  mode?: 'council' | 'researcher' | 'validator' | 'executor' | 'advisor';
  chairman_model?: string;
  preset_id?: string;
}): Promise<Record<string, unknown>> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const { data: { session } } = await supabase.auth.getSession();

  if (!session?.access_token) throw new Error('Not authenticated');

  const resp = await fetch(`${supabaseUrl}/functions/v1/oracle-council`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
      'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(params),
  });

  if (!resp.ok) {
    const err = await resp.json();
    throw new Error((err as Record<string, string>).error || 'Oracle query failed');
  }

  return resp.json();
}

export async function getOracleHistory(limit = 20): Promise<OracleQuery[]> {
  const { data, error } = await supabaseExternal
    .from('oracle_history')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as unknown as OracleQuery[];
}

/** Totais de todas as sessões que o usuário enxerga (não só da página da tela). */
export async function getOracleStats() {
  const records: Array<{
    total_cost_usd: number | null;
    total_tokens: number | null;
    total_latency_ms: number | null;
  }> = [];
  // O PostgREST corta cada resposta em 1000 linhas sem avisar.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseExternal
      .from('oracle_history')
      .select('total_cost_usd, total_tokens, total_latency_ms')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + 999);
    if (error) throw error;
    records.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }

  return {
    totalQueries: records.length,
    totalCost: records.reduce((s, r) => s + Number(r.total_cost_usd || 0), 0),
    totalTokens: records.reduce((s, r) => s + Number(r.total_tokens || 0), 0),
    avgLatency: records.length > 0
      ? records.reduce((s, r) => s + Number(r.total_latency_ms || 0), 0) / records.length
      : 0,
  };
}
