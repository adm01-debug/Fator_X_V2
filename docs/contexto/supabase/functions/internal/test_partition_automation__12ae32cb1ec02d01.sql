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
$function$
