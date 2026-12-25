-- Recupera 4 RPCs de diagnostico/auditoria que existiam apenas em producao.
-- as demais do drift ja voltam na #641.

-- admin_audit_rls_automation(p_workspace uuid)
CREATE OR REPLACE FUNCTION public.admin_audit_rls_automation(p_workspace uuid)
 RETURNS TABLE(schemaname text, tablename text, policyname text, cmd text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.schemaname::text,
         v.tablename::text,
         v.policyname::text,
         v.cmd::text
  FROM public._audit_rls_automation v
  ORDER BY v.tablename, v.cmd
  LIMIT 1000;
END;
$function$;

-- admin_audit_security_definer(p_workspace uuid)
CREATE OR REPLACE FUNCTION public.admin_audit_security_definer(p_workspace uuid)
 RETURNS TABLE(function_name text, schema text, has_search_path boolean, needs_review boolean, comment text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT v.function_name::text,
         v.schema::text,
         v.has_search_path,
         v.needs_review,
         v.comment::text
  FROM public._audit_security_definer v
  ORDER BY v.needs_review DESC, v.function_name
  LIMIT 1000;
END;
$function$;

-- get_edge_slo_summary(p_window_hours integer)
CREATE OR REPLACE FUNCTION public.get_edge_slo_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_funcao jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE NOT ok)
  INTO v_total, v_falhas
  FROM public.edge_invocations
  WHERE user_id = v_user_id
    AND created_at >= v_since;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.invocacoes DESC), '[]'::jsonb)
  INTO v_por_funcao
  FROM (
    SELECT
      function_name,
      COUNT(*) AS invocacoes,
      COUNT(*) FILTER (WHERE NOT ok) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE NOT ok))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_ms,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_ms,
      COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p99_ms,
      MAX(created_at) AS ultima_invocacao
    FROM public.edge_invocations
    WHERE user_id = v_user_id
      AND created_at >= v_since
    GROUP BY function_name
  ) f;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'invocacoes', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_funcao', v_por_funcao,
    'disponivel', v_total > 0
  );
END;
$function$;

-- get_tool_failure_summary(p_window_hours integer)
CREATE OR REPLACE FUNCTION public.get_tool_failure_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_ferramenta jsonb := '[]'::jsonb;
  v_series jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE tool_success IS FALSE)
  INTO v_total, v_falhas
  FROM public.agent_traces
  WHERE user_id = v_user_id
    AND created_at >= v_since
    AND tool_name IS NOT NULL;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.chamadas DESC), '[]'::jsonb)
  INTO v_por_ferramenta
  FROM (
    SELECT
      tool_name,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE tool_success IS FALSE))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY tool_latency_ms), 0)::int AS p95_ms
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY tool_name
  ) f;

  SELECT COALESCE(jsonb_agg(row_to_json(h) ORDER BY h.bucket_hour), '[]'::jsonb)
  INTO v_series
  FROM (
    SELECT
      date_trunc('hour', created_at) AS bucket_hour,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY 1
  ) h;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'chamadas', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_ferramenta', v_por_ferramenta,
    'timeseries', v_series,
    'disponivel', v_total > 0
  );
END;
$function$;
