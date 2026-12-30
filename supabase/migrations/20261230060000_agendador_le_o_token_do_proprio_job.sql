-- 3) O agendador volta a acertar o segredo dos seus proprios jobs
--
-- Medido em producao em 30/12/2026, `edge_invocations`: `cron-executor` responde 401
-- em 3 de cada 4 chamadas desde 22/12 -- 18.885 falhas contra 11.575 sucessos.
-- `slack-dlq-retry` e `rag-embed-backfill`, na mesma forma.
--
-- Causa: os jobs `cron-executor-tick`, `slack-dlq-retry` e `rag-embed-backfill` montam o
-- cabecalho `x-cron-secret` com `(SELECT token FROM internal.cron_tokens WHERE name = ...)`,
-- e o pg_cron executa como `postgres`. `internal.cron_tokens` nao tem GRANT para ninguem
-- (20260726203035: `REVOKE ALL ... FROM PUBLIC`) e `postgres` nao e o dono da tabela, entao
-- a subconsulta devolve NULL, o cabecalho sai vazio e `identifyCaller` recusa. A chamada que
-- aparece como 200 e a do usuario na tela, nao do job.
--
-- Conserto: uma funcao que devolve o token do job com `SECURITY DEFINER`, e os jobs passam a
-- chamar a funcao em vez de ler a tabela. O token continua sem saida por SELECT: a funcao so
-- responde quando `current_user` e `postgres` (o dono do agendador) ou quando o schema de
-- trabalho e `cron`; `anon`/`authenticated` recebem NULL, e nenhum deles tem EXECUTE.
--
-- Idempotente: recria a funcao e reagenda os tres jobs com o mesmo nome.

CREATE OR REPLACE FUNCTION internal.token_do_job(_nome text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = internal, pg_catalog
AS $$
DECLARE
  v_token text;
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin')
     AND coalesce(current_setting('search_path', true), '') NOT LIKE '%cron%' THEN
    RETURN NULL;
  END IF;

  SELECT t.token INTO v_token FROM internal.cron_tokens t WHERE t.name = _nome;
  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION internal.token_do_job(text) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_url text := COALESCE(
    current_setting('app.settings.supabase_url', true),
    'https://qdlnzopxrlsoljcrcmzv.supabase.co'
  );
  v_job record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RETURN;
  END IF;

  FOR v_job IN
    SELECT * FROM (VALUES
      ('cron-executor-tick', '* * * * *',    'cron-executor'),
      ('slack-dlq-retry',    '*/5 * * * *',  'slack-dlq-retry'),
      ('rag-embed-backfill', '*/15 * * * *', 'rag-embed-backfill')
    ) AS t(nome, agenda, funcao)
  LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = v_job.nome) THEN
      PERFORM cron.unschedule(v_job.nome);
    END IF;

    PERFORM cron.schedule(
      v_job.nome,
      v_job.agenda,
      format($sql$
        SELECT net.http_post(
          url := %L,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', internal.token_do_job(%L)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$, v_url || '/functions/v1/' || v_job.funcao, v_job.nome)
    );
  END LOOP;
END $$;
