CREATE OR REPLACE FUNCTION public.ia_credito_lancar_com_autor(p_dp_colaborador_id text, p_tipo text, p_tokens bigint, p_referencia text, p_sistema_origem text, p_funcao text, p_agente_id uuid, p_modelo text, p_custo_usd numeric, p_competencia date, p_feito_por uuid, p_motivo text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  l public.ia_credito_lancamento;
BEGIN
  IF p_tokens IS NULL OR p_tokens = 0 OR abs(p_tokens) > 999999999999999 THEN
    RAISE EXCEPTION 'ia_credito_lancar: quantidade de tokens invalida';
  END IF;

  -- Um lançamento por vez para cada pessoa.
  PERFORM pg_advisory_xact_lock(hashtext('ia_credito:' || p_dp_colaborador_id));
  IF p_referencia IS NOT NULL THEN
    SELECT * INTO l FROM public.ia_credito_lancamento
     WHERE tipo = p_tipo AND dp_colaborador_id = p_dp_colaborador_id AND referencia = p_referencia;
    IF l.id IS NOT NULL THEN RETURN l.id; END IF;
  END IF;

  l.id := gen_random_uuid();
  l.dp_colaborador_id := p_dp_colaborador_id;
  l.tipo := p_tipo;
  l.tokens := p_tokens;
  l.referencia := p_referencia;
  l.sistema_origem := p_sistema_origem;
  l.funcao := p_funcao;
  l.agente_id := p_agente_id;
  l.modelo := p_modelo;
  l.custo_usd := round(p_custo_usd, 6);
  l.competencia := COALESCE(p_competencia, date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date);
  l.feito_por := p_feito_por;
  l.motivo := p_motivo;
  l.criado_em := clock_timestamp();
  SELECT hash INTO l.hash_anterior FROM public.ia_credito_lancamento
   WHERE dp_colaborador_id = p_dp_colaborador_id ORDER BY seq DESC LIMIT 1;
  l.hash := public.ia_credito_hash(l);

  INSERT INTO public.ia_credito_lancamento (id, dp_colaborador_id, tipo, tokens, sistema_origem, funcao, agente_id,
    referencia, modelo, custo_usd, competencia, hash_anterior, hash, criado_em, feito_por, motivo)
  VALUES (l.id, l.dp_colaborador_id, l.tipo, l.tokens, l.sistema_origem, l.funcao, l.agente_id,
    l.referencia, l.modelo, l.custo_usd, l.competencia, l.hash_anterior, l.hash, l.criado_em, l.feito_por, l.motivo);
  RETURN l.id;
END;
$function$
