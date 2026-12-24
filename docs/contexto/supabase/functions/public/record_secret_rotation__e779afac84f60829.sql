CREATE OR REPLACE FUNCTION public.record_secret_rotation(p_secret_id uuid, p_reason text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_secret public.managed_secrets%ROWTYPE;
  v_age INTEGER;
  v_event_id UUID;
BEGIN
  SELECT * INTO v_secret FROM public.managed_secrets WHERE id = p_secret_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'secret not found'; END IF;

  IF NOT public.is_workspace_admin(auth.uid(), v_secret.workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  v_age := CASE WHEN v_secret.last_rotated_at IS NOT NULL
    THEN EXTRACT(DAY FROM (now() - v_secret.last_rotated_at))::int
    ELSE NULL END;

  INSERT INTO public.secret_rotation_events(secret_id, rotated_by, reason, previous_age_days, notes)
  VALUES (p_secret_id, auth.uid(), p_reason, v_age, p_notes)
  RETURNING id INTO v_event_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'secret.rotated', 'managed_secret', p_secret_id::text, 'managed_secret', jsonb_build_object('reason', p_reason, 'previous_age_days', v_age));

  RETURN v_event_id;
END;$function$
