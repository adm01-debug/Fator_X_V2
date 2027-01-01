-- L09-022: o motor de workflows grava `awaiting_approval` quando a etapa pede
-- aprovacao humana, e o CHECK recusa. Mantem todos os status ja aceitos,
-- inclusive o `rejected` da 20261228401100.

-- Volta: docs/db/voltas/20261228500500_workflow_runs_status_awaiting_approval.sql
ALTER TABLE public.workflow_runs DROP CONSTRAINT IF EXISTS workflow_runs_status_check;
ALTER TABLE public.workflow_runs ADD CONSTRAINT workflow_runs_status_check
  CHECK (status = ANY (ARRAY[
    'running', 'completed', 'failed', 'cancelled', 'timeout', 'rejected', 'awaiting_approval'
  ]));
