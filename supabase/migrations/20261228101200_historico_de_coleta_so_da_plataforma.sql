-- L10-047: `skill_harvest_runs` (consultas e erros da coleta) era legivel por
-- qualquer usuario logado de qualquer workspace.

-- Volta: docs/db/voltas/20261228101200_historico_de_coleta_so_da_plataforma.sql
DROP POLICY IF EXISTS skill_harvest_runs_public_read ON public.skill_harvest_runs;
DROP POLICY IF EXISTS skill_harvest_runs_plataforma_select ON public.skill_harvest_runs;
CREATE POLICY skill_harvest_runs_plataforma_select ON public.skill_harvest_runs
  FOR SELECT TO authenticated
  USING (
    triggered_by = (SELECT auth.uid())
    OR public.is_platform_admin((SELECT auth.uid()))
  );
