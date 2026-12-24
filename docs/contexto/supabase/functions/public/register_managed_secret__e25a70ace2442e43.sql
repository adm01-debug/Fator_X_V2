CREATE OR REPLACE FUNCTION public.register_managed_secret(p_workspace_id uuid, p_name text, p_category text, p_provider text DEFAULT NULL::text, p_environment text DEFAULT 'prod'::text, p_rotation_interval_days integer DEFAULT 90, p_owner_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text, p_last_rotated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id UUID;
  v_last TIMESTAMPTZ;
  v_next TIMESTAMPTZ;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  v_last := COALESCE(p_last_rotated_at, now());
  v_next := v_last + (p_rotation_interval_days || ' days')::interval;

  INSERT INTO public.managed_secrets(
    workspace_id, name, category, provider, environment,
    rotation_interval_days, last_rotated_at, next_rotation_due,
    owner_id, notes, created_by, status
  ) VALUES (
    p_workspace_id, p_name, p_category, p_provider, p_environment,
    p_rotation_interval_days, v_last, v_next,
    p_owner_id, p_notes, auth.uid(),
    CASE WHEN v_next < now() THEN 'overdue'
         WHEN v_next < now() + interval '7 days' THEN 'pending_rotation'
         ELSE 'active' END
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'secret.registered', 'managed_secret', v_id::text, 'managed_secret', jsonb_build_object('name', p_name, 'category', p_category, 'environment', p_environment));

  RETURN v_id;
END;$function$
