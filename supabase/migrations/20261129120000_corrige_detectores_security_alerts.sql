-- Corrige os detectores internos que gravavam em security_alerts com
-- colunas inexistentes (title/description/resolved) e severidades recusadas
-- pelo CHECK (warning/info). Os alarmes de bloat, WAL e rollback nunca
-- chegavam ao painel: sample-rollback-stats falhava a cada minuto.

-- 1) Alinha o CHECK de severidade ao vocabulario usado pelos detectores e telas.
ALTER TABLE public.security_alerts DROP CONSTRAINT IF EXISTS security_alerts_severity_check;
ALTER TABLE public.security_alerts
  ADD CONSTRAINT security_alerts_severity_check
  CHECK (severity = ANY (ARRAY['info','low','warning','medium','high','critical']));

-- 2) check_bloat_and_alert: usa as colunas reais (message, metadata).
CREATE OR REPLACE FUNCTION internal.check_bloat_and_alert() RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = internal, public, pg_catalog AS $$
DECLARE r RECORD; v_alerts INTEGER := 0;
BEGIN
  FOR r IN SELECT * FROM internal.write_amplification_report WHERE status IN ('BLOAT WARNING', 'INDEX-HEAVY')
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.security_alerts
      WHERE category = 'db_bloat'
        AND metadata->>'relname' = r.relname
        AND is_resolved = false
        AND created_at > now() - interval '24 hours'
    ) THEN
      INSERT INTO public.security_alerts (severity, category, message, metadata)
      VALUES (
        CASE WHEN r.status = 'BLOAT WARNING' THEN 'warning' ELSE 'info' END,
        'db_bloat',
        format('Tabela %s: %s (dead_ratio=%s, index/table=%s)', r.relname, r.status, r.dead_ratio, r.index_to_table_ratio),
        jsonb_build_object(
          'relname', r.relname, 'status', r.status, 'dead_ratio', r.dead_ratio,
          'index_to_table_ratio', r.index_to_table_ratio, 'writes_last_24h', r.writes_last_24h,
          'indexes_size', r.indexes_size, 'table_size', r.table_size
        )
      );
      v_alerts := v_alerts + 1;
    END IF;
  END LOOP;
  RETURN v_alerts;
END $$;

-- 3) sample_rollback_stats: title/description -> message; remove ON CONFLICT
--    invalido (nao existe indice unico correspondente).
CREATE OR REPLACE FUNCTION internal.sample_rollback_stats() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = internal, public, pg_catalog AS $$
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
END $$;

-- 4) sample_wal_stats: title/description/resolved -> message.
CREATE OR REPLACE FUNCTION internal.sample_wal_stats() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = internal, public, pg_catalog AS $$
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
END $$;

REVOKE ALL ON FUNCTION internal.check_bloat_and_alert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.sample_rollback_stats() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.sample_wal_stats() FROM PUBLIC, anon, authenticated;