import { fetchWithTimeout } from '../_shared/retry.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  aiCostUsd,
  registrarConsumoLlm,
  type AiUsage,
} from '../_shared/ai-provider.ts';
import {
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  getCorsHeaders,
  parseBody,
  validateWorkspaceMembership,
} from '../_shared/mod.ts';
import { BrowserAgentRunContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { buscarPagina, destinoPublico } from './destino.ts';

/**
 * A tela espera a resposta desta chamada, e o Supabase corta em 150 s sem resposta. O laço para
 * antes, com folga para a página e a decisão em curso, e fecha a sessão com o que já leu.
 */
const PRAZO_DO_LACO_MS = 90_000;
const TEMPO_DA_PAGINA_MS = 15_000;

interface SimplifiedDOM {
  url: string;
  title: string;
  text: string;
  screenshot?: string; // Base64 screenshot
  elements: Array<{
    idx: number;
    tag: string;
    text: string;
    href?: string;
    type?: string;
    name?: string;
    x?: number;
    y?: number;
  }>;
}

async function fetchAndSimplify(enderecoPedido: string): Promise<SimplifiedDOM> {
  const { resposta, url } = await buscarPagina(enderecoPedido, (destino) =>
    fetchWithTimeout(destino, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LovableBrowserAgent/1.0)' },
      redirect: 'manual',
      timeoutMs: TEMPO_DA_PAGINA_MS,
    }),
  );
  const html = await resposta.text();

  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = titleMatch?.[1]?.trim() ?? url;

  // Strip scripts/styles
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

  // Extract clickable elements
  const elements: SimplifiedDOM['elements'] = [];
  let idx = 0;
  const interactiveRegex =
    /<(a|button|input|textarea|select)\b([^>]*)>([\s\S]*?)<\/\1>|<(input|img)\b([^>]*)\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = interactiveRegex.exec(cleaned)) !== null && idx < 80) {
    const tag = (m[1] || m[4] || '').toLowerCase();
    const attrs = m[2] || m[5] || '';
    const inner = (m[3] || '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const hrefM = attrs.match(/href=["']([^"']+)["']/i);
    const typeM = attrs.match(/type=["']([^"']+)["']/i);
    const nameM = attrs.match(/name=["']([^"']+)["']/i);
    const placeholderM = attrs.match(/placeholder=["']([^"']+)["']/i);
    const valueM = attrs.match(/value=["']([^"']+)["']/i);
    const ariaM = attrs.match(/aria-label=["']([^"']+)["']/i);
    const text = (inner || ariaM?.[1] || placeholderM?.[1] || valueM?.[1] || '').slice(0, 100);
    if (!text && tag !== 'input' && tag !== 'textarea') continue;
    elements.push({
      idx: idx++,
      tag,
      text,
      href: hrefM?.[1],
      type: typeM?.[1],
      name: nameM?.[1],
    });
  }

  // Plain text
  const text = cleaned
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);

  return { url, title, text, elements };
}

async function decideAction(
  goal: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  history: any[],
  dom: SimplifiedDOM,
  apiKey: string,
  aoConsumir: (usage: AiUsage | null | undefined) => Promise<void>,
) {
  const _elementsList = dom.elements
    .map(
      (e) =>
        `[${e.idx}] <${e.tag}${e.type ? ` type=${e.type}` : ''}${e.name ? ` name=${e.name}` : ''}${e.href ? ` href=${e.href.slice(0, 60)}` : ''}> ${e.text}`,
    )
    .join('\n');

  const systemPrompt = `Você é um agente autônomo de navegação web avançado. Analise o DOM e a imagem (se disponível) para decidir o próximo passo.
  
Ações disponíveis (responda APENAS via tool call):
- click(idx): Clicar num elemento pelo índice numérico.
- type(idx, text): Preencher um campo de input com texto.
- scroll(direction): Rolar a página ("up", "down").
- navigate(url): Ir para uma URL absoluta.
- wait(ms): Aguardar carregamento de elementos dinâmicos.
- extract(description): Extrair informação visível.
- done(result): Finalizar com o resultado consolidado.

Regras de Ouro:
1. Se o objetivo foi alcançado, use done().
2. Se houver um cookie banner ou modal bloqueando, tente fechar primeiro.
3. Se não encontrar o que procura, tente scroll("down").
4. Mantenha o raciocínio (reasoning) conciso e focado na intenção estratégica.`;

  const userMsg = [
    {
      type: 'text',
      text: `OBJETIVO: ${goal}\nPÁGINA: ${dom.url}\nTÍTULO: ${dom.title}\n\nHISTÓRICO:\n${
        history
          .slice(-5)
          .map((h, i) => `${i + 1}. ${h.action} -> ${h.reasoning}`)
          .join('\n') || '(vazio)'
      }`,
    },
  ];

  if (dom.screenshot) {
    userMsg.push({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${dom.screenshot}` },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    } as any);
  }

  userMsg.push({
    type: 'text',
    text: `ELEMENTOS INTERATIVOS:\n${dom.elements.map((e) => `[${e.idx}] <${e.tag}> ${e.text}`).join('\n')}\n\nCONTEÚDO TEXTUAL:\n${dom.text.slice(0, 1000)}`,
  });

  const tools = [
    {
      type: 'function',
      function: {
        name: 'next_action',
        description: 'Decidir próxima ação do agente',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: ['click', 'type', 'scroll', 'navigate', 'wait', 'extract', 'done'],
            },
            idx: { type: 'number' },
            text: { type: 'string' },
            direction: { type: 'string', enum: ['up', 'down'] },
            ms: { type: 'number' },
            result: { type: 'string' },
            reasoning: { type: 'string' },
          },
          required: ['action', 'reasoning'],
        },
      },
    },
  ];

  const resp = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...AI_CHAT_DEFAULTS,
      messages: [
        { role: 'system', content: systemPrompt },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        { role: 'user', content: userMsg as any },
      ],
      tools,
      tool_choice: { type: 'function', function: { name: 'next_action' } },
    }),
  });

  if (!resp.ok) {
    if (resp.status === 429) throw new Error('RATE_LIMIT');
    if (resp.status === 402) throw new Error('PAYMENT_REQUIRED');
    throw new Error(`AI gateway: ${resp.status}`);
  }

  const data = await resp.json();
  await aoConsumir(data.usage);
  const tc = data.choices?.[0]?.message?.tool_calls?.[0];
  if (!tc) throw new Error('No tool call in response');
  return JSON.parse(tc.function.arguments);
}

Deno.serve(handlerComTelemetria('browser-agent-run', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { supabase, supabaseAdmin } = auth;
    const userId = auth.user.id;

    const rateResult = checkRateLimit(getRateLimitIdentifier(req, userId), RATE_LIMITS.heavy);
    if (!rateResult.allowed) return createRateLimitResponse(rateResult, getCorsHeaders(req));

    // Antes: 400 com `{ error: {...fieldErrors} }` — e corpo não-JSON virava 500, porque
    // `req.json()` estourava sem `.catch`. Agora: 400 `Invalid request body` para JSON
    // quebrado e 422 canônico (`code: VALIDATION_ERROR` + `fields[]`) para payload inválido.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      BrowserAgentRunContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const { goal, start_url, agent_id, workspace_id, max_steps } = parsed!;

    // A tela não manda workspace, e a política de `browser_sessions` recusa linha sem ele.
    const workspaceId = workspace_id ?? auth.workspaceId;
    if (
      !workspaceId ||
      (workspaceId !== auth.workspaceId &&
        !(await validateWorkspaceMembership(supabaseAdmin, userId, workspaceId)))
    ) {
      return new Response(JSON.stringify({ error: 'Sem acesso a este workspace' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    try {
      destinoPublico(start_url);
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: budget } = await supabaseAdmin.rpc('check_budget', {
      p_workspace_id: workspaceId,
    });
    if (budget?.configured && !budget.allowed) {
      return new Response(
        JSON.stringify({ error: 'Orçamento do workspace esgotado', reason: budget.reason }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const apiKey = requireEnv(AI_API_KEY_ENV);

    // Create session
    const { data: session, error: sessErr } = await supabase
      .from('browser_sessions')
      .insert({
        user_id: userId,
        workspace_id: workspaceId,
        agent_id: agent_id ?? null,
        goal,
        start_url,
        max_steps,
        status: 'running',
      })
      .select()
      .single();
    if (sessErr || !session) throw new Error(sessErr?.message ?? 'Failed to create session');

    // Run loop
    let currentUrl = start_url;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    const steps: any[] = [];
    let finalResult: string | null = null;
    let status: 'completed' | 'failed' | 'cancelled' = 'failed';
    let errorMessage: string | null = null;
    let custoUsd = 0;
    const aoConsumir = async (usage: AiUsage | null | undefined) => {
      const modelo = AI_CHAT_DEFAULTS.model;
      custoUsd +=
        aiCostUsd(modelo, usage?.prompt_tokens ?? 0, usage?.completion_tokens ?? 0) ?? 0;
      await registrarConsumoLlm(
        supabaseAdmin,
        { caller: 'browser-agent-run', workspaceId, agentId: agent_id ?? null, userId },
        modelo,
        usage,
      );
    };
    const inicio = Date.now();

    try {
      for (let i = 0; i < max_steps; i++) {
        if (Date.now() - inicio > PRAZO_DO_LACO_MS) {
          errorMessage = `Tempo esgotado depois de ${steps.length} de ${max_steps} passos`;
          break;
        }
        // Check cancellation
        const { data: live } = await supabase
          .from('browser_sessions')
          .select('status')
          .eq('id', session.id)
          .single();
        if (live?.status === 'cancelled') {
          status = 'cancelled';
          break;
        }

        const dom = await fetchAndSimplify(currentUrl);
        currentUrl = dom.url;
        const decision = await decideAction(goal, steps, dom, apiKey, aoConsumir);

        const step = {
          step_index: i,
          url: currentUrl,
          action: decision.action,
          args: { idx: decision.idx, text: decision.text, result: decision.result },
          reasoning: decision.reasoning,
          ts: new Date().toISOString(),
        };
        steps.push(step);

        if (decision.action === 'done') {
          finalResult = decision.result ?? 'Concluído';
          status = 'completed';
          break;
        } else if (decision.action === 'extract') {
          finalResult = (finalResult ? finalResult + '\n' : '') + (decision.result ?? '');
        } else if (decision.action === 'navigate') {
          if (decision.text) currentUrl = decision.text;
        } else if (decision.action === 'click') {
          const el = dom.elements.find((e) => e.idx === decision.idx);
          if (el?.href) {
            try {
              currentUrl = new URL(el.href, currentUrl).toString();
            } catch {
              /* ignore */
            }
          }
        } else if (decision.action === 'type') {
          // Stateless: only logged, real form submit not supported in DOM-only mode
        }

        // Persist progress
        await supabase
          .from('browser_sessions')
          .update({
            steps,
            steps_count: steps.length,
          })
          .eq('id', session.id);
      }

      if (status !== 'completed' && status !== 'cancelled') {
        // Só `done` conclui o objetivo; o que foi extraído até aqui fica em `final_result`.
        status = 'failed';
        errorMessage ??= `O agente usou os ${max_steps} passos sem concluir o objetivo`;
      }
    } catch (loopErr) {
      errorMessage = loopErr instanceof Error ? loopErr.message : String(loopErr);
      status = 'failed';
    }

    // A coluna é inteira: o arredondamento é um só, no total.
    const costCents = Math.round(custoUsd * 100);
    const { error: fechoErr } = await supabase
      .from('browser_sessions')
      .update({
        status,
        steps,
        steps_count: steps.length,
        final_result: finalResult,
        error_message: errorMessage,
        cost_cents: costCents,
        ended_at: new Date().toISOString(),
      })
      .eq('id', session.id);
    if (fechoErr) console.error('browser-agent-run: fecho não gravado:', fechoErr.message);

    return new Response(
      JSON.stringify({
        session_id: session.id,
        status,
        steps_count: steps.length,
        final_result: finalResult,
        error: errorMessage,
        cost_cents: costCents,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (e) {
    console.error('browser-agent-run error:', e);
    const msg = e instanceof Error ? e.message : 'Unknown error';
    const status = msg === 'RATE_LIMIT' ? 429 : msg === 'PAYMENT_REQUIRED' ? 402 : 500;
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
