CREATE OR REPLACE FUNCTION public.get_bcp_summary(p_workspace_id uuid)
 RETURNS TABLE(total_active bigint, tier1 bigint, tests_overdue bigint, breaches_rto bigint, degraded bigint)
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
    COUNT(*) FILTER (WHERE status = 'active')::bigint,
    COUNT(*) FILTER (WHERE tier = 1 OR criticality = 'tier1')::bigint,
    COUNT(*) FILTER (WHERE next_test_date IS NOT NULL AND next_test_date < CURRENT_DATE)::bigint,
    COUNT(*) FILTER (WHERE last_test_result = 'rto_breached')::bigint,
    COUNT(*) FILTER (WHERE status IN ('degraded','down'))::bigint
  FROM public.business_systems
  WHERE workspace_id = p_workspace_id;
END;
$function$
