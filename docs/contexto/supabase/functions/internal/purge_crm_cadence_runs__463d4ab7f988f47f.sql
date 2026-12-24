CREATE OR REPLACE FUNCTION internal.purge_crm_cadence_runs(_days integer DEFAULT 90)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$DECLARE v_count integer; BEGIN DELETE FROM public.crm_cadence_runs WHERE created_at < now() - make_interval(days => GREATEST(_days, 1)); GET DIAGNOSTICS v_count = ROW_COUNT; RETURN v_count; END;$function$
