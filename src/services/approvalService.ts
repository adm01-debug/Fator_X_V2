/**
 * Nexus Agents Studio — Approval Queue Service
 */
export interface PendingApproval {
  id: string;
  workflow_id: string;
  status: string;
  output: unknown;
  started_at: string | null;
  current_step: number | null;
  total_steps: number | null;
  workflows: { name: string } | null;
}
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export async function listPendingApprovals(): Promise<PendingApproval[]> {
  const { data, error } = await supabaseExternal
    .from('workflow_runs')
    .select(
      'id, workflow_id, status, output, started_at, current_step, total_steps, workflows(name)',
    )
    .eq('status', 'awaiting_approval')
    .order('started_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data as unknown as PendingApproval[]) ?? [];
}

export async function approveWorkflowRun(runId: string, workflowId: string, feedback: string) {
  const { data, error } = await supabaseExternal.functions.invoke('workflow-engine-v2', {
    body: { workflow_id: workflowId, resume_run_id: runId, input: feedback || 'Approved' },
  });
  if (error) throw error;
  // A aprovação entrou, mas um bloco seguinte falhou: não é sucesso.
  if (data?.status === 'failed') throw new Error(`Aprovado, mas o workflow falhou: ${data.error}`);
  return data;
}

export async function rejectWorkflowRun(runId: string, feedback: string) {
  const { data, error } = await supabaseExternal
    .from('workflow_runs')
    .update({
      status: 'failed',
      error: `Rejected by human: ${feedback || 'No reason provided'}`,
      completed_at: new Date().toISOString(),
    })
    .eq('id', runId)
    .select('id');
  if (error) throw error;
  if (!data?.length) {
    throw new Error('A rejeição não foi gravada: execução não encontrada ou sem permissão');
  }
}
