CREATE OR REPLACE FUNCTION public.get_masked_secrets(p_workspace_id uuid)
 RETURNS TABLE(id uuid, key_name text, masked_value text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT 
    ws.id,
    ws.key_name,
    '••••••••' AS masked_value,
    ws.created_at,
    ws.updated_at
  FROM public.workspace_secrets ws
  JOIN public.workspaces w ON w.id = ws.workspace_id
  WHERE ws.workspace_id = p_workspace_id
    AND w.owner_id = auth.uid();
$function$
