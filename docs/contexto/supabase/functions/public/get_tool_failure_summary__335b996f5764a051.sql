CREATE OR REPLACE FUNCTION public.get_tool_failure_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_ferramenta jsonb := '[]'::jsonb;
  v_series jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE tool_success IS FALSE)
  INTO v_total, v_falhas
  FROM public.agent_traces
  WHERE user_id = v_user_id
    AND created_at >= v_since
    AND tool_name IS NOT NULL;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.chamadas DESC), '[]'::jsonb)
  INTO v_por_ferramenta
  FROM (
    SELECT
      tool_name,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE tool_success IS FALSE))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY tool_latency_ms), 0)::int AS p95_ms
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY tool_name
  ) f;

  SELECT COALESCE(jsonb_agg(row_to_json(h) ORDER BY h.bucket_hour), '[]'::jsonb)
  INTO v_series
  FROM (
    SELECT
      date_trunc('hour', created_at) AS bucket_hour,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY 1
  ) h;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'chamadas', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_ferramenta', v_por_ferramenta,
    'timeseries', v_series,
    'disponivel', v_total > 0
  );
END;
$function$
