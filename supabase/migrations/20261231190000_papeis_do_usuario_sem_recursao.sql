-- E099 (fila: papeis minimos no servidor) - RBAC-08/09 (docs/qa/06-REVALIDACAO.md:1585).
--
-- Defeito medido: em producao (qdlnzopxrlsoljcrcmzv, 31/12/2026) a tabela user_roles tem 4 policies:
--   user_roles_admin_delete / user_roles_admin_insert / user_roles_admin_update (is_workspace_admin)
--   user_roles_member_select (get_user_workspace_ids OR is_workspace_admin)
-- O main, aplicado do zero, NAO produz essas 4: nenhuma migration as cria nem derruba as antigas.
-- Ele termina com 8 policies:
--   "Admins can manage user roles"            (ALL, public)   -> le user_roles DENTRO da propria policy: recursao infinita
--   "Users can read roles in own workspace"   (SELECT, public)
--   "Users can view roles in their workspaces"(SELECT, auth)
--   "Workspace admins can assign roles (no self)"  (INSERT)
--   "Workspace admins can update roles (no self)"  (UPDATE)
--   "Workspace admins can remove roles (no admin rows)" (DELETE)
--   user_roles_admin_manage                    (ALL, auth)
--   user_roles_member_select                   (SELECT, auth)
-- Medido num banco descartavel com a estrutura de producao: com essas 8 qualquer SELECT/INSERT/UPDATE/DELETE em
-- user_roles como `authenticated` devolve 42P17 `infinite recursion detected in policy for relation "user_roles"`.
-- Ou seja: quem reprovisionar o banco pelo repo fica sem RBAC; e a policy frouxa "Admins can manage user roles"
-- (sem WITH CHECK, compara level >= 100) somaria acesso a quem tem papel de nivel alto em qualquer workspace.
--
-- Correcao: apaga as 8 policies divergentes e recria exatamente as 4 de producao. Nao toca em
-- is_workspace_admin (o 2FA cobrado pelo servidor esta nas PRs #762/#763, gate de banco do dono) nem em dado.
-- Idempotente: DROP IF EXISTS + CREATE; pode rodar duas vezes sem erro.
-- Volta: docs/db/voltas/20261231190000_papeis_do_usuario_sem_recursao.sql

BEGIN;

DROP POLICY IF EXISTS "Admins can manage user roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can read roles in own workspace" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view roles in their workspaces" ON public.user_roles;
DROP POLICY IF EXISTS "Workspace admins can assign roles" ON public.user_roles;
DROP POLICY IF EXISTS "Workspace admins can update roles" ON public.user_roles;
DROP POLICY IF EXISTS "Workspace admins can remove roles" ON public.user_roles;
DROP POLICY IF EXISTS "Workspace admins can assign roles (no self)" ON public.user_roles;
DROP POLICY IF EXISTS "Workspace admins can update roles (no self)" ON public.user_roles;
DROP POLICY IF EXISTS "Workspace admins can remove roles (no admin rows)" ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_manage ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_insert ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_update ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_delete ON public.user_roles;
DROP POLICY IF EXISTS user_roles_member_select ON public.user_roles;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- As 4 policies vivas em producao (pg_policies, 31/12/2026; repetidas em tests/sql/cadastro-sem-admin/fixture.sql:191-200).
CREATE POLICY user_roles_member_select ON public.user_roles FOR SELECT TO authenticated
  USING ((workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid() AS uid))))
         OR public.is_workspace_admin((SELECT auth.uid() AS uid), workspace_id));

CREATE POLICY user_roles_admin_insert ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid() AS uid), workspace_id));

CREATE POLICY user_roles_admin_update ON public.user_roles FOR UPDATE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid() AS uid), workspace_id))
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid() AS uid), workspace_id));

CREATE POLICY user_roles_admin_delete ON public.user_roles FOR DELETE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid() AS uid), workspace_id));

COMMIT;
