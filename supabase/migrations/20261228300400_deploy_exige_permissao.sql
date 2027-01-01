-- L12-090: as rotas de deploy pedem `agents.deploy`, mas o banco so exigia ser o
-- dono do agente. Colocar (ou criar) um agente em producao passa a exigir a
-- permissao no workspace dele, ou ser admin do workspace. service_role (edges) e
-- jobs nao tem auth.uid() e nao sao afetados.
--
-- A regra e a de `pode_fazer_deploy` (20261228200300).

-- Volta: docs/db/voltas/20261228300400_deploy_exige_permissao.sql
CREATE OR REPLACE FUNCTION public.agents_exige_permissao_de_deploy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NEW.workspace_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS NULL OR NEW.status::text NOT IN ('production', 'monitoring') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.workspace_id IS NOT DISTINCT FROM OLD.workspace_id THEN
    RETURN NEW;
  END IF;

  IF public.pode_fazer_deploy(NEW.workspace_id) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'sem permissao agents.deploy neste workspace' USING ERRCODE = '42501';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.agents_exige_permissao_de_deploy() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_agents_permissao_de_deploy ON public.agents;
CREATE TRIGGER trg_agents_permissao_de_deploy
  BEFORE INSERT OR UPDATE OF status, workspace_id ON public.agents
  FOR EACH ROW EXECUTE FUNCTION public.agents_exige_permissao_de_deploy();
