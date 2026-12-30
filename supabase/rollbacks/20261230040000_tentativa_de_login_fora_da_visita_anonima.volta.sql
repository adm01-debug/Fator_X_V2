-- Volta de 20261230040000_tentativa_de_login_fora_da_visita_anonima.sql.
-- Só devolve o que não é segurança: o resto do estado (PUBLIC sem EXECUTE) fica como está.
GRANT EXECUTE ON FUNCTION public.record_auth_attempt(text, boolean, text, boolean, text, uuid)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_role_permission(uuid, uuid, boolean) TO authenticated, service_role;