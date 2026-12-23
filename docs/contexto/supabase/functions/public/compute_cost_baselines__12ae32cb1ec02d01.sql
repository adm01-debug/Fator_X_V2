CREATE OR REPLACE FUNCTION public.compute_cost_baselines()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_inserted INTEGER := 0;
  v_uid UUID := auth.uid();
BEGIN
  -- Workspace-level baselines
  INSERT INTO public.cost_baselines (workspace_id, scope, scope_id, hour_of_day, day_of_week, avg_cost_usd, stddev_cost_usd, sample_count, computed_at)
  SELECT
    a.workspace_id,
    'workspace',
    NULL,
    EXTRACT(HOUR FROM t.created_at)::int,
    EXTRACT(DOW FROM t.created_at)::int,
    COALESCE(AVG(hourly_cost), 0),
    COALESCE(STDDEV(hourly_cost), 0),
    COUNT(*),
    now()
  FROM (
    SELECT
      tt.agent_id,
      date_trunc('hour', tt.created_at) AS hour_bucket,
      tt.created_at,
      SUM(tt.cost_usd) AS hourly_cost
    FROM public.agent_traces tt
    WHERE tt.created_at >= now() - interval '14 days'
      AND tt.cost_usd IS NOT NULL
    GROUP BY tt.agent_id, date_trunc('hour', tt.created_at), tt.created_at
  ) t
  JOIN public.agents a ON a.id = t.agent_id
  WHERE a.workspace_id IS NOT NULL
    AND (v_uid IS NULL OR a.workspace_id IN (SELECT public.get_user_workspace_ids(v_uid)))
  GROUP BY a.workspace_id, EXTRACT(HOUR FROM t.created_at), EXTRACT(DOW FROM t.created_at)
  ON CONFLICT (workspace_id, scope, scope_id, hour_of_day, day_of_week)
  DO UPDATE SET
    avg_cost_usd = EXCLUDED.avg_cost_usd,
    stddev_cost_usd = EXCLUDED.stddev_cost_usd,
    sample_count = EXCLUDED.sample_count,
    computed_at = now();
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  -- Agent-level baselines
  INSERT INTO public.cost_baselines (workspace_id, scope, scope_id, hour_of_day, day_of_week, avg_cost_usd, stddev_cost_usd, sample_count, computed_at)
  SELECT
    a.workspace_id,
    'agent',
    a.id::text,
    EXTRACT(HOUR FROM t.created_at)::int,
    EXTRACT(DOW FROM t.created_at)::int,
    COALESCE(AVG(t.cost_usd), 0),
    COALESCE(STDDEV(t.cost_usd), 0),
    COUNT(*),
    now()
  FROM public.agent_traces t
  JOIN public.agents a ON a.id = t.agent_id
  WHERE t.created_at >= now() - interval '14 days'
    AND t.cost_usd IS NOT NULL
    AND a.workspace_id IS NOT NULL
    AND (v_uid IS NULL OR a.workspace_id IN (SELECT public.get_user_workspace_ids(v_uid)))
  GROUP BY a.workspace_id, a.id, EXTRACT(HOUR FROM t.created_at), EXTRACT(DOW FROM t.created_at)
  ON CONFLICT (workspace_id, scope, scope_id, hour_of_day, day_of_week)
  DO UPDATE SET
    avg_cost_usd = EXCLUDED.avg_cost_usd,
    stddev_cost_usd = EXCLUDED.stddev_cost_usd,
    sample_count = EXCLUDED.sample_count,
    computed_at = now();

  RETURN jsonb_build_object('status', 'ok', 'computed_at', now());
END;
$function$
