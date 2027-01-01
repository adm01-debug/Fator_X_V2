-- VOLTA de 20261228300200_creditos_ia_so_admin_da_plataforma.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: nada. A migration so trocou a policy de leitura do dicionario.
-- Voltam, aqui, as policies que estavam em producao (20261224090200, regra por admin de workspace).
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.semantic_dictionary') IS NULL THEN
    RETURN;
  END IF;
  EXECUTE 'DROP POLICY IF EXISTS admin_read_dictionary ON public.semantic_dictionary';
  EXECUTE 'CREATE POLICY admin_read_dictionary ON public.semantic_dictionary FOR SELECT TO authenticated '
       || 'USING (public.is_workspace_admin((SELECT auth.uid())))';
END $$;

COMMIT;

