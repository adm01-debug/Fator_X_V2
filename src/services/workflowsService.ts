/**
 * Nexus Agents Studio — Workflows Service
 * CRUD + execution for workflows with normalized workflow_steps.
 */

import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { withTrace } from '@/lib/tracing';
import type { Json } from '@/integrations/supabase/types';
import { getWorkspaceId } from '@/lib/agentService';
import type { CarimboDoInquilino } from '@/lib/inquilino';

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
  sourceHandle?: string;
  targetHandle?: string;
  type?: string;
  data?: Record<string, unknown>;
}

export interface WorkflowStep {
  id: string;
  workflow_id: string;
  name: string;
  role: string;
  step_order: number;
  agent_id: string | null;
  config: Record<string, unknown>;
  created_at: string;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  steps: WorkflowStep[];
  status: 'draft' | 'active' | 'paused' | 'archived';
  version: number;
  workspace_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** Tamanho de página das listagens (etapa 249). */
const PAGE_DEFAULT = 50;

/* ── List ── */
export async function listWorkflows(
  limit = PAGE_DEFAULT,
  offset = 0,
): Promise<{ data: Workflow[]; total: number }> {
  const { data, error, count } = await supabaseExternal
    .from('workflows')
    .select('*', { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  const workflowIds = (data ?? []).map((w) => w.id);

  // Passos apenas dos workflows desta página (não da tabela inteira).
  let allSteps: WorkflowStep[] = [];
  if (workflowIds.length > 0) {
    const { data: stepsData, error: stepsErr } = await supabaseExternal
      .from('workflow_steps')
      .select('*')
      .in('workflow_id', workflowIds)
      .order('step_order', { ascending: true });
    if (stepsErr) throw stepsErr;
    allSteps = (stepsData ?? []) as unknown as WorkflowStep[];
  }

  return {
    data: (data ?? []).map((row) => {
      const steps = allSteps.filter((s) => s.workflow_id === row.id);
      return mapWorkflow(row, steps);
    }),
    total: count ?? (data ?? []).length,
  };
}

/**
 * Lista enxuta para a tela de canvas: sem `config` (o grafo inteiro) e com a
 * contagem de passos feita pelo banco (`workflow_steps(count)`), em vez de
 * baixar uma linha por passo de todos os workflows para somar no navegador.
 * É a fonte única da listagem para o hook de persistência — antes ele repetia a
 * consulta aqui e mantinha uma segunda cópia da regra.
 */
export interface WorkflowSummary {
  id: string;
  name: string;
  status: string | null;
  created_at: string | null;
  step_count: number;
  config?: { nodes?: unknown[]; edges?: unknown[] } | null;
}

export async function listWorkflowSummaries(
  limit = PAGE_DEFAULT,
  offset = 0,
  /** Inclui a coluna `config` (o grafo). O canvas precisa das arestas do
   *  fallback legado; telas que só contam passos não precisam pagar o payload. */
  incluirConfig = false,
): Promise<{ data: WorkflowSummary[]; total: number }> {
  const colunas = `id, name, status, created_at, workflow_steps(count)${
    incluirConfig ? ', config' : ''
  }`;
  const { data, error, count } = await supabaseExternal
    .from('workflows')
    .select(colunas, { count: 'exact' })
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  return {
    data: (data ?? []).map((row) => {
      const r = row as unknown as Record<string, unknown>;
      const agregado = r.workflow_steps as Array<{ count: number }> | undefined;
      return {
        id: String(r.id),
        name: String(r.name ?? ''),
        status: (r.status as string | null) ?? null,
        created_at: (r.created_at as string | null) ?? null,
        step_count: agregado?.[0]?.count ?? 0,
        ...(incluirConfig ? { config: (r.config as WorkflowSummary['config']) ?? null } : {}),
      };
    }),
    total: count ?? (data ?? []).length,
  };
}

/* ── Get single ── */
export async function getWorkflow(id: string): Promise<Workflow> {
  const [workflowRes, stepsRes] = await Promise.all([
    supabaseExternal.from('workflows').select('*').eq('id', id).single(),
    supabaseExternal
      .from('workflow_steps')
      .select('*')
      .eq('workflow_id', id)
      .order('step_order', { ascending: true })
      .range(0, WORKFLOW_STEPS_CAP - 1),
  ]);

  if (workflowRes.error) throw workflowRes.error;
  return mapWorkflow(workflowRes.data, (stepsRes.data ?? []) as unknown as WorkflowStep[]);
}

/* ── Save (upsert workflow + sync steps) ── */
export async function saveWorkflow(
  workflow: Partial<Workflow> & { name: string },
): Promise<Workflow> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // `workspace_id` e o inquilino do workflow e o motor de execucao o usa para
  // resolver as credenciais de CRM/MCP. Na criacao ele e obrigatorio; num
  // UPDATE nunca reescrevemos o inquilino nem o autor de um workflow existente.
  let workspaceId: string | null = null;
  let existente = false;
  if (workflow.id) {
    const { data: atual, error: atualErr } = await supabaseExternal
      .from('workflows')
      .select('workspace_id')
      .eq('id', workflow.id)
      .maybeSingle();
    if (atualErr) throw atualErr;
    existente = atual !== null;
    workspaceId = atual?.workspace_id ?? null;
  }
  workspaceId ??= await getWorkspaceId();

  const row = {
    name: workflow.name,
    description: workflow.description || '',
    config: {
      nodes: workflow.nodes || [],
      edges: workflow.edges || [],
    } as unknown as Json,
    status: workflow.status || 'draft',
    workspace_id: workspaceId,
    ...(existente ? {} : { user_id: user.id }),
    ...(workflow.id ? { id: workflow.id } : {}),
  };

  const { data, error } = await supabaseExternal.from('workflows').upsert(row).select().single();

  if (error) throw error;

  const workflowId = data.id;

  // Sync workflow_steps: delete old then insert new
  await syncWorkflowSteps(workflowId, workflow.nodes || [], {
    workspace_id: workspaceId,
    user_id: user.id,
  });

  // Re-fetch steps
  const { data: stepsData, error: stepsError } = await supabaseExternal
    .from('workflow_steps')
    .select('*')
    .eq('workflow_id', workflowId)
    .order('step_order', { ascending: true })
    .range(0, WORKFLOW_STEPS_CAP - 1);
  if (stepsError) throw stepsError;

  return mapWorkflow(data, (stepsData ?? []) as unknown as WorkflowStep[]);
}

/* ── Delete ── */
export async function deleteWorkflow(id: string): Promise<void> {
  const { error: stepsError } = await supabaseExternal
    .from('workflow_steps')
    .delete()
    .eq('workflow_id', id);
  if (stepsError) throw stepsError;
  const { error } = await supabaseExternal.from('workflows').delete().eq('id', id);
  if (error) throw error;
}

/* ── Toggle status ── */
export async function toggleWorkflowStatus(id: string, currentStatus: string): Promise<void> {
  const { error } = await supabaseExternal
    .from('workflows')
    .update({ status: currentStatus === 'active' ? 'draft' : 'active' })
    .eq('id', id);
  if (error) throw error;
}

export interface WorkflowRunRow {
  id: string;
  workflow_id: string;
  status: string;
  total_steps: number;
  current_step: number | null;
  started_at: string | null;
  error: string | null;
  workflows: { name: string } | null;
}

/* ── List workflow runs ── */
export async function listWorkflowRuns(limit = 30): Promise<WorkflowRunRow[]> {
  const { data, error } = await supabaseExternal
    .from('workflow_runs')
    .select('*, workflows(name)')
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as unknown as WorkflowRunRow[]) ?? [];
}

/** Server-sent event emitted by the workflow engine during streaming execution. */
export interface WorkflowStreamEvent {
  event?: string;
  label?: string;
  message?: string;
  output?: unknown;
  [key: string]: unknown;
}

/* ── Execute workflow stream ── */
export async function executeWorkflowStream(
  workflowId: string,
  input: string = '',
  onEvent: (event: WorkflowStreamEvent) => void,
): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Not authenticated');

  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/workflow-engine-v2`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ workflow_id: workflowId, input }),
    },
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'Streaming failed' }));
    throw new Error(err.error || 'Streaming failed');
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('No readable stream');

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (line.startsWith('data: ')) {
        try {
          const data = JSON.parse(line.slice(6));
          onEvent(data);
        } catch (e) {
          logger.error('Failed to parse SSE line in workflow execution', e);
        }
      }
    }
  }
}

/**
 * O motor respondeu e o fluxo parou: um bloco falhou ou aguarda aprovação. Não é motor fora do ar;
 * improvisar as etapas por LLM aqui passaria por cima do erro e da aprovação humana.
 */
class FluxoParou extends Error {}

/* ── Execute workflow ── */
export async function executeWorkflow(
  workflowId: string,
  workflowName: string,
  steps: string[],
): Promise<{ stepsExecuted: number; cost: number; viaFallback: boolean; motivoFallback?: string }> {
  // Wrap the entire execution in a trace so each engine call and each
  // step becomes a span. The tree shows up automatically in
  // MonitoringPage > Traces > SpanTreeView via parent_span_id chains.
  return withTrace(
    `workflow.${workflowName}`,
    async (_addSpan, ctx) => {
      try {
        const engineResult = await ctx.withSpan('workflow.engine_invoke', 'tool', async (span) => {
          span.setAttribute('workflow.id', workflowId);
          span.setAttribute('workflow.name', workflowName);
          span.setAttribute('workflow.engine', 'workflow-engine-v2');
          span.setAttribute('workflow.steps_count', steps.length);

          const { data, error } = await supabaseExternal.functions.invoke('workflow-engine-v2', {
            body: { workflow_id: workflowId, input: `Execute o workflow "${workflowName}"` },
          });
          if (error) throw new Error(error.message);
          if (data?.status === 'completed') {
            const stepsExecuted = Number(data.steps_executed ?? data.stepsExecuted ?? 0);
            const cost = Number(data.total_cost_usd ?? data.cost ?? 0);
            span.setAttribute('workflow.steps_executed', stepsExecuted);
            span.setAttribute('cost.usd', cost);
            return {
              stepsExecuted,
              cost,
            };
          }
          if (data?.status === 'awaiting_approval') {
            throw new FluxoParou('O workflow parou e aguarda aprovação em Aprovações');
          }
          if (data?.status === 'failed') {
            throw new FluxoParou(`O workflow falhou no bloco ${data.error ?? 'desconhecido'}`);
          }
          throw new Error(`workflow-engine status ${data?.status ?? 'unknown'}`);
        });
        return { ...engineResult, viaFallback: false };
      } catch (erroDoMotor) {
        if (erroDoMotor instanceof FluxoParou) throw erroDoMotor;
        // O fallback existe para o motor fora do ar, mas era indistinguível de
        // sucesso: o `catch` era vazio, sem log, e quem chama recebia só
        // `stepsExecuted` — a tela mostrava "Workflow executado" para uma
        // execução que, na verdade, foi um LLM improvisando etapa por etapa, com
        // custo real por nó. Agora a falha é registrada e volta rotulada.
        const motivoFallback =
          erroDoMotor instanceof Error ? erroDoMotor.message : String(erroDoMotor);
        logger.warn('workflow-engine-v2 indisponível; executando em modo degradado', {
          workflowId,
          workflowName,
          steps: steps.length,
          motivo: motivoFallback,
        });
        const pipelineContext = steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
        let previousOutput = '';
        let totalCost = 0;
        let executed = 0;

        for (let i = 0; i < steps.length; i++) {
          const step = steps[i];
          await ctx.withSpan(`workflow.step.${step}`, 'agent', async (span) => {
            span.setAttribute('workflow.id', workflowId);
            span.setAttribute('workflow.step_index', i);
            span.setAttribute('workflow.step_name', step);
            span.setAttribute('gen_ai.request.model', 'claude-sonnet-4.6');
            span.setAttribute('workflow.engine', 'fallback-llm-gateway');

            const systemPrompt = [
              `Você é o agente "${step}", etapa ${i + 1} de ${steps.length} no workflow "${workflowName}".`,
              `Pipeline completo:\n${pipelineContext}`,
              `Sua responsabilidade: executar APENAS a etapa "${step}".`,
              previousOutput
                ? `A etapa anterior (${steps[i - 1]}) produziu:\n---\n${previousOutput.substring(0, 2000)}\n---`
                : 'Você é a primeira etapa. Inicie o pipeline.',
              `Retorne apenas o resultado da sua etapa de forma estruturada e objetiva.`,
            ].join('\n\n');

            const { data, error } = await supabaseExternal.functions.invoke('llm-gateway', {
              body: {
                model: 'claude-sonnet-4.6',
                messages: [
                  { role: 'system', content: systemPrompt },
                  {
                    role: 'user',
                    content: `Execute a etapa "${step}" do workflow "${workflowName}".`,
                  },
                ],
                temperature: 0.4,
                max_tokens: 2000,
              },
            });
            if (error) throw error;
            previousOutput = data?.content || '';
            if (typeof data?.cost_usd === 'number') {
              totalCost += data.cost_usd;
              span.setAttribute('cost.usd', data.cost_usd);
            }
            if (typeof data?.input_tokens === 'number')
              span.setAttribute('gen_ai.usage.input_tokens', data.input_tokens);
            if (typeof data?.output_tokens === 'number')
              span.setAttribute('gen_ai.usage.output_tokens', data.output_tokens);
            executed += 1;
          });
        }
        return { stepsExecuted: executed, cost: totalCost, viaFallback: true, motivoFallback };
      }
    },
    { workflowId },
  );
}

/* ── Duplicate ── */
export async function duplicateWorkflow(id: string): Promise<Workflow> {
  const original = await getWorkflow(id);
  return saveWorkflow({
    name: `${original.name} (cópia)`,
    description: original.description,
    nodes: original.nodes,
    edges: original.edges,
    status: 'draft',
  });
}

/* ── Get steps for a workflow ── */
/** Teto de passos lidos de um workflow: acima disso o editor de canvas travaria
 *  montando o grafo. Um workflow real não chega perto; o limite é proteção. */
export const WORKFLOW_STEPS_CAP = 500;

export async function getWorkflowSteps(workflowId: string): Promise<WorkflowStep[]> {
  const { data, error } = await supabaseExternal
    .from('workflow_steps')
    .select('*')
    .eq('workflow_id', workflowId)
    .order('step_order', { ascending: true })
    .range(0, WORKFLOW_STEPS_CAP - 1);

  if (error) throw error;
  return (data ?? []) as unknown as WorkflowStep[];
}

/* ── Sync steps from canvas nodes ── */
async function syncWorkflowSteps(
  workflowId: string,
  nodes: WorkflowNode[],
  carimbo: CarimboDoInquilino,
): Promise<void> {
  const { data: antigas, error: lerErr } = await supabaseExternal
    .from('workflow_steps')
    .select('id')
    .eq('workflow_id', workflowId)
    .range(0, 999);
  if (lerErr) throw lerErr;

  // Insere antes de apagar: se a gravação for recusada, as etapas atuais continuam lá.
  if (nodes.length > 0) await inserirEtapas(workflowId, nodes, carimbo);

  if (!antigas?.length) return;
  // Mesmo defeito do hook: o erro do delete era descartado e as etapas antigas
  // sobreviviam ao lado das novas.
  const { error: delErr } = await supabaseExternal
    .from('workflow_steps')
    .delete()
    .in('id', antigas.map((s) => s.id));
  if (delErr) throw delErr;
}

async function inserirEtapas(
  workflowId: string,
  nodes: WorkflowNode[],
  carimbo: CarimboDoInquilino,
): Promise<void> {
  const stepsToInsert = nodes.map((node, index) => ({
    ...carimbo,
    workflow_id: workflowId,
    name: String(node.data?.label || node.type || `Step ${index + 1}`),
    role: String(node.type || 'executor'),
    step_order: index,
    agent_id: node.data?.agent_id ? String(node.data.agent_id) : null,
    config: {
      node_id: node.id,
      position: node.position,
      type: node.type,
      ...((node.data?.config as Record<string, unknown>) || {}),
    } as unknown as Json,
  }));
  const { error } = await supabaseExternal.from('workflow_steps').insert(stepsToInsert);
  // Propaga em vez de so registrar: quem salva precisa saber que as etapas
  // nao entraram.
  if (error) throw error;
}

/* ── Map DB row to Workflow ── */
function mapWorkflow(row: Record<string, unknown>, steps: WorkflowStep[] = []): Workflow {
  const config = (row.config || {}) as Record<string, unknown>;
  let nodes: WorkflowNode[];
  if (steps.length > 0) {
    nodes = steps.map((step) => {
      const stepConfig = (step.config || {}) as Record<string, unknown>;
      return {
        id: String(stepConfig.node_id || `step_${step.step_order}`),
        type: String(stepConfig.type || step.role || 'executor'),
        position: (stepConfig.position as { x: number; y: number }) || {
          x: step.step_order * 240,
          y: 100,
        },
        data: {
          label: step.name,
          agent_id: step.agent_id,
          ...stepConfig,
        },
      };
    });
  } else {
    nodes = Array.isArray(config.nodes) ? (config.nodes as WorkflowNode[]) : [];
  }
  const edges = Array.isArray(config.edges) ? (config.edges as WorkflowEdge[]) : [];
  return {
    id: String(row.id),
    name: String(row.name || ''),
    description: String(row.description || ''),
    nodes,
    edges,
    steps,
    status: String(row.status || 'draft') as Workflow['status'],
    version: Number(row.version || 1),
    workspace_id: String(row.workspace_id || ''),
    created_by: String(row.created_by || ''),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
  };
}
