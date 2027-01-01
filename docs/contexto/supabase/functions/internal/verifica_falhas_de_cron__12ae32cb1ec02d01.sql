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
END $function$
