CREATE OR REPLACE FUNCTION public.read_skillbook(p_agent_id uuid, p_min_confidence numeric DEFAULT 0.5, p_limit integer DEFAULT 8)
 RETURNS TABLE(skill_name text, pattern text, description text, confidence numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.skill_name, s.pattern, s.description, s.confidence
  FROM public.agent_skills s
  WHERE s.agent_id = p_agent_id
    AND public.pode_usar_skillbook(p_agent_id)
    AND s.skill_name IS NOT NULL
    AND coalesce(s.confidence, 0) >= coalesce(p_min_confidence, 0.5)
  ORDER BY s.confidence DESC NULLS LAST, s.updated_at DESC NULLS LAST
  LIMIT greatest(1, least(coalesce(p_limit, 8), 25));
$function$
