-- Volta de 20261228100300_papeis_de_membro_coerentes.sql.
-- Devolve o CHECK de workspace_members.role ao estado anterior (20261202220000:
-- so admin, editor, viewer, operator), a is_workspace_admin(uuid,uuid) a versao
-- de 20261202210000 (ramos workspaces.owner_id e workspace_members owner/admin,
-- sem workspace_admin) e auto_assign_admin_role() a versao de 20260405000002.
--
-- O INSERT de backfill (membros administrativos sem linha em user_roles) NAO se
-- desfaz: apagar linhas de user_roles seria perda de dado. Fica registrado.
--
-- O CHECK anterior e recriado NOT VALID, igual a 20261202220000.

BEGIN;

ALTER TABLE public.workspace_members DROP CONSTRAINT IF EXISTS workspace_members_role_check;
ALTER TABLE public.workspace_members
  ADD CONSTRAINT workspace_members_role_check
  CHECK (role = ANY (ARRAY['admin', 'editor', 'viewer', 'operator'])) NOT VALID;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $"function$"
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.workspaces AS w
    WHERE w.id = _workspace_id AND w.owner_id = _user_id
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members AS wm
    WHERE wm.workspace_id = _workspace_id
      AND wm.user_id = _user_id
      AND wm.role IN ('owner', 'admin')
  );
END;
$"function$";

REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.auto_assign_admin_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $"function$"
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE workspace_id = NEW.workspace_id AND role_key = 'workspace_admin'
  ) THEN
    INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
    VALUES (NEW.user_id, 'workspace_admin', NEW.workspace_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$"function$";

COMMIT;