-- VOLTA de 20261228400300_check_budget_soma_todo_consumo.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- public.agent_traces_sem_agente: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.agent_traces_sem_agente CASCADE;
-- A funcao de trigger nasce no schema public via default privileges do role postgres:
-- sem o REVOKE ela ficaria executavel por PUBLIC (anon incluido).
REVOKE ALL ON FUNCTION public.agent_traces_sem_agente() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.agent_traces_sem_agente() TO service_role;
-- policy "usage_records_medicao_so_servidor" ON public.usage_records: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "usage_records_medicao_so_servidor" ON public.usage_records;
-- policy "usage_records_sem_alteracao" ON public.usage_records: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "usage_records_sem_alteracao" ON public.usage_records;
-- policy "usage_records_sem_exclusao" ON public.usage_records: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "usage_records_sem_exclusao" ON public.usage_records;
-- trigger da migration:
DROP TRIGGER IF EXISTS trg_agent_traces_sem_agente ON public.agent_traces;
-- indice criado por esta migration:
DROP INDEX IF EXISTS public.idx_agent_traces_ws_sem_agente;
-- trava da migration:
-- constraint usage_records_cost_nao_negativo: criada pela migration.
ALTER TABLE public.usage_records DROP CONSTRAINT IF EXISTS usage_records_cost_nao_negativo;

-- public.check_budget: definicao anterior, de 20261129006000_check_budget_guarda_escopo.sql
CREATE OR REPLACE FUNCTION public.check_budget(p_workspace_id UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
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

  SELECT COALESCE(SUM(t.cost_usd), 0) INTO v_monthly_spend
    FROM public.agent_traces t JOIN public.agents a ON a.id = t.agent_id
    WHERE a.workspace_id = p_workspace_id AND t.created_at >= date_trunc('month', now()) AND t.cost_usd IS NOT NULL;
  SELECT COALESCE(SUM(t.cost_usd), 0) INTO v_daily_spend
    FROM public.agent_traces t JOIN public.agents a ON a.id = t.agent_id
    WHERE a.workspace_id = p_workspace_id AND t.created_at >= date_trunc('day', now()) AND t.cost_usd IS NOT NULL;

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
$$;
