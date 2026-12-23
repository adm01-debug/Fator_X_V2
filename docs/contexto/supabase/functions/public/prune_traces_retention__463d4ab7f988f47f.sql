CREATE OR REPLACE FUNCTION public.prune_traces_retention(_days integer DEFAULT 90)
 RETURNS TABLE(table_name text, partition_name text, dropped boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r RECORD;
  cutoff TIMESTAMPTZ := now() - make_interval(days => _days);
  part_end TIMESTAMPTZ;
  expr TEXT;
BEGIN
  FOR r IN
    SELECT
      n.nspname  AS schema_name,
      c.relname  AS part_name,
      p.relname  AS parent_name,
      pg_get_expr(c.relpartbound, c.oid) AS bound_expr
    FROM pg_inherits i
    JOIN pg_class c  ON c.oid = i.inhrelid
    JOIN pg_class p  ON p.oid = i.inhparent
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND p.relname IN ('agent_traces','trace_events_v2')
  LOOP
    expr := r.bound_expr;
    IF expr IS NULL OR expr NOT ILIKE 'FOR VALUES FROM %' THEN
      CONTINUE;
    END IF;
    -- bound: FOR VALUES FROM ('YYYY-MM-DD ...') TO ('YYYY-MM-DD ...')
    BEGIN
      part_end := (regexp_matches(expr, 'TO \(''([^'']+)''\)'))[1]::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      CONTINUE;
    END;
    IF part_end <= cutoff THEN
      EXECUTE format('DROP TABLE IF EXISTS %I.%I', r.schema_name, r.part_name);
      table_name := r.parent_name;
      partition_name := r.part_name;
      dropped := true;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$function$
