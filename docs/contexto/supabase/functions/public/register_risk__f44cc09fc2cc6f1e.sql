CREATE OR REPLACE FUNCTION public.register_risk(p_workspace_id uuid, p_title text, p_description text, p_category text, p_likelihood integer, p_impact integer, p_treatment text DEFAULT 'mitigate'::text, p_mitigation_plan text DEFAULT NULL::text, p_owner_id uuid DEFAULT NULL::uuid, p_related_finding_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.risk_register(
    workspace_id, title, description, category, likelihood, impact, treatment,
    mitigation_plan, owner_id, related_finding_id, created_by
  ) VALUES (
    p_workspace_id, p_title, p_description, p_category, p_likelihood, p_impact, p_treatment,
    p_mitigation_plan, p_owner_id, p_related_finding_id, auth.uid()
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'risk.registered', 'risk', v_id::text, 'risk', jsonb_build_object('title', p_title, 'category', p_category, 'inherent', p_likelihood * p_impact));
  RETURN v_id;
END$function$
