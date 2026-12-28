/**
 * syntheticService — synthetic monitoring CRUD + summary.
 */
import { supabase } from "@/integrations/supabase/client";
import { supabaseExternal } from "@/integrations/supabase/externalClient";

/**
 * Página padrão das listagens de GRC/resiliência. São tabelas de registro
 * operacional (dezenas a centenas de linhas) abertas numa tabela de tela; o teto
 * existe para nenhuma delas varrer a tabela quando o registro crescer.
 */
const GRC_PAGE_SIZE = 50;


export type SyntheticTarget = "llm-gateway" | "agent-workflow-runner" | "health";

export interface SyntheticCheck {
  id: string;
  workspace_id: string;
  name: string;
  target: SyntheticTarget;
  interval_minutes: number;
  expected_status_max_ms: number;
  enabled: boolean;
  last_run_at: string | null;
  consecutive_failures: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface SyntheticResult {
  id: string;
  check_id: string;
  ran_at: string;
  success: boolean;
  latency_ms: number | null;
  status_code: number | null;
  error_message: string | null;
}

export interface SyntheticSummary {
  window_hours: number;
  total_runs: number;
  success_count: number;
  uptime_pct: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  recent: Array<{ ran_at: string; success: boolean; latency_ms: number | null }>;
}

export async function listSyntheticChecks(workspaceId: string): Promise<SyntheticCheck[]> {
  const { data, error } = await supabaseExternal
    .from("synthetic_checks")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(GRC_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []) as SyntheticCheck[];
}

export async function createSyntheticCheck(input: {
  workspace_id: string;
  name: string;
  target: SyntheticTarget;
  interval_minutes: number;
  expected_status_max_ms: number;
}): Promise<SyntheticCheck> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) throw new Error("not authenticated");

  if (input.interval_minutes < 1 || input.interval_minutes > 60) {
    throw new Error("interval must be between 1 and 60 minutes");
  }
  if (input.expected_status_max_ms < 100 || input.expected_status_max_ms > 30000) {
    throw new Error("threshold must be between 100ms and 30000ms");
  }

  const { data, error } = await supabaseExternal
    .from("synthetic_checks")
    .insert({ ...input, user_id: uid, created_by: uid })
    .select()
    .single();
  if (error) throw error;
  return data as SyntheticCheck;
}

export async function toggleSyntheticCheck(id: string, enabled: boolean): Promise<void> {
  const { data, error } = await supabaseExternal
    .from("synthetic_checks")
    .update({ enabled })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("O check não foi alterado: sem permissão ou já removido.");
}

export async function deleteSyntheticCheck(id: string): Promise<void> {
  const { data, error } = await supabaseExternal
    .from("synthetic_checks")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("O check não foi removido: sem permissão ou já removido.");
}

export async function getSyntheticSummary(checkId: string, windowHours = 24): Promise<SyntheticSummary> {
  const { data, error } = await supabaseExternal.rpc("get_synthetic_summary", {
    p_check_id: checkId,
    p_window_hours: windowHours,
  });
  if (error) throw error;
  return data as unknown as SyntheticSummary;
}

export interface SyntheticRunResult {
  success: boolean;
  latency_ms: number;
}

/** Roda o check agora e devolve o que a sonda mediu. Sem resultado deste check, nada rodou: é erro. */
export async function runSyntheticCheckNow(checkId: string): Promise<SyntheticRunResult> {
  const { data, error } = await supabaseExternal.functions.invoke("synthetic-runner", {
    body: { check_id: checkId },
  });
  if (error) throw error;
  const results = (data as { results?: Array<SyntheticRunResult & { check_id: string }> } | null)
    ?.results;
  const resultado = results?.find((r) => r.check_id === checkId);
  if (!resultado) throw new Error("O check não foi executado.");
  return { success: resultado.success, latency_ms: resultado.latency_ms };
}
