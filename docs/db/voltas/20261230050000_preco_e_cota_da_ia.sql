-- VOLTA da 20261230050000_preco_e_cota_da_ia.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes. Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Recusa se ja houver consumo medido com o preco novo: remover a coluna apagaria
-- historico de cobranca. Com as colunas vazias, remove.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'preco_ia' AND column_name = 'cota_tokens'
  ) AND EXISTS (SELECT 1 FROM public.preco_ia WHERE cota_tokens IS NOT NULL) THEN
    RAISE EXCEPTION 'volta recusada: existe cota de tokens gravada em preco_ia.cota_tokens; apagar isso perde historico de cobranca';
  END IF;
END $$;

ALTER TABLE IF EXISTS public.preco_ia DROP COLUMN IF EXISTS cota_tokens;
ALTER TABLE IF EXISTS public.preco_ia DROP COLUMN IF EXISTS cota_requisicoes;

COMMIT;
