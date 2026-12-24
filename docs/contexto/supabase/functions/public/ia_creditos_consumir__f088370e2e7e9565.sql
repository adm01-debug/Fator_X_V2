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
$function$
