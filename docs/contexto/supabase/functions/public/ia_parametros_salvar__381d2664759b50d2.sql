CREATE OR REPLACE FUNCTION public.ia_parametros_salvar(p_chave text, p_valor jsonb, p_origem text, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_valido  boolean;
  v_id      bigint;
  v_ligado  boolean;
BEGIN
  IF NOT public.ia_credito_tem_papel('gestor_ti') THEN
    RAISE EXCEPTION 'ia_parametros_salvar: exige gestor de TI da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF p_origem IS NULL OR p_origem NOT IN ('banco', 'dp', 'manual', 'resposta_do_plano') THEN
    RAISE EXCEPTION 'ia_parametros_salvar: origem inválida (banco, dp, manual ou resposta_do_plano)';
  END IF;
  IF COALESCE(btrim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'ia_parametros_salvar: informe o motivo (histórico só cresce)';
  END IF;

  v_valido := CASE p_chave
    WHEN 'cargos_vigentes'      THEN public.ia_parametro_cargos_valido(p_valor)
    WHEN 'maestria_pesos'       THEN public.ia_parametro_maestria_valido(p_valor)
    WHEN 'visao_procedimentos'  THEN public.ia_parametro_visao_valido(p_valor)
    WHEN 'copiloto_teto_alertas' THEN public.ia_parametro_teto_valido(p_valor)
    ELSE NULL
  END;
  IF v_valido IS NULL THEN
    RAISE EXCEPTION 'ia_parametros_salvar: chave desconhecida %', p_chave;
  END IF;
  IF NOT v_valido THEN
    RAISE EXCEPTION 'ia_parametros_salvar: valor fora da forma da chave %', p_chave;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_parametro:' || p_chave));
  INSERT INTO public.ia_parametro (chave, valor, origem, motivo, criado_por)
  VALUES (p_chave, p_valor, p_origem, btrim(p_motivo), auth.uid())
  RETURNING id INTO v_id;

  SELECT para_ligar_em IS NOT NULL INTO v_ligado FROM public.ia_parametro_estado WHERE id;
  RETURN jsonb_build_object('id', v_id, 'chave', p_chave, 'vale_agora', v_ligado AND p_origem <> 'resposta_do_plano');
END;
$function$
