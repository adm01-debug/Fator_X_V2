CREATE OR REPLACE FUNCTION public.get_db_health_timeseries(_hours integer DEFAULT 24)
 RETURNS TABLE(captured_at timestamp with time zone, wal_bytes bigint, connections_used integer, connections_max integer, connections_pct numeric, long_running_count integer, top_slow_mean_ms numeric, top_slow_preview text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'internal', 'pg_catalog'
AS $function$BEGIN IF NOT public.is_workspace_admin(auth.uid()) THEN RAISE EXCEPTION 'permission denied' USING ERRCODE = '42501'; END IF; RETURN QUERY SELECT s.captured_at, s.wal_bytes, s.connections_used, s.connections_max, s.connections_pct, s.long_running_count, s.top_slow_mean_ms, s.top_slow_preview FROM internal.db_health_samples s WHERE s.captured_at >= now() - make_interval(hours => GREATEST(1, LEAST(_hours, 168))) ORDER BY s.captured_at ASC LIMIT 2016; END;$function$
