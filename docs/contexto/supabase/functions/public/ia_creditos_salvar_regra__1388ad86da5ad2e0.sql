CREATE OR REPLACE FUNCTION public.ia_creditos_salvar_regra(p_regra jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_atual public.ia_credito_regra;
  v_nova  public.ia_credito_regra;
  v_ti    boolean := public.ia_credito_tem_papel('gestor_ti');
  v_venda boolean := public.ia_credito_tem_papel('gestor_venda');
  v_admin boolean := public.ia_credito_admin_da_plataforma();
  v_minha text;
  v_antes bigint;
  v_mantida boolean := false;
  v_mudou   text[];
  v_recente text;
BEGIN
  IF NOT v_ti AND NOT v_venda AND NOT v_admin THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: exige gestor da carteira de IA' USING ERRCODE = '42501';
  END IF;
  IF (v_ti OR v_venda) AND public.ia_credito_carteira_de(auth.uid(), NULL, NULL) IS NULL THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu login nao esta ligado ao seu cadastro do DP' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_regra->>'motivo'), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: informe o motivo da mudanca (historico append-only)';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_credito_regra'));
  SELECT * INTO v_atual FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF p_regra ? 'regra_base_id' AND (p_regra->>'regra_base_id') IS DISTINCT FROM v_atual.id::text THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: a regra mudou enquanto voce editava; recarregue' USING ERRCODE = '40001';
  END IF;

  v_nova := v_atual;
  IF p_regra ? 'carteira_ativa' THEN v_nova.carteira_ativa := COALESCE((p_regra->>'carteira_ativa')::boolean, false); END IF;
  IF p_regra ? 'bloqueia' THEN v_nova.bloqueia := COALESCE((p_regra->>'bloqueia')::boolean, false); END IF;
  IF p_regra ? 'cota_mensal_padrao_tokens' THEN v_nova.cota_mensal_padrao_tokens := COALESCE((p_regra->>'cota_mensal_padrao_tokens')::bigint, 0); END IF;
  IF p_regra ? 'cota_por_cargo' THEN v_nova.cota_por_cargo := p_regra->'cota_por_cargo'; END IF;
  IF p_regra ? 'excecoes' THEN v_nova.excecoes := p_regra->'excecoes'; END IF;
  IF p_regra ? 'venda_x_reais' THEN v_nova.venda_x_reais := COALESCE((p_regra->>'venda_x_reais')::numeric, 0); END IF;
  IF p_regra ? 'venda_closer_tokens' THEN v_nova.venda_closer_tokens := COALESCE((p_regra->>'venda_closer_tokens')::bigint, 0); END IF;
  IF p_regra ? 'venda_sdr_tokens' THEN v_nova.venda_sdr_tokens := COALESCE((p_regra->>'venda_sdr_tokens')::bigint, 0); END IF;
  IF p_regra ? 'provedor' THEN v_nova.provedor := NULLIF(lower(btrim(p_regra->>'provedor')), ''); END IF;
  IF p_regra ? 'modelo' THEN v_nova.modelo := NULLIF(btrim(p_regra->>'modelo'), ''); END IF;
  IF p_regra ? 'teto_acumulo_tokens' THEN v_nova.teto_acumulo_tokens := NULLIF(p_regra->>'teto_acumulo_tokens', '')::bigint; END IF;

  IF NOT public.ia_credito_mapa_de_cotas_valido(v_nova.cota_por_cargo)
     OR NOT public.ia_credito_mapa_de_cotas_valido(v_nova.excecoes) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: cota por cargo e por pessoa precisa ser numero inteiro, zero ou mais';
  END IF;

  IF GREATEST(v_nova.cota_mensal_padrao_tokens, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
              v_nova.teto_acumulo_tokens) > 999999999999999 THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: quantidade de tokens alta demais';
  END IF;
  IF (v_nova.provedor IS NULL) <> (v_nova.modelo IS NULL) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: escolha provedor e modelo juntos, ou deixe os dois em branco';
  END IF;
  IF v_nova.provedor NOT IN ('deepseek', 'openrouter', 'openai', 'anthropic', 'google', 'huggingface', 'hermes') THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: provedor desconhecido. Use deepseek, openrouter, openai, anthropic, google, huggingface ou hermes';
  END IF;
  -- Veto do dono por custo: do DeepSeek, só o Flash.
  IF v_nova.modelo ~* 'deepseek' AND v_nova.modelo ~* '(pro|reasoner|r1)' THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: do DeepSeek só o Flash é permitido';
  END IF;

  IF NOT v_ti AND (v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo,
                   v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens)
     IS DISTINCT FROM (v_atual.carteira_ativa, v_atual.bloqueia, v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo,
                   v_atual.provedor, v_atual.modelo, v_atual.teto_acumulo_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao altera esta parte da regra' USING ERRCODE = '42501';
  END IF;
  IF NOT v_ti AND NOT v_venda AND (v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens)
     IS DISTINCT FROM (v_atual.venda_x_reais, v_atual.venda_closer_tokens, v_atual.venda_sdr_tokens) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao altera a regra de venda' USING ERRCODE = '42501';
  END IF;
  IF (v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens)
     IS DISTINCT FROM (v_atual.venda_x_reais, v_atual.venda_closer_tokens, v_atual.venda_sdr_tokens) THEN
    IF public.ia_credito_eu_vendo() THEN
      RAISE EXCEPTION 'ia_creditos_salvar_regra: voce recebe credito por venda; outra pessoa, que nao receba, precisa mudar estes valores' USING ERRCODE = '42501';
    END IF;
    v_nova.venda_por := auth.uid();
  END IF;
  SELECT COALESCE(array_agg(k), '{}') INTO v_mudou
    FROM jsonb_object_keys(COALESCE(v_nova.excecoes, '{}') || COALESCE(v_atual.excecoes, '{}')) k
   WHERE (v_nova.excecoes->k) IS DISTINCT FROM (v_atual.excecoes->k);
  -- Sem ser gestor_ti, o administrador da plataforma só define a cota individual de quem é gestor_ti.
  IF NOT v_ti AND v_mudou <> '{}' AND (NOT v_admin OR EXISTS (
    SELECT 1 FROM unnest(v_mudou) c
     WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_logins_da_carteira(c) l
                         JOIN public.ia_credito_papel p ON p.user_id = l AND p.papel = 'gestor_ti' AND p.revogado_em IS NULL))) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: seu papel nao define a cota desta pessoa' USING ERRCODE = '42501';
  END IF;
  IF public.ia_credito_eu_promovi(v_mudou) THEN
    RAISE EXCEPTION 'ia_creditos_salvar_regra: voce deu o papel de gestor a esta pessoa; outra precisa definir a cota dela' USING ERRCODE = '42501';
  END IF;
  IF v_mudou <> '{}' OR (v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo)
     IS DISTINCT FROM (v_atual.cota_mensal_padrao_tokens, v_atual.cota_por_cargo) THEN
    v_recente := public.ia_credito_papel_recente(v_mudou);
  END IF;

  -- Ninguém aumenta a própria cota. Pela exceção, é recusado; pela cota geral ou do cargo, a de quem grava fica
  -- como estava, até outra pessoa definir.
  FOR v_minha IN SELECT public.ia_credito_minhas_carteiras() LOOP
    v_antes := public.ia_credito_cota_na_regra(v_minha, v_atual);
    IF public.ia_credito_cota_na_regra(v_minha, v_nova) > v_antes THEN
      IF v_nova.excecoes ? v_minha THEN
        RAISE EXCEPTION 'ia_creditos_salvar_regra: outra pessoa precisa aumentar a sua cota' USING ERRCODE = '42501';
      END IF;
      v_nova.excecoes := COALESCE(v_nova.excecoes, '{}') || jsonb_build_object(v_minha, v_antes);
      v_mantida := true;
    END IF;
  END LOOP;
  INSERT INTO public.ia_credito_regra (
    carteira_ativa, bloqueia, cota_mensal_padrao_tokens, cota_por_cargo, excecoes,
    venda_x_reais, venda_closer_tokens, venda_sdr_tokens,
    provedor, modelo, teto_acumulo_tokens, venda_por, criado_por, criado_em, motivo
  ) VALUES (
    v_nova.carteira_ativa, v_nova.bloqueia, v_nova.cota_mensal_padrao_tokens, v_nova.cota_por_cargo, v_nova.excecoes,
    v_nova.venda_x_reais, v_nova.venda_closer_tokens, v_nova.venda_sdr_tokens,
    v_nova.provedor, v_nova.modelo, v_nova.teto_acumulo_tokens, v_nova.venda_por, auth.uid(), clock_timestamp(),
    btrim(p_regra->>'motivo') || COALESCE(' [' || v_recente || ']', '')
  ) RETURNING * INTO v_nova;
  IF v_recente IS NOT NULL THEN
    PERFORM public.ia_credito_avisar_dono('Cota de IA mudou logo depois de uma troca de papel',
      v_recente || '. Motivo informado: ' || left(btrim(p_regra->>'motivo'), 300), 'regra:' || v_nova.id::text);
  END IF;

  -- Ligou no meio do mês: quem tem cota recebe a do mês agora, em vez de parar até o dia 1.
  IF v_nova.carteira_ativa AND v_nova.bloqueia THEN
    PERFORM public.ia_creditos_renovar_mensal();
  END IF;
  RETURN jsonb_build_object('regra_id', v_nova.id, 'sua_cota_mantida', v_mantida);
END;
$function$
