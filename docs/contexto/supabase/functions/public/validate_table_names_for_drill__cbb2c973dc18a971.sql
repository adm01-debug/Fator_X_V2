CREATE OR REPLACE FUNCTION public.validate_table_names_for_drill(p_target_tables text[], p_allowed_tables text[])
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_table TEXT;
    v_validated TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF p_allowed_tables IS NULL OR array_length(p_allowed_tables, 1) IS NULL THEN
        RAISE EXCEPTION 'allowed_tables list is empty — all tables rejected. Provide an explicit allowlist to validate_table_names_for_drill().';
    END IF;

    FOREACH v_table IN ARRAY p_target_tables LOOP
        IF NOT v_table = ANY(p_allowed_tables) THEN
            RAISE EXCEPTION 'Table "%" is not in allowed drill target list', v_table;
        END IF;
        IF v_table !~ '^[a-zA-Z_][a-zA-Z0-9_]*$' THEN
            RAISE EXCEPTION 'Invalid table name format: "%"', v_table;
        END IF;
        v_validated := array_append(v_validated, v_table);
    END LOOP;

    RETURN v_validated;
END;
$function$
