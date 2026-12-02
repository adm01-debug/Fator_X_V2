-- Etapas 008 e 006 do docs/qa/04-PLANO.md — credencial do job `cron-executor-tick`.
--
-- A migration 20261201020000 (resgate da PR #265) criou o tick montando o cabecalho
-- com `current_setting('app.settings.service_role_key', true)`, GUC que nenhuma
-- migration define -- medido nulo em producao em 02/12/2026. O header saia
-- `Bearer ` vazio e so "funcionava" porque a edge nao checava nada.
--
-- Agora o `cron-executor` exige identidade (`_shared/callerIdentity.ts`): ou o
-- cabecalho `x-cron-secret` conferido por `public.verify_cron_token`, ou um usuario
-- autenticado. Entao o token nasce aqui e o job e reagendado para apresenta-lo,
-- lendo-o em tempo de execucao -- rotacionar passa a ser
-- `SELECT internal.rotate_cron_token('cron-executor')`, sem reagendar.
--
-- Mesmo mecanismo de crm-cadence-runner e slack-dlq-retry. Nada de novo.

INSERT INTO internal.cron_tokens (name, token)
VALUES ('cron-executor', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cron-executor-tick') THEN
      PERFORM cron.unschedule('cron-executor-tick');
    END IF;
    PERFORM cron.schedule(
      'cron-executor-tick',
      '* * * * *',
      $sql$
        SELECT net.http_post(
          url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/cron-executor',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'cron-executor')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$
    );
  END IF;
END $$;
