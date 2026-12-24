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
$function$
