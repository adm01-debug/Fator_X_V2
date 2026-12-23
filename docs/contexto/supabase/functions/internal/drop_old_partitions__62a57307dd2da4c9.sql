CREATE OR REPLACE FUNCTION internal.drop_old_partitions(p_retention_days integer DEFAULT NULL::integer)
 RETURNS TABLE(dropped_partition text, month_end timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'internal', 'pg_temp'
AS $function$ DECLARE r record; v_cutoff timestamptz; v_end_ts timestamptz; BEGIN FOR r IN SELECT nc.nspname AS schema, cc.relname AS partition, pg_get_expr(cc.relpartbound, cc.oid) AS bounds, f.retention_days FROM pg_inherits i JOIN pg_class parent ON parent.oid=i.inhparent JOIN pg_class cc ON cc.oid=i.inhrelid JOIN pg_namespace nc ON nc.oid=cc.relnamespace JOIN internal.partitioned_families f ON f.parent_table = parent.relname LOOP v_cutoff := date_trunc('month', now() - make_interval(days => COALESCE(p_retention_days, r.retention_days))); v_end_ts := (regexp_match(r.bounds, $re$TO \('([^']+)'\)$re$))[1]::timestamptz; IF v_end_ts IS NOT NULL AND v_end_ts <= v_cutoff THEN EXECUTE format('DROP TABLE %I.%I', r.schema, r.partition); dropped_partition := r.partition; month_end := v_end_ts; RETURN NEXT; END IF; END LOOP; END; $function$
