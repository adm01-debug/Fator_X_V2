import { fetchWithTimeout } from '../_shared/retry.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  authenticateRequest,
  parseBody,
} from '../_shared/mod.ts';
import { QuickAgentTestContracts } from '../_shared/contracts.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import { appendSkillsToPrompt, countInjectedSkills } from '../_shared/skills.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
// Quick Agent Test — runs a single LLM call against Lovable AI Gateway
// for the wizard's "test before save" feature.

function jsonResponse(body: unknown, status = 200, corsHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Modelos que o wizard de fato manda, em formato canonico de gateway.
 * ESPELHO de `quickModelSchema` (src/lib/validations/quickAgentSchema.ts):
 * `src/test/quick-agent-test-modelos-paridade.test.ts` quebra se divergirem.
 * Sao repassados como vieram — remapear aqui rebaixaria em silencio o modelo
 * que o usuario escolheu.
 */
const MODELOS_CANONICOS = new Set([
  'google/gemini-2.5-flash',
  'google/gemini-2.5-flash-lite',
  'google/gemini-2.5-pro',
  'google/gemini-3-flash-preview',
  'google/gemini-3.1-pro-preview',
  'openai/gpt-5',
  'openai/gpt-5-mini',
  'openai/gpt-5-nano',
  'openai/gpt-5.2',
  'claude-sonnet-4-6',
]);

/**
 * Resolve o modelo pedido para um id que o gateway aceita.
 * Lista fechada: antes, qualquer string caia num default generico, e quem chama
 * escolhia o modelo — ou seja, o preco por token. Fora da lista agora e 400.
 * Os ids "amigaveis" (gpt-4o, claude-*, llama-4) vem do catalogo antigo
 * (src/lib/validations/agentSchema.ts) e seguem mapeados por compatibilidade.
 */
function mapModel(model: string): string | null {
  const m = model.toLowerCase();
  if (MODELOS_CANONICOS.has(m)) return m;
  if (m.includes('gpt-4o') || m.includes('gpt-4-turbo')) return 'openai/gpt-5-mini';
  if (m.includes('claude')) return 'google/gemini-2.5-pro';
  if (m.includes('gemini-1.5-pro')) return 'google/gemini-2.5-pro';
  if (m.includes('gemini')) return 'google/gemini-2.5-flash';
  if (m.includes('llama')) return 'google/gemini-2.5-flash-lite';
  return null;
}

Deno.serve(handlerComTelemetria('quick-agent-test', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (body: unknown, status = 200) => jsonResponse(body, status, corsHeaders);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  // Etapa 024 do docs/qa/04-PLANO.md: sem identidade, com `system_prompt` livre de
  // 20.000 caracteres e `model` escolhido pelo chamador, esta function era um proxy
  // generico de LLM aberto na internet, pago com a chave do dono (AI_API_KEY_ENV).
  // O gate vem antes do payload: quem define prompt e modelo precisa ser conhecido.
  const auth = await authenticateRequest(req, { requireWorkspace: true });
  if (auth.error) return auth.error;

  const identifier = getRateLimitIdentifier(req, auth.user.id);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

  try {
    if (req.method !== 'POST') {
      return json({ error: 'Method not allowed' }, 405);
    }

    // Antes: 400 com { error: 'Payload inválido', details: fieldErrors } — envelope
    // só desta edge. Agora é o 422 canônico { error, code, message, fields[] }.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      QuickAgentTestContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;

    const {
      system_prompt: rawSystemPrompt,
      user_message: userMessage,
      model,
      skills,
    } = parsed!;
    // Mesma seção determinística do preview/runtime — sem duplicar se já existir.
    const systemPrompt = appendSkillsToPrompt(rawSystemPrompt, skills);
    // Fonte da verdade para a UI: quantas skills realmente entraram no prompt.
    const skillsInjectedCount = countInjectedSkills(skills);

    const mapped = mapModel(model);
    if (!mapped) {
      return json({ error: `Modelo não suportado: ${model}` }, 400);
    }
    const startedAt = Date.now();

    // Antes chamava a OpenRouter direto com a chave do dono: sem orcamento e sem
    // rastro de consumo. O llm-gateway aplica check_budget e grava o trace; ele
    // exige JWT de usuario, por isso repassamos o header do chamador.
    const authHeader = req.headers.get('Authorization')!;
    const upstream = await fetchWithTimeout(
      `${requireEnv('SUPABASE_URL')}/functions/v1/llm-gateway`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
          'Content-Type': 'application/json',
          'x-caller-function': 'quick-agent-test',
        },
        body: JSON.stringify({
          model: mapped,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
          max_tokens: 800,
        }),
      },
    );

    const latencyMs = Date.now() - startedAt;

    // Estas três recusas são resultado do teste e vão com 200 + `error`: em status não-2xx o
    // supabase-js descarta o corpo, e as telas (que já leem `payload.error`) mostravam só
    // "Edge Function returned a non-2xx status code".
    if (upstream.status === 429) {
      return json({
        error: 'Limite de requisições atingido. Aguarde alguns segundos e tente novamente.',
        code: 'RATE_LIMITED',
      });
    }
    if (upstream.status === 402) {
      return json({
        error:
          'Orçamento do workspace esgotado. Ajuste o limite em Configurações > Workspace > Uso.',
        code: 'BUDGET_EXCEEDED',
      });
    }
    // Guardrail do gateway (injeção de prompt / PII): devolve o motivo, nao 502.
    if (upstream.status === 403) {
      const blocked = await upstream.json().catch(() => ({}));
      return json({
        error: blocked?.error ?? 'Bloqueado pelos guardrails',
        code: 'GUARDRAIL_BLOCKED',
      });
    }
    if (!upstream.ok) {
      const text = await upstream.text();
      console.error('AI gateway error', upstream.status, text);
      return json({ error: `Erro do gateway (${upstream.status})` }, 502);
    }

    // O gateway devolve { content, tokens: { prompt, completion, total } },
    // nao o formato da OpenAI.
    const data = await upstream.json();
    const content = data?.content ?? '';
    const usage = data?.tokens ?? {};
    // Custo medido pelo gateway (preço do banco). `undefined` quando o gateway
    // não sabe o preço do modelo — nesse caso não inventamos número (etapa 124).
    const gatewayCost = data?.cost_usd;
    const costUsd = typeof gatewayCost === 'number' ? gatewayCost : undefined;

    return json({
      response: typeof content === 'string' ? content : JSON.stringify(content),
      latency_ms: latencyMs,
      input_tokens: Number(usage.prompt ?? 0),
      output_tokens: Number(usage.completion ?? 0),
      total_tokens: Number(usage.total ?? 0),
      cost_usd: costUsd,
      // O gateway pode trocar o modelo por cadeia de fallback; `data.model` e o
      // que de fato rodou. Antes a tela mostrava o pedido como se fosse o usado.
      model_used: data?.model ?? mapped,
      resolved_model: mapped,
      requested_model: model,
      skills_injected_count: skillsInjectedCount,
    });
  } catch (e) {
    console.error('quick-agent-test error', e);
    return json({ error: e instanceof Error ? e.message : 'Erro inesperado' }, 500);
  }
}));
