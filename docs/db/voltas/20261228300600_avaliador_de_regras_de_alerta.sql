-- VOLTA de 20261228300600_avaliador_de_regras_de_alerta.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: nada. Funcao e job nasceram nesta migration.
BEGIN;
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'avaliar-regras-de-alerta';
DO $$
BEGIN
  IF to_regprocedure('internal.avaliar_regras_de_alerta()') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM cron.job WHERE command ILIKE '%avaliar_regras_de_alerta%') THEN
    DROP FUNCTION internal.avaliar_regras_de_alerta();
  END IF;
END $$;
COMMIT;