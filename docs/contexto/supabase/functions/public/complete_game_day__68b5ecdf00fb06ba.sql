CREATE OR REPLACE FUNCTION public.complete_game_day(p_game_day_id uuid, p_runbook_followed boolean DEFAULT true, p_gaps_found text[] DEFAULT '{}'::text[], p_score integer DEFAULT NULL::integer, p_retrospective text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  gd public.game_days%ROWTYPE;
  v_fault_at timestamptz;
  v_detect_at timestamptz;
  v_resolved_at timestamptz;
  v_mttr integer;
  v_mttd integer;
  v_scorecard_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO gd FROM public.game_days WHERE id = p_game_day_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'game day not found'; END IF;
  IF gd.facilitator_id IS DISTINCT FROM auth.uid()
     AND NOT public.is_workspace_admin(auth.uid(), gd.workspace_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF gd.status IS DISTINCT FROM 'running' THEN
    RAISE EXCEPTION 'game day is not running';
  END IF;

  SELECT MIN(occurred_at) INTO v_fault_at
    FROM public.game_day_events WHERE game_day_id = p_game_day_id AND event_type = 'fault_injected';
  SELECT MIN(occurred_at) INTO v_detect_at
    FROM public.game_day_events WHERE game_day_id = p_game_day_id AND event_type = 'detection';
  SELECT MAX(occurred_at) INTO v_resolved_at
    FROM public.game_day_events WHERE game_day_id = p_game_day_id AND event_type = 'resolution';

  IF v_fault_at IS NOT NULL AND v_resolved_at IS NOT NULL THEN
    v_mttr := EXTRACT(EPOCH FROM (v_resolved_at - v_fault_at))::integer;
  END IF;
  IF v_fault_at IS NOT NULL AND v_detect_at IS NOT NULL THEN
    v_mttd := EXTRACT(EPOCH FROM (v_detect_at - v_fault_at))::integer;
  END IF;

  UPDATE public.game_days SET status = 'completed', ended_at = now() WHERE id = p_game_day_id;
  IF gd.chaos_experiment_id IS NOT NULL THEN
    UPDATE public.chaos_experiments SET enabled = false WHERE id = gd.chaos_experiment_id;
  END IF;

  INSERT INTO public.game_day_scorecards
    (game_day_id, mttr_seconds, mttd_seconds, runbook_followed, gaps_found, score, retrospective_notes, created_by)
  VALUES
    (p_game_day_id, v_mttr, v_mttd, p_runbook_followed, p_gaps_found, p_score, p_retrospective, auth.uid())
  RETURNING id INTO v_scorecard_id;

  RETURN jsonb_build_object('scorecard_id', v_scorecard_id, 'mttr_seconds', v_mttr,
                            'mttd_seconds', v_mttd, 'status', 'completed');
END;
$function$
