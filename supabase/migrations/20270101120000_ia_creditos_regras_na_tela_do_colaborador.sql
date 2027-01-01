-- E448: `ia_creditos_meus()` passa a devolver a regra vigente que decide o
-- saldo (teto, cota por cargo, venda, estorno, acumulo) e o resumo da renovacao
-- automatica. A tela nao pode mostrar numero diferente do que o banco vai aplicar.
-- VOLTA: docs/db/voltas/20270101120000_ia_creditos_regras_na_tela_do_colaborador.sql


CREATE OR REPLACE FUNCTION public.ia_creditos_meus()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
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
    'teto_acumulo_tokens', v_regra.teto_acumulo_tokens,
    'regra_criado_em', v_regra.criado_em,
    'cota_por_cargo', COALESCE(v_regra.cota_por_cargo, '{}'::jsonb),
    'venda_x_reais', v_regra.venda_x_reais,
    'venda_closer_tokens', v_regra.venda_closer_tokens,
    'venda_sdr_tokens', v_regra.venda_sdr_tokens,
    'renovacao', jsonb_build_object(
      'carteira_ativa', COALESCE(v_regra.carteira_ativa, false),
      'bloqueia', COALESCE(v_regra.bloqueia, false),
      'cota_padrao', v_regra.cota_mensal_padrao_tokens,
      'acumula', true),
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
$$;

