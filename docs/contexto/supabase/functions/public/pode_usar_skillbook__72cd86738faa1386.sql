CREATE OR REPLACE FUNCTION public.pode_usar_skillbook(p_agent_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(auth.role(), '') = 'service_role'
      OR EXISTS (
        SELECT 1 FROM public.agents AS a
         WHERE a.id = p_agent_id
           AND CASE
                 WHEN a.workspace_id IS NULL THEN a.user_id = auth.uid()
                 ELSE EXISTS (
                   SELECT 1 FROM public.workspace_members AS wm
                    WHERE wm.workspace_id = a.workspace_id AND wm.user_id = auth.uid())
                   OR EXISTS (
                   SELECT 1 FROM public.workspaces AS w
                    WHERE w.id = a.workspace_id AND w.owner_id = auth.uid())
               END
      );
$function$
