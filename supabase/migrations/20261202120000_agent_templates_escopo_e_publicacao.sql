-- Etapas 051/052 do docs/qa/04-PLANO.md — residuo medido em producao em 02/12/2026.
--
-- Estado medido (pg_policies, schema-probe run 46868987481):
--   templates_insert  INSERT  WITH CHECK (created_by = auth.uid())
--   templates_update  UPDATE  USING      (created_by = auth.uid())   -- sem WITH CHECK
--   templates_select  SELECT  USING      (is_public = true OR created_by = auth.uid())
--
-- Dois furos, os dois da familia do achado 3 do docs/qa/00-RESUMO.md:
--
-- 1. `workspace_id` nunca entra em nenhuma regra. O usuario insere (ou move, via UPDATE)
--    um template apontando para o workspace de outro cliente. Sem WITH CHECK no UPDATE o
--    Postgres reusa o USING para a linha nova, e o USING so olha `created_by` -- entao
--    trocar o `workspace_id` passa.
--
-- 2. `is_public` nao tem portao. Qualquer usuario autenticado grava um template com
--    is_public = true, e ele passa a ser oferecido no wizard de criacao de agente de
--    TODOS os clientes (src/components/agents/CreateAgentWizard.tsx:100-108 le a tabela
--    filtrando apenas por is_public = true). Isso injeta prompt de terceiro no fluxo de
--    criacao de agente de outro inquilino.
--
-- Correcao: INSERT e UPDATE passam a exigir autoria, escopo de workspace do proprio
-- usuario (ou nenhum workspace) e papel de admin para publicar. Leitura e exclusao
-- ficam como estao.
--
-- Nenhum caminho do produto grava nesta tabela hoje (grep em src/ e supabase/functions/:
-- somente a leitura citada acima), portanto o aperto nao tira funcionalidade.

-- `workspace_id` nao existe nas migrations: a coluna nasceu em producao fora de
-- migration (drift). Sem ela as policies abaixo nem compilam em banco novo (preview).
ALTER TABLE IF EXISTS public.agent_templates ADD COLUMN IF NOT EXISTS workspace_id UUID;

DROP POLICY IF EXISTS "templates_insert" ON public.agent_templates;
CREATE POLICY "templates_insert"
  ON public.agent_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (
      workspace_id IS NULL
      OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid())))
    )
    AND (
      COALESCE(is_public, false) = false
      OR public.is_workspace_admin((SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "templates_update" ON public.agent_templates;
CREATE POLICY "templates_update"
  ON public.agent_templates
  FOR UPDATE
  TO authenticated
  USING (created_by = (SELECT auth.uid()))
  WITH CHECK (
    created_by = (SELECT auth.uid())
    AND (
      workspace_id IS NULL
      OR workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid())))
    )
    AND (
      COALESCE(is_public, false) = false
      OR public.is_workspace_admin((SELECT auth.uid()))
    )
  );

COMMENT ON POLICY "templates_insert" ON public.agent_templates IS
  'Etapa 052: exige autoria, workspace do proprio usuario e papel de admin para publicar (is_public).';
COMMENT ON POLICY "templates_update" ON public.agent_templates IS
  'Etapa 051: WITH CHECK fecha a troca de workspace_id e a publicacao por nao-admin.';
