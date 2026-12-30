-- L12-052: o `crm-cadence-runner` nunca foi agendado; as cadencias so andavam por
-- disparo manual.
--
-- DESLIGADO POR PADRAO (ordem do dono, 30/12/2026: nao se fala com cliente sem
-- liberacao dele). Esta migration agenda o job com cadencia inerte ('0 0 1 1 *'
-- com corpo 'SELECT 1;'), portanto nada e enviado ao aplica-la.
--
-- O que precisa existir ANTES de ligar de verdade:
--   1. o runner corrigido (e-mail e WhatsApp nao contam como enviados) na main;
--   2. o segredo x-cron-secret da edge crm-cadence-runner criado pelo dono;
--   3. liberacao escrita do dono para falar com cliente.
-- So entao troque a cadencia pelo disparo real, que esta conservado abaixo
-- comentado, ou rode o cron.schedule do bloco "-- disparo real".
--
-- Volta: docs/db/voltas/20261228500600_cron_crm_cadence_runner.sql.
--
-- Credencial: `x-cron-secret` lido de `internal.cron_tokens` (o token nasce na
-- 20260726203035), mesmo desenho do `rag-embed-backfill`. A edge precisa de
-- `verify_jwt = false` (supabase/config.toml) e confere o segredo ela mesma.
--
-- Reversao: `SELECT cron.unschedule('crm-cadence-runner')`.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'crm-cadence-runner') THEN
      PERFORM cron.unschedule('crm-cadence-runner');
    END IF;
    PERFORM cron.schedule(
      'crm-cadence-runner',
      '0 0 1 1 *',
      $sql$ SELECT 1; $sql$
    );
  END IF;
END $$;

-- disparo real (a ligar somente com a liberacao do dono):
--   SELECT cron.unschedule('crm-cadence-runner');
--   SELECT cron.schedule('crm-cadence-runner', '*/15 * * * *', $sql$
--     SELECT net.http_post(
--       url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/crm-cadence-runner',
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'crm-cadence-runner')
--       ),
--       body := '{}'::jsonb,
--       timeout_milliseconds := 25000
--     );
--   $sql$);
