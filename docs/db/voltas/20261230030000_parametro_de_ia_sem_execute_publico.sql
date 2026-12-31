-- VOLTA da 20261230030000_parametro_de_ia_sem_execute_publico.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes. Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- A volta NAO devolve EXECUTE ao papel publico: tirar permissao de anonimo e sempre
-- mais seguro e nada quebra. So restaura o grant de `authenticated`, que e o que
-- a aplicacao usa hoje.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname IN ('parametros_do_plano_de_ia', 'parametro_de_ia')
  ) THEN
    GRANT EXECUTE ON FUNCTION public.parametros_do_plano_de_ia(text) TO authenticated;
  END IF;
EXCEPTION WHEN undefined_function THEN
  RAISE NOTICE 'funcao parametros_do_plano_de_ia nao existe: nada a restaurar';
END $$;

REVOKE EXECUTE ON FUNCTION public.parametros_do_plano_de_ia(text) FROM PUBLIC, anon;

COMMIT;
