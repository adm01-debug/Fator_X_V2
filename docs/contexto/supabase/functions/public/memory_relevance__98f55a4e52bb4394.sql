CREATE OR REPLACE FUNCTION public.memory_relevance(p_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    m.strength * exp(
      - GREATEST(0, EXTRACT(EPOCH FROM (now() - COALESCE(m.last_accessed_at, m.created_at))) / 86400.0)
      / NULLIF(m.half_life_days, 0)
    ),
    0
  )
  FROM public.agent_memories_v2 m
  WHERE m.id = p_id
$function$
