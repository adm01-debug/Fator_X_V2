-- VOLTA da 20261230051000_consumo_soma_na_cota_do_proprio_agente.sql. Nao e migration: rodar a mao, com o dono.
-- Pode rodar duas vezes. Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- Recusa se ja existir consumo registrado contra o agente: desfazer a soma faria
-- o consumo voltar a cair na cota do dono, cobrando o cliente errado.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'ia_creditos_consumir' AND column_name = 'agent_id'
  ) AND EXISTS (
    SELECT 1 FROM public.ia_creditos_consumir WHERE agent_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'volta recusada: existe consumo gravado por agente em ia_creditos_consumir.agent_id; desfazer mudaria de quem cobra o consumo';
  END IF;
END $$;

ALTER TABLE IF EXISTS public.ia_creditos_consumir DROP COLUMN IF EXISTS agent_id;

COMMIT;
