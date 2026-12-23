CREATE OR REPLACE FUNCTION public.start_game_day(p_game_day_id uuid, p_inject_chaos boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  gd public.game_days%ROWTYPE;
  v_chaos_id uuid;
  v_target text;
  v_fault text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO gd FROM public.game_days WHERE id = p_game_day_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'game day not found'; END IF;
  IF gd.facilitator_id IS DISTINCT FROM auth.uid()
     AND NOT public.is_workspace_admin(auth.uid(), gd.workspace_id) THEN
    RAISE EXCEPTION 'forbidden: only facilitator or admin can start' USING ERRCODE = '42501';
  END IF;
  IF gd.status IS DISTINCT FROM 'scheduled' THEN
    RAISE EXCEPTION 'game day is not in scheduled state';
  END IF;

  UPDATE public.game_days
    SET status = 'running', started_at = now()
    WHERE id = p_game_day_id;

  IF p_inject_chaos THEN
    v_target := CASE gd.scenario
      WHEN 'provider_outage' THEN 'llm-gateway'
      WHEN 'db_slowdown' THEN 'agent-workflow-runner'
      ELSE 'llm-gateway'
    END;
    v_fault := CASE gd.scenario
      WHEN 'provider_outage' THEN 'error_500'
      WHEN 'db_slowdown' THEN 'latency'
      WHEN 'auth_failure' THEN 'error_429'
      ELSE 'error_500'
    END;
    INSERT INTO public.chaos_experiments
      (workspace_id, name, target, fault_type, probability, latency_ms, expires_at, enabled, created_by)
    VALUES
      (gd.workspace_id, 'Game Day: ' || gd.title, v_target, v_fault, 0.5, 2000,
       now() + interval '2 hours', true, auth.uid())
    RETURNING id INTO v_chaos_id;
    UPDATE public.game_days SET chaos_experiment_id = v_chaos_id WHERE id = p_game_day_id;
  END IF;

  INSERT INTO public.game_day_events(game_day_id, event_type, actor_id, description, metadata)
  VALUES (p_game_day_id, 'fault_injected', auth.uid(),
          'Game day started - scenario: ' || gd.scenario,
          jsonb_build_object('chaos_experiment_id', v_chaos_id, 'auto_injected', p_inject_chaos));

  RETURN jsonb_build_object('status', 'running', 'started_at', now(), 'chaos_experiment_id', v_chaos_id);
END;
$function$
