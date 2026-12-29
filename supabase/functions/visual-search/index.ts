/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Visual Search
 * ═══════════════════════════════════════════════════════════════
 * Image-based semantic search over the Knowledge Base.
 *
 * Pipeline:
 *  1. Receive base64 image (data URL or raw b64) + optional hint
 *  2. Use o provedor de IA das edges (DeepSeek Flash, multimodal)
 *     to extract a rich textual description of the image
 *  3. Forward the description to /semantic-search to retrieve
 *     matching chunks/documents from the knowledge base
 *
 * Returns: { description, results[] }
 * ═══════════════════════════════════════════════════════════════
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  AI_CHAT_MODEL,
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';

import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  fetchWithTimeout,
  authenticateRequest,
  createAdminClient,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { VisualSearchContracts } from '../_shared/contracts.ts';
// Visão (LLM com imagem) e a busca semântica interna; somam 65 s, abaixo dos 150 s do Supabase.
const VISION_TIMEOUT_MS = 45_000;
const SEARCH_TIMEOUT_MS = 20_000;

const VISION_PROMPT = `Você é um sistema de busca visual. Analise a imagem e produza uma descrição
densa e rica em palavras-chave (em português) que sirva como query de busca semântica
em uma base de conhecimento. Foque em:
- Objetos, produtos e materiais visíveis
- Cores, formas, marcas e textos legíveis
- Categoria/tipo provável
- Atributos distintivos (modelo, padrão, função)

Retorne APENAS a descrição (1-3 frases), sem prefixos.`;

serve(
  handlerComTelemetria('visual-search', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

  // Etapas 031 e 045 do docs/qa/04-PLANO.md: a function nao estabelecia quem chamou e
  // mandava a imagem recebida para o modelo de visao (chamada paga, 45 s de
  // tempo-limite) antes de qualquer autorizacao. O gate vem ANTES do payload: quem
  // define a imagem e o prompt de busca precisa ser conhecido.
  const auth = await authenticateRequest(req, { requireWorkspace: true });
  if (auth.error) return auth.error;

  // Etapa 045: orcamento do workspace antes de gastar visao, no padrao do llm-gateway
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
    // Antes devolvia 400 `{ error: 'Payload inválido', details: fieldErrors }`; agora o
    // 422 canônico `{ error, code, message, fields[] }`.
    const { data: parsed, error: validationError } = await parseBody(req, VisualSearchContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const body = parsed!;
    const imageRaw = String(body.image ?? '').trim();
    const hint = String(body.hint ?? '').trim();
    const knowledgeBaseId = body.knowledge_base_id ?? null;
    const topK = Math.min(Math.max(Number(body.top_k ?? 10), 1), 50);

<<<<<<< HEAD
      // A busca abaixo recebe `knowledge_base_id` do payload: sem este filtro, o uuid da
      // base de outro workspace entraria na busca. `knowledge_bases` tem workspace_id (ao contrario de `kb_articles`).
=======
    // A busca abaixo recebe `knowledge_base_id` do payload: sem este filtro, o uuid da
    // base de outro workspace entraria na busca. `knowledge_bases` tem workspace_id (ao contrario de `kb_articles`).
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
    if (knowledgeBaseId) {
      const { data: kb } = await admin
        .from('knowledge_bases')
        .select('workspace_id')
        .eq('id', knowledgeBaseId)
        .maybeSingle();
      if (!kb || kb.workspace_id !== auth.workspaceId) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // Normalize image to data URL
    const imageDataUrl = imageRaw.startsWith('data:')
      ? imageRaw
      : `data:image/jpeg;base64,${imageRaw}`;

    const apiKey = requireEnv(AI_API_KEY_ENV);

    // ── 1. Vision extraction ─────────────────────────────────────
    const visionResp = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
      timeoutMs: VISION_TIMEOUT_MS,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...AI_CHAT_DEFAULTS,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: hint ? `${VISION_PROMPT}\n\nDica do usuário: ${hint}` : VISION_PROMPT,
              },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
        temperature: 0.2,
        max_tokens: 200,
      }),
    });

    if (visionResp.status === 429) {
      return new Response(
        JSON.stringify({ error: 'Limite de requisições excedido. Tente em alguns instantes.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }
    if (visionResp.status === 402) {
      return new Response(
        JSON.stringify({
          error: 'Créditos esgotados. Adicione fundos em Settings → Workspace → Usage.',
        }),
        { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }
    if (!visionResp.ok) {
      const t = await visionResp.text();
      console.error('Vision API error', visionResp.status, t);
      return new Response(JSON.stringify({ error: 'Falha ao analisar a imagem' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const visionData = await visionResp.json();
    // Etapa 126: consumo da chamada de visão vai para `usage_records`.
    await registrarConsumoLlm(
      admin,
      { caller: 'visual-search', workspaceId: auth.workspaceId, userId: auth.user?.id ?? null },
      AI_CHAT_MODEL,
      visionData?.usage,
    );
    const description = String(visionData?.choices?.[0]?.message?.content ?? '').trim();

    if (!description) {
        return new Response(
          JSON.stringify({ error: 'Não foi possível gerar descrição da imagem' }),
          {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
    }

    // ── 2. Forward to semantic-search ────────────────────────────
    const SUPABASE_URL = requireEnv('SUPABASE_URL');
    const SERVICE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

    const searchResp = await fetchWithTimeout(`${SUPABASE_URL}/functions/v1/semantic-search`, {
      timeoutMs: SEARCH_TIMEOUT_MS,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
<<<<<<< HEAD
          // O semantic-search exige um usuário (`auth.getUser`) e recusa a chave de serviço;
          // o token de quem chamou também aplica a RLS dele aos trechos.
          Authorization: req.headers.get('Authorization')!,
=======
        // O semantic-search exige um usuário (`auth.getUser`) e recusa a chave de serviço;
        // o token de quem chamou também aplica a RLS dele aos trechos.
        Authorization: req.headers.get('Authorization')!,
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)
        apikey: SERVICE_KEY,
      },
      body: JSON.stringify({
        query: description,
        knowledge_base_id: knowledgeBaseId,
        top_k: topK,
      }),
    });

<<<<<<< HEAD
      if (!searchResp.ok) {
        console.error('visual-search: semantic-search respondeu', searchResp.status);
        return new Response(JSON.stringify({ error: 'Falha ao buscar na base de conhecimento' }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
=======
    if (!searchResp.ok) {
      console.error('visual-search: semantic-search respondeu', searchResp.status);
      return new Response(JSON.stringify({ error: 'Falha ao buscar na base de conhecimento' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
>>>>>>> b78474e2e (fix(edge): busca visual, idempotência, motor de workflow e áudio do podcast)

    const searchData = await searchResp.json();

    return new Response(
      JSON.stringify({
        description,
        results: searchData?.results ?? [],
        total: searchData?.total ?? 0,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      console.error('visual-search: tempo-limite na análise da imagem ou na busca semântica');
      return new Response(
          JSON.stringify({
            error: 'A busca visual demorou demais para responder. Tente novamente.',
          }),
        { status: 504, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }
    console.error('visual-search error', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  }),
);
