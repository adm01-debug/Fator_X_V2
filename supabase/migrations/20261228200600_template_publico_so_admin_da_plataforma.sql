-- L08-088 (restante; creditos de IA e dicionario estao em 20261228300200):
-- template publico aparece para todos os workspaces, mas bastava ser admin de UM
-- workspace qualquer para publicar. Passa a exigir admin da plataforma.
-- Template privado segue como antes.

-- Volta: docs/db/voltas/20261228200600_template_publico_so_admin_da_plataforma.sql
ALTER POLICY templates_insert ON public.agent_templates
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (workspace_id IS NULL
         OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))))
    AND (COALESCE(is_public, false) = false OR public.is_platform_admin((SELECT auth.uid())))
  );

ALTER POLICY templates_update ON public.agent_templates
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (workspace_id IS NULL
         OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))))
    AND (COALESCE(is_public, false) = false OR public.is_platform_admin((SELECT auth.uid())))
  );
