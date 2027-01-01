-- VOLTA de 20261228300300_trilha_de_auditoria_le_audit_log_v2.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- visao criada por esta migration:
DROP VIEW IF EXISTS public.audit_log_safe;

