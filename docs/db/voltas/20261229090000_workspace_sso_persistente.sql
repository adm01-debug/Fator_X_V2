-- VOLTA da 20261229090000_workspace_sso_persistente.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes: cada passo so age se o objeto ainda existir.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Ela desfaz a persistencia de SSO do workspace e, quando recusa, PARA de verdade:
-- o RAISE abaixo nao fica solto, ha BEGIN/COMMIT envolvendo o bloco todo.

BEGIN;

DO $$
BEGIN
  -- A coluna carrega configuracao de login do cliente: se houver dado, a volta nao roda.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'workspaces' AND column_name = 'sso_config'
  ) AND EXISTS (
    SELECT 1 FROM public.workspaces WHERE sso_config IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'volta recusada: existe configuracao de SSO gravada em workspaces.sso_config; confira com o dono antes de remover';
  END IF;
END $$;

DROP POLICY IF EXISTS "workspace sso: so administrador do espaco altera" ON public.workspaces;
ALTER TABLE IF EXISTS public.workspaces DROP COLUMN IF EXISTS sso_config;
ALTER TABLE IF EXISTS public.workspaces DROP COLUMN IF EXISTS sso_configurado_em;

COMMIT;
