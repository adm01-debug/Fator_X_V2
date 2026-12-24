CREATE OR REPLACE FUNCTION public.run_purge_template_skill_links_monitored(_days integer DEFAULT 90)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  run_id uuid;
  started timestamptz := clock_timestamp();
  removidos integer := 0;
BEGIN
  INSERT INTO public.retention_job_runs (job_name, started_at, status)
  VALUES ('purge_template_skill_links', started, 'running')
  RETURNING id INTO run_id;

  BEGIN
    SELECT public.purge_removed_template_skill_links(_days) INTO removidos;

    UPDATE public.retention_job_runs
       SET finished_at = clock_timestamp(),
           duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - started)) * 1000)::int,
           partitions_dropped = removidos,
           details = jsonb_build_object('rows_deleted', removidos, 'days', _days),
           status = 'success'
     WHERE id = run_id;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.retention_job_runs
       SET finished_at = clock_timestamp(),
           duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - started)) * 1000)::int,
           status = 'failed',
           error_message = SQLERRM
     WHERE id = run_id;

    INSERT INTO public.security_alerts (severity, category, title, description, metadata)
    VALUES (
      'medium', 'retention_job',
      'Falha no expurgo de vínculos removidos (90d)',
      format('purge_removed_template_skill_links falhou: %s', SQLERRM),
      jsonb_build_object('run_id', run_id, 'days', _days)
    );
    RAISE;
  END;

  RETURN run_id;
END;
$function$
