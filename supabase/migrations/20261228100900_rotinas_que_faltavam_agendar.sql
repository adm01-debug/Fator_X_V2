-- L07-111, L08-113 e L02-089: funcoes prontas que nenhum job chamava.
-- `cron.schedule` por nome e idempotente (atualiza o job existente).

-- L02-089: `test_partition_automation` devolve linhas; sem quem as leia, uma
-- falha passaria em silencio. Vira alerta.
CREATE OR REPLACE FUNCTION internal.check_partition_automation_and_alert()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal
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
$function$;

REVOKE ALL ON FUNCTION internal.check_partition_automation_and_alert() FROM PUBLIC;

DO $$
BEGIN
  IF to_regnamespace('cron') IS NULL THEN
    RAISE NOTICE 'pg_cron ausente: jobs nao agendados';
    RETURN;
  END IF;

  PERFORM cron.schedule('detect-slow-queries-every-15min', '9,24,39,54 * * * *',
    'SELECT public.detect_slow_queries_and_alert();');
  -- O detector usa a media acumulada: sem reset semanal, uma consulta lenta
  -- antiga voltaria a alertar para sempre. Roda depois do snapshot diario.
  PERFORM cron.schedule('reset-pg-stat-statements-weekly', '5 4 * * 0',
    'SELECT extensions.pg_stat_statements_reset();');
  PERFORM cron.schedule('refresh-secrets-status-daily', '25 5 * * *',
    'SELECT public.refresh_secrets_status();');
  PERFORM cron.schedule('test-partition-automation-monthly', '30 3 1 * *',
    'SELECT internal.check_partition_automation_and_alert();');
END $$;
