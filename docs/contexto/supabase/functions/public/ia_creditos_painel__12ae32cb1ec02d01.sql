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
$function$
