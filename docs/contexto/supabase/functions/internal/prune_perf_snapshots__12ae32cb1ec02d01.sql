CREATE OR REPLACE FUNCTION internal.prune_perf_snapshots()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'internal', 'pg_catalog'
AS $function$DELETE FROM internal.index_usage_snapshots WHERE captured_at < now() - interval '90 days'; DELETE FROM internal.query_stats_snapshots WHERE captured_at < now() - interval '90 days'; DELETE FROM internal.table_activity_snapshots WHERE captured_at < now() - interval '90 days';$function$
