CREATE OR REPLACE FUNCTION public.ia_creditos_renovar_mensal(p_competencia date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_regra  public.ia_credito_regra;
  v_compet date;
  v_id     text;
  v_novos  int := 0;
  v_outros int := 0;
BEGIN
  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'carteira_desligada');
  END IF;
  IF NOT v_regra.bloqueia THEN
    RETURN jsonb_build_object('aplicado', false, 'motivo', 'medindo');
  END IF;

  v_compet := date_trunc('month', COALESCE(p_competencia, (now() AT TIME ZONE 'America/Sao_Paulo')::date))::date;
  FOR v_id IN SELECT dp_colaborador_id FROM public.ia_credito_colaborador WHERE ativo ORDER BY dp_colaborador_id LOOP
    IF public.ia_credito_renovar_carteira(v_id, v_compet) THEN v_novos := v_novos + 1; ELSE v_outros := v_outros + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('aplicado', true, 'competencia', v_compet, 'renovados', v_novos, 'ignorados', v_outros);
END;
$function$
