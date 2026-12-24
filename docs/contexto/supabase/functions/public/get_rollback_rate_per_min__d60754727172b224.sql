CREATE OR REPLACE FUNCTION public.get_rollback_rate_per_min(window_minutes integer DEFAULT 60)
 RETURNS TABLE(window_start timestamp with time zone, window_end timestamp with time zone, rollback_delta bigint, minutes numeric, rate_per_min numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'internal', 'pg_catalog'
AS $function$
BEGIN
  RETURN QUERY
  WITH bounds AS (
    SELECT
      (SELECT MIN(captured_at) FROM internal.rollback_snapshots
        WHERE captured_at >= now() - (window_minutes || ' minutes')::INTERVAL) AS ws,
      (SELECT MAX(captured_at) FROM internal.rollback_snapshots) AS we
  ),
  vals AS (
    SELECT
      (SELECT xact_rollback FROM internal.rollback_snapshots
        WHERE captured_at = (SELECT ws FROM bounds)) AS r_start,
      (SELECT xact_rollback FROM internal.rollback_snapshots
        WHERE captured_at = (SELECT we FROM bounds)) AS r_end,
      (SELECT ws FROM bounds) AS ws,
      (SELECT we FROM bounds) AS we
  )
  SELECT
    v.ws,
    v.we,
    COALESCE(v.r_end - v.r_start, 0)::BIGINT,
    GREATEST(EXTRACT(EPOCH FROM (v.we - v.ws)) / 60.0, 0.01)::NUMERIC,
    (COALESCE(v.r_end - v.r_start, 0) / GREATEST(EXTRACT(EPOCH FROM (v.we - v.ws)) / 60.0, 0.01))::NUMERIC
  FROM vals v
  WHERE v.ws IS NOT NULL AND v.we IS NOT NULL;
END;
$function$
