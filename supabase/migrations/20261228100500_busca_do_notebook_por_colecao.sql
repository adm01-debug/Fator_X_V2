-- L06-025: o "notebook" da tela e uma linha de `collections`, mas a RPC
-- comparava o id com `collections.knowledge_base_id` e exigia base de
-- conhecimento. A busca voltava sempre vazia.
-- Isolamento: workspace da colecao (ou da base); colecao sem workspace so para
-- quem a criou. `knowledge_base_id` segue aceito como filtro.

-- Volta: docs/db/voltas/20261228100500_busca_do_notebook_por_colecao.sql
CREATE OR REPLACE FUNCTION public.hybrid_search_notebook(
  p_query text,
  p_notebook_id uuid,
  p_query_embedding extensions.vector DEFAULT NULL,
  p_limit integer DEFAULT 15
)
RETURNS TABLE(chunk_id uuid, document_id uuid, document_title text, content text,
              bm25_score double precision, vector_score double precision,
              rrf_score double precision, metadata jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
  WITH k AS (SELECT 60::float AS rrf_k),
  allowed AS (
    SELECT col.id AS collection_id
    FROM public.collections col
    LEFT JOIN public.knowledge_bases kb ON kb.id = col.knowledge_base_id
    WHERE (
        COALESCE(col.workspace_id, kb.workspace_id)
          IN (SELECT public.get_user_workspace_ids(auth.uid()))
        OR (col.workspace_id IS NULL AND kb.workspace_id IS NULL AND col.user_id = auth.uid())
      )
      AND (p_notebook_id IS NULL OR col.id = p_notebook_id OR col.knowledge_base_id = p_notebook_id)
  ),
  bm25 AS (
    SELECT c.id AS chunk_id, c.document_id, c.content, c.metadata,
           ts_rank(to_tsvector('portuguese', c.content),
                   plainto_tsquery('portuguese', p_query))::float AS score,
           ROW_NUMBER() OVER (
             ORDER BY ts_rank(to_tsvector('portuguese', c.content),
                              plainto_tsquery('portuguese', p_query)) DESC
           ) AS rn
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    JOIN allowed a ON a.collection_id = d.collection_id
    WHERE c.embedding_status = 'done'
      AND to_tsvector('portuguese', c.content)
          @@ plainto_tsquery('portuguese', p_query)
    ORDER BY rn
    LIMIT p_limit * 5
  ),
  sem AS (
    SELECT c.id AS chunk_id, c.document_id, c.content, c.metadata,
           (1 - (c.embedding <=> p_query_embedding))::float AS score,
           ROW_NUMBER() OVER (ORDER BY c.embedding <=> p_query_embedding) AS rn
    FROM public.chunks c
    JOIN public.documents d ON d.id = c.document_id
    JOIN allowed a ON a.collection_id = d.collection_id
    WHERE p_query_embedding IS NOT NULL
      AND c.embedding IS NOT NULL
      AND c.embedding_status = 'done'
    ORDER BY rn
    LIMIT p_limit * 5
  ),
  fused AS (
    SELECT
      COALESCE(b.chunk_id, s.chunk_id) AS chunk_id,
      COALESCE(b.document_id, s.document_id) AS document_id,
      COALESCE(b.content, s.content) AS content,
      COALESCE(b.metadata, s.metadata) AS metadata,
      COALESCE(b.score, 0)::float AS bm25_score,
      COALESCE(s.score, 0)::float AS vector_score,
      (
        COALESCE(1.0 / (k.rrf_k + b.rn), 0)
        + COALESCE(1.0 / (k.rrf_k + s.rn), 0)
      )::float AS rrf_score
    FROM bm25 b
    FULL OUTER JOIN sem s ON s.chunk_id = b.chunk_id
    CROSS JOIN k
  )
  SELECT f.chunk_id, f.document_id, d.title, f.content,
         f.bm25_score, f.vector_score, f.rrf_score, f.metadata
  FROM fused f
  LEFT JOIN public.documents d ON d.id = f.document_id
  ORDER BY f.rrf_score DESC
  LIMIT p_limit;
$function$;

REVOKE EXECUTE ON FUNCTION public.hybrid_search_notebook(text, uuid, extensions.vector, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_search_notebook(text, uuid, extensions.vector, integer) TO authenticated, service_role;
