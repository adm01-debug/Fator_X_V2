CREATE OR REPLACE FUNCTION public.vault_update_credential(_ref text, _plaintext text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'vault'
AS $function$
DECLARE
  _id uuid;
BEGIN
  IF _ref IS NULL OR _ref NOT LIKE 'vault:%' THEN
    RAISE EXCEPTION 'referencia de credencial invalida';
  END IF;
  IF NOT public.vault_caller_can_write(_ref) THEN
    RAISE EXCEPTION 'sem permissao para sobrescrever este segredo' USING ERRCODE = '42501';
  END IF;
  _id := substring(_ref FROM 7)::uuid;
  PERFORM vault.update_secret(_id, _plaintext, NULL, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$function$
