CREATE OR REPLACE FUNCTION public.hybrid_memory_search(p_agent_id uuid, p_query text, p_query_embedding vector, p_limit integer DEFAULT 5, p_tiers text[] DEFAULT ARRAY['core'::text, 'active'::text, 'warm'::text])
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
$function$
