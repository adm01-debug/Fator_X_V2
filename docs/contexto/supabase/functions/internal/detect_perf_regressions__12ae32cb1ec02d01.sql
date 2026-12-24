CREATE OR REPLACE FUNCTION internal.detect_perf_regressions()
 RETURNS TABLE(queryid bigint, query_sample text, baseline_mean_ms numeric, current_mean_ms numeric, slowdown_factor numeric, calls_delta bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'extensions'
AS $function$SELECT b.queryid, b.query_sample, ROUND(b.mean_exec_ms::numeric, 2), ROUND(s.mean_exec_time::numeric, 2), ROUND((s.mean_exec_time / NULLIF(b.mean_exec_ms, 0))::numeric, 2), (s.calls - b.calls) FROM internal.query_perf_baseline b JOIN extensions.pg_stat_statements s ON s.queryid = b.queryid WHERE s.mean_exec_time > b.mean_exec_ms * 2 AND s.mean_exec_time > 5 AND s.calls > b.calls + 10 ORDER BY 5 DESC LIMIT 50;$function$
