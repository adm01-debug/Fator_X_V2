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
$function$
