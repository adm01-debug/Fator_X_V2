-- VOLTA de 20261228101300_status_de_agente_com_check.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- trava da migration:
ALTER TABLE public.agents DROP CONSTRAINT IF EXISTS agents_status_check;

