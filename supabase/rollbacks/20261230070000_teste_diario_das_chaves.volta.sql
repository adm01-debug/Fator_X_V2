-- Volta de 20261230070000_teste_diario_das_chaves.sql.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'teste-diario-das-chaves') THEN
      PERFORM cron.unschedule('teste-diario-das-chaves');
    END IF;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.teste_diario_das_chaves_cron();