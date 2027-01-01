-- VOLTA de 20261228100900_rotinas_que_faltavam_agendar.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.test_partition_automation: devolver a definicao de 20261127000000_recuperar_objetos_internos.sql (cole a saida de pg_get_functiondef de antes).
-- internal.check_partition_automation_and_alert: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.check_partition_automation_and_alert;
SELECT cron.unschedule('detect-slow-queries-every-15min') FROM cron.job WHERE jobname = 'detect-slow-queries-every-15min';
SELECT cron.unschedule('reset-pg-stat-statements-weekly') FROM cron.job WHERE jobname = 'reset-pg-stat-statements-weekly';
SELECT cron.unschedule('refresh-secrets-status-daily') FROM cron.job WHERE jobname = 'refresh-secrets-status-daily';
SELECT cron.unschedule('test-partition-automation-monthly') FROM cron.job WHERE jobname = 'test-partition-automation-monthly';

