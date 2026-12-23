CREATE OR REPLACE FUNCTION internal.set_perf_baseline()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'extensions'
AS $function$DECLARE v_count INTEGER; BEGIN TRUNCATE internal.query_perf_baseline; INSERT INTO internal.query_perf_baseline (queryid, query_sample, calls, total_exec_ms, mean_exec_ms, stddev_exec_ms, rows_returned) SELECT s.queryid, LEFT(s.query, 500), s.calls, s.total_exec_time, s.mean_exec_time, s.stddev_exec_time, s.rows FROM extensions.pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE d.datname = current_database() AND s.query NOT ILIKE '%pg_stat_statements%' AND s.query NOT ILIKE '%internal.%' AND s.calls >= 10 ORDER BY s.total_exec_time DESC LIMIT 200; GET DIAGNOSTICS v_count = ROW_COUNT; RETURN v_count; END$function$
