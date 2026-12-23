CREATE OR REPLACE FUNCTION public.get_detector_slo_status()
 RETURNS TABLE(job_name text, schedule text, active boolean, last_run_at timestamp with time zone, last_status text, seconds_since_last_run bigint, slo_ok boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'cron', 'pg_catalog'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'admin only';
  END IF;

  RETURN QUERY
  WITH watched AS (
    SELECT * FROM (VALUES
      ('detect-health-trend-every-15min', 900),      -- SLO: 15min
      ('smoke-test-health-alerts-every-6h', 21600),  -- SLO: 6h
      ('smoke-test-wal-every-6h', 21600),
      ('smoke-test-conn-every-6h', 21600)
    ) AS t(name, slo_sec)
  ),
  latest AS (
    SELECT DISTINCT ON (jrd.jobid)
      jrd.jobid, jrd.start_time, jrd.status
    FROM cron.job_run_details jrd
    ORDER BY jrd.jobid, jrd.start_time DESC
  )
  SELECT
    w.name::text,
    coalesce(j.schedule, 'unscheduled')::text,
    coalesce(j.active, false),
    l.start_time,
    coalesce(l.status, 'unknown')::text,
    CASE WHEN l.start_time IS NULL THEN NULL
         ELSE extract(epoch FROM (now() - l.start_time))::bigint END,
    CASE
      WHEN j.jobid IS NULL OR NOT j.active THEN false
      WHEN l.start_time IS NULL THEN true  -- recém-criado, tolera
      ELSE extract(epoch FROM (now() - l.start_time)) < (w.slo_sec * 2)
    END
  FROM watched w
  LEFT JOIN cron.job j ON j.jobname = w.name
  LEFT JOIN latest l ON l.jobid = j.jobid
  ORDER BY w.name;
END;
$function$
