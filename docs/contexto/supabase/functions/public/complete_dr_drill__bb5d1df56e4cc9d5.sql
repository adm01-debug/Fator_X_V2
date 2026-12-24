CREATE OR REPLACE FUNCTION public.complete_dr_drill(p_drill_id uuid, p_actual_rto_seconds integer, p_actual_rpo_seconds integer, p_success boolean, p_error_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_drill public.dr_drills%ROWTYPE;
  v_rto_ok BOOLEAN;
  v_rpo_ok BOOLEAN;
BEGIN
  SELECT * INTO v_drill FROM public.dr_drills WHERE id = p_drill_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'drill not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_drill.workspace_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_rto_ok := p_actual_rto_seconds <= v_drill.rto_target_seconds;
  v_rpo_ok := p_actual_rpo_seconds <= v_drill.rpo_target_seconds;

  UPDATE public.dr_drills
    SET status = CASE WHEN p_success THEN 'completed' ELSE 'failed' END,
        ended_at = now(),
        actual_rto_seconds = p_actual_rto_seconds,
        actual_rpo_seconds = p_actual_rpo_seconds,
        success = p_success,
        error_message = p_error_message
    WHERE id = p_drill_id;

  INSERT INTO public.dr_restore_logs(drill_id, step, status, ended_at, metadata)
  VALUES (p_drill_id, 'cleanup', 'succeeded', now(),
          jsonb_build_object('rto_ok', v_rto_ok, 'rpo_ok', v_rpo_ok,
                             'rto_target', v_drill.rto_target_seconds,
                             'rpo_target', v_drill.rpo_target_seconds,
                             'rto_actual', p_actual_rto_seconds,
                             'rpo_actual', p_actual_rpo_seconds));

  RETURN jsonb_build_object(
    'status', CASE WHEN p_success THEN 'completed' ELSE 'failed' END,
    'rto_ok', v_rto_ok,
    'rpo_ok', v_rpo_ok,
    'rto_actual', p_actual_rto_seconds,
    'rpo_actual', p_actual_rpo_seconds
  );
END;
$function$
