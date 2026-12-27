import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { startEdgeTrace } from '../_shared/otel.ts';
import { maybeInjectFault, applyFault } from '../_shared/chaos.ts';
import { parseBody, z } from '../_shared/validation.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
} from '../_shared/mod.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import { validateWorkspaceMembership } from '../_shared/auth.ts';
import { evaluateExpression, readPath } from '../_shared/safe-expression.ts';
import {
  appendSkillsAndSkillbookToPrompt,
  loadAgentSkillbook,
  loadAgentSkills,
  recordSkillUsageOutcome,
} from '../_shared/skills.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  AI_CHAT_MODEL,
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';
import { runGraph, type StepTrace } from '../_shared/workflowGraph.ts';
const WorkflowRunSchema = z.object({
  workflow_id: z.string().uuid(),
  input: z
    .union([
      z.record(z.string(), z.unknown()),
      z.string(),
      z.number(),
      z.boolean(),
      z.null(),
      z.array(z.unknown()),
    ])
    .optional(),
});

interface WFNode {
  id: string;
  type: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  data: Record<string, any>;
}
/** Dispara o evento no CRM nativo de forma best-effort: falha no despacho nunca derruba o workflow. */
async function dispatchCrmEvent(payload: {
  workspace_id: string;
  event_type: string;
  entity_type: string;
  entity_id: string;
  dedupe_key?: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  try {
    await fetchWithTimeout(`${requireEnv('SUPABASE_URL')}/functions/v1/crm-event-dispatch`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${requireEnv('SUPABASE_SERVICE_ROLE_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      timeoutMs: 5_000,
    });
  } catch (_e) {
    // best-effort
  }
}

function pickFields(obj: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

// Mesmo tipo que as helpers de skills aceitam: cliente Supabase da borda, tipado dinamicamente.
type SupaClient = Parameters<typeof loadAgentSkills>[0];

async function executeCrmAction(
  node: WFNode,
  lastInput: unknown,
  supa: SupaClient,
  workspaceId: string | null,
): Promise<Record<string, unknown>> {
  const operation = String(node.data?.operation || 'deal.create');
  const workspace = String(workspaceId || '');
  if (!workspace) return { error: 'workspace_id ausente para crm_action' };

  const fields: Record<string, unknown> = { ...(node.data?.fields ?? node.data?.params ?? {}) };
  if (lastInput && typeof lastInput === 'object' && !Array.isArray(lastInput)) {
    for (const [k, v] of Object.entries(lastInput as Record<string, unknown>)) {
      if (fields[k] === undefined && v !== undefined) fields[k] = v;
    }
  }

  const [entity, action] = operation.split('.');

  if (entity === 'deal' && action === 'create') {
    const row: Record<string, unknown> = {
      ...pickFields(fields, [
        'title',
        'amount',
        'currency',
        'stage_id',
        'pipeline_id',
        'contact_id',
        'company_id',
        'owner_id',
        'expected_close_at',
        'external_ref',
      ]),
      workspace_id: workspace,
      status: 'open',
    };
    if (!row.title) return { error: 'title obrigatório para deal.create' };
    const { data, error } = await supa.from('crm_deals').insert(row).select('id').single();
    if (error) return { error: error.message };
    if (!data) return { error: 'insert sem retorno de id' };
    const createdId = String(data.id);
    await dispatchCrmEvent({
      workspace_id: workspace,
      event_type: 'deal.created',
      entity_type: 'deal',
      entity_id: createdId,
      dedupe_key: `workflow:${node.id}:${createdId}:created`,
      payload: {
        title: row.title,
        stage_id: row.stage_id ?? null,
        pipeline_id: row.pipeline_id ?? null,
        amount: row.amount ?? 0,
        currency: row.currency ?? 'BRL',
      },
    });
    return { ok: true, entity: 'deal', id: createdId, operation };
  }

  if (entity === 'deal' && (action === 'update' || action === 'move_stage')) {
    const id = String(fields.id ?? fields.deal_id ?? '');
    if (!id) return { error: `id obrigatório para ${operation}` };
    const row =
      action === 'move_stage'
        ? pickFields(fields, ['stage_id', 'pipeline_id', 'status'])
        : pickFields(fields, [
            'title',
            'amount',
            'currency',
            'stage_id',
            'pipeline_id',
            'contact_id',
            'company_id',
            'owner_id',
            'status',
            'expected_close_at',
            'external_ref',
          ]);
    if (action === 'move_stage' && !row.stage_id)
      return { error: 'stage_id obrigatório para deal.move_stage' };
    if (!Object.keys(row).length) return { error: `nenhum campo para ${operation}` };
    const { error } = await supa
      .from('crm_deals')
      .update(row)
      .eq('id', id)
      .eq('workspace_id', workspace);
    if (error) return { error: error.message };
    const eventType = action === 'move_stage' ? 'deal.stage_changed' : 'deal.updated';
    await dispatchCrmEvent({
      workspace_id: workspace,
      event_type: eventType,
      entity_type: 'deal',
      entity_id: id,
      dedupe_key: `workflow:${node.id}:${id}:${eventType}:${Date.now()}`,
      payload: row,
    });
    if (row.status === 'won' || row.status === 'lost') {
      await dispatchCrmEvent({
        workspace_id: workspace,
        event_type: row.status === 'won' ? 'deal.won' : 'deal.lost',
        entity_type: 'deal',
        entity_id: id,
        dedupe_key: `workflow:${node.id}:${id}:${row.status}`,
        payload: row,
      });
    }
    return { ok: true, entity: 'deal', id, operation };
  }

  if (entity === 'contact' && action === 'create') {
    const row: Record<string, unknown> = {
      ...pickFields(fields, [
        'full_name',
        'email',
        'phone',
        'job_title',
        'company_id',
        'external_ref',
      ]),
      workspace_id: workspace,
    };
    if (!row.full_name && !row.email && !row.phone) {
      return { error: 'full_name, email ou phone obrigatório para contact.create' };
    }
    const { data, error } = await supa.from('crm_contacts').insert(row).select('id').single();
    if (error) return { error: error.message };
    if (!data) return { error: 'insert sem retorno de id' };
    const createdId = String(data.id);
    await dispatchCrmEvent({
      workspace_id: workspace,
      event_type: 'contact.created',
      entity_type: 'contact',
      entity_id: createdId,
      dedupe_key: `workflow:${node.id}:${createdId}:created`,
      payload: { full_name: row.full_name ?? null, email: row.email ?? null },
    });
    return { ok: true, entity: 'contact', id: createdId, operation };
  }

  if (entity === 'contact' && action === 'update') {
    const id = String(fields.id ?? fields.contact_id ?? '');
    if (!id) return { error: 'id obrigatório para contact.update' };
    const row = pickFields(fields, ['full_name', 'email', 'phone', 'job_title', 'company_id']);
    if (!Object.keys(row).length) return { error: 'nenhum campo para contact.update' };
    const { error } = await supa
      .from('crm_contacts')
      .update(row)
      .eq('id', id)
      .eq('workspace_id', workspace);
    if (error) return { error: error.message };
    await dispatchCrmEvent({
      workspace_id: workspace,
      event_type: 'contact.updated',
      entity_type: 'contact',
      entity_id: id,
      dedupe_key: `workflow:${node.id}:${id}:updated:${Date.now()}`,
      payload: row,
    });
    return { ok: true, entity: 'contact', id, operation };
  }

  if (entity === 'company' && action === 'create') {
    const row: Record<string, unknown> = {
      ...pickFields(fields, ['name', 'domain', 'industry', 'country', 'size_band', 'external_ref']),
      workspace_id: workspace,
    };
    if (!row.name) return { error: 'name obrigatório para company.create' };
    const { data, error } = await supa.from('crm_companies').insert(row).select('id').single();
    if (error) return { error: error.message };
    if (!data) return { error: 'insert sem retorno de id' };
    const createdId = String(data.id);
    await dispatchCrmEvent({
      workspace_id: workspace,
      event_type: 'company.created',
      entity_type: 'company',
      entity_id: createdId,
      dedupe_key: `workflow:${node.id}:${createdId}:created`,
      payload: { name: row.name, domain: row.domain ?? null },
    });
    return { ok: true, entity: 'company', id: createdId, operation };
  }

  return { error: `Operação CRM não suportada: ${operation}` };
}

/** Nó que não pôde ser executado lança: o run termina `failed`, nunca `completed`. */
async function executeNode(
  node: WFNode,
  ctx: Record<string, unknown>,
  input: unknown,
  supa: SupaClient,
  userClient: SupaClient,
  lovableKey: string,
  run: { workspaceId: string; userId: string; agentId: string | null },
): Promise<unknown> {
  switch (node.type) {
    case 'crm_action': {
      const result = await executeCrmAction(node, input, supa, run.workspaceId);
      if (result.error) throw new Error(String(result.error));
      return result;
    }
    case 'trigger':
      return ctx.__input;
    case 'agent': {
      // O editor não tem seletor de agente por nó: sem `agent_id`, vale o agente do workflow.
      const agentId = node.data?.agent_id ?? run.agentId;
      if (!agentId) throw new Error('agent_id ausente');
      // Lido com a sessão do chamador: a RLS impede usar agente de fora do alcance dele.
      const { data: agent } = await userClient
        .from('agents')
        .select('*')
        .eq('id', agentId)
        .single();
      if (!agent) throw new Error('agent não encontrado');
      const { data: budget } = await supa.rpc('check_budget', {
        p_workspace_id: run.workspaceId,
      });
      if (budget && budget.configured && !budget.allowed) {
        throw new Error(`Orçamento do workspace esgotado (${budget.reason ?? 'budget_exceeded'})`);
      }
      const lastInput = input ?? ctx.__input ?? '';
      // Skills instaladas entram no system prompt de runtime (mesma seção do preview).
      const agentSkills = await loadAgentSkills(supa, agentId);
      // Etapa 187: o que o agente aprendeu em execuções reais entra no prompt, depois
      // das skills instaladas pelo usuário (que têm precedência no teto de 25).
      const skillbook = await loadAgentSkillbook(supa, agentId);
      const agentRow = agent as {
        config?: { system_prompt?: string } | null;
        name?: string | null;
      };
      const baseSystem = agentRow.config?.system_prompt || `Você é ${agentRow.name}.`;
      const messages = [
        {
          role: 'system',
          content: appendSkillsAndSkillbookToPrompt(baseSystem, agentSkills, skillbook),
        },
        {
          role: 'user',
          content: typeof lastInput === 'string' ? lastInput : JSON.stringify(lastInput),
        },
      ];
      const startedAt = Date.now();
      const r = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${lovableKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...AI_CHAT_DEFAULTS, messages }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.choices?.length) {
        throw new Error(`Provedor de IA não respondeu (HTTP ${r.status})`);
      }
      await registrarConsumoLlm(
        supa,
        {
          caller: 'agent-workflow-runner',
          workspaceId: run.workspaceId,
          agentId: String(agentId),
          userId: run.userId,
        },
        AI_CHAT_MODEL,
        j.usage,
        Date.now() - startedAt,
      );
      // Etapa 186: execução concluída com as skills no prompt → sucesso registrado.
      await recordSkillUsageOutcome(supa, agentId, agentSkills, true);
      return j.choices[0]?.message?.content ?? '';
    }
    case 'tool':
      throw new Error(
        `Nó de ferramenta "${node.data?.label ?? node.id}" não é executado por este runner`,
      );
    case 'condition': {
      const expr = String(node.data?.expression || 'true');
      try {
        return { branch: !!evaluateExpression(expr, { ctx }) };
      } catch {
        throw new Error(`Expressão de condição inválida no nó "${node.data?.label ?? node.id}"`);
      }
    }
    case 'transform': {
      if (node.data?.code) throw new Error('transform com código não é suportado');
      return readPath(String(node.data?.expression ?? '.'), input);
    }
    case 'output':
      return input;
    default:
      return null;
  }
}

Deno.serve(
  handlerComTelemetria('agent-workflow-runner', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

    const isStream = req.headers.get('accept') === 'text/event-stream';
    const trace = startEdgeTrace(req, { rootName: 'agent-workflow-runner.handle' });
    const _rootSpan = trace.startSpan('agent-workflow-runner.handle', 'server');

    try {
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      const auth = req.headers.get('Authorization');
      if (!auth) return json({ error: 'Unauthorized' }, 401);

      // Sonda do `synthetic-runner` (service_role): prova que a function está de pé, sem executar.
      if (
        req.headers.get('x-synthetic-probe') === '1' &&
        auth === `Bearer ${requireEnv('SUPABASE_SERVICE_ROLE_KEY')}`
      ) {
        return json({ ok: true, synthetic: true });
      }

      const supa = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      );
      const userClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: auth } },
      });

      const {
        data: { user },
      } = await userClient.auth.getUser();
      if (!user) return json({ error: 'Unauthorized' }, 401);
      // Teto global por usuário: o contador lá em cima é por isolate e, sem o id do
      // usuário, cai no prefixo da anon key — o mesmo para todos.
      const limited = await sharedRateLimitResponse(
        userClient,
        user.id,
        'agent-workflow-runner',
        RATE_LIMITS.heavy,
        corsHeaders,
      );
      if (limited) return limited;

      const parsed = await parseBody(req, WorkflowRunSchema);
      if (parsed.error) return parsed.error;
      const { workflow_id, input } = parsed.data;

      // ═══ CHAOS ENGINEERING — fault injection (Sprint 28) ═══
      // Só age com experimento ativo em get_active_chaos_faults('agent-workflow-runner').
      const chaosFault = await maybeInjectFault('agent-workflow-runner', supa);
      if (chaosFault) {
        await trace.withSpan('chaos.inject', 'tool', async (span) => {
          span.setAttribute('chaos.fault_type', chaosFault.fault_type);
          span.setAttribute('chaos.experiment_id', chaosFault.id);
          if (chaosFault.fault_type === 'latency')
            span.setAttribute('chaos.latency_ms', chaosFault.latency_ms);
          await applyFault(chaosFault);
        });
      }

      const { data: wf } = await userClient
        .from('agent_workflows')
        .select('*')
        .eq('id', workflow_id)
        .single();
      if (
        !wf?.workspace_id ||
        !(await validateWorkspaceMembership(supa, user.id, wf.workspace_id))
      ) {
        return new Response(JSON.stringify({ error: 'Workflow não encontrado' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: run, error: runError } = await supa
        .from('agent_workflow_runs')
        .insert({
          workflow_id,
          workspace_id: wf.workspace_id,
          user_id: user.id,
          status: 'running',
          input,
          created_by: user.id,
        })
        .select()
        .single();
      if (runError || !run) throw new Error(`Falha ao registrar a execução: ${runError?.message}`);

      const steps: StepTrace[] = [];
      const finishRun = async (fields: Record<string, unknown>) => {
        const { error } = await supa
          .from('agent_workflow_runs')
          .update({ ...fields, trace: steps, completed_at: new Date().toISOString() })
          .eq('id', run.id);
        if (error) console.error('agent-workflow-runner: run não atualizado', error.message);
      };

      const execute = async (hooks: Parameters<typeof runGraph<WFNode>>[5] = {}) => {
        const lovableKey = requireEnv(AI_API_KEY_ENV);
        const context = {
          workspaceId: String(wf.workspace_id),
          userId: user.id,
          agentId: (wf.agent_id as string | null) ?? null,
        };
        const output = await runGraph<WFNode>(
          wf.nodes || [],
          wf.edges || [],
          input,
          (node, ctx, data) => executeNode(node, ctx, data, supa, userClient, lovableKey, context),
          steps,
          hooks,
        );
        await finishRun({ status: 'completed', output });
        return output;
      };

      const fail = async (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        await finishRun({ status: 'failed', error_message: message });
        return message;
      };

      if (isStream) {
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const encoder = new TextEncoder();

        const send = async (type: string, data: unknown) => {
          await writer.write(encoder.encode(`data: ${JSON.stringify({ type, data })}\n\n`));
        };

        (async () => {
          try {
            await send('status', { message: 'Iniciando orquestração neural...', stage: 'start' });
            const output = await execute({
              onStart: (node) =>
                send('node_start', { id: node.id, label: node.data?.label || node.type }),
              onStep: (step) => send('node_completed', step),
            });
            // A execução já foi gravada: cliente que saiu não pode virá-la para `failed`.
            await send('run_completed', { run_id: run.id, output }).catch(() => {});
          } catch (err) {
            const message = await fail(err);
            await send('error', { message }).catch(() => {});
          } finally {
            await writer.close().catch(() => {});
          }
        })();

        return new Response(readable, {
          headers: {
            ...corsHeaders,
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
          },
        });
      }

      // Sem streaming (UI e cron): executa aqui e devolve o resultado.
      try {
        const output = await execute();
        return json({ run_id: run.id, status: 'completed', output, trace: steps });
      } catch (err) {
        return json({ run_id: run.id, status: 'failed', error: await fail(err) }, 422);
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    } catch (e: any) {
      console.error('agent-workflow-runner error:', e);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
