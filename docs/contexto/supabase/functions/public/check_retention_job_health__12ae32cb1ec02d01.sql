CREATE OR REPLACE FUNCTION public.check_retention_job_health()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  last_success timestamptz;
  last_run public.retention_job_runs%ROWTYPE;
BEGIN
  SELECT MAX(finished_at) INTO last_success
    FROM public.retention_job_runs
   WHERE job_name = 'prune_traces_retention'
     AND status = 'success';

  SELECT * INTO last_run
    FROM public.retention_job_runs
   WHERE job_name = 'prune_traces_retention'
   ORDER BY started_at DESC
   LIMIT 1;

  IF last_success IS NULL OR last_success < now() - interval '26 hours' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.security_alerts
       WHERE category = 'retention_job_watchdog'
         AND created_at > now() - interval '1 hour'
    ) THEN
      INSERT INTO public.security_alerts (severity, category, message, metadata)
      VALUES (
        'high', 'retention_job_watchdog',
        format('Retenção de traces atrasada (>26h sem sucesso). Última execução: %s. Último status: %s.',
               COALESCE(last_success::text, 'nunca'),
               COALESCE(last_run.status, 'nenhum')),
        jsonb_build_object(
          'last_success', last_success,
          'last_run_id', last_run.id,
          'last_run_status', last_run.status,
          'last_run_error', last_run.error_message
        )
      );
    END IF;
  END IF;
END;
$function$
