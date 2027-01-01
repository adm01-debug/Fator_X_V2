-- VOLTA da 20261227160000_api_keys_insert_so_admin.sql. Não é migration: rodar à mão, com o dono.
-- A migration criou só duas policies RESTRICTIVE; nada mais foi trocado.
-- Desfazer = derrubar as duas (como o próprio comentário da migration já dizia).
BEGIN;

DROP POLICY IF EXISTS api_keys_insert_so_admin ON public.api_keys;
DROP POLICY IF EXISTS api_keys_update_so_admin ON public.api_keys;

COMMIT;
