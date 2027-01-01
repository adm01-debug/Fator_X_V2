CREATE OR REPLACE FUNCTION internal.resolve_alertas_parados()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  v_total integer;
BEGIN
  UPDATE public.security_alerts
     SET is_resolved = true,
         resolved_at = now(),
         metadata = COALESCE(metadata, '{}'::jsonb)
           || jsonb_build_object('auto_resolved_by', 'sem_recorrencia_48h')
   WHERE is_resolved = false
     AND category IN ('database_health', 'db_bloat', 'performance.smoke_test')
     AND COALESCE(CASE WHEN pg_input_is_valid(metadata->>'last_seen_at', 'timestamptz')
                       THEN (metadata->>'last_seen_at')::timestamptz END,
                  created_at) < now() - interval '48 hours';
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END $function$
