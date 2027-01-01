-- L09-052 e L09-007: as funcoes de prazo de titular (SAR) e de revisao de
-- tratamento existiam sem job em cron.job. So agendar nao bastava: as duas
-- gravavam em colunas que `alerts` nao tem (description, category, metadata) e
-- a de SAR convertia intervalo para inteiro. Medido em 27/12/2026.
--
-- A retencao (lgpd_apply_retention_policies) NAO e agendada: apaga dado e os
-- expurgos estao pausados por decisao do dono (20261225120000).

-- Volta: docs/db/voltas/20261228400700_lgpd_prazos_e_revisoes_agendados.sql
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
$function$;

CREATE OR REPLACE FUNCTION public.lgpd_send_review_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.alerts (workspace_id, title, message, severity, is_resolved)
  SELECT dpr.workspace_id,
         'LGPD: Revisão de tratamento pendente',
         format('Registro %s "%s" (categoria: %s, finalidade: %s, risco: %s) precisa ser revisado até %s.',
                dpr.id, dpr.data_type, dpr.data_category, dpr.processing_purpose,
                dpr.risk_level, dpr.next_review_due::date),
         CASE dpr.risk_level WHEN 'critical' THEN 'critical' WHEN 'high' THEN 'warning' ELSE 'info' END,
         false
    FROM public.data_processing_register AS dpr
   WHERE dpr.next_review_due > now()
     AND dpr.next_review_due <= now() + interval '7 days'
     AND EXISTS (SELECT 1 FROM public.lgpd_settings AS ls
                  WHERE ls.workspace_id = dpr.workspace_id AND ls.dpo_email IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.alerts AS a
                      WHERE a.title = 'LGPD: Revisão de tratamento pendente'
                        AND a.is_resolved = false
                        AND a.message LIKE '%' || dpr.id::text || '%');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.lgpd_check_sar_deadlines() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.lgpd_send_review_reminders() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('lgpd-sar-deadline-check', '11 */4 * * *', 'SELECT public.lgpd_check_sar_deadlines()');
    PERFORM cron.schedule('lgpd-review-reminders', '17 11 * * 1', 'SELECT public.lgpd_send_review_reminders()');
  END IF;
END $$;
