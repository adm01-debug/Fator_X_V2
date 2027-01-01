-- VOLTA da 20261228301100_busca_hibrida.sql. Não é migration: rodar à mão, com o dono.
--
-- Devolve as duas funções à definição que estava em produção antes da migration
-- (copiada de pg_get_functiondef em 06/01/2027):
--   * hybrid_search volta a ler chunks.collection_id (a coleção é do documento) e
--     a devolver real onde a assinatura promete double precision — o defeito que
--     fazia a busca por coleções falhar sempre;
--   * hybrid_memory_search volta a ser só textual: a sobrecarga vetorial nasceu
--     nesta migration e a volta a remove (oracle-research volta a buscar só por
--     texto, como antes).
-- Roda duas vezes sem erro.
BEGIN;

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
    SELECT c.id, c.content, c.document_id, c.collection_id, c.parent_chunk_id, c.metadata,
           1 - (c.embedding <=> p_query_embedding) AS score,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding) AS rank
    FROM public.chunks c
    WHERE c.embedding IS NOT NULL
      AND c.chunk_level = 'child'
      AND (p_collection_ids IS NULL OR c.collection_id = ANY(p_collection_ids))
    ORDER BY c.embedding <=> p_query_embedding
    LIMIT p_top_k * 3
  ),
  bm25_results AS (
    SELECT c.id, c.content, c.document_id, c.collection_id, c.parent_chunk_id, c.metadata,
           ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', p_query_text)) AS score,
           ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', p_query_text)) DESC) AS rank
    FROM public.chunks c
    WHERE c.bm25_tsvector @@ plainto_tsquery('portuguese', p_query_text)
      AND c.chunk_level = 'child'
      AND (p_collection_ids IS NULL OR c.collection_id = ANY(p_collection_ids))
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
      COALESCE(v.score, 0) AS v_score,
      COALESCE(b.score, 0) AS b_score,
      COALESCE(1.0 / (p_rrf_k + v.rank), 0) + COALESCE(1.0 / (p_rrf_k + b.rank), 0) AS rrf
    FROM vector_results v
    FULL OUTER JOIN bm25_results b ON v.id = b.id
  )
  SELECT
    f.id AS chunk_id, f.content, f.document_id, f.collection_id, f.parent_chunk_id,
    f.v_score AS vector_score, f.b_score AS bm25_score, f.rrf AS rrf_score, f.metadata
  FROM fused f
  ORDER BY f.rrf DESC
  LIMIT p_top_k;
END;
$function$;

DROP FUNCTION IF EXISTS public.hybrid_memory_search(uuid, text, extensions.vector, integer, text[]);

CREATE OR REPLACE FUNCTION public.hybrid_memory_search(
  p_agent_id uuid,
  p_query text,
  p_limit integer DEFAULT 5,
  p_tiers text[] DEFAULT ARRAY['core'::text, 'active'::text, 'warm'::text]
)
 RETURNS TABLE(id uuid, content text, memory_type text, memory_tier text, relevance numeric, text_rank real, hybrid_score numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  WITH request_context AS (
    SELECT auth.uid() AS user_id,
           current_setting('request.jwt.claim.role', true) = 'service_role' AS is_service_role
  ),
  q AS (
    SELECT websearch_to_tsquery('simple', COALESCE(p_query, '')) AS tsq
  )
  SELECT
    m.id, m.content, m.memory_type, m.memory_tier,
    public.memory_relevance(m.id) AS relevance,
    ts_rank(to_tsvector('simple', m.content), q.tsq) AS text_rank,
    (ts_rank(to_tsvector('simple', m.content), q.tsq)::numeric * 0.6
     + public.memory_relevance(m.id) * 0.4) AS hybrid_score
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
    AND (q.tsq = ''::tsquery OR to_tsvector('simple', m.content) @@ q.tsq)
  ORDER BY hybrid_score DESC
  LIMIT GREATEST(p_limit, 1)
$function$;

DROP FUNCTION IF EXISTS public.hybrid_memory_search(uuid, text, extensions.vector, integer, text[]);
REVOKE ALL ON FUNCTION public.hybrid_memory_search(uuid, text, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_memory_search(uuid, text, integer, text[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.hybrid_search(extensions.vector, text, uuid[], integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_search(extensions.vector, text, uuid[], integer, integer) TO authenticated, service_role;

COMMIT;