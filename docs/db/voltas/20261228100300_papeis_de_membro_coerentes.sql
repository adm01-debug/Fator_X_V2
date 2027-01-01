-- VOLTA de 20261228100300_papeis_de_membro_coerentes.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- Devolve o CHECK de workspace_members.role ao estado anterior (20261202220000:
-- so admin, editor, viewer, operator) e a is_workspace_admin(uuid,uuid) a versao
-- de 20261202210000 (ramos workspaces.owner_id e workspace_members owner/admin).
-- auto_assign_admin_role(): definicao anterior, de producao (so o dono do workspace).
CREATE OR REPLACE FUNCTION public.auto_assign_admin_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.workspace_id IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
       SELECT 1
       FROM public.workspaces AS w
       WHERE w.id = NEW.workspace_id
         AND w.owner_id = NEW.user_id
     )
     AND NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.workspace_id = NEW.workspace_id
         AND ur.role_key = 'workspace_admin'
     ) THEN
    INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
    VALUES (NEW.user_id, 'workspace_admin', NEW.workspace_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

-- is_workspace_admin(uuid,uuid): definicao anterior (ramos workspaces.owner_id e workspace_members owner/admin).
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
      AND wm.role IN ('owner', 'admin')
  );
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) TO authenticated, service_role;

COMMIT;
