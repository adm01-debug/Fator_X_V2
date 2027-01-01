-- Fecha a escalada pelo catalogo de papeis (L10-073) e torna o catalogo de
-- permissoes legivel (L10-044).
--
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 27/12/2026:
--   * os 6 papeis de `roles` sao globais (workspace_id NULL) e qualquer admin de
--     qualquer workspace os alterava;
--   * `permissions` (39 linhas de catalogo, sem workspace) nao era legivel.
-- (platform_admin autoatribuivel: 20261228100200; policies de diagnostico:
-- 20261228400900.)

-- 1) Catalogo global so muda pela mao de admin da plataforma.
-- Volta: docs/db/voltas/20261228300000_papeis_so_admin_da_plataforma.sql
CREATE OR REPLACE FUNCTION public.set_role_permission(
  p_role_id uuid,
  p_permission_id uuid,
  p_granted boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_workspace uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT r.workspace_id INTO v_workspace FROM public.roles r WHERE r.id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_workspace IS NULL THEN
    IF NOT public.is_platform_admin(v_actor) THEN
      RAISE EXCEPTION 'only platform administrators can change global roles'
        USING ERRCODE = '42501';
    END IF;
  ELSIF NOT public.is_workspace_admin(v_actor, v_workspace) THEN
    RAISE EXCEPTION 'only workspace administrators can change role permissions'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.id = p_permission_id) THEN
    RAISE EXCEPTION 'permission not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_granted THEN
    INSERT INTO public.role_permissions (role_id, permission_id, workspace_id)
    SELECT p_role_id, p_permission_id, v_workspace
    WHERE NOT EXISTS (
      SELECT 1 FROM public.role_permissions rp
      WHERE rp.role_id = p_role_id AND rp.permission_id = p_permission_id
    );
  ELSE
    DELETE FROM public.role_permissions
    WHERE role_id = p_role_id AND permission_id = p_permission_id;
  END IF;

  INSERT INTO public.audit_log_v2
    (user_id, workspace_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    v_actor,
    v_workspace,
    CASE WHEN p_granted THEN 'role_permission.grant' ELSE 'role_permission.revoke' END,
    'role_permissions',
    p_role_id::text,
    'role_permissions',
    jsonb_build_object('workspace_id', v_workspace, 'permission_id', p_permission_id)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated, service_role;

-- A escrita direta em `role_permissions` so confere o workspace_id da linha: o
-- admin ligava um papel GLOBAL carimbando o proprio workspace, e
-- `user_has_permission` aplica a concessao em todos. O papel tem de ser do mesmo
-- workspace da linha (0 linhas divergentes em 27/12/2026).
DROP POLICY IF EXISTS role_permissions_papel_do_workspace_ins ON public.role_permissions;
CREATE POLICY role_permissions_papel_do_workspace_ins ON public.role_permissions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.roles r
    WHERE r.id = role_permissions.role_id AND r.workspace_id = role_permissions.workspace_id
  ));

DROP POLICY IF EXISTS role_permissions_papel_do_workspace_upd ON public.role_permissions;
CREATE POLICY role_permissions_papel_do_workspace_upd ON public.role_permissions
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.roles r
    WHERE r.id = role_permissions.role_id AND r.workspace_id = role_permissions.workspace_id
  ));

-- 2) Catalogo de permissoes legivel por quem e membro de algum workspace
--    (mesmo desenho de roles_member_select).
DROP POLICY IF EXISTS permissions_catalogo_select ON public.permissions;
CREATE POLICY permissions_catalogo_select ON public.permissions
  FOR SELECT TO authenticated
  USING (
    workspace_id IS NULL
    AND user_id IS NULL
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.user_id = (SELECT auth.uid())
    )
  );
