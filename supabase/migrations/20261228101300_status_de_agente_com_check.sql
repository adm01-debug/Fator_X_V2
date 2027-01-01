-- L02-020: `agents.status` e texto sem restricao. Lista: os estagios do app
-- (`AgentLifecycleStage`) mais 'active'/'paused', gravados por `enforce_budget`
-- e `reset_workspace_budget`. NOT VALID: vale para gravacao nova, sem varrer a
-- tabela.

-- Volta: docs/db/voltas/20261228101300_status_de_agente_com_check.sql
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.agents'::regclass AND conname = 'agents_status_check'
  ) THEN
    ALTER TABLE public.agents
      ADD CONSTRAINT agents_status_check CHECK (status::text IN (
        'draft', 'configured', 'testing', 'staging', 'review', 'production',
        'monitoring', 'deprecated', 'archived', 'active', 'paused'
      )) NOT VALID;
  END IF;
END $$;
