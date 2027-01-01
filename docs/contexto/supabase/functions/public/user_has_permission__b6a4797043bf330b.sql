CREATE OR REPLACE FUNCTION public.user_has_permission(p_user_id uuid, p_workspace_id uuid, p_permission_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL OR p_permission_key IS NULL THEN
    RETURN false;
  END IF;

  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR (
       p_user_id IS DISTINCT FROM auth.uid()
       AND NOT public.is_workspace_admin(auth.uid(), p_workspace_id)
     )) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    JOIN public.roles AS r
      ON r.key = ur.role_key
     AND (r.workspace_id IS NULL OR r.workspace_id = ur.workspace_id)
    JOIN public.role_permissions AS rp ON rp.role_id = r.id
    JOIN public.permissions AS p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id
      AND ur.workspace_id = p_workspace_id
      AND p.key = p_permission_key
  );
END;
$function$
