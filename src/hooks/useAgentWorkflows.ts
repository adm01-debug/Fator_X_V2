import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { toast } from 'sonner';
import type { DbRow } from '@/types/dbRow';

export interface WorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
}

export interface AgentWorkflow {
  id: string;
  agent_id: string | null;
  workspace_id: string;
  name: string;
  description: string | null;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  status: string;
  created_at: string;
  updated_at: string;
}

export interface WorkflowRun {
  id: string;
  workflow_id: string;
  status: string;
  input: unknown;
  output: unknown;
  trace: DbRow[];
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

export function useAgentWorkflows(agentId?: string) {
  const qc = useQueryClient();

  const workflows = useQuery({
    queryKey: ['agent_workflows', agentId],
    enabled: !!agentId,
    queryFn: async () => {
      const { data, error } = await supabaseExternal
        .from('agent_workflows')
        .select('*')
        .eq('agent_id', agentId!)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return (data || []) as unknown as AgentWorkflow[];
    },
  });

  const createWorkflow = useMutation({
    mutationFn: async (input: {
      name: string;
      description?: string;
      workspace_id: string;
      nodes?: DbRow[];
      edges?: DbRow[];
    }) => {
      const { data: u } = await supabaseExternal.auth.getUser();
      if (!u.user) throw new Error('Não autenticado');
      const { data, error } = await supabaseExternal
        .from('agent_workflows')
        .insert({
          agent_id: agentId,
          workspace_id: input.workspace_id,
          name: input.name,
          description: input.description,
          nodes: (input.nodes ?? []) as never,
          edges: (input.edges ?? []) as never,
          created_by: u.user.id,
          user_id: u.user.id,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agent_workflows', agentId] });
      toast.success('Workflow criado');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateWorkflow = useMutation({
    mutationFn: async (input: {
      id: string;
      nodes?: DbRow[];
      edges?: DbRow[];
      name?: string;
      description?: string;
      status?: string;
    }) => {
      const { id, ...patch } = input;
      // A RLS filtra a linha alheia sem devolver erro: zero linhas = nada gravado.
      const { data, error } = await supabaseExternal
        .from('agent_workflows')
        .update(patch as never)
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Você não tem permissão para alterar este workflow');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agent_workflows', agentId] });
      toast.success('Workflow salvo');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteWorkflow = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabaseExternal
        .from('agent_workflows')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Você não tem permissão para remover este workflow');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agent_workflows', agentId] });
      toast.success('Workflow removido');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return { workflows, createWorkflow, updateWorkflow, deleteWorkflow };
}

export function useWorkflowRuns(workflowId?: string) {
  return useQuery({
    queryKey: ['workflow_runs', workflowId],
    enabled: !!workflowId,
    queryFn: async () => {
      const { data, error } = await supabaseExternal
        .from('agent_workflow_runs')
        .select('*')
        .eq('workflow_id', workflowId!)
        .order('started_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as unknown as WorkflowRun[];
    },
  });
}

export async function runWorkflow(workflowId: string, input: DbRow) {
  const { data, error } = await supabaseExternal.functions.invoke('agent-workflow-runner', {
    body: { workflow_id: workflowId, input },
  });
  if (error) {
    // Quando um nó falha o runner responde erro com o motivo no corpo.
    const corpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(corpo?.error ?? error.message);
  }
  return data;
}
