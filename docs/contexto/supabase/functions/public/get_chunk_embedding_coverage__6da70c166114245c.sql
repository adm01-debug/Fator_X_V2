CREATE OR REPLACE FUNCTION public.get_chunk_embedding_coverage(_workspace_id uuid)
 RETURNS TABLE(total_chunks bigint, embedded_chunks bigint, pending_chunks bigint, coverage_pct numeric, distinct_models bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT
    count(*)::bigint,
    count(c.embedding)::bigint,
    (count(*) - count(c.embedding))::bigint,
    CASE WHEN count(*) = 0 THEN 0
         ELSE round((count(c.embedding)::numeric / count(*)::numeric) * 100, 2)
    END,
    0::bigint
  FROM public.chunks c
  WHERE c.workspace_id = _workspace_id;
$function$
