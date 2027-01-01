CREATE OR REPLACE FUNCTION public.pode_fazer_deploy(p_workspace_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT public.is_workspace_admin(auth.uid(), p_workspace_id)
      OR public.user_has_permission(auth.uid(), p_workspace_id, 'agents.deploy');
$function$
