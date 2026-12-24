CREATE OR REPLACE FUNCTION public.register_business_system(p_workspace_id uuid, p_name text, p_description text DEFAULT NULL::text, p_category bcp_category DEFAULT 'core'::bcp_category, p_criticality bcp_criticality DEFAULT 'tier_3'::bcp_criticality, p_rto_minutes integer DEFAULT 240, p_rpo_minutes integer DEFAULT 60, p_mtpd_hours integer DEFAULT 24, p_dependencies text[] DEFAULT '{}'::text[], p_owner_id uuid DEFAULT NULL::uuid, p_recovery_strategy text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID; v_days INTEGER;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  v_days := CASE p_criticality WHEN 'tier_1' THEN 90 WHEN 'tier_2' THEN 180 WHEN 'tier_3' THEN 365 ELSE 730 END;
  INSERT INTO public.business_systems (
    workspace_id, name, description, category, criticality, rto_minutes, rpo_minutes,
    mtpd_hours, dependencies, owner_id, recovery_strategy, next_test_due, created_by
  ) VALUES (
    p_workspace_id, p_name, p_description, p_category, p_criticality, p_rto_minutes, p_rpo_minutes,
    p_mtpd_hours, p_dependencies, p_owner_id, p_recovery_strategy,
    now() + (v_days || ' days')::INTERVAL, auth.uid()
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$
