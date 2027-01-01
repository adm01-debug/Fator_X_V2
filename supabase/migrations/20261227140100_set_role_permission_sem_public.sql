-- 20261215010000 revogou EXECUTE so de `anon`, que continuava executando a
-- funcao pelo grant implicito de PUBLIC (proacl `=X/postgres` em producao,
-- 27/12/2026).

--
-- Volta: docs/db/voltas/20261227140100_set_role_permission_sem_public.sql

REVOKE EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated, service_role;
