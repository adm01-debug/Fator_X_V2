CREATE OR REPLACE FUNCTION public.get_asset_summary(p_workspace_id uuid)
 RETURNS TABLE(total_assets bigint, no_owner bigint, no_audit_90d bigint, warranty_expiring_30d bigint)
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
    COUNT(*) FILTER (WHERE owner_id IS NULL)::bigint,
    COUNT(*) FILTER (WHERE last_audit_date IS NULL OR last_audit_date < CURRENT_DATE - 90)::bigint,
    COUNT(*) FILTER (WHERE warranty_expires_at IS NOT NULL AND warranty_expires_at BETWEEN CURRENT_DATE AND CURRENT_DATE + 30)::bigint
  FROM public.assets
  WHERE workspace_id = p_workspace_id AND status = 'active';
END;
$function$
