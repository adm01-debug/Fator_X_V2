-- DataResidencyPage mostrava regiao primaria, criptografia, BYOK e bloqueio de exportacao
-- como estado local (o clique so dava toast), e listava tenants ficticios (ws_001/ws_002/ws_003
-- com 142 GB / 47 GB / 18 GB) e latencia por regiao fixa no codigo.
--
-- Esta tabela guarda a escolha de residencia de dados por workspace. A lista de tenants da tela
-- passa a vir de public.workspaces, sem fixture.
--
-- O que esta tabela NAO promete: mover dado de regiao. Isso e infraestrutura; a coluna
-- `applied` registra se a migracao fisica ja aconteceu, e nasce false para ninguem ler a
-- configuracao e achar que o dado ja foi movido.

-- Volta: docs/db/voltas/20261229091000_workspace_data_residency.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.workspace_data_residency (
  workspace_id UUID PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE CASCADE,
  primary_region TEXT NOT NULL DEFAULT 'br-sa-east-1'
    CHECK (primary_region IN ('br-sa-east-1', 'us-east-1', 'eu-west-1', 'eu-central-1', 'ap-southeast-1')),
  encryption_at_rest BOOLEAN NOT NULL DEFAULT true,
  byok_enabled BOOLEAN NOT NULL DEFAULT false,
  export_blocked BOOLEAN NOT NULL DEFAULT true,
  -- true somente quando a infraestrutura confirmou a movimentacao dos dados para a regiao
  applied BOOLEAN NOT NULL DEFAULT false,
  applied_at TIMESTAMPTZ,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.workspace_data_residency ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS workspace_data_residency_leitura ON public.workspace_data_residency;
CREATE POLICY workspace_data_residency_leitura ON public.workspace_data_residency
  FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

DROP POLICY IF EXISTS workspace_data_residency_escrita ON public.workspace_data_residency;
CREATE POLICY workspace_data_residency_escrita ON public.workspace_data_residency
  FOR ALL TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

DROP TRIGGER IF EXISTS workspace_data_residency_updated_at ON public.workspace_data_residency;
CREATE TRIGGER workspace_data_residency_updated_at
  BEFORE UPDATE ON public.workspace_data_residency
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_data_residency TO authenticated;

COMMENT ON TABLE public.workspace_data_residency IS
  'Escolha de residencia de dados por workspace, consumida por DataResidencyPage.';
COMMENT ON COLUMN public.workspace_data_residency.applied IS
  'Falso ate a infraestrutura confirmar a movimentacao fisica dos dados para a regiao escolhida.';

COMMIT;