CREATE OR REPLACE FUNCTION public.rotate_workspace_secret(p_secret_id uuid, p_value text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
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
$function$
