CREATE OR REPLACE FUNCTION public.workspace_secret_value(p_workspace_id uuid, p_key_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _value bytea;
BEGIN
  IF p_workspace_id IS NULL OR p_key_name IS NULL OR length(p_key_name) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT s.encrypted_value
    INTO _value
    FROM public.workspace_secrets s
   WHERE s.workspace_id = p_workspace_id
     AND s.key_name = p_key_name
   ORDER BY s.updated_at DESC NULLS LAST
   LIMIT 1;

  RETURN NULLIF(convert_from(_value, 'UTF8'), '');
END;
$function$
