CREATE OR REPLACE FUNCTION public.detect_slow_queries_and_alert()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_count integer := 0;
  r record;
BEGIN
  FOR r IN
    SELECT
      substring(query, 1, 200) AS query_preview,
      calls,
      round(mean_exec_time::numeric, 2) AS mean_ms,
      round(total_exec_time::numeric / 1000, 2) AS total_sec
    FROM extensions.pg_stat_statements
    WHERE calls >= 5
      AND mean_exec_time > 5000  -- > 5s
      AND query NOT ILIKE '%pg_stat_statements%'
      AND query NOT ILIKE '%pg_stat_activity%'
    ORDER BY mean_exec_time DESC
    LIMIT 10
  LOOP
    -- Deduplica: só cria se não houver alerta ativo do mesmo preview nas últimas 24h
    IF NOT EXISTS (
      SELECT 1 FROM public.security_alerts
      WHERE category = 'performance.slow_query'
        AND is_resolved = false
        AND metadata->>'query_preview' = r.query_preview
        AND created_at > now() - interval '24 hours'
    ) THEN
      INSERT INTO public.security_alerts (severity, category, message, metadata)
      VALUES (
        CASE WHEN r.mean_ms > 10000 THEN 'critical' ELSE 'high' END,
        'performance.slow_query',
        format('Consulta lenta detectada: %s ms/call (%s chamadas)', r.mean_ms, r.calls),
        jsonb_build_object(
          'query_preview', r.query_preview,
          'mean_ms', r.mean_ms,
          'calls', r.calls,
          'total_sec', r.total_sec,
          'detected_at', now()
        )
      );
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$function$
