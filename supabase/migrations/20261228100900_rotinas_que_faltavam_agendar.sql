-- L07-111, L08-113 e L02-089: funcoes prontas que nenhum job chamava.
-- `cron.schedule` por nome e idempotente (atualiza o job existente).

-- O teste exigia `agent_traces_AAAA_MM`, mas `agent_traces` nao e particionada em
-- producao (a familia usa o prefixo `agent_traces_v2`): alertaria todo mes sem
-- haver falha. Passa a conferir so pai particionado, com o prefixo da familia.
-- Volta: docs/db/voltas/20261228100900_rotinas_que_faltavam_agendar.sql
CREATE OR REPLACE FUNCTION internal.test_partition_automation()
 RETURNS TABLE(test_name text, passed boolean, details text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$
DECLARE
  v_test_month date := date_trunc('month', now() + interval '12 months')::date;
  v_partition_name text;
  v_rls_enabled boolean;
  v_count int;
  f record;
BEGIN
  PERFORM internal.ensure_monthly_partitions();
  FOR f IN
    SELECT pf.parent_table, pf.partition_prefix FROM internal.partitioned_families AS pf
     WHERE EXISTS (
       SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = pf.parent_table AND c.relkind = 'p')
     ORDER BY 1
  LOOP
    v_partition_name := f.partition_prefix || '_' || to_char(v_test_month, 'YYYY_MM');
    test_name := format('[%s] partição %s existe', f.parent_table, v_partition_name);
    SELECT c.relrowsecurity INTO v_rls_enabled
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = v_partition_name;
    passed := FOUND;
    details := CASE WHEN passed THEN 'OK' ELSE 'FALTANDO' END;
    RETURN NEXT;
    CONTINUE WHEN NOT passed;

    test_name := format('[%s] RLS habilitado em %s', f.parent_table, v_partition_name);
    passed := COALESCE(v_rls_enabled, false);
    details := CASE WHEN passed THEN 'RLS ON' ELSE 'RLS OFF - VAZAMENTO!' END;
    RETURN NEXT;

    SELECT count(*) INTO v_count FROM pg_policies
     WHERE schemaname = 'public' AND tablename = v_partition_name;
    test_name := format('[%s] políticas em %s', f.parent_table, v_partition_name);
    passed := v_count >= 1;
    details := format('%s políticas', v_count);
    RETURN NEXT;

    SELECT count(*) INTO v_count FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND table_name = v_partition_name AND grantee = 'service_role';
    test_name := format('[%s] grants service_role em %s', f.parent_table, v_partition_name);
    passed := v_count >= 1;
    details := format('%s grants', v_count);
    RETURN NEXT;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION internal.test_partition_automation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION internal.test_partition_automation() TO service_role;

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
