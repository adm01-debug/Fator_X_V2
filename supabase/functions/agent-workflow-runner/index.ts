import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { startEdgeTrace } from '../_shared/otel.ts';
import { maybeInjectFault, applyFault } from '../_shared/chaos.ts';
import { parseBody, z } from '../_shared/validation.ts';
import { constantTimeEqual, exigirCota, RATE_LIMITS, requireEnv } from '../_shared/mod.ts';
import { registrarIdentidade } from '../_shared/requestIdentity.ts';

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
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';
import { runGraph, type GraphEdge, type StepTrace } from '../_shared/workflowGraph.ts';
const WorkflowRunSchema = z.object({
  workflow_id: z.string().uuid(),
  // Obrigatório na chamada de serviço (cron): amarra o workflow ao inquilino do agendamento.
  workspace_id: z.string().uuid().optional(),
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

async function executeNode(
  node: WFNode,
  ctx: Record<string, unknown>,
  /** Último dado produzido; o resultado de uma condição não conta (ver `workflowGraph.ts`). */
  dado: unknown,
  supa: SupaClient,
  userClient: SupaClient,
  lovableKey: string,
  workspaceId: string | null,
  chamadaDeServico: boolean,
  userId: string | null,
  agenteDoWorkflow: string | null,
): Promise<unknown> {
  switch (node.type) {
    case 'crm_action':
      return executeCrmAction(node, dado, supa, workspaceId);
    case 'trigger':
      return ctx.__input;
    case 'agent': {
      // O editor não tem seletor de agente por nó: sem `agent_id`, vale o agente do workflow.
      const agentId = node.data?.agent_id ?? agenteDoWorkflow;
      if (!agentId) return { error: 'agent_id ausente' };
      // Lido com a sessão do chamador: a RLS impede usar agente de fora do alcance dele.
      // Na chamada de serviço não há RLS: o recorte é o workspace do workflow.
      let consulta = userClient.from('agents').select('*').eq('id', agentId);
      if (chamadaDeServico) consulta = consulta.eq('workspace_id', workspaceId);
      const { data: agent } = await consulta.single();
      if (!agent) return { error: 'agent não encontrado' };
      const lastInput = dado ?? ctx.__input ?? '';
      // Skills instaladas entram no system prompt de runtime (mesma seção do preview).
      const agentSkills = await loadAgentSkills(supa, agentId);
      // Etapa 187: o que o agente aprendeu em execuções reais entra no prompt, depois
      // das skills instaladas pelo usuário (que têm precedência no teto de 25).
      const skillbook = await loadAgentSkillbook(supa, agentId);
      const usadas = [...agentSkills, ...skillbook];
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
      if (!r.ok) {
        // Pedido recusado pelo conteúdo do prompt pesa contra as skills que estavam nele;
        // provedor fora do ar, sem saldo ou em limite não diz nada sobre elas.
        if ([400, 413, 422].includes(r.status)) {
          await recordSkillUsageOutcome(supa, agentId, usadas, false);
        }
        return { error: `provedor de IA respondeu ${r.status}` };
      }
      const j = await r.json();
      await registrarConsumoLlm(
        supa,
        { caller: 'agent-workflow-runner', workspaceId, agentId: String(agentId), userId },
        AI_CHAT_DEFAULTS.model,
        j.usage,
      );
      const resposta = String(j.choices?.[0]?.message?.content ?? '');
      // Etapa 186: só resposta de verdade conta como sucesso das skills do prompt.
      await recordSkillUsageOutcome(supa, agentId, usadas, !!resposta.trim());
      if (!resposta.trim()) return { error: 'o agente não devolveu resposta' };
      return resposta;
    }
    case 'tool':
      // Este motor não chama ferramenta: dizer `executed: true` era sucesso falso.
      return {
        tool: node.data?.tool_name,
        params: node.data?.params,
        executed: false,
        error: 'nó de ferramenta não é executado por este motor',
      };
    case 'condition': {
      const expr = String(node.data?.expression || 'true');
      try {
        return { branch: !!evaluateExpression(expr, { ctx }) };
      } catch {
        // Seguir pelo ramo falso esconderia o erro de quem escreveu a expressão.
        return { error: 'expressão de condição inválida' };
      }
    }
    case 'transform': {
      if (node.data?.code) return { error: 'transform com código não é suportado' };
      try {
        return readPath(String(node.data?.expression ?? '.'), dado);
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'caminho inválido' };
      }
    }
    case 'output':
      return dado;
    default:
      return null;
  }
}

// Os demais tipos só repassam dado do usuário, que pode ter um campo `error` legítimo.
const NOS_QUE_FALHAM = new Set(['agent', 'crm_action', 'tool', 'transform', 'condition']);

/** Erro devolvido por um nó (`{ error }`); nulo quando o nó concluiu. */
function erroDoNo(tipo: string, out: unknown): string | null {
  if (!NOS_QUE_FALHAM.has(tipo) || !out || typeof out !== 'object' || Array.isArray(out))
    return null;
  const erro = (out as { error?: unknown }).error;
  return typeof erro === 'string' && erro ? erro : null;
}

Deno.serve(
  handlerComTelemetria('agent-workflow-runner', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const responder = (corpo: unknown, status: number) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    const isStream = req.headers.get('accept') === 'text/event-stream';
    const trace = startEdgeTrace(req, { rootName: 'agent-workflow-runner.handle' });
    const _rootSpan = trace.startSpan('agent-workflow-runner.handle', 'server');

    try {
      const auth = req.headers.get('Authorization');
      if (!auth) return responder({ error: 'Unauthorized' }, 401);

      const chaveDeServico = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
      const supa = createClient(requireEnv('SUPABASE_URL'), chaveDeServico);
      const userClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: auth } },
      });

      // O cron-executor chama com a service_role, que não representa usuário nenhum:
      // `getUser()` devolvia nulo e todo agendamento de workflow falhava.
      const chamadaDeServico = constantTimeEqual(auth, `Bearer ${chaveDeServico}`);
      let userId: string | null = null;
      if (!chamadaDeServico) {
        const {
          data: { user },
        } = await userClient.auth.getUser();
        if (!user) return responder({ error: 'Unauthorized' }, 401);
        userId = user.id;

        const recusa = await exigirCota(
          req,
          userClient,
          { ...RATE_LIMITS.heavy, name: 'agent-workflow-runner' },
          userId,
        );
        if (recusa) return recusa;
      }

      const parsed = await parseBody(req, WorkflowRunSchema);
      if (parsed.error) return parsed.error;
      const { workflow_id, workspace_id, input } = parsed.data;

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
      const autorizado =
        !!wf?.workspace_id &&
        (userId
          ? await validateWorkspaceMembership(supa, userId, wf.workspace_id)
          : wf.workspace_id === workspace_id);
      if (!autorizado) return responder({ error: 'Workflow não encontrado' }, 404);
      // Sem dono, o trace desta execução não aparece para ninguém.
      if (userId) registrarIdentidade(req, { userId, workspaceId: wf.workspace_id });

      // Só nó de agente gasta IA; fluxo sem ele não depende de orçamento.
      if ((wf.nodes || []).some((n: WFNode) => n.type === 'agent')) {
        const { data: budget } = await supa.rpc('check_budget', {
          p_workspace_id: wf.workspace_id,
        });
        if (budget?.configured && !budget.allowed) {
          return responder(
            { error: 'Orçamento do workspace esgotado', reason: budget.reason },
            402,
          );
        }
      }

      const { data: run, error: runErr } = await supa
        .from('agent_workflow_runs')
        .insert({
          workflow_id,
          workspace_id: wf.workspace_id,
          user_id: userId,
          status: 'running',
          input,
          created_by: userId,
        })
        .select()
        .single();
      if (runErr || !run) throw runErr ?? new Error('execução não registrada');

      const executar = async (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        send: (type: string, data: any) => Promise<void>,
      ): Promise<{ output: unknown; erro: string | null }> => {
        // Cada passo entra aqui assim que termina, inclusive o que falhou.
        const runTrace: StepTrace[] = [];
        let output: unknown = null;
        let erro: string | null = null;
        try {
          const lovableKey = requireEnv(AI_API_KEY_ENV);
          const nos: WFNode[] = wf.nodes || [];
          if (!nos.length) throw new Error('Workflow sem nós para executar');
          const rotulos = new Map(nos.map((n) => [n.id, n.data?.label || n.type]));
          output = await runGraph<WFNode>(
            nos,
            (wf.edges || []) as GraphEdge[],
            input,
            (node, ctx, dado) =>
              executeNode(
                node,
                ctx,
                dado,
                supa,
                userClient,
                lovableKey,
                wf.workspace_id,
                chamadaDeServico,
                userId,
                (wf.agent_id as string | null) ?? null,
              ),
            runTrace,
            {
              onStart: (node) => send('node_start', { id: node.id, label: rotulos.get(node.id) }),
              onStep: async (passo) => {
                await send('node_completed', passo);
                // Nó seguinte não roda sobre a falha do anterior (gravaria dado ruim no CRM).
                const falha = erroDoNo(passo.type, passo.output);
                if (falha) throw new Error(`${rotulos.get(passo.node_id)}: ${falha}`);
              },
            },
          );
        } catch (e) {
          erro = e instanceof Error ? e.message : String(e);
        }

        const { error: updErr } = await supa
          .from('agent_workflow_runs')
          .update({
            status: erro ? 'failed' : 'completed',
            error_message: erro,
            output,
            trace: runTrace,
            completed_at: new Date().toISOString(),
          })
          .eq('id', run.id);
        if (updErr) console.error('agent-workflow-runner: fecho não gravado:', updErr.message);
        return { output, erro };
      };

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
            await send('status', { message: 'Iniciando orquestração neural...', stage: 'start' });
            const { output, erro } = await executar(send);
            if (erro) await send('error', { message: erro, run_id: run.id });
            else await send('run_completed', { run_id: run.id, output });
          } catch (e) {
            // Cliente desconectou no meio: a execução já foi fechada em `executar`.
            console.warn('agent-workflow-runner: stream interrompido', e);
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

      // Sem SSE (tela e cron): executa até o fim e só responde 200 se todos os nós concluíram.
      const { output, erro } = await executar(async () => {});
      if (erro) {
        // O detalhe fica em `agent_workflow_runs.error_message`; 5xx não leva texto interno.
        console.error('agent-workflow-runner: execução falhou:', run.id, erro);
        return responder(
          { run_id: run.id, status: 'failed', error: 'A execução do workflow falhou' },
          502,
        );
      }
      return responder({ run_id: run.id, status: 'completed', output }, 200);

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
