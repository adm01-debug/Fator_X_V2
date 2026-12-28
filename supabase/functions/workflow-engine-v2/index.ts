import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  checkRateLimit,
  getRateLimitIdentifier,
  RATE_LIMITS,
  createRateLimitResponse,
  authenticateRequest,
  parseBody,
  redactPIIFromObject,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { WorkflowEngineV2Contracts } from '../_shared/contracts.ts';
import { abrirRetrato } from '../_shared/forensicSnapshot.ts';
import { grafoDasEtapas, montarGrafo, proximoNo, visitarLaco, type Grafo } from './grafo.ts';
import { executarNo, type Dependencias, type Estado } from './nos.ts';

// ═══ Constants ═══
const MAX_ITERATIONS = 50;
/** Teto de passos da execução inteira, com ou sem laço. */
const MAX_PASSOS = 500;
/** Workflow que chama outro que chama o primeiro gastaria IA sem fim. */
const PROFUNDIDADE_MAXIMA = 5;

type Json = Record<string, unknown>;
type Envio = (evento: Json) => void;

/** Quem executa e com que clientes. */
interface Sessao {
  supabaseUrl: string;
  anonKey: string;
  authHeader: string;
  usuario: { id: string; email?: string };
  /** Workspace da pessoa, para workflow antigo gravado sem o dele. */
  workspaceId: string | null;
  supabase: SupabaseClient;
  admin: SupabaseClient;
}

interface Execucao {
  runId: string;
  workspaceId: string;
  grafo: Grafo;
  state: Estado;
  tokens: number;
  custo: number;
  passos: number;
}

/** Recusa com o status que o chamador HTTP deve receber. */
class Recusa extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
  }
}

/** `cliente` é o do usuário, para a RLS dizer se ele enxerga o workflow. */
async function carregarWorkflow(
  s: Sessao,
  cliente: SupabaseClient,
  id: string,
): Promise<{ grafo: Grafo; workspaceId: string }> {
  // Load workflow
  const { data: workflow, error } = await cliente
    .from('workflows')
    .select('*')
    .eq('id', id)
    .single();
  if (error || !workflow) throw new Recusa('Workflow not found', 404);
  const workspaceId = (workflow.workspace_id as string | null) ?? s.workspaceId;
  if (!workspaceId) throw new Recusa('Workflow sem workspace', 409);

  let grafo = montarGrafo((workflow.config ?? {}) as Json);
  // If no graph nodes, fall back to sequential steps
  if (grafo.nodes.length === 0) {
    const { data: steps } = await cliente
      .from('workflow_steps')
      .select('*')
      .eq('workflow_id', id)
      .order('step_order', { ascending: true });
    grafo = grafoDasEtapas((steps ?? []) as Json[]);
  }
  if (grafo.nodes.length === 0) throw new Recusa('No nodes in workflow', 400);
  return { grafo, workspaceId };
}

/** Trilha de `/security/forensic-snapshots`: uma linha encadeada por decisão da execução. */
const retratoDe = (s: Sessao, x: Pick<Execucao, 'runId' | 'workspaceId'>) =>
  abrirRetrato({
    banco: s.admin,
    executionId: x.runId,
    workspaceId: x.workspaceId,
    limpar: redactPIIFromObject,
  });

const NOS_DE_IA = ['llm_call', 'agent', 'smolagent_runtime', 'knowledge', 'oracle'];

async function abrirExecucao(s: Sessao, workflowId: string, input: string): Promise<Execucao> {
  const { grafo, workspaceId } = await carregarWorkflow(s, s.supabase, workflowId);
  const { data: run, error } = await s.supabase
    .from('workflow_runs')
    .insert({
      workflow_id: workflowId,
      // Os dois são exigidos pela policy: sem eles o fluxo rodava e não ficava registrado.
      workspace_id: workspaceId,
      user_id: s.usuario.id,
      status: 'running',
      total_steps: grafo.nodes.length,
      input: { input },
    })
    .select('id')
    .single();
  if (error || !run) {
    console.error('workflow-engine-v2: execução não registrada', error?.message);
    throw new Recusa('A execução não pôde ser registrada', 500);
  }
  return {
    runId: String(run.id),
    workspaceId,
    grafo,
    state: {
      _current_node: grafo.entry_node,
      _history: [],
      _iteration_count: {},
      _output: '',
      input,
    },
    tokens: 0,
    custo: 0,
    passos: 0,
  };
}

/** Aprova quem administra o workspace ou quem o próprio bloco de aprovação nomeou. */
async function podeAprovar(
  s: Sessao,
  workspaceId: unknown,
  pendente: Json | null,
): Promise<boolean> {
  const { data: admin, error } = await s.supabase.rpc('is_workspace_admin', {
    _user_id: s.usuario.id,
    _workspace_id: workspaceId,
  });
  if (error) throw error;
  if (admin === true) return true;
  const nomeados = Array.isArray(pendente?.approvers) ? pendente.approvers.map(String) : [];
  const email = s.usuario.email?.toLowerCase();
  return nomeados.some((n) => n === s.usuario.id || (!!email && n.toLowerCase() === email));
}

/** Retoma só o que está parado esperando aprovação, e só para quem pode aprovar. */
async function retomarExecucao(
  s: Sessao,
  workflowId: string,
  runId: string,
  feedback: string,
): Promise<Execucao> {
  const { data: run } = await s.supabase
    .from('workflow_runs')
    .select('*')
    .eq('id', runId)
    .eq('workflow_id', workflowId)
    .maybeSingle();
  if (!run) throw new Recusa('Run not found', 404);
  if (run.status !== 'awaiting_approval') {
    throw new Recusa('Esta execução não está aguardando aprovação', 409);
  }
  const gravado = (run.output ?? {}) as { state?: Estado; pending_approval?: Json };
  if (!(await podeAprovar(s, run.workspace_id, gravado.pending_approval ?? null))) {
    throw new Recusa('Você não pode aprovar esta execução', 403);
  }

  // A RLS só mostra o workflow ao dono; o papel de quem aprova já foi conferido acima.
  const { grafo, workspaceId } = await carregarWorkflow(s, s.admin, workflowId);
  const portao = grafo.nodes.find((n) => n.id === gravado.pending_approval?.node_id);
  if (!gravado.state || !portao) {
    throw new Recusa('O bloco de aprovação não existe mais no workflow', 409);
  }
  const state = gravado.state;
  state[`${portao.id}_approval`] = {
    approved_by: s.usuario.id,
    approved_at: new Date().toISOString(),
    feedback,
  };
  // Segue depois do portão: voltar para ele pararia de novo no mesmo lugar.
  state._current_node = proximoNo(portao, grafo, state);

  // Duas aprovações ao mesmo tempo rodariam o resto do fluxo duas vezes.
  const { data: assumida, error } = await s.admin
    .from('workflow_runs')
    .update({ status: 'running' })
    .eq('id', runId)
    .eq('status', 'awaiting_approval')
    .select('id');
  if (error) throw error;
  if (!assumida?.length) throw new Recusa('Esta execução já foi retomada', 409);
  await retratoDe(s, { runId, workspaceId })({
    tipo: 'approval_request',
    motivo: `"${portao.label}" aprovado`,
    antes: gravado.pending_approval,
    depois: state[`${portao.id}_approval`],
    metadata: { node_id: portao.id, node_type: portao.type },
  });
  return {
    runId,
    workspaceId,
    grafo,
    state,
    tokens: Number(run.total_tokens) || 0,
    custo: Number(run.total_cost_usd) || 0,
    passos: Number(run.current_step) || 0,
  };
}

/** Percorre o grafo até o fim, uma aprovação ou um erro; o resultado é sempre gravado. */
async function percorrer(s: Sessao, x: Execucao, send: Envio, profundidade: number): Promise<Json> {
  const { runId, grafo, state } = x;
  const deps: Dependencias = {
    supabaseUrl: s.supabaseUrl,
    anonKey: s.anonKey,
    authHeader: s.authHeader,
    workspaceId: x.workspaceId,
    userId: s.usuario.id,
    runId,
    supabase: s.supabase,
    admin: s.admin,
    rodarWorkflow: async (id, entrada) => {
      if (profundidade >= PROFUNDIDADE_MAXIMA) {
        throw new Error(`limite de ${PROFUNDIDADE_MAXIMA} workflows encadeados`);
      }
      return percorrer(s, await abrirExecucao(s, id, entrada), () => {}, profundidade + 1);
    },
  };

  const registrar = retratoDe(s, x);
  const gravar = async (campos: Json): Promise<string | null> => {
    // Quem aprova pode não ser o dono da linha, e a policy só deixa o dono ou o admin atualizar.
    const { error } = await s.admin
      .from('workflow_runs')
      .update({
        current_step: x.passos,
        total_cost_usd: x.custo,
        total_tokens: x.tokens,
        output: { state: { ...state, _history: state._history.slice(-20) } },
        ...campos,
      })
      .eq('id', runId);
    if (error) console.error('workflow-engine-v2: execução não atualizada', error.message);
    return error?.message ?? null;
  };
  const resumo = () => ({
    run_id: runId,
    cost: x.custo,
    tokens: x.tokens,
    stepsExecuted: x.passos,
  });

  let atual = '';
  try {
    for (let visitas = 0; state._current_node; visitas++) {
      if (visitas >= MAX_PASSOS) throw new Error(`limite de ${MAX_PASSOS} passos por execução`);
      const node = grafo.nodes.find((n) => n.id === state._current_node);
      if (!node || node.type === 'end') {
        // A saída desenhada dentro de um laço encerra a volta, não a execução.
        state._current_node = (node && state._loops?.at(-1)) || '';
        continue;
      }
      atual = node.label;
      send({ event: 'node_start', node_id: node.id, label: node.label, type: node.type });
      state._history.push(node.id);

      if (node.type === 'loop') {
        state._current_node = visitarLaco(node, grafo, state) || state._loops?.at(-1) || '';
        continue;
      }

      // Cycle detection
      state._iteration_count[node.id] = (state._iteration_count[node.id] || 0) + 1;
      if (state._iteration_count[node.id] > MAX_ITERATIONS) throw new Error('ciclo sem saída');

      if (node.type === 'hitl_gate') {
        const falha = await gravar({
          status: 'awaiting_approval',
          output: {
            state,
            pending_approval: {
              node_id: node.id,
              label: node.label,
              approvers: node.config.approvers ?? [],
              message: node.config.message ?? '',
              context: String(state._output ?? '').substring(0, 500),
            },
          },
        });
        // Sem a pausa gravada ninguém encontraria a execução para aprovar.
        if (falha) throw new Error('a pausa para aprovação não foi gravada');
        await registrar({
          tipo: 'approval_request',
          motivo: `"${node.label}" parou para aprovação`,
          antes: { entrada: state._output },
          depois: { situacao: 'awaiting_approval', aprovadores: node.config.approvers ?? [] },
          metadata: { node_id: node.id, node_type: node.type },
        });
        send({ event: 'hitl_paused', run_id: runId, node_id: node.id });
        return { status: 'awaiting_approval', ...resumo() };
      }

      const entrada = state._output || state.input;
      if (node.type !== 'conditional') {
        const r = await executarNo(node, state, deps);
        state._output = r.saida;
        state[`${node.id}_output`] = r.saida;
        for (const [chave, valor] of Object.entries(r.extras ?? {})) {
          state[`${node.id}_${chave}`] = valor;
        }
        x.tokens += r.tokens ?? 0;
        x.custo += r.custo ?? 0;
      }
      send({ event: 'node_end', node_id: node.id, output: state._output });
      x.passos++;
      state._current_node = proximoNo(node, grafo, state);
      const seguinte = grafo.nodes.find((n) => n.id === state._current_node);
      await registrar({
        tipo:
          node.type === 'conditional'
            ? 'workflow_step'
            : NOS_DE_IA.includes(node.type)
              ? 'llm_inference'
              : 'tool_call',
        motivo: `"${node.label}" concluído; segue para ${seguinte ? `"${seguinte.label}"` : 'o fim'}`,
        antes: { entrada },
        depois: { saida: state._output, proximo: state._current_node || null },
        agentId: typeof node.config.agent_id === 'string' ? node.config.agent_id : null,
        metadata: { node_id: node.id, node_type: node.type, custo_usd_acumulado: x.custo },
      });
      await gravar({});
    }

    atual = '';
    const semFecho = await gravar({ status: 'completed', completed_at: new Date().toISOString() });
    // Sem o fecho gravado, o histórico mostraria a execução em andamento para sempre.
    if (semFecho) {
      throw new Error('as etapas rodaram, mas a conclusão não foi gravada no histórico');
    }
    send({ event: 'run_completed', run_id: runId, output: state._output, cost: x.custo });
    return { status: 'completed', output: state._output, ...resumo() };
  } catch (e) {
    const motivo = `${atual ? `"${atual}": ` : ''}${e instanceof Error ? e.message : String(e)}`;
    await registrar({
      tipo: 'state_mutation',
      motivo: `Execução falhou: ${motivo}`,
      antes: { entrada: state._output || state.input },
      depois: { situacao: 'failed' },
    });
    await gravar({ status: 'failed', error: motivo, completed_at: new Date().toISOString() });
    send({ event: 'error', run_id: runId, message: motivo });
    return { status: 'failed', error: motivo, ...resumo() };
  }
}

serve(
  handlerComTelemetria('workflow-engine-v2', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    // Rate limiting (Etapa 14)
    const identifier = await getRateLimitIdentifier(req);
    const rate = checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

    // Etapa 022 do docs/qa/04-PLANO.md: a linha
    //   const authHeader = req.headers.get('Authorization') || `Bearer ${anonKey}`
    // tratava AUSENCIA de credencial como credencial `anon` valida (mesma forma do
    // SEC-05 em a2a-server:235), e esse header fabricado era repassado a cada no do
    // grafo que chama outra function — propagando identidade inventada pelo motor
    // inteiro. Agora o motor exige um usuario de verdade e propaga o header dele.
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const authHeader = req.headers.get('Authorization')!;

    try {
      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
      const supabase = createClient(supabaseUrl, supabaseKey, {
        global: { headers: { Authorization: authHeader } },
      });

      // Antes devolvia 400 `{ error: 'Invalid input', details: flatten() }` (e corpo não-JSON
      // caía no catch como 500); agora o 422 canônico `{ error, code, message, fields[] }`.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        WorkflowEngineV2Contracts,
        { defaultVersion: 'v1' },
      );
      if (validationError) return validationError;
      const { workflow_id, input, resume_run_id } = parsed!;

      const streamRequested = req.headers.get('accept') === 'text/event-stream';

      const sessao: Sessao = {
        supabaseUrl,
        anonKey: supabaseKey,
        authHeader,
        usuario: auth.user,
        workspaceId: auth.workspaceId,
        supabase,
        admin: auth.supabaseAdmin,
      };
      const execucao = resume_run_id
        ? await retomarExecucao(sessao, workflow_id, resume_run_id, input)
        : await abrirExecucao(sessao, workflow_id, input);

      if (streamRequested) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            // Quem fechou a aba não interrompe a execução nem o registro dela.
            const semStream = (acao: () => void) => {
              try {
                acao();
              } catch {
                /* stream já fechado */
              }
            };
            const send: Envio = (data) =>
              semStream(() =>
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)),
              );
            send({ event: 'run_start', run_id: execucao.runId });
            await percorrer(sessao, execucao, send, 0);
            semStream(() => controller.close());
          },
        });
        return new Response(stream, {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'text/event-stream' },
        });
      }

      return jsonResponse(req, await percorrer(sessao, execucao, () => {}, 0));
    } catch (e) {
      if (e instanceof Recusa) return jsonResponse(req, { error: e.message }, e.status);
      console.error('workflow-engine-v2 error:', e);
      return jsonResponse(req, { error: 'Internal server error' }, 500);
    }
  }),
);
