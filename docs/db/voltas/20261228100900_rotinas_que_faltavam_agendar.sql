-- VOLTA de 20261228100900_rotinas_que_faltavam_agendar.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
BEGIN;

-- internal.check_partition_automation_and_alert: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.check_partition_automation_and_alert();

SELECT cron.unschedule(jobid) FROM cron.job
 WHERE jobname IN ('detect-slow-queries-every-15min', 'reset-pg-stat-statements-weekly', 'refresh-secrets-status-daily', 'test-partition-automation-monthly');

-- internal.test_partition_automation: definicao de producao anterior a esta migration
-- (20261127000000_recuperar_objetos_internos.sql), copiada de pg_get_functiondef.
CREATE OR REPLACE FUNCTION internal.test_partition_automation()
 RETURNS TABLE(test_name text, passed boolean, details text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal'
AS $function$ DECLARE v_test_month date; v_partition_name text; v_rls_enabled boolean; v_policy_count int; v_grant_count int; v_parent text; BEGIN v_test_month := date_trunc('month', now() + interval '12 months')::date; PERFORM internal.ensure_monthly_partitions(); FOR v_parent IN SELECT unnest(ARRAY['agent_traces', 'audit_log_v2', 'trace_events_v2']) LOOP v_partition_name := v_parent || '_' || to_char(v_test_month, 'YYYY_MM'); test_name := format('[%s] partição %s existe', v_parent, v_partition_name); passed := EXISTS( SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = v_partition_name ); details := CASE WHEN passed THEN 'OK' ELSE 'FALTANDO' END; RETURN NEXT; IF NOT passed THEN CONTINUE; END IF; SELECT c.relrowsecurity INTO v_rls_enabled FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = v_partition_name; test_name := format('[%s] RLS habilitado em %s', v_parent, v_partition_name); passed := COALESCE(v_rls_enabled, false); details := CASE WHEN passed THEN 'RLS ON' ELSE 'RLS OFF - VAZAMENTO!' END; RETURN NEXT; SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = v_partition_name; test_name := format('[%s] políticas em %s', v_parent, v_partition_name); passed := v_policy_count >= 1; details := format('%s políticas', v_policy_count); RETURN NEXT; SELECT count(*) INTO v_grant_count FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = v_partition_name AND grantee = 'service_role'; test_name := format('[%s] grants service_role em %s', v_parent, v_partition_name); passed := v_grant_count >= 1; details := format('%s grants', v_grant_count); RETURN NEXT; END LOOP; END; $function$;

REVOKE ALL ON FUNCTION internal.test_partition_automation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION internal.test_partition_automation() TO service_role;

COMMIT;