-- E130 / recado 11560 do mural: o teto de gasto da IA passa a ser medido no banco e reservado antes da chamada.
--
-- Dois defeitos medidos no `llm-gateway` (PR #786):
--
-- 1. `tetoDeGasto` lia `usage_records` por PostgREST com `.select('cost_usd')` e somava no edge. A API
--    devolve no máximo 1000 linhas por requisição, então acima disso a soma fica MENOR que a real e o
--    teto não segura: o sistema gasta além do decidido sem ninguém perceber. A soma tem de acontecer no
--    banco, onde não existe limite de linhas.
--
-- 2. Duas chamadas simultâneas passavam juntas: as duas liam o mesmo total abaixo do teto, as duas
--    chamavam o modelo e só depois registravam o custo. Aqui entra a reserva: antes de chamar o modelo
--    o gateway reserva o custo MÁXIMO daquela chamada (tokens de entrada estimados + `max_tokens` de
--    saída, pelo preço do modelo). A soma que vale para o teto é custo gravado + reservas em aberto.
--    Reserva vencida (processo morreu no meio) deixa de contar depois de `validade_s`.
--
-- Nada aqui liga IA nem gasta sozinho: as funções só medem e reservam; quem chama o modelo é o gateway,
-- e ele continua recusando quando não consegue medir.

-- ─── Reservas ────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ia_reserva_gasto (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  UUID,
  modelo        TEXT NOT NULL,
  estimado_usd  NUMERIC NOT NULL CHECK (estimado_usd >= 0),
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em     TIMESTAMPTZ NOT NULL
);

COMMENT ON TABLE public.ia_reserva_gasto IS
  'Custo máximo reservado por uma chamada de modelo ainda em andamento. Conta no teto até ser liberada ou expirar.';

-- Uma reserva vencida nunca mais é consultada (o filtro é `expira_em > now()`), mas fica no disco para
-- auditoria; a limpeza é feita por quem reserva, sem job novo.
CREATE INDEX IF NOT EXISTS ia_reserva_gasto_expira_idx ON public.ia_reserva_gasto (expira_em);

ALTER TABLE public.ia_reserva_gasto ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_reserva_gasto FROM anon, authenticated;

-- ─── Soma do gasto ───────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ia_gasto_total()
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE((SELECT sum(cost_usd) FROM public.usage_records WHERE cost_usd IS NOT NULL), 0)::numeric;
$$;

COMMENT ON FUNCTION public.ia_gasto_total() IS
  'Soma todo o custo já gravado em usage_records, no servidor (sem o limite de 1000 linhas do PostgREST).';

CREATE OR REPLACE FUNCTION public.ia_reservas_em_aberto()
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE((SELECT sum(estimado_usd) FROM public.ia_reserva_gasto WHERE expira_em > now()), 0)::numeric;
$$;

COMMENT ON FUNCTION public.ia_reservas_em_aberto() IS
  'Soma das reservas ainda válidas: chamadas em andamento que já podem virar custo.';

-- ─── Reserva antes da chamada ────────────────────────────────────────────────────────────────────────
-- Devolve o id da reserva quando cabe no teto e NULL quando não cabe. O `pg_advisory_xact_lock` serializa
-- as reservas concorrentes: duas chamadas ao mesmo tempo não conseguem passar as duas pelo mesmo espaço.
CREATE OR REPLACE FUNCTION public.ia_reservar_gasto(
  p_estimado_usd NUMERIC,
  p_teto_usd     NUMERIC,
  p_modelo       TEXT DEFAULT '',
  p_workspace_id UUID DEFAULT NULL,
  p_validade_s   INTEGER DEFAULT 120
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_total NUMERIC;
  v_id    UUID;
BEGIN
  IF p_estimado_usd IS NULL OR p_estimado_usd < 0 THEN
    RAISE EXCEPTION 'estimativa_invalida';
  END IF;
  IF p_teto_usd IS NULL OR p_teto_usd <= 0 THEN
    RAISE EXCEPTION 'teto_invalido';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ia_teto_de_gasto'));

  -- Limpeza das reservas vencidas de quem reservou: a linha não conta mais no teto e não serve para nada.
  DELETE FROM public.ia_reserva_gasto WHERE expira_em <= now();

  SELECT public.ia_gasto_total() + public.ia_reservas_em_aberto() INTO v_total;

  IF v_total + p_estimado_usd > p_teto_usd THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.ia_reserva_gasto (workspace_id, modelo, estimado_usd, expira_em)
  VALUES (p_workspace_id, COALESCE(p_modelo, ''), p_estimado_usd,
          now() + make_interval(secs => GREATEST(COALESCE(p_validade_s, 120), 1)))
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.ia_reservar_gasto(numeric, numeric, text, uuid, integer) IS
  'Reserva o custo máximo de uma chamada quando ela cabe no teto; devolve NULL quando não cabe. Serializa concorrentes.';

CREATE OR REPLACE FUNCTION public.ia_liberar_gasto(p_reserva_id UUID)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_reserva_id IS NULL THEN RETURN false; END IF;
  DELETE FROM public.ia_reserva_gasto WHERE id = p_reserva_id;
  RETURN FOUND;
END;
$$;

COMMENT ON FUNCTION public.ia_liberar_gasto(uuid) IS
  'Libera a reserva depois que o custo real foi gravado em usage_records (ou quando a chamada falhou).';

-- ─── Permissões: só serviço ──────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.ia_gasto_total() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_reservas_em_aberto() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_reservar_gasto(numeric, numeric, text, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ia_liberar_gasto(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ia_gasto_total() TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_reservas_em_aberto() TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_reservar_gasto(numeric, numeric, text, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.ia_liberar_gasto(uuid) TO service_role;
