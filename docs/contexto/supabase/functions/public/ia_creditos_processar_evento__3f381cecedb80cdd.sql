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
$function$
