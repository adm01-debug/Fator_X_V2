-- VOLTA da 20261230040000_tentativa_de_login_fora_da_visita_anonima.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes. Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- A volta mantem a recusa da visita anonima (retirar isso reabre a escrita de
-- anonimo) e devolve apenas o COMMENT anterior.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.tentativas_de_login') IS NOT NULL THEN
    COMMENT ON TABLE public.tentativas_de_login IS NULL;
  END IF;
END $$;

COMMIT;
