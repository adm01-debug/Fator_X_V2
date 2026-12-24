CREATE OR REPLACE FUNCTION public.get_vendor_summary(p_workspace_id uuid)
 RETURNS TABLE(total bigint, active bigint, critical bigint, dpa_expiring bigint, reviews_overdue bigint)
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
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE status = 'active')::bigint,
    COUNT(*) FILTER (WHERE criticality = 'critical')::bigint,
    COUNT(*) FILTER (WHERE dpa_expires_at IS NOT NULL AND dpa_expires_at < NOW() + INTERVAL '60 days')::bigint,
    COUNT(*) FILTER (WHERE next_review_at IS NOT NULL AND next_review_at < NOW())::bigint
  FROM public.vendors
  WHERE workspace_id = p_workspace_id;
END;
$function$
