CREATE OR REPLACE FUNCTION internal.sample_rollback_stats()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  v_commit BIGINT; v_rollback BIGINT; v_deadlocks BIGINT;
  v_prev_rollback BIGINT; v_prev_time TIMESTAMPTZ;
  v_delta BIGINT; v_minutes NUMERIC; v_rate NUMERIC;
BEGIN
  SELECT xact_commit, xact_rollback, deadlocks INTO v_commit, v_rollback, v_deadlocks
  FROM pg_stat_database WHERE datname = current_database();

  INSERT INTO internal.rollback_snapshots (xact_commit, xact_rollback, deadlocks)
  VALUES (v_commit, v_rollback, v_deadlocks);

  SELECT xact_rollback, captured_at INTO v_prev_rollback, v_prev_time
  FROM internal.rollback_snapshots
  WHERE captured_at < now() - INTERVAL '30 seconds'
  ORDER BY captured_at DESC LIMIT 1;

  IF v_prev_rollback IS NOT NULL THEN
    v_delta := v_rollback - v_prev_rollback;
    v_minutes := GREATEST(EXTRACT(EPOCH FROM (now() - v_prev_time)) / 60.0, 0.01);
    v_rate := v_delta / v_minutes;
    IF v_rate > 10 THEN
      INSERT INTO public.security_alerts (severity, category, message, metadata)
      VALUES (
        CASE WHEN v_rate > 50 THEN 'critical' WHEN v_rate > 25 THEN 'high' ELSE 'medium' END,
        'database_health',
        format('Taxa de rollbacks: %s/min (delta %s em %s min)', round(v_rate, 2), v_delta, round(v_minutes, 2)),
        jsonb_build_object('rate_per_min', v_rate, 'delta', v_delta, 'window_minutes', v_minutes)
      );
    END IF;
  END IF;

  DELETE FROM internal.rollback_snapshots WHERE captured_at < now() - INTERVAL '7 days';
END $function$
