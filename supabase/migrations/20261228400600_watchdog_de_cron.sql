-- L07-088: nenhum job avisava quando outro falhava. Em producao, ate
-- 27/12/2026, ia-creditos-eventos (328 falhas em 3 dias) e
-- auth-attempts-cleanup-daily falharam sem alarme. A cada 15 min, job ativo
-- cuja ultima execucao falhou abre um alerta (um por job, que o trigger de
-- security_alerts manda ao Slack); quando volta a passar, o alerta fecha.
-- Limite: job que so dispara pg_net conta como sucesso mesmo se o HTTP falhar.

-- Volta: docs/db/voltas/20261228400600_watchdog_de_cron.sql
CREATE OR REPLACE FUNCTION internal.verifica_falhas_de_cron()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public', 'pg_catalog'
AS $function$
DECLARE
  r record;
  v_novos integer := 0;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (j.jobid) j.jobname, d.status, d.return_message, d.start_time
      FROM cron.job AS j
      JOIN cron.job_run_details AS d ON d.jobid = j.jobid
     WHERE j.active
       AND d.status IN ('succeeded', 'failed')
       AND d.start_time > now() - interval '2 days'
     ORDER BY j.jobid, d.start_time DESC
  LOOP
    IF r.status = 'succeeded' THEN
      UPDATE public.security_alerts
         SET is_resolved = true, resolved_at = now(),
             metadata = COALESCE(metadata, '{}'::jsonb)
               || jsonb_build_object('auto_resolved_by', 'job_voltou_a_passar')
       WHERE category = 'cron_watchdog' AND is_resolved = false
         AND workspace_id IS NULL AND user_id IS NULL
         AND metadata->>'jobname' = r.jobname;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.security_alerts
       WHERE category = 'cron_watchdog' AND is_resolved = false
         -- alerta de membro de workspace nao silencia o do sistema
         AND workspace_id IS NULL AND user_id IS NULL
         AND metadata->>'jobname' = r.jobname
    ) THEN
      INSERT INTO public.security_alerts (severity, category, message, metadata)
      VALUES (
        'high', 'cron_watchdog',
        format('Job agendado %s falhou: %s', r.jobname, left(COALESCE(r.return_message, 'sem mensagem'), 300)),
        jsonb_build_object('jobname', r.jobname, 'failed_at', r.start_time));
      v_novos := v_novos + 1;
    END IF;
  END LOOP;
  RETURN v_novos;
END $function$;

REVOKE ALL ON FUNCTION internal.verifica_falhas_de_cron() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('watchdog-de-cron', '7,22,37,52 * * * *', 'SELECT internal.verifica_falhas_de_cron()');
  END IF;
END $$;
