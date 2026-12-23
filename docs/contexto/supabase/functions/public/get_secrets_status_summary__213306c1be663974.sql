CREATE OR REPLACE FUNCTION public.get_secrets_status_summary(p_workspace_id uuid)
 RETURNS TABLE(total bigint, active bigint, pending_rotation bigint, overdue bigint, retired bigint)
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
    COUNT(*)::bigint AS total,
    COUNT(*) FILTER (WHERE status = 'active')::bigint AS active,
    COUNT(*) FILTER (WHERE status = 'pending')::bigint AS pending_rotation,
    COUNT(*) FILTER (WHERE status = 'overdue'
      OR (next_rotation_due IS NOT NULL AND next_rotation_due < NOW()))::bigint AS overdue,
    COUNT(*) FILTER (WHERE status = 'retired')::bigint AS retired
  FROM public.managed_secrets
  WHERE workspace_id = p_workspace_id;
END;
$function$
