CREATE OR REPLACE FUNCTION internal.check_partition_automation_and_alert()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$
DECLARE
  v_failed jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('teste', t.test_name, 'detalhe', t.details))
    INTO v_failed
    FROM internal.test_partition_automation() AS t
   WHERE t.passed IS NOT TRUE;

  IF v_failed IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.security_alerts (severity, category, message, metadata)
  VALUES ('high', 'partition_automation_failure',
          format('Automacao de particoes falhou em %s teste(s)', jsonb_array_length(v_failed)),
          jsonb_build_object('falhas', v_failed));
  RETURN jsonb_array_length(v_failed);
END;
$function$
