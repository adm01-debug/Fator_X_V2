CREATE OR REPLACE FUNCTION public.record_agent_skill_outcome(p_agent_id uuid, p_skill_name text, p_success boolean)
 RETURNS agent_skills
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.agent_skills;
BEGIN
  IF NOT public.pode_usar_skillbook(p_agent_id) THEN
    RAISE EXCEPTION 'agente fora do workspace do usuario' USING ERRCODE = '42501';
  END IF;

  UPDATE public.agent_skills s
  SET success_count = coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END,
      failure_count = coalesce(s.failure_count, 0) + CASE WHEN p_success THEN 0 ELSE 1 END,
      confidence = (coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END)::numeric
                   / nullif(
                       coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END
                       + coalesce(s.failure_count, 0) + CASE WHEN p_success THEN 0 ELSE 1 END, 0),
      updated_at = now()
  WHERE s.agent_id = p_agent_id
    AND s.skill_name = btrim(coalesce(p_skill_name, ''))
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$
