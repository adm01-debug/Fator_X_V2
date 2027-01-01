-- VOLTA de 20261228500500_workflow_runs_status_awaiting_approval.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- constraint workflow_runs_status_check: devolver a definicao de 20261228401100_workflow_runs_status_rejected.sql.
ALTER TABLE public.workflow_runs DROP CONSTRAINT IF EXISTS workflow_runs_status_check;
ALTER TABLE public.workflow_runs ADD CONSTRAINT workflow_runs_status_check
  CHECK (status = ANY (ARRAY['running', 'completed', 'failed', 'cancelled', 'timeout', 'rejected']));
