CREATE OR REPLACE FUNCTION public.exec_sql(query text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _cur      REFCURSOR;
  _rec      RECORD;
  _rows     json[];
  _first_kw text;
  _has_ret  boolean;
  _cte      text;
BEGIN
  _first_kw := upper(split_part(ltrim(query), ' ', 1));

  IF _first_kw IN ('SELECT', 'WITH', 'TABLE', 'VALUES') THEN
    _rows := '{}';
    OPEN _cur FOR EXECUTE query;
    LOOP
      FETCH _cur INTO _rec;
      EXIT WHEN NOT FOUND;
      _rows := _rows || to_json(_rec)::json;
    END LOOP;
    CLOSE _cur;
    IF array_length(_rows, 1) IS NULL THEN RETURN '[]'::json; END IF;
    RETURN array_to_json(_rows);
  END IF;

  IF _first_kw = 'EXPLAIN' THEN
    _rows := '{}';
    OPEN _cur FOR EXECUTE query;
    LOOP
      FETCH _cur INTO _rec;
      EXIT WHEN NOT FOUND;
      _rows := _rows || to_json(_rec)::json;
    END LOOP;
    CLOSE _cur;
    IF array_length(_rows, 1) IS NULL THEN RETURN '[]'::json; END IF;
    RETURN array_to_json(_rows);
  END IF;

  IF _first_kw IN ('INSERT', 'UPDATE', 'DELETE') THEN
    _has_ret := upper(query) ~ 'RETURNING';
    IF _has_ret THEN
      _cte := format('WITH _mcp_dml AS (%s) SELECT * FROM _mcp_dml', query);
      _rows := '{}';
      OPEN _cur FOR EXECUTE _cte;
      LOOP
        FETCH _cur INTO _rec;
        EXIT WHEN NOT FOUND;
        _rows := _rows || to_json(_rec)::json;
      END LOOP;
      CLOSE _cur;
      IF array_length(_rows, 1) IS NULL THEN RETURN '[]'::json; END IF;
      RETURN array_to_json(_rows);
    ELSE
      EXECUTE query;
      RETURN '[]'::json;
    END IF;
  END IF;

  EXECUTE query;
  RETURN '[]'::json;

EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION '%', SQLERRM;
END;
$function$
