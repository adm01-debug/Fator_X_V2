-- VOLTA da 20261229090000_workspace_sso_persistente.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - as tabelas public.workspace_sso_domains, public.workspace_sso_config nao existiam em producao; a volta as remove se estiverem vazias.

--
-- Pode rodar duas vezes (IF EXISTS / CREATE OR REPLACE). Nao apaga dado.
BEGIN;
-- Nenhuma das tabelas existia em producao em 30/12/2026. A volta so as apaga se
-- continuarem vazias: com dado dentro, aborta e avisa em vez de perder informacao.
DO $volta$
DECLARE
  _tab text;
  _n bigint;
BEGIN
  FOREACH _tab IN ARRAY ARRAY['workspace_sso_domains', 'workspace_sso_config']
  LOOP
    IF to_regclass('public.' || _tab) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('SELECT count(*) FROM public.%I', _tab) INTO _n;
    IF _n > 0 THEN
      RAISE EXCEPTION 'volta abortada: public.% tem % linha(s)', _tab, _n;
    END IF;
  END LOOP;
END
$volta$;

DROP TABLE IF EXISTS public.workspace_sso_domains CASCADE;
DROP TABLE IF EXISTS public.workspace_sso_config CASCADE;

COMMIT;
