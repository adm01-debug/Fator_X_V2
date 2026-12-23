CREATE OR REPLACE FUNCTION public.list_my_consents(p_workspace uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, user_id uuid, workspace_id uuid, consent_type text, granted boolean, legal_basis text, purpose text, granted_at timestamp with time zone, revoked_at timestamp with time zone, version integer, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT c.id, c.user_id, c.workspace_id, c.consent_type, c.granted,
         c.legal_basis, c.purpose, c.granted_at, c.revoked_at,
         c.version, c.updated_at
  FROM public.consent_records c
  WHERE c.user_id = auth.uid()
    AND (p_workspace IS NULL OR c.workspace_id = p_workspace OR c.workspace_id IS NULL)
  ORDER BY c.consent_type;
$function$
