-- Etapa 081 do docs/qa/04-PLANO.md (RBAC-07, metade do papel).
--
-- invite_workspace_member aceitava qualquer texto em p_role: a RPC e SECURITY DEFINER com
-- EXECUTE para authenticated, entao qualquer um chama direto pelo PostgREST e 'owner' passava
-- a casar o ramo 2 de is_workspace_admin — escalada por um valor que nao existe em vocabulario
-- nenhum. A interface (zod) nunca foi barreira.
--
-- Ordem desta etapa: BLOQUEAR A ESCRITA primeiro (aqui). Tirar 'owner' da LEITURA e a 080.
-- O CHECK entra como NOT VALID para nao falhar em linha antiga; VALIDATE e limpeza, outra etapa.
-- 'admin' PRECISA estar na lista: handle_new_user grava 'admin' direto na tabela em todo signup.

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

  -- 'owner' fica fora de proposito: dono e workspaces.owner_id, nao papel de membro.
  IF p_role IS NULL OR p_role NOT IN ('admin', 'editor', 'viewer', 'operator') THEN
    RAISE EXCEPTION 'forbidden: role % is not a member role', coalesce(p_role, 'null');
  END IF;

  v_user_id := COALESCE(p_user_id, gen_random_uuid());

  INSERT INTO public.workspace_members (workspace_id, user_id, role, name)
  VALUES (p_workspace_id, v_user_id, p_role, p_name)
  RETURNING id INTO v_member_id;

  INSERT INTO public.workspace_member_emails (member_id, workspace_id, user_id, email)
  VALUES (v_member_id, p_workspace_id, v_user_id, p_email);

  RETURN v_member_id;
END $function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.workspace_members'::regclass
      AND conname = 'workspace_members_role_check'
  ) THEN
    ALTER TABLE public.workspace_members
      ADD CONSTRAINT workspace_members_role_check
      CHECK (role IN ('admin', 'editor', 'viewer', 'operator')) NOT VALID;
  END IF;
END $$;
