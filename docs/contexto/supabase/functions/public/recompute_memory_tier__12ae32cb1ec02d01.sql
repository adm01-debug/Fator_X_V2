CREATE OR REPLACE FUNCTION public.recompute_memory_tier()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  n_updated INT := 0;
BEGIN
  WITH scored AS (
    SELECT
      m.id,
      CASE
        WHEN m.pinned THEN 'core'
        WHEN public.memory_relevance(m.id) >= 3.0 THEN 'core'
        WHEN public.memory_relevance(m.id) >= 1.5 THEN 'active'
        WHEN public.memory_relevance(m.id) >= 0.5 THEN 'warm'
        WHEN public.memory_relevance(m.id) >= 0.1 THEN 'cold'
        ELSE 'archive'
      END AS new_tier
    FROM public.agent_memories_v2 m
  )
  UPDATE public.agent_memories_v2 m
     SET memory_tier = s.new_tier
    FROM scored s
   WHERE m.id = s.id AND m.memory_tier <> s.new_tier;

  GET DIAGNOSTICS n_updated = ROW_COUNT;
  RETURN n_updated;
END;
$function$
