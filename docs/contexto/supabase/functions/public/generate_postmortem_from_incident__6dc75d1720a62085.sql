CREATE OR REPLACE FUNCTION public.generate_postmortem_from_incident(p_incident_run_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_run RECORD;
  v_pb RECORD;
  v_pm_id UUID;
  v_timeline JSONB;
  v_severity TEXT;
  v_duration_seconds INTEGER;
BEGIN
  SELECT ir.*, ip.name AS pb_name, ip.trigger_type, ip.actions
    INTO v_run
    FROM public.incident_runs ir
    JOIN public.incident_playbooks ip ON ip.id = ir.playbook_id
    WHERE ir.id = p_incident_run_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'incident run not found'; END IF;

  IF NOT (v_run.workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  v_duration_seconds := COALESCE(EXTRACT(EPOCH FROM (v_run.ended_at - v_run.started_at))::int, 0);
  v_severity := CASE
    WHEN v_run.status = 'failed' THEN 'SEV1'
    WHEN v_run.status = 'partial' THEN 'SEV2'
    ELSE 'SEV3'
  END;

  v_timeline := jsonb_build_array(
    jsonb_build_object('at', v_run.started_at, 'event', 'Incident detected', 'detail', 'Trigger: ' || v_run.triggered_by),
    jsonb_build_object('at', v_run.started_at, 'event', 'Playbook executed', 'detail', v_run.pb_name),
    jsonb_build_object('at', COALESCE(v_run.ended_at, now()), 'event', 'Resolution', 'detail', 'Status: ' || v_run.status)
  );

  INSERT INTO public.postmortems(
    workspace_id, title, incident_source, source_id, severity, status,
    summary, timeline, author_id, contributing_factors
  ) VALUES (
    v_run.workspace_id,
    'Postmortem: ' || v_run.pb_name || ' (' || to_char(v_run.started_at, 'YYYY-MM-DD HH24:MI') || ')',
    'incident_run',
    p_incident_run_id,
    v_severity,
    'draft',
    'Auto-generated from incident run. Duration: ' || v_duration_seconds || 's. Status: ' || v_run.status || '.',
    v_timeline,
    auth.uid(),
    ARRAY['Trigger: ' || v_run.triggered_by]
  ) RETURNING id INTO v_pm_id;

  RETURN v_pm_id;
END;
$function$
