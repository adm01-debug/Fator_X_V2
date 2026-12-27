import { useState, useEffect, useCallback } from 'react';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';
import { resolveWorkspaceId } from '@/hooks/useCurrentWorkspace';
import type { CanvasNode, CanvasEdge } from '@/components/workflows/WorkflowCanvas';
import type { Json } from '@/integrations/supabase/types';
import { listWorkflowSummaries, WORKFLOW_STEPS_CAP } from '@/services/workflowsService';

interface WorkflowRecord {
  id: string;
  name: string;
  status: string | null;
  config: { nodes?: CanvasNode[]; edges?: CanvasEdge[] } | null;
  step_count: number;
  created_at: string | null;
}

export function useWorkflowPersistence() {
  const { user } = useAuth();
  // Identidade, nao o objeto: o refresh de token entrega um `user` novo com o
  // mesmo id, e o efeito remontaria (etapa 270).
  const userId = user?.id;
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchWorkflows = useCallback(async () => {
    if (!userId) return;
    setLoading(true);

    try {
      const { data } = await listWorkflowSummaries(undefined, undefined, true);
      setWorkflows(
        data.map((w) => ({
          ...w,
          config: (w.config as WorkflowRecord['config']) ?? null,
        })),
      );
      setLoadError(null);
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : String(e);
      logger.error('Failed to fetch workflows', { error: mensagem });
      setLoadError(mensagem);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchWorkflows();
  }, [fetchWorkflows]);

  const saveCanvas = useCallback(
    async (
      name: string,
      nodes: CanvasNode[],
      edges: CanvasEdge[],
      workflowId?: string | null,
      // Etapa 242: o autosave nao pode notificar como save manual.
      opcoes: { silencioso?: boolean } = {},
    ) => {
      if (!userId) {
        toast.error('Faça login para salvar');
        return null;
      }

      setSaving(true);
      const config = { nodes, edges };

      // Insere as novas etapas antes de apagar as antigas: se o insert falhar, o
      // workflow continua com as etapas que o motor ja executava.
      const syncSteps = async (wfId: string, workspaceId: string | null) => {
        const { data: antigas, error: readErr } = await supabaseExternal
          .from('workflow_steps')
          .select('id')
          .eq('workflow_id', wfId)
          .range(0, WORKFLOW_STEPS_CAP - 1);
        if (readErr) throw readErr;

        const apagarAntigas = async () => {
          if (!antigas?.length) return;
          const { error: delErr } = await supabaseExternal
            .from('workflow_steps')
            .delete()
            .in(
              'id',
              antigas.map((etapa) => etapa.id),
            );
          if (delErr) throw delErr;
        };

        if (nodes.length === 0) return apagarAntigas();

        const stepsToInsert = nodes.map((node, index) => ({
          workflow_id: wfId,
          // A RLS de insert exige os dois e o banco nao tem default.
          workspace_id: workspaceId,
          user_id: userId,
          name: String(node.data?.label || node.type || `Step ${index + 1}`),
          role: String(node.type || 'executor'),
          step_order: index,
          config: {
            node_id: node.id,
            position: node.position,
            type: node.type,
            ...((node.data?.config as Record<string, unknown>) || {}),
          } as unknown as Json,
        }));

        const { error: stepErr } = await supabaseExternal
          .from('workflow_steps')
          .insert(stepsToInsert);
        // Antes so registrava no log: a tela dizia "Canvas salvo!" com as etapas
        // perdidas. Quem chama decide o que mostrar.
        if (stepErr) throw stepErr;

        await apagarAntigas();
      };

      if (workflowId) {
        const { data: atualizado, error } = await supabaseExternal
          .from('workflows')
          .update({ config: JSON.parse(JSON.stringify(config)), name })
          .eq('id', workflowId)
          .select('workspace_id')
          .single();

        if (error) {
          toast.error('Erro ao atualizar workflow');
          logger.error('Failed to update workflow', { error: error.message });
          setSaving(false);
          return null;
        }

        try {
          await syncSteps(workflowId, atualizado.workspace_id);
        } catch (stepErr) {
          logger.error('Failed to sync workflow_steps', {
            error: stepErr instanceof Error ? stepErr.message : String(stepErr),
          });
          toast.error('Desenho salvo, mas as etapas não foram atualizadas. Tente salvar de novo.');
          setSaving(false);
          await fetchWorkflows();
          return null;
        }
        if (!opcoes.silencioso) toast.success('Canvas salvo!');
        setSaving(false);
        await fetchWorkflows();
        return workflowId;
      }

      // Etapa 102 do `docs/qa/04-PLANO.md`: o workflow nasce no workspace canonico
      // do usuario. Sem `order()`, a criacao podia cair em outro workspace dele.
      const workspaceId = await resolveWorkspaceId(userId);
      if (!workspaceId) {
        toast.error('Workspace não encontrado');
        setSaving(false);
        return null;
      }

      const { data, error } = await supabaseExternal
        .from('workflows')
        .insert([{ name, config: JSON.parse(JSON.stringify(config)), workspace_id: workspaceId }])
        .select('id')
        .single();

      if (error) {
        toast.error('Erro ao criar workflow');
        logger.error('Failed to create workflow', { error: error.message });
        setSaving(false);
        return null;
      }

      const newId = data?.id ?? null;
      if (newId) {
        try {
          await syncSteps(newId, workspaceId);
        } catch (stepErr) {
          logger.error('Failed to sync workflow_steps', {
            error: stepErr instanceof Error ? stepErr.message : String(stepErr),
          });
          setSelectedId(newId);
          toast.error('Workflow criado, mas as etapas não foram gravadas. Salve de novo.');
          setSaving(false);
          await fetchWorkflows();
          return newId;
        }
        setSelectedId(newId);
      }

      toast.success('Workflow criado e salvo!');
      setSaving(false);
      await fetchWorkflows();
      return newId;
    },
    [userId, fetchWorkflows],
  );

  const loadCanvas = useCallback(
    async (workflowId: string): Promise<{ nodes: CanvasNode[]; edges: CanvasEdge[] } | null> => {
      // Try loading from normalized workflow_steps first
      const { data: steps, error: stepsErr } = await supabaseExternal
        .from('workflow_steps')
        .select('*')
        .eq('workflow_id', workflowId)
        .order('step_order', { ascending: true });

      // Erro de leitura não é "workflow sem etapas": abrir assim deixaria o
      // próximo salvamento apagar as etapas reais.
      if (stepsErr) {
        toast.error('Não foi possível ler as etapas do workflow. Tente abrir de novo.');
        logger.error('Failed to load workflow_steps', { error: stepsErr.message });
        return null;
      }

      const wf = workflows.find((w) => w.id === workflowId);

      if (steps && steps.length > 0) {
        const nodes: CanvasNode[] = steps.map((step) => {
          const cfg = (step.config || {}) as Record<string, unknown>;
          return {
            id: String(cfg.node_id || `step_${step.step_order}`),
            type: String(cfg.type || step.role || 'executor'),
            position: (cfg.position as { x: number; y: number }) || {
              x: Number(step.step_order) * 240,
              y: 100,
            },
            data: {
              label: step.name,
              type: cfg.type || step.role,
              config: cfg,
              status: 'idle',
            },
          };
        });

        // Edges come from config JSON (edges aren't steps)
        const edges: CanvasEdge[] = wf?.config?.edges ?? [];
        return { nodes, edges };
      }

      // Fallback to config JSON
      if (!wf?.config) return null;
      return { nodes: wf.config.nodes ?? [], edges: wf.config.edges ?? [] };
    },
    [workflows],
  );

  const deleteCanvas = useCallback(
    async (workflowId: string) => {
      // Delete steps first, then workflow. Sem checar o erro aqui, a remocao do
      // workflow seguia e deixava etapas orfas apontando para um id inexistente.
      const { error: stepsErr } = await supabaseExternal
        .from('workflow_steps')
        .delete()
        .eq('workflow_id', workflowId);
      if (stepsErr) {
        toast.error('Erro ao remover as etapas do workflow');
        logger.error('Failed to delete workflow_steps', { error: stepsErr.message });
        return false;
      }
      const { error } = await supabaseExternal.from('workflows').delete().eq('id', workflowId);
      if (error) {
        toast.error('Erro ao deletar workflow');
        logger.error('Failed to delete workflow', { error: error.message });
        return false;
      }
      if (selectedId === workflowId) setSelectedId(null);
      toast.success('Workflow removido!');
      await fetchWorkflows();
      return true;
    },
    [selectedId, fetchWorkflows],
  );

  return {
    workflows,
    selectedId,
    setSelectedId,
    loading,
    loadError,
    saving,
    saveCanvas,
    loadCanvas,
    deleteCanvas,
    fetchWorkflows,
  };
}
