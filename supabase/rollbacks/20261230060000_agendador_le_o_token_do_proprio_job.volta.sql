-- Desfazer 20261230060000: os tres jobs voltam a ler internal.cron_tokens direto
-- (comportamento anterior, que devolve NULL para o pg_cron) e a funcao some.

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
            'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = %L)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$, v_url || '/functions/v1/' || v_job.funcao, v_job.nome)
    );
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS internal.token_do_job(text);
