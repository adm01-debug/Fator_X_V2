-- L12-080: rejeicao humana vira `failed` porque o CHECK nao aceita `rejected`.
-- Aqui so o banco passa a aceitar; approvalService.rejectWorkflowRun continua
-- gravando `failed` ate ser alterado, depois desta migration aplicada.

ALTER TABLE public.workflow_runs DROP CONSTRAINT IF EXISTS workflow_runs_status_check;
ALTER TABLE public.workflow_runs ADD CONSTRAINT workflow_runs_status_check
  CHECK (status = ANY (ARRAY['running', 'completed', 'failed', 'cancelled', 'timeout', 'rejected']));
