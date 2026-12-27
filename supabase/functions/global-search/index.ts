/**
 * Nexus — Global Search (Semantic Hybrid)
 *
 * Estratégia híbrida em 2 estágios:
 *  1) Recall: ILIKE + fuzzy em múltiplas tabelas (rápido, escopado por RLS).
 *  2) Re-rank: Lovable AI Gateway pontua semanticamente cada candidato vs query.
 *     Score final = 0.4 * lexical + 0.6 * semantic.
 *
 * Se o LLM falhar ou estiver indisponível, retorna ranking lexical puro (graceful).
 */
import {
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  sharedRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  getCorsHeaders,
  fetchWithTimeout,
  parseBody,
} from '../_shared/mod.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  registrarConsumoLlm,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { GlobalSearchContracts } from '../_shared/contracts.ts';
import { termosDaBusca } from '../cerebro-query/recuperacao.ts';
// Re-rank semântico é opcional: se a IA não responder rápido, a busca volta só com o
// ranking lexical em vez de prender a tela do usuário.
const RERANK_TIMEOUT_MS = 8_000;

interface SearchHit {
  type:
    | 'agent'
    | 'knowledge_base'
    | 'article'
    | 'workflow'
    | 'eval_dataset'
    | 'automation'
    | 'document'
    | 'chunk'
    | 'note'
    | 'memory';
  id: string;
  title: string;
  snippet: string;
  url: string;
  score: number;
  lexical_score?: number;
  semantic_score?: number;
  meta?: Record<string, unknown>;
}

/** Pedaço do texto em volta do que foi buscado, em uma linha. */
function trechoComO(texto: string | null | undefined, busca: string, tamanho: number): string {
  const limpo = (texto ?? '').replace(/\s+/g, ' ').trim();
  const posicao = limpo.toLowerCase().indexOf(busca.toLowerCase());
  const inicio = Math.max(0, posicao - 20);
  const pedaco = limpo.slice(inicio, inicio + tamanho);
  return `${inicio > 0 ? '…' : ''}${pedaco}${inicio + tamanho < limpo.length ? '…' : ''}`;
}

Deno.serve(handlerComTelemetria('global-search', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    // Antes: 400 `{ error: 'Payload inválido', details: <flatten() do zod> }`. Agora o
    // contrato único: 422 com { error, code, message, fields[] }.
    const { data: parsed, error: validationError } = await parseBody(req, GlobalSearchContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const query = parsed!.query.trim();
    const limit = parsed!.limit;
    const semanticEnabled = parsed!.semantic !== false;

    if (query.length < 2) {
      return new Response(JSON.stringify({ results: [], total: 0, mode: 'empty' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user, supabase } = auth;
    const rateCheck = checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);
    // A cota acima vale por instância; esta soma todas, porque cada chamada é paga.
    const semCota = await sharedRateLimitResponse(
      supabase,
      user.id,
      'global-search',
      RATE_LIMITS.standard,
      corsHeaders,
    );
    if (semCota) return semCota;

    // `%`, `_` e `\\` são curingas do ILIKE. Vírgula, parêntese e aspas separam filtros no `.or()` do
    // PostgREST: "Silva, João (SP)" derrubava a consulta inteira, e por isso o valor vai entre aspas.
    const cleanQuery = query.replace(/[%_\\"]/g, ' ').trim();
    if (!cleanQuery) {
      return new Response(JSON.stringify({ results: [], total: 0, mode: 'empty' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const pattern = `"%${cleanQuery}%"`;
    const ql = query.toLowerCase();

    const lexicalScore = (text: string | null | undefined) => {
      if (!text) return 0;
      const t = text.toLowerCase();
      if (t === ql) return 1;
      if (t.startsWith(ql)) return 0.85;
      const words = ql.split(/\s+/).filter((w) => w.length > 1);
      const matches = words.filter((w) => t.includes(w)).length;
      if (matches === words.length && words.length > 0) return 0.7;
      if (matches > 0) return 0.4 + (matches / words.length) * 0.25;
      if (t.includes(ql)) return 0.6;
      return 0.3;
    };

    // STAGE 1 — Recall: ILIKE em paralelo, escopado por RLS
    const recallLimit = Math.max(limit, 6);
    const termos = termosDaBusca(cleanQuery);
    const [
      agentsR,
      kbR,
      articlesR,
      workflowsR,
      evalsR,
      autoR,
      docsR,
      chunksR,
      notesR,
      memoriesR,
    ] = await Promise.all([
      supabase
        .from('agents')
        .select('id, name, mission, persona, model')
        .or(`name.ilike.${pattern},mission.ilike.${pattern},persona.ilike.${pattern}`)
        .limit(recallLimit),
      supabase
        .from('knowledge_bases')
        .select('id, name, description')
        .or(`name.ilike.${pattern},description.ilike.${pattern}`)
        .limit(recallLimit),
      supabase
        .from('kb_articles')
        .select('id, title, excerpt, slug, knowledge_base_id, status')
        .or(`title.ilike.${pattern},excerpt.ilike.${pattern}`)
        .eq('status', 'published')
        .limit(recallLimit),
      supabase
        .from('agent_workflows')
        .select('id, name, description, status')
        .or(`name.ilike.${pattern},description.ilike.${pattern}`)
        .limit(recallLimit),
      supabase
        .from('agent_eval_datasets')
        .select('id, name, description')
        .or(`name.ilike.${pattern},description.ilike.${pattern}`)
        .limit(recallLimit),
      supabase
        .from('automation_rules')
        .select('id, name, description, is_active')
        .or(`name.ilike.${pattern},description.ilike.${pattern}`)
        .limit(recallLimit),
      supabase
        .from('documents')
        .select('id, title, source_url')
        .ilike('title', `%${cleanQuery}%`)
        .limit(recallLimit),
      termos
        ? supabase
            .from('chunks')
            .select('id, content, document_id')
            .eq('is_active', true)
            .textSearch('bm25_tsvector', termos, { config: 'portuguese' })
            .limit(recallLimit)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('notebook_notes')
        .select('id, title, body_md, collection_id')
        .or(`title.ilike.${pattern},body_md.ilike.${pattern}`)
        .limit(recallLimit),
      supabase
        .from('agent_memories')
        .select('id, content, memory_type, agent_id')
        .ilike('content', `%${cleanQuery}%`)
        .limit(recallLimit),
    ]);

    // Fonte que falhou não é "nada encontrado": a resposta diz qual ficou de fora.
    const falhas = Object.entries({
      agents: agentsR,
      knowledge_bases: kbR,
      kb_articles: articlesR,
      agent_workflows: workflowsR,
      agent_eval_datasets: evalsR,
      automation_rules: autoR,
      documents: docsR,
      chunks: chunksR,
      notebook_notes: notesR,
      agent_memories: memoriesR,
    }).flatMap(([fonte, r]) => {
      if (!r.error) return [];
      console.error(`global-search: ${fonte} falhou:`, r.error.message);
      return [fonte];
    });
    if (falhas.length === 10) {
      return new Response(JSON.stringify({ error: 'A busca está indisponível' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const parcial = falhas.length ? { failed_sources: falhas } : {};

    const candidates: SearchHit[] = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (agentsR.data ?? []).forEach((a: any) =>
      candidates.push({
        type: 'agent',
        id: a.id,
        title: a.name,
        snippet: a.mission || a.persona || a.model || 'Agente',
        url: `/builder/${a.id}`,
        score: 0,
        lexical_score: lexicalScore(`${a.name} ${a.mission ?? ''}`) + 0.05,
        meta: { model: a.model },
      }),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (kbR.data ?? []).forEach((k: any) =>
      candidates.push({
        type: 'knowledge_base',
        id: k.id,
        title: k.name,
        snippet: k.description || 'Base de conhecimento',
        url: `/knowledge`,
        score: 0,
        lexical_score: lexicalScore(`${k.name} ${k.description ?? ''}`),
      }),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (articlesR.data ?? []).forEach((a: any) =>
      candidates.push({
        type: 'article',
        id: a.id,
        title: a.title,
        snippet: a.excerpt || 'Artigo da KB',
        url: `/knowledge`,
        score: 0,
        lexical_score: lexicalScore(`${a.title} ${a.excerpt ?? ''}`),
      }),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (workflowsR.data ?? []).forEach((w: any) =>
      candidates.push({
        type: 'workflow',
        id: w.id,
        title: w.name,
        snippet: w.description || `Status: ${w.status}`,
        url: `/workflows`,
        score: 0,
        lexical_score: lexicalScore(`${w.name} ${w.description ?? ''}`),
        meta: { status: w.status },
      }),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (evalsR.data ?? []).forEach((e: any) =>
      candidates.push({
        type: 'eval_dataset',
        id: e.id,
        title: e.name,
        snippet: e.description || 'Dataset de avaliação',
        url: `/evaluations`,
        score: 0,
        lexical_score: lexicalScore(`${e.name} ${e.description ?? ''}`),
      }),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (autoR.data ?? []).forEach((r: any) =>
      candidates.push({
        type: 'automation',
        id: r.id,
        title: r.name,
        snippet: r.description || (r.is_active ? 'Ativa' : 'Inativa'),
        url: `/automations`,
        score: 0,
        lexical_score: lexicalScore(`${r.name} ${r.description ?? ''}`),
        meta: { active: r.is_active },
      }),
    );

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    (docsR.data ?? []).forEach((d: any) =>
      candidates.push({
        type: 'document',
        id: d.id,
        title: d.title,
        snippet: d.source_url || 'Documento',
        url: `/knowledge`,
        score: 0,
        lexical_score: lexicalScore(d.title) - 0.05,
      }),
    );

    for (const c of chunksR.data ?? []) {
      candidates.push({
        type: 'chunk',
        id: c.id,
        title: trechoComO(c.content, cleanQuery, 80),
        snippet: trechoComO(c.content, cleanQuery, 200),
        url: `/knowledge`,
        score: 0,
        lexical_score: lexicalScore(c.content) - 0.05,
        meta: { document_id: c.document_id },
      });
    }

    for (const n of notesR.data ?? []) {
      candidates.push({
        type: 'note',
        id: n.id,
        title: n.title || 'Nota sem título',
        snippet: trechoComO(n.body_md, cleanQuery, 200) || 'Nota',
        url: `/brain`,
        score: 0,
        lexical_score: lexicalScore(`${n.title ?? ''} ${n.body_md ?? ''}`),
        meta: { collection_id: n.collection_id },
      });
    }

    for (const m of memoriesR.data ?? []) {
      candidates.push({
        type: 'memory',
        id: m.id,
        title: trechoComO(m.content, cleanQuery, 80),
        snippet: trechoComO(m.content, cleanQuery, 200),
        url: `/memory`,
        score: 0,
        lexical_score: lexicalScore(m.content) - 0.05,
        meta: { memory_type: m.memory_type, agent_id: m.agent_id },
      });
    }

    if (candidates.length === 0) {
      return new Response(JSON.stringify({ results: [], total: 0, mode: 'no-recall', ...parcial }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Limit candidates sent to LLM for cost/latency control
    candidates.sort((a, b) => (b.lexical_score ?? 0) - (a.lexical_score ?? 0));
    const topCandidates = candidates.slice(0, Math.min(20, candidates.length));

    // STAGE 2 — Semantic re-rank via Lovable AI
    const LOVABLE_API_KEY = Deno.env.get(AI_API_KEY_ENV);
    let mode: string = 'lexical';
    // Orçamento estourado corta só o re-rank pago; a busca segue com o ranking lexical.
    const { data: budget } = await auth.supabaseAdmin.rpc('check_budget', {
      p_workspace_id: auth.workspaceId,
    });
    const semOrcamento = !!budget?.configured && !budget.allowed;
    if (semOrcamento) mode = 'lexical-fallback-budget';

    if (semanticEnabled && !semOrcamento && LOVABLE_API_KEY && topCandidates.length > 1) {
      try {
        const candidateList = topCandidates
          .map((c, i) => `${i}|${c.type}|${c.title}|${(c.snippet || '').slice(0, 120)}`)
          .join('\n');

        const llmResp = await fetchWithTimeout(AI_CHAT_COMPLETIONS_URL, {
          timeoutMs: RERANK_TIMEOUT_MS,
          method: 'POST',
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...AI_CHAT_DEFAULTS,
            messages: [
              {
                role: 'system',
                content:
                  'You score candidate items by semantic relevance to a user query (0.0-1.0). Reply only with the tool call. Consider intent, synonyms, related concepts.',
              },
              {
                role: 'user',
                content: `Query: "${query}"\n\nCandidates (index|type|title|snippet):\n${candidateList}\n\nScore each candidate 0.0-1.0 by semantic relevance to the query.`,
              },
            ],
            tools: [
              {
                type: 'function',
                function: {
                  name: 'score_candidates',
                  description: 'Returns semantic relevance scores for each candidate.',
                  parameters: {
                    type: 'object',
                    properties: {
                      scores: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            index: { type: 'number' },
                            score: { type: 'number', minimum: 0, maximum: 1 },
                          },
                          required: ['index', 'score'],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ['scores'],
                    additionalProperties: false,
                  },
                },
              },
            ],
            tool_choice: { type: 'function', function: { name: 'score_candidates' } },
          }),
        });

        if (llmResp.ok) {
          const llmJson = await llmResp.json();
          await registrarConsumoLlm(
            auth.supabaseAdmin,
            { caller: 'global-search', workspaceId: auth.workspaceId, userId: user.id },
            AI_CHAT_DEFAULTS.model,
            llmJson?.usage,
          );
          const toolCall = llmJson?.choices?.[0]?.message?.tool_calls?.[0];
          const args = toolCall?.function?.arguments;
          if (args) {
            const parsed = JSON.parse(args);
            const scores: { index: number; score: number }[] = parsed?.scores ?? [];
            for (const s of scores) {
              if (topCandidates[s.index]) {
                topCandidates[s.index].semantic_score = Math.max(0, Math.min(1, s.score));
              }
            }
            mode = 'semantic-hybrid';
          }
        } else if (llmResp.status === 429 || llmResp.status === 402) {
          console.warn(`Semantic re-rank skipped: ${llmResp.status}`);
          mode = 'lexical-fallback-rate';
        } else {
          console.warn('Semantic re-rank failed:', llmResp.status);
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === 'TimeoutError') {
          console.warn(
            `Semantic re-rank sem resposta em ${RERANK_TIMEOUT_MS / 1000}s; usando ranking lexical`,
          );
          mode = 'lexical-fallback-timeout';
        } else {
          console.warn('Semantic re-rank error:', e instanceof Error ? e.message : e);
        }
      }
    }

    // Final blended score
    for (const c of topCandidates) {
      const lex = c.lexical_score ?? 0;
      const sem = c.semantic_score;
      c.score = sem != null ? 0.4 * lex + 0.6 * sem : lex;
    }
    topCandidates.sort((a, b) => b.score - a.score);

    const final = topCandidates.slice(0, limit);

    return new Response(JSON.stringify({ results: final, total: final.length, mode, ...parcial }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('global-search error', e);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}));
