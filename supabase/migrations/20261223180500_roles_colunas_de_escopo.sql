-- Replay do zero quebrava em 20261223181000: `column "workspace_id" does not exist`.
--
-- Em producao, `roles` e `role_permissions` nasceram como stubs fora das
-- migrations (id, agent_id, workspace_id, user_id, created_at, updated_at,
-- version) e 20260401000003 so acrescentou o resto. Num banco novo o stub nao
-- existe, a tabela e criada sem as colunas de escopo e as policies de
-- 20261223181000 nao compilam.
--
-- Versao anterior a 20261223181000 de proposito. Em producao as colunas ja
-- existem: e no-op.

--
-- Volta: docs/db/voltas/20261223180500_roles_colunas_de_escopo.sql

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS agent_id uuid,
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS version integer DEFAULT 1;

ALTER TABLE public.role_permissions
  ADD COLUMN IF NOT EXISTS agent_id uuid,
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS version integer DEFAULT 1;

-- Mesmo caso para colunas que as migrations 202612272/28 usam e que so existiam
-- em producao (conferido em 27/12/2026). La e no-op.
ALTER TABLE public.collections ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.kb_articles ADD COLUMN IF NOT EXISTS workspace_id uuid;
ALTER TABLE public.deploy_connections ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.permissions
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.openclaw_deployments
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.agent_versions
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;

ALTER TABLE public.agent_traces
  ADD COLUMN IF NOT EXISTS workspace_id uuid,
  ADD COLUMN IF NOT EXISTS user_id uuid;
