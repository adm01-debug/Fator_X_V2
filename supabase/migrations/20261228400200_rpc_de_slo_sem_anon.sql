-- L03-105: as duas RPCs continuavam executaveis por `anon` pelo grant de PUBLIC
-- (proacl `=X/postgres` em producao, 27/12/2026). set_role_permission foi fechada
-- em 20261227140100. check_auth_security, is_user_locked_out e
-- record_auth_attempt ficam: rodam antes do login.

-- Volta: docs/db/voltas/20261228400200_rpc_de_slo_sem_anon.sql
REVOKE EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO authenticated, service_role;
