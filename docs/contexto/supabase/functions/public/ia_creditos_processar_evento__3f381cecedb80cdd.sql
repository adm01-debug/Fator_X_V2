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
$function$
