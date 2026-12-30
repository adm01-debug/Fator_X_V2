-- VOLTA da 20261229091000_workspace_data_residency.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - as tabelas public.workspace_data_residency nao existiam em producao; a volta as remove se estiverem vazias.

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
  FOREACH _tab IN ARRAY ARRAY['workspace_data_residency']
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

DROP TABLE IF EXISTS public.workspace_data_residency CASCADE;

COMMIT;
