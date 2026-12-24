-- Etapa D1-B05 — o catálogo de funções era somente leitura na interface.
--
-- `role_permissions` tem RLS de leitura para `authenticated` e escrita só para
-- `service_role`, então a tela de funções não tinha como conceder ou retirar
-- permissão. Esta função é o único caminho de escrita: exige administrador do
-- workspace e deixa rastro em `audit_log`.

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

  -- `is_workspace_admin(uuid, uuid)` é a fonte única do conceito desde a etapa
  -- 080: funciona com `auth.uid()` (admins barram quem tenta passar outro id).
  SELECT w.id INTO v_workspace
  FROM public.workspaces w
  WHERE public.is_workspace_admin(v_actor, w.id)
  ORDER BY w.created_at
  LIMIT 1;

  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'only workspace administrators can change role permissions'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.id = p_role_id) THEN
    RAISE EXCEPTION 'role not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.id = p_permission_id) THEN
    RAISE EXCEPTION 'permission not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_granted THEN
    INSERT INTO public.role_permissions (role_id, permission_id)
    VALUES (p_role_id, p_permission_id)
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.role_permissions
    WHERE role_id = p_role_id AND permission_id = p_permission_id;
  END IF;

  -- `audit_log_v2` é particionada por mês; a partição corrente entra pela data.
  -- `resource_type` é NOT NULL na trilha; omiti-lo aborta a RPC inteira.
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    v_actor,
    CASE WHEN p_granted THEN 'role_permission.grant' ELSE 'role_permission.revoke' END,
    'role_permissions',
    p_role_id::text,
    'role_permissions',
    jsonb_build_object('workspace_id', v_workspace, 'permission_id', p_permission_id)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
REVOKE EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) FROM anon;

COMMENT ON FUNCTION public.set_role_permission(uuid, uuid, boolean) IS
  'Concede/retira permissão de uma função. Exige administrador do workspace e audita a ação.';
