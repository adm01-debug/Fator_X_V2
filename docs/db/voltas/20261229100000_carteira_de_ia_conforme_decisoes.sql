-- VOLTA da 20261229100000_carteira_de_ia_conforme_decisoes.sql. Não é migration: rodar à mão, com o dono.
-- Devolve as 13 funções, a visão, as políticas e as permissões que estavam em produção em 27/12/2026.
-- Nada é apagado: coluna, tabela de papéis e tipo de lançamento novos só saem se estiverem sem uso.
-- Se a carteira estiver ligada, a volta grava uma regra nova DESLIGADA: a versão antiga não conhece
-- "só medindo" e passaria a barrar as pessoas.
BEGIN;

INSERT INTO public.ia_credito_regra (carteira_ativa, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
  venda_x_reais, venda_closer_tokens, venda_sdr_tokens, provedor, modelo, teto_acumulo_tokens, criado_por, criado_em, motivo)
SELECT false, cota_mensal_padrao_tokens, cota_por_cargo, excecoes, venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
       provedor, modelo, teto_acumulo_tokens, criado_por, clock_timestamp(), 'volta da 20261229100000: carteira desligada'
  FROM (SELECT * FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1) r WHERE r.carteira_ativa;

DO $volta$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ia_credito_lancamento', 'ia_credito_regra', 'ia_credito_evento_processado',
                           'ia_credito_acerto_de_venda', 'ia_credito_papel']
  LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS trg_so_acrescimo ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_nao_esvazia ON public.%I', t);
  END LOOP;
END;
$volta$;

DO $volta$ BEGIN IF to_regclass('public.ia_credito_papel') IS NOT NULL THEN DROP POLICY IF EXISTS ia_credito_papel_leitura ON public.ia_credito_papel; END IF; END $volta$;
DO $volta$
BEGIN
  IF to_regclass('public.ia_credito_acerto_de_venda') IS NOT NULL THEN
    DROP POLICY IF EXISTS ia_credito_acerto_de_venda_painel ON public.ia_credito_acerto_de_venda;
  END IF;
END
$volta$;


DROP POLICY IF EXISTS ia_credito_colaborador_admin ON public.ia_credito_colaborador;
CREATE POLICY ia_credito_colaborador_admin ON public.ia_credito_colaborador
  FOR SELECT TO authenticated USING (public.is_workspace_admin(auth.uid()));
DROP POLICY IF EXISTS ia_credito_regra_admin ON public.ia_credito_regra;
CREATE POLICY ia_credito_regra_admin ON public.ia_credito_regra
  FOR SELECT TO authenticated USING (public.is_workspace_admin(auth.uid()));
DROP POLICY IF EXISTS ia_credito_lancamento_admin ON public.ia_credito_lancamento;
CREATE POLICY ia_credito_lancamento_admin ON public.ia_credito_lancamento
  FOR SELECT TO authenticated USING (public.is_workspace_admin(auth.uid()));
DROP POLICY IF EXISTS ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra;
CREATE POLICY ia_credito_pedido_extra_admin ON public.ia_credito_pedido_extra
  FOR SELECT TO authenticated USING (public.is_workspace_admin(auth.uid()));

DROP FUNCTION IF EXISTS
  public.ia_creditos_ajustar(text, bigint, text, text),
  public.ia_credito_so_acrescimo(),
  public.ia_creditos_autorizar(text, text, uuid, text, text, boolean),
  public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric),
  public.ia_creditos_definir_papel(text, text, boolean, text),
  public.ia_credito_carteira_de(uuid, text, text),
  public.ia_credito_carteira_de_rotina(text, text),
  public.ia_credito_avisar_gestor(text, text, text),
  public.ia_credito_avisar_pessoa(text, bigint, text),
  public.ia_credito_mapa_de_cotas_valido(jsonb),
  public.ia_credito_ve_painel(),
  public.ia_credito_tem_papel(text),
  public.ia_credito_cota_na_regra(text, public.ia_credito_regra),
  public.ia_credito_minhas_carteiras(),
  public.ia_credito_logins_da_carteira(text),
  public.ia_credito_eu_vendo(),
  public.ia_credito_eu_promovi(text[]),
  public.ia_credito_papel_recente(text[]),
  public.ia_credito_avisar_dono(text, text, text),
  public.ia_credito_admin_da_plataforma();

CREATE OR REPLACE FUNCTION public.ia_credito_autorizado(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  SELECT p_user_id IS NOT NULL
     AND (p_user_id = auth.uid() OR COALESCE(auth.role(), '') = 'service_role');
$function$;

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
    'SELECT evento_id, tipo, dados FROM public.evento_inbox '
    'WHERE processado_em IS NULL ORDER BY recebido_em ASC LIMIT $1'
  USING COALESCE(p_limite, 100)
  LOOP
    PERFORM public.ia_creditos_processar_evento(
      jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'payload', r.dados)
    );
    EXECUTE 'UPDATE public.evento_inbox SET processado_em = now() WHERE evento_id = $1' USING r.evento_id;
    v_total := v_total + 1;
  END LOOP;

  RETURN jsonb_build_object('processados', v_total);
END;
$function$;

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

DROP FUNCTION IF EXISTS
  public.ia_credito_retirar(text, bigint, text, text, text, uuid, text),
  public.ia_credito_renovar_carteira(text, date, date),
  public.ia_credito_fracao_do_pedido(text, jsonb),
  public.ia_credito_lancar_com_autor(text, text, bigint, text, text, text, uuid, text, numeric, date, uuid, text),
  public.ia_credito_hash(public.ia_credito_lancamento);

REVOKE ALL ON FUNCTION
  public.ia_credito_autorizado(p_user_id uuid),
  public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text),
  public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date),
  public.ia_credito_portao(p_user_id uuid),
  public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric),
  public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text),
  public.ia_creditos_meus(),
  public.ia_creditos_painel(),
  public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text),
  public.ia_creditos_processar_evento(p_evento jsonb),
  public.ia_creditos_processar_inbox(p_limite integer),
  public.ia_creditos_renovar_mensal(p_competencia date),
  public.ia_creditos_salvar_regra(p_regra jsonb)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.ia_credito_autorizado(p_user_id uuid),
  public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text),
  public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date),
  public.ia_credito_portao(p_user_id uuid),
  public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric),
  public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text),
  public.ia_creditos_meus(),
  public.ia_creditos_painel(),
  public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text),
  public.ia_creditos_processar_evento(p_evento jsonb),
  public.ia_creditos_processar_inbox(p_limite integer),
  public.ia_creditos_renovar_mensal(p_competencia date),
  public.ia_creditos_salvar_regra(p_regra jsonb)
TO service_role;
GRANT EXECUTE ON FUNCTION
  public.ia_credito_autorizado(p_user_id uuid),
  public.ia_credito_portao(p_user_id uuid),
  public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric),
  public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text),
  public.ia_creditos_meus(),
  public.ia_creditos_painel(),
  public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text),
  public.ia_creditos_salvar_regra(p_regra jsonb)
TO authenticated;

DO $volta$
DECLARE
  v_uso boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ia_credito_lancamento WHERE tipo = 'medicao') THEN
    CREATE OR REPLACE VIEW public.ia_credito_saldo WITH (security_invoker = true) AS
    SELECT dp_colaborador_id, sum(tokens)::bigint AS saldo_tokens, max(criado_em) AS ultimo_lancamento_em
      FROM public.ia_credito_lancamento GROUP BY dp_colaborador_id;
    EXECUTE 'ALTER TABLE public.ia_credito_lancamento DROP CONSTRAINT IF EXISTS ia_credito_lancamento_tipo_check';
    EXECUTE 'ALTER TABLE public.ia_credito_lancamento ADD CONSTRAINT ia_credito_lancamento_tipo_check CHECK (tipo IN (''renovacao_mensal'',''venda'',''estorno_venda'',''consumo'',''credito_extra'',''ajuste''))';
  ELSE
    RAISE NOTICE 'há medição registrada: a visão de saldo e o tipo medicao ficam';
  END IF;

  IF (SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ia_credito_regra'::regclass AND attname = 'venda_por' AND attnum > 0 AND NOT attisdropped)) THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.ia_credito_regra WHERE venda_por IS NOT NULL)' INTO v_uso;
    IF NOT v_uso THEN
      EXECUTE 'ALTER TABLE public.ia_credito_regra DROP COLUMN venda_por';
    END IF;
  END IF;
  IF (SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ia_credito_lancamento'::regclass AND attname = 'feito_por' AND attnum > 0 AND NOT attisdropped)) AND (SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ia_credito_lancamento'::regclass AND attname = 'motivo' AND attnum > 0 AND NOT attisdropped)) THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.ia_credito_lancamento WHERE feito_por IS NOT NULL OR motivo IS NOT NULL)' INTO v_uso;
    IF NOT v_uso THEN
      EXECUTE 'ALTER TABLE public.ia_credito_lancamento DROP COLUMN feito_por, DROP COLUMN motivo';
    ELSE
      RAISE NOTICE 'há lançamento com autor ou motivo: as colunas ficam';
    END IF;
  END IF;

  IF to_regclass('public.ia_credito_acerto_de_venda') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.ia_credito_acerto_de_venda)' INTO v_uso;
    IF NOT v_uso THEN
      EXECUTE 'DROP TABLE public.ia_credito_acerto_de_venda';
    ELSE
      RAISE NOTICE 'há acerto de venda: a tabela fica, sem efeito';
    END IF;
  END IF;

  IF to_regclass('public.ia_credito_papel') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.ia_credito_papel)' INTO v_uso;
    IF NOT v_uso THEN
      EXECUTE 'DROP TABLE public.ia_credito_papel';
    ELSE
      RAISE NOTICE 'há papéis concedidos: a tabela ia_credito_papel fica, sem efeito';
    END IF;
  END IF;

  IF (SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ia_credito_regra'::regclass AND attname = 'bloqueia' AND attnum > 0 AND NOT attisdropped)) THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.ia_credito_regra WHERE bloqueia)' INTO v_uso;
    IF NOT v_uso THEN
      EXECUTE 'ALTER TABLE public.ia_credito_regra DROP COLUMN bloqueia';
    ELSE
      RAISE NOTICE 'há regra que bloqueava: a coluna fica, para o histórico';
    END IF;
  END IF;

  IF (SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ia_credito_colaborador'::regclass AND attname = 'tipo' AND attnum > 0 AND NOT attisdropped)) AND (SELECT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public.ia_credito_colaborador'::regclass AND attname = 'dp_atualizado_em' AND attnum > 0 AND NOT attisdropped)) THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.ia_credito_colaborador WHERE tipo = ''rotina'' OR identificado_por = ''evento_venda'' OR email_corporativo IS NULL OR dp_atualizado_em IS NOT NULL)' INTO v_uso;
    IF NOT v_uso THEN
      EXECUTE 'ALTER TABLE public.ia_credito_colaborador DROP CONSTRAINT IF EXISTS ia_credito_colaborador_tipo_check, DROP CONSTRAINT IF EXISTS ia_credito_colaborador_identificado_por_check';
      EXECUTE 'ALTER TABLE public.ia_credito_colaborador ADD CONSTRAINT ia_credito_colaborador_identificado_por_check CHECK (identificado_por IN (''evento_email'', ''manual'')), ALTER COLUMN email_corporativo SET NOT NULL, DROP COLUMN tipo, DROP COLUMN dp_atualizado_em';
    ELSE
      RAISE NOTICE 'há carteiras criadas pela versão nova: as colunas ficam';
    END IF;
  END IF;
END;
$volta$;

-- Permissões das tabelas, como estavam.
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.ia_credito_colaborador TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ia_credito_colaborador TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.ia_credito_evento_processado TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ia_credito_evento_processado TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.ia_credito_lancamento TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ia_credito_lancamento TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.ia_credito_pedido_extra TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ia_credito_pedido_extra TO service_role;
GRANT MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON public.ia_credito_regra TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ia_credito_regra TO service_role;

COMMIT;
