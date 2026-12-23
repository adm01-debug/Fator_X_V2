CREATE OR REPLACE FUNCTION public.set_my_consent(p_consent_type text, p_granted boolean, p_workspace uuid DEFAULT NULL::uuid, p_legal_basis text DEFAULT NULL::text, p_purpose text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, consent_type text, granted boolean, granted_at timestamp with time zone, revoked_at timestamp with time zone, version integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_row  public.consent_records;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'autenticacao obrigatoria' USING ERRCODE = '42501';
  END IF;

  IF p_consent_type IS NULL OR btrim(p_consent_type) = '' THEN
    RAISE EXCEPTION 'consent_type obrigatorio' USING ERRCODE = '22023';
  END IF;

  -- Workspace informado precisa ser do usuario; senao grava no escopo pessoal.
  IF p_workspace IS NOT NULL
     AND p_workspace NOT IN (SELECT public.get_user_workspace_ids(v_user)) THEN
    RAISE EXCEPTION 'workspace fora do escopo do usuario' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.consent_records AS c (
    user_id, workspace_id, consent_type, granted,
    legal_basis, purpose, granted_at, revoked_at, version
  )
  VALUES (
    v_user, p_workspace, btrim(p_consent_type), p_granted,
    p_legal_basis, p_purpose,
    CASE WHEN p_granted THEN now() ELSE NULL END,
    CASE WHEN p_granted THEN NULL ELSE now() END,
    1
  )
  ON CONFLICT (user_id, consent_type) DO UPDATE
    SET granted     = EXCLUDED.granted,
        legal_basis = COALESCE(EXCLUDED.legal_basis, c.legal_basis),
        purpose     = COALESCE(EXCLUDED.purpose, c.purpose),
        workspace_id = COALESCE(EXCLUDED.workspace_id, c.workspace_id),
        granted_at  = CASE WHEN EXCLUDED.granted THEN now() ELSE c.granted_at END,
        revoked_at  = CASE WHEN EXCLUDED.granted THEN NULL ELSE now() END,
        version     = c.version + 1,
        updated_at  = now()
  RETURNING * INTO v_row;

  RETURN QUERY SELECT v_row.id, v_row.consent_type, v_row.granted,
                      v_row.granted_at, v_row.revoked_at, v_row.version;
END;
$function$
