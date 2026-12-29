CREATE OR REPLACE FUNCTION public.ia_credito_retirar(p_carteira text, p_tokens bigint, p_tipo text, p_referencia text, p_funcao text, p_autor uuid, p_motivo text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_sai bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_carteira));
  SELECT LEAST(p_tokens, GREATEST(COALESCE(sum(tokens) FILTER (WHERE tipo <> 'medicao'), 0), 0))::bigint INTO v_sai
    FROM public.ia_credito_lancamento WHERE dp_colaborador_id = p_carteira;
  IF v_sai > 0 THEN
    PERFORM public.ia_credito_lancar_com_autor(p_carteira, p_tipo, -v_sai, p_referencia, 'fator_x', p_funcao,
      NULL, NULL, NULL, NULL, p_autor, p_motivo);
  END IF;
  RETURN v_sai;
END;
$function$
