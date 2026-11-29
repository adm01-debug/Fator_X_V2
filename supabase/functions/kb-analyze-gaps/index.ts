// Knowledge Gap Analysis: detecta queries sem boas respostas e sugere artigos
import { fetchWithTimeout } from '../_shared/retry.ts';
import { z } from 'https://esm.sh/zod@3.23.8';
import {
  checkRateLimit,
  createRateLimitResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../_shared/mod.ts';
import { AI_API_KEY_ENV, AI_CHAT_COMPLETIONS_URL, aiModel } from '../_shared/ai-provider.ts';
import { authenticateRequest } from '../_shared/auth.ts';
const InputSchema = z.object({
  knowledge_base_id: z.string().uuid(),
});

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

  try {
    // Antes so checava que o header existia: token invalido passava e a edge
    // usava service_role para ler oracle_history de TODOS os tenants.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;
    const { supabaseAdmin, workspaceId } = auth;

    const raw = await req.json().catch(() => null);
    const parsed = InputSchema.safeParse(raw);
    if (!parsed.success)
      return new Response(
        JSON.stringify({ error: 'Payload inválido', details: parsed.error.flatten() }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    const { knowledge_base_id } = parsed.data;

    const supabase = supabaseAdmin;
    const lovableKey = Deno.env.get(AI_API_KEY_ENV);

    // oracle_history nao tem workspace_id (so user_id): escopo pelo conjunto de
    // membros do workspace autenticado. Antes lia o historico de todos os tenants.
    const { data: members } = await supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', workspaceId!);
    const memberIds = (members ?? []).map((m: { user_id: string }) => m.user_id);
    if (memberIds.length === 0) {
      return new Response(JSON.stringify({ inserted: 0, open_gaps: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Pegar últimas 100 queries do oracle_history (proxy para queries dos usuários)
    const { data: history } = await supabase
      .from('oracle_history')
      .select('query, confidence_score')
      .in('user_id', memberIds)
      .order('created_at', { ascending: false })
      .limit(100);

    const lowConfidence = (history ?? []).filter(
      (h: { confidence_score?: number }) => (h.confidence_score ?? 1) < 0.6,
    );

    let inserted = 0;
    for (const h of lowConfidence) {
      const normalized = h.query.toLowerCase().trim().replace(/\s+/g, ' ').slice(0, 500);
      const { error } = await supabase.from('kb_query_gaps').upsert(
        {
          knowledge_base_id,
          query: h.query.slice(0, 1000),
          query_normalized: normalized,
          best_match_score: h.confidence_score ?? 0,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'knowledge_base_id,query_normalized', ignoreDuplicates: false },
      );
      if (!error) inserted++;
    }

    // Para cada gap aberto sem suggested_topic, gerar sugestão via AI
    const { data: openGaps } = await supabase
      .from('kb_query_gaps')
      .select('id, query')
      .eq('knowledge_base_id', knowledge_base_id)
      .eq('status', 'open')
      .is('suggested_topic', null)
      .limit(10);

    if (lovableKey && openGaps && openGaps.length > 0) {
      for (const gap of openGaps) {
        try {
          const r = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${lovableKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: aiModel('google/gemini-2.5-flash-lite'),
              messages: [
                {
                  role: 'system',
                  content:
                    'Você sugere tópicos de artigos de FAQ. Responda APENAS em JSON: {"topic": "...", "outline": ["seção 1", "seção 2"]}',
                },
                {
                  role: 'user',
                  content: `Pergunta sem boa resposta: ${gap.query}\n\nSugira título de artigo e estrutura.`,
                },
              ],
            }),
          });
          if (r.ok) {
            const j = await r.json();
            const txt = j.choices?.[0]?.message?.content ?? '{}';
            const cleaned = txt
              .replace(/```json\n?/g, '')
              .replace(/```/g, '')
              .trim();
            const parsed = JSON.parse(cleaned);
            await supabase
              .from('kb_query_gaps')
              .update({
                suggested_topic: parsed.topic ?? null,
                suggested_outline: parsed.outline ?? null,
              })
              .eq('id', gap.id);
          }
        } catch (e) {
          console.error('Suggestion failed for gap', gap.id, e);
        }
      }
    }

    return new Response(
      JSON.stringify({
        analyzed: lowConfidence.length,
        gaps_recorded: inserted,
        suggestions_generated: openGaps?.length ?? 0,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch (err) {
    console.error('kb-analyze-gaps error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
