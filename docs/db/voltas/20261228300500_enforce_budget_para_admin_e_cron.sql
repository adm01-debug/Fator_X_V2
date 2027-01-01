BEGIN;
-- VOLTA de 20261228300500_enforce_budget_para_admin_e_cron.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
SELECT cron.unschedule('enforce-budget') FROM cron.job WHERE jobname = 'enforce-budget';

-- public.enforce_budget: definicao anterior, de 20261126230000_recuperar_funcoes_e_triggers.sql
CREATE OR REPLACE FUNCTION public.enforce_budget()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  r RECORD;
  v_monthly NUMERIC; v_daily NUMERIC;
  v_monthly_pct NUMERIC; v_daily_pct NUMERIC;
  v_blocked INTEGER := 0; v_warned INTEGER := 0; v_paused INTEGER := 0;
  v_paused_count INTEGER;
BEGIN
  FOR r IN SELECT * FROM public.workspace_budgets LOOP
    SELECT COALESCE(SUM(t.cost_usd),0) INTO v_monthly
      FROM public.agent_traces t JOIN public.agents a ON a.id=t.agent_id
      WHERE a.workspace_id=r.workspace_id AND t.created_at >= date_trunc('month', now()) AND t.cost_usd IS NOT NULL;
    SELECT COALESCE(SUM(t.cost_usd),0) INTO v_daily
      FROM public.agent_traces t JOIN public.agents a ON a.id=t.agent_id
      WHERE a.workspace_id=r.workspace_id AND t.created_at >= date_trunc('day', now()) AND t.cost_usd IS NOT NULL;

    v_monthly_pct := CASE WHEN r.monthly_limit_usd > 0 THEN ROUND((v_monthly/r.monthly_limit_usd)*100,2) ELSE 0 END;
    v_daily_pct := CASE WHEN r.daily_limit_usd > 0 THEN ROUND((v_daily/r.daily_limit_usd)*100,2) ELSE 0 END;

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
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_budget() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_budget() TO service_role;

COMMIT;
