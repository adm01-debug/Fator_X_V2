CREATE OR REPLACE FUNCTION internal.prune_db_health_samples()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'internal', 'pg_catalog'
AS $function$DELETE FROM internal.db_health_samples WHERE captured_at < now() - interval '30 days';$function$
