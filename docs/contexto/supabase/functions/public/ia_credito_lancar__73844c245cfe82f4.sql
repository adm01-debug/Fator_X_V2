CREATE OR REPLACE FUNCTION public.ia_credito_lancar(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text DEFAULT NULL::text, p_sistema_origem text DEFAULT NULL::text, p_funcao text DEFAULT NULL::text, p_agente_id uuid DEFAULT NULL::uuid, p_modelo text DEFAULT NULL::text, p_custo_usd numeric DEFAULT NULL::numeric, p_competencia date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id       uuid;
  v_anterior text;
  v_hash     text;
BEGIN
  IF p_tipo NOT IN ('renovacao_mensal','venda','estorno_venda','consumo','credito_extra','ajuste') THEN
    RAISE EXCEPTION 'ia_credito_lancar: tipo invalido %', p_tipo;
  END IF;
  IF p_tokens = 0 THEN
    RAISE EXCEPTION 'ia_credito_lancar: tokens zero nao entra no extrato';
  END IF;
  -- Consumo sem competencia cai no mes corrente (o extrato e o gasto do mes
  -- dependem disso). Renovacao e venda sempre dizem a competencia.
  IF p_competencia IS NULL AND p_tipo = 'consumo' THEN
    p_competencia := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  END IF;

  -- Serializa a cadeia de hash por colaborador (evita dois lacos concorrentes).
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));

  IF p_referencia IS NOT NULL THEN
    SELECT id INTO v_id FROM public.ia_credito_lancamento
     WHERE tipo = p_tipo AND dp_colaborador_id = p_dp_colaborador_id AND referencia = p_referencia;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;

  SELECT hash INTO v_anterior FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = p_dp_colaborador_id
   ORDER BY seq DESC LIMIT 1;

  v_hash := encode(extensions.digest(
    coalesce(v_anterior,'') || '|' || p_dp_colaborador_id || '|' || p_tipo || '|' ||
    p_tokens::text || '|' || coalesce(p_referencia,'') || '|' || coalesce(p_sistema_origem,'') || '|' ||
    coalesce(p_funcao,'') || '|' || coalesce(p_modelo,''), 'sha256'), 'hex');

  INSERT INTO public.ia_credito_lancamento (
    dp_colaborador_id, tipo, tokens, sistema_origem, funcao, agente_id,
    referencia, modelo, custo_usd, competencia, hash_anterior, hash
  ) VALUES (
    p_dp_colaborador_id, p_tipo, p_tokens, p_sistema_origem, p_funcao, p_agente_id,
    p_referencia, p_modelo, p_custo_usd, p_competencia, v_anterior, v_hash
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$
