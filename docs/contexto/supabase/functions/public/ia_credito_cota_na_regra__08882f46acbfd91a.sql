CREATE OR REPLACE FUNCTION public.ia_credito_cota_na_regra(p_dp_colaborador_id text, p_regra ia_credito_regra)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_colab public.ia_credito_colaborador;
BEGIN
  IF p_regra.excecoes ? p_dp_colaborador_id THEN
    RETURN COALESCE((p_regra.excecoes ->> p_dp_colaborador_id)::bigint, 0);
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id;
  IF v_colab.tipo = 'rotina' THEN RETURN 0; END IF;
  IF v_colab.cargo IS NOT NULL AND p_regra.cota_por_cargo ? v_colab.cargo THEN
    RETURN COALESCE((p_regra.cota_por_cargo ->> v_colab.cargo)::bigint, 0);
  END IF;
  RETURN COALESCE(p_regra.cota_mensal_padrao_tokens, 0);
END;
$function$
