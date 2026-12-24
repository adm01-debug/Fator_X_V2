-- Recupera as funcoes/RPCs que existiam apenas em producao (nenhuma migration do repo as criava).
-- Origem: pg_get_functiondef() do projeto qdlnzopxrlsoljcrcmzv.

-- vault_caller_is_service()
CREATE OR REPLACE FUNCTION public.vault_caller_is_service()
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  SELECT coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
$function$;

-- vault_caller_can_read(_ref text)
CREATE OR REPLACE FUNCTION public.vault_caller_can_read(_ref text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.credential_vault cv
        JOIN public.workspace_members wm
          ON wm.workspace_id = cv.workspace_id
        WHERE cv.encrypted_data = _ref
          AND wm.user_id = auth.uid()
      );
$function$;

-- vault_caller_can_write(_ref text)
CREATE OR REPLACE FUNCTION public.vault_caller_can_write(_ref text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.credential_vault cv
        JOIN public.workspace_members wm
          ON wm.workspace_id = cv.workspace_id
        WHERE cv.encrypted_data = _ref
          AND wm.user_id = auth.uid()
          AND wm.role IN ('owner', 'admin')
      );
$function$;

-- vault_caller_manages_a_workspace()
CREATE OR REPLACE FUNCTION public.vault_caller_manages_a_workspace()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.vault_caller_is_service()
      OR EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        WHERE wm.user_id = auth.uid()
          AND wm.role IN ('owner', 'admin')
      );
$function$;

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

-- eventos_receber(p_evento_id uuid, p_tipo text, p_origem text, p_ocorrido_em timestamp with time zone, p_ids jsonb, p_dados jsonb)
CREATE OR REPLACE FUNCTION public.eventos_receber(p_evento_id uuid, p_tipo text, p_origem text, p_ocorrido_em timestamp with time zone, p_ids jsonb, p_dados jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.evento_inbox (evento_id, tipo, origem, ocorrido_em, ids, dados)
  values (p_evento_id, p_tipo, p_origem, p_ocorrido_em, coalesce(p_ids, '{}'::jsonb), coalesce(p_dados, '{}'::jsonb))
  on conflict (evento_id) do nothing;
  return found;
end;
$function$;

-- set_role_permission(p_role_id uuid, p_permission_id uuid, p_granted boolean)
CREATE OR REPLACE FUNCTION public.set_role_permission(p_role_id uuid, p_permission_id uuid, p_granted boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_workspace uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- `is_workspace_admin(uuid, uuid)` é a fonte única do conceito desde a etapa
  -- 080: funciona com `auth.uid()` (admins barram quem tenta passar outro id).
  SELECT w.id INTO v_workspace
  FROM public.workspaces w
  WHERE public.is_workspace_admin(v_actor, w.id)
  ORDER BY w.created_at
  LIMIT 1;

  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'only workspace administrators can change role permissions'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.roles r WHERE r.id = p_role_id) THEN
    RAISE EXCEPTION 'role not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.permissions p WHERE p.id = p_permission_id) THEN
    RAISE EXCEPTION 'permission not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_granted THEN
    INSERT INTO public.role_permissions (role_id, permission_id)
    VALUES (p_role_id, p_permission_id)
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.role_permissions
    WHERE role_id = p_role_id AND permission_id = p_permission_id;
  END IF;

  -- `audit_log_v2` é particionada por mês; a partição corrente entra pela data.
  -- `resource_type` é NOT NULL na trilha; omiti-lo aborta a RPC inteira.
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    v_actor,
    CASE WHEN p_granted THEN 'role_permission.grant' ELSE 'role_permission.revoke' END,
    'role_permissions',
    p_role_id::text,
    'role_permissions',
    jsonb_build_object('workspace_id', v_workspace, 'permission_id', p_permission_id)
  );
END;
$function$;

-- tg_datahub_sync_state_touch()
CREATE OR REPLACE FUNCTION public.tg_datahub_sync_state_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

-- ia_credito_autorizado(p_user_id uuid)
CREATE OR REPLACE FUNCTION public.ia_credito_autorizado(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  SELECT p_user_id IS NOT NULL
     AND (p_user_id = auth.uid() OR COALESCE(auth.role(), '') = 'service_role');
$function$;

-- ia_credito_cota_do_colaborador(p_dp_colaborador_id text)
CREATE OR REPLACE FUNCTION public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra public.ia_credito_regra;
  v_cargo text;
  v_cota  bigint;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL THEN RETURN 0; END IF;

  IF v_regra.excecoes ? p_dp_colaborador_id THEN
    RETURN COALESCE((v_regra.excecoes ->> p_dp_colaborador_id)::bigint, 0);
  END IF;

  SELECT cargo INTO v_cargo FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id;
  IF v_cargo IS NOT NULL AND v_regra.cota_por_cargo ? v_cargo THEN
    v_cota := COALESCE((v_regra.cota_por_cargo ->> v_cargo)::bigint, 0);
    IF v_cota > 0 THEN RETURN v_cota; END IF;
  END IF;

  RETURN COALESCE(v_regra.cota_mensal_padrao_tokens, 0);
END;
$function$;

-- ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date)
CREATE OR REPLACE FUNCTION public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text DEFAULT NULL::text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric, p_competencia date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id       uuid;
  v_anterior text;
  v_hash     text;
BEGIN
  IF p_tipo NOT IN ('renovacao_mensal','venda','estorno_venda','consumo','credito_extra','ajuste') THEN
    RAISE EXCEPTION 'ia_credito_lancar: tipo invalido %', p_tipo;
  END IF;
  IF p_tokens = 0 THEN
    RAISE EXCEPTION 'ia_credito_lancar: tokens zero nao entra no extrato';
  END IF;
  -- Consumo sem competencia cai no mes corrente (o extrato e o gasto do mes
  -- dependem disso). Renovacao e venda sempre dizem a competencia.
  IF p_competencia IS NULL AND p_tipo = 'consumo' THEN
    p_competencia := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  END IF;

  -- Serializa a cadeia de hash por colaborador (evita dois lacos concorrentes).
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));

  IF p_referencia IS NOT NULL THEN
    SELECT id INTO v_id FROM public.ia_credito_lancamento
     WHERE tipo = p_tipo AND dp_colaborador_id = p_dp_colaborador_id AND referencia = p_referencia;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;

  SELECT hash INTO v_anterior FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = p_dp_colaborador_id
   ORDER BY seq DESC LIMIT 1;

  v_hash := encode(extensions.digest(
    coalesce(v_anterior,'') || '|' || p_dp_colaborador_id || '|' || p_tipo || '|' ||
    p_tokens::text || '|' || coalesce(p_referencia,'') || '|' || coalesce(p_sistema_origem,'') || '|' ||
    coalesce(p_funcao,'') || '|' || coalesce(p_modelo,''), 'sha256'), 'hex');

  INSERT INTO public.ia_credito_lancamento (
    dp_colaborador_id, tipo, tokens, sistema_origem, funcao, agente_id,
    referencia, modelo, custo_usd, competencia, hash_anterior, hash
  ) VALUES (
    p_dp_colaborador_id, p_tipo, p_tokens, p_sistema_origem, p_funcao, p_agente_id,
    p_referencia, p_modelo, p_custo_usd, p_competencia, v_anterior, v_hash
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- ia_credito_portao(p_user_id uuid)
CREATE OR REPLACE FUNCTION public.ia_credito_portao(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra  public.ia_credito_regra;
  v_colab  public.ia_credito_colaborador;
  v_saldo  bigint;
  v_renova date;
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_credito_portao: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicavel', false, 'autorizado', true, 'motivo', 'carteira_desligada');
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador
   WHERE user_id = p_user_id AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    -- Sem vinculo com o DP nao ha cota a aplicar: a IA segue funcionando.
    RETURN jsonb_build_object('aplicavel', false, 'autorizado', true, 'motivo', 'sem_vinculo_dp');
  END IF;

  SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo
   WHERE dp_colaborador_id = v_colab.dp_colaborador_id;
  v_saldo := COALESCE(v_saldo, 0);

  v_renova := (date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date) + interval '1 month')::date;

  RETURN jsonb_build_object(
    'aplicavel', true,
    'autorizado', v_saldo > 0,
    'motivo', CASE WHEN v_saldo > 0 THEN 'com_saldo' ELSE 'sem_credito' END,
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'saldo_tokens', v_saldo,
    'renovacao_em', v_renova
  );
END;
$function$;

-- ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric)
CREATE OR REPLACE FUNCTION public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_colab public.ia_credito_colaborador;
  v_regra public.ia_credito_regra;
  v_id    uuid;
  v_saldo bigint;
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_creditos_consumir: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;

  IF p_tokens IS NULL OR p_tokens <= 0 THEN
    RAISE EXCEPTION 'ia_creditos_consumir: informe tokens positivos';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicavel', false, 'motivo', 'carteira_desligada');
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = p_user_id AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RETURN jsonb_build_object('aplicavel', false, 'motivo', 'sem_vinculo_dp');
  END IF;

  v_id := public.ia_credito_lancar(
    v_colab.dp_colaborador_id, 'consumo', -p_tokens, p_referencia,
    p_sistema_origem, p_funcao, p_agente_id, p_modelo, p_custo_usd, NULL
  );

  SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo
   WHERE dp_colaborador_id = v_colab.dp_colaborador_id;

  RETURN jsonb_build_object(
    'aplicavel', true, 'lancamento_id', v_id,
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'saldo_tokens', COALESCE(v_saldo, 0)
  );
END;
$function$;

-- ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text)
CREATE OR REPLACE FUNCTION public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_pedido public.ia_credito_pedido_extra;
  v_lanc   uuid;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige administrador' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pedido FROM public.ia_credito_pedido_extra WHERE id = p_pedido_id FOR UPDATE;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: pedido % nao encontrado', p_pedido_id;
  END IF;
  IF v_pedido.situacao <> 'pendente' THEN
    RETURN jsonb_build_object('pedido_id', v_pedido.id, 'situacao', v_pedido.situacao, 'ja_decidido', true);
  END IF;

  IF p_aprovar THEN
    v_lanc := public.ia_credito_lancar(
      v_pedido.dp_colaborador_id, 'credito_extra', v_pedido.tokens_solicitados,
      'pedido:' || v_pedido.id::text, 'fator_x', 'ia_creditos_decidir_pedido'
    );
  END IF;

  UPDATE public.ia_credito_pedido_extra
     SET situacao = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decidido_por = auth.uid(),
         decidido_em = now(),
         decisao_motivo = p_motivo,
         lancamento_id = v_lanc
   WHERE id = p_pedido_id;

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'situacao',
    CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END, 'lancamento_id', v_lanc);
END;
$function$;

-- ia_creditos_meus()
CREATE OR REPLACE FUNCTION public.ia_creditos_meus()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_colab  public.ia_credito_colaborador;
  v_regra  public.ia_credito_regra;
  v_saldo  bigint;
  v_compet date;
  v_gasto  bigint;
  v_renova date;
  v_extrato jsonb;
  v_por_sistema jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_meus: sem sessao' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = auth.uid() AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RETURN jsonb_build_object('vinculado', false, 'motivo', 'sem_vinculo_dp');
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  SELECT saldo_tokens INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_colab.dp_colaborador_id;

  v_compet := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  SELECT COALESCE(sum(-tokens), 0) INTO v_gasto FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = v_colab.dp_colaborador_id AND tipo = 'consumo' AND competencia = v_compet;

  v_renova := (v_compet + interval '1 month')::date;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'quando' DESC), '[]'::jsonb) INTO v_extrato FROM (
    SELECT jsonb_build_object(
      'tipo', tipo, 'tokens', tokens, 'quando', criado_em,
      'sistema', sistema_origem, 'funcao', funcao, 'modelo', modelo, 'referencia', referencia
    ) AS x
    FROM public.ia_credito_lancamento
    WHERE dp_colaborador_id = v_colab.dp_colaborador_id
    ORDER BY seq DESC LIMIT 50
  ) t;

  SELECT COALESCE(jsonb_object_agg(COALESCE(sistema_origem,'(sem sistema)'), total), '{}'::jsonb) INTO v_por_sistema FROM (
    SELECT sistema_origem, sum(-tokens)::bigint AS total
    FROM public.ia_credito_lancamento
    WHERE dp_colaborador_id = v_colab.dp_colaborador_id AND tipo = 'consumo' AND competencia = v_compet
    GROUP BY sistema_origem
  ) g;

  RETURN jsonb_build_object(
    'vinculado', true,
    'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'cargo', v_colab.cargo,
    'email_corporativo', v_colab.email_corporativo,
    'saldo_tokens', COALESCE(v_saldo, 0),
    'cota_mensal', public.ia_credito_cota_do_colaborador(v_colab.dp_colaborador_id),
    'gasto_mes', v_gasto,
    'competencia', v_compet,
    'renovacao_em', v_renova,
    'provedor', v_regra.provedor,
    'modelo', v_regra.modelo,
    'por_sistema', v_por_sistema,
    'extrato', v_extrato
  );
END;
$function$;

-- ia_creditos_painel()
CREATE OR REPLACE FUNCTION public.ia_creditos_painel()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra public.ia_credito_regra;
  v_colabs jsonb;
  v_pedidos jsonb;
  v_hist jsonb;
  v_compet date;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_painel: exige administrador' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  v_compet := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'cargo', x->>'email'), '[]'::jsonb) INTO v_colabs FROM (
    SELECT jsonb_build_object(
      'dp_colaborador_id', c.dp_colaborador_id,
      'email', c.email_corporativo,
      'cargo', c.cargo,
      'ativo', c.ativo,
      'vinculado', c.user_id IS NOT NULL,
      'cota', public.ia_credito_cota_do_colaborador(c.dp_colaborador_id),
      'saldo', COALESCE(s.saldo_tokens, 0),
      'gasto_mes', COALESCE((
        SELECT sum(-l.tokens) FROM public.ia_credito_lancamento l
         WHERE l.dp_colaborador_id = c.dp_colaborador_id AND l.tipo = 'consumo' AND l.competencia = v_compet
      ), 0)
    ) AS x
    FROM public.ia_credito_colaborador c
    LEFT JOIN public.ia_credito_saldo s ON s.dp_colaborador_id = c.dp_colaborador_id
  ) t;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'criado_em' DESC), '[]'::jsonb) INTO v_pedidos FROM (
    SELECT jsonb_build_object(
      'id', p.id, 'dp_colaborador_id', p.dp_colaborador_id, 'email', c.email_corporativo,
      'tokens', p.tokens_solicitados, 'motivo', p.motivo, 'situacao', p.situacao,
      'criado_em', p.criado_em, 'decidido_em', p.decidido_em, 'decisao_motivo', p.decisao_motivo
    ) AS x
    FROM public.ia_credito_pedido_extra p
    JOIN public.ia_credito_colaborador c ON c.dp_colaborador_id = p.dp_colaborador_id
    UNION ALL
    SELECT jsonb_build_object('id', NULL, 'situacao', 'nenhum', 'criado_em', now()) WHERE NOT EXISTS (
      SELECT 1 FROM public.ia_credito_pedido_extra
    )
  ) t;

  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'criado_em' DESC), '[]'::jsonb) INTO v_hist FROM (
    SELECT jsonb_build_object(
      'id', id, 'criado_em', criado_em, 'motivo', motivo, 'carteira_ativa', carteira_ativa,
      'cota_mensal_padrao_tokens', cota_mensal_padrao_tokens, 'cota_por_cargo', cota_por_cargo,
      'excecoes', excecoes, 'venda_x_reais', venda_x_reais,
      'venda_closer_tokens', venda_closer_tokens, 'venda_sdr_tokens', venda_sdr_tokens,
      'provedor', provedor, 'modelo', modelo, 'teto_acumulo_tokens', teto_acumulo_tokens
    ) AS x
    FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 20
  ) t;

  RETURN jsonb_build_object(
    'regra', jsonb_build_object(
      'id', v_regra.id, 'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
      'cota_mensal_padrao_tokens', COALESCE(v_regra.cota_mensal_padrao_tokens, 0),
      'cota_por_cargo', COALESCE(v_regra.cota_por_cargo, '{}'::jsonb),
      'excecoes', COALESCE(v_regra.excecoes, '{}'::jsonb),
      'venda_x_reais', COALESCE(v_regra.venda_x_reais, 0),
      'venda_closer_tokens', COALESCE(v_regra.venda_closer_tokens, 0),
      'venda_sdr_tokens', COALESCE(v_regra.venda_sdr_tokens, 0),
      'provedor', v_regra.provedor, 'modelo', v_regra.modelo,
      'teto_acumulo_tokens', v_regra.teto_acumulo_tokens, 'criado_em', v_regra.criado_em
    ),
    'competencia', v_compet,
    'colaboradores', v_colabs,
    'pedidos', v_pedidos,
    'historico_regras', v_hist
  );
END;
$function$;

-- ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)
CREATE OR REPLACE FUNCTION public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_colab public.ia_credito_colaborador;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: sem sessao' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe tokens positivos';
  END IF;
  IF p_motivo IS NULL OR btrim(p_motivo) = '' THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe o motivo';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = auth.uid() AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: colaborador sem vinculo com o DP' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.ia_credito_pedido_extra (dp_colaborador_id, tokens_solicitados, motivo)
  VALUES (v_colab.dp_colaborador_id, p_tokens, btrim(p_motivo))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- ia_creditos_processar_evento(p_evento jsonb)
CREATE OR REPLACE FUNCTION public.ia_creditos_processar_evento(p_evento jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_evento_id text;
  v_tipo      text;
  v_ref       text;
  v_payload   jsonb;
  v_regra     public.ia_credito_regra;
  v_colab     public.ia_credito_colaborador;
  v_user      uuid;
  v_tokens    bigint;
  v_valor     numeric;
  v_efeito    jsonb := '{}'::jsonb;
  v_refs      text[];
  r           record;
BEGIN
  v_evento_id := COALESCE(p_evento->>'evento_id', p_evento->>'id');
  v_tipo      := COALESCE(p_evento->>'tipo', p_evento->>'event');
  v_payload   := COALESCE(p_evento->'payload', p_evento->'dados', '{}'::jsonb);
  v_ref       := COALESCE(p_evento->>'referencia', p_evento->>'id');

  IF v_evento_id IS NULL OR v_tipo IS NULL THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento sem id ou tipo');
  END IF;

  IF EXISTS (SELECT 1 FROM public.ia_credito_evento_processado WHERE evento_id = v_evento_id) THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento_ja_processado');
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;

  IF v_tipo LIKE 'colaborador.%' THEN
    DECLARE
      v_dp_id text := COALESCE(v_payload->>'colaborador_id', v_payload->>'id');
      v_email text := lower(btrim(COALESCE(v_payload->>'email_corporativo', v_payload->>'email', '')));
      v_cargo text := COALESCE(v_payload->>'cargo', v_payload->>'funcao');
      v_ativo boolean := COALESCE((v_payload->>'ativo')::boolean, true);
    BEGIN
      IF v_dp_id IS NULL THEN
        RETURN jsonb_build_object('processado', false, 'motivo', 'colaborador sem id');
      END IF;

      SELECT id INTO v_user FROM auth.users WHERE lower(email) = v_email LIMIT 1;

      INSERT INTO public.ia_credito_colaborador AS c (
        dp_colaborador_id, user_id, email_corporativo, cargo, ativo, origem_evento_id, identificado_por
      ) VALUES (
        v_dp_id, v_user, COALESCE(NULLIF(v_email,''), v_dp_id), v_cargo, v_ativo, v_evento_id,
        CASE WHEN v_user IS NULL THEN 'manual' ELSE 'evento_email' END
      )
      ON CONFLICT (dp_colaborador_id) DO UPDATE SET
        user_id = COALESCE(EXCLUDED.user_id, c.user_id),
        email_corporativo = CASE WHEN c.identificado_por = 'manual' AND EXCLUDED.user_id IS NULL
                                 THEN c.email_corporativo ELSE COALESCE(NULLIF(EXCLUDED.email_corporativo,''), c.email_corporativo) END,
        cargo = COALESCE(EXCLUDED.cargo, c.cargo),
        ativo = EXCLUDED.ativo,
        origem_evento_id = EXCLUDED.origem_evento_id,
        identificado_por = CASE WHEN c.user_id IS NOT NULL THEN c.identificado_por ELSE EXCLUDED.identificado_por END,
        atualizado_em = now();

      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'user_id', v_user, 'ativo', v_ativo);
    END;

  ELSIF v_tipo IN ('pedido.criado', 'pedido.formalizado') THEN
    IF NOT COALESCE(v_regra.carteira_ativa, false) THEN
      v_efeito := jsonb_build_object('credito', 'carteira_desligada');
    ELSE
      v_valor := COALESCE((v_payload->>'valor_total')::numeric, (v_payload->>'valor')::numeric, 0);
      v_refs := ARRAY[
        COALESCE(v_payload->>'pedido_id', v_ref),
        COALESCE(v_payload->>'id', v_ref)
      ];
      FOR r IN
        SELECT * FROM (VALUES
          ('closer', COALESCE(v_payload->>'closer_dp_colaborador_id', v_payload->>'closer_id'), v_regra.venda_closer_tokens),
          ('sdr',    COALESCE(v_payload->>'sdr_dp_colaborador_id',    v_payload->>'sdr_id'),    v_regra.venda_sdr_tokens)
        ) AS t(papel, dp_colaborador_id, tokens_por_venda)
      LOOP
        IF r.dp_colaborador_id IS NULL OR r.tokens_por_venda <= 0 THEN CONTINUE; END IF;
        CONTINUE WHEN v_regra.venda_x_reais <= 0;
        v_tokens := floor(v_valor / v_regra.venda_x_reais * r.tokens_por_venda)::bigint;
        IF v_tokens <= 0 THEN CONTINUE; END IF;
        IF NOT EXISTS (SELECT 1 FROM public.ia_credito_colaborador WHERE dp_colaborador_id = r.dp_colaborador_id) THEN
          CONTINUE;
        END IF;
        PERFORM public.ia_credito_lancar(
          r.dp_colaborador_id, 'venda', v_tokens, 'venda:' || COALESCE(v_refs[1], v_evento_id),
          'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL,
          date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date
        );
        v_efeito := v_efeito || jsonb_build_object(r.papel, v_tokens);
      END LOOP;
    END IF;

  ELSIF v_tipo IN ('pedido.cancelado', 'pedido.cancelamento') THEN
    v_refs := ARRAY[
      COALESCE(v_payload->>'pedido_id', v_ref),
      COALESCE(v_payload->>'id', v_ref)
    ];
    FOR r IN
      SELECT dp_colaborador_id, id FROM public.ia_credito_lancamento
       WHERE tipo = 'venda' AND referencia = ANY (
         SELECT 'venda:' || x FROM unnest(v_refs) AS x WHERE x IS NOT NULL
       )
    LOOP
      PERFORM public.ia_credito_lancar(
        r.dp_colaborador_id, 'estorno_venda', -(
          SELECT tokens FROM public.ia_credito_lancamento WHERE id = r.id
        ), 'estorno:' || COALESCE(v_refs[1], v_evento_id),
        'fator_x', 'ia_creditos_processar_evento'
      );
      v_efeito := v_efeito || jsonb_build_object('estornado_' || r.dp_colaborador_id, true);
    END LOOP;

  ELSE
    INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito)
    VALUES (v_evento_id, v_tipo, jsonb_build_object('ignorado', true));
    RETURN jsonb_build_object('processado', false, 'motivo', 'tipo_sem_efeito');
  END IF;

  INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito)
  VALUES (v_evento_id, v_tipo, v_efeito)
  ON CONFLICT (evento_id) DO NOTHING;

  RETURN jsonb_build_object('processado', true, 'efeito', v_efeito);
END;
$function$;

-- ia_creditos_processar_inbox(p_limite integer)
CREATE OR REPLACE FUNCTION public.ia_creditos_processar_inbox(p_limite integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_total int := 0;
  r record;
BEGIN
  IF to_regclass('public.evento_inbox') IS NULL THEN
    RETURN jsonb_build_object('processados', 0, 'motivo', 'evento_inbox_ausente');
  END IF;

  FOR r IN EXECUTE
    'SELECT id, evento_id, tipo, payload FROM public.evento_inbox '
    'WHERE processado_em IS NULL ORDER BY recebido_em ASC LIMIT $1'
  USING COALESCE(p_limite, 100)
  LOOP
    PERFORM public.ia_creditos_processar_evento(
      jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'payload', r.payload)
    );
    EXECUTE 'UPDATE public.evento_inbox SET processado_em = now() WHERE id = $1' USING r.id;
    v_total := v_total + 1;
  END LOOP;

  RETURN jsonb_build_object('processados', v_total);
END;
$function$;

-- ia_creditos_renovar_mensal(p_competencia date)
CREATE OR REPLACE FUNCTION public.ia_creditos_renovar_mensal(p_competencia date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra public.ia_credito_regra;
  v_compet date;
  v_colab record;
  v_cota bigint;
  v_saldo bigint;
  v_credito bigint;
  v_count int := 0;
  v_ignorados int := 0;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'carteira_desligada');
  END IF;

  v_compet := COALESCE(p_competencia, date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date);

  FOR v_colab IN
    SELECT dp_colaborador_id FROM public.ia_credito_colaborador WHERE ativo ORDER BY dp_colaborador_id
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.ia_credito_lancamento
       WHERE dp_colaborador_id = v_colab.dp_colaborador_id
         AND tipo = 'renovacao_mensal' AND competencia = v_compet
    ) THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    v_cota := public.ia_credito_cota_do_colaborador(v_colab.dp_colaborador_id);
    IF v_cota <= 0 THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo
     WHERE dp_colaborador_id = v_colab.dp_colaborador_id;
    v_saldo := COALESCE(v_saldo, 0);

    v_credito := v_cota;
    IF v_regra.teto_acumulo_tokens IS NOT NULL AND (v_saldo + v_cota) > v_regra.teto_acumulo_tokens THEN
      v_credito := GREATEST(v_regra.teto_acumulo_tokens - v_saldo, 0);
    END IF;
    IF v_credito <= 0 THEN
      v_ignorados := v_ignorados + 1;
      CONTINUE;
    END IF;

    PERFORM public.ia_credito_lancar(
      v_colab.dp_colaborador_id, 'renovacao_mensal', v_credito,
      'renovacao:' || v_compet::text, 'fator_x', 'ia_creditos_renovar_mensal', NULL, NULL, NULL, v_compet
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('aplicado', true, 'competencia', v_compet,
    'renovados', v_count, 'ignorados', v_ignorados);
END;
$function$;

-- ia_creditos_salvar_regra(p_regra jsonb)
CREATE OR REPLACE FUNCTION public.ia_creditos_salvar_regra(p_regra jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid()) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige administrador' USING ERRCODE = '42501';
  END IF;

  IF p_regra->>'motivo' IS NULL OR btrim(p_regra->>'motivo') = '' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: informe o motivo da mudanca (historico append-only)';
  END IF;

  INSERT INTO public.ia_credito_regra (
    carteira_ativa, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, criado_por, motivo
  ) VALUES (
    COALESCE((p_regra->>'carteira_ativa')::boolean, false),
    COALESCE((p_regra->>'cota_mensal_padrao_tokens')::bigint, 0),
    COALESCE(p_regra->'cota_por_cargo', '{}'::jsonb),
    COALESCE(p_regra->'excecoes', '{}'::jsonb),
    COALESCE((p_regra->>'venda_x_reais')::numeric, 0),
    COALESCE((p_regra->>'venda_closer_tokens')::bigint, 0),
    COALESCE((p_regra->>'venda_sdr_tokens')::bigint, 0),
    p_regra->>'provedor', p_regra->>'modelo',
    NULLIF(p_regra->>'teto_acumulo_tokens','')::bigint,
    auth.uid(), btrim(p_regra->>'motivo')
  ) RETURNING id INTO v_id;

  RETURN jsonb_build_object('regra_id', v_id);
END;
$function$;
