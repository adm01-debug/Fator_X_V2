CREATE OR REPLACE FUNCTION public.get_synthetic_summary(p_check_id uuid, p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total INTEGER := 0;
  v_success INTEGER := 0;
  v_uptime NUMERIC := 100;
  v_p50 INTEGER := 0;
  v_p95 INTEGER := 0;
  v_recent jsonb := '[]'::jsonb;
BEGIN
  -- Auth check via RLS-aware query
  IF NOT EXISTS (
    SELECT 1 FROM public.synthetic_checks c
    WHERE c.id = p_check_id
      AND c.workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE success),
    COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int,
    COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int
  INTO v_total, v_success, v_p50, v_p95
  FROM public.synthetic_results
  WHERE check_id = p_check_id
    AND ran_at >= now() - (p_window_hours || ' hours')::interval;

  IF v_total > 0 THEN
    v_uptime := ROUND((v_success::numeric / v_total) * 100, 2);
  END IF;

  -- Últimos 60 resultados (sparkline)
  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.ran_at), '[]'::jsonb)
  INTO v_recent
  FROM (
    SELECT ran_at, success, latency_ms
    FROM public.synthetic_results
    WHERE check_id = p_check_id
    ORDER BY ran_at DESC
    LIMIT 60
  ) r;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'total_runs', v_total,
    'success_count', v_success,
    'uptime_pct', v_uptime,
    'p50_latency_ms', v_p50,
    'p95_latency_ms', v_p95,
    'recent', v_recent
  );
END;
$function$
