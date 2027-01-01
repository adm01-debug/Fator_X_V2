-- L10-046: `permissions` ainda aceitava INSERT/UPDATE/DELETE de membro comum
-- (bastava carimbar o proprio user_id), diferente de `roles` e
-- `role_permissions`. Escrita passa a ser so de quem administra o workspace; o
-- catalogo global (workspace_id NULL) fica com service_role. A leitura do
-- catalogo e a policy `permissions_catalogo_select` de 20261228300000.
--
-- Como desfazer: recriar as tres policies com a condicao anterior
-- (`user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`).

-- Volta: docs/db/voltas/20261228200200_escrita_de_permissoes_so_admin.sql
DROP POLICY IF EXISTS permissions_member_insert ON public.permissions;
CREATE POLICY permissions_member_insert ON public.permissions FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

DROP POLICY IF EXISTS permissions_member_update ON public.permissions;
CREATE POLICY permissions_member_update ON public.permissions FOR UPDATE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id))
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

DROP POLICY IF EXISTS permissions_member_delete ON public.permissions;
CREATE POLICY permissions_member_delete ON public.permissions FOR DELETE TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id));
