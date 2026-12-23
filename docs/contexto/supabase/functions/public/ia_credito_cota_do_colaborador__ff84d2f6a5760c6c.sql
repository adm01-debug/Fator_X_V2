CREATE OR REPLACE FUNCTION public.ia_credito_cota_do_colaborador(p_dp_colaborador_id text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra public.ia_credito_regra;
  v_cargo text;
  v_cota  bigint;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL THEN RETURN 0; END IF;

  IF v_regra.excecoes ? p_dp_colaborador_id THEN
    RETURN COALESCE((v_regra.excecoes ->> p_dp_colaborador_id)::bigint, 0);
  END IF;

  SELECT cargo INTO v_cargo FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id;
  IF v_cargo IS NOT NULL AND v_regra.cota_por_cargo ? v_cargo THEN
    v_cota := COALESCE((v_regra.cota_por_cargo ->> v_cargo)::bigint, 0);
    IF v_cota > 0 THEN RETURN v_cota; END IF;
  END IF;

  RETURN COALESCE(v_regra.cota_mensal_padrao_tokens, 0);
END;
$function$
