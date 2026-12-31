-- Tarefas do CRM nativo.
--
-- O Bitrix24 expunha tarefas ao agente comercial pelo MCP `bitrix24`. O CRM
-- nativo cobre negocios, contatos, empresas, pipelines e atividades, mas nao
-- tinha onde guardar uma tarefa com prazo, prioridade e responsavel: a tabela
-- `crm_activities` com `activity_type = 'task'` e historico, nao tarefa viva.
-- Sem esta tabela, aposentar o MCP do Bitrix tiraria funcao do agente.

CREATE TABLE IF NOT EXISTS public.crm_tasks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL,
  deal_id UUID REFERENCES public.crm_deals(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.crm_companies(id) ON DELETE CASCADE,
  assignee_id UUID,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'cancelled')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  external_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS crm_tasks_ws_external_ref_key
  ON public.crm_tasks (workspace_id, external_ref) WHERE external_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_tasks_workspace_idx
  ON public.crm_tasks (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_tasks_due_idx
  ON public.crm_tasks (workspace_id, due_at) WHERE deleted_at IS NULL AND status = 'open';
CREATE INDEX IF NOT EXISTS crm_tasks_deal_idx ON public.crm_tasks (deal_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_tasks_contact_idx ON public.crm_tasks (contact_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_tasks_company_idx ON public.crm_tasks (company_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_tasks_assignee_idx ON public.crm_tasks (assignee_id, status) WHERE deleted_at IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_tasks TO authenticated;
GRANT ALL ON public.crm_tasks TO service_role;
ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "crm_tasks_member_access" ON public.crm_tasks FOR ALL TO authenticated
  USING (workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))))
  WITH CHECK (workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))));

-- `completed_at` acompanha o status: marcar como done carimba a hora; reabrir limpa.
CREATE OR REPLACE FUNCTION public.crm_tasks_marca_conclusao()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'done' AND (OLD.status IS DISTINCT FROM 'done' OR NEW.completed_at IS NULL) THEN
    NEW.completed_at := COALESCE(NEW.completed_at, now());
  ELSIF NEW.status <> 'done' THEN
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS crm_tasks_marca_conclusao ON public.crm_tasks;
CREATE TRIGGER crm_tasks_marca_conclusao
  BEFORE INSERT OR UPDATE OF status ON public.crm_tasks
  FOR EACH ROW EXECUTE FUNCTION public.crm_tasks_marca_conclusao();

DROP TRIGGER IF EXISTS crm_tasks_updated_at ON public.crm_tasks;
CREATE TRIGGER crm_tasks_updated_at
  BEFORE UPDATE ON public.crm_tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON TABLE public.crm_tasks IS
  'Tarefas do CRM nativo. Substituto das tarefas que o Bitrix24 expunha via MCP.';
