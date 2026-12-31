-- VOLTA da 20261229090000_workspace_sso_persistente.sql. Nao e migration: rodar a mao, com o dono.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Recusa quando ja houver configuracao ou dominio de SSO gravado: apagar isso desliga
-- o login corporativo de um cliente. Com as tabelas vazias, remove tudo o que ela criou.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.workspace_sso_config') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.workspace_sso_config) THEN
    RAISE EXCEPTION 'volta recusada: existe configuracao de SSO gravada em workspace_sso_config; confira com o dono antes de remover';
  END IF;
  IF to_regclass('public.workspace_sso_domains') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.workspace_sso_domains) THEN
    RAISE EXCEPTION 'volta recusada: existem dominios de SSO gravados em workspace_sso_domains; confira com o dono antes de remover';
  END IF;
END $$;

DROP POLICY IF EXISTS workspace_sso_domains_escrita ON public.workspace_sso_domains;
DROP POLICY IF EXISTS workspace_sso_domains_leitura ON public.workspace_sso_domains;
DROP POLICY IF EXISTS workspace_sso_config_escrita  ON public.workspace_sso_config;
DROP POLICY IF EXISTS workspace_sso_config_leitura  ON public.workspace_sso_config;
DROP TRIGGER IF EXISTS workspace_sso_config_updated_at ON public.workspace_sso_config;
DROP INDEX IF EXISTS public.workspace_sso_domains_ws_idx;
DROP INDEX IF EXISTS public.workspace_sso_domains_global_uk;
DROP TABLE IF EXISTS public.workspace_sso_domains;
DROP TABLE IF EXISTS public.workspace_sso_config;

COMMIT;
