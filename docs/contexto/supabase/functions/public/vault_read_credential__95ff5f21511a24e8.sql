CREATE OR REPLACE FUNCTION public.vault_read_credential(_ref text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'vault'
AS $function$
DECLARE
  _id uuid;
  _out text;
BEGIN
  IF _ref IS NULL OR _ref NOT LIKE 'vault:%' THEN
    RETURN NULL;
  END IF;
  IF NOT public.vault_caller_can_read(_ref) THEN
    RAISE EXCEPTION 'sem acesso ao segredo deste workspace' USING ERRCODE = '42501';
  END IF;
  _id := substring(_ref FROM 7)::uuid;
  SELECT ds.decrypted_secret INTO _out FROM vault.decrypted_secrets ds WHERE ds.id = _id;
  RETURN _out;
END;
$function$
