-- L08-048: nenhum job chamava `compute_cost_baselines` / `detect_cost_anomalies`.
-- Antes de agendar, dois defeitos medidos em producao (27/12/2026):
--  * `compute_cost_baselines` usa ON CONFLICT (workspace_id, scope, scope_id,
--    hour_of_day, day_of_week) e nao havia indice unico: toda execucao falhava
--    (cost_baselines esta vazia);
--  * `detect_cost_anomalies` sobrescrevia o custo observado com a media do
--    baseline, e o alerta saia com os dois valores iguais.

-- Volta: docs/db/voltas/20261228200800_custos_baselines_e_anomalias_agendados.sql
CREATE UNIQUE INDEX IF NOT EXISTS cost_baselines_escopo_uidx
  ON public.cost_baselines (workspace_id, scope, scope_id, hour_of_day, day_of_week)
  NULLS NOT DISTINCT;

CREATE OR REPLACE FUNCTION public.detect_cost_anomalies()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_alerts INTEGER := 0;
  v_hour INTEGER := EXTRACT(HOUR FROM now())::int;
  v_dow INTEGER := EXTRACT(DOW FROM now())::int;
  v_uid UUID := auth.uid();
  r RECORD;
  v_z NUMERIC;
  v_base NUMERIC;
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
    INTO v_z, v_base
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
    VALUES (r.workspace_id, 'agent', r.agent_id::text, r.agent_name, r.observed, v_base, v_z, v_severity);
    v_alerts := v_alerts + 1;
  END LOOP;

  RETURN jsonb_build_object('alerts_created', v_alerts, 'checked_at', now());
END;
$function$;

DO $$
BEGIN
  IF to_regnamespace('cron') IS NULL THEN
    RAISE NOTICE 'pg_cron ausente: jobs nao agendados';
    RETURN;
  END IF;
  -- nomes antigos de 20260418011629: sem isto os dois pares ficam ativos
  PERFORM cron.unschedule(jobid) FROM cron.job
   WHERE jobname IN ('cost-baselines-daily', 'cost-anomalies-15min');
  PERFORM cron.schedule('compute-cost-baselines-daily', '35 2 * * *',
    'SELECT public.compute_cost_baselines();');
  PERFORM cron.schedule('detect-cost-anomalies-hourly', '52 * * * *',
    'SELECT public.detect_cost_anomalies();');
END $$;
