-- L10-072: o dicionario semantico e da empresa inteira (nao tem workspace_id), mas bastava ser
-- admin de UM workspace qualquer para le-lo. Passa a exigir admin da plataforma.
--
-- A versao original (PR #755) tambem trocava a checagem da carteira de creditos de IA. Essa parte
-- saiu: 20261229100000 ja redefiniu quem ve e decide na carteira, e em producao, onde ela ja esta
-- aplicada, o bloco original abortava com "checagem de admin nao trocada em ia_creditos_painel()".

-- Volta: docs/db/voltas/20261228300200_creditos_ia_so_admin_da_plataforma.sql
DO $$
BEGIN
  IF to_regclass('public.semantic_dictionary') IS NULL THEN
    RETURN;
  END IF;
  DROP POLICY IF EXISTS admin_read_dictionary ON public.semantic_dictionary;
  CREATE POLICY admin_read_dictionary ON public.semantic_dictionary FOR SELECT TO authenticated
    USING (public.is_platform_admin((SELECT auth.uid())));
END $$;
