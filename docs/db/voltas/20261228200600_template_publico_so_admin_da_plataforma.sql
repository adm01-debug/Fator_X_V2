-- VOLTA de 20261228200600_template_publico_so_admin_da_plataforma.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- As duas policies voltam a versao anterior (admin do workspace podia publicar):
--   templates_insert e templates_update ON public.agent_templates.
ALTER POLICY templates_insert ON public.agent_templates
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (workspace_id IS NULL
         OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))))
    AND (COALESCE(is_public, false) = false OR public.is_workspace_admin((SELECT auth.uid())))
  );

ALTER POLICY templates_update ON public.agent_templates
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (workspace_id IS NULL
         OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))))
    AND (COALESCE(is_public, false) = false OR public.is_workspace_admin((SELECT auth.uid())))
  );
