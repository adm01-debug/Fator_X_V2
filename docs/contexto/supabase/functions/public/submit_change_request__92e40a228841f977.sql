CREATE OR REPLACE FUNCTION public.submit_change_request(p_workspace_id uuid, p_title text, p_description text, p_change_type change_type, p_risk_level change_risk_level, p_affected_systems text[], p_scheduled_for timestamp with time zone, p_rollback_plan text, p_validation_steps text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id UUID;
BEGIN
  IF p_workspace_id NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;

  INSERT INTO public.change_requests (
    workspace_id, title, description, change_type, risk_level,
    affected_systems, requested_by, status, scheduled_for,
    rollback_plan, validation_steps
  ) VALUES (
    p_workspace_id, p_title, p_description, p_change_type, p_risk_level,
    COALESCE(p_affected_systems, '{}'), auth.uid(), 'pending_approval', p_scheduled_for,
    p_rollback_plan, p_validation_steps
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$
