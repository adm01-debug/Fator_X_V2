-- VOLTA de 20261228300400_deploy_exige_permissao.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- public.agents_exige_permissao_de_deploy: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.agents_exige_permissao_de_deploy;
-- trigger da migration:
DROP TRIGGER IF EXISTS trg_agents_permissao_de_deploy;

