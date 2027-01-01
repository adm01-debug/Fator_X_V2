-- L80203-AN1: toda gravacao em `chunks` falhava com
-- `record "new" has no field "search_vector"`.
--
-- Medido em producao (qdlnzopxrlsoljcrcmzv) em 27/12/2026: o trigger
-- `trg_chunks_search_vector` esta ativo e a coluna que ele grava nao existe.
-- A coluna (declarada em 20260402100000) tambem e lida por `hybrid_search`,
-- por isso ela e criada em vez de remover o trigger.

--
-- Volta: docs/db/voltas/20261227140000_chunks_coluna_search_vector.sql

ALTER TABLE public.chunks ADD COLUMN IF NOT EXISTS search_vector tsvector;

UPDATE public.chunks
   SET search_vector = to_tsvector('portuguese', COALESCE(content, ''))
 WHERE search_vector IS NULL;

CREATE INDEX IF NOT EXISTS idx_chunks_search_vector
  ON public.chunks USING gin (search_vector);
