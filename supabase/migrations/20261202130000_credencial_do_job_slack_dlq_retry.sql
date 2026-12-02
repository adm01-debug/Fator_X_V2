-- Etapa 006 do docs/qa/04-PLANO.md — credencial das chamadas agendadas, antes de
-- religar o JWT. Opcao (b) do plano (segredo dedicado, nao a service_role).
--
-- MEDIDO em producao em 02/12/2026 (schema-probe, cron.job): 26 jobs ativos, e
-- apenas UM monta chamada HTTP com o GUC inexistente:
--   jobid 3  slack-dlq-retry  */5 * * * *
--     net.http_post(..., 'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true))
-- e `select current_setting('app.settings.service_role_key', true) is null` -> true.
-- O header sai `Bearer ` vazio; o job so "funciona" porque as edges estavam
-- publicadas sem verificacao de JWT. Os outros 25 jobs sao SQL interno
-- (internal.*/public.*), nao fazem requisicao e nao dependem de credencial.
-- A lista de 12 jobs do achado CRON-01 vinha das migrations, nao do banco.
--
-- NAO inventa mecanismo novo: o repositorio ja tem o certo, e esta migration
-- apenas estende para mais um job --
--   internal.cron_tokens(name, token)              (token >= 32 chars)
--   public.verify_cron_token(_name, _token)         SECURITY DEFINER, compara no banco
--   internal.rotate_cron_token(_name)               rotacao
-- ja usado por `supabase/functions/crm-cadence-runner/index.ts:118-129` com o mesmo
-- cabecalho `x-cron-secret`. O valor e gerado pelo banco e nunca sai dele: a edge
-- manda o que recebeu e a RPC responde sim/nao.
--
-- Reversao: `SELECT cron.unschedule('slack-dlq-retry')` e reagendar com o comando
-- anterior (ver o historico deste arquivo), mais
-- `DELETE FROM internal.cron_tokens WHERE name = 'slack-dlq-retry'`.

INSERT INTO internal.cron_tokens (name, token)
VALUES ('slack-dlq-retry', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

-- Reagenda o job: sai o `Bearer ` vazio, entra o x-cron-secret lido do banco em
-- tempo de execucao (rotacionar passa a ser um UPDATE, sem reagendar nada).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'slack-dlq-retry') THEN
      PERFORM cron.unschedule('slack-dlq-retry');
    END IF;
    PERFORM cron.schedule(
      'slack-dlq-retry',
      '*/5 * * * *',
      $sql$
        SELECT net.http_post(
          url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/slack-dlq-retry',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'slack-dlq-retry')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$
    );
  END IF;
END $$;
