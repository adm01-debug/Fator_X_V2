CREATE OR REPLACE FUNCTION public.vault_caller_manages_a_workspace()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid()
          AND wm.role IN ('owner', 'admin')
      );
$function$
