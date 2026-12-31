-- VOLTA da 20261229050000_roles_workspace_id_ausente.sql. Nao e migration: rodar a mao, com o dono.
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 30/12/2026, so leitura.
--
-- Este arquivo devolve exatamente isto:
--   - public.roles.workspace_id continua em producao; a coluna NAO sai (tem dado).
--   - o COMMENT que a migration grava volta ao anterior (sem comentario).
--   - nada mais a desfazer: a coluna ja existia antes.

--
-- Pode rodar duas vezes (IF EXISTS / CREATE OR REPLACE). Nao apaga dado.
BEGIN;
COMMENT ON COLUMN public.roles.workspace_id IS NULL;

COMMIT;
