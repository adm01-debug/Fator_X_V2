/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — A2A Server (Agent-to-Agent Protocol)
 * ═══════════════════════════════════════════════════════════════
 * Implements Google A2A Protocol v0.3 for inter-agent communication.
 * External agents can discover Nexus agents via Agent Cards and
 * send Tasks that are routed to the correct Nexus agent.
 *
 * Endpoints:
 *   GET  /.well-known/agent.json  → Agent Card (discovery)
 *   POST /tasks/send              → Send task to agent
 *   GET  /tasks/:id               → Get task status
 *
 * Reference: google/A2A, A2A v0.3 spec
 * ═══════════════════════════════════════════════════════════════
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';

const A2ATaskSchema = z
  .object({
    message: z.object({
      role: z.enum(['user', 'agent']).optional(),
      parts: z
        .array(
          z.object({
            type: z.enum(['text', 'data']),
            text: z.string().max(50_000).optional(),
            data: z.record(z.string(), z.unknown()).optional(),
          }),
        )
        .min(1)
        .max(50),
    }),
    id: z.string().max(200).optional(),
    agentId: z.string().uuid().optional(),
  })
  .passthrough();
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
} from '../_shared/mod.ts';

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

// ═══ Agent Card Generator ═══
async function getAgentCard(
  supabaseUrl: string,
  supabaseKey: string,
  agentId?: string,
): Promise<AgentCard> {
  const supabase = createClient(supabaseUrl, supabaseKey);

  if (agentId) {
    const { data: agent } = await supabase.from('agents').select('*').eq('id', agentId).single();
    if (agent) {
      const config = (agent.config || {}) as Record<string, unknown>;
      return {
        name: String(agent.name),
        description: String(agent.mission || `Nexus Agent: ${agent.name}`),
        url: `${supabaseUrl}/functions/v1/a2a-server`,
        version: '1.0.0',
        capabilities: { streaming: true, pushNotifications: false, stateTransitionHistory: true },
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
        authentication: { schemes: ['bearer'] },
      };
    }
  }

  // Default: platform-level Agent Card
  const { data: agents } = await supabase
    .from('agents')
    .select('id, name, mission, tags')
    .eq('status', 'production')
    .limit(20);

  return {
    name: 'Nexus Agents Studio',
    description:
      'Plataforma operacional de agentes IA da Promo Brindes. Oráculo (Multi-LLM Council), Super Cérebro (Enterprise Memory), DataHub (Cross-Database Intelligence).',
    url: `${supabaseUrl}/functions/v1/a2a-server`,
    version: '1.0.0',
    capabilities: { streaming: true, pushNotifications: false, stateTransitionHistory: true },
    skills: (agents || []).map((a: Record<string, unknown>) => ({
      id: String(a.id),
      name: String(a.name),
      description: String(a.mission || ''),
      tags: Array.isArray(a.tags) ? (a.tags as string[]) : [],
    })),
    authentication: { schemes: ['bearer'] },
  };
}

// ═══ Task Processing ═══
async function processTask(
  task: { message: string; agentId?: string; sessionId?: string },
  supabaseUrl: string,
  supabaseKey: string,
  authHeader: string,
  anonKey: string,
): Promise<A2ATask> {
  const taskId = crypto.randomUUID();

  try {
    if (task.agentId) {
      // Route to specific agent via smolagent-runtime
      const resp = await fetch(`${supabaseUrl}/functions/v1/smolagent-runtime`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: authHeader, apikey: anonKey },
        body: JSON.stringify({ action: 'run', task: task.message, agent_id: task.agentId }),
      });
      const result = await resp.json();
      const responseText = String(
        (result as Record<string, unknown>).final_answer ||
          (result as Record<string, unknown>).result ||
          JSON.stringify(result),
      );
      return {
        id: taskId,
        status: 'completed',
        message: { role: 'user', parts: [{ type: 'text', text: task.message }] },
        artifacts: [{ name: 'response', parts: [{ type: 'text', text: responseText }] }],
      };
    }

    // Generic: use HuggingFace free model directly (bypasses guardrails false positives)
    const hfToken = Deno.env.get('HF_API_TOKEN');
    if (!hfToken) throw new Error('HF_API_TOKEN not configured');

    const { withRetry, fetchWithTimeout } = await import('../_shared/retry.ts');
    const hfResp = await withRetry(
      () =>
        fetchWithTimeout('https://router.huggingface.co/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
          body: JSON.stringify({
            model: 'Qwen/Qwen3-30B-A3B',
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
            chat_template_kwargs: { enable_thinking: false },
          }),
          timeoutMs: 45_000,
        }),
      { attempts: 3, baseMs: 600, capMs: 5_000 },
    );

    const hfResult = await hfResp.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    let text = (hfResult as any)?.choices?.[0]?.message?.content || JSON.stringify(hfResult);
    text = text.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();

    return {
      id: taskId,
      status: 'completed',
      message: { role: 'user', parts: [{ type: 'text', text: task.message }] },
      artifacts: [{ name: 'response', parts: [{ type: 'text', text }] }],
    };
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

// ═══ HTTP Server ═══
serve(async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/a2a-server\/?/, '/').replace(/\/+$/, '') || '/';
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !supabaseKey) {
    return errorResponse(req, 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY', 500);
  }

  // Rate limiting
  const identifier = getRateLimitIdentifier(req);
  const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

  try {
    // ═══ Agent Card Discovery ═══
    if (
      req.method === 'GET' &&
      (path === '/.well-known/agent.json' || path === '/agent.json' || path === '/')
    ) {
      const agentId = url.searchParams.get('agent_id') || undefined;
      const card = await getAgentCard(supabaseUrl, supabaseKey, agentId);
      return jsonResponse(req, card);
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
      // TODO etapa 096 (docs/qa/04-PLANO.md): decisao desta function pendente —
      // o helper agora verifica workspace por padrao; a excecao mantem o
      // comportamento de antes ate a etapa 0XX definir o escopo correto.
      const auth = await authenticateRequest(req, { allowNoWorkspace: true });
      if (auth.error) return auth.error;

      const rawTask = await req.json().catch(() => null);
      const parsedTask = A2ATaskSchema.safeParse(rawTask);
      if (!parsedTask.success) {
        return errorResponse(
          req,
          'Payload inválido: ' + JSON.stringify(parsedTask.error.flatten().fieldErrors),
          400,
        );
      }
      const body = parsedTask.data as Record<string, unknown>;
      const message = body.message as Record<string, unknown>;
      const textPart = (message?.parts as Array<Record<string, string>>)?.find(
        (p) => p.type === 'text',
      );

      if (!textPart?.text) {
        return errorResponse(req, 'Mensagem com parte texto obrigatória', 400);
      }

      const authHeader = req.headers.get('Authorization')!;
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? supabaseKey;
      const result = await processTask(
        {
          message: textPart.text,
          agentId: (body.skill_id as string) || (body.agent_id as string) || undefined,
          sessionId: (body.session_id as string) || undefined,
        },
        supabaseUrl,
        supabaseKey,
        authHeader,
        anonKey,
      );

      return jsonResponse(req, { id: result.id, result });
    }

    return errorResponse(req, 'Not found. Available: GET /agent.json, POST /tasks/send', 404);
  } catch (error) {
    console.error('a2a-server error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
});
