-- VOLTA da 20261227140000_chunks_coluna_search_vector.sql. Não é migration: rodar à mão, com o dono.
-- Em produção a coluna nasceu nesta migration para o gatilho trg_chunks_search_vector gravar.
-- A volta retira a coluna, o índice e a carga do search_vector (sem isso o gatilho volta a falhar).
-- O índice some junto com a coluna. Nada de outro conteúdo é apagado.
BEGIN;

DROP INDEX IF EXISTS public.idx_chunks_search_vector;
ALTER TABLE public.chunks DROP COLUMN IF EXISTS search_vector;

COMMIT;
