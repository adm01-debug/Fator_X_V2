-- L02-106: chk_evaluation_runs_status segue NOT VALID. Medido em 27/12/2026:
-- nenhuma linha fora da lista. VALIDATE nao reescreve a tabela.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.evaluation_runs'::regclass
      AND conname = 'chk_evaluation_runs_status'
      AND NOT convalidated
  ) THEN
    ALTER TABLE public.evaluation_runs VALIDATE CONSTRAINT chk_evaluation_runs_status;
  END IF;
END $$;
