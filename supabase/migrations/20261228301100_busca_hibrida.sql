-- L02-109: `hybrid_search` por colecoes falhava sempre: lia
-- chunks.collection_id (a colecao e do documento) e devolvia real/numeric onde a
-- assinatura promete double precision. (A sobrecarga textual sem chamador e
-- removida por 20261228101500.)
--
-- L05-102: oracle-research chama `hybrid_memory_search` com p_query_embedding e a
-- sobrecarga vetorial nao existia, entao a busca era sempre so textual.

-- Volta: docs/db/voltas/20261228301100_busca_hibrida.sql
CREATE OR REPLACE FUNCTION public.hybrid_search(
  p_query_embedding extensions.vector,
  p_query_text text,
  p_collection_ids uuid[] DEFAULT NULL::uuid[],
  p_top_k integer DEFAULT 10,
  p_rrf_k integer DEFAULT 60
)
 RETURNS TABLE(chunk_id uuid, content text, document_id uuid, collection_id uuid, parent_chunk_id uuid, vector_score double precision, bm25_score double precision, rrf_score double precision, metadata jsonb)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  WITH
  vector_results AS (
    SELECT c.id, c.content, c.document_id, d.collection_id, c.parent_chunk_id, c.metadata,
           1 - (c.embedding <=> p_query_embedding) AS score,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding) AS rank
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    WHERE c.embedding IS NOT NULL
      AND c.chunk_level = 'child'
      AND (p_collection_ids IS NULL OR d.collection_id = ANY(p_collection_ids))
    ORDER BY c.embedding <=> p_query_embedding
    LIMIT p_top_k * 3
  ),
  bm25_results AS (
    SELECT c.id, c.content, c.document_id, d.collection_id, c.parent_chunk_id, c.metadata,
           ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', p_query_text)) AS score,
           ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', p_query_text)) DESC) AS rank
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    WHERE c.bm25_tsvector @@ plainto_tsquery('portuguese', p_query_text)
      AND c.chunk_level = 'child'
      AND (p_collection_ids IS NULL OR d.collection_id = ANY(p_collection_ids))
    ORDER BY score DESC
    LIMIT p_top_k * 3
  ),
  fused AS (
    SELECT
      COALESCE(v.id, b.id) AS id,
      COALESCE(v.content, b.content) AS content,
      COALESCE(v.document_id, b.document_id) AS document_id,
      COALESCE(v.collection_id, b.collection_id) AS collection_id,
      COALESCE(v.parent_chunk_id, b.parent_chunk_id) AS parent_chunk_id,
      COALESCE(v.metadata, b.metadata) AS metadata,
      COALESCE(v.score, 0)::double precision AS v_score,
      COALESCE(b.score, 0)::double precision AS b_score,
      (COALESCE(1.0 / (p_rrf_k + v.rank), 0) + COALESCE(1.0 / (p_rrf_k + b.rank), 0))::double precision AS rrf
    FROM vector_results v
    FULL OUTER JOIN bm25_results b ON v.id = b.id
  )
  SELECT f.id, f.content, f.document_id, f.collection_id, f.parent_chunk_id,
         f.v_score, f.b_score, f.rrf, f.metadata
  FROM fused f
  ORDER BY f.rrf DESC
  LIMIT p_top_k;
END;
$function$;

-- Mesma regra de acesso da sobrecarga textual; 0.5 cosseno + 0.3 texto + 0.2 Ebbinghaus.
-- O historico do repo tem esta sobrecarga com outra coluna de retorno
-- (cosine_similarity, sem chamador), que o CREATE OR REPLACE nao troca. Em
-- producao ela nao existe.
DROP FUNCTION IF EXISTS public.hybrid_memory_search(uuid, text, extensions.vector, integer, text[]);

CREATE OR REPLACE FUNCTION public.hybrid_memory_search(
  p_agent_id uuid,
  p_query text,
  p_query_embedding extensions.vector,
  p_limit integer DEFAULT 5,
  p_tiers text[] DEFAULT ARRAY['core'::text, 'active'::text, 'warm'::text]
)
 RETURNS TABLE(id uuid, content text, memory_type text, memory_tier text, relevance numeric, text_rank real, hybrid_score numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
  WITH request_context AS (
    SELECT auth.uid() AS user_id,
           COALESCE(auth.role(), '') = 'service_role' AS is_service_role
  ),
  q AS (
    SELECT websearch_to_tsquery('simple', COALESCE(p_query, '')) AS tsq
  ),
  visiveis AS (
    SELECT m.id, m.content, m.memory_type, m.memory_tier,
           public.memory_relevance(m.id) AS relevance,
           ts_rank(to_tsvector('simple', m.content), q.tsq) AS text_rank,
           CASE WHEN m.embedding IS NULL THEN 0
                ELSE 1 - (m.embedding <=> p_query_embedding) END AS cosseno,
           to_tsvector('simple', m.content) @@ q.tsq AS casa_texto
    FROM public.agent_memories_v2 AS m
    CROSS JOIN q
    CROSS JOIN request_context AS rc
    WHERE (rc.is_service_role OR (
        rc.user_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.agents AS a
          WHERE a.id = m.agent_id
            AND (a.user_id = rc.user_id
                 OR a.workspace_id IN (SELECT public.get_user_workspace_ids(rc.user_id)))
        )
      ))
      AND (p_agent_id IS NULL OR m.agent_id = p_agent_id)
      AND m.memory_tier = ANY(p_tiers)
  )
  SELECT v.id, v.content, v.memory_type, v.memory_tier, v.relevance, v.text_rank,
         (v.cosseno::numeric * 0.5 + v.text_rank::numeric * 0.3 + v.relevance * 0.2) AS hybrid_score
  FROM visiveis v
  WHERE v.cosseno > 0 OR v.casa_texto
  ORDER BY hybrid_score DESC
  LIMIT GREATEST(p_limit, 1)
$function$;

REVOKE EXECUTE ON FUNCTION public.hybrid_memory_search(uuid, text, extensions.vector, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_memory_search(uuid, text, extensions.vector, integer, text[]) TO authenticated, service_role;
