// Knowledge Gap Analysis: detecta queries sem boas respostas e sugere artigos
import { fetchWithTimeout } from '../_shared/retry.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { authenticateRequest, validateWorkspaceMembership } from '../_shared/auth.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { KbAnalyzeGapsContracts } from '../_shared/contracts.ts';

Deno.serve(handlerComTelemetria('kb-analyze-gaps', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    // Antes so checava que o header existia: token invalido passava e a edge
    // usava service_role para ler oracle_history de TODOS os tenants.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;
    const { supabaseAdmin } = auth;

    const identifier = getRateLimitIdentifier(req, auth.user.id);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    // Antes: 400 `{ error: 'Payload inválido', details: <flatten() do zod> }`. Agora o
    // contrato único: 422 com { error, code, message, fields[] }.
    const { data: parsed, error: validationError } = await parseBody(req, KbAnalyzeGapsContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { knowledge_base_id } = parsed!;

    const supabase = supabaseAdmin;

    // knowledge_base_id vem do payload: sem esta checagem um membro do workspace A
    // gravava e lia lacunas da base de qualquer outro workspace.
    //
    // Confere a FILIACAO do chamador ao workspace DA BASE, nao a igualdade com o
    // workspace que o authenticateRequest resolveu: esse helper faz
    // `workspace_members ... .limit(1).maybeSingle()` sem ORDER BY, entao para quem
    // e membro de mais de um workspace ele devolve um deles de forma arbitraria —
    // e comparar por igualdade recusaria base legitima.
    const { data: kb } = await supabase
      .from('knowledge_bases')
      .select('id, workspace_id')
      .eq('id', knowledge_base_id)
      .maybeSingle();
    const baseWorkspaceId = kb?.workspace_id as string | null | undefined;
    const autorizado =
      !!baseWorkspaceId &&
      (await validateWorkspaceMembership(supabase, auth.user!.id, baseWorkspaceId));
    if (!autorizado) {
      return new Response(
        JSON.stringify({ error: 'Base de conhecimento não pertence ao workspace' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // oracle_history nao tem workspace_id (so user_id): escopo pelo conjunto de
    // membros do workspace autenticado. Antes lia o historico de todos os tenants.
    const { data: members } = await supabase
      .from('workspace_members')
      .select('user_id')
      .eq('workspace_id', baseWorkspaceId);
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
          // Sem os dois a policy de leitura esconde a lacuna de quem pediu a análise.
          workspace_id: baseWorkspaceId,
          user_id: auth.user.id,
          query: h.query.slice(0, 1000),
          query_normalized: normalized,
          best_match_score: h.confidence_score ?? 0,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'knowledge_base_id,query_normalized', ignoreDuplicates: false },
      );
      if (error) console.error('kb-analyze-gaps: lacuna não gravada', error.message);
      else inserted++;
    }

    // Para cada gap aberto sem suggested_topic, gerar sugestão via AI
    const { data: openGaps } = await supabase
      .from('kb_query_gaps')
      .select('id, query')
      .eq('knowledge_base_id', knowledge_base_id)
      .eq('status', 'open')
      .is('suggested_topic', null)
      .limit(10);

    // Antes chamava a OpenRouter direto com a chave do dono, ate 10 vezes por
    // requisicao, sem orcamento e sem rastro. O gateway aplica check_budget e
    // grava o consumo; ele exige JWT de usuario, por isso repassamos o header.
    const authHeader = req.headers.get('Authorization');
    const gatewayUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/llm-gateway`;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    let suggestionsGenerated = 0;
    if (authHeader && openGaps && openGaps.length > 0) {
      for (const gap of openGaps) {
        try {
          const r = await fetchWithTimeout(gatewayUrl, {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              apikey: anonKey,
              'Content-Type': 'application/json',
              'x-caller-function': 'kb-analyze-gaps',
            },
            body: JSON.stringify({
              model: 'google/gemini-2.5-flash-lite',
              // O gasto é do workspace da base, não de um workspace qualquer do usuário.
              workspace_id: baseWorkspaceId,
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
          // Orcamento estourado: nao insiste nas lacunas restantes.
          if (r.status === 402) {
            console.warn('kb-analyze-gaps: orçamento do workspace esgotado, laço interrompido');
            break;
          }
          if (r.ok) {
            const j = await r.json();
            // O gateway devolve { content }, nao o formato da OpenAI.
            const txt = j.content ?? '{}';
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
            suggestionsGenerated++;
          }
        } catch (e) {
          // Guardrail do gateway (injeção de prompt) ou JSON invalido: esta lacuna
          // fica sem sugestao, o lote segue.
          console.error('Suggestion failed for gap', gap.id, e);
        }
      }
    }

    return new Response(
      JSON.stringify({
        analyzed: lowConfidence.length,
        gaps_recorded: inserted,
        suggestions_generated: suggestionsGenerated,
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
}));
