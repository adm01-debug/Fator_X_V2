-- VOLTA de 20261228300600_avaliador_de_regras_de_alerta.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.avaliar_regras_de_alerta: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.avaliar_regras_de_alerta;
SELECT cron.unschedule('avaliar-regras-de-alerta') FROM cron.job WHERE jobname = 'avaliar-regras-de-alerta';

