-- L03-078: `workspace_secrets.encrypted_value` e bytea. Lida direto para uma
-- variavel text, a chave saia como `\x736b...` e o provedor de LLM/WhatsApp
-- recebia o hex. A gravacao pela UI (PostgREST) guarda os bytes do texto, entao
-- a leitura e `convert_from`.
-- Mesma causa em `rotate_workspace_secret`: atribuir text a coluna bytea falha.

-- Volta: docs/db/voltas/20261228100100_segredo_do_workspace_em_texto.sql
CREATE OR REPLACE FUNCTION public.workspace_secret_value(p_workspace_id uuid, p_key_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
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
$function$;

REVOKE ALL ON FUNCTION public.workspace_secret_value(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_secret_value(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.rotate_workspace_secret(p_secret_id uuid, p_value text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  _workspace_id uuid;
BEGIN
  IF p_value IS NULL OR length(trim(p_value)) = 0 THEN
    RAISE EXCEPTION 'valor vazio';
  END IF;

  SELECT s.workspace_id INTO _workspace_id
    FROM public.workspace_secrets s
   WHERE s.id = p_secret_id;

  IF _workspace_id IS NULL THEN
    RAISE EXCEPTION 'segredo inexistente';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.workspace_id = _workspace_id
       AND m.user_id = auth.uid()
       AND m.role IN ('owner', 'admin', 'workspace_admin')
  ) THEN
    RAISE EXCEPTION 'sem permissao para girar este segredo'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_secrets
     SET encrypted_value = convert_to(trim(p_value), 'UTF8'),
         updated_at = now(),
         version = COALESCE(version, 1) + 1
   WHERE id = p_secret_id;
END;
$function$;
