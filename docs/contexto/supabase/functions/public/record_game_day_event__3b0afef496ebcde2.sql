CREATE OR REPLACE FUNCTION public.record_game_day_event(p_game_day_id uuid, p_event_type text, p_description text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_game_day public.game_days%ROWTYPE;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_game_day FROM public.game_days WHERE id = p_game_day_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'game day not found'; END IF;
  IF v_game_day.status IS DISTINCT FROM 'running' THEN
    RAISE EXCEPTION 'game day is not running';
  END IF;
  IF v_game_day.facilitator_id IS DISTINCT FROM auth.uid()
     AND NOT (auth.uid() = ANY(v_game_day.participants))
     AND NOT public.is_workspace_admin(auth.uid(), v_game_day.workspace_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.game_day_events(game_day_id, event_type, actor_id, description, metadata)
  VALUES (p_game_day_id, p_event_type, auth.uid(), p_description, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$
