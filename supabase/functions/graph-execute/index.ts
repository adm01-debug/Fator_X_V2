// Multi-Agent Graph Executor (LangGraph-style BFS)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { fetchWithTimeout, withRetry } from '../_shared/retry.ts';
import { checkIdempotency, saveIdempotency } from '../_shared/idempotency.ts';
import {
  appendSkillsAndSkillbookToPrompt,
  loadAgentSkills,
  loadAgentSkillbook,
  recordSkillUsageOutcome,
  type RuntimeSkill,
  type SkillbookEntry,
} from '../_shared/skills.ts';

import {
  exigirCota,
  RATE_LIMITS,
  requireEnv,
  getCorsHeaders,
  parseBody,
} from '../_shared/mod.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  aiCostUsd,
  registrarConsumoLlm,
  type AiUsage,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { GraphExecuteContracts } from '../_shared/contracts.ts';
import { evaluateExpression } from '../_shared/safe-expression.ts';

const MAX_NODES = 15;
const LOVABLE_KEY = Deno.env.get(AI_API_KEY_ENV) ?? '';
const SUPABASE_URL = requireEnv('SUPABASE_URL');
const SERVICE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

interface GraphNode {
  id: string;
  agent_id?: string | null;
  role?: string;
  label?: string;
  position?: { x: number; y: number };
}
interface GraphEdge {
  from: string;
  to: string;
  condition?: string;
}

/** O provedor recusou o pedido em si (prompt grande ou inválido), e não por estar fora ou sem saldo. */
class PedidoRecusado extends Error {}

/** Registra o consumo de cada chamada; definido por execução, que é quem conhece o workspace. */
type AoConsumir = (usage: AiUsage | undefined, agentId?: string | null) => Promise<void>;

async function callLLM(
  systemPrompt: string,
  userInput: string,
  aoConsumir: AoConsumir,
  agentId?: string | null,
): Promise<{ text: string; latency: number; cost_cents: number }> {
  const start = Date.now();
  const res = await withRetry(
    () =>
      fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        timeoutMs: 60_000,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LOVABLE_KEY}` },
        body: JSON.stringify({
          ...AI_CHAT_DEFAULTS,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userInput },
          ],
        }),
      }),
    { attempts: 3, baseMs: 300 },
  );
  if (!res.ok) {
    const errText = await res.text();
    const motivo = `LLM error ${res.status}: ${errText}`;
    throw [400, 413, 422].includes(res.status) ? new PedidoRecusado(motivo) : new Error(motivo);
  }
  const data = await res.json();
  await aoConsumir(data.usage, agentId);
  const text = data.choices?.[0]?.message?.content ?? '';
  // Preço da tabela única, em centavos de dólar com fração: arredondar por nó cobrava 1
  // centavo de cada um. A coluna é inteira, então o arredondamento é um só, no total.
  const custoUsd = aiCostUsd(
    AI_CHAT_DEFAULTS.model,
    data.usage?.prompt_tokens ?? 0,
    data.usage?.completion_tokens ?? 0,
  );
  return { text, latency: Date.now() - start, cost_cents: (custoUsd ?? 0) * 100 };
}

/** `output.nota >= 7` é regra; "se o cliente aprovar" é texto, e quem interpreta é o modelo. */
const ehExpressao = (condicao: string) =>
  /^\s*[!(]*\s*(output|input)\b/.test(condicao) || /[=<>]=|[<>]/.test(condicao);

/** Resultado da regra; nulo quando a condição é texto livre ou não dá para avaliar. */
function avaliarCondicao(condicao: string | undefined, output: string, input: string) {
  if (!condicao?.trim() || !ehExpressao(condicao)) return null;
  const valor = (texto: string): unknown => {
    try {
      return JSON.parse(texto);
    } catch {
      return texto;
    }
  };
  try {
    return !!evaluateExpression(condicao, { output: valor(output), input: valor(input) });
  } catch {
    return null;
  }
}

/** Próximo nó, ou vazio quando nenhuma saída se aplica e o grafo termina aqui. */
async function chooseNextNode(
  currentOutput: string,
  currentInput: string,
  todas: { node: GraphNode; condition?: string }[],
  aoConsumir: AoConsumir,
): Promise<string> {
  // Regra se avalia, não se pergunta ao modelo: a verdadeira vence e a falsa sai da lista.
  const avaliadas = todas.map((c) => ({
    ...c,
    vale: avaliarCondicao(c.condition, currentOutput, currentInput),
  }));
  const verdadeira = avaliadas.find((c) => c.vale === true);
  if (verdadeira) return verdadeira.node.id;
  const candidates = avaliadas.filter((c) => c.vale !== false);
  if (candidates.length === 0) return '';
  if (candidates.length === 1) return candidates[0].node.id;
  const prompt = `Based on the previous agent output, decide which path to take next. Reply ONLY with the chosen node id.\n\nPrevious output: ${currentOutput.slice(0, 800)}\n\nOptions:\n${candidates.map((c) => `- ${c.node.id} (${c.node.label || c.node.role || 'node'})${c.condition ? ': ' + c.condition : ''}`).join('\n')}`;
  const { text } = await callLLM(
    'You are a routing decision engine. Reply with exactly one node id from the list.',
    prompt,
    aoConsumir,
  );
  const cleaned = text.trim().replace(/[`"']/g, '').split(/\s|\n/)[0];
  return candidates.find((c) => c.node.id === cleaned)?.node.id ?? candidates[0].node.id;
}

Deno.serve(handlerComTelemetria('graph-execute', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  // Só existe depois que a execução foi registrada: antes disso não há linha a fechar.
  let fecharComoFalha: ((motivo: string) => Promise<void>) | null = null;

  try {
    const auth = req.headers.get('Authorization');
    if (!auth)
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);
    const userClient = createClient(SUPABASE_URL, requireEnv('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: auth } },
    });
    const { data: userData } = await userClient.auth.getUser();
    const user = userData?.user;
    if (!user)
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    // Depois do login de propósito: sem o id do usuário a cota era uma só para o produto todo.
    const recusa = await exigirCota(
      req,
      userClient,
      { ...RATE_LIMITS.heavy, name: 'graph-execute' },
      user.id,
    );
    if (recusa) return recusa;

    // Antes: 400 `{ error: 'Payload inválido', details: <flatten() do zod> }`. Agora o
    // contrato único: 422 com { error, code, message, fields[] }.
    const { data: parsed, error: validationError } = await parseBody(req, GraphExecuteContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { graph_id, input } = parsed!;

    // Idempotency: se o cliente forneceu Idempotency-Key, retornamos cache em replays
    const idemKeyHeader = req.headers.get('Idempotency-Key');
    const idemKey = idemKeyHeader ? `graph-execute:${user.id}:${idemKeyHeader}` : '';
    if (idemKey) {
      const dup = await checkIdempotency(idemKey, supabase);
      if (dup.isDuplicate && dup.response) return dup.response;
    }

    const { data: graph, error: ge } = await supabase
      .from('agent_graphs')
      .select('*')
      .eq('id', graph_id)
      .single();
    if (ge || !graph)
      return new Response(JSON.stringify({ error: 'Graph not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    // Etapa 074 do docs/qa/04-PLANO.md (TEN-03, parte 1 de 3). A function autentica o
    // usuario e DEPOIS le o grafo por id com a chave de servico, sem condicao de
    // inquilino. Com isso, qualquer usuario autenticado que tenha um `graph_id`
    // executava o grafo de outro cliente, lia a persona e a missao dos agentes dele e
    // gravava a execucao no workspace alheio (`workspace_id: graph.workspace_id`).
    // A checagem usa o client do USUARIO de proposito: assim a propria RLS de
    // `workspace_members` e a segunda barreira, em vez de depender so desta linha.
    const { data: membership } = await userClient
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', user.id)
      .eq('workspace_id', graph.workspace_id)
      .maybeSingle();
    if (!membership) {
      // 404 e nao 403 de proposito: responder 403 confirmaria que o uuid existe, o que
      // transforma a function num oraculo de grafos de outros clientes.
      return new Response(JSON.stringify({ error: 'Graph not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const nodes: GraphNode[] = graph.nodes || [];
    const edges: GraphEdge[] = graph.edges || [];
    const entryId: string = graph.entry_node_id || nodes[0]?.id;
    if (!entryId)
      return new Response(JSON.stringify({ error: 'Graph has no entry node' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    const { data: budget } = await supabase.rpc('check_budget', {
      p_workspace_id: graph.workspace_id,
    });
    if (budget?.configured && !budget.allowed)
      return new Response(
        JSON.stringify({ error: 'Orçamento do workspace esgotado', reason: budget.reason }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    const aoConsumir: AoConsumir = (usage, agentId) =>
      registrarConsumoLlm(
        supabase,
        {
          caller: 'graph-execute',
          workspaceId: graph.workspace_id,
          agentId: agentId ?? null,
          userId: user.id,
        },
        AI_CHAT_DEFAULTS.model,
        usage,
      );

    // Create execution record
    const { data: exec, error: ee } = await supabase
      .from('graph_executions')
      .insert({
        graph_id,
        user_id: user.id,
        workspace_id: graph.workspace_id,
        input,
        status: 'running',
        current_node_id: entryId,
      })
      .select()
      .single();
    if (ee || !exec) throw new Error('Failed to create execution: ' + ee?.message);
    fecharComoFalha = async (motivo) => {
      const { error } = await supabase
        .from('graph_executions')
        .update({
          status: 'failed',
          error_message: motivo.slice(0, 500),
          ended_at: new Date().toISOString(),
        })
        .eq('id', exec.id);
      if (error) console.error('graph-execute: falha não registrada:', error.message);
    };

    // Pre-fetch agents
    // Etapa 074 (TEN-03), segunda porta do mesmo vazamento: os `agent_id` saem de
    // `graph.nodes`, que e JSON que o PROPRIO usuario escreve
    // (`agentGraphService.updateGraph` faz UPDATE livre em `nodes`, e a policy
    // "members update graphs" so confere `workspace_id`, nunca o conteudo do JSONB).
    // Buscar `in('id', agentIds)` com a chave de servico e sem condicao de inquilino
    // deixava o portao acima ser contornado por dentro: bastava por no no o uuid de
    // um agente de outro cliente para a persona, a missao e as skills dele entrarem
    // no system prompt (:215) e o nome dele no trace (:227, devolvido ao chamador e
    // relido depois por `listExecutions`). O filtro amarra os agentes ao workspace DO
    // GRAFO, com a mesma excecao de legado usada no resto desta PR: agente sem
    // workspace continua valendo, mas so se for do proprio chamador.
    // `graph.workspace_id` nao e nulo aqui — o portao acima exigiu uma linha de
    // `workspace_members` com esse valor, e `.eq(col, null)` nao casa nada.
    const agentIds = [...new Set(nodes.map((n) => n.agent_id).filter(Boolean))] as string[];
    const { data: agents } = agentIds.length
      ? await supabase
          .from('agents')
          .select('id, name, persona, mission')
          .in('id', agentIds)
          .or(
            `workspace_id.eq.${graph.workspace_id},and(workspace_id.is.null,user_id.eq.${user.id})`,
          )
      : { data: [] };
    const agentMap = new Map((agents || []).map((a) => [a.id, a]));

    // Pré-carrega as skills instaladas de cada agente (uma vez por grafo,
    // evitando N+1 dentro do loop BFS). Falha suave: mapa vazio.
    // Itera sobre `agentMap`, nao sobre `agentIds`: `loadAgentSkills` tambem usa a
    // chave de servico e filtra so por `agent_id` (`_shared/skills.ts`), entao a lista
    // crua traria de volta as skills do agente que o filtro acima acabou de recusar.
    // Agente recusado nao resolve e o no roda com o prompt genérico, exatamente como
    // ja acontece hoje com agente apagado (:215-219) — nenhum caminho novo de erro.
    const skillsByAgent = new Map<string, RuntimeSkill[]>();
    // Etapa 187: skillbook (habilidades aprendidas) por agente, carregado junto para
    // não abrir uma leitura por nó dentro do loop.
    const skillbookByAgent = new Map<string, SkillbookEntry[]>();
    for (const id of agentMap.keys()) {
      skillsByAgent.set(id, await loadAgentSkills(supabase, id));
      skillbookByAgent.set(id, await loadAgentSkillbook(supabase, id));
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    const trace: any[] = [];
    let totalCost = 0;
    let currentNodeId = entryId;
    let currentInput = input;
    let finalOutput = '';
    let stepCount = 0;

    while (currentNodeId && stepCount < MAX_NODES) {
      stepCount++;
      const node = nodes.find((n) => n.id === currentNodeId);
      if (!node) break;
      const agent = node.agent_id ? agentMap.get(node.agent_id) : null;
      const baseSystemPrompt = agent
        ? `You are ${agent.name}. ${agent.persona || ''}\nMission: ${agent.mission || ''}\nRole in workflow: ${node.role || node.label || 'agent'}`
        : `You are an agent in a multi-agent workflow. Role: ${node.role || node.label || 'process input'}`;
      const nodeSkills = node.agent_id ? (skillsByAgent.get(node.agent_id) ?? []) : [];
      const systemPrompt = appendSkillsAndSkillbookToPrompt(
        baseSystemPrompt,
        nodeSkills,
        node.agent_id ? (skillbookByAgent.get(node.agent_id) ?? []) : [],
      );

      const usadas = [
        ...nodeSkills,
        ...(node.agent_id ? (skillbookByAgent.get(node.agent_id) ?? []) : []),
      ];
      // Agente recusado pelo filtro de inquilino não resolve em `agent`: o consumo sai sem ele.
      const { text, latency, cost_cents } = await callLLM(
        systemPrompt,
        currentInput,
        aoConsumir,
        agent?.id,
      ).catch(async (e) => {
        // Prompt recusado pesa contra as skills que estavam nele; provedor fora do ar, não.
        if (e instanceof PedidoRecusado) {
          await recordSkillUsageOutcome(supabase, node.agent_id ?? '', usadas, false);
        }
        throw e;
      });
      totalCost += cost_cents;
      // Etapa 186: o nó concluiu, então as skills que estavam no prompt foram usadas
      // com sucesso. Em linha (sem edge call) e com falha suave por skill.
      await recordSkillUsageOutcome(supabase, node.agent_id ?? '', usadas, !!text.trim());
      trace.push({
        node_id: node.id,
        agent_id: node.agent_id ?? null,
        agent_name: agent?.name ?? node.label ?? node.id,
        input: currentInput.slice(0, 2000),
        output: text,
        latency_ms: latency,
        cost_cents,
        // Observabilidade: quantas skills entraram no prompt deste nó.
        skills_injected_count: nodeSkills.length,
        ts: new Date().toISOString(),
      });

      // Persist incremental progress
      await supabase
        .from('graph_executions')
        .update({
          trace,
          current_node_id: currentNodeId,
          total_cost_cents: Math.round(totalCost),
        })
        .eq('id', exec.id);

      // Find next node(s)
      const outgoing = edges.filter((e) => e.from === currentNodeId);
      if (outgoing.length === 0) {
        finalOutput = text;
        break;
      }
      const candidates = outgoing
        .map((e) => ({ node: nodes.find((n) => n.id === e.to)!, condition: e.condition }))
        .filter((c) => c.node);
      currentNodeId = await chooseNextNode(text, currentInput, candidates, aoConsumir);
      currentInput = text;
    }

    if (!finalOutput) finalOutput = trace[trace.length - 1]?.output || '';
    await supabase
      .from('graph_executions')
      .update({
        status: 'completed',
        final_output: finalOutput,
        ended_at: new Date().toISOString(),
        trace,
        total_cost_cents: Math.round(totalCost),
      })
      .eq('id', exec.id);

    const responseBody = {
      execution_id: exec.id,
      final_output: finalOutput,
      steps: trace.length,
      total_cost_cents: totalCost,
    };
    if (idemKey) await saveIdempotency(idemKey, 200, responseBody, supabase);

    return new Response(JSON.stringify(responseBody), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('graph-execute error:', e);
    await fecharComoFalha?.(e instanceof Error ? e.message : String(e));
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
