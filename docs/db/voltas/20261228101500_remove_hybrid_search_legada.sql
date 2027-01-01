-- VOLTA de 20261228101500_remove_hybrid_search_legada.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.

-- public.hybrid_search: definicao anterior, de 20261126230000_recuperar_funcoes_e_triggers.sql
CREATE OR REPLACE FUNCTION public.hybrid_search(
  query_text TEXT,
  query_embedding extensions.vector(1536),
  match_count INT DEFAULT 10,
  bm25_weight FLOAT DEFAULT 0.3,
  semantic_weight FLOAT DEFAULT 0.7,
  filter_kb_id UUID DEFAULT NULL
)
RETURNS TABLE (
  chunk_id UUID,
  content TEXT,
  document_id UUID,
  bm25_rank FLOAT,
  semantic_rank FLOAT,
  rrf_score FLOAT,
  metadata JSONB
) AS $$
DECLARE
  k CONSTANT INT := 60; -- RRF constant
  fetch_count INT := match_count * 5; -- Over-fetch for better fusion
BEGIN
  RETURN QUERY
  WITH
  -- BM25 full-text search
  bm25_results AS (
    SELECT c.id, c.content, c.document_id, c.metadata,
      ts_rank_cd(c.search_vector, plainto_tsquery('portuguese', query_text)) AS rank,
      ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.search_vector, plainto_tsquery('portuguese', query_text)) DESC) AS rn
    FROM public.chunks c
    JOIN public.documents d ON c.document_id = d.id
    JOIN public.collections col ON d.collection_id = col.id
    WHERE c.search_vector @@ plainto_tsquery('portuguese', query_text)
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
      COALESCE(b.rank, 0) AS bm25_r,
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
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.hybrid_search(
  p_query_embedding extensions.vector,
  p_query_text TEXT,
  p_collection_ids UUID[] DEFAULT NULL,
  p_top_k INTEGER DEFAULT 10,
  p_rrf_k INTEGER DEFAULT 60
) RETURNS TABLE(
  chunk_id UUID,
  content TEXT,
  document_id UUID,
  collection_id UUID,
  parent_chunk_id UUID,
  vector_score DOUBLE PRECISION,
  bm25_score DOUBLE PRECISION,
  rrf_score DOUBLE PRECISION,
  metadata JSONB
) LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  WITH
  -- Vector search (semantic)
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
  -- BM25 search (keyword)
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
  -- RRF fusion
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
    f.id AS chunk_id,
    f.content,
    f.document_id,
    f.collection_id,
    f.parent_chunk_id,
    f.v_score AS vector_score,
    f.b_score AS bm25_score,
    f.rrf AS rrf_score,
    f.metadata
  FROM fused f
  ORDER BY f.rrf DESC
  LIMIT p_top_k;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_skill_installs(p_skill_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  -- Fora do servidor, so conta instalacao que pertence ao proprio chamador.
  IF v_uid IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.agent_installed_skills ais
    JOIN public.agents a ON a.id = ais.agent_id
    WHERE ais.skill_id = p_skill_id
      AND (
        a.user_id = v_uid
        OR a.workspace_id IN (SELECT public.get_user_workspace_ids(v_uid))
      )
  ) THEN
    RETURN;  -- silencioso: contador e metrica, nao acao de negocio
  END IF;

  UPDATE public.skill_registry
     SET install_count = install_count + 1
   WHERE id = p_skill_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.increment_skill_installs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_skill_installs(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.increment_template_installs(template_uuid UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.automation_templates SET installs = installs + 1 WHERE id = template_uuid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.hybrid_search(extensions.vector, text, uuid[], integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_search(extensions.vector, text, uuid[], integer, integer) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.hybrid_search_notebook(text, uuid, extensions.vector, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_search_notebook(text, uuid, extensions.vector, integer) TO authenticated, service_role;
