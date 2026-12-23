CREATE OR REPLACE FUNCTION internal.purge_telemetry()
 RETURNS TABLE(table_name text, deleted_rows integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.webhook_delivery_logs WHERE created_at < now() - interval '30 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  table_name := 'webhook_delivery_logs'; deleted_rows := v_count; RETURN NEXT;

  -- 90 dias: payload cru de webhook pode conter PII e só tem valor de
  -- investigação/replay recente. Mesmo prazo de `agent_traces`.
  DELETE FROM public.webhook_events WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  table_name := 'webhook_events'; deleted_rows := v_count; RETURN NEXT;

  -- 180 dias: eventos de seguranca sustentam investigação retroativa, então
  -- ficam mais que telemetria comum - mas não indefinidamente.
  DELETE FROM public.security_events WHERE created_at < now() - interval '180 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  table_name := 'security_events'; deleted_rows := v_count; RETURN NEXT;

  DELETE FROM public.cron_schedule_executions WHERE created_at < now() - interval '30 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  table_name := 'cron_schedule_executions'; deleted_rows := v_count; RETURN NEXT;

  -- Prazos escalonados por quanto tempo o registro ainda tem valor:
  --  completed   -> só volume, descarta cedo.
  --  failed      -> janela de investigação/retry.
  --  dead_letter -> evidencia de incidente, guarda muito mais.
  -- pending/processing NUNCA são apagados: item antigo nesses estados é
  -- sintoma de worker travado, e apagá-lo esconderia o incidente.
  DELETE FROM public.queue_items
   WHERE (status = 'completed'   AND created_at < now() - interval '7 days')
      OR (status = 'failed'      AND created_at < now() - interval '30 days')
      OR (status = 'dead_letter' AND created_at < now() - interval '90 days');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  table_name := 'queue_items'; deleted_rows := v_count; RETURN NEXT;
END;
$function$
