-- Volta de 20261231190000: devolve as 8 policies que o main gerava antes (20260405000002,
-- 20260416180547, 20260418173813, 20260418174248 e 20260905120000).
-- ATENCAO: o estado restartado tem a policy recursiva "Admins can manage user roles"
-- (42P17 em qualquer acesso a user_roles como authenticated). So use para voltar atras.
-- Idempotente: DROP IF EXISTS + CREATE.

BEGIN;

DROP POLICY IF EXISTS user_roles_member_select ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_delete ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_update ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_insert ON public.user_roles;

CREATE POLICY "Users can read roles in own workspace" ON public.user_roles
  FOR SELECT USING (workspace_id IN (SELECT workspace_members.workspace_id FROM public.workspace_members WHERE workspace_members.user_id = auth.uid()));

CREATE POLICY "Admins can manage user roles" ON public.user_roles
  FOR ALL USING (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON ur.role_key = r.key
    WHERE ur.user_id = auth.uid() AND ur.workspace_id = user_roles.workspace_id AND r.level >= 100));

CREATE POLICY "Users can view roles in their workspaces" ON public.user_roles FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

CREATE POLICY "Workspace admins can assign roles (no self)" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id) AND user_id <> auth.uid()
    AND role_key <> 'workspace_admin'
    AND EXISTS (SELECT 1 FROM public.roles WHERE roles.key = user_roles.role_key AND roles.is_active = true));

CREATE POLICY "Workspace admins can update roles (no self)" ON public.user_roles FOR UPDATE TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id) AND user_id <> auth.uid() AND role_key <> 'workspace_admin')
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id) AND user_id <> auth.uid() AND role_key <> 'workspace_admin');

CREATE POLICY "Workspace admins can remove roles (no admin rows)" ON public.user_roles FOR DELETE TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id) AND role_key <> 'workspace_admin');

CREATE POLICY user_roles_member_select ON public.user_roles FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

CREATE POLICY user_roles_admin_manage ON public.user_roles FOR ALL TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

COMMIT;
