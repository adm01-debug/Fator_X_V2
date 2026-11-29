-- search_context_l0 devolvia sempre substring(content) como L0/L1 e '' como L2,
-- ignorando as colunas chunks.l0_abstract / chunks.l1_overview, e filtrava por
-- (metadata->>'collection_id')::uuid num cast que estoura quando a chave nao e UUID.
-- A tabela nao tem collection_id: o escopo real de colecao e knowledge_base_id.
CREATE OR REPLACE FUNCTION public.search_context_l0(
    p_query TEXT,
    p_collection_id UUID DEFAULT NULL,
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    collection_id UUID,
    l0_abstract TEXT,
    l1_overview TEXT,
    l2_content TEXT,
    token_count INTEGER,
    relevance_score FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id AS chunk_id,
        c.document_id,
        c.knowledge_base_id AS collection_id,
        COALESCE(NULLIF(c.l0_abstract, ''), LEFT(c.content, 200)) AS l0_abstract,
        COALESCE(NULLIF(c.l1_overview, ''), LEFT(c.content, 2000)) AS l1_overview,
        c.content AS l2_content,
        COALESCE(c.token_count, 0) AS token_count,
        ts_rank(c.bm25_tsvector, plainto_tsquery('portuguese', p_query))::FLOAT AS relevance_score
    FROM public.chunks c
    WHERE c.is_active IS NOT FALSE
      AND (p_collection_id IS NULL OR c.knowledge_base_id = p_collection_id)
      AND c.bm25_tsvector @@ plainto_tsquery('portuguese', p_query)
    ORDER BY relevance_score DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 200));
END;
$$;

REVOKE ALL ON FUNCTION public.search_context_l0(TEXT, UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_context_l0(TEXT, UUID, INTEGER) TO authenticated, service_role;

-- As colunas existiam sem nada que as alimentasse: preenche L0/L1 derivando do
-- conteudo quando o chunk entra ou o content muda.
CREATE OR REPLACE FUNCTION public.chunks_fill_context_tiers()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.l0_abstract IS NULL AND NEW.content IS NOT NULL THEN
        NEW.l0_abstract := LEFT(NEW.content, 200);
    END IF;
    IF NEW.l1_overview IS NULL AND NEW.content IS NOT NULL THEN
        NEW.l1_overview := LEFT(NEW.content, 2000);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chunks_fill_context_tiers ON public.chunks;
CREATE TRIGGER trg_chunks_fill_context_tiers
    BEFORE INSERT OR UPDATE OF content ON public.chunks
    FOR EACH ROW
    EXECUTE FUNCTION public.chunks_fill_context_tiers();

-- Backfill dos registros que ja estao no banco.
UPDATE public.chunks
SET l0_abstract = LEFT(content, 200),
    l1_overview = LEFT(content, 2000)
WHERE content IS NOT NULL
  AND (l0_abstract IS NULL OR l1_overview IS NULL);
