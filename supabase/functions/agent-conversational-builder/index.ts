// Agent Conversational Builder — chat-to-agent via Lovable AI
import { getCorsHeaders, handleCorsPreflight, fetchWithTimeout } from '../_shared/mod.ts';
import { z } from '../_shared/mod.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  authenticateRequest,
  createAdminClient,
} from '../_shared/mod.ts';
import { AI_API_KEY_ENV, AI_CHAT_COMPLETIONS_URL, aiModel } from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// Resposta em streaming (SSE): o tempo-limite cobre a conexão e a leitura do stream inteiro.
// 120 s fica abaixo do limite de 150 s do Supabase, para o usuário receber erro claro.
const LLM_STREAM_TIMEOUT_MS = 120_000;

const BuilderBodySchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(['system', 'user', 'assistant', 'tool']),
            content: z
              .union([z.string(), z.array(z.record(z.string(), z.unknown())), z.null()])
              .optional(),
          })
          .passthrough(),
      )
      .min(1)
      .max(100),
    currentAgent: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .passthrough();

const SYSTEM_PROMPT = `Você é um assistente especializado em ajudar usuários a configurar agentes de IA na plataforma Fator X.

Seu objetivo: através de uma conversa amigável em português, descobrir o que o usuário quer e auto-preencher os campos do agente.

CAMPOS DISPONÍVEIS:
- name (string): nome curto do agente
- avatar_emoji (string): 1 emoji representativo
- mission (string): missão clara em 1-2 frases
- persona (string): tom/personalidade (ex: "amigável e técnico")
- model (string): "google/gemini-2.5-flash" | "google/gemini-2.5-pro" | "openai/gpt-5" | "openai/gpt-5-mini"
- system_prompt (string): prompt completo de sistema
- reasoning (string): "low" | "medium" | "high"

REGRAS:
1. Faça UMA pergunta clara por vez (nunca várias).
2. Comece sempre perguntando o objetivo geral do agente.
3. Quando entender o suficiente, sugira valores e PREENCHA via tool call "patch_agent".
4. Após cada patch, faça a próxima pergunta OU declare done=true se estiver completo.
5. Sempre use a ferramenta "patch_agent" para aplicar mudanças — nunca peça pro usuário copiar JSON.
6. Seja conciso: respostas de 1-3 frases.`;

Deno.serve(
  handlerComTelemetria('agent-conversational-builder', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    const identifier = getRateLimitIdentifier(req);
    const rateResult = checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rateResult.allowed) return createRateLimitResponse(rateResult, corsHeaders);

    // Etapas 023 e 039 do docs/qa/04-PLANO.md: a function nao estabelecia quem chamou e
    // chamava a OpenRouter com a chave do dono. O gate vem antes de ler o payload:
    // prompt e modelo de uma chamada paga nao sao definidos por desconhecido.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;

    // Etapa 039: orcamento do workspace antes de gastar, no padrao do llm-gateway
    // (`index.ts:268`) — `check_budget` devolve objeto com `configured` e `allowed`.
    const admin = createAdminClient();
    const { data: budget } = await admin.rpc('check_budget', {
      p_workspace_id: auth.workspaceId,
    });
    if (budget && budget.configured && !budget.allowed) {
      return new Response(
        JSON.stringify({ error: 'Orçamento do workspace esgotado', reason: budget.reason }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    try {
      const OPENROUTER_API_KEY = Deno.env.get(AI_API_KEY_ENV);
      if (!OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY not configured');

      const rawBody = await req.json().catch(() => null);
      const parsedBody = BuilderBodySchema.safeParse(rawBody);
      if (!parsedBody.success) {
        return new Response(
          JSON.stringify({
            error: 'Payload inválido',
            details: parsedBody.error.flatten().fieldErrors,
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const { messages, currentAgent } = parsedBody.data;

      const contextMsg = currentAgent
        ? `\n\nESTADO ATUAL DO AGENTE:\n${JSON.stringify(currentAgent, null, 2)}`
        : '';

      const response = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
        timeoutMs: LLM_STREAM_TIMEOUT_MS,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: aiModel('google/gemini-2.5-flash'),
          messages: [{ role: 'system', content: SYSTEM_PROMPT + contextMsg }, ...messages],
          stream: true,
          tools: [
            {
              type: 'function',
              function: {
                name: 'patch_agent',
                description: 'Aplica mudanças aos campos do agente em construção.',
                parameters: {
                  type: 'object',
                  properties: {
                    patch: {
                      type: 'object',
                      description: 'Campos a atualizar no agente.',
                      properties: {
                        name: { type: 'string' },
                        avatar_emoji: { type: 'string' },
                        mission: { type: 'string' },
                        persona: { type: 'string' },
                        model: { type: 'string' },
                        system_prompt: { type: 'string' },
                        reasoning: { type: 'string', enum: ['low', 'medium', 'high'] },
                      },
                    },
                    done: { type: 'boolean', description: 'true se o agente está pronto.' },
                  },
                  required: ['patch'],
                },
              },
            },
          ],
        }),
      });

      if (!response.ok) {
        const status = response.status;
        const errMsg =
          status === 429
            ? 'Limite de requisições atingido. Tente novamente em instantes.'
            : status === 402
              ? 'Créditos esgotados. Adicione créditos no workspace.'
              : `Gateway error ${status}`;
        return new Response(JSON.stringify({ error: errMsg }), {
          status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(response.body, {
        headers: { ...corsHeaders, 'Content-Type': 'text/event-stream' },
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'TimeoutError') {
        console.error(
          `conversational-builder: IA não respondeu em ${LLM_STREAM_TIMEOUT_MS / 1000}s`,
        );
        return new Response(
          JSON.stringify({ error: 'A IA demorou demais para responder. Tente novamente.' }),
          { status: 504, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      console.error('conversational-builder error:', e);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
