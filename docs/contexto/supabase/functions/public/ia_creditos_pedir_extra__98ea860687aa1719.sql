CREATE OR REPLACE FUNCTION public.ia_creditos_pedir_extra(p_tokens bigint, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_carteira text;
  v_email    text;
  v_id       uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: sem sessao' USING ERRCODE = '42501';
  END IF;
  IF p_tokens IS NULL OR p_tokens <= 0 OR p_tokens > 999999999999 THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe uma quantidade entre 1 e 999.999.999.999 tokens';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: informe o motivo';
  END IF;

  v_carteira := public.ia_credito_carteira_de(auth.uid(), NULL, NULL);
  IF v_carteira IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: colaborador sem vinculo com o DP' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito_pedido:' || v_carteira));
  IF EXISTS (SELECT 1 FROM public.ia_credito_pedido_extra
              WHERE dp_colaborador_id = v_carteira AND situacao = 'pendente') THEN
    RAISE EXCEPTION 'ia_creditos_pedir_extra: voce ja tem um pedido aguardando resposta';
  END IF;

  INSERT INTO public.ia_credito_pedido_extra (dp_colaborador_id, tokens_solicitados, motivo)
  VALUES (v_carteira, p_tokens, btrim(p_motivo))
  RETURNING id INTO v_id;

  SELECT email_corporativo INTO v_email FROM public.ia_credito_colaborador WHERE dp_colaborador_id = v_carteira;
  PERFORM public.ia_credito_avisar_gestor(
    'Pedido de mais crédito de IA',
    format('%s pediu %s tokens. Motivo: %s', COALESCE(v_email, v_carteira), p_tokens, left(btrim(p_motivo), 300)),
    'pedido:' || v_id::text);
  RETURN v_id;
END;
$function$
