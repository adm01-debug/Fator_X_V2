CREATE OR REPLACE FUNCTION public.refresh_agent_daily_metrics()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY internal.agent_daily_metrics;
END;
$function$
