-- VOLTA da 20261229181100_parametros_do_plano_de_ia.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes: cada passo so age se o objeto ainda existir.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Desfaz o que esta PR acrescentou nela (os parametros de plano de IA por tabela);
-- o corpo anterior das funcoes fica em docs/db/voltas/ do commit 20261229181100
-- quando a main ja o aplicou — aqui so removemos o que esta entrega criou.

BEGIN;

DROP TABLE IF EXISTS public.plano_de_ia_parametros;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'parametros_do_plano_de_ia'
  ) THEN
    DROP FUNCTION public.parametros_do_plano_de_ia(text);
  END IF;
END $$;

COMMIT;
