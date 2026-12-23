CREATE OR REPLACE FUNCTION public.create_incident_run(p_playbook_id uuid, p_triggered_by text, p_trigger_event jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pb public.incident_playbooks%ROWTYPE;
  v_run_id UUID;
BEGIN
  SELECT * INTO v_pb FROM public.incident_playbooks WHERE id = p_playbook_id;
  IF NOT FOUND OR NOT v_pb.enabled THEN
    RETURN NULL;
  END IF;

  -- Cooldown check
  IF v_pb.last_triggered_at IS NOT NULL
     AND v_pb.last_triggered_at > now() - (v_pb.cooldown_minutes || ' minutes')::interval THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.incident_runs(playbook_id, workspace_id, triggered_by, trigger_event, triggered_by_user)
  VALUES (p_playbook_id, v_pb.workspace_id, p_triggered_by, p_trigger_event, auth.uid())
  RETURNING id INTO v_run_id;

  UPDATE public.incident_playbooks
    SET last_triggered_at = now(), run_count = run_count + 1
    WHERE id = p_playbook_id;

  RETURN v_run_id;
END;
$function$
