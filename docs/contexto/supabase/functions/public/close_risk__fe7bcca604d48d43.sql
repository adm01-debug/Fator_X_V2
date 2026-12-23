CREATE OR REPLACE FUNCTION public.close_risk(p_risk_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_workspace UUID;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.risk_register WHERE id = p_risk_id;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'risk not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.risk_register
    SET status = 'closed', closed_at = now(), updated_at = now()
    WHERE id = p_risk_id;
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'risk.closed', 'risk', p_risk_id::text, 'risk', jsonb_build_object('notes', p_notes));
END$function$
