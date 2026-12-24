CREATE OR REPLACE FUNCTION internal.prune_wal_snapshots()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public'
AS $function$DELETE FROM internal.wal_snapshots WHERE captured_at < now() - INTERVAL '30 days';$function$
