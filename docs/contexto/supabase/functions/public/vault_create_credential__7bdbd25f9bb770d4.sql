CREATE OR REPLACE FUNCTION public.vault_create_credential(_name text, _plaintext text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'vault'
AS $function$
DECLARE
  _id uuid;
BEGIN
  IF NOT public.vault_caller_manages_a_workspace() THEN
    RAISE EXCEPTION 'somente administrador de workspace cria segredo'
      USING ERRCODE = '42501';
  END IF;
  IF _plaintext IS NULL OR length(_plaintext) = 0 THEN
    RAISE EXCEPTION 'credencial vazia';
  END IF;
  _id := vault.create_secret(_plaintext, _name, 'credential_vault');
  RETURN 'vault:' || _id::text;
END;
$function$
