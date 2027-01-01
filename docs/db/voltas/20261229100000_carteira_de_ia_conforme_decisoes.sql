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
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  RETURN public.ia_credito_cota_na_regra(p_dp_colaborador_id, v_regra);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text DEFAULT NULL::text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric, p_competencia date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT public.ia_credito_lancar_com_autor(p_dp_colaborador_id, p_tipo, p_tokens, p_referencia, p_sistema_origem,
    p_funcao, p_agente_id, p_modelo, p_custo_usd, p_competencia, NULL, NULL);
$function$;

CREATE OR REPLACE FUNCTION public.ia_credito_portao(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT public.ia_credito_autorizado(p_user_id) THEN
    RAISE EXCEPTION 'ia_credito_portao: sem permissao para a carteira de outro colaborador'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.ia_creditos_autorizar('fator_x', 'llm-gateway', p_user_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ia_creditos_consumir(p_user_id uuid, p_tokens bigint, p_referencia text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'so_servidor');
  END IF;
  RETURN public.ia_creditos_registrar(
    COALESCE(p_sistema_origem, 'fator_x'), COALESCE(p_funcao, 'external'), p_referencia, p_tokens,
    p_user_id, NULL, NULL, p_user_id IS NULL, p_modelo, p_agente_id, p_custo_usd);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_pedido  public.ia_credito_pedido_extra;
  v_dono    uuid;
  v_dono_ti boolean;
  v_lanc    uuid;
  v_recente text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.ia_credito_tem_papel('gestor_ti') OR public.ia_credito_admin_da_plataforma()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;
  IF p_aprovar IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: diga se aprova ou recusa';
  END IF;

  SELECT * INTO v_pedido FROM public.ia_credito_pedido_extra WHERE id = p_pedido_id FOR UPDATE;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: pedido % nao encontrado', p_pedido_id;
  END IF;

  SELECT u.id INTO v_dono FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id
      OR (c.user_id IS NULL AND lower(u.email) = lower(c.email_corporativo))
   WHERE c.dp_colaborador_id = v_pedido.dp_colaborador_id LIMIT 1;
  IF v_dono = auth.uid()
     OR v_pedido.dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: outra pessoa precisa decidir o seu pedido' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_tem_papel('gestor_ti') AND public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
  END IF;
  v_dono_ti := EXISTS (SELECT 1 FROM public.ia_credito_papel
                        WHERE user_id = v_dono AND papel = 'gestor_ti' AND revogado_em IS NULL);
  IF NOT public.ia_credito_tem_papel('gestor_ti') AND NOT v_dono_ti THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;

  IF v_pedido.situacao <> 'pendente' THEN
    RETURN jsonb_build_object('pedido_id', v_pedido.id, 'situacao', v_pedido.situacao, 'ja_decidido', true);
  END IF;

  IF p_aprovar THEN
    v_lanc := public.ia_credito_lancar(
      v_pedido.dp_colaborador_id, 'credito_extra', v_pedido.tokens_solicitados,
      'pedido:' || v_pedido.id::text, 'fator_x', 'ia_creditos_decidir_pedido');
    v_recente := public.ia_credito_papel_recente(ARRAY[v_pedido.dp_colaborador_id]);
    IF v_recente IS NOT NULL THEN
      PERFORM public.ia_credito_avisar_dono('Crédito de IA aprovado logo depois de uma troca de papel',
        v_recente || format('. Pedido de %s tokens.', v_pedido.tokens_solicitados), 'aprovado:' || v_pedido.id::text);
    END IF;
  END IF;

  UPDATE public.ia_credito_pedido_extra
     SET situacao = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decidido_por = auth.uid(), decidido_em = now(),
         decisao_motivo = NULLIF(concat_ws(' ', p_motivo, '[' || v_recente || ']'), ''), lancamento_id = v_lanc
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
  v_compet date := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_meus: sem sessao' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador
   WHERE dp_colaborador_id = public.ia_credito_carteira_de(auth.uid(), NULL, NULL);
  IF v_colab.dp_colaborador_id IS NULL THEN
    RETURN jsonb_build_object('vinculado', false, 'motivo', 'sem_vinculo_dp');
  END IF;
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;

  RETURN jsonb_build_object(
    'vinculado', true,
    'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
    'bloqueia', COALESCE(v_regra.bloqueia, false),
    'dp_colaborador_id', v_colab.dp_colaborador_id,
    'cargo', v_colab.cargo,
    'email_corporativo', v_colab.email_corporativo,
    'saldo_tokens', COALESCE((SELECT saldo_tokens FROM public.ia_credito_saldo
                               WHERE dp_colaborador_id = v_colab.dp_colaborador_id), 0),
    'cota_mensal', public.ia_credito_cota_do_colaborador(v_colab.dp_colaborador_id),
    'gasto_mes', COALESCE((SELECT sum(-tokens) FROM public.ia_credito_lancamento
                            WHERE dp_colaborador_id = v_colab.dp_colaborador_id
                              AND tipo IN ('consumo', 'medicao') AND competencia = v_compet), 0),
    'competencia', v_compet,
    'renovacao_em', (v_compet + interval '1 month')::date,
    'provedor', v_regra.provedor,
    'modelo', v_regra.modelo,
    'por_sistema', COALESCE((SELECT jsonb_object_agg(sistema, total) FROM (
        SELECT COALESCE(sistema_origem, '(sem sistema)') AS sistema, sum(-tokens)::bigint AS total
          FROM public.ia_credito_lancamento
         WHERE dp_colaborador_id = v_colab.dp_colaborador_id
           AND tipo IN ('consumo', 'medicao') AND competencia = v_compet
         GROUP BY 1) g), '{}'::jsonb),
    'extrato', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'tipo', tipo, 'tokens', tokens, 'quando', criado_em, 'sistema', sistema_origem,
        'funcao', funcao, 'modelo', modelo, 'referencia', referencia, 'motivo', motivo) ORDER BY seq DESC)
        FROM (SELECT * FROM public.ia_credito_lancamento
               WHERE dp_colaborador_id = v_colab.dp_colaborador_id ORDER BY seq DESC LIMIT 50) t), '[]'::jsonb),
    'pedidos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'tokens', tokens_solicitados, 'motivo', motivo, 'situacao', situacao, 'criado_em', criado_em,
        'decidido_em', decidido_em, 'decisao_motivo', decisao_motivo) ORDER BY criado_em DESC)
        FROM (SELECT * FROM public.ia_credito_pedido_extra
               WHERE dp_colaborador_id = v_colab.dp_colaborador_id ORDER BY criado_em DESC LIMIT 20) p), '[]'::jsonb)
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
  v_regra  public.ia_credito_regra;
  v_compet date := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
BEGIN
  IF NOT public.ia_credito_ve_painel() THEN
    RAISE EXCEPTION 'ia_creditos_painel: exige gestor da carteira ou administrador' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;

  RETURN jsonb_build_object(
    'regra', (to_jsonb(v_regra) - 'criado_por' - 'motivo' - 'venda_por'),
    'competencia', v_compet,
    'meus_papeis', jsonb_build_object(
      'gestor_ti', public.ia_credito_tem_papel('gestor_ti'),
      'gestor_venda', public.ia_credito_tem_papel('gestor_venda'),
      'concede_papel', public.ia_credito_admin_da_plataforma()),
    'papeis', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'email', u.email, 'papel', p.papel, 'concedido_em', p.concedido_em, 'motivo', p.motivo,
        'revogado_em', p.revogado_em) ORDER BY p.concedido_em DESC)
        FROM public.ia_credito_papel p JOIN auth.users u ON u.id = p.user_id), '[]'::jsonb),
    'colaboradores', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'dp_colaborador_id', c.dp_colaborador_id, 'tipo', c.tipo, 'email', c.email_corporativo, 'cargo', c.cargo,
        'ativo', c.ativo, 'vinculado', c.user_id IS NOT NULL,
        'cota', public.ia_credito_cota_do_colaborador(c.dp_colaborador_id),
        'saldo', COALESCE(s.saldo_tokens, 0),
        'gasto_mes', COALESCE((SELECT sum(-l.tokens) FROM public.ia_credito_lancamento l
                                WHERE l.dp_colaborador_id = c.dp_colaborador_id
                                  AND l.tipo IN ('consumo', 'medicao') AND l.competencia = v_compet), 0)
      ) ORDER BY c.tipo, c.cargo, COALESCE(c.email_corporativo, c.dp_colaborador_id))
        FROM public.ia_credito_colaborador c
        LEFT JOIN public.ia_credito_saldo s ON s.dp_colaborador_id = c.dp_colaborador_id), '[]'::jsonb),
    'pedidos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'dp_colaborador_id', p.dp_colaborador_id, 'email', c.email_corporativo,
        'tokens', p.tokens_solicitados, 'motivo', p.motivo, 'situacao', p.situacao,
        'criado_em', p.criado_em, 'decidido_em', p.decidido_em, 'decisao_motivo', p.decisao_motivo,
        'decidido_por', (SELECT email FROM auth.users WHERE id = p.decidido_por)) ORDER BY p.criado_em DESC)
        FROM public.ia_credito_pedido_extra p
        JOIN public.ia_credito_colaborador c ON c.dp_colaborador_id = p.dp_colaborador_id), '[]'::jsonb),
    -- Quem, quando, antes e depois: 'antes' traz só os campos que a mudança alterou.
    'historico_regras', COALESCE((SELECT jsonb_agg(
        (h.linha - 'criado_por' - 'venda_por') || jsonb_build_object(
          'por', (SELECT email FROM auth.users WHERE id = (h.linha->>'criado_por')::uuid),
          'antes', (SELECT jsonb_object_agg(a.key, a.value) FROM jsonb_each(h.anterior) a
                     WHERE a.key NOT IN ('id', 'criado_em', 'criado_por', 'motivo', 'venda_por')
                       AND a.value IS DISTINCT FROM h.linha->a.key)) ORDER BY h.criado_em DESC)
        FROM (SELECT g.criado_em, to_jsonb(g) AS linha, lag(to_jsonb(g)) OVER (ORDER BY g.criado_em) AS anterior
                FROM public.ia_credito_regra g ORDER BY g.criado_em DESC LIMIT 20) h), '[]'::jsonb)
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
  v_carteira text;
  v_email    text;
  v_id       uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: sem sessao' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 OR p_tokens > 999999999999 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe uma quantidade entre 1 e 999.999.999.999 tokens';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe o motivo';
  END IF;

  v_carteira := public.ia_credito_carteira_de(auth.uid(), NULL, NULL);
  IF v_carteira IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: colaborador sem vinculo com o DP' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito_pedido:' || v_carteira));
  IF EXISTS (SELECT 1 FROM public.ia_credito_pedido_extra
              WHERE dp_colaborador_id = v_carteira AND situacao = 'pendente') THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: voce ja tem um pedido aguardando resposta';
  END IF;

  INSERT INTO public.ia_credito_pedido_extra (dp_colaborador_id, tokens_solicitados, motivo)
  VALUES (v_carteira, p_tokens, btrim(p_motivo))
  RETURNING id INTO v_id;

  SELECT email_corporativo INTO v_email FROM public.ia_credito_colaborador WHERE dp_colaborador_id = v_carteira;
  PERFORM public.ia_credito_avisar_gestor(
    'Pedido de mais crédito de IA',
    format('%s pediu %s tokens. Motivo: %s', COALESCE(v_email, v_carteira), p_tokens, left(btrim(p_motivo), 300)),
    'pedido:' || v_id::text);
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
  v_evento_id text  := p_evento->>'evento_id';
  v_tipo      text  := p_evento->>'tipo';
  v_ids       jsonb := COALESCE(p_evento->'ids', '{}'::jsonb);
  v_dados     jsonb := COALESCE(p_evento->'dados', '{}'::jsonb);
  v_regra     public.ia_credito_regra;
  v_efeito    jsonb := '{}'::jsonb;
  -- colaborador
  v_dp_id  text;
  v_email  text;
  v_ativo  boolean;
  v_em     timestamptz;
  v_atual  public.ia_credito_colaborador;
  v_user   uuid;
  v_antigas text[];
  v_compet date;
  -- pedido
  v_pedido   text;
  v_item     text;
  v_ocorrido timestamptz := (p_evento->>'ocorrido_em')::timestamptz;
  v_valor    numeric;
  v_itens    jsonb;
  v_fracao   numeric;
  v_cheio    bigint;
  v_tokens   bigint;
  v_feito    bigint;
  v_lancado  bigint;
  v_creditos jsonb := '{}'::jsonb;
  v_acertos  jsonb := '{}'::jsonb;
  v_venda    jsonb;
  r          record;
BEGIN
  IF v_evento_id IS NULL OR v_tipo IS NULL THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento sem id ou tipo');
  END IF;
  IF EXISTS (SELECT 1 FROM public.ia_credito_evento_processado WHERE evento_id = v_evento_id) THEN
    RETURN jsonb_build_object('processado', false, 'motivo', 'evento_ja_processado');
  END IF;

  IF v_tipo LIKE 'colaborador.%' THEN
    v_dp_id := COALESCE(v_ids->>'dp_colaborador_id', v_dados->>'colaborador_id');
    IF COALESCE(v_dp_id, '') = '' OR v_dp_id LIKE 'rotina:%' THEN
      RETURN jsonb_build_object('processado', false, 'motivo', 'colaborador sem id');
    END IF;
    v_email := NULLIF(lower(btrim(v_dados->>'email_corporativo')), '');
    v_ativo := v_tipo <> 'colaborador.desligado' AND COALESCE((v_dados->>'ativo')::boolean, true);
    v_em    := (v_dados->>'atualizado_em')::timestamptz;

    PERFORM pg_advisory_xact_lock(hashtext('ia_credito_vinculo'));
    SELECT * INTO v_atual FROM public.ia_credito_colaborador WHERE dp_colaborador_id = v_dp_id;
    IF v_atual.dp_atualizado_em > v_em THEN
      -- Evento atrasado não religa quem já foi desligado.
      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'ignorado', 'evento_mais_antigo');
    ELSE
      SELECT id INTO v_user FROM auth.users
       WHERE lower(email) = v_email AND email_confirmed_at IS NOT NULL LIMIT 1;
      -- Recontratado com cadastro novo: login e e-mail passam para o registro ativo.
      IF v_ativo THEN
        SELECT array_agg(dp_colaborador_id) INTO v_antigas FROM public.ia_credito_colaborador
         WHERE dp_colaborador_id <> v_dp_id AND (user_id = v_user OR lower(email_corporativo) = v_email);
        UPDATE public.ia_credito_colaborador
           SET user_id = CASE WHEN user_id = v_user THEN NULL ELSE user_id END,
               email_corporativo = CASE WHEN lower(email_corporativo) = v_email THEN NULL ELSE email_corporativo END,
               atualizado_em = now()
         WHERE dp_colaborador_id <> v_dp_id AND (user_id = v_user OR lower(email_corporativo) = v_email);
      ELSIF EXISTS (SELECT 1 FROM public.ia_credito_colaborador
                     WHERE user_id = v_user AND dp_colaborador_id <> v_dp_id) THEN
        v_user := NULL;
      END IF;

      INSERT INTO public.ia_credito_colaborador AS c (
        dp_colaborador_id, user_id, email_corporativo, cargo, ativo, origem_evento_id, identificado_por, dp_atualizado_em
      ) VALUES (v_dp_id, v_user, v_email, v_dados->>'cargo', v_ativo, v_evento_id, 'evento_email', v_em)
      ON CONFLICT (dp_colaborador_id) DO UPDATE SET
        user_id = COALESCE(EXCLUDED.user_id, c.user_id),
        email_corporativo = COALESCE(EXCLUDED.email_corporativo, c.email_corporativo),
        cargo = COALESCE(EXCLUDED.cargo, c.cargo),
        ativo = EXCLUDED.ativo,
        origem_evento_id = EXCLUDED.origem_evento_id,
        identificado_por = 'evento_email',
        dp_atualizado_em = COALESCE(EXCLUDED.dp_atualizado_em, c.dp_atualizado_em),
        atualizado_em = now();
      -- O saldo é da pessoa: o que ficou no cadastro antigo dela vai para o novo.
      FOR r IN SELECT s.dp_colaborador_id AS antiga, s.saldo_tokens AS saldo FROM public.ia_credito_saldo s
                WHERE s.dp_colaborador_id = ANY (v_antigas) AND s.saldo_tokens <> 0
      LOOP
        PERFORM public.ia_credito_lancar_com_autor(r.antiga, 'ajuste', -r.saldo, 'transferencia:' || v_evento_id,
          'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL, NULL, NULL, 'saldo levado para o cadastro ' || v_dp_id);
        PERFORM public.ia_credito_lancar_com_autor(v_dp_id, 'ajuste', r.saldo, 'transferencia:' || v_evento_id || ':' || r.antiga,
          'fator_x', 'ia_creditos_processar_evento', NULL, NULL, NULL, NULL, NULL, 'saldo trazido do cadastro ' || r.antiga);
      END LOOP;
      -- Quem chega com a carteira valendo recebe a cota deste mês agora; admitido neste mês, só a parte dos dias
      -- que faltam. Se o cadastro antigo já recebeu a deste mês, espera a próxima.
      SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
      v_compet := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
      IF v_ativo AND v_regra.carteira_ativa AND v_regra.bloqueia AND NOT EXISTS (
           SELECT 1 FROM public.ia_credito_lancamento
            WHERE dp_colaborador_id = ANY (v_antigas) AND tipo = 'renovacao_mensal' AND competencia = v_compet) THEN
        PERFORM public.ia_credito_renovar_carteira(v_dp_id, v_compet, (v_dados->>'data_admissao')::date);
      END IF;
      v_efeito := jsonb_build_object('colaborador_id', v_dp_id, 'com_login', v_user IS NOT NULL, 'ativo', v_ativo);
    END IF;

  ELSIF v_tipo = 'pedido.formalizado' THEN
    v_pedido := v_ids->>'champions_pedido_id';
    PERFORM pg_advisory_xact_lock(hashtext('ia_credito_venda:' || COALESCE(v_pedido, '')));
    SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
    IF v_pedido IS NULL THEN
      v_efeito := jsonb_build_object('credito', 'pedido_sem_id');
    ELSIF EXISTS (SELECT 1 FROM public.ia_credito_evento_processado p
                   WHERE p.tipo = 'pedido.formalizado' AND p.efeito->>'pedido_id' = v_pedido
                     AND p.efeito->'creditos' <> '{}'::jsonb) THEN
      -- Um pedido credita uma vez, mesmo que o segundo aviso traga outro vendedor.
      v_efeito := jsonb_build_object('credito', 'pedido_ja_creditado', 'pedido_id', v_pedido);
    ELSIF NOT (COALESCE(v_regra.carteira_ativa, false) AND v_regra.bloqueia) THEN
      v_efeito := jsonb_build_object('credito', 'carteira_nao_vale', 'pedido_id', v_pedido);
    ELSE
      -- Mesma base da comissão (DD-21): a venda sem o frete. valor_total do contrato já traz o frete cobrado.
      v_valor := GREATEST(COALESCE((v_dados->>'valor_total')::numeric, 0)
                        - GREATEST(COALESCE((v_dados->>'valor_frete')::numeric, 0), 0), 0);
      SELECT COALESCE(jsonb_object_agg(i->>'champions_item_id', jsonb_build_object(
               'quantidade', COALESCE((i->>'quantidade')::numeric, 0),
               'valor', COALESCE((i->>'valor_total')::numeric, (i->>'quantidade')::numeric * (i->>'valor_unitario')::numeric, 0))), '{}'::jsonb)
        INTO v_itens
        FROM jsonb_array_elements(COALESCE(v_dados->'itens', '[]'::jsonb)) i
       WHERE i->>'champions_item_id' IS NOT NULL;
      -- Cancelamento ou alteração que chegou antes da formalização já entra na conta.
      v_fracao := public.ia_credito_fracao_do_pedido(v_pedido, v_itens);

      FOR r IN SELECT * FROM (VALUES
          ('closer', v_ids->>'dp_colaborador_id'), ('sdr', v_ids->>'dp_sdr_colaborador_id')) AS t(papel, pessoa)
      LOOP
        CONTINUE WHEN COALESCE(r.pessoa, '') = '' OR r.pessoa LIKE 'rotina:%';
        -- Vale o menor entre os valores em vigor e os últimos definidos por outra pessoa. Sem estes, não há crédito.
        SELECT CASE WHEN count(*) = 2 THEN min(CASE WHEN g.venda_x_reais > 0 THEN floor(v_valor / g.venda_x_reais
                 * CASE r.papel WHEN 'closer' THEN g.venda_closer_tokens ELSE g.venda_sdr_tokens END) ELSE 0 END) END::bigint
          INTO v_cheio
          FROM ((SELECT * FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1)
                UNION ALL
                (SELECT * FROM public.ia_credito_regra o
                  WHERE o.venda_por IS NULL OR o.venda_por NOT IN (SELECT public.ia_credito_logins_da_carteira(r.pessoa))
                  ORDER BY o.criado_em DESC LIMIT 1)) g;
        CONTINUE WHEN COALESCE(v_cheio, 0) <= 0;
        v_tokens := floor(v_cheio * v_fracao)::bigint;
        -- O crédito é da pessoa mesmo que o evento dela ainda não tenha chegado do DP.
        INSERT INTO public.ia_credito_colaborador (dp_colaborador_id, identificado_por, origem_evento_id)
        VALUES (r.pessoa, 'evento_venda', v_evento_id) ON CONFLICT (dp_colaborador_id) DO NOTHING;
        IF v_tokens > 0 THEN
          PERFORM public.ia_credito_lancar(r.pessoa, 'venda', v_tokens, 'venda:' || v_pedido || ':' || r.papel,
            'fator_x', 'ia_creditos_processar_evento');
        END IF;
        v_creditos := v_creditos || jsonb_build_object(r.papel,
          jsonb_build_object('pessoa', r.pessoa, 'cheio', v_cheio, 'lancado', v_tokens));
      END LOOP;
      v_efeito := jsonb_build_object('pedido_id', v_pedido, 'valor', v_valor, 'itens', v_itens,
        'frete_informado', (v_dados->>'valor_frete') IS NOT NULL, 'creditos', v_creditos);
    END IF;

  ELSIF v_tipo = 'pedido.cancelado' THEN
    -- O contrato usa o mesmo aviso para item cancelado e para item que mudou de quantidade (alterado_para).
    v_pedido := v_ids->>'champions_pedido_id';
    v_item   := v_ids->>'champions_item_id';
    PERFORM pg_advisory_xact_lock(hashtext('ia_credito_venda:' || COALESCE(v_pedido, '')));
    v_efeito := jsonb_build_object('pedido_id', v_pedido, 'item_id', v_item, 'em', COALESCE(v_ocorrido, now()))
      || CASE WHEN jsonb_typeof(v_dados->'alterado_para') = 'object'
           THEN jsonb_build_object('situacao', 'alterado', 'quantidade', (v_dados->'alterado_para'->>'quantidade')::numeric)
           ELSE jsonb_build_object('situacao', 'cancelado') END;
    -- Entra no histórico antes da conta, para ela já enxergar este aviso.
    INSERT INTO public.ia_credito_evento_processado (evento_id, tipo, efeito) VALUES (v_evento_id, v_tipo, v_efeito);

    SELECT efeito INTO v_venda FROM public.ia_credito_evento_processado
     WHERE tipo = 'pedido.formalizado' AND efeito->>'pedido_id' = v_pedido AND efeito->'creditos' <> '{}'::jsonb
     ORDER BY processado_em LIMIT 1;
    v_fracao := public.ia_credito_fracao_do_pedido(v_pedido, v_venda->'itens');
    FOR r IN
      SELECT key AS papel, value->>'pessoa' AS pessoa, (value->>'cheio')::bigint AS cheio, (value->>'lancado')::bigint AS lancado
        FROM jsonb_each(COALESCE(v_venda->'creditos', '{}'::jsonb))
    LOOP
      -- Devido agora menos o que já foi acertado neste pedido. Aviso repetido dá zero.
      SELECT floor(r.cheio * v_fracao)::bigint - r.lancado - COALESCE(sum(m.acerto), 0),
             floor(r.cheio * v_fracao)::bigint - r.lancado - COALESCE(sum(m.lancado), 0)
        INTO v_tokens, v_lancado
        FROM public.ia_credito_acerto_de_venda m WHERE m.pedido_id = v_pedido AND m.papel = r.papel;
      CONTINUE WHEN v_tokens = 0;
      IF v_tokens > 0 THEN
        -- O que foi perdoado já tinha sido gasto: na volta, só entra o que falta para o devido.
        v_feito := GREATEST(LEAST(v_tokens, v_lancado), 0);
        IF v_feito > 0 THEN
          PERFORM public.ia_credito_lancar(r.pessoa, 'venda', v_feito, 'venda:' || v_pedido || ':' || r.papel || ':' || v_evento_id,
            'fator_x', 'ia_creditos_processar_evento');
        END IF;
      ELSE
        -- Só sai do saldo que existe. O que já foi gasto é perdoado: não vira dívida.
        v_feito := -public.ia_credito_retirar(r.pessoa, -v_tokens, 'estorno_venda',
          'estorno:' || v_pedido || ':' || r.papel || ':' || v_evento_id, 'ia_creditos_processar_evento', NULL, NULL);
      END IF;
      INSERT INTO public.ia_credito_acerto_de_venda (evento_id, pedido_id, papel, dp_colaborador_id, acerto, lancado)
      VALUES (v_evento_id, v_pedido, r.papel, r.pessoa, v_tokens, v_feito);
      v_acertos := v_acertos || jsonb_build_object(r.papel,
        jsonb_build_object('acerto', v_tokens, 'lancado', v_feito, 'perdoado', v_feito - v_tokens));
    END LOOP;
    RETURN jsonb_build_object('processado', true, 'efeito', v_efeito || jsonb_build_object('acertos', v_acertos));

  ELSE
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
  v_total  int := 0;
  v_falhas int := 0;
  r record;
BEGIN
  FOR r IN
    SELECT evento_id, tipo, ids, dados, ocorrido_em FROM public.evento_inbox
     WHERE processado_em IS NULL
       AND (tipo LIKE 'colaborador.%' OR tipo IN ('pedido.formalizado', 'pedido.cancelado'))
     ORDER BY COALESCE(ocorrido_em, recebido_em), recebido_em
     LIMIT COALESCE(p_limite, 100)
     FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      PERFORM public.ia_creditos_processar_evento(
        jsonb_build_object('evento_id', r.evento_id, 'tipo', r.tipo, 'ids', r.ids, 'dados', r.dados, 'ocorrido_em', r.ocorrido_em));
      UPDATE public.evento_inbox SET processado_em = now() WHERE evento_id = r.evento_id;
      v_total := v_total + 1;
    EXCEPTION WHEN OTHERS THEN
      v_falhas := v_falhas + 1;
      RAISE WARNING 'ia_creditos_processar_inbox: evento % (%): %', r.evento_id, r.tipo, SQLERRM;
    END;
  END LOOP;
  RETURN jsonb_build_object('processados', v_total, 'falhas', v_falhas);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ia_creditos_renovar_mensal(p_competencia date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra  public.ia_credito_regra;
  v_compet date;
  v_id     text;
  v_novos  int := 0;
  v_outros int := 0;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'carteira_desligada');
  END IF;
  IF NOT v_regra.bloqueia THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'medindo');
  END IF;

  v_compet := date_trunc('month', COALESCE(p_competencia, (now() AT TIME ZONE 'America/Sao_Paulo')::date))::date;
  FOR v_id IN SELECT dp_colaborador_id FROM public.ia_credito_colaborador WHERE ativo ORDER BY dp_colaborador_id LOOP
    IF public.ia_credito_renovar_carteira(v_id, v_compet) THEN v_novos := v_novos + 1; ELSE v_outros := v_outros + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('aplicado', true, 'competencia', v_compet, 'renovados', v_novos, 'ignorados', v_outros);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ia_creditos_salvar_regra(p_regra jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_atual public.ia_credito_regra;
  v_nova  public.ia_credito_regra;
  v_ti    boolean := public.ia_credito_tem_papel('gestor_ti');
  v_venda boolean := public.ia_credito_tem_papel('gestor_venda');
  v_admin boolean := public.ia_credito_admin_da_plataforma();
  v_minha text;
  v_antes bigint;
  v_mantida boolean := false;
  v_mudou   text[];
  v_recente text;
BEGIN
  IF NOT v_ti AND NOT v_venda AND NOT v_admin THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige gestor da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF (v_ti OR v_venda) AND public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_regra->>'motivo'), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: informe o motivo da mudanca (historico append-only)';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito_regra'));
  SELECT * INTO v_atual FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF p_regra ? 'regra_base_id' AND (p_regra->>'regra_base_id') IS DISTINCT FROM v_atual.id::text THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: a regra mudou enquanto voce editava; recarregue' USING ERRCODE = '40001';
  END IF;

  v_nova := v_atual;
  IF p_regra ? 'carteira_ativa' THEN v_nova.carteira_ativa := COALESCE((p_regra->>'carteira_ativa')::boolean, false); END IF;
  IF p_regra ? 'bloqueia' THEN v_nova.bloqueia := COALESCE((p_regra->>'bloqueia')::boolean, false); END IF;
  IF p_regra ? 'cota_mensal_padrao_tokens' THEN v_nova.cota_mensal_padrao_tokens := COALESCE((p_regra->>'cota_mensal_padrao_tokens')::bigint, 0); END IF;
  IF p_regra ? 'cota_por_cargo' THEN v_nova.cota_por_cargo := p_regra->'cota_por_cargo'; END IF;
  IF p_regra ? 'excecoes' THEN v_nova.excecoes := p_regra->'excecoes'; END IF;
  IF p_regra ? 'venda_x_reais' THEN v_nova.venda_x_reais := COALESCE((p_regra->>'venda_x_reais')::numeric, 0); END IF;
  IF p_regra ? 'venda_closer_tokens' THEN v_nova.venda_closer_tokens := COALESCE((p_regra->>'venda_closer_tokens')::bigint, 0); END IF;
  IF p_regra ? 'venda_sdr_tokens' THEN v_nova.venda_sdr_tokens := COALESCE((p_regra->>'venda_sdr_tokens')::bigint, 0); END IF;
  IF p_regra ? 'provedor' THEN v_nova.provedor := NULLIF(lower(btrim(p_regra->>'provedor')), ''); END IF;
  IF p_regra ? 'modelo' THEN v_nova.modelo := NULLIF(btrim(p_regra->>'modelo'), ''); END IF;
  IF p_regra ? 'teto_acumulo_tokens' THEN v_nova.teto_acumulo_tokens := NULLIF(p_regra->>'teto_acumulo_tokens', '')::bigint; END IF;

  IF NOT public.ia_credito_mapa_de_cotas_valido(v_nova.cota_por_cargo)
     OR NOT public.ia_credito_mapa_de_cotas_valido(v_nova.excecoes) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: cota por cargo e por pessoa precisa ser numero inteiro, zero ou mais';
  END IF;

  IF GREATEST(v_nova.cota_mensal_padrao_tokens, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
              v_nova.teto_acumulo_tokens) > 999999999999999 THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: quantidade de tokens alta demais';
  END IF;
  IF (v_nova.provedor IS NULL) <> (v_nova.modelo IS NULL) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: escolha provedor e modelo juntos, ou deixe os dois em branco';
  END IF;
  IF v_nova.provedor NOT IN ('deepseek', 'openrouter', 'openai', 'anthropic', 'google', 'huggingface', 'hermes') THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: provedor desconhecido. Use deepseek, openrouter, openai, anthropic, google, huggingface ou hermes';
  END IF;
  -- Veto do dono por custo: do DeepSeek, só o Flash.
  IF v_nova.modelo ~* 'deepseek' AND v_nova.modelo ~* '(pro|reasoner|r1)' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: do DeepSeek só o Flash é permitido';
  END IF;

  IF NOT v_ti AND (v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo,
                   v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens)
     IS DISTINCT FROM (v_atual.carteira_ativa, v_atual.bloqueia, v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo,
                   v_atual.provedor, v_atual.modelo, v_atual.teto_acumulo_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao altera esta parte da regra' USING ERRCODE = '42501';
  END IF;
  IF NOT v_ti AND NOT v_venda AND (v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens)
     IS DISTINCT FROM (v_atual.venda_x_reais, v_atual.venda_closer_tokens, v_atual.venda_sdr_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao altera a regra de venda' USING ERRCODE = '42501';
  END IF;
  IF (v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens)
     IS DISTINCT FROM (v_atual.venda_x_reais, v_atual.venda_closer_tokens, v_atual.venda_sdr_tokens) THEN
    IF public.ia_credito_eu_vendo() THEN
      RAISE EXCEPTION 'ia_creditos_salvar_regra: voce recebe credito por venda; outra pessoa, que nao receba, precisa mudar estes valores' USING ERRCODE = '42501';
    END IF;
    v_nova.venda_por := auth.uid();
  END IF;
  SELECT COALESCE(array_agg(k), '{}') INTO v_mudou
    FROM jsonb_object_keys(COALESCE(v_nova.excecoes, '{}') || COALESCE(v_atual.excecoes, '{}')) k
   WHERE (v_nova.excecoes->k) IS DISTINCT FROM (v_atual.excecoes->k);
  -- Sem ser gestor_ti, o administrador da plataforma só define a cota individual de quem é gestor_ti.
  IF NOT v_ti AND v_mudou <> '{}' AND (NOT v_admin OR EXISTS (
    SELECT 1 FROM unnest(v_mudou) c
     WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_logins_da_carteira(c) l
                         JOIN public.ia_credito_papel p ON p.user_id = l AND p.papel = 'gestor_ti' AND p.revogado_em IS NULL))) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao define a cota desta pessoa' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_eu_promovi(v_mudou) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: voce deu o papel de gestor a esta pessoa; outra precisa definir a cota dela' USING ERRCODE = '42501';
  END IF;
  IF v_mudou <> '{}' OR (v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo)
     IS DISTINCT FROM (v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo) THEN
    v_recente := public.ia_credito_papel_recente(v_mudou);
  END IF;

  -- Ninguém aumenta a própria cota. Pela exceção, é recusado; pela cota geral ou do cargo, a de quem grava fica
  -- como estava, até outra pessoa definir.
  FOR v_minha IN SELECT public.ia_credito_minhas_carteiras() LOOP
    v_antes := public.ia_credito_cota_na_regra(v_minha, v_atual);
    IF public.ia_credito_cota_na_regra(v_minha, v_nova) > v_antes THEN
      IF v_nova.excecoes ? v_minha THEN
        RAISE EXCEPTION 'ia_creditos_salvar_regra: outra pessoa precisa aumentar a sua cota' USING ERRCODE = '42501';
      END IF;
      v_nova.excecoes := COALESCE(v_nova.excecoes, '{}') || jsonb_build_object(v_minha, v_antes);
      v_mantida := true;
    END IF;
  END LOOP;
  INSERT INTO public.ia_credito_regra (
    carteira_ativa, bloqueia, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, venda_por, criado_por, criado_em, motivo
  ) VALUES (
    v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo, v_nova.excecoes,
    v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
    v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens, v_nova.venda_por, auth.uid(), clock_timestamp(),
    btrim(p_regra->>'motivo') || COALESCE(' [' || v_recente || ']', '')
  ) RETURNING * INTO v_nova;
  IF v_recente IS NOT NULL THEN
    PERFORM public.ia_credito_avisar_dono('Cota de IA mudou logo depois de uma troca de papel',
      v_recente || '. Motivo informado: ' || left(btrim(p_regra->>'motivo'), 300), 'regra:' || v_nova.id::text);
  END IF;

  -- Ligou no meio do mês: quem tem cota recebe a do mês agora, em vez de parar até o dia 1.
  IF v_nova.carteira_ativa AND v_nova.bloqueia THEN
    PERFORM public.ia_creditos_renovar_mensal();
  END IF;
  RETURN jsonb_build_object('regra_id', v_nova.id, 'sua_cota_mantida', v_mantida);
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
