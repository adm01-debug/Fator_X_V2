CREATE OR REPLACE FUNCTION public.get_user_workspace_ids(_user_id uuid)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT wm.workspace_id
    FROM public.workspace_members AS wm
    WHERE wm.user_id = _user_id
    UNION
    SELECT w.id
    FROM public.workspaces AS w
    WHERE w.owner_id = _user_id;
END;
$function$
