CREATE OR REPLACE FUNCTION internal.sample_wal_stats()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  v_current_lsn pg_lsn; v_current_bytes BIGINT; v_last RECORD;
  v_delta_bytes BIGINT; v_delta_seconds NUMERIC;
  v_bytes_per_min NUMERIC; v_severity TEXT;
BEGIN
  v_current_lsn := pg_current_wal_lsn();
  v_current_bytes := (v_current_lsn - '0/0'::pg_lsn);

  SELECT captured_at, wal_bytes_total INTO v_last
  FROM internal.wal_snapshots ORDER BY captured_at DESC LIMIT 1;

  IF v_last.captured_at IS NULL THEN
    INSERT INTO internal.wal_snapshots (wal_lsn, wal_bytes_total)
    VALUES (v_current_lsn, v_current_bytes);
    RETURN;
  END IF;

  v_delta_bytes := v_current_bytes - v_last.wal_bytes_total;
  v_delta_seconds := EXTRACT(EPOCH FROM (now() - v_last.captured_at));

  INSERT INTO internal.wal_snapshots (wal_lsn, wal_bytes_total, bytes_since_last, seconds_since_last)
  VALUES (v_current_lsn, v_current_bytes, v_delta_bytes, v_delta_seconds);

  IF v_delta_seconds > 0 THEN
    v_bytes_per_min := (v_delta_bytes::numeric / v_delta_seconds) * 60;
    v_severity := CASE
      WHEN v_bytes_per_min > 500 * 1024 * 1024 THEN 'critical'
      WHEN v_bytes_per_min > 200 * 1024 * 1024 THEN 'high'
      WHEN v_bytes_per_min > 50 * 1024 * 1024 THEN 'medium'
      ELSE NULL END;
    IF v_severity IS NOT NULL THEN
      INSERT INTO public.security_alerts (severity, category, message, metadata, is_resolved)
      VALUES (
        v_severity,
        'database_health',
        format('Geracao de WAL em %s MB/min excede limite %s.', round(v_bytes_per_min / (1024 * 1024), 2), v_severity),
        jsonb_build_object(
          'bytes_per_min', v_bytes_per_min, 'delta_bytes', v_delta_bytes,
          'delta_seconds', v_delta_seconds, 'current_lsn', v_current_lsn::text
        ),
        false
      );
    END IF;
  END IF;
END $function$
