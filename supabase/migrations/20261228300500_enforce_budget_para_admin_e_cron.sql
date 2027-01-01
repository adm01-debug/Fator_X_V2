-- L08-072 / L07-083: `enforce_budget` nao tinha cron nem EXECUTE para a tela
-- (budgetService.enforceBudget era negado). Passa a aceitar a sessao do usuario,
-- restrita aos workspaces que ele administra; sem auth.uid() (pg_cron,
-- service_role) continua varrendo todos. O gasto passa a vir de `check_budget`
-- (L06-102, 20261228400300), em vez de uma segunda soma so de agent_traces.

-- Volta: docs/db/voltas/20261228300500_enforce_budget_para_admin_e_cron.sql
CREATE OR REPLACE FUNCTION public.enforce_budget()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r RECORD;
  v_check JSONB;
  v_monthly NUMERIC; v_daily NUMERIC;
  v_monthly_pct NUMERIC; v_daily_pct NUMERIC;
  v_blocked INTEGER := 0; v_warned INTEGER := 0; v_paused INTEGER := 0;
  v_paused_count INTEGER;
BEGIN
  FOR r IN SELECT * FROM public.workspace_budgets b
            WHERE auth.uid() IS NULL OR public.is_workspace_admin(auth.uid(), b.workspace_id)
  LOOP
    -- mesma soma que o gateway usa para bloquear (check_budget)
    v_check := public.check_budget(r.workspace_id);
    -- Teto do numeric(12,4) de budget_events: valor absurdo não pode abortar o laço dos outros workspaces.
    v_monthly := LEAST((v_check->>'monthly_spend')::numeric, 99999999.9999);
    v_daily := LEAST((v_check->>'daily_spend')::numeric, 99999999.9999);

    -- teto de budget_events.pct_used, numeric(6,2): sem ele um unico workspace
    -- muito acima do limite estourava o INSERT e nenhum outro era conferido
    v_monthly_pct := CASE WHEN r.monthly_limit_usd > 0 THEN LEAST(ROUND((v_monthly/r.monthly_limit_usd)*100,2), 9999.99) ELSE 0 END;
    v_daily_pct := CASE WHEN r.daily_limit_usd > 0 THEN LEAST(ROUND((v_daily/r.daily_limit_usd)*100,2), 9999.99) ELSE 0 END;

    -- Hard block (monthly)
    IF r.hard_stop AND r.monthly_limit_usd IS NOT NULL AND v_monthly >= r.monthly_limit_usd THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='hard_block' AND period='monthly' AND triggered_at >= date_trunc('month', now())) THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'hard_block','monthly',v_monthly,r.monthly_limit_usd,v_monthly_pct);
        UPDATE public.agents SET status='paused' WHERE workspace_id=r.workspace_id AND status='active';
        GET DIAGNOSTICS v_paused_count = ROW_COUNT;
        IF v_paused_count > 0 THEN
          INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used,metadata)
            VALUES(r.workspace_id,'agent_paused','monthly',v_monthly,r.monthly_limit_usd,v_monthly_pct,jsonb_build_object('paused_count',v_paused_count));
          v_paused := v_paused + v_paused_count;
        END IF;
        v_blocked := v_blocked + 1;
      END IF;
    -- Hard block (daily)
    ELSIF r.hard_stop AND r.daily_limit_usd IS NOT NULL AND v_daily >= r.daily_limit_usd THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='hard_block' AND period='daily' AND triggered_at >= date_trunc('day', now())) THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'hard_block','daily',v_daily,r.daily_limit_usd,v_daily_pct);
        v_blocked := v_blocked + 1;
      END IF;
    -- Soft warning
    ELSIF v_monthly_pct >= r.soft_threshold_pct AND r.monthly_limit_usd IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='soft_warning' AND period='monthly' AND triggered_at >= now() - interval '6 hours') THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'soft_warning','monthly',v_monthly,r.monthly_limit_usd,v_monthly_pct);
        v_warned := v_warned + 1;
      END IF;
    ELSIF v_daily_pct >= r.soft_threshold_pct AND r.daily_limit_usd IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.budget_events WHERE workspace_id=r.workspace_id AND event_type='soft_warning' AND period='daily' AND triggered_at >= now() - interval '6 hours') THEN
        INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used)
          VALUES(r.workspace_id,'soft_warning','daily',v_daily,r.daily_limit_usd,v_daily_pct);
        v_warned := v_warned + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('blocked',v_blocked,'warned',v_warned,'agents_paused',v_paused,'checked_at',now());
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.enforce_budget() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_budget() TO authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('enforce-budget', '4,19,34,49 * * * *', 'SELECT public.enforce_budget();');
  END IF;
END $$;
