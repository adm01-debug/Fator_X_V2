CREATE OR REPLACE FUNCTION public.review_risk(p_risk_id uuid, p_new_residual_score integer, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID; v_prev INTEGER; v_event_id UUID;
BEGIN
  SELECT workspace_id, residual_score INTO v_workspace, v_prev FROM public.risk_register WHERE id = p_risk_id;
  IF v_workspace IS NULL THEN RAISE EXCEPTION 'risk not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  IF p_new_residual_score IS NOT NULL AND (p_new_residual_score < 1 OR p_new_residual_score > 25) THEN
    RAISE EXCEPTION 'residual score must be between 1 and 25';
  END IF;

  INSERT INTO public.risk_review_events(risk_id, reviewed_by, previous_residual_score, new_residual_score, notes)
  VALUES (p_risk_id, auth.uid(), v_prev, p_new_residual_score, p_notes)
  RETURNING id INTO v_event_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'risk.reviewed', 'risk', p_risk_id::text, 'risk', jsonb_build_object('previous', v_prev, 'new', p_new_residual_score));
  RETURN v_event_id;
END$function$
