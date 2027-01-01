-- VOLTA de 20261228200800_custos_baselines_e_anomalias_agendados.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- indice criado por esta migration:
DROP INDEX IF EXISTS public.cost_baselines_escopo_uidx;
SELECT cron.unschedule('cost-baselines-daily') FROM cron.job WHERE jobname = 'cost-baselines-daily';
SELECT cron.unschedule('cost-anomalies-15min') FROM cron.job WHERE jobname = 'cost-anomalies-15min';
SELECT cron.unschedule('compute-cost-baselines-daily') FROM cron.job WHERE jobname = 'compute-cost-baselines-daily';
SELECT cron.unschedule('detect-cost-anomalies-hourly') FROM cron.job WHERE jobname = 'detect-cost-anomalies-hourly';

-- public.detect_cost_anomalies: definicao anterior, de 20261129010000_custo_anomalias_escopo_chamador.sql
CREATE OR REPLACE FUNCTION public.detect_cost_anomalies()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_alerts INTEGER := 0;
  v_hour INTEGER := EXTRACT(HOUR FROM now())::int;
  v_dow INTEGER := EXTRACT(DOW FROM now())::int;
  v_uid UUID := auth.uid();
  r RECORD;
  v_z NUMERIC;
  v_severity TEXT;
BEGIN
  FOR r IN
    SELECT
      a.workspace_id,
      a.id AS agent_id,
      a.name AS agent_name,
      SUM(t.cost_usd) AS observed
    FROM public.agent_traces t
    JOIN public.agents a ON a.id = t.agent_id
    WHERE t.created_at >= now() - interval '1 hour'
      AND t.cost_usd IS NOT NULL
      AND a.workspace_id IS NOT NULL
      AND (v_uid IS NULL OR a.workspace_id IN (SELECT public.get_user_workspace_ids(v_uid)))
    GROUP BY a.workspace_id, a.id, a.name
    HAVING SUM(t.cost_usd) > 0.10
  LOOP
    -- find baseline for this agent
    SELECT
      CASE WHEN cb.stddev_cost_usd > 0
        THEN (r.observed - cb.avg_cost_usd) / cb.stddev_cost_usd
        ELSE 0
      END,
      cb.avg_cost_usd
    INTO v_z, r.observed
    FROM public.cost_baselines cb
    WHERE cb.workspace_id = r.workspace_id
      AND cb.scope = 'agent'
      AND cb.scope_id = r.agent_id::text
      AND cb.hour_of_day = v_hour
      AND cb.day_of_week = v_dow
      AND cb.sample_count >= 3
    LIMIT 1;

    IF v_z IS NULL OR v_z < 2 THEN CONTINUE; END IF;

    v_severity := CASE WHEN v_z >= 3 THEN 'critical' WHEN v_z >= 2 THEN 'warning' ELSE 'info' END;

    -- Avoid duplicate alerts within 1 hour
    IF EXISTS (
      SELECT 1 FROM public.cost_alerts
      WHERE workspace_id = r.workspace_id
        AND scope = 'agent'
        AND scope_id = r.agent_id::text
        AND triggered_at >= now() - interval '1 hour'
    ) THEN CONTINUE; END IF;

    INSERT INTO public.cost_alerts (workspace_id, scope, scope_id, scope_label, observed_cost_usd, baseline_cost_usd, z_score, severity)
    VALUES (r.workspace_id, 'agent', r.agent_id::text, r.agent_name, r.observed,
            (SELECT avg_cost_usd FROM public.cost_baselines WHERE workspace_id = r.workspace_id AND scope='agent' AND scope_id=r.agent_id::text AND hour_of_day=v_hour AND day_of_week=v_dow LIMIT 1),
            v_z, v_severity);
    v_alerts := v_alerts + 1;
  END LOOP;

  RETURN jsonb_build_object('alerts_created', v_alerts, 'checked_at', now());
END;
$$;
