import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { toast } from 'sonner';

export interface EvalItem {
  input: string;
  expected_output: string;
  criteria?: string[];
}

export interface EvalDataset {
  id: string;
  workspace_id: string;
  agent_id: string | null;
  name: string;
  description: string;
  items: EvalItem[];
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface EvalRun {
  id: string;
  workspace_id: string;
  dataset_id: string;
  agent_id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  total_items: number;
  passed: number;
  failed: number;
  avg_score: number;
  avg_latency_ms: number;
  total_cost_usd: number;
  model: string | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_by: string;
  created_at: string;
}

export interface EvalResult {
  id: string;
  run_id: string;
  item_index: number;
  input: string;
  expected: string | null;
  actual: string | null;
  passed: boolean;
  score: number;
  latency_ms: number;
  cost_usd: number;
  judge_reasoning: string | null;
  error: string | null;
  created_at: string;
}

export function useEvalDatasets(agentId?: string) {
  return useQuery({
    queryKey: ['eval-datasets', agentId],
    queryFn: async () => {
      let q = supabaseExternal.from('agent_eval_datasets').select('*').order('created_at', { ascending: false });
      if (agentId) q = q.or(`agent_id.eq.${agentId},agent_id.is.null`);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as EvalDataset[];
    },
  });
}

/** Quem foi disparada há mais tempo que isto e segue "executando" parou no caminho: não adianta reler. */
const ESPERA_MAXIMA_MS = 30 * 60_000;

export function execucaoEmAndamento(run: Pick<EvalRun, 'status' | 'created_at'> | undefined): boolean {
  if (!run || (run.status !== 'queued' && run.status !== 'running')) return false;
  return Date.now() - new Date(run.created_at).getTime() < ESPERA_MAXIMA_MS;
}

export function useEvalRuns(agentId?: string) {
  return useQuery({
    refetchInterval: (query) => (query.state.data?.some(execucaoEmAndamento) ? 5_000 : false),
    queryKey: ['eval-runs', agentId],
    queryFn: async () => {
      let q = supabaseExternal.from('agent_eval_runs').select('*').order('created_at', { ascending: false });
      if (agentId) q = q.eq('agent_id', agentId);
      const { data, error } = await q.limit(50);
      if (error) throw error;
      return (data ?? []) as unknown as EvalRun[];
    },
  });
}

export function useEvalResults(runId: string | null, emAndamento = false) {
  return useQuery({
    // A chave muda quando a execução termina: a última leitura pega os itens que faltavam.
    queryKey: ['eval-results', runId, emAndamento],
    refetchInterval: emAndamento ? 5_000 : false,
    queryFn: async () => {
      if (!runId) return [];
      const { data, error } = await supabaseExternal
        .from('agent_eval_results')
        .select('*')
        .eq('run_id', runId)
        .order('item_index', { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as EvalResult[];
    },
    enabled: !!runId,
  });
}

export function useCreateEvalDataset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { workspace_id: string; agent_id?: string; name: string; description?: string; items: EvalItem[] }) => {
      const user = (await supabaseExternal.auth.getUser()).data.user;
      if (!user) throw new Error('Não autenticado');
      const { data, error } = await supabaseExternal
        .from('agent_eval_datasets')
        .insert({
          workspace_id: input.workspace_id,
          agent_id: input.agent_id ?? null,
          name: input.name,
          description: input.description ?? '',
          items: input.items as never,
          created_by: user.id,
          user_id: user.id,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eval-datasets'] });
      toast.success('Dataset criado');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteEvalDataset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // A RLS filtra a linha alheia sem devolver erro: zero linhas = nada apagado.
      const { data, error } = await supabaseExternal
        .from('agent_eval_datasets')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Você não tem permissão para excluir este dataset');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eval-datasets'] });
      toast.success('Dataset removido');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useRunEval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { dataset_id: string; agent_id: string }) => {
      const { data, error } = await supabaseExternal.functions.invoke('agent-eval-runner', {
        body: input,
      });
      if (error) throw error;
      return data as { run_id: string };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['eval-runs'] });
      toast.success('Avaliação iniciada');
    },
    onError: (e: Error) => toast.error(`Erro: ${e.message}`),
  });
}
