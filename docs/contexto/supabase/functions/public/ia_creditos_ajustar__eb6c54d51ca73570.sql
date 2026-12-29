CREATE OR REPLACE FUNCTION public.ia_creditos_ajustar(p_dp_colaborador_id text, p_tokens bigint, p_motivo text, p_referencia text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_feito bigint;
  v_ref   text := 'ajuste:' || NULLIF(btrim(p_referencia), '');
  v_ja    boolean;
  v_recente text;
  v_motivo  text;
BEGIN
  IF NOT public.ia_credito_tem_papel('gestor_ti') THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens = 0 OR abs(p_tokens) > 999999999999 OR COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: informe a quantidade e o motivo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ia_credito_colaborador WHERE dp_colaborador_id = p_dp_colaborador_id) THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: carteira nao encontrada';
  END IF;
  IF public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
  END IF;
  IF p_dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()) THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: outra pessoa precisa ajustar a sua carteira' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_eu_promovi(ARRAY[p_dp_colaborador_id]) THEN
    RAISE EXCEPTION 'ia_creditos_ajustar: voce deu o papel de gestor a esta pessoa; outra precisa ajustar a carteira dela' USING ERRCODE = '42501';
  END IF;
  v_recente := public.ia_credito_papel_recente(ARRAY[p_dp_colaborador_id]);
  v_motivo := btrim(p_motivo) || COALESCE(' [' || v_recente || ']', '');

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));
  SELECT tokens INTO v_feito FROM public.ia_credito_lancamento
   WHERE tipo = 'ajuste' AND dp_colaborador_id = p_dp_colaborador_id AND referencia = v_ref;
  v_ja := FOUND;
  IF v_ja THEN
    NULL;
  ELSIF p_tokens > 0 THEN
    PERFORM public.ia_credito_lancar_com_autor(p_dp_colaborador_id, 'ajuste', p_tokens, v_ref, 'fator_x',
      'ia_creditos_ajustar', NULL, NULL, NULL, NULL, auth.uid(), v_motivo);
    v_feito := p_tokens;
  ELSE
    v_feito := -public.ia_credito_retirar(p_dp_colaborador_id, -p_tokens, 'ajuste', v_ref, 'ia_creditos_ajustar',
      auth.uid(), v_motivo);
  END IF;
  IF v_recente IS NOT NULL AND NOT v_ja THEN
    PERFORM public.ia_credito_avisar_dono('Ajuste de crédito de IA logo depois de uma troca de papel',
      v_recente || format('. Ajuste de %s tokens em %s.', v_feito, p_dp_colaborador_id),
      'ajuste:' || COALESCE(p_referencia, gen_random_uuid()::text));
  END IF;
  RETURN jsonb_build_object('ajustado', v_feito, 'ja_feito', v_ja, 'saldo_tokens',
    (SELECT saldo_tokens FROM public.ia_credito_saldo WHERE dp_colaborador_id = p_dp_colaborador_id));
END;
$function$
