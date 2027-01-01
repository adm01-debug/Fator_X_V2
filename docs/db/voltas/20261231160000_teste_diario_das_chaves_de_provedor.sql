-- VOLTA de 20261231160000_teste_diario_das_chaves_de_provedor.sql
-- Desfaz, na ordem inversa: agendamento, funcao e o token que a migration criou.
-- O token sai junto com a funcao; o resto de `internal.cron_tokens` fica intacto.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('llm-gateway-chaves');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END
$$;

DROP FUNCTION IF EXISTS public.llm_gateway_chaves_cron();

DELETE FROM internal.cron_tokens WHERE name = 'llm-gateway-chaves';