CREATE OR REPLACE FUNCTION public.ia_creditos_decidir_pedido(p_pedido_id uuid, p_aprovar boolean, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_pedido  public.ia_credito_pedido_extra;
  v_dono    uuid;
  v_dono_ti boolean;
  v_lanc    uuid;
  v_recente text;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.ia_credito_tem_papel('gestor_ti') OR public.ia_credito_admin_da_plataforma()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;
  IF p_aprovar IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: diga se aprova ou recusa';
  END IF;

  SELECT * INTO v_pedido FROM public.ia_credito_pedido_extra WHERE id = p_pedido_id FOR UPDATE;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: pedido % nao encontrado', p_pedido_id;
  END IF;

  SELECT u.id INTO v_dono FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id
      OR (c.user_id IS NULL AND lower(u.email) = lower(c.email_corporativo))
   WHERE c.dp_colaborador_id = v_pedido.dp_colaborador_id LIMIT 1;
  IF v_dono = auth.uid()
     OR v_pedido.dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()) THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: outra pessoa precisa decidir o seu pedido' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_tem_papel('gestor_ti') AND public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
  END IF;
  v_dono_ti := EXISTS (SELECT 1 FROM public.ia_credito_papel
                        WHERE user_id = v_dono AND papel = 'gestor_ti' AND revogado_em IS NULL);
  IF NOT public.ia_credito_tem_papel('gestor_ti') AND NOT v_dono_ti THEN
    RAISE EXCEPTION 'ia_creditos_decidir_pedido: exige gestor de TI da carteira' USING ERRCODE = '42501';
  END IF;

  IF v_pedido.situacao <> 'pendente' THEN
    RETURN jsonb_build_object('pedido_id', v_pedido.id, 'situacao', v_pedido.situacao, 'ja_decidido', true);
  END IF;

  IF p_aprovar THEN
    v_lanc := public.ia_credito_lancar(
      v_pedido.dp_colaborador_id, 'credito_extra', v_pedido.tokens_solicitados,
      'pedido:' || v_pedido.id::text, 'fator_x', 'ia_creditos_decidir_pedido');
    v_recente := public.ia_credito_papel_recente(ARRAY[v_pedido.dp_colaborador_id]);
    IF v_recente IS NOT NULL THEN
      PERFORM public.ia_credito_avisar_dono('Crédito de IA aprovado logo depois de uma troca de papel',
        v_recente || format('. Pedido de %s tokens.', v_pedido.tokens_solicitados), 'aprovado:' || v_pedido.id::text);
    END IF;
  END IF;

  UPDATE public.ia_credito_pedido_extra
     SET situacao = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decidido_por = auth.uid(), decidido_em = now(),
         decisao_motivo = NULLIF(concat_ws(' ', p_motivo, '[' || v_recente || ']'), ''), lancamento_id = v_lanc
   WHERE id = p_pedido_id;

  RETURN jsonb_build_object('pedido_id', p_pedido_id, 'situacao',
    CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END, 'lancamento_id', v_lanc);
END;
$function$
