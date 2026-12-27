import { serveComTelemetria } from '../_shared/edgeTelemetry.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getCorsHeaders,
  handleCorsPreflight,
  requireEnv,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { SmolagentRuntimeContracts } from '../_shared/contracts.ts';
// Converter a imagem com spread dentro do `btoa` estoura a pilha acima de ~125 KB.
import { encode as paraBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts';
import {
  aplicarPoliticas,
  carregarAgente,
  type AgenteDaExecucao,
  type FerramentaBloqueada,
} from './agente.ts';

/**
 * smolagent-runtime — Real ReAct Agent Runtime
 *
 * Implements the smolagents CodeAgent pattern natively in TypeScript:
 *   Think → Generate Code/Tool Call → Execute → Observe → Think → ...
 *
 * Tools available:
 *   - All Fator X Edge Functions (llm-gateway, datahub-query, image-analysis, etc.)
 *   - External MCPs (MCPs externos, N8N, Chrome Browser)
 *   - HuggingFace Inference API (any model)
 *   - Web search via DuckDuckGo
 *
 * Actions:
 *   run          — Execute a task with the agent
 *   run_with_tools — Execute with specific tool subset
 *   list_tools   — List all available tools
 */

// ═══ TOOL REGISTRY — All tools the agent can use ═══
interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, { type: string; description: string; required?: boolean }>;
  execute: (params: Record<string, unknown>, context: AgentContext) => Promise<string>;
}

interface AgentContext {
  supabaseUrl: string;
  supabaseKey: string;
  authHeader: string;
  hfToken: string;
  /** Agente pedido na execução: instruções, modelo e dono do gasto no gateway. */
  agente?: AgenteDaExecucao | null;
}

interface AgentStep {
  step: number;
  thought: string;
  action: string;
  action_input: Record<string, unknown>;
  observation: string;
  timestamp: number;
  /** Duracao da execucao da ferramenta (0 quando a acao nao executou nada). */
  latency_ms?: number;
  /** false quando a ferramenta estourou, nao existe ou nao devolveu resposta valida. */
  tool_success?: boolean;
}

// O HTML de busca vem escapado. Decodificar depois de remover as tags pode recriar
// uma (`&lt;scr` + `ipt&gt;`), entao sai dai um texto plano desescapado, sem `<` e
// sem `>`: o agente le conteudo, nunca marcacao.
function textoPlano(texto: string): string {
  return decodeHtmlEntities(texto).replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Tira tags em passes sucessivos: remover uma tag pode RECRIAR outra (`<scr<script>ipt>`). */
function removerTags(html: string): string {
  let atual = html;
  let anterior: string;
  do {
    anterior = atual;
    atual = atual.replace(/<[^>]+>/g, '');
  } while (atual !== anterior);
  return atual;
}

// Remove as tags primeiro e so entao decodifica: na ordem inversa as entidades
// viram tag e o texto voltaria com marcacao.
function decodeHtmlEntities(texto: string): string {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

const MAX_STEPS = 10;
const STEP_TIMEOUT = 30000;

// ═══ SAFE FETCH (H1 fix): All tool fetches have timeout ═══
function safeFetch(url: string, options: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...options,
    signal: options.signal || AbortSignal.timeout(STEP_TIMEOUT),
  });
}

// ═══ BUILT-IN TOOLS ═══

function buildToolRegistry(ctx: AgentContext): AgentTool[] {
  return [
    // ── Fator X Edge Functions ──
    {
      name: 'query_database',
      description:
        'Query the Promo Brindes database (companies, contacts, cooperatives, products). Supports natural language questions about business data.',
      parameters: {
        question: {
          type: 'string',
          description: 'Natural language question about the data',
          required: true,
        },
        entity: {
          type: 'string',
          description: 'Entity type: empresa, contato, cooperativa, produto, conversa_whatsapp',
        },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/datahub-query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({
            action: 'natural_language_query',
            question: params.question,
            connection_id: 'bancodadosclientes',
          }),
        });
        const result = await resp.json();
        return JSON.stringify(result);
      },
    },
    {
      name: 'search_entities',
      description: 'Search for specific records in the database by name or keyword.',
      parameters: {
        entity: {
          type: 'string',
          description: 'Entity type: empresa, contato, cooperativa, produto',
          required: true,
        },
        search: { type: 'string', description: 'Search term', required: true },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/datahub-query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({
            action: 'query_entity',
            entity: params.entity,
            search: params.search,
            page_size: 10,
          }),
        });
        const result = await resp.json();
        return JSON.stringify({ total: result.total, data: (result.data || []).slice(0, 5) });
      },
    },
    {
      name: 'analyze_image',
      description:
        'Analyze a product image: classify product type, detect dominant color, check NSFW, detect objects.',
      parameters: {
        image_url: { type: 'string', description: 'URL of the image to analyze', required: true },
        analysis_type: {
          type: 'string',
          description: 'Type: classify, detect_color, detect_objects, check_nsfw, full_analysis',
        },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/image-analysis`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({
            action: params.analysis_type || 'full_analysis',
            image_url: params.image_url,
          }),
        });
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'transcribe_audio',
      description: 'Transcribe audio to text using Whisper. Supports Portuguese, English, Spanish.',
      parameters: {
        audio_url: { type: 'string', description: 'URL of the audio file', required: true },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/audio-transcribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({ action: 'transcribe', audio_url: params.audio_url }),
        });
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'generate_mockup',
      description:
        'Generate a professional product mockup. Removes background and creates studio-quality photo.',
      parameters: {
        product_image_url: {
          type: 'string',
          description: 'URL of the product photo',
          required: true,
        },
        background_prompt: {
          type: 'string',
          description: 'Description of desired background scene',
        },
        product_name: { type: 'string', description: 'Name of the product for better generation' },
      },
      execute: async (params) => {
        // Fetch image and convert to base64
        const imgResp = await safeFetch(params.product_image_url as string);
        const imgBuffer = await imgResp.arrayBuffer();
        const base64 = paraBase64(imgBuffer);

        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/product-mockup`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({
            action: 'generate_mockup',
            product_image_base64: base64,
            background_prompt: params.background_prompt,
            product_name: params.product_name,
          }),
        });
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'extract_document',
      description: 'Extract text from a document image or PDF using OCR.',
      parameters: {
        image_url: { type: 'string', description: 'URL of the document image', required: true },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/doc-ocr`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({ action: 'extract_text', image_url: params.image_url }),
        });
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'text_to_speech',
      description: 'Convert text to speech audio in Portuguese.',
      parameters: {
        text: { type: 'string', description: 'Text to convert to speech', required: true },
        language: { type: 'string', description: 'Language code: pt, en, es. Default: pt' },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/text-to-speech`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({
            text: params.text,
            language: params.language || 'pt',
            return_format: 'base64',
          }),
        });
        const result = await resp.json();
        if (!resp.ok || !result.audio_base64) {
          throw new Error(result.error ?? `text-to-speech respondeu ${resp.status}`);
        }
        return JSON.stringify({ status: 'ok', audio_length: result.audio_base64.length });
      },
    },

    // ── HuggingFace Direct Tools ──
    {
      name: 'classify_text',
      description:
        'Classify text into categories using zero-shot classification. Works in Portuguese.',
      parameters: {
        text: { type: 'string', description: 'Text to classify', required: true },
        categories: {
          type: 'string',
          description: 'Comma-separated list of possible categories',
          required: true,
        },
      },
      execute: async (params) => {
        const labels = (params.categories as string).split(',').map((s) => s.trim());
        const resp = await safeFetch(
          'https://router.huggingface.co/hf-inference/models/joeddav/xlm-roberta-large-xnli',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.hfToken}` },
            body: JSON.stringify({
              inputs: (params.text as string).substring(0, 500),
              parameters: { candidate_labels: labels },
            }),
          },
        );
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'detect_sentiment',
      description: 'Detect sentiment of text: positive, negative, or neutral.',
      parameters: {
        text: { type: 'string', description: 'Text to analyze', required: true },
      },
      execute: async (params) => {
        const resp = await safeFetch(
          'https://router.huggingface.co/hf-inference/models/cardiffnlp/twitter-roberta-base-sentiment-latest',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.hfToken}` },
            body: JSON.stringify({ inputs: (params.text as string).substring(0, 512) }),
          },
        );
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'extract_entities',
      description: 'Extract named entities (people, companies, locations) from text.',
      parameters: {
        text: { type: 'string', description: 'Text to extract entities from', required: true },
      },
      execute: async (params) => {
        const resp = await safeFetch(
          'https://router.huggingface.co/hf-inference/models/dslim/bert-base-NER',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.hfToken}` },
            body: JSON.stringify({ inputs: (params.text as string).substring(0, 1000) }),
          },
        );
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'translate',
      description:
        'Translate text between languages. Supports 200+ languages including Portuguese, English, Spanish.',
      parameters: {
        text: { type: 'string', description: 'Text to translate', required: true },
        source_lang: {
          type: 'string',
          description: 'Source language code (e.g., por_Latn, eng_Latn)',
          required: true,
        },
        target_lang: { type: 'string', description: 'Target language code', required: true },
      },
      execute: async (params) => {
        const resp = await safeFetch(
          'https://router.huggingface.co/hf-inference/models/facebook/nllb-200-distilled-600M',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.hfToken}` },
            body: JSON.stringify({
              inputs: (params.text as string).substring(0, 2000),
              parameters: { src_lang: params.source_lang, tgt_lang: params.target_lang },
            }),
          },
        );
        return JSON.stringify(await resp.json());
      },
    },
    {
      name: 'web_search',
      description: 'Search the web for current information.',
      parameters: {
        query: { type: 'string', description: 'Search query', required: true },
      },
      execute: async (params) => {
        // Use DuckDuckGo HTML search (no API key needed)
        const resp = await safeFetch(
          `https://html.duckduckgo.com/html/?q=${encodeURIComponent(params.query as string)}`,
          {
            headers: { 'User-Agent': 'FatorX-Agent/1.0' },
          },
        );
        const html = await resp.text();
        // Extract snippets from HTML (simplified)
        const snippets = html
          .match(/<a class="result__snippet"[^>]*>(.*?)<\/a>/g)
          ?.slice(0, 3)
          .map((s) => textoPlano(removerTags(s)).trim()) || ['No results found'];
        return JSON.stringify({ results: snippets });
      },
    },
    {
      name: 'ask_llm',
      description:
        'Ask a question to a powerful LLM for reasoning, analysis, or text generation. Use this for complex thinking tasks.',
      parameters: {
        question: { type: 'string', description: 'Question or prompt for the LLM', required: true },
        system_prompt: {
          type: 'string',
          description: 'Optional system prompt to guide the response',
        },
      },
      execute: async (params) => {
        const resp = await safeFetch(`${ctx.supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: ctx.authHeader,
            apikey: ctx.supabaseKey,
          },
          body: JSON.stringify({
            model: 'huggingface/Qwen/Qwen3-30B-A3B',
            messages: [
              ...(params.system_prompt ? [{ role: 'system', content: params.system_prompt }] : []),
              { role: 'user', content: params.question },
            ],
            temperature: 0.3,
            max_tokens: 1000,
          }),
        });
        const result = await resp.json();
        return result.content || JSON.stringify(result);
      },
    },
  ];
}

// ═══ REACT AGENT LOOP ═══

const REACT_SYSTEM_PROMPT = `You are a ReAct agent — you Think, then Act, then Observe, then Think again.

You have access to tools. To use a tool, respond in EXACTLY this format:

Thought: I need to [reasoning about what to do next]
Action: tool_name
Action Input: {"param1": "value1", "param2": "value2"}

After receiving an observation, think again and decide if you need another action or if you can give the final answer.

When you have enough information to answer, respond with:

Thought: I now have enough information to answer.
Final Answer: [your complete answer here]

CRITICAL RULES:
- ALWAYS start with "Thought:"
- Use ONLY the tools listed below
- Action Input MUST be valid JSON
- Never fabricate observations — wait for real tool results
- Respond in the same language as the user's question
- Be concise and factual

Available tools:
{TOOLS}`;

async function runAgent(
  task: string,
  tools: AgentTool[],
  ctx: AgentContext,
  model: string,
  maxSteps: number,
  onEvent?: (event: { type: string; data: Record<string, unknown> }) => void,
): Promise<{ answer: string; steps: AgentStep[]; totalTokens: number; totalCost: number }> {
  const steps: AgentStep[] = [];
  let totalTokens = 0;
  let totalCost = 0;

  const toolDescriptions = tools
    .map((t) => {
      const paramStr = Object.entries(t.parameters)
        .map(([k, v]) => `  - ${k} (${v.type}${v.required ? ', required' : ''}): ${v.description}`)
        .join('\n');
      return `${t.name}: ${t.description}\n  Parameters:\n${paramStr}`;
    })
    .join('\n\n');

  const protocolo = REACT_SYSTEM_PROMPT.replace('{TOOLS}', toolDescriptions);
  // O protocolo ReAct vem por último: é o formato que o laço abaixo sabe ler.
  const systemPrompt = ctx.agente ? `${ctx.agente.instrucoes}\n\n---\n\n${protocolo}` : protocolo;

  const messages: Array<{ role: string; content: string }> = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: task },
  ];

  onEvent?.({ type: 'RUN_STARTED', data: { task, model, max_steps: maxSteps } });

  for (let step = 0; step < maxSteps; step++) {
    onEvent?.({
      type: 'STATE_DELTA',
      data: { delta: { current_step: step + 1, status: 'thinking' } },
    });

    const llmResp = await fetch(`${ctx.supabaseUrl}/functions/v1/llm-gateway`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: ctx.authHeader,
        apikey: ctx.supabaseKey,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.2,
        max_tokens: 1500,
        stream: true, // Internal streaming for faster reactivity
        ...(ctx.agente && {
          agent_id: ctx.agente.id,
          ...(ctx.agente.workspaceId && { workspace_id: ctx.agente.workspaceId }),
        }),
      }),
      signal: AbortSignal.timeout(STEP_TIMEOUT),
    });

    if (!llmResp.ok) {
      const error = await llmResp.text();
      throw new Error(`LLM Gateway error: ${error}`);
    }

    let response = '';
    const reader = llmResp.body?.getReader();
    if (!reader) throw new Error('No reader available from LLM Gateway');
    const textDecoder = new TextDecoder();
    // Uma linha SSE pode chegar partida entre dois pacotes.
    let pendente = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pendente += textDecoder.decode(value, { stream: true });
      const partes = pendente.split('\n');
      pendente = partes.pop() ?? '';
      const lines = partes.filter((l) => l.startsWith('data: '));

      for (const line of lines) {
        const raw = line.slice(6);
        if (raw === '[DONE]') continue;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_e) {
          continue; // Skip parse errors for non-JSON lines
        }
        // O gateway já respondeu 200 quando o provedor cai: a falha vem como evento, e ignorá-la
        // fazia o pedaço recebido virar a resposta final do agente.
        if (typeof parsed.error === 'string') throw new Error(`LLM Gateway error: ${parsed.error}`);
        if (parsed.done === true) {
          // Consumo medido pelo gateway; antes eram uma estimativa por letra e um custo fixo.
          totalTokens += Number(parsed.tokens?.total ?? 0);
          totalCost += Number(parsed.cost_usd ?? 0);
        }
        const token = parsed.token || parsed.choices?.[0]?.delta?.content || '';
        if (token) {
          response += token;
          onEvent?.({ type: 'TEXT_MESSAGE_CONTENT', data: { token } });
        }
      }
    }

    const thoughtMatch = response.match(/Thought:\s*(.*?)(?=\n(?:Action|Final Answer))/s);
    const actionMatch = response.match(/Action:\s*(\S+)/);
    const actionInputMatch = response.match(/Action Input:\s*(\{[\s\S]*?\})/);
    const finalAnswerMatch = response.match(/Final Answer:\s*([\s\S]*?)$/);

    const thought = thoughtMatch?.[1]?.trim() || response;

    if (finalAnswerMatch) {
      const answer = finalAnswerMatch[1].trim();
      steps.push({
        step: step + 1,
        thought,
        action: 'final_answer',
        action_input: {},
        observation: answer,
        timestamp: Date.now(),
      });
      onEvent?.({ type: 'TEXT_MESSAGE_CONTENT', data: { content: answer } });
      onEvent?.({ type: 'RUN_FINISHED', data: { answer, total_steps: step + 1 } });
      return { answer, steps, totalTokens, totalCost };
    }

    if (actionMatch && actionInputMatch) {
      const toolName = actionMatch[1].trim();
      let toolInput: Record<string, unknown> = {};
      try {
        toolInput = JSON.parse(actionInputMatch[1]);
      } catch {
        toolInput = { raw: actionInputMatch[1] };
      }

      onEvent?.({ type: 'TOOL_CALL_START', data: { name: toolName, args: toolInput } });
      onEvent?.({
        type: 'STATE_DELTA',
        data: { delta: { status: 'acting', current_tool: toolName } },
      });

      const tool = tools.find((t) => t.name === toolName);
      let observation: string;
      let toolSuccess = true;
      const toolStart = Date.now();

      if (tool) {
        try {
          observation = await tool.execute(toolInput, ctx);
          if (observation.length > 3000) {
            observation = observation.substring(0, 3000) + '\n... [truncated]';
          }
        } catch (e) {
          toolSuccess = false;
          observation = `Error executing ${toolName}: ${(e as Error).message}`;
        }
      } else {
        toolSuccess = false;
        observation = `Tool "${toolName}" not found. Available tools: ${tools.map((t) => t.name).join(', ')}`;
      }
      const toolLatencyMs = Date.now() - toolStart;

      onEvent?.({ type: 'TOOL_CALL_END', data: { name: toolName, result: observation } });

      steps.push({
        step: step + 1,
        thought,
        action: toolName,
        action_input: toolInput,
        observation,
        timestamp: Date.now(),
        latency_ms: toolLatencyMs,
        tool_success: toolSuccess,
      });

      messages.push({ role: 'assistant', content: response });
      messages.push({ role: 'user', content: `Observation: ${observation}` });

      const MAX_CONTEXT_MESSAGES = 8;
      if (messages.length > MAX_CONTEXT_MESSAGES) {
        const systemPromptMsg = messages[0];
        const taskMsg = messages[1];
        const oldMessages = messages.slice(2, -6);
        const summary = oldMessages
          .filter((m) => m.role === 'user' && m.content.startsWith('Observation:'))
          .map((m) => m.content.substring(0, 150))
          .join(' | ');
        const contextMsg = {
          role: 'user',
          content: `[Previous steps summary: ${summary.substring(0, 500)}]`,
        };
        const recentMessages = messages.slice(-6);
        messages.length = 0;
        messages.push(systemPromptMsg, taskMsg, contextMsg, ...recentMessages);
      }
    } else {
      steps.push({
        step: step + 1,
        thought,
        action: 'none',
        action_input: {},
        observation: 'No valid action found in response',
        timestamp: Date.now(),
      });

      if (!response.includes('Action:')) {
        onEvent?.({ type: 'TEXT_MESSAGE_CONTENT', data: { content: thought } });
        onEvent?.({ type: 'RUN_FINISHED', data: { answer: thought, total_steps: step + 1 } });
        return { answer: thought, steps, totalTokens, totalCost };
      }

      messages.push({ role: 'assistant', content: response });
      messages.push({
        role: 'user',
        content:
          'Observation: Your response did not contain a valid Action. Please use the exact format: Action: tool_name\nAction Input: {"param": "value"}',
      });
    }
  }

  const lastStep = steps[steps.length - 1];
  const finalAnswer =
    lastStep?.observation || 'Agent reached maximum steps without a final answer.';
  onEvent?.({ type: 'RUN_FINISHED', data: { answer: finalAnswer, error: 'Max steps reached' } });
  return {
    answer: finalAnswer,
    steps,
    totalTokens,
    totalCost,
  };
}

// ═══ MAIN HANDLER ═══

/**
 * Grava uma linha de `agent_traces` por ferramenta executada (`event = 'tool.call'`),
 * com `tool_name`/`tool_success`/`tool_latency_ms`.
 *
 * Sem isso a tabela so guarda um resumo por run (`smolagent_run`) e as telas de SLO
 * nao separam falha de ferramenta de falha de modelo: os filtros "Tool failures"
 * existiam na UI mas nunca recebiam dado. Best-effort - telemetria nunca derruba o run.
 */
async function registrarFerramentasExecutadas(
  supabase: SupabaseClient,
  userId: string,
  agentId: string | null,
  steps: AgentStep[],
): Promise<void> {
  const chamadas = steps.filter((s) => s.action !== 'final_answer' && s.action !== 'none');
  if (chamadas.length === 0) return;
  try {
    const { data: member } = await supabase
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', userId)
      .limit(1)
      .single();
    const workspaceId = (member as { workspace_id?: string | null } | null)?.workspace_id;
    if (!workspaceId) return;

    const rows = chamadas.map((s) => ({
      agent_id: agentId,
      user_id: userId,
      workspace_id: workspaceId,
      event: 'tool.call',
      level: s.tool_success === false ? 'error' : 'info',
      latency_ms: s.latency_ms ?? 0,
      tool_name: s.action,
      tool_success: s.tool_success !== false,
      tool_latency_ms: s.latency_ms ?? 0,
      input: s.action_input,
      output: { observation: s.observation.substring(0, 2000) },
      metadata: { runtime: 'smolagent-runtime', step: s.step },
    }));
    const { error } = await supabase.from('agent_traces').insert(rows);
    if (error) console.warn('[smolagent] falha ao registrar tool.call:', error.message);
  } catch (err) {
    console.warn(
      '[smolagent] telemetria de ferramenta falhou:',
      err instanceof Error ? err.message : String(err),
    );
  }
}

serveComTelemetria('smolagent-runtime', async (req) => {
  // Por requisição, nunca em variável de módulo: o isolate atende várias ao mesmo tempo, e a
  // última a entrar trocava o Allow-Origin das que ainda estavam respondendo.
  const jsonHeaders = { ...getCorsHeaders(req), 'Content-Type': 'application/json' };
  const jsonResponse = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: jsonHeaders });
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const authHeader = req.headers.get('Authorization')!;
    const supabaseUrl = requireEnv('SUPABASE_URL');
    const supabaseKey = requireEnv('SUPABASE_ANON_KEY');
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

    // Etapa 203: cada chamada dispara um agente — preset `heavy` (5/min).
    // Estado em memoria do isolate ate as etapas 093-094; a autenticacao e o
    // controle principal, este e o secundario.
    const rateCheck = checkRateLimit(`user:${user.id}`, RATE_LIMITS.heavy);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, jsonHeaders);

    const hfToken = requireEnv('HF_API_TOKEN');

    // Antes: 400 `{ error: 'Payload inválido', details: <fieldErrors do zod> }`, e o
    // mesmo 400 quando o corpo nem era JSON. Agora e o 422 canonico com `fields[]`.
    const { data: parsedBody, error: validationError } = await parseBody(
      req,
      SmolagentRuntimeContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const body = parsedBody!;
    const { action, stream } = body;

    const ctx: AgentContext = { supabaseUrl, supabaseKey, authHeader, hfToken };
    let allTools = buildToolRegistry(ctx);
    let toolsBlocked: FerramentaBloqueada[] = [];
    if (body.agent_id && action !== 'list_tools') {
      ctx.agente = await carregarAgente(supabase, body.agent_id);
      if (!ctx.agente) return jsonResponse({ error: 'Agente não encontrado' }, 404);
      const { permitidas, bloqueadas } = aplicarPoliticas(allTools, ctx.agente.politicas);
      allTools = permitidas;
      toolsBlocked = bloqueadas;
    }
    // Modelo pedido na chamada, depois o do agente, depois o padrão do runtime.
    const modeloPadrao = ctx.agente?.model || 'huggingface/Qwen/Qwen3-30B-A3B';

    if (stream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const emit = (event: { type: string; data: Record<string, unknown> }) => {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ ...event.data, type: event.type })}\n\n`),
            );
          };

          try {
            const { task, model: reqModel, max_steps } = body;
            if (!task) {
              emit({ type: 'RUN_ERROR', data: { error: 'task required' } });
              controller.close();
              return;
            }

            const model = reqModel || modeloPadrao;
            const maxSteps = Math.min(max_steps || MAX_STEPS, 15);

            await runAgent(task, allTools, ctx, model, maxSteps, (event) => {
              emit(event);
            });

            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          } catch (e) {
            emit({ type: 'RUN_ERROR', data: { error: (e as Error).message } });
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          ...getCorsHeaders(req),
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    }

    // ═══ ACTION: list_tools ═══
    if (action === 'list_tools') {
      return jsonResponse({
        tools: allTools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
        total: allTools.length,
      });
    }

    // ═══ ACTION: run — Execute a task ═══
    if (action === 'run') {
      const { task, model: reqModel, max_steps } = body;
      if (!task) return jsonResponse({ error: 'task required' }, 400);

      const model = reqModel || modeloPadrao;
      const maxSteps = Math.min(max_steps || MAX_STEPS, 15);

      const startTime = Date.now();
      const result = await runAgent(task, allTools, ctx, model, maxSteps);
      const totalMs = Date.now() - startTime;

      // Store agent run in traces
      const { data: member } = await supabase
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', user.id)
        .limit(1)
        .single();
      const workspaceDaTrace = ctx.agente?.workspaceId ?? member?.workspace_id;
      let traceSaved = false;
      if (workspaceDaTrace) {
        const { error: traceError } = await supabase.from('agent_traces').insert({
          // agent_traces.agent_id tem FK em agents: sem agente, grava nulo.
          agent_id: ctx.agente?.id ?? null,
          user_id: user.id,
          workspace_id: workspaceDaTrace,
          event: 'smolagent_run',
          level: 'info',
          input: { task, model, max_steps: maxSteps },
          output: { answer: result.answer.substring(0, 2000), steps_count: result.steps.length },
          metadata: {
            runtime: 'smolagent-runtime',
            total_tokens: result.totalTokens,
            total_cost_usd: result.totalCost,
            latency_ms: totalMs,
            tools_used: [
              ...new Set(
                result.steps
                  .map((s) => s.action)
                  .filter((a) => a !== 'final_answer' && a !== 'none'),
              ),
            ],
          },
        });
        if (traceError) {
          console.error('[smolagent-runtime] agent_trace nao gravado:', traceError.message);
        }
        traceSaved = !traceError;
      }

      await registrarFerramentasExecutadas(supabase, user.id, ctx.agente?.id ?? null, result.steps);

      return jsonResponse({
        answer: result.answer,
        steps: result.steps,
        total_steps: result.steps.length,
        total_tokens: result.totalTokens,
        total_cost_usd: Math.round(result.totalCost * 1000000) / 1000000,
        latency_ms: totalMs,
        // Nome que a página do Smolagent lê no card de latência.
        total_latency_ms: totalMs,
        model,
        runtime: 'smolagent-runtime',
        tools_available: allTools.length,
        tools_blocked: toolsBlocked,
        trace_saved: traceSaved,
      });
    }

    // ═══ ACTION: run_with_tools — Execute with specific tools ═══
    if (action === 'run_with_tools') {
      const { task, tool_names, model: reqModel, max_steps } = body;
      if (!task) return jsonResponse({ error: 'task required' }, 400);

      const selectedTools = tool_names
        ? allTools.filter((t) => (tool_names as string[]).includes(t.name))
        : allTools;

      if (selectedTools.length === 0) {
        return jsonResponse(
          { error: 'No valid tools selected', available: allTools.map((t) => t.name) },
          400,
        );
      }

      const model = reqModel || modeloPadrao;
      const maxSteps = Math.min(max_steps || MAX_STEPS, 15);

      const startTime = Date.now();
      const result = await runAgent(task, selectedTools, ctx, model, maxSteps);
      const totalMs = Date.now() - startTime;

      await registrarFerramentasExecutadas(supabase, user.id, ctx.agente?.id ?? null, result.steps);

      return jsonResponse({
        answer: result.answer,
        steps: result.steps,
        total_steps: result.steps.length,
        total_tokens: result.totalTokens,
        total_cost_usd: Math.round(result.totalCost * 1000000) / 1000000,
        latency_ms: totalMs,
        total_latency_ms: totalMs,
        model,
        tools_used: selectedTools.map((t) => t.name),
        tools_blocked: toolsBlocked,
      });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (error: unknown) {
    console.error('smolagent-runtime error:', error);
    return jsonResponse({ error: 'Internal server error' }, 500);
  }
});
