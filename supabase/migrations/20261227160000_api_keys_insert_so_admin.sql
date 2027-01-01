-- Chave de API so nasce pela mao de quem administra o workspace.
-- A policy api_keys_member_insert aceitava qualquer membro (auditor e viewer
-- inclusive). Esta e RESTRICTIVE: soma-se a ela, sem substituir nada.
-- `settings.api_keys` e concedida so a workspace_admin; a checagem usa o papel
-- direto porque `user_has_permission` exige roles.workspace_id, hoje nulo.
-- service_role (edges) nao passa por RLS.
-- O UPDATE tambem: sem isso quem administra o workspace A criava a chave la e a
-- mudava para o B, onde e so leitor. Revogar (is_active = false) segue livre.
--
-- Como desfazer:
--   DROP POLICY IF EXISTS api_keys_insert_so_admin ON public.api_keys;
--   DROP POLICY IF EXISTS api_keys_update_so_admin ON public.api_keys;

--
-- Volta: docs/db/voltas/20261227160000_api_keys_insert_so_admin.sql

DROP POLICY IF EXISTS api_keys_insert_so_admin ON public.api_keys;

CREATE POLICY api_keys_insert_so_admin ON public.api_keys
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_workspace_admin((SELECT auth.uid()), workspace_id)
    OR EXISTS (
      SELECT 1 FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.workspace_id = api_keys.workspace_id
        AND ur.role_key = 'workspace_admin'
    )
  );

DROP POLICY IF EXISTS api_keys_update_so_admin ON public.api_keys;

CREATE POLICY api_keys_update_so_admin ON public.api_keys
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (
    is_active IS FALSE
    OR public.is_workspace_admin((SELECT auth.uid()), workspace_id)
    OR EXISTS (
      SELECT 1 FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.workspace_id = api_keys.workspace_id
        AND ur.role_key = 'workspace_admin'
    )
  );
