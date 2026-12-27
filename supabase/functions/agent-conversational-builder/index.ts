// Agent Conversational Builder — chat-to-agent via Lovable AI
import { getCorsHeaders, handleCorsPreflight, fetchWithTimeout } from '../_shared/mod.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  authenticateRequest,
  createAdminClient,
  parseBody,
} from '../_shared/mod.ts';
import { AgentConversationalBuilderContracts } from '../_shared/contracts.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  registrarConsumoLlm,
  type AiUsage,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// Resposta em streaming (SSE): o tempo-limite cobre a conexão e a leitura do stream inteiro.
// 120 s fica abaixo do limite de 150 s do Supabase, para o usuário receber erro claro.
const LLM_STREAM_TIMEOUT_MS = 120_000;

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

/**
 * Lê a cópia do stream até o fim e devolve o `usage`, que o provedor manda no último quadro
 * (`include_usage`). Usar uma cópia mantém o registro mesmo quando o usuário fecha o chat no meio.
 */
async function usoDoStream(stream: ReadableStream<Uint8Array>): Promise<AiUsage | null> {
  let usage: AiUsage | null = null;
  let pendente = '';
  const ler = (linha: string) => {
    if (!linha.startsWith('data: ') || !linha.includes('"usage"')) return;
    try {
      usage = (JSON.parse(linha.slice(6)) as { usage?: AiUsage | null }).usage ?? usage;
    } catch {
      /* quadro que não é JSON (`[DONE]`) */
    }
  };
  const decoder = new TextDecoder();
  const leitor = stream.getReader();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    pendente += decoder.decode(value, { stream: true });
    const linhas = pendente.split('\n');
    pendente = linhas.pop() ?? '';
    linhas.forEach(ler);
  }
  ler(pendente);
  return usage;
}

Deno.serve(handlerComTelemetria('agent-conversational-builder', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const corsHeaders = getCorsHeaders(req);

  // Etapas 023 e 039 do docs/qa/04-PLANO.md: a function nao estabelecia quem chamou e
  // chamava a OpenRouter com a chave do dono. O gate vem antes de ler o payload:
  // prompt e modelo de uma chamada paga nao sao definidos por desconhecido.
  const auth = await authenticateRequest(req, { requireWorkspace: true });
  if (auth.error) return auth.error;

  const rateResult = checkRateLimit(getRateLimitIdentifier(req, auth.user.id), RATE_LIMITS.heavy);
  if (!rateResult.allowed) return createRateLimitResponse(rateResult, corsHeaders);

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
    const apiKey = Deno.env.get(AI_API_KEY_ENV);
    if (!apiKey) throw new Error(`${AI_API_KEY_ENV} not configured`);

    // Antes: 400 com `{ error: 'Payload inválido', details: {...fieldErrors} }`.
    // Agora: 422 canônico (`code: VALIDATION_ERROR` + `fields[]`) vindo do `parseBody`.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      AgentConversationalBuilderContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const { messages, currentAgent } = parsed!;

    const contextMsg = currentAgent
      ? `\n\nESTADO ATUAL DO AGENTE:\n${JSON.stringify(currentAgent, null, 2)}`
      : '';

    const response = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
      timeoutMs: LLM_STREAM_TIMEOUT_MS,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...AI_CHAT_DEFAULTS,
        messages: [{ role: 'system', content: SYSTEM_PROMPT + contextMsg }, ...messages],
        stream: true,
        stream_options: { include_usage: true },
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

    if (!response.body) throw new Error('stream vazio');
    const [paraTela, paraConta] = response.body.tee();
    const registro = usoDoStream(paraConta)
      .then((usage) =>
        registrarConsumoLlm(
          admin,
          {
            caller: 'agent-conversational-builder',
            workspaceId: auth.workspaceId,
            userId: auth.user.id,
          },
          AI_CHAT_DEFAULTS.model,
          usage,
        ),
      )
      .catch((e) => console.error('conversational-builder: consumo não registrado:', e));
    (
      globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
    ).EdgeRuntime?.waitUntil?.(registro);

    return new Response(paraTela, {
      headers: { ...corsHeaders, 'Content-Type': 'text/event-stream' },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      console.error(`conversational-builder: IA não respondeu em ${LLM_STREAM_TIMEOUT_MS / 1000}s`);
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
}));
