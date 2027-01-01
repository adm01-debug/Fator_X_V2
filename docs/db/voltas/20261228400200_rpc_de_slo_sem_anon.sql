-- VOLTA de 20261228400200_rpc_de_slo_sem_anon.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- grant de public.get_edge_slo_summary(integer): devolver a EXECUTE (era PUBLIC, anon, authenticated e service_role).
GRANT EXECUTE ON FUNCTION public.get_edge_slo_summary(integer) TO PUBLIC;
-- grant de public.get_tool_failure_summary(integer): devolver a EXECUTE (era PUBLIC, anon, authenticated e service_role).
GRANT EXECUTE ON FUNCTION public.get_tool_failure_summary(integer) TO PUBLIC;

