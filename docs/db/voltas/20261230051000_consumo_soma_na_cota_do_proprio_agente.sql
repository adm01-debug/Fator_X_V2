-- VOLTA da 20261230051000_consumo_soma_na_cota_do_proprio_agente.sql. Nao e migration: rodar a mao, com o dono.
-- Rode com: psql -v ON_ERROR_STOP=1 --single-transaction -f este_arquivo.sql
--
-- A migration troca o corpo de public.update_budget_on_usage() para somar o consumo na cota
-- do PROPRIO agente. Desfazer com seguranca = nao apagar consumo. Se a funcao nao estiver no
-- ar, recusa; se estiver, devolve o painel ao comportamento anterior apenas para o que ainda
-- nao consumiu, e recusa quando ja houver consumo somado por agente.

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'update_budget_on_usage'
  ) THEN
    RAISE EXCEPTION 'volta recusada: public.update_budget_on_usage() nao existe; confira o banco com o dono';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.usage_records u
     WHERE u.agent_id IS NOT NULL
       AND u.created_at >= TIMESTAMPTZ '2026-12-30 00:00:00-03'
  ) THEN
    RAISE EXCEPTION 'volta recusada: ja existe consumo somado por agente desde 30/12/2026; desfazer mudaria de quem cobra o consumo';
  END IF;
END $$;

COMMIT;
