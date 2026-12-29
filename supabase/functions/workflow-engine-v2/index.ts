import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  checkRateLimit,
  getRateLimitIdentifier,
  RATE_LIMITS,
  deliverWebhook,
  createRateLimitResponse,
  authenticateRequest,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { WorkflowEngineV2Contracts } from '../_shared/contracts.ts';

// ═══ Types ═══
interface GraphNode {
  id: string;
  type: string;
  label: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  config: Record<string, any>;
}

interface GraphEdge {
  from: string;
  to: string;
  condition?: string;
}

interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  entry_node: string;
}

interface WorkflowState {
  _current_node: string;
  _history: string[];
  _iteration_count: Record<string, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  _output: any;
  input: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  [key: string]: any;
}

// ═══ Constants ═══
const MAX_ITERATIONS = 50;
const STEP_TIMEOUT_MS = 30000;
const _SPACE_TIMEOUT = 120000;

// ═══ Helpers ═══
function safeEvalCondition(condition: string, state: WorkflowState): boolean {
  const output = String(state._output || '').toLowerCase();
  const cond = condition.toLowerCase();
  if (cond.includes('contains:')) {
    const search = cond.split('contains:')[1]?.trim();
    return output.includes(search || '');
  }
  if (cond === 'default' || cond === 'else') return true;
  if (cond.startsWith('length>')) {
    const threshold = parseInt(cond.split('>')[1] || '0');
    return output.length > threshold;
  }
  return false;
}

serve(handlerComTelemetria('workflow-engine-v2', async (req) => {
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

  // Preenchido quando há uma execução aberta: sem isso, um erro a deixava `running` para sempre.
  let registrarFalha: ((mensagem: string) => Promise<void>) | undefined;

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

    // Load workflow
    const { data: workflow, error: wfErr } = await supabase
      .from('workflows')
      .select('*')
      .eq('id', workflow_id)
      .single();
    if (wfErr || !workflow) return jsonResponse(req, { error: 'Workflow not found' }, 404);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    const wfConfig = (workflow.config || {}) as Record<string, any>;
    const graph: WorkflowGraph = {
      // O formulário e o canvas gravam rótulo e configuração em `data` (React Flow).
      nodes: ((wfConfig.nodes as Array<GraphNode & { data?: Partial<GraphNode> }>) || []).map(
        (n) => ({
          ...n,
          label: n.label ?? n.data?.label ?? n.id,
          config: n.config ?? n.data?.config ?? {},
        }),
      ),
      // O editor (WorkflowsPage.tsx) grava source/target no formato do React Flow;
      // o motor lia from/to. Sem esta normalizacao nenhuma aresta casava com o no
      // atual e todo workflow executado parava no primeiro passo.
      edges: ((wfConfig.edges as Record<string, unknown>[]) || [])
        .map((e) => e as unknown as GraphEdge & { source?: string; target?: string })
        .map((e) => ({
          ...e,
          from: e.from ?? e.source ?? '',
          to: e.to ?? e.target ?? '',
        }))
        .filter((e) => e.from && e.to),
      entry_node: (wfConfig.entry_node as string) || 'step_0',
    };

    // If no graph nodes, fall back to sequential steps
    if (graph.nodes.length === 0) {
      const { data: steps } = await supabase
        .from('workflow_steps')
        .select('*')
        .eq('workflow_id', workflow_id)
        .order('step_order', { ascending: true });
      if (steps && steps.length > 0) {
        for (let i = 0; i < steps.length; i++) {
          graph.nodes.push({
            id: `step_${i}`,
            type: 'llm_call',
            label: steps[i].name,
            config: { role: steps[i].role, agent_id: steps[i].agent_id },
          });
          if (i > 0) graph.edges.push({ from: `step_${i - 1}`, to: `step_${i}` });
        }
        graph.nodes.push({ id: 'end', type: 'end', label: 'End', config: {} });
        graph.edges.push({ from: `step_${steps.length - 1}`, to: 'end' });
        graph.entry_node = 'step_0';
      }
    }

    if (graph.nodes.length === 0) return jsonResponse(req, { error: 'No nodes in workflow' }, 400);

    // Initialize or resume state
    let state: WorkflowState;
    let runId: string;
    let totalTokens = 0,
      totalCost = 0,
      stepsExecuted = 0;

    // O PostgREST não lança: sem olhar `error`, a execução seguia sem histórico.
    const gravar = async (consulta: PromiseLike<{ error: { message: string } | null }>) => {
      const { error } = await consulta;
      if (error) {
        console.error('workflow-engine-v2 não gravou a execução:', error.message);
        throw new Error('Não foi possível gravar o histórico da execução');
      }
    };

    if (resume_run_id) {
      const { data: existingRun } = await supabase
        .from('workflow_runs')
        .select('*')
        .eq('id', resume_run_id)
        .single();
      if (!existingRun) return jsonResponse(req, { error: 'Run not found' }, 404);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
      const existingOutput = existingRun.output as Record<string, any> | null;
      state = (existingOutput?.state as WorkflowState) || {
        _current_node: graph.entry_node,
        _history: [],
        _iteration_count: {},
        _output: '',
        input,
      };
      runId = existingRun.id;
      // Só execução pausada é retomada: a troca condicional barra aprovar duas vezes
      // ou aprovar o que já foi rejeitado.
      const { data: retomada, error: resumeErr } = await supabase
        .from('workflow_runs')
        .update({ status: 'running' })
        .eq('id', runId)
        .eq('status', 'awaiting_approval')
        .select('id');
      if (resumeErr) throw new Error(resumeErr.message);
      if (!retomada?.length)
        return jsonResponse(req, { error: 'Esta execução não está aguardando aprovação' }, 409);
      // A aprovação libera o portão: retomar no próprio nó pausaria de novo.
      if (existingOutput?.pending_approval?.node_id === state._current_node) {
        state._current_node = graph.edges.find((e) => e.from === state._current_node)?.to ?? '';
      }
      totalTokens = existingRun.total_tokens || 0;
      totalCost = Number(existingRun.total_cost_usd) || 0;
      stepsExecuted = existingRun.current_step || 0;
    } else {
      state = {
        _current_node: graph.entry_node,
        _history: [],
        _iteration_count: {},
        _output: '',
        input,
      };
      const { data: run, error: runErr } = await supabase
        .from('workflow_runs')
        .insert({
          workflow_id,
          // A RLS de insert exige os dois e o banco não tem default.
          workspace_id: workflow.workspace_id,
          user_id: auth.user.id,
          status: 'running',
          total_steps: graph.nodes.length,
        })
        .select('id')
        .single();
      if (runErr || !run) {
        console.error('workflow-engine-v2 não criou a execução:', runErr?.message);
        return jsonResponse(req, { error: 'Não foi possível registrar a execução do workflow' }, 500);
      }
      runId = run.id;
    }

    registrarFalha = (mensagem) =>
      gravar(
        supabase
          .from('workflow_runs')
          .update({ status: 'failed', error: mensagem, completed_at: new Date().toISOString() })
          .eq('id', runId),
      ).catch(() => undefined); // `gravar` já registrou; o erro original é o que vale.

    const gatewayUrl = `${supabaseUrl}/functions/v1/llm-gateway`;
    const executeStep = async (node: GraphNode): Promise<void> => {
      // `executor` é o tipo que o formulário de criação grava (WorkflowsPage).
      if (node.type === 'llm_call' || node.type === 'executor') {
        const model = (node.config.model as string) || 'claude-sonnet-4-20250514';
        const systemPrompt =
          (node.config.system_prompt as string) ||
          `You are "${node.label}" in a workflow. ${node.config.role || ''}`;
        const resp = await fetch(gatewayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: (state._output as string) || state.input || '' },
            ],
            temperature: (node.config.temperature as number) || 0.7,
            max_tokens: (node.config.max_tokens as number) || 2000,
          }),
          signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
        });
        // Sem isto, o gateway recusando (orçamento, provedor) virava etapa vazia "concluída".
        if (!resp.ok) throw new Error(`Etapa "${node.label}": llm-gateway respondeu ${resp.status}`);
        const result = await resp.json();
        state._output = result.content || '';
        state[`${node.id}_output`] = state._output;
        totalTokens += result.tokens?.total || 0;
        totalCost += result.cost_usd || 0;
      } else if (node.type === 'tool_call') {
        const toolType = (node.config.tool_type as string) || 'hf_inference';
        const hfToken = Deno.env.get('HF_API_TOKEN');

        if (toolType === 'hf_inference' && hfToken) {
          const hfModel = (node.config.hf_model as string) || 'dslim/bert-base-NER';
          const hfTask = (node.config.hf_task as string) || 'token-classification';
          const inputText = (state._output as string) || state.input || '';
          const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${hfModel}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
            body: JSON.stringify(
              hfTask === 'zero-shot-classification'
                ? {
                    inputs: inputText.substring(0, 1000),
                    parameters: {
                      candidate_labels: (node.config.labels as string[]) || [
                        'positive',
                        'negative',
                        'neutral',
                      ],
                    },
                  }
                : { inputs: inputText.substring(0, 2000) },
            ),
            signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
          });
          const result = await resp.json();
          state._output = JSON.stringify(result, null, 2);
          state[`${node.id}_output`] = state._output;
        } else if (toolType === 'webhook' && node.config.webhook_url) {
          const webhookResult = await deliverWebhook({
            url: node.config.webhook_url as string,
            secret: node.config.webhook_secret as string | undefined,
            event: 'workflow.webhook',
            payload: {
              event: 'workflow.webhook',
              timestamp: new Date().toISOString(),
              data: { input: state._output || state.input, node_id: node.id, run_id: runId },
            },
            timeoutMs: STEP_TIMEOUT_MS,
            retries: 2,
          });
          if (!webhookResult.success) {
            throw new Error(`Webhook delivery failed: ${webhookResult.error}`);
          }
          // Output do webhook está no payload (resposta em data.output se o receiver retornar)
          state._output = JSON.stringify({ delivered: true, attempts: webhookResult.attempts });
          state[`${node.id}_output`] = state._output;
        } else if (toolType === 'edge_function' && node.config.function_name) {
          const resp = await fetch(`${supabaseUrl}/functions/v1/${node.config.function_name}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
              apikey: supabaseKey,
            },
            body: JSON.stringify({
              action: node.config.function_action,
              text: (state._output as string) || state.input || '',
              // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
              ...((node.config.extra_params as Record<string, any>) || {}),
            }),
            signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
          });
          const result = await resp.json();
          state._output = typeof result === 'string' ? result : JSON.stringify(result);
          state[`${node.id}_output`] = state._output;
        } else if (toolType === 'smolagent') {
          const task =
            (node.config.task as string) || (state._output as string) || state.input || '';
          const tools = (node.config.available_tools as string[]) || [];
          const agentModel = (node.config.model as string) || 'huggingface/Qwen/Qwen3-30B-A3B';
          const toolDescriptions =
            tools.length > 0
              ? `\nAvailable tools: ${tools.join(', ')}\nCall tools with: result = tool_name(args)`
              : '';

          const resp = await fetch(gatewayUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
              apikey: supabaseKey,
            },
            body: JSON.stringify({
              model: agentModel,
              messages: [
                {
                  role: 'system',
                  content: `You are a smolagent — a code-first AI agent. Given a task, write Python code to solve it.\nYou can use: print(), len(), sorted(), json, math, datetime, re.${toolDescriptions}\nAssign the final result to a variable called 'result'.\nRespond with:\n1. Code block\n2. "RESULT:" followed by the expected output`,
                },
                { role: 'user', content: `Task: ${task}` },
              ],
              temperature: 0.2,
              max_tokens: 2000,
            }),
            signal: AbortSignal.timeout(STEP_TIMEOUT_MS),
          });
          const smolResult = await resp.json();
          const smolOutput = smolResult.content || '';
          const resultMatch = smolOutput.match(/RESULT:\s*([\s\S]*?)$/i);
          state._output = resultMatch ? resultMatch[1].trim() : smolOutput;
          state[`${node.id}_output`] = state._output;
          state[`${node.id}_code`] = smolOutput;
          totalTokens += smolResult.tokens?.total || 0;
          totalCost += smolResult.cost_usd || 0;
        }
      } else if (node.type === 'smolagent_runtime') {
        const agentTask =
          (node.config.task as string) || (state._output as string) || state.input || '';
        const resp = await fetch(`${supabaseUrl}/functions/v1/smolagent-runtime`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            action: node.config.tool_names ? 'run_with_tools' : 'run',
            task: agentTask,
            model: node.config.model || 'huggingface/Qwen/Qwen3-30B-A3B',
            max_steps: node.config.max_steps || 8,
            tool_names: node.config.tool_names,
          }),
          signal: AbortSignal.timeout(120000),
        });
        const agentResult = await resp.json();
        state._output = agentResult.answer || JSON.stringify(agentResult);
        state[`${node.id}_output`] = state._output;
        state[`${node.id}_steps`] = agentResult.steps;
        totalTokens += agentResult.total_tokens || 0;
        totalCost += agentResult.total_cost_usd || 0;
      }
    };

    if (streamRequested) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
          const send = (data: any) =>
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
          send({ event: 'run_start', run_id: runId });

          try {
            while (state._current_node && state._current_node !== '') {
              const node = graph.nodes.find((n) => n.id === state._current_node);
              if (!node || node.type === 'end') break;

              send({ event: 'node_start', node_id: node.id, label: node.label, type: node.type });

              // Cycle detection
              state._iteration_count[node.id] = (state._iteration_count[node.id] || 0) + 1;
              if (state._iteration_count[node.id] > MAX_ITERATIONS)
                throw new Error(`Cycle limit reached at "${node.label}"`);

              state._history.push(node.id);

              if (node.type === 'hitl_gate') {
                await gravar(
                  supabase
<<<<<<< HEAD
                  .from('workflow_runs')
                  .update({
                    status: 'awaiting_approval',
                    current_step: stepsExecuted,
                    output: {
                      state,
                      pending_approval: {
                        node_id: node.id,
                        label: node.label,
                        context: (state._output as string)?.substring(0, 500),
                      },
                    },
                  })
=======
                    .from('workflow_runs')
                    .update({
                      status: 'awaiting_approval',
                      current_step: stepsExecuted,
                      output: {
                        state,
                        pending_approval: {
                          node_id: node.id,
                          label: node.label,
                          context: (state._output as string)?.substring(0, 500),
                        },
                      },
                    })
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
                    .eq('id', runId),
                );
                send({ event: 'hitl_paused', node_id: node.id });
                // `break` cairia no `completed` logo abaixo e apagaria a pausa.
                return;
              }

              await executeStep(node);

              send({ event: 'node_end', node_id: node.id, output: state._output });

              stepsExecuted++;
              await gravar(
                supabase
<<<<<<< HEAD
                .from('workflow_runs')
                .update({
                  current_step: stepsExecuted,
                    total_cost_usd: totalCost,
                  total_tokens: totalTokens,
                  output: { state: { ...state, _history: state._history.slice(-20) } },
                })
=======
                  .from('workflow_runs')
                  .update({
                    current_step: stepsExecuted,
                    total_cost_usd: totalCost,
                    total_tokens: totalTokens,
                    output: { state: { ...state, _history: state._history.slice(-20) } },
                  })
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
                  .eq('id', runId),
              );

              // Resolve next node
              const outEdges = graph.edges.filter((e) => e.from === node.id);
              if (outEdges.length === 0) break;

              let nextNode: string | null = null;
              if (node.type === 'conditional') {
                for (const edge of outEdges) {
                  if (edge.condition && safeEvalCondition(edge.condition, state)) {
                    nextNode = edge.to;
                    break;
                  }
                }
                if (!nextNode) nextNode = outEdges.find((e) => !e.condition)?.to || outEdges[0].to;
              } else {
                nextNode = outEdges[0].to;
              }
              state._current_node = nextNode || '';
            }

            await gravar(
              supabase
<<<<<<< HEAD
              .from('workflow_runs')
=======
                .from('workflow_runs')
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
                .update({ status: 'completed', completed_at: new Date().toISOString() })
                .eq('id', runId),
            );
            send({ event: 'run_completed', output: state._output, cost: totalCost });
          } catch (e) {
            const errMsg = (e as Error).message;
            await registrarFalha?.(errMsg);
            send({ event: 'error', message: errMsg });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        headers: { ...getCorsHeaders(req), 'Content-Type': 'text/event-stream' },
      });
    }

    // Standard execution for non-stream
    while (state._current_node && state._current_node !== '') {
      const node = graph.nodes.find((n) => n.id === state._current_node);
      if (!node || node.type === 'end') break;

      state._iteration_count[node.id] = (state._iteration_count[node.id] || 0) + 1;
      if (state._iteration_count[node.id] > MAX_ITERATIONS) {
        await registrarFalha(`Cycle limit reached at "${node.label}"`);
        return jsonResponse(req, { error: `Cycle limit reached at "${node.label}"` }, 400);
      }

      state._history.push(node.id);

      if (node.type === 'hitl_gate') {
        await gravar(
          supabase
<<<<<<< HEAD
          .from('workflow_runs')
          .update({
            status: 'awaiting_approval',
            current_step: stepsExecuted,
              total_cost_usd: totalCost,
              total_tokens: totalTokens,
            output: { state, pending_approval: { node_id: node.id, label: node.label } },
          })
=======
            .from('workflow_runs')
            .update({
              status: 'awaiting_approval',
              current_step: stepsExecuted,
              total_cost_usd: totalCost,
              total_tokens: totalTokens,
              output: { state, pending_approval: { node_id: node.id, label: node.label } },
            })
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
            .eq('id', runId),
        );
        return jsonResponse(req, { status: 'awaiting_approval', run_id: runId });
      }

      await executeStep(node);
      stepsExecuted++;

      const outEdges = graph.edges.filter((e) => e.from === node.id);
      if (outEdges.length === 0) break;

      let nextNode: string | null = null;
      if (node.type === 'conditional') {
        for (const edge of outEdges) {
          if (edge.condition && safeEvalCondition(edge.condition, state)) {
            nextNode = edge.to;
            break;
          }
        }
        if (!nextNode) nextNode = outEdges.find((e) => !e.condition)?.to || outEdges[0].to;
      } else {
        nextNode = outEdges[0].to;
      }
      state._current_node = nextNode || '';
    }

    await gravar(
      supabase
<<<<<<< HEAD
      .from('workflow_runs')
      .update({
        status: 'completed',
          completed_at: new Date().toISOString(),
          current_step: stepsExecuted,
          total_cost_usd: totalCost,
        total_tokens: totalTokens,
          output: { state },
      })
=======
        .from('workflow_runs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          current_step: stepsExecuted,
          total_cost_usd: totalCost,
          total_tokens: totalTokens,
          output: { state },
        })
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
        .eq('id', runId),
    );
    return jsonResponse(req, {
      status: 'completed',
      run_id: runId,
      output: state._output,
      cost: totalCost,
      tokens: totalTokens,
      stepsExecuted,
    });
  } catch (e) {
    console.error('workflow-engine-v2 error:', e);
    await registrarFalha?.((e as Error).message);
    return jsonResponse(req, { error: 'Internal server error' }, 500);
  }
}));
