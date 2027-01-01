-- VOLTA de 20261228100400_somente_leitura_nao_grava.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- public.get_my_readonly_workspace_ids: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.get_my_readonly_workspace_ids CASCADE;

