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
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { requireEnv } from '../_shared/requireEnv.ts';
import { agruparLacunas, type Lacuna, type PerguntaDoHistorico } from './lacunas.ts';

/** Sugestões pedidas ao mesmo tempo: em série, dez de até 30 s passavam do tempo da edge. */
const SUGESTOES_EM_PARALELO = 5;

type MelhorTrecho = { best_match_chunk_id: string | null; best_match_score: number | null };

/**
 * O trecho da base mais próximo de cada pergunta, para saber se falta conteúdo ou se a busca é que
 * não achou. Uma chamada de embedding para todas. Sem embedding de verdade fica nulo, não zero.
 */
async function medirCobertura(
  admin: SupabaseClient,
  baseId: string,
  workspaceId: string,
  lacunas: Lacuna[],
): Promise<MelhorTrecho[]> {
  const semMedida = lacunas.map(() => ({ best_match_chunk_id: null, best_match_score: null }));
  if (!lacunas.length) return semMedida;
  try {
    const chave = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const resp = await fetchWithTimeout(`${requireEnv('SUPABASE_URL')}/functions/v1/rag-embed-v2`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, apikey: chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: lacunas.map((l) => l.query),
        dimension: 1536,
        task: 'retrieval.query',
        workspace_id: workspaceId,
      }),
    });
    const dados = resp.ok ? await resp.json() : null;
    if (!dados || dados.degraded === true) return semMedida;
    return await Promise.all(
      lacunas.map(async (_, i) => {
        const { data, error } = await admin.rpc('match_documents', {
          query_embedding: dados.embeddings?.[i],
          match_threshold: 0,
          match_count: 1,
          p_knowledge_base_id: baseId,
          p_embedding_model: dados.model ?? null,
        });
        if (error) throw new Error(error.message);
        const melhor = (data as Array<{ id: string; similarity: number }> | null)?.[0];
        return { best_match_chunk_id: melhor?.id ?? null, best_match_score: melhor?.similarity ?? 0 };
      }),
    );
  } catch (e) {
    console.error('kb-analyze-gaps: cobertura não medida', e instanceof Error ? e.message : e);
    return semMedida;
  }
}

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
    const { data: history, error: historyError } = await supabase
      .from('oracle_history')
      .select('query, confidence_score, created_at')
      .in('user_id', memberIds)
      .order('created_at', { ascending: false })
      .limit(100);
    if (historyError) throw historyError;

    const { data: salvas, error: salvasError } = await supabase
      .from('kb_query_gaps')
      .select('query_normalized, occurrences, last_seen_at')
      .eq('knowledge_base_id', knowledge_base_id)
      .limit(1000);
    if (salvasError) throw salvasError;

    const lacunas = agruparLacunas((history ?? []) as PerguntaDoHistorico[], salvas ?? []);
    const cobertura = await medirCobertura(supabase, knowledge_base_id, baseWorkspaceId!, lacunas);

    let inserted = 0;
    if (lacunas.length > 0) {
      const { error } = await supabase.from('kb_query_gaps').upsert(
        lacunas.map((lacuna, i) => ({
          ...lacuna,
          ...cobertura[i],
          knowledge_base_id,
          // Sem os dois a policy de leitura esconde a lacuna de quem pediu a análise.
          workspace_id: baseWorkspaceId,
          user_id: auth.user.id,
        })),
        { onConflict: 'knowledge_base_id,query_normalized', ignoreDuplicates: false },
      );
      if (error) throw error;
      inserted = lacunas.length;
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
    let semOrcamento = false;
    const sugerir = async (gap: { id: string; query: string }) => {
      try {
        const r = await fetchWithTimeout(gatewayUrl, {
          method: 'POST',
          headers: {
            Authorization: authHeader!,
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
        if (r.status === 402) semOrcamento = true;
        if (!r.ok) return;
        const j = await r.json();
        // O gateway devolve { content }, nao o formato da OpenAI.
        const cleaned = String(j.content ?? '{}')
          .replace(/```json\n?/g, '')
          .replace(/```/g, '')
          .trim();
        const parsed = JSON.parse(cleaned);
        const { error } = await supabase
          .from('kb_query_gaps')
          .update({
            suggested_topic: parsed.topic ?? null,
            suggested_outline: parsed.outline ?? null,
          })
          .eq('id', gap.id);
        if (error) throw new Error(error.message);
        suggestionsGenerated++;
      } catch (e) {
        // Guardrail do gateway (injeção de prompt) ou JSON invalido: esta lacuna
        // fica sem sugestao, o lote segue.
        console.error('Suggestion failed for gap', gap.id, e);
      }
    };
    const semSugestao = authHeader ? (openGaps ?? []) : [];
    for (let i = 0; i < semSugestao.length && !semOrcamento; i += SUGESTOES_EM_PARALELO) {
      await Promise.all(semSugestao.slice(i, i + SUGESTOES_EM_PARALELO).map(sugerir));
    }
    // Orcamento estourado: nao insiste nas lacunas restantes.
    if (semOrcamento) {
      console.warn('kb-analyze-gaps: orçamento do workspace esgotado, laço interrompido');
    }

    return new Response(
      JSON.stringify({
        analyzed: lacunas.length,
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
