-- VOLTA da 20261229091000_workspace_data_residency.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes: cada passo so age se o objeto ainda existir.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql

BEGIN;

DO $$
BEGIN
  -- Residencia de dados e obrigacao contratual: se algum espaco escolheu regiao, a volta para.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'workspaces' AND column_name = 'data_residency'
  ) AND EXISTS (
    SELECT 1 FROM public.workspaces WHERE data_residency IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'volta recusada: existe residencia de dados escolhida em workspaces.data_residency; confira com o dono antes de remover';
  END IF;
END $$;

DROP POLICY IF EXISTS "workspace residencia: so administrador do espaco altera" ON public.workspaces;
ALTER TABLE IF EXISTS public.workspaces DROP COLUMN IF EXISTS data_residency;
ALTER TABLE IF EXISTS public.workspaces DROP COLUMN IF EXISTS data_residency_em;

COMMIT;
