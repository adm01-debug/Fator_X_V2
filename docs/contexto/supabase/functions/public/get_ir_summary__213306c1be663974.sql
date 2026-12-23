CREATE OR REPLACE FUNCTION public.get_ir_summary(p_workspace_id uuid)
 RETURNS TABLE(active_playbooks bigint, reviews_overdue bigint, mttr_avg_minutes numeric, open_gaps bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR current_setting('request.jwt.claim.role', true) = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.ir_playbooks
       WHERE workspace_id = p_workspace_id AND status = 'active')::bigint,
    (SELECT COUNT(*) FROM public.ir_playbooks
       WHERE workspace_id = p_workspace_id
         AND next_review_at IS NOT NULL
         AND next_review_at < NOW())::bigint,
    (SELECT COALESCE(AVG(mttr_minutes), 0)::numeric
       FROM public.ir_tabletop_exercises
       WHERE workspace_id = p_workspace_id
         AND conducted_at >= NOW() - INTERVAL '90 days'
         AND mttr_minutes IS NOT NULL),
    (SELECT COALESCE(SUM(gaps_identified), 0)::bigint
       FROM public.ir_tabletop_exercises
       WHERE workspace_id = p_workspace_id
         AND conducted_at >= NOW() - INTERVAL '180 days'
         AND gaps_identified IS NOT NULL);
END;
$function$
