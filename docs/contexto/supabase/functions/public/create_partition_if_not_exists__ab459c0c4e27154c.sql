CREATE OR REPLACE FUNCTION public.create_partition_if_not_exists(t_name text, p_date timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    p_name text;
    start_date timestamptz;
    end_date timestamptz;
BEGIN
    start_date := date_trunc('month', p_date);
    end_date := start_date + interval '1 month';
    p_name := t_name || '_' || to_char(start_date, 'YYYY_MM');

    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = p_name) THEN
        EXECUTE format('CREATE TABLE %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
            p_name, t_name, start_date, end_date);
    END IF;
END;
$function$
