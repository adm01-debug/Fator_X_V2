-- VOLTA de 20261228400600_watchdog_de_cron.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.verifica_falhas_de_cron: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.verifica_falhas_de_cron;
SELECT cron.unschedule('cron-watchdog') FROM cron.job WHERE jobname = 'cron-watchdog';
SELECT cron.unschedule('watchdog-de-cron') WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'watchdog-de-cron');
