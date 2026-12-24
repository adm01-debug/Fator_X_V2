CREATE OR REPLACE FUNCTION public.generate_postmortem_from_gameday(p_game_day_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_gd RECORD;
  v_sc RECORD;
  v_pm_id UUID;
  v_timeline JSONB;
  v_severity TEXT;
BEGIN
  SELECT * INTO v_gd FROM public.game_days WHERE id = p_game_day_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'game day not found'; END IF;

  IF NOT (v_gd.workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_sc FROM public.game_day_scorecards WHERE game_day_id = p_game_day_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'at', occurred_at, 'event', event_type, 'detail', description
  ) ORDER BY occurred_at), '[]'::jsonb) INTO v_timeline
  FROM public.game_day_events WHERE game_day_id = p_game_day_id;

  v_severity := CASE
    WHEN v_sc.score IS NULL OR v_sc.score >= 8 THEN 'SEV3'
    WHEN v_sc.score >= 5 THEN 'SEV2'
    ELSE 'SEV1'
  END;

  INSERT INTO public.postmortems(
    workspace_id, title, incident_source, source_id, severity, status,
    summary, timeline, author_id, contributing_factors, what_went_wrong
  ) VALUES (
    v_gd.workspace_id,
    'Game Day Postmortem: ' || v_gd.title,
    'game_day',
    p_game_day_id,
    v_severity,
    'draft',
    'Game day exercise. Scenario: ' || v_gd.scenario || '. MTTR: ' || COALESCE(v_sc.mttr_seconds::text, 'n/a') || 's, MTTD: ' || COALESCE(v_sc.mttd_seconds::text, 'n/a') || 's. Score: ' || COALESCE(v_sc.score::text, 'n/a') || '/10.',
    v_timeline,
    auth.uid(),
    COALESCE(v_sc.gaps_found, ARRAY[]::text[]),
    COALESCE(v_sc.gaps_found, ARRAY[]::text[])
  ) RETURNING id INTO v_pm_id;

  RETURN v_pm_id;
END;
$function$
