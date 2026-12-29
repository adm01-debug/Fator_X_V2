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
$function$
