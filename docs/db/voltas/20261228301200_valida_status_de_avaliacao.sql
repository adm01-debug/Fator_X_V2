-- VOLTA de 20261228301200_valida_status_de_avaliacao.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: VALIDATE de constraint e irreversivel; nada foi trocado.
-- Nao ha DDL a executar. (Numa restauracao, a constraint volta NOT VALID pela
-- definicao de 20261229500100; conferir antes com pg_constraint.convalidated.)
-- VALIDATE e irreversivel; o que da para desfazer e o que a constraint garante
-- agora. Em producao ela e NOT VALID (nao garante nada): volta a esse estado,
-- com o mesmo texto de pg_get_constraintdef.
ALTER TABLE public.evaluation_runs DROP CONSTRAINT IF EXISTS chk_evaluation_runs_status;
ALTER TABLE public.evaluation_runs ADD CONSTRAINT chk_evaluation_runs_status
  CHECK (((status IS NULL) OR (status = ANY (ARRAY['queued'::text, 'running'::text, 'completed'::text, 'failed'::text])))) NOT VALID;