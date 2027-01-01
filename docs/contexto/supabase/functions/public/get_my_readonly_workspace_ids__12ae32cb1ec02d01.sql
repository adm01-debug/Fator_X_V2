CREATE OR REPLACE FUNCTION public.get_my_readonly_workspace_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT wm.workspace_id
    FROM public.workspace_members wm
    LEFT JOIN public.user_roles ur
      ON ur.user_id = wm.user_id AND ur.workspace_id = wm.workspace_id
   WHERE wm.user_id = auth.uid()
     AND wm.workspace_id IS NOT NULL
     AND COALESCE(ur.role_key, wm.role) IN ('viewer', 'agent_viewer', 'auditor')
     AND NOT EXISTS (
       SELECT 1 FROM public.workspaces w
        WHERE w.id = wm.workspace_id AND w.owner_id = auth.uid()
     );
$function$
