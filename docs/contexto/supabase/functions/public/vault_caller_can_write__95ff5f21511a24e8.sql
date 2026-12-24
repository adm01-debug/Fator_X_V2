CREATE OR REPLACE FUNCTION public.vault_caller_can_write(_ref text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.credential_vault cv
        JOIN public.workspace_members wm
          ON wm.workspace_id = cv.workspace_id
        WHERE cv.encrypted_data = _ref
          AND wm.user_id = auth.uid()
          AND wm.role IN ('owner', 'admin')
      );
$function$
