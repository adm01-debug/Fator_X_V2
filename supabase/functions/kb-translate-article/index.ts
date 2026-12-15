// Tradução com cache (translation memory) via Lovable AI
import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  authenticateRequest,
  validateWorkspaceMembership,
} from '../_shared/mod.ts';
import { aiModel } from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
const InputSchema = z.object({
  article_id: z.string().uuid(),
  target_language: z.string().min(2).max(10),
});

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(
  handlerComTelemetria('kb-translate-article', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    // Etapas 035 e 030 do docs/qa/04-PLANO.md: a versao anterior checava apenas a
    // PRESENCA do cabecalho Authorization -- `Bearer qualquer-coisa` passava, e a
    // traducao (chamada de IA paga) rodava com a chave do dono. E o `article_id` vinha
    // do payload sem nenhum filtro de workspace, lido com service_role: conhecer o uuid
    // era a credencial.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;

    try {
      const raw = await req.json().catch(() => null);
      const parsed = InputSchema.safeParse(raw);
      if (!parsed.success)
        return new Response(
          JSON.stringify({ error: 'Payload inválido', details: parsed.error.flatten() }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      const { article_id, target_language } = parsed.data;

      const supabase = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      );

      // `kb_articles` nao tem workspace_id: o escopo vem de `knowledge_bases`
      // (knowledge_base_id -> workspace_id). O join `!inner` garante que artigo sem base
      // nao passa, e o pertencimento e conferido abaixo.
      const { data: article } = await supabase
        .from('kb_articles')
        .select('*, knowledge_bases!inner(workspace_id)')
        .eq('id', article_id)
        .maybeSingle();
      if (!article)
        return new Response(JSON.stringify({ error: 'Article not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      const articleWorkspaceId = (article as { knowledge_bases?: { workspace_id?: string } })
        .knowledge_bases?.workspace_id;
      const isMember =
        !!articleWorkspaceId &&
        (await validateWorkspaceMembership(supabase, auth.user.id, articleWorkspaceId));
      if (!isMember)
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });

      // Etapa 044: a traducao e chamada de IA paga — o orcamento do workspace e
      // consultado antes de gastar, no mesmo padrao do llm-gateway.
      // Mesma forma do llm-gateway (`index.ts:268`): `check_budget` devolve objeto com
      // `configured` e `allowed`; orcamento nao configurado nao bloqueia nada.
      const { data: budget } = await supabase.rpc('check_budget', {
        p_workspace_id: articleWorkspaceId,
      });
      if (budget && budget.configured && !budget.allowed)
        return new Response(
          JSON.stringify({ error: 'Orçamento do workspace esgotado', reason: budget.reason }),
          { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );

      const sourceText = JSON.stringify({ title: article.title, content: article.content_json });
      const hash = await sha256(sourceText);

      // Translation memory cache check
      const { data: cached } = await supabase
        .from('kb_translations')
        .select('*')
        .eq('article_id', article_id)
        .eq('target_language', target_language)
        .eq('source_hash', hash)
        .maybeSingle();
      if (cached) {
        return new Response(JSON.stringify({ cached: true, translation: cached }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Etapa 041: a traducao ia direto ao provedor com a chave do dono — sem
      // trace de consumo, sem cadeia de fallback e com o check_budget acima
      // duplicado do que o gateway ja faz. Agora vai pelo llm-gateway, que exige
      // JWT de usuario: repassamos o header do chamador (padrao de
      // quick-agent-test/index.ts:126-141). O gateway devolve { content, tokens },
      // nao o envelope da OpenAI.
      const authHeader = req.headers.get('Authorization')!;
      const r = await fetchWithTimeout(`${requireEnv('SUPABASE_URL')}/functions/v1/llm-gateway`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
          'Content-Type': 'application/json',
          'x-caller-function': 'kb-translate-article',
        },
        body: JSON.stringify({
          model: aiModel('google/gemini-2.5-flash'),
          messages: [
            {
              role: 'system',
              content: `Você é tradutor profissional. Traduza para ${target_language} mantendo a estrutura JSON do TipTap. Responda APENAS com JSON: {"title": "...", "content": <tiptap json>}`,
            },
            {
              role: 'user',
              content: `Traduzir de ${article.language} para ${target_language}:\n\n${sourceText}`,
            },
          ],
        }),
      });
      if (!r.ok) throw new Error(`AI gateway error: ${r.status}`);
      const j = await r.json();
      const aiRaw = j.content ?? '{}';
      const cleaned = aiRaw
        .replace(/```json\n?/g, '')
        .replace(/```/g, '')
        .trim();
      const aiParsed = JSON.parse(cleaned);

      const { data: inserted, error } = await supabase
        .from('kb_translations')
        .insert({
          article_id,
          source_language: article.language,
          target_language,
          source_hash: hash,
          translated_title: aiParsed.title ?? article.title,
          translated_content_json: aiParsed.content ?? {},
          translation_method: 'ai',
        })
        .select()
        .single();
      if (error) throw error;

      return new Response(JSON.stringify({ cached: false, translation: inserted }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('kb-translate-article error:', err);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
