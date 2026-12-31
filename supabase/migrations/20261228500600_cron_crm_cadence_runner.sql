-- L12-052: o `crm-cadence-runner` nunca foi agendado; as cadencias so andavam por
-- disparo manual.
--
-- LIGA ENVIO AUTOMATICO. So aplicar depois que o runner corrigido (e-mail e
-- WhatsApp nao contam como enviados) estiver na main.
--
-- Credencial: `x-cron-secret` lido de `internal.cron_tokens` (o token nasce na
-- 20260726203035), mesmo desenho do `rag-embed-backfill`. A edge precisa de
-- `verify_jwt = false` (supabase/config.toml) e confere o segredo ela mesma.
--
-- Reversao: `SELECT cron.unschedule('crm-cadence-runner')`.

-- Volta: docs/db/voltas/20261228500600_cron_crm_cadence_runner.sql
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'crm-cadence-runner') THEN
      PERFORM cron.unschedule('crm-cadence-runner');
    END IF;
    PERFORM cron.schedule(
      'crm-cadence-runner',
      '*/15 * * * *',
      $sql$
        SELECT net.http_post(
          url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/crm-cadence-runner',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'crm-cadence-runner')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$
    );
  END IF;
END $$;
