CREATE OR REPLACE FUNCTION public.lgpd_check_sar_deadlines()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sar RECORD;
  v_dias INTEGER;
  v_severidade TEXT;
BEGIN
  FOR v_sar IN
    SELECT dsr.id, dsr.workspace_id, dsr.request_type, dsr.deadline_at
      FROM public.data_subject_requests AS dsr
     WHERE dsr.status IN ('received', 'processing')
       AND dsr.deadline_at <= now() + interval '2 days'
  LOOP
    v_dias := ceil(extract(epoch FROM (v_sar.deadline_at - now())) / 86400);
    v_severidade := CASE WHEN v_dias <= 0 THEN 'critical' ELSE 'warning' END;

    INSERT INTO public.alerts (workspace_id, title, message, severity, is_resolved)
    SELECT v_sar.workspace_id,
           'LGPD SAR: prazo crítico',
           format('Solicitação %s (tipo: %s): %s dia(s) para o prazo final de %s.',
                  v_sar.id, v_sar.request_type, v_dias, v_sar.deadline_at::date),
           v_severidade,
           false
     WHERE NOT EXISTS (
       SELECT 1 FROM public.alerts AS a
        WHERE a.title = 'LGPD SAR: prazo crítico'
          AND a.is_resolved = false
          AND a.severity = v_severidade
          AND a.message LIKE '%' || v_sar.id::text || '%');
  END LOOP;
END;
$function$
