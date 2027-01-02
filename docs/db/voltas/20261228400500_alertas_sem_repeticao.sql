-- VOLTA de 20261228400500_alertas_sem_repeticao.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.chave_de_alerta: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.chave_de_alerta CASCADE;
-- internal.agrupa_alerta_repetido: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.agrupa_alerta_repetido CASCADE;
-- internal.resolve_alertas_parados: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.resolve_alertas_parados CASCADE;
-- trigger da migration:
DROP TRIGGER IF EXISTS trg_agrupa_alerta_repetido ON public.security_alerts;
-- indice criado por esta migration:
DROP INDEX IF EXISTS public.idx_security_alerts_abertos_categoria;

-- A migration agenda o worker 'resolve-alertas-parados'; producao nao tem esse job.
SELECT cron.unschedule('resolve-alertas-parados') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'resolve-alertas-parados');
