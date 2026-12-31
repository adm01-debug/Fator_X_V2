-- Toda gravação em public.chunks (os trechos de documento que a busca lê) falhava com
-- `record "new" has no field "search_vector"`: o gatilho trg_chunks_search_vector preenche uma
-- coluna que não existe em produção. O índice de texto já é mantido por trg_chunks_bm25, na
-- coluna bm25_tsvector, com o mesmo conteúdo e o mesmo dicionário ('portuguese').
--
-- 1. Sai o gatilho. A função chunks_search_vector_trigger() fica: nada chama, mas não se apaga.
-- 2. hybrid_search(text, vector, ...) lia a mesma coluna inexistente; passa a ler bm25_tsvector.
--    O posto do texto é `real` e a função promete `double precision`: sem o cast ela falharia
--    na linha seguinte (42804).
--
-- Desfazer: recriar o gatilho devolve o defeito; só faz sentido depois de
--   ALTER TABLE public.chunks ADD COLUMN search_vector tsvector;

DROP TRIGGER IF EXISTS trg_chunks_search_vector ON public.chunks;

CREATE OR REPLACE FUNCTION public.hybrid_search(query_text text, query_embedding extensions.vector, match_count integer DEFAULT 10, bm25_weight double precision DEFAULT 0.3, semantic_weight double precision DEFAULT 0.7, filter_kb_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(chunk_id uuid, content text, document_id uuid, bm25_rank double precision, semantic_rank double precision, rrf_score double precision, metadata jsonb)
 LANGUAGE plpgsql
AS $function$
DECLARE
  k CONSTANT INT := 60; -- RRF constant
  fetch_count INT := match_count * 5; -- Over-fetch for better fusion
BEGIN
  RETURN QUERY
  WITH
  -- BM25 full-text search
  bm25_results AS (
    SELECT c.id, c.content, c.document_id, c.metadata,
      ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', query_text)) AS rank,
      ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.bm25_tsvector, plainto_tsquery('portuguese', query_text)) DESC) AS rn
    FROM public.chunks c
    JOIN public.documents d ON c.document_id = d.id
    JOIN public.collections col ON d.collection_id = col.id
    WHERE c.bm25_tsvector @@ plainto_tsquery('portuguese', query_text)
      AND c.embedding_status = 'done'
      AND (filter_kb_id IS NULL OR col.knowledge_base_id = filter_kb_id)
    ORDER BY rank DESC
    LIMIT fetch_count
  ),
  -- Semantic vector search
  semantic_results AS (
    SELECT c.id, c.content, c.document_id, c.metadata,
      1 - (c.embedding <=> query_embedding) AS rank,
      ROW_NUMBER() OVER (ORDER BY c.embedding <=> query_embedding) AS rn
    FROM public.chunks c
    JOIN public.documents d ON c.document_id = d.id
    JOIN public.collections col ON d.collection_id = col.id
    WHERE c.embedding IS NOT NULL
      AND c.embedding_status = 'done'
      AND (filter_kb_id IS NULL OR col.knowledge_base_id = filter_kb_id)
    ORDER BY c.embedding <=> query_embedding
    LIMIT fetch_count
  ),
  -- Reciprocal Rank Fusion
  combined AS (
    SELECT
      COALESCE(b.id, s.id) AS id,
      COALESCE(b.content, s.content) AS content,
      COALESCE(b.document_id, s.document_id) AS document_id,
      COALESCE(b.metadata, s.metadata) AS metadata,
      COALESCE(b.rank, 0)::double precision AS bm25_r,
      COALESCE(s.rank, 0) AS sem_r,
      bm25_weight * (1.0 / (k + COALESCE(b.rn, fetch_count))) +
      semantic_weight * (1.0 / (k + COALESCE(s.rn, fetch_count))) AS score
    FROM bm25_results b
    FULL OUTER JOIN semantic_results s ON b.id = s.id
  )
  SELECT c.id, c.content, c.document_id, c.bm25_r, c.sem_r, c.score, c.metadata
  FROM combined c
  ORDER BY c.score DESC
  LIMIT match_count;
END;
$function$;
