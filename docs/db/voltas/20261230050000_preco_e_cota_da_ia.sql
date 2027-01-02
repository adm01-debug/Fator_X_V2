-- VOLTA da 20261230050000_preco_e_cota_da_ia.sql. Nao e migration: rodar a mao, com o dono.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- A migration so INSERE: precos de modelo e cotas por agente, com vigencia 30/12/2026.
-- A volta apaga exatamente essas linhas e PARA se ja houver consumo medido contra uma
-- cota de agente: apagar a cota apagaria historico de cobranca.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.budgets') IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.budgets b
     WHERE b.current_usd > 0
       AND b.agent_id IS NOT NULL
       AND b.created_at >= TIMESTAMPTZ '2026-12-30 00:00:00-03'
  ) THEN
    RAISE EXCEPTION 'volta recusada: ja existe cota de agente com consumo medido (budgets.current_usd > 0); desfazer apagaria historico de cobranca';
  END IF;
END $$;

DELETE FROM public.budgets
 WHERE agent_id IS NOT NULL
   AND created_at >= TIMESTAMPTZ '2026-12-30 00:00:00-03';

DELETE FROM public.model_pricing
 WHERE effective_from = TIMESTAMPTZ '2026-12-30 00:00:00-03';

COMMIT;
