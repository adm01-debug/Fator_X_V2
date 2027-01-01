-- VOLTA de 20261228400500_alertas_sem_repeticao.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.chave_de_alerta: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.chave_de_alerta;
-- internal.agrupa_alerta_repetido: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.agrupa_alerta_repetido;
-- internal.resolve_alertas_parados: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.resolve_alertas_parados;
-- trigger da migration:
DROP TRIGGER IF EXISTS trg_agrupa_alerta_repetido;
-- indice criado por esta migration:
DROP INDEX IF EXISTS public.idx_security_alerts_abertos_categoria;

