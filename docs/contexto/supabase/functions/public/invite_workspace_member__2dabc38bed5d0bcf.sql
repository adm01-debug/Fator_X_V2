CREATE OR REPLACE FUNCTION public.invite_workspace_member(p_workspace_id uuid, p_email text, p_role text DEFAULT 'viewer'::text, p_name text DEFAULT NULL::text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_member_id uuid;
  v_user_id uuid;
BEGIN
  -- Caller must be admin or workspace owner
  IF NOT (
    public.is_workspace_admin(auth.uid(), p_workspace_id)
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = p_workspace_id AND w.owner_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'forbidden: only admins can invite members';
  END IF;

  -- 'owner' fica fora de proposito: dono e workspaces.owner_id, nao papel de membro (etapa 081).
  IF p_role IS NULL OR p_role NOT IN ('admin', 'editor', 'viewer', 'operator') THEN
    RAISE EXCEPTION 'forbidden: role % is not a member role', coalesce(p_role, 'null');
  END IF;

  -- A identidade vem do e-mail, nunca do chamador.
  SELECT u.id INTO v_user_id
  FROM auth.users AS u
  WHERE lower(u.email) = lower(trim(p_email))
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'forbidden: invite requires an existing account for this e-mail';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id <> v_user_id THEN
    RAISE EXCEPTION 'forbidden: user_id does not match the invited e-mail';
  END IF;

  INSERT INTO public.workspace_members (workspace_id, user_id, role, name)
  VALUES (p_workspace_id, v_user_id, p_role, p_name)
  RETURNING id INTO v_member_id;

  INSERT INTO public.workspace_member_emails (member_id, workspace_id, user_id, email)
  VALUES (v_member_id, p_workspace_id, v_user_id, p_email);

  RETURN v_member_id;
END $function$
