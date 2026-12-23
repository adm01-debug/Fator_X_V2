CREATE OR REPLACE FUNCTION public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_colab public.ia_credito_colaborador;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: sem sessao' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe tokens positivos';
  END IF;
  IF p_motivo IS NULL OR btrim(p_motivo) = '' THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe o motivo';
  END IF;

  SELECT * INTO v_colab FROM public.ia_credito_colaborador WHERE user_id = auth.uid() AND ativo LIMIT 1;
  IF v_colab.dp_colaborador_id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: colaborador sem vinculo com o DP' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.ia_credito_pedido_extra (dp_colaborador_id, tokens_solicitados, motivo)
  VALUES (v_colab.dp_colaborador_id, p_tokens, btrim(p_motivo))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$
