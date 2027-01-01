-- L08-049 / L08-004: `alert_rules` era gravada pela tela e nada a avaliava.
-- A cada 5 min avalia as regras ligadas sobre `agent_traces` e grava em
-- `alerts` (lida pelo sino e pela tela de monitoramento), respeitando
-- cooldown_minutes (60 quando vazio). As metricas seguem src/lib/alertMetrics.ts
-- e as do AlertRulesPanel. Sem execucao na janela nao ha alerta.
-- Canais email/webhook da regra nao sao disparados aqui.

-- Volta: docs/db/voltas/20261228300600_avaliador_de_regras_de_alerta.sql
CREATE OR REPLACE FUNCTION internal.avaliar_regras_de_alerta()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.alert_rules%ROWTYPE;
  v_agg text;
  v_janela integer;
  v_valor numeric;
  v_criados integer := 0;
BEGIN
  FOR r IN
    SELECT * FROM public.alert_rules a
     WHERE a.is_enabled
       AND a.threshold IS NOT NULL
       -- regra sem workspace (o UPDATE permite) so vale para agente do proprio
       -- autor; senao mediria o agente de outro inquilino
       AND (a.workspace_id IS NOT NULL
            OR EXISTS (SELECT 1 FROM public.agents dono
                        WHERE dono.id = a.agent_id AND dono.user_id = a.user_id))
       AND (a.last_triggered_at IS NULL
            OR a.last_triggered_at <= now() - make_interval(mins => COALESCE(a.cooldown_minutes, 60)))
     FOR UPDATE SKIP LOCKED
  LOOP
    v_janela := COALESCE(r.window_minutes, 60);
    -- o AlertRulesPanel nao escolhe agregacao (a coluna nasce 'avg'): custo e
    -- tokens sao o total da janela
    v_agg := CASE WHEN r.metric IN ('cost_usd', 'cost_window', 'tokens_used') THEN 'sum'
                  ELSE r.aggregation END;

    WITH t AS (
      SELECT tr.*
        FROM public.agent_traces tr
        LEFT JOIN public.agents ag ON ag.id = tr.agent_id
       WHERE tr.created_at >= now() - make_interval(mins => v_janela)
         AND (r.agent_id IS NULL OR tr.agent_id = r.agent_id)
         AND (r.workspace_id IS NULL OR COALESCE(ag.workspace_id, tr.workspace_id) = r.workspace_id)
    ),
    -- uma amostra por linha; custo por execucao agrupa por sessao
    v AS (
      SELECT CASE r.metric
               WHEN 'latency_ms' THEN NULLIF(t.latency_ms, 0)::numeric
               WHEN 'cost_usd' THEN t.cost_usd
               WHEN 'cost_window' THEN t.cost_usd
               WHEN 'tokens_used' THEN t.tokens_used::numeric
               WHEN 'memory_mb' THEN
                 CASE WHEN jsonb_typeof(t.metadata->'memory_mb') = 'number'
                      THEN (t.metadata->>'memory_mb')::numeric END
             END AS x
        FROM t WHERE r.metric <> 'cost_per_exec'
      UNION ALL
      SELECT SUM(COALESCE(t.cost_usd, 0)) FROM t WHERE r.metric = 'cost_per_exec'
       GROUP BY COALESCE(t.session_id, t.id::text)
    )
    SELECT CASE
             WHEN r.metric IN ('error_count', 'error_rate', 'tool_failures_count', 'tool_failure_rate') THEN (
               SELECT CASE r.metric
                        WHEN 'error_count' THEN count(*) FILTER (WHERE t.level = 'error')::numeric
                        WHEN 'error_rate' THEN
                          100.0 * count(*) FILTER (WHERE t.level = 'error') / NULLIF(count(*), 0)
                        WHEN 'tool_failures_count' THEN
                          count(*) FILTER (WHERE t.event = 'tool.call' AND t.level = 'error')::numeric
                        ELSE
                          100.0 * count(*) FILTER (WHERE t.event = 'tool.call' AND t.level = 'error')
                          / NULLIF(count(*) FILTER (WHERE t.event = 'tool.call'), 0)
                      END
                 FROM t HAVING count(*) > 0)
             ELSE (
               SELECT CASE
                        WHEN v_agg = 'sum' THEN SUM(v.x)
                        WHEN v_agg = 'max' THEN MAX(v.x)
                        WHEN v_agg = 'min' THEN MIN(v.x)
                        WHEN v_agg = 'count' THEN NULLIF(count(v.x), 0)
                        WHEN v_agg = 'p95' THEN
                          (percentile_disc(0.95) WITHIN GROUP (ORDER BY v.x))
                        WHEN v_agg = 'p99' THEN
                          (percentile_disc(0.99) WITHIN GROUP (ORDER BY v.x))
                        ELSE AVG(v.x)
                      END
                 FROM v)
           END
      INTO v_valor;

    CONTINUE WHEN v_valor IS NULL;
    CONTINUE WHEN NOT COALESCE(CASE r.operator
      WHEN '>' THEN v_valor > r.threshold
      WHEN '>=' THEN v_valor >= r.threshold
      WHEN '<' THEN v_valor < r.threshold
      WHEN '<=' THEN v_valor <= r.threshold
      WHEN '==' THEN v_valor = r.threshold
    END, false);

    INSERT INTO public.alerts (workspace_id, agent_id, user_id, title, message, severity, is_resolved)
    VALUES (
      r.workspace_id, r.agent_id,
      -- quem saiu do workspace nao continua recebendo os numeros dele
      CASE WHEN r.workspace_id IS NULL
             OR EXISTS (SELECT 1 FROM public.workspace_members m
                         WHERE m.workspace_id = r.workspace_id AND m.user_id = r.user_id)
             OR EXISTS (SELECT 1 FROM public.workspaces w
                         WHERE w.id = r.workspace_id AND w.owner_id = r.user_id)
           THEN r.user_id END,
      COALESCE(NULLIF(r.name, ''), 'Regra de alerta'),
      format('%s = %s (limite %s %s, janela de %s min)',
             r.metric, round(v_valor, 4), r.operator, r.threshold, v_janela),
      CASE WHEN r.severity IN ('info', 'warning', 'critical') THEN r.severity ELSE 'warning' END,
      false
    );
    UPDATE public.alert_rules SET last_triggered_at = now() WHERE id = r.id;
    v_criados := v_criados + 1;
  END LOOP;
  RETURN v_criados;
END;
$$;

REVOKE ALL ON FUNCTION internal.avaliar_regras_de_alerta() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('avaliar-regras-de-alerta', '2-59/5 * * * *',
                          'SELECT internal.avaliar_regras_de_alerta();');
  END IF;
END $$;
