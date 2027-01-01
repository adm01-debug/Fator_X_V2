CREATE OR REPLACE FUNCTION public.set_role_permission(p_role_id uuid, p_permission_id uuid, p_granted boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
