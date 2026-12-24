CREATE OR REPLACE FUNCTION public.get_edge_slo_summary(p_window_hours integer DEFAULT 24)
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
  v_por_funcao jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE NOT ok)
  INTO v_total, v_falhas
  FROM public.edge_invocations
  WHERE user_id = v_user_id
    AND created_at >= v_since;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.invocacoes DESC), '[]'::jsonb)
  INTO v_por_funcao
  FROM (
    SELECT
      function_name,
      COUNT(*) AS invocacoes,
      COUNT(*) FILTER (WHERE NOT ok) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE NOT ok))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_ms,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_ms,
      COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p99_ms,
      MAX(created_at) AS ultima_invocacao
    FROM public.edge_invocations
    WHERE user_id = v_user_id
      AND created_at >= v_since
    GROUP BY function_name
  ) f;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'invocacoes', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_funcao', v_por_funcao,
    'disponivel', v_total > 0
  );
END;
$function$
