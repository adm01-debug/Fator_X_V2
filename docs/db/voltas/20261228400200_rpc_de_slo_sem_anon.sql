BEGIN;
-- VOLTA de 20261228400200_rpc_de_slo_sem_anon.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
REVOKE EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO authenticated, service_role;

COMMIT;
