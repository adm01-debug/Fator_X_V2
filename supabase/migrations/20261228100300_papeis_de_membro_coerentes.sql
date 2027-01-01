-- L10-065: `setMemberRole` grava em `workspace_members.role` a chave do
-- catalogo (`workspace_admin`, `agent_editor`, `auditor`...), que o CHECK
-- recusava no segundo passo.
-- L09-053: `is_workspace_admin(uid, ws)` nao reconhecia `workspace_admin`, entao
-- promover pelo catalogo tiraria o acesso administrativo do promovido.
-- L10-076: administradores sem linha em `user_roles` ficavam fora das rotas
-- guardadas (e do guard de 1 argumento).

-- Volta: docs/db/voltas/20261228100300_papeis_de_membro_coerentes.sql
ALTER TABLE public.workspace_members DROP CONSTRAINT IF EXISTS workspace_members_role_check;
ALTER TABLE public.workspace_members
  ADD CONSTRAINT workspace_members_role_check
  CHECK (role = ANY (ARRAY[
    'admin', 'editor', 'viewer', 'operator',
    'workspace_admin', 'agent_editor', 'agent_viewer', 'auditor'
  ])) NOT VALID;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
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
      AND wm.role IN ('owner', 'admin', 'workspace_admin')
  );
END;
$function$;

-- Membro administrador passa a ter a linha em `user_roles` (nunca sobrescreve
-- um papel ja gravado). Antes so o dono do primeiro workspace ganhava.
CREATE OR REPLACE FUNCTION public.auto_assign_admin_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.workspace_id IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.role IN ('owner', 'admin', 'workspace_admin')
     OR (
       EXISTS (
         SELECT 1 FROM public.workspaces AS w
         WHERE w.id = NEW.workspace_id AND w.owner_id = NEW.user_id
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.user_roles AS ur
         WHERE ur.workspace_id = NEW.workspace_id AND ur.role_key = 'workspace_admin'
       )
     ) THEN
    INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
    VALUES (NEW.user_id, 'workspace_admin', NEW.workspace_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

-- Preenche so quem nao tem papel e existe em auth.users (ha membro orfao).
INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
SELECT a.user_id, 'workspace_admin', a.workspace_id, a.user_id
  FROM (
    SELECT wm.user_id, wm.workspace_id
      FROM public.workspace_members wm
     WHERE wm.role IN ('owner', 'admin', 'workspace_admin')
    UNION
    SELECT w.owner_id, w.id FROM public.workspaces w
  ) AS a
  JOIN public.workspaces w ON w.id = a.workspace_id
  JOIN auth.users u ON u.id = a.user_id
 WHERE NOT EXISTS (
   SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = a.user_id AND ur.workspace_id = a.workspace_id
 )
ON CONFLICT DO NOTHING;
