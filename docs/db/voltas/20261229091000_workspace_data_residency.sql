-- VOLTA da 20261229091000_workspace_data_residency.sql. Nao e migration: rodar a mao, com o dono.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Recusa quando algum espaco ja escolheu regiao: residencia de dados e obrigacao
-- contratual e nao se desfaz por engano.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.workspace_data_residency') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.workspace_data_residency) THEN
    RAISE EXCEPTION 'volta recusada: existe residencia de dados escolhida em workspace_data_residency; confira com o dono antes de remover';
  END IF;
END $$;

DROP POLICY IF EXISTS workspace_data_residency_escrita ON public.workspace_data_residency;
DROP POLICY IF EXISTS workspace_data_residency_leitura ON public.workspace_data_residency;
DROP TRIGGER IF EXISTS workspace_data_residency_updated_at ON public.workspace_data_residency;
DROP TABLE IF EXISTS public.workspace_data_residency;

COMMIT;
