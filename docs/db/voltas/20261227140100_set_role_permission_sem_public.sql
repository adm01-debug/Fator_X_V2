-- VOLTA da 20261227140100_set_role_permission_sem_public.sql. Não é migration: rodar à mão, com o dono.
-- Antes desta migration, 20261215010000 tinha concedido EXECUTE a authenticated e revogado
-- só de anon; o grant implícito de PUBLIC (proacl `=X/postgres`) ainda valia, e é o que a volta
-- devolve: EXECUTE para PUBLIC, authenticated e service_role; anon sem EXECUTE.
BEGIN;

GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO service_role;
REVOKE EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) FROM anon;

COMMIT;
