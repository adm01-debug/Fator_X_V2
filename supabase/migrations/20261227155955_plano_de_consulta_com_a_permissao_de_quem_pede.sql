-- O plano da consulta é calculado com a permissão de quem pede, e uma consulta por vez.
CREATE OR REPLACE FUNCTION public.explain_query_plan(_query text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_plan JSONB;
  v_linha record;
  v_normalized TEXT;
  v_seq_scans INT := 0;
  v_suggestions TEXT[] := ARRAY[]::TEXT[];
  v_node JSONB;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden: admin required';
  END IF;

  v_normalized := lower(btrim(_query));
  IF v_normalized !~ '^(select|with)\s' THEN
    RAISE EXCEPTION 'only SELECT/WITH queries are allowed';
  END IF;
  IF v_normalized ~ '\y(insert|update|delete|drop|alter|truncate|grant|revoke|create)\y' THEN
    RAISE EXCEPTION 'mutating keywords are not allowed';
  END IF;

  -- EXPLAIN sem ANALYZE para não executar (planos apenas). O laço abre um cursor, que só aceita um comando.
  FOR v_linha IN EXECUTE 'EXPLAIN (FORMAT JSON) ' || _query LOOP
    v_plan := to_jsonb(v_linha) -> 'QUERY PLAN';
  END LOOP;

  -- Heurística: contar Seq Scans em tabelas grandes
  FOR v_node IN
    SELECT jsonb_path_query(v_plan, '$.**."Node Type"')
  LOOP
    IF v_node #>> '{}' = 'Seq Scan' THEN
      v_seq_scans := v_seq_scans + 1;
    END IF;
  END LOOP;

  IF v_seq_scans > 0 THEN
    v_suggestions := array_append(
      v_suggestions,
      format('Detectados %s Seq Scan(s). Avalie criar índice B-Tree nas colunas dos filtros WHERE mais seletivos.', v_seq_scans)
    );
  END IF;

  RETURN jsonb_build_object(
    'plan', v_plan,
    'seq_scans', v_seq_scans,
    'suggestions', to_jsonb(v_suggestions),
    'captured_at', now()
  );
END;
$function$;
