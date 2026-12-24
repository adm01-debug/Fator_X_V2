CREATE OR REPLACE FUNCTION public.run_prune_traces_retention_monitored(_days integer DEFAULT 90)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  run_id uuid;
  started timestamptz := clock_timestamp();
  dropped_rows jsonb := '[]'::jsonb;
  dropped_count int := 0;
BEGIN
  INSERT INTO public.retention_job_runs (job_name, started_at, status)
  VALUES ('prune_traces_retention', started, 'running')
  RETURNING id INTO run_id;

  BEGIN
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::jsonb), COUNT(*)::int
      INTO dropped_rows, dropped_count
    FROM public.prune_traces_retention(_days) t;

    UPDATE public.retention_job_runs
       SET finished_at = clock_timestamp(),
           duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - started)) * 1000)::int,
           partitions_dropped = dropped_count,
           details = dropped_rows,
           status = 'success'
     WHERE id = run_id;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.retention_job_runs
       SET finished_at = clock_timestamp(),
           duration_ms = (EXTRACT(EPOCH FROM (clock_timestamp() - started)) * 1000)::int,
           status = 'failed',
           error_message = SQLERRM
     WHERE id = run_id;

    INSERT INTO public.security_alerts (severity, category, message, metadata)
    VALUES (
      'high', 'retention_job',
      format('Falha na retenção de traces (90d): %s', SQLERRM),
      jsonb_build_object('run_id', run_id, 'days', _days)
    );
    RAISE;
  END;

  RETURN run_id;
END;
$function$
