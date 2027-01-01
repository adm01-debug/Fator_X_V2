-- L08-108: os alertas globais (workspace_id e user_id NULL) nao passam em nenhuma
-- policy de membro, entao o painel de seguranca aparece vazio para todos. O admin
-- da plataforma passa a ve-los e a resolve-los.

-- Volta: docs/db/voltas/20261228500400_security_alerts_admin_plataforma.sql
DROP POLICY IF EXISTS security_alerts_platform_admin_select ON public.security_alerts;
CREATE POLICY security_alerts_platform_admin_select ON public.security_alerts
  FOR SELECT TO authenticated
  USING (workspace_id IS NULL AND (SELECT public.is_platform_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS security_alerts_platform_admin_update ON public.security_alerts;
CREATE POLICY security_alerts_platform_admin_update ON public.security_alerts
  FOR UPDATE TO authenticated
  USING (workspace_id IS NULL AND (SELECT public.is_platform_admin((SELECT auth.uid()))))
  WITH CHECK (workspace_id IS NULL AND (SELECT public.is_platform_admin((SELECT auth.uid()))));
