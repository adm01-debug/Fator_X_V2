-- Etapa 082 do docs/qa/04-PLANO.md (RBAC-07, metade do p_user_id).
--
-- A RPC aceitava a identidade do convidado como parametro e gravava sem conferir: um admin de qualquer
-- workspace inseria no time o user_id de alguem de OUTRO inquilino, e a partir dai esse usuario aparecia
-- em get_user_workspace_ids — que e o escopo de praticamente toda a RLS.
--
-- Convidar e uma afirmacao sobre um E-MAIL; a identidade e consequencia do aceite. Entao o user_id passa a
-- ser resolvido aqui dentro, por e-mail, com a mesma forma de get_pending_invites_for_email
-- (auth.users qualificado, lower(), 'forbidden: ...').
--
-- Medido em producao antes de escrever isto: o ramo gen_random_uuid() NAO falha hoje, porque
-- workspace_members.user_id e NULLABLE em producao (a FK para auth.users so existia no DDL do repo) e ja ha
-- 1 linha orfa gravada por ele. Ou seja: o caminho que funcionava era justamente o p_user_id, e o convite
-- de um e-mail sem conta criava um fantasma. Aqui: e-mail sem conta -> 'forbidden: ...' (caminho (i) do plano);
-- convite de quem ainda nao tem conta exigiria relaxar NOT NULL/FK numa tabela com dado = outra etapa, do dono.
--
-- Reverter: CREATE OR REPLACE com o corpo de 20261126230000_recuperar_funcoes_e_triggers.sql:2447-2481.

CREATE OR REPLACE FUNCTION public.invite_workspace_member(
  p_workspace_id uuid,
  p_email text,
  p_role text DEFAULT 'viewer'::text,
  p_name text DEFAULT NULL::text,
  p_user_id uuid DEFAULT NULL::uuid
)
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
END $function$;
