CREATE OR REPLACE FUNCTION public.handle_bcp_test_run()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_crit public.bcp_criticality; v_days INTEGER;
BEGIN
  SELECT criticality INTO v_crit FROM public.business_systems WHERE id = NEW.system_id;
  v_days := CASE v_crit WHEN 'tier_1' THEN 90 WHEN 'tier_2' THEN 180 WHEN 'tier_3' THEN 365 ELSE 730 END;
  UPDATE public.business_systems
    SET last_tested_at = NEW.executed_at,
        next_test_due = NEW.executed_at + (v_days || ' days')::INTERVAL,
        updated_at = now()
    WHERE id = NEW.system_id;
  RETURN NEW;
END;
$function$
