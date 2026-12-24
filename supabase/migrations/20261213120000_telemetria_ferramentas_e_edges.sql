-- Telemetria de ferramenta por trace e de invocacao por edge function.
--
-- Por que esta migration existe:
--  1. `src/pages/SLODashboard.tsx:2328` tem o botao "Tool failures" desabilitado
--     com o texto "requer extensao do RPC get_slo_summary". A causa raiz nao e o
--     RPC: `agent_traces` nunca teve coluna de ferramenta (as 14 colunas vieram de
--     `20260330000001_schema_baseline.sql` + ALTER TABLEs posteriores; nenhuma
--     delas e `tool_*`). Sem coluna, nenhum RPC consegue agregar falha por
--     ferramenta.
--  2. Nao existia nenhuma tabela/view de invocacao de edge function:
--     `edge_function_slo` aparece em zero arquivos do repo. O SLO de edge
--     (latencia, taxa de erro por funcao) nao era medivel em lugar nenhum, mesmo
--     com ~60 edge functions em `supabase/functions/`.
--
-- Escrita: as edges escrevem com `service_role` (as policies abaixo nao tem
-- INSERT para `authenticated` de proposito -- telemetria nao e dado do usuario).
-- Leitura: `get_slo_summary` usa `user_id = auth.uid()` (ver
-- `20260417194852_e3380ce3-86c1-4f44-9259-aa54873de4cf.sql:48`); os dois RPCs
-- novos seguem exatamente a mesma regra, e a policy da tabela tambem.
--
-- Retencao: 90 dias para `edge_invocations`, o mesmo prazo de `agent_traces` e
-- `webhook_events` (docs/AUDITORIA-BACKEND-SENIOR.md, item D3). O expurgo usa
-- funcao propria em vez de reescrever `internal.purge_telemetry()`, que esta em
-- disputa com outra PR aberta -- evita clobber.

-- ============================================================================
-- 1. Colunas de ferramenta em `agent_traces`
-- ============================================================================
-- `tool_name`     : ferramenta chamada no turno (null quando o turno nao chamou).
-- `tool_success`  : resultado da chamada; NULL = chamou e nao reportou status.
-- `tool_latency_ms`: duracao da chamada da ferramenta, separada de `latency_ms`
--                   (que mede o turno inteiro, LLM incluido).
ALTER TABLE IF EXISTS public.agent_traces
  ADD COLUMN IF NOT EXISTS tool_name text,
  ADD COLUMN IF NOT EXISTS tool_success boolean,
  ADD COLUMN IF NOT EXISTS tool_latency_ms integer;

COMMENT ON COLUMN public.agent_traces.tool_name IS 'Ferramenta chamada no turno; NULL quando nenhuma foi chamada.';
<<<<<<< HEAD

COMMENT ON COLUMN public.agent_traces.tool_success IS 'Resultado da chamada de ferramenta; NULL quando nao reportado.';

=======
COMMENT ON COLUMN public.agent_traces.tool_success IS 'Resultado da chamada de ferramenta; NULL quando nao reportado.';
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
COMMENT ON COLUMN public.agent_traces.tool_latency_ms IS 'Duracao da chamada de ferramenta, separada de latency_ms (turno inteiro).';

-- Indice parcial: o dashboard filtra so as falhas. Indice completo em
-- `agent_traces` custaria caro numa tabela de telemetria que cresce todo dia.
CREATE INDEX IF NOT EXISTS idx_agent_traces_tool_falhas
  ON public.agent_traces (created_at DESC)
  WHERE tool_success IS FALSE;

-- ============================================================================
-- 2. Tabela de invocacao por edge function
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.edge_invocations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  function_name text NOT NULL,
  ok boolean NOT NULL DEFAULT true,
  status_code integer,
  latency_ms integer,
  workspace_id uuid,
  user_id uuid,
  agent_id uuid,
  trace_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.edge_invocations IS 'Uma linha por invocacao de edge function (telemetria de SLO). Retencao 90 dias.';

CREATE INDEX IF NOT EXISTS idx_edge_invocations_fn_created
  ON public.edge_invocations (function_name, created_at DESC);
<<<<<<< HEAD

CREATE INDEX IF NOT EXISTS idx_edge_invocations_user_created
  ON public.edge_invocations (user_id, created_at DESC);

=======
CREATE INDEX IF NOT EXISTS idx_edge_invocations_user_created
  ON public.edge_invocations (user_id, created_at DESC);
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE INDEX IF NOT EXISTS idx_edge_invocations_falhas
  ON public.edge_invocations (function_name, created_at DESC)
  WHERE ok IS FALSE;

ALTER TABLE public.edge_invocations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "edge_invocations do proprio usuario" ON public.edge_invocations;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE POLICY "edge_invocations do proprio usuario" ON public.edge_invocations
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.edge_invocations FROM anon, authenticated;
<<<<<<< HEAD

GRANT SELECT ON TABLE public.edge_invocations TO authenticated;

=======
GRANT SELECT ON TABLE public.edge_invocations TO authenticated;
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT ALL ON TABLE public.edge_invocations TO service_role;

-- ============================================================================
-- 3. View agregada (janela fixa de 24h; o RPC aceita qualquer janela)
-- ============================================================================
DROP VIEW IF EXISTS public.edge_function_slo;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
CREATE VIEW public.edge_function_slo
WITH (security_invoker = true)
AS
SELECT
  function_name,
  COUNT(*) AS invocacoes,
  COUNT(*) FILTER (WHERE NOT ok) AS falhas,
  CASE WHEN COUNT(*) > 0
       THEN ROUND((COUNT(*) FILTER (WHERE NOT ok))::numeric / COUNT(*) * 100, 2)
       ELSE 0 END AS taxa_erro_pct,
  COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_ms,
  COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_ms,
  COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p99_ms,
  MAX(created_at) AS ultima_invocacao
FROM public.edge_invocations
WHERE created_at >= now() - interval '24 hours'
GROUP BY function_name;

COMMENT ON VIEW public.edge_function_slo IS 'SLO de edge functions na janela de 24h. security_invoker: herda a policy de edge_invocations.';

REVOKE ALL ON TABLE public.edge_function_slo FROM anon, authenticated;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT SELECT ON TABLE public.edge_function_slo TO authenticated, service_role;

-- ============================================================================
-- 4. RPC: falhas por ferramenta
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_tool_failure_summary(p_window_hours integer DEFAULT 24)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_ferramenta jsonb := '[]'::jsonb;
  v_series jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE tool_success IS FALSE)
  INTO v_total, v_falhas
  FROM public.agent_traces
  WHERE user_id = v_user_id
    AND created_at >= v_since
    AND tool_name IS NOT NULL;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.chamadas DESC), '[]'::jsonb)
  INTO v_por_ferramenta
  FROM (
    SELECT
      tool_name,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE tool_success IS FALSE))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY tool_latency_ms), 0)::int AS p95_ms
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY tool_name
  ) f;

  SELECT COALESCE(jsonb_agg(row_to_json(h) ORDER BY h.bucket_hour), '[]'::jsonb)
  INTO v_series
  FROM (
    SELECT
      date_trunc('hour', created_at) AS bucket_hour,
      COUNT(*) AS chamadas,
      COUNT(*) FILTER (WHERE tool_success IS FALSE) AS falhas
    FROM public.agent_traces
    WHERE user_id = v_user_id
      AND created_at >= v_since
      AND tool_name IS NOT NULL
    GROUP BY 1
  ) h;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'chamadas', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_ferramenta', v_por_ferramenta,
    'timeseries', v_series,
    'disponivel', v_total > 0
  );
END;
$fn$;

COMMENT ON FUNCTION public.get_tool_failure_summary(int) IS 'Falhas por ferramenta nas traces do usuario autenticado. `disponivel=false` quando a instrumentacao ainda nao gravou nada.';

GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(int) TO authenticated, service_role;

-- ============================================================================
-- 5. RPC: SLO por edge function
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_edge_slo_summary(p_window_hours integer DEFAULT 24)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_total bigint := 0;
  v_falhas bigint := 0;
  v_taxa numeric := 0;
  v_por_funcao jsonb := '[]'::jsonb;
  v_since timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  v_since := now() - (p_window_hours || ' hours')::interval;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE NOT ok)
  INTO v_total, v_falhas
  FROM public.edge_invocations
  WHERE user_id = v_user_id
    AND created_at >= v_since;

  IF v_total > 0 THEN
    v_taxa := ROUND(v_falhas::numeric / v_total * 100, 2);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(f) ORDER BY f.falhas DESC, f.invocacoes DESC), '[]'::jsonb)
  INTO v_por_funcao
  FROM (
    SELECT
      function_name,
      COUNT(*) AS invocacoes,
      COUNT(*) FILTER (WHERE NOT ok) AS falhas,
      CASE WHEN COUNT(*) > 0
           THEN ROUND((COUNT(*) FILTER (WHERE NOT ok))::numeric / COUNT(*) * 100, 2)
           ELSE 0 END AS taxa_erro_pct,
      COALESCE(percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_ms,
      COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_ms,
      COALESCE(percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p99_ms,
      MAX(created_at) AS ultima_invocacao
    FROM public.edge_invocations
    WHERE user_id = v_user_id
      AND created_at >= v_since
    GROUP BY function_name
  ) f;

  RETURN jsonb_build_object(
    'window_hours', p_window_hours,
    'since', v_since,
    'invocacoes', v_total,
    'falhas', v_falhas,
    'taxa_erro_pct', v_taxa,
    'por_funcao', v_por_funcao,
    'disponivel', v_total > 0
  );
END;
$fn$;

COMMENT ON FUNCTION public.get_edge_slo_summary(int) IS 'SLO por edge function nas invocacoes do usuario autenticado. `disponivel=false` quando nao houve invocacao instrumentada.';

GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(int) TO authenticated, service_role;

-- ============================================================================
-- 6. Retencao de 90 dias (funcao propria + cron idempotente)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal.purge_edge_invocations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $fn$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.edge_invocations WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$fn$;

REVOKE ALL ON FUNCTION internal.purge_edge_invocations() FROM public, anon, authenticated;
<<<<<<< HEAD

=======
>>>>>>> e70e4e420 (feat: resgata o lote orfao de agentes e liga cada peca ao produto)
GRANT EXECUTE ON FUNCTION internal.purge_edge_invocations() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-edge-invocations-daily') THEN
      PERFORM cron.unschedule('purge-edge-invocations-daily');
    END IF;
    PERFORM cron.schedule(
      'purge-edge-invocations-daily',
      '35 3 * * *',
      'SELECT internal.purge_edge_invocations();'
    );
  END IF;
END;
$$;
