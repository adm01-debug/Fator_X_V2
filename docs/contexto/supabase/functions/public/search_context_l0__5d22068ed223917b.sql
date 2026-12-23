CREATE OR REPLACE FUNCTION public.search_context_l0(p_query text, p_collection_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20)
 RETURNS TABLE(chunk_id uuid, document_id uuid, collection_id uuid, l0_abstract text, l1_overview text, l2_content text, token_count integer, relevance_score double precision)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      AND (
        current_setting('request.jwt.claim.role', true) = 'service_role'
        OR EXISTS (
          SELECT 1
          FROM public.knowledge_bases AS kb
          JOIN public.workspace_members AS wm ON wm.workspace_id = kb.workspace_id
          WHERE kb.id = c.knowledge_base_id
            AND wm.user_id = auth.uid()
        )
      )
    ORDER BY relevance_score DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 20), 200));
END;
$function$
