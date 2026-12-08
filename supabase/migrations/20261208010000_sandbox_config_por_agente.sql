-- Orfaos de UI: `SandboxExecutionPanel` (510 linhas) estava pronto e nunca montado.
--
-- O painel edita os limites de execucao por agente (runtime, CPU, memoria, timeout, rede,
-- dominios, linguagens, escrita e shell) e roda codigo pelo `code-interpreter-execute`.
-- O HISTORICO de execucao ja existe com RLS propria (`code_executions`, por usuario).
-- Faltava so onde guardar a CONFIGURACAO: nao havia tabela nem coluna, entao o painel
-- ficou sem leitor e sem lugar de salvar.
--
-- `config` e jsonb de proposito: os limites sao um objeto do dominio do agente
-- (`SandboxConfig` em src/components/workflows/sandbox/sandboxTypes.ts) e uma coluna por
-- limite obrigaria migration a cada ajuste de UI. O CHECK garante que o valor e objeto.
--
-- `workspace_id` e derivado do agente por trigger, nunca informado pelo cliente. Sem isso a
-- linha poderia apontar para workspace diferente do dono do agente e a policy liberaria admin
-- errado para quem editasse a linha.

CREATE TABLE IF NOT EXISTS public.agent_sandbox_configs (
  agent_id uuid NOT NULL PRIMARY KEY REFERENCES public.agents(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_sandbox_configs_config_objeto CHECK (jsonb_typeof(config) = 'object')
);

CREATE INDEX IF NOT EXISTS agent_sandbox_configs_workspace_idx
  ON public.agent_sandbox_configs (workspace_id);

CREATE OR REPLACE FUNCTION internal.agent_sandbox_config_workspace()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'public'
AS $fn$
DECLARE
  _workspace_id uuid;
BEGIN
  SELECT a.workspace_id INTO _workspace_id FROM public.agents a WHERE a.id = NEW.agent_id;
  IF _workspace_id IS NULL THEN
    RAISE EXCEPTION 'agente inexistente: %', NEW.agent_id USING ERRCODE = '23503';
  END IF;
  NEW.workspace_id := _workspace_id;
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(NEW.updated_by, auth.uid());
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION internal.agent_sandbox_config_workspace() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS agent_sandbox_configs_workspace ON public.agent_sandbox_configs;
CREATE TRIGGER agent_sandbox_configs_workspace
  BEFORE INSERT OR UPDATE ON public.agent_sandbox_configs
  FOR EACH ROW EXECUTE FUNCTION internal.agent_sandbox_config_workspace();

ALTER TABLE public.agent_sandbox_configs ENABLE ROW LEVEL SECURITY;

-- Ler: qualquer membro do workspace do agente (a tela de detalhe do agente e de membro).
DROP POLICY IF EXISTS "Membros leem config de sandbox do agente" ON public.agent_sandbox_configs;
CREATE POLICY "Membros leem config de sandbox do agente" ON public.agent_sandbox_configs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = agent_sandbox_configs.workspace_id
        AND wm.user_id = (SELECT auth.uid())
    )
  );

-- Escrever: so admin do workspace. Limite de CPU/rede/shell e decisao de risco, nao preferencia.
DROP POLICY IF EXISTS "Admins escrevem config de sandbox do agente" ON public.agent_sandbox_configs;
CREATE POLICY "Admins escrevem config de sandbox do agente" ON public.agent_sandbox_configs
  FOR ALL TO authenticated
  USING (public.is_workspace_admin((SELECT auth.uid()), workspace_id))
  WITH CHECK (public.is_workspace_admin((SELECT auth.uid()), workspace_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_sandbox_configs TO authenticated;
GRANT ALL ON public.agent_sandbox_configs TO service_role;

-- Reverter: DROP TABLE public.agent_sandbox_configs; e DROP FUNCTION internal.agent_sandbox_config_workspace();