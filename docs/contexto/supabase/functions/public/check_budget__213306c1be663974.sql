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
$function$
