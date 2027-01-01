-- VOLTA de 20261228101200_historico_de_coleta_so_da_plataforma.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- policy "skill_harvest_runs_public_read" ON public.skill_harvest_runs: devolver a definicao de 20261114093000_rls_policies_17_tabelas.sql.
DROP POLICY IF EXISTS skill_harvest_runs_public_read ON public.skill_harvest_runs;
CREATE POLICY skill_harvest_runs_public_read ON public.skill_harvest_runs
  FOR SELECT TO authenticated
  USING (true);
-- policy "skill_harvest_runs_plataforma_select" ON public.skill_harvest_runs: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "skill_harvest_runs_plataforma_select" ON public.skill_harvest_runs;
