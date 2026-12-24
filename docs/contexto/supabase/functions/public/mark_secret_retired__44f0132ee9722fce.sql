CREATE OR REPLACE FUNCTION public.mark_secret_retired(p_secret_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.managed_secrets WHERE id = p_secret_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'secret not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  UPDATE public.managed_secrets
    SET status = 'retired',
        notes = COALESCE(p_notes, notes),
        updated_at = now()
    WHERE id = p_secret_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'secret.retired', 'managed_secret', p_secret_id::text, 'managed_secret', jsonb_build_object('notes', p_notes));
END;$function$
