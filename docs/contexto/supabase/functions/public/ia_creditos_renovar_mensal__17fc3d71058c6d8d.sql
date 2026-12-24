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
$function$
