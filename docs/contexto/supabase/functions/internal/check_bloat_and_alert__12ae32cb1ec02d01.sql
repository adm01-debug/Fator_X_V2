CREATE OR REPLACE FUNCTION internal.check_bloat_and_alert()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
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
END $function$
