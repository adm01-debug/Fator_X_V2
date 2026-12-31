-- VOLTA da 20261229060000_cost_baselines_unique_ausente.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - o indice/constraint cost_baselines_scope_hora_dow_unique nunca existiu em
--     producao; depois da migration existe: a volta o remove.
--   - sem ele compute_cost_baselines volta a falhar com 42P10, e a tela de custo
--     volta a ficar vazia. E o estado de antes, de proposito.

--
-- Pode rodar duas vezes (IF EXISTS / CREATE OR REPLACE). Nao apaga dado.
BEGIN;
DROP INDEX IF EXISTS public.cost_baselines_scope_hora_dow_unique;

COMMIT;
