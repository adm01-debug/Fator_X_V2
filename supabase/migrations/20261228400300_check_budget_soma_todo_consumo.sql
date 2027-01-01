-- L06-111 e L07-017: o teto de orcamento enxergava so agent_traces com agente.
--
--  * registrarConsumoLlm (_shared/ai-provider.ts) grava apenas em usage_records.
--    As linhas dele levam `metadata.prompt_tokens`; as do llm-gateway nao levam,
--    e o gateway ja e contado pelo trace. Somar so as primeiras evita dobrar.
--  * O gateway grava trace sem agente com o UUID zero, que a FK
--    agent_traces_agent_id_fkey recusa: o trace (e o custo) sumia. O trigger
--    troca por NULL sem exigir redeploy das edges.
--
-- Trace sem agente so entra na conta do workspace quando foi gravado pelo
-- servico ou por membro dele: a policy de INSERT por user_id nao confere
-- workspace_id.

-- Volta: docs/db/voltas/20261228400300_check_budget_soma_todo_consumo.sql
CREATE OR REPLACE FUNCTION public.agent_traces_sem_agente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.agent_id = '00000000-0000-0000-0000-000000000000'::uuid THEN
    NEW.agent_id := NULL;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_agent_traces_sem_agente ON public.agent_traces;
CREATE TRIGGER trg_agent_traces_sem_agente
  BEFORE INSERT ON public.agent_traces
  FOR EACH ROW EXECUTE FUNCTION public.agent_traces_sem_agente();

CREATE INDEX IF NOT EXISTS idx_agent_traces_ws_sem_agente
  ON public.agent_traces (workspace_id, created_at) WHERE agent_id IS NULL;

CREATE OR REPLACE FUNCTION public.check_budget(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_budget public.workspace_budgets%ROWTYPE;
  v_monthly_spend NUMERIC := 0;
  v_daily_spend NUMERIC := 0;
  v_monthly_pct NUMERIC := 0;
  v_daily_pct NUMERIC := 0;
  v_allowed BOOLEAN := true;
  v_reason TEXT := NULL;
  v_warning BOOLEAN := false;
BEGIN
  -- Escopo: usuario autenticado so consulta workspace do qual e membro.
  -- service_role (auth.uid() NULL) segue sem restricao — e o caller do gateway.
  IF auth.uid() IS NOT NULL
     AND p_workspace_id NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT * INTO v_budget FROM public.workspace_budgets WHERE workspace_id = p_workspace_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', true, 'configured', false);
  END IF;

  -- GREATEST: linha de custo negativo (gravavel pelo cliente) nao abate o teto
  SELECT COALESCE(SUM(GREATEST(g.cost_usd, 0)), 0),
         COALESCE(SUM(GREATEST(g.cost_usd, 0)) FILTER (WHERE g.created_at >= date_trunc('day', now())), 0)
    INTO v_monthly_spend, v_daily_spend
  FROM (
    SELECT t.cost_usd, t.created_at
      FROM public.agent_traces t
      JOIN public.agents a ON a.id = t.agent_id
     WHERE a.workspace_id = p_workspace_id
       AND t.created_at >= date_trunc('month', now())
    UNION ALL
    SELECT t.cost_usd, t.created_at
      FROM public.agent_traces t
     WHERE t.agent_id IS NULL
       AND t.workspace_id = p_workspace_id
       AND t.created_at >= date_trunc('month', now())
       AND (t.user_id IS NULL
            OR EXISTS (SELECT 1 FROM public.workspace_members wm
                        WHERE wm.workspace_id = p_workspace_id AND wm.user_id = t.user_id)
            OR EXISTS (SELECT 1 FROM public.workspaces w
                        WHERE w.id = p_workspace_id AND w.owner_id = t.user_id))
    UNION ALL
    SELECT u.cost_usd, u.created_at
      FROM public.usage_records u
     WHERE u.workspace_id = p_workspace_id
       AND u.record_type = 'llm_call'
       AND u.metadata ? 'prompt_tokens'
       AND u.created_at >= date_trunc('month', now())
  ) g;

  IF v_budget.monthly_limit_usd IS NOT NULL AND v_budget.monthly_limit_usd > 0 THEN
    v_monthly_pct := ROUND((v_monthly_spend / v_budget.monthly_limit_usd) * 100, 2);
  END IF;
  IF v_budget.daily_limit_usd IS NOT NULL AND v_budget.daily_limit_usd > 0 THEN
    v_daily_pct := ROUND((v_daily_spend / v_budget.daily_limit_usd) * 100, 2);
  END IF;

  IF v_budget.hard_stop THEN
    IF v_budget.monthly_limit_usd IS NOT NULL AND v_monthly_spend >= v_budget.monthly_limit_usd THEN
      v_allowed := false; v_reason := 'monthly_limit_exceeded';
    ELSIF v_budget.daily_limit_usd IS NOT NULL AND v_daily_spend >= v_budget.daily_limit_usd THEN
      v_allowed := false; v_reason := 'daily_limit_exceeded';
    END IF;
  END IF;

  IF v_monthly_pct >= v_budget.soft_threshold_pct OR v_daily_pct >= v_budget.soft_threshold_pct THEN
    v_warning := true;
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'configured', true,
    'reason', v_reason,
    'warning', v_warning,
    'hard_stop', v_budget.hard_stop,
    'monthly_spend', v_monthly_spend,
    'monthly_limit', v_budget.monthly_limit_usd,
    'monthly_pct', v_monthly_pct,
    'daily_spend', v_daily_spend,
    'daily_limit', v_budget.daily_limit_usd,
    'daily_pct', v_daily_pct,
    'soft_threshold_pct', v_budget.soft_threshold_pct
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.check_budget(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_budget(uuid) TO authenticated, service_role;

-- Agora que `usage_records` entra no teto, o consumo medido pelas edges (linha
-- `llm_call` com `prompt_tokens`, gravada com service_role) nao pode ser forjado,
-- alterado nem apagado pela API: um leitor travava o workspace inserindo um valor
-- alto, ou anulava o bloqueio com um negativo. Nenhuma tela altera ou apaga
-- `usage_records`; o que o llm-gateway e o exportador de traces gravam com a
-- sessao do usuario nao leva `prompt_tokens`.
DROP POLICY IF EXISTS usage_records_medicao_so_servidor ON public.usage_records;
CREATE POLICY usage_records_medicao_so_servidor ON public.usage_records
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT (record_type = 'llm_call' AND COALESCE(metadata ? 'prompt_tokens', false)));

DROP POLICY IF EXISTS usage_records_sem_alteracao ON public.usage_records;
CREATE POLICY usage_records_sem_alteracao ON public.usage_records
  AS RESTRICTIVE FOR UPDATE TO authenticated USING (false);

DROP POLICY IF EXISTS usage_records_sem_exclusao ON public.usage_records;
CREATE POLICY usage_records_sem_exclusao ON public.usage_records
  AS RESTRICTIVE FOR DELETE TO authenticated USING (false);

-- O trigger `trg_usage_update_budget` soma o valor em `budgets`. NOT VALID: nao
-- reexamina linha antiga.
ALTER TABLE public.usage_records DROP CONSTRAINT IF EXISTS usage_records_cost_nao_negativo;
ALTER TABLE public.usage_records
  ADD CONSTRAINT usage_records_cost_nao_negativo CHECK (cost_usd >= 0) NOT VALID;
