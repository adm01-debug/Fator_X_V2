-- Volta de 20261230080000: devolve `ia_credito_renovar_carteira` ao corpo da 20261229100000
-- (`LEAST(cota, teto - saldo)`, sem o piso). Nenhum lançamento é apagado.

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
    -- Acima do teto não sobra nada a acrescentar: a cota do mês é zero e o saldo não é derrubado.
    v_cota := LEAST(v_cota, GREATEST(v_teto - COALESCE(v_saldo, 0), 0));
  END IF;
  IF v_cota <= 0 THEN RETURN false; END IF;
  PERFORM public.ia_credito_lancar(p_carteira, 'renovacao_mensal', v_cota, 'renovacao:' || p_competencia::text,
    'fator_x', 'ia_creditos_renovar_mensal', NULL, NULL, NULL, p_competencia);
  RETURN true;
END;
$$;

-- Continua fora do alcance de quem esta na tela: so servico e job renovam.
REVOKE ALL ON FUNCTION public.ia_credito_renovar_carteira(text, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_credito_renovar_carteira(text, date, date) TO service_role;
