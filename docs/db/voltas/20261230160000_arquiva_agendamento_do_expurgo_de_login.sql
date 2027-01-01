-- VOLTA de 20261230160000_arquiva_agendamento_do_expurgo_de_login.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
--
-- 1) Religa os jobs guardados, com o nome e o horario da copia. O `cron.schedule` com o mesmo
--    nome atualiza o job existente (nao cria outro).
-- 2) Tira a tabela da copia. O expurgo em si continua neutralizado pela 20261230150000: para
--    voltar o DELETE de auth_attempts, reaplicar o CREATE OR REPLACE FUNCTION da
--    20261126230000_recuperar_funcoes_e_triggers.sql.

DO $volta$
DECLARE
  guardado record;
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NULL THEN
    RETURN;
  END IF;
  IF to_regclass('public.rotina_agendamento_arquivado') IS NULL THEN
    RETURN;
  END IF;

  FOR guardado IN
    EXECUTE 'SELECT jobname, schedule, command FROM public.rotina_agendamento_arquivado ORDER BY jobname'
  LOOP
    PERFORM cron.schedule(guardado.jobname, guardado.schedule, guardado.command);
  END LOOP;
END
$volta$;

DROP TABLE IF EXISTS public.rotina_agendamento_arquivado;