CREATE OR REPLACE FUNCTION internal.check_partition_health()
 RETURNS TABLE(parent_table text, missing_partition text, severity text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal', 'pg_temp'
AS $function$
DECLARE
  f record;
  v_next_month timestamptz;
  v_partition_name text;
BEGIN
  FOR f IN
    SELECT pf.* FROM internal.partitioned_families AS pf
     WHERE EXISTS (
       SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = pf.parent_table AND c.relkind = 'p')
     ORDER BY 1
  LOOP
    v_next_month := date_trunc('month', now() + interval '1 month');
    v_partition_name := format('%s_%s', f.partition_prefix, to_char(v_next_month, 'YYYY_MM'));
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = v_partition_name
    ) THEN
      PERFORM internal.ensure_monthly_partitions();
      IF NOT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = v_partition_name
      ) THEN
        parent_table := f.parent_table;
        missing_partition := v_partition_name;
        severity := 'critical';
        INSERT INTO public.security_alerts (severity, category, message, metadata)
        VALUES ('critical', 'partition_missing',
                format('A partição %s da tabela %s não pôde ser criada automaticamente.',
                       v_partition_name, f.parent_table),
                jsonb_build_object('parent', f.parent_table, 'partition', v_partition_name));
        RETURN NEXT;
      END IF;
    END IF;
  END LOOP;
END;
$function$
