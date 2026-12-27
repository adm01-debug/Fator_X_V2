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
