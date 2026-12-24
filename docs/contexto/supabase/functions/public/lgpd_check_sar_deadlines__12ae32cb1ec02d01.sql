CREATE OR REPLACE FUNCTION public.lgpd_check_sar_deadlines()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_sar RECORD;
    v_days_remaining INTEGER;
BEGIN
    FOR v_sar IN
        SELECT dsr.id, dsr.user_id, dsr.workspace_id, dsr.request_type,
               dsr.deadline_at, dsr.status
        FROM public.data_subject_requests dsr
        WHERE dsr.status = 'processing'
          AND dsr.deadline_at <= (now() + interval '2 days')
    LOOP
        v_days_remaining := (v_sar.deadline_at - now())::integer;

        INSERT INTO public.alerts (
            workspace_id, title, description, severity, category, is_resolved, metadata
        ) VALUES (
            v_sar.workspace_id,
            'LGPD SAR: prazo crítico',
            format(
                'Solicitação de direito do titular (tipo: %s) está com prazo de ' ||
                'resposta em %s dia(s). prazo final: %s',
                v_sar.request_type,
                v_days_remaining,
                v_sar.deadline_at::date
            ),
            CASE WHEN v_days_remaining <= 0 THEN 'critical' ELSE 'high' END,
            'lgpd',
            false,
            jsonb_build_object(
                'sar_id', v_sar.id,
                'user_id', v_sar.user_id,
                'request_type', v_sar.request_type,
                'deadline_at', v_sar.deadline_at
            )
        ) ON CONFLICT DO NOTHING;
    END LOOP;
END;
$function$
