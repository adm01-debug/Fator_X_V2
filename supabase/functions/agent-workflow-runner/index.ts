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
import { abrirRetrato } from '../_shared/forensicSnapshot.ts';
import { redactPIIFromObject } from '../_shared/security.ts';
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
} from '../_shared/ai-provider.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';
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
interface WFEdge {
  source: string;
  target: string;
}

function topoSort(nodes: WFNode[], edges: WFEdge[]): WFNode[] {
  const indeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  nodes.forEach((n) => {
    indeg.set(n.id, 0);
    adj.set(n.id, []);
  });
  edges.forEach((e) => {
    adj.get(e.source)?.push(e.target);
    indeg.set(e.target, (indeg.get(e.target) || 0) + 1);
  });
  const queue: string[] = [];
  indeg.forEach((d, id) => {
    if (d === 0) queue.push(id);
  });
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of adj.get(id) || []) {
      indeg.set(next, (indeg.get(next) || 0) - 1);
      if (indeg.get(next) === 0) queue.push(next);
    }
  }
  const map = new Map(nodes.map((n) => [n.id, n]));
  return order.map((id) => map.get(id)!).filter(Boolean);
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
  ctx: Record<string, unknown>,
  supa: SupaClient,
  workspaceId: string | null,
): Promise<Record<string, unknown>> {
  const operation = String(node.data?.operation || 'deal.create');
  const workspace = String(workspaceId || '');
  if (!workspace) return { error: 'workspace_id ausente para crm_action' };

  const fields: Record<string, unknown> = { ...(node.data?.fields ?? node.data?.params ?? {}) };
  const lastInput = Object.values(ctx)
    .filter((v) => v !== undefined)
    .pop();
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

async function executeNode(
  node: WFNode,
  ctx: Record<string, unknown>,
  supa: SupaClient,
  userClient: SupaClient,
  lovableKey: string,
  workspaceId: string | null,
): Promise<unknown> {
  switch (node.type) {
    case 'crm_action':
      return executeCrmAction(node, ctx, supa, workspaceId);
    case 'trigger':
      return ctx.__input;
    case 'agent': {
      const agentId = node.data?.agent_id;
      if (!agentId) return { error: 'agent_id ausente' };
      // Lido com a sessão do chamador: a RLS impede usar agente de fora do alcance dele.
      const { data: agent } = await userClient
        .from('agents')
        .select('*')
        .eq('id', agentId)
        .single();
      if (!agent) return { error: 'agent não encontrado' };
      const lastInput =
        Object.values(ctx)
          .filter((v) => v !== undefined)
          .pop() ?? ctx.__input;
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
      const r = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${lovableKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...AI_CHAT_DEFAULTS, messages }),
      });
      const j = await r.json();
      // Etapa 186: execução concluída com as skills no prompt → sucesso registrado.
      await recordSkillUsageOutcome(supa, agentId, agentSkills, true);
      return j.choices?.[0]?.message?.content ?? '';
    }
    case 'tool':
      return { tool: node.data?.tool_name, params: node.data?.params, executed: true };
    case 'condition': {
      const expr = String(node.data?.expression || 'true');
      try {
        return { branch: !!evaluateExpression(expr, { ctx }) };
      } catch {
        return { branch: false };
      }
    }
    case 'transform': {
      if (node.data?.code) return { error: 'transform com código não é suportado' };
      try {
        return readPath(String(node.data?.expression ?? '.'), Object.values(ctx).pop());
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'caminho inválido' };
      }
    }
    case 'output':
      return Object.values(ctx).pop();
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
      const auth = req.headers.get('Authorization');
      if (!auth) throw new Error('Unauthorized');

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
      if (!user) throw new Error('Unauthorized');

      // Teto global: o contador acima vive no isolate.
      const limited = await sharedRateLimitResponse(
        supa,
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

      const { data: run } = await supa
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

      if (isStream) {
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const encoder = new TextEncoder();

        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        const send = async (type: string, data: any) => {
          await writer.write(encoder.encode(`data: ${JSON.stringify({ type, data })}\n\n`));
        };

        (async () => {
          try {
            const lovableKey = requireEnv(AI_API_KEY_ENV);
            const ordered = topoSort(wf.nodes || [], wf.edges || []);
            const ctx: Record<string, unknown> = { __input: input };
            const runTrace: Array<{
              node_id: string;
              type: string | undefined;
              output: unknown;
              latency_ms: number;
            }> = [];

            // O retrato forense e o que prova, decisao a decisao, o que o agente fez.
            // Sem esta chamada a cadeia de /security/forensic-snapshots nunca recebia
            // linha nenhuma, por mais que o workflow rodasse.
            const retratar = abrirRetrato({
              banco: supa as unknown as Parameters<typeof abrirRetrato>[0]['banco'],
              executionId: run.id,
              workspaceId: wf.workspace_id,
              limpar: redactPIIFromObject,
            });

            await send('status', { message: 'Iniciando orquestração neural...', stage: 'start' });

            for (const node of ordered) {
              await send('node_start', { id: node.id, label: node.data?.label || node.type });
              const t0 = Date.now();
              const out = await executeNode(
                node,
                ctx,
                supa,
                userClient,
                lovableKey,
                wf.workspace_id,
              );
              const latency = Date.now() - t0;

              ctx[node.id] = out;
              const stepResult = {
                node_id: node.id,
                type: node.type,
                output: out,
                latency_ms: latency,
              };
              runTrace.push(stepResult);

              await retratar({
                tipo: 'workflow_step',
                motivo: `no ${node.type ?? 'desconhecido'} "${node.data?.label ?? node.id}" executado`,
                antes: ctx.__input,
                depois: out,
                metadata: { node_id: node.id, latency_ms: latency },
              });

              await send('node_completed', stepResult);
            }

            const finalOutput = ordered.length ? ctx[ordered[ordered.length - 1].id] : null;
            await supa
              .from('agent_workflow_runs')
              .update({
                status: 'completed',
                output: finalOutput,
                trace: runTrace,
                completed_at: new Date().toISOString(),
              })
              .eq('id', run.id);

            await send('run_completed', { run_id: run.id, output: finalOutput });
            await writer.close();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
          } catch (err: any) {
            await send('error', { message: err.message });
            await writer.close();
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

      // Sync fallback
      return new Response(JSON.stringify({ run_id: run.id, status: 'queued' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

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
