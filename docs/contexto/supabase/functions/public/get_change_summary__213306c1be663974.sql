CREATE OR REPLACE FUNCTION public.get_change_summary(p_workspace_id uuid)
 RETURNS TABLE(pending_approval bigint, scheduled_7d bigint, active_freezes bigint, success_rate_30d numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_30d BIGINT;
  v_success_30d BIGINT;
BEGIN
  IF NOT (
    p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
    OR current_setting('request.jwt.claim.role', true) = 'service_role'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: workspace não pertence ao usuário' USING ERRCODE = '42501';
  END IF;
  SELECT COUNT(*), COUNT(*) FILTER (WHERE success = true)
    INTO v_total_30d, v_success_30d
  FROM public.change_requests
  WHERE workspace_id = p_workspace_id
    AND closed_at >= NOW() - INTERVAL '30 days';
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.change_requests
       WHERE workspace_id = p_workspace_id AND status = 'pending_approval')::bigint,
    (SELECT COUNT(*) FROM public.change_requests
       WHERE workspace_id = p_workspace_id
         AND scheduled_at >= NOW()
         AND scheduled_at < NOW() + INTERVAL '7 days')::bigint,
    (SELECT COUNT(*) FROM public.freeze_windows
       WHERE workspace_id = p_workspace_id
         AND status = 'active'
         AND NOW() BETWEEN starts_at AND ends_at)::bigint,
    CASE WHEN v_total_30d > 0
         THEN ROUND((v_success_30d::numeric / v_total_30d) * 100, 2)
         ELSE 0 END;
END;
$function$
