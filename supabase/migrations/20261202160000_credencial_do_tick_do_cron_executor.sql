-- Etapa 008 do docs/qa/04-PLANO.md — lado do banco do portao de identidade do
-- `cron-executor`. Precisa entrar JUNTO com a mudanca da edge: a partir dela o
-- handler exige identidade, e o job hoje manda `Authorization: Bearer ` vazio.
--
-- MEDIDO em producao em 02/12/2026 (schema-probe, cron.job): o job
-- `cron-executor-tick` (`* * * * *`, agendado por
-- 20261201020000_agendar_cron_executor.sql) monta a chamada com
--   'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
-- e esse GUC nao existe no banco (`is null` -> true), entao o header sai vazio.
--
-- MEDIDO em producao em 02/12/2026T13:48Z, em `net._http_response`: o tick NAO
-- esta funcionando -- ele recebe 401 `{"code":"UNAUTHORIZED_NO_AUTH_HEADER"}` a
-- cada minuto (134 respostas, de 11:35 a 13:48, a janela inteira que a tabela
-- retem). O agendamento de tarefas esta morto em producao hoje: nenhum tick
-- chega ao handler. Mandar `Authorization` vazio e pior que nao mandar nenhum --
-- o gateway recusa antes de rotear.
--
-- MEDIDO no mesmo lugar, para o padrao que esta migration adota: o job
-- `slack-dlq-retry` (`*/5 * * * *`, migration 20261202130000) manda
-- `x-cron-secret` e NENHUM `Authorization`, e responde 200 `{"processed":0}`
-- (72 respostas, ate 13:45). O padrao esta provado em producao; quem defende a
-- edge e o portao do proprio handler (`identifyCaller`), nao o gateway.
--
-- Mesmo mecanismo das etapas 006/009/015/019, nao um novo:
--   internal.cron_tokens(name, token)        token gerado pelo banco, >= 32 chars
--   public.verify_cron_token(_name, _token)  SECURITY DEFINER, compara no banco
--   internal.rotate_cron_token(_name)        rotacao sem reagendar o job
-- O valor nunca sai do banco: a edge repassa o que recebeu e a RPC responde sim/nao.
-- Token por job de proposito: um token vazado nao serve para disparar outro job.
--
-- Reversao: `SELECT cron.unschedule('cron-executor-tick')` e reagendar com o
-- comando de 20261201020000 (historico), mais
-- `DELETE FROM internal.cron_tokens WHERE name = 'cron-executor-tick'`.

INSERT INTO internal.cron_tokens (name, token)
VALUES ('cron-executor-tick', encode(gen_random_bytes(32), 'hex'))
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
            'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'cron-executor-tick')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$
    );
  END IF;
END $$;
