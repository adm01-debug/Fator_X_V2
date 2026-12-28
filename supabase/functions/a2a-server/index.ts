/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — A2A Server (Agent-to-Agent Protocol)
 * ═══════════════════════════════════════════════════════════════
 * Implements Google A2A Protocol v0.3 for inter-agent communication.
 * External agents can discover Nexus agents via Agent Cards and
 * send Tasks that are routed to the correct Nexus agent.
 *
 * Endpoints:
 *   GET  /.well-known/agent.json (ou agent-card.json) → Agent Card (discovery)
 *   POST /tasks/send              → Send task to agent
 *   GET  /tasks/:id               → Get task status
 *
 * Quem manda tarefa: pessoa logada (JWT) ou sistema com `x-api-key` ativa. A tarefa é síncrona e
 * fica registrada em `agent_traces` (evento `a2a.task`), de onde o GET /tasks/:id a lê.
 *
 * Reference: google/A2A, A2A v0.3 spec
 * ═══════════════════════════════════════════════════════════════
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  authenticateRequest,
  exigirCota,
  fetchWithTimeout,
  parseBody,
  requireEnv,
  validateApiKey,
} from '../_shared/mod.ts';
import { chamarGatewayComoServico } from '../_shared/gatewayServico.ts';
import { lerDoGateway, perguntarAoAgente } from '../agent-invoke/servico.ts';
import { A2AServerContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';
import { mascararDadoPessoal, mascararTextos } from '../_shared/guardrailPatterns.ts';

// ═══ A2A Types ═══
interface AgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  capabilities: {
    streaming: boolean;
    pushNotifications: boolean;
    stateTransitionHistory: boolean;
  };
  skills: Array<{
    id: string;
    name: string;
    description: string;
    tags: string[];
    examples?: string[];
  }>;
  authentication?: {
    schemes: string[];
  };
}

interface A2ATask {
  id: string;
  status: 'submitted' | 'working' | 'input-required' | 'completed' | 'failed' | 'canceled';
  message: {
    role: 'user' | 'agent';
    parts: Array<{ type: 'text'; text: string } | { type: 'data'; data: Record<string, unknown> }>;
  };
  artifacts?: Array<{
    name: string;
    parts: Array<{ type: 'text'; text: string }>;
  }>;
  history?: Array<{
    role: string;
    parts: Array<{ type: string; text?: string }>;
  }>;
}

/** Quem pediu: pessoa logada ou sistema com chave de API, sempre preso a um workspace. */
interface Chamador {
  workspaceId: string;
  userId: string | null;
  /** Só da pessoa: com chave de API não há sessão a repassar às outras edges. */
  authHeader: string | null;
  /** Agente a que a chave está presa, se estiver. */
  agenteDaChave: string | null;
}

async function identificar(req: Request): Promise<Chamador | Response> {
  if (req.headers.has('x-api-key')) {
    const chave = await validateApiKey(req);
    if (!chave.valid || !chave.workspaceId) return errorResponse(req, 'Invalid API key', 401);
    return {
      workspaceId: chave.workspaceId,
      userId: null,
      authHeader: null,
      agenteDaChave: chave.agentId,
    };
  }
  const auth = await authenticateRequest(req);
  if (auth.error) return auth.error;
  return {
    workspaceId: auth.workspaceId!,
    userId: auth.user.id,
    authHeader: req.headers.get('Authorization'),
    agenteDaChave: null,
  };
}

// ═══ Agent Card Generator ═══
// Só o que o servidor faz: a tarefa é síncrona e não há histórico de estados.
const CAPABILITIES: AgentCard['capabilities'] = {
  streaming: false,
  pushNotifications: false,
  stateTransitionHistory: false,
};

const ESQUEMAS = ['bearer', 'apiKey'];

/**
 * Aplica o cartão que a tela salvou em `agents.config.agent_card`. O que o servidor é quem sabe
 * (endereço, capacidades, autenticação e o id de skill que roteia a tarefa) continua o gerado, e
 * `_nexus`, que é interno, não sai.
 */
function comCartaoSalvo(salvo: unknown, gerado: AgentCard): AgentCard {
  if (!salvo || typeof salvo !== 'object' || Array.isArray(salvo)) return gerado;
  const {
    _nexus,
    url: _url,
    capabilities: _capabilities,
    authentication: _authentication,
    skills: _skills,
    ...declarado
  } = salvo as Record<string, unknown>;
  return { ...gerado, ...declarado };
}

/** `workspaceId` nulo (chamador anônimo) devolve o card da plataforma, sem agentes. */
async function getAgentCard(
  supabaseUrl: string,
  supabaseKey: string,
  workspaceId: string | null,
  agentId?: string,
): Promise<AgentCard> {
  // O client é service_role: o filtro por workspace abaixo é a única barreira.
  const supabase = createClient(supabaseUrl, supabaseKey);

  if (workspaceId && agentId) {
    const { data: agent, error } = await supabase
      .from('agents')
      .select('*')
      .eq('id', agentId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (error) throw error;
    if (agent) {
      const config = configDoAgente(agent.config);
      return comCartaoSalvo(config.agent_card, {
        name: String(agent.name),
        description: String(agent.mission || `Nexus Agent: ${agent.name}`),
        url: `${supabaseUrl}/functions/v1/a2a-server`,
        version: '1.0.0',
        capabilities: CAPABILITIES,
        skills: [
          {
            id: String(agent.id),
            name: String(agent.name),
            description: String(agent.mission || ''),
            tags: Array.isArray(agent.tags) ? (agent.tags as string[]) : [],
            examples: ((config.few_shot_examples as Array<Record<string, string>>) || [])
              .map((e) => e.input)
              .slice(0, 3),
          },
        ],
        authentication: { schemes: ESQUEMAS },
      });
    }
  }

  // Default: platform-level Agent Card
  let agents: Array<Record<string, unknown>> = [];
  if (workspaceId) {
    const { data, error } = await supabase
      .from('agents')
      .select('id, name, mission, tags')
      .eq('workspace_id', workspaceId)
      .eq('status', 'production')
      .limit(20);
    if (error) throw error;
    agents = data ?? [];
  }

  return {
    name: 'Nexus Agents Studio',
    description:
      'Plataforma operacional de agentes IA da Promo Brindes. Oráculo (Multi-LLM Council), Super Cérebro (Enterprise Memory), DataHub (Cross-Database Intelligence).',
    url: `${supabaseUrl}/functions/v1/a2a-server`,
    version: '1.0.0',
    capabilities: CAPABILITIES,
    skills: agents.map((a) => ({
      id: String(a.id),
      name: String(a.name),
      description: String(a.mission || ''),
      tags: Array.isArray(a.tags) ? (a.tags as string[]) : [],
    })),
    authentication: { schemes: ESQUEMAS },
  };
}

// ═══ Task Processing ═══
const concluida = (id: string, pedido: string, resposta: string): A2ATask => ({
  id,
  status: 'completed',
  message: { role: 'user', parts: [{ type: 'text', text: pedido }] },
  artifacts: [{ name: 'response', parts: [{ type: 'text', text: resposta }] }],
});

async function processTask(
  task: { message: string; agentId?: string; sessionId?: string },
  supabaseUrl: string,
  admin: SupabaseClient,
  chamador: Chamador,
  anonKey: string,
): Promise<A2ATask> {
  const taskId = crypto.randomUUID();

  try {
    if (task.agentId && !chamador.authHeader) {
      const lido = await perguntarAoAgente(admin, {
        agentId: task.agentId,
        workspaceId: chamador.workspaceId,
        caller: 'a2a-server',
        mensagem: task.message,
        soPublicado: true,
      });
      if (!lido.ok) throw new Error(lido.erro);
      return concluida(taskId, task.message, lido.resposta);
    }

    if (task.agentId) {
      // Route to specific agent via smolagent-runtime
      const resp = await fetch(`${supabaseUrl}/functions/v1/smolagent-runtime`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: chamador.authHeader!,
          apikey: anonKey,
        },
        body: JSON.stringify({ action: 'run', task: task.message, agent_id: task.agentId }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!resp.ok) throw new Error(`smolagent-runtime respondeu ${resp.status}`);
      // O runtime devolve `answer`; os outros dois nomes são de contrato antigo. Sem nenhum,
      // é falha: o corpo inteiro traz passos e observações internas do agente.
      const result = (await resp.json()) as Record<string, unknown>;
      const responseText = String(result.answer || result.final_answer || result.result || '');
      if (!responseText) throw new Error('O agente não devolveu resposta');
      return concluida(taskId, task.message, responseText);
    }

    // Sem agente: assistente genérico, pelo gateway, que aplica orçamento, guardrails e consumo.
    const corpo = {
      model: 'huggingface/Qwen/Qwen3-30B-A3B',
      messages: [
        {
          role: 'system',
          content:
            'Você é o assistente A2A do Nexus Agents Studio. Responda de forma útil e concisa em português.',
        },
        { role: 'user', content: task.message },
      ],
      temperature: 0.7,
      max_tokens: 2048,
    };
    const lido = await lerDoGateway(
      chamador.authHeader
        ? await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: chamador.authHeader,
              apikey: anonKey,
              'x-caller-function': 'a2a-server',
            },
            body: JSON.stringify({ ...corpo, workspace_id: chamador.workspaceId }),
            timeoutMs: 60_000,
          })
        : await chamarGatewayComoServico({
            workspaceId: chamador.workspaceId,
            caller: 'a2a-server',
            corpo,
          }),
    );
    if (!lido.ok) throw new Error(lido.erro);
    return concluida(taskId, task.message, lido.resposta);
  } catch (err) {
    return {
      id: taskId,
      status: 'failed',
      message: { role: 'user', parts: [{ type: 'text', text: task.message }] },
      artifacts: [
        {
          name: 'error',
          parts: [
            { type: 'text', text: err instanceof Error ? err.message : 'Task processing failed' },
          ],
        },
      ],
    };
  }
}

/**
 * Guarda a tarefa para o GET /tasks/:id, sem dado pessoal: a resposta inteira já foi entregue a quem
 * pediu. Falha aqui vai para o log.
 */
async function registrarTarefa(
  admin: SupabaseClient,
  chamador: Chamador,
  tarefa: A2ATask,
  pedido: { message: string; agentId?: string; sessionId?: string },
): Promise<void> {
  const ok = tarefa.status === 'completed';
  const { error } = await admin.from('agent_traces').insert({
    event: 'a2a.task',
    level: ok ? 'info' : 'error',
    session_id: tarefa.id,
    workspace_id: chamador.workspaceId,
    user_id: chamador.userId,
    // Id que o chamador escreveu só vira referência depois de o agente ter respondido.
    agent_id: ok ? (pedido.agentId ?? null) : null,
    input: {
      message: mascararDadoPessoal(pedido.message),
      session_id: pedido.sessionId ?? null,
    },
    output: { ...mascararTextos(tarefa), id: tarefa.id },
    metadata: { agent_id: pedido.agentId ?? null, via_api_key: !chamador.userId },
  });
  if (error) console.error('a2a-server: tarefa não registrada:', error.message);
}

// ═══ HTTP Server ═══
serve(
  handlerComTelemetria('a2a-server', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/a2a-server\/?/, '/').replace(/\/+$/, '') || '/';
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseKey) {
      return errorResponse(req, 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY', 500);
    }

    const admin = createClient(supabaseUrl, supabaseKey);

    try {
      // ═══ Agent Card Discovery ═══
      if (
        req.method === 'GET' &&
        [
          '/.well-known/agent-card.json', // nome da versão atual do protocolo
          '/.well-known/agent.json',
          '/agent.json',
          '/',
        ].includes(path)
      ) {
        const rateCheck = checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.standard);
        if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
        const agentId = url.searchParams.get('agent_id') || undefined;
        // Discovery não exige login; sem usuário membro de um workspace, nenhum agente.
        const chamador =
          req.headers.has('Authorization') || req.headers.has('x-api-key')
            ? await identificar(req)
            : null;
        const workspaceId =
          chamador && !(chamador instanceof Response) ? chamador.workspaceId : null;
        const card = await getAgentCard(supabaseUrl, supabaseKey, workspaceId, agentId);
        return jsonResponse(req, card);
      }

      // ═══ Task Status ═══
      const tarefaPedida = /^\/tasks\/([0-9a-f-]{36})$/i.exec(path)?.[1];
      if (req.method === 'GET' && tarefaPedida) {
        const chamador = await identificar(req);
        if (chamador instanceof Response) return chamador;
        const recusa = await exigirCota(req, admin, RATE_LIMITS.standard, chamador.userId);
        if (recusa) return recusa;
        const { data: linha, error } = await admin
          .from('agent_traces')
          .select('output, user_id, metadata')
          .eq('event', 'a2a.task')
          .eq('session_id', tarefaPedida)
          .eq('workspace_id', chamador.workspaceId)
          .maybeSingle();
        if (error) throw error;
        // Cada um vê a tarefa que mandou; a chave presa a um agente, só as dele.
        const visivel =
          linha &&
          (linha.user_id ?? null) === chamador.userId &&
          (!chamador.agenteDaChave ||
            (linha.metadata as { agent_id?: string } | null)?.agent_id === chamador.agenteDaChave);
        if (!visivel) return jsonResponse(req, { error: 'Tarefa não encontrada' }, 404);
        return jsonResponse(req, { id: tarefaPedida, result: linha.output });
      }

      // ═══ Send Task ═══
      if (req.method === 'POST' && (path === '/tasks/send' || path === '/tasks' || path === '/')) {
        // Etapas 011 e 037 do docs/qa/04-PLANO.md (SEC-05). A linha
        //   const authHeader = req.headers.get('Authorization') || `Bearer ${anonKey}`
        // tratava AUSENCIA de credencial como credencial `anon` valida, e esse header
        // fabricado era repassado a `processTask`, que executa agente e chama outras
        // functions. Descoberta e execucao sao coisas diferentes: o GET do Agent Card
        // continua sem exigir login (e o endpoint de discovery do protocolo A2A), mas
        // EXECUTAR tarefa exige usuario de verdade — e o header propagado passa a ser o
        // dele, nao um inventado.
        // O sistema externo entra com `x-api-key`, e aí nada é repassado em nome de ninguém.
        const chamador = await identificar(req);
        if (chamador instanceof Response) return chamador;
        const recusa = await exigirCota(req, admin, RATE_LIMITS.llm, chamador.userId);
        if (recusa) return recusa;

        // Antes: 400 com `{ error: 'Payload inválido: {...fieldErrors}' }` montado à mão.
        // Agora: 422 canônico (`code: VALIDATION_ERROR` + `fields[]`) vindo do `parseBody`.
        const { data: parsed, error: validationError } = await parseBody(req, A2AServerContracts, {
          defaultVersion: 'v1',
        });
        if (validationError) return validationError;
        const body = parsed! as Record<string, unknown>;
        const message = body.message as Record<string, unknown>;
        const textPart = (message?.parts as Array<Record<string, string>>)?.find(
          (p) => p.type === 'text',
        );

        if (!textPart?.text) {
          return errorResponse(req, 'Mensagem com parte texto obrigatória', 400);
        }

        const agentePedido = (body.skill_id as string) || (body.agent_id as string) || undefined;
        if (chamador.agenteDaChave && agentePedido && agentePedido !== chamador.agenteDaChave) {
          return jsonResponse(req, { error: 'A chave não atende este agente' }, 403);
        }
        const tarefa = {
          message: textPart.text,
          agentId: chamador.agenteDaChave ?? agentePedido,
          sessionId: (body.session_id as string) || undefined,
        };
        const result = await processTask(
          tarefa,
          supabaseUrl,
          admin,
          chamador,
          // Sem a chave pública a chamada falha: cair para a de serviço mandaria a chave mestra.
          requireEnv('SUPABASE_ANON_KEY'),
        );
        await registrarTarefa(admin, chamador, result, tarefa);

        return jsonResponse(req, { id: result.id, result });
      }

      return errorResponse(req, 'Not found. Available: GET /agent.json, POST /tasks/send', 404);
    } catch (error) {
      console.error('a2a-server error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
