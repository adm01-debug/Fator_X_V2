CREATE OR REPLACE FUNCTION public.cleanup_rate_limit_entries()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_deleted INT;
  v_cutoff BIGINT;
BEGIN
  v_cutoff := (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT - 600000;
  DELETE FROM rate_limit_entries WHERE timestamp_ms < v_cutoff;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$function$
