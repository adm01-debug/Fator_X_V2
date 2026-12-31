/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Semantic Search
 * ═══════════════════════════════════════════════════════════════
 * Hybrid semantic search over the Knowledge Base (chunks/documents).
 *
 * Strategy:
 *  1. Embed query via rag-embed-v2 (Qwen/HF/OpenAI)
 *  2. Vector match against chunks (pgvector)
 *  3. Fallback to ILIKE / pg_trgm fuzzy match if vector search empty
 *  4. In-memory TTL cache (5 min) keyed by query+kbId
 *
 * Returns top-K chunks with parent document title + source URL.
 * ═══════════════════════════════════════════════════════════════
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  getCorsHeaders,
  parseBody,
} from '../_shared/mod.ts';
import { SemanticSearchContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

interface SearchResult {
  chunk_id: string;
  document_id: string | null;
  document_title: string | null;
  source_url: string | null;
  content: string;
  similarity: number;
  matched_via: 'vector' | 'trigram' | 'ilike';
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const cache = new Map<string, { ts: number; data: SearchResult[] }>();

/**
 * O RPC `match_documents` agora EXISTE (coluna chunks.embedding + índice HNSW).
 * O circuit breaker permanece porque o cenário que ele cobre continua possível:
 * se o RPC sumir em um ambiente (rollback, restore parcial, projeto externo),
 * cada busca pagaria uma chamada de embedding só para receber 42883 e cair no
 * ILIKE — custo e latência puros. Ao detectar a ausência uma vez, desligamos o
 * ramo pelo tempo de vida da instância; um novo deploy (ou o reciclo natural da
 * isolate) volta a tentar.
 */
let vectorSearchAvailable = true;

/**
 * GUARD: o usuário faz parte da chave. O resultado guardado já passou pela RLS de quem buscou; sem
 * o dono na chave, a mesma busca feita por outro cliente recebia trechos da base alheia.
 */
function cacheKey(userId: string, q: string, kb: string | null, k: number) {
  return `${userId}::${kb ?? '*'}::${k}::${q.toLowerCase().trim()}`;
}

serve(
  handlerComTelemetria('semantic-search', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

    try {
      // Auth — required
      const auth = req.headers.get('Authorization');
      if (!auth) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const supabase = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
        {
          global: { headers: { Authorization: auth } },
        },
      );
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const rateCheck = checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.heavy);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);

      // Antes: 400 com { error: 'Payload inválido', details: <flatten()> }. Agora é o
      // 422 canônico { error, code, message, fields[] } do helper compartilhado.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        SemanticSearchContracts,
        {
          defaultVersion: 'v1',
        },
      );
      if (validationError) return validationError;
      const { query, knowledge_base_id, top_k: topK } = parsed!;
      const knowledgeBaseId = knowledge_base_id ?? null;

      // ── Cache lookup ─────────────────────────────────────────────
      const key = cacheKey(user.id, query, knowledgeBaseId, topK);
      const cached = cache.get(key);
      if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
        return new Response(
          JSON.stringify({ results: cached.data, cached: true, total: cached.data.length }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const SUPABASE_URL = requireEnv('SUPABASE_URL');
      const SERVICE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

      let results: SearchResult[] = [];

      // ── 1. Try vector search via rag-embed-v2 + match_documents RPC ──
      try {
        if (!vectorSearchAvailable) throw new Error('vector_search_disabled');

        const embedResp = await fetchWithTimeout(`${SUPABASE_URL}/functions/v1/rag-embed-v2`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${SERVICE_KEY}`,
            apikey: SERVICE_KEY,
          },
          body: JSON.stringify({
            texts: [query],
            provider: 'qwen3-embedding-8b',
            // 1536 = dimensão canônica, igual à coluna chunks.embedding.
            // Pedíamos 1024 antes, o que nunca poderia casar com o índice.
            dimension: 1536,
            task: 'retrieval.query',
          }),
        });

        if (embedResp.ok) {
          const embedData = await embedResp.json();
          const queryEmbedding = embedData?.embeddings?.[0];

          // Embedding de hash não tem significado semântico: buscar com ele
          // devolveria vizinhos aleatórios apresentados como relevantes. É
          // melhor cair no ILIKE, que ao menos é honesto sobre o que faz.
          if (embedData?.degraded === true) {
            console.warn('embedder degradado; usando fallback textual');
          } else if (Array.isArray(queryEmbedding)) {
            const { data: matches, error: matchErr } = await supabase.rpc('match_documents', {
              query_embedding: queryEmbedding,
              match_threshold: 0.4,
              match_count: topK,
              p_knowledge_base_id: knowledgeBaseId,
              // Só compara contra trechos gerados pelo MESMO modelo.
              p_embedding_model: embedData?.model ?? null,
            });

            if (matchErr) {
              // 42883 = undefined_function: o RPC não existe neste banco. Não
              // adianta repetir a chamada de embedding nas próximas requisições.
              if (matchErr.code === '42883') {
                vectorSearchAvailable = false;
                console.warn('match_documents ausente; ramo vetorial desativado nesta instância');
              } else {
                console.warn('match_documents falhou', matchErr.message);
              }
            } else if (Array.isArray(matches)) {
              results = matches.map((m: Record<string, unknown>) => ({
                chunk_id: String(m.id),
                document_id: m.document_id ? String(m.document_id) : null,
                document_title: null,
                source_url: null,
                content: String(m.content ?? ''),
                similarity: Number(m.similarity ?? 0),
                matched_via: 'vector',
              }));
            }
          }
        }
      } catch (e) {
        if (!(e instanceof Error && e.message === 'vector_search_disabled')) {
          console.warn('vector search failed, falling back to text', e);
        }
      }

      // ── 2. Fallback: ILIKE on chunks.content ─────────────────────
      if (results.length === 0) {
        const tokens = query
          .split(/\s+/)
          .filter((t) => t.length > 2)
          .slice(0, 5);
        const ilikePattern = `%${query.replace(/[%_]/g, '')}%`;

        const q = supabase
          .from('chunks')
          .select('id, document_id, content')
          .ilike('content', ilikePattern)
          .limit(topK);

        const { data: textMatches } = await q;
        if (textMatches?.length) {
          results = textMatches.map((m) => ({
            chunk_id: m.id,
            document_id: m.document_id,
            document_title: null,
            source_url: null,
            content: m.content,
            // Naive ranking: count token occurrences
            similarity:
              tokens.reduce(
                (acc, t) => acc + (m.content.toLowerCase().split(t.toLowerCase()).length - 1),
                0,
              ) /
              Math.max(tokens.length, 1) /
              10,
            matched_via: 'ilike' as const,
          }));
          results.sort((a, b) => b.similarity - a.similarity);
          // Teto 1 (a tela mostra como %), aplicado depois de ordenar para não empatar.
          results = results.map((r) => ({ ...r, similarity: Math.min(1, r.similarity) }));
        }
      }

      // ── 3. Hydrate document titles + source_url ──────────────────
      const docIds = [...new Set(results.map((r) => r.document_id).filter(Boolean))];
      if (docIds.length > 0) {
        const { data: docs } = await supabase
          .from('documents')
          .select('id, title, source_url')
          .in('id', docIds as string[]);
        const docMap = new Map((docs ?? []).map((d) => [d.id, d]));
        results = results.map((r) => {
          const d = r.document_id ? docMap.get(r.document_id) : null;
          return {
            ...r,
            document_title: d?.title ?? null,
            // Upload grava aqui o caminho do Storage, que como link cai em 404.
            source_url: /^https?:\/\//i.test(d?.source_url ?? '') ? d!.source_url : null,
          };
        });
      }

      cache.set(key, { ts: Date.now(), data: results });

      // Cleanup old cache entries (keep map small)
      if (cache.size > 200) {
        const now = Date.now();
        for (const [k, v] of cache.entries()) {
          if (now - v.ts > CACHE_TTL_MS) cache.delete(k);
        }
      }

      return new Response(JSON.stringify({ results, cached: false, total: results.length }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (e) {
      console.error('semantic-search error', e);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
