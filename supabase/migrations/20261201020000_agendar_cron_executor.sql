-- ============================================================================
-- Liga o `cron-executor` a um agendamento real (auditoria 2026-12-01)
--
-- `supabase/functions/cron-executor/index.ts` e a edge que executa os
-- agendamentos do produto (tabela `cron_schedules`: edge_function, webhook,
-- workflow, agent). Medido no repo: NENHUM pg_cron, trigger ou workflow do
-- GitHub a chamava - nem antes da correcao dos cases `workflow`/`agent`, que
-- declaravam sucesso sem executar nada.
--
-- Efeito: o recurso de agendamento existia na tela, gravava a linha em
-- `cron_schedules` e nunca rodava. Esta migration fecha o ciclo chamando a
-- edge a cada minuto; a propria edge filtra quais schedules estao vencidos
-- por `next_run_at`.
--
-- Idempotente: desagenda antes de agendar.
-- ============================================================================

DO $$
DECLARE
  project_url TEXT := COALESCE(
    current_setting('app.settings.supabase_url', true),
    'https://qdlnzopxrlsoljcrcmzv.supabase.co'
  );
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cron-executor-tick') THEN
      PERFORM cron.unschedule('cron-executor-tick');
    END IF;
    PERFORM cron.schedule(
      'cron-executor-tick',
      '* * * * *',
      format($sql$
        SELECT net.http_post(
          url := '%s/functions/v1/cron-executor',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$, project_url)
    );
  END IF;
END $$;
