-- E448 da fila: a carteira de créditos de IA não pode creditar quem consome, nem derrubar o saldo na renovação.
--
-- Dois defeitos encontrados medindo o banco de produção em 30/12/2026, sem alterar dado:
--
-- 1. `ia_creditos_registrar` lançava o consumo com o sinal da regra: `CASE WHEN bloqueia THEN 'consumo'
--    ELSE 'medicao' END, -p_tokens`. A soma do saldo ignora só 'medicao', então enquanto a carteira está
--    medindo está certo; no dia em que `bloqueia` vira verdade, toda chamada de IA passa a SOMAR tokens
--    ao saldo da pessoa em vez de gastar. O sinal pertence ao tipo: consumo e medição sempre debitam.
--
-- 2. `ia_credito_renovar_carteira` calculava a cota do mês como `LEAST(cota, teto - saldo)`. Com saldo já
--    acima do teto (possível: a última chamada passa do saldo), o resultado é negativo e a renovação é
--    recusada para sempre, mesmo com o teto sendo exatamente "o que sobra acumulando sem zerar".
--    O certo é a parte que cabe: `GREATEST(teto - saldo, 0)`; teto cheio e saldo zero continuam dando a cota cheia.
--
-- Nada aqui altera lançamento já gravado: as duas funções só passam a valer para o próximo lançamento.

CREATE OR REPLACE FUNCTION public.ia_creditos_registrar(
  p_sistema           text,
  p_funcao            text,
  p_referencia        text,
  p_tokens            bigint,
  p_user_id           uuid    DEFAULT NULL,
  p_dp_colaborador_id text    DEFAULT NULL,
  p_email             text    DEFAULT NULL,
  p_rotina            boolean DEFAULT false,
  p_modelo            text    DEFAULT NULL,
  p_agente_id         uuid    DEFAULT NULL,
  p_custo_usd         numeric DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_regra    public.ia_credito_regra;
  v_carteira text;
  v_id       uuid;
  v_saldo    bigint;
  v_acabou   boolean;
BEGIN
  IF COALESCE(btrim(p_sistema), '') = '' OR COALESCE(btrim(p_funcao), '') = ''
     OR COALESCE(btrim(p_referencia), '') = '' THEN
    RAISE EXCEPTION 'ia_creditos_registrar: informe sistema, função e referência';
  END IF;
  IF p_tokens IS NULL OR p_tokens < 0 THEN
    RAISE EXCEPTION 'ia_creditos_registrar: tokens inválidos';
  END IF;

  SELECT * INTO v_regra FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_regra.id IS NULL OR NOT v_regra.carteira_ativa THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'carteira_desligada');
  END IF;
  -- Áudio e imagem ainda não informam tokens: a conversão é decisão pendente do gestor.
  IF p_tokens = 0 THEN
    RETURN jsonb_build_object('registrado', false, 'aplicavel', false, 'motivo', 'sem_tokens');
  END IF;

  IF NOT p_rotina THEN
    v_carteira := public.ia_credito_carteira_de(p_user_id, p_dp_colaborador_id, p_email);
  END IF;
  IF v_carteira IS NULL THEN
    v_carteira := public.ia_credito_carteira_de_rotina(
      p_sistema, CASE WHEN p_rotina THEN p_funcao ELSE 'sem_vinculo' END);
  END IF;

  -- Consumo e medição sempre debitam: o tipo diz se abate a cota, o sinal não.
  v_id := public.ia_credito_lancar(
    v_carteira, CASE WHEN v_regra.bloqueia THEN 'consumo' ELSE 'medicao' END, -p_tokens,
    lower(btrim(p_sistema)) || ':' || btrim(p_referencia), lower(btrim(p_sistema)), p_funcao,
    p_agente_id, p_modelo, p_custo_usd, NULL);

  SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = v_carteira;
  -- A última chamada pode passar do saldo: o excedente sai da cota do mês seguinte, e a pessoa é avisada.
  v_acabou := v_regra.bloqueia AND v_saldo <= 0;
  IF v_acabou AND v_saldo + p_tokens > 0 THEN
    PERFORM public.ia_credito_avisar_pessoa(v_carteira, -v_saldo, v_id::text);
  END IF;
  RETURN jsonb_build_object('registrado', true, 'aplicavel', v_regra.bloqueia, 'lancamento_id', v_id,
    'dp_colaborador_id', v_carteira, 'saldo_tokens', v_saldo, 'acabou', v_acabou);
END;
$$;

CREATE OR REPLACE FUNCTION public.ia_credito_renovar_carteira(p_carteira text, p_competencia date, p_desde date DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_cota  bigint := public.ia_credito_cota_do_colaborador(p_carteira);
  v_fim   date := (p_competencia + interval '1 month')::date;
  v_teto  bigint;
  v_saldo bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM public.ia_credito_lancamento
              WHERE dp_colaborador_id = p_carteira AND tipo = 'renovacao_mensal' AND competencia = p_competencia) THEN
    RETURN false;
  END IF;
  IF p_desde > p_competencia AND p_desde < v_fim THEN
    v_cota := floor(v_cota::numeric * (v_fim - p_desde) / (v_fim - p_competencia))::bigint;
  END IF;
  SELECT teto_acumulo_tokens INTO v_teto FROM public.ia_credito_regra ORDER BY criado_em DESC LIMIT 1;
  IF v_teto IS NOT NULL THEN
    SELECT COALESCE(saldo_tokens, 0) INTO v_saldo FROM public.ia_credito_saldo WHERE dp_colaborador_id = p_carteira;
    -- Acima do teto não sobra nada a acrescentar; o saldo não é derrubado, só deixa de crescer.
    v_cota := LEAST(v_cota, GREATEST(v_teto - COALESCE(v_saldo, 0), 0));
  END IF;
  IF v_cota <= 0 THEN RETURN false; END IF;
  PERFORM public.ia_credito_lancar(p_carteira, 'renovacao_mensal', v_cota, 'renovacao:' || p_competencia::text,
    'fator_x', 'ia_creditos_renovar_mensal', NULL, NULL, NULL, p_competencia);
  RETURN true;
END;
$$;

-- As duas continuam fora do alcance de quem está na tela: só serviço e job renovam e registram.
REVOKE ALL ON FUNCTION public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric)
  TO service_role;

REVOKE ALL ON FUNCTION public.ia_credito_renovar_carteira(text, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_credito_renovar_carteira(text, date, date) TO service_role;

COMMENT ON FUNCTION public.ia_creditos_registrar(text, text, text, bigint, uuid, text, text, boolean, text, uuid, numeric)
  IS 'Registra o consumo de IA na carteira. Consumo e medição sempre debitam; o tipo só diz se abate a cota.';
COMMENT ON FUNCTION public.ia_credito_renovar_carteira(text, date, date)
  IS 'Acrescenta a cota do mês respeitando o teto de acúmulo: acima do teto não acrescenta nada e não derruba o saldo.';
