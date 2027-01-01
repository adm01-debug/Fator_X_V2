-- VOLTA de 20261228401400_audit_log_v2_cadeia_de_hash.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.audit_log_v2_hash: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.audit_log_v2_hash;
-- internal.audit_log_v2_encadeia: criada por esta migration. Desfazer = DROP.
DROP TRIGGER IF EXISTS trg_audit_log_v2_cadeia ON public.audit_log_v2;
DROP FUNCTION IF EXISTS internal.audit_log_v2_encadeia CASCADE;
-- public.verify_audit_log_chain: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.verify_audit_log_chain CASCADE;
-- indice criado por esta migration:
DROP INDEX IF EXISTS public.idx_audit_log_v2_chain;

