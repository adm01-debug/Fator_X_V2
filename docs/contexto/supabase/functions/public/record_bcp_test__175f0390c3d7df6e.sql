CREATE OR REPLACE FUNCTION public.record_bcp_test(p_system_id uuid, p_test_type bcp_test_type, p_scenario text, p_actual_rto_minutes integer DEFAULT NULL::integer, p_actual_rpo_minutes integer DEFAULT NULL::integer, p_success boolean DEFAULT true, p_gaps text[] DEFAULT '{}'::text[], p_action_items text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID; v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.business_systems WHERE id = p_system_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'system not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.bcp_test_runs (
    system_id, test_type, executed_by, scenario, actual_rto_minutes,
    actual_rpo_minutes, success, gaps, action_items, notes
  ) VALUES (
    p_system_id, p_test_type, auth.uid(), p_scenario, p_actual_rto_minutes,
    p_actual_rpo_minutes, p_success, p_gaps, p_action_items, p_notes
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$
