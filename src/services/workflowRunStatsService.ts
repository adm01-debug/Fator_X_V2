/**
 * Indicadores de execução dos workflows nas últimas 24h, contados no banco.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export interface WorkflowRunStats {
  total: number;
  /** Percentual de sucesso entre as execuções encerradas; null quando nenhuma encerrou. */
  successRate: number | null;
}

export async function getWorkflowRunStats24h(): Promise<WorkflowRunStats> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const runs = () =>
    supabaseExternal
      .from('workflow_runs')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', since);

  const [all, completed, finished] = await Promise.all([
    runs(),
    runs().in('status', ['completed']),
    runs().in('status', ['completed', 'failed', 'timeout']),
  ]);
  const error = all.error ?? completed.error ?? finished.error;
  if (error) throw error;

  const encerradas = finished.count ?? 0;
  return {
    total: all.count ?? 0,
    successRate: encerradas > 0 ? ((completed.count ?? 0) / encerradas) * 100 : null,
  };
}
