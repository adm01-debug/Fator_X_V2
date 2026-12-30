-- EnterpriseSSOPage oferecia o formulario SAML, o switch "Forcar SSO" e a lista de dominios,
-- mas tudo vivia em useState: o botao Salvar mostrava
--   "Configuracao SAML nao foi salva: persistencia de SSO ainda nao implementada"
-- e os dominios sumiam ao recarregar. Medido no repositorio: nao existia nenhuma tabela
-- sso_* nem scim_*, e src/integrations/supabase/types.ts nao tem nada com esse nome.
--
-- Este arquivo cria o que a tela precisa para persistir de verdade:
--   workspace_sso_config   -> um registro por workspace (provedor, metadata, entityId, enforced, scim)
--   workspace_sso_domains  -> dominios da organizacao, com verified/pending
--
-- Efeito no negocio: o admin configura SSO uma vez e a configuracao sobrevive ao recarregar,
-- e deixa de ser um mock de tela.
--
-- O certificado X.509 NAO fica nesta tabela: ele e segredo, e o lugar dele e o cofre
-- (credential_vault), que ja existe. Aqui fica so a referencia.

-- Volta: docs/db/voltas/20261229090000_workspace_sso_persistente.sql
BEGIN;

-- gen_random_bytes vem da pgcrypto. O Supabase ja a habilita; o IF NOT EXISTS e a rede de seguranca.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.workspace_sso_config (
  workspace_id UUID PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'okta'
    CHECK (provider IN ('okta', 'azure-ad', 'google', 'onelogin', 'auth0', 'custom')),
  metadata_url TEXT,
  entity_id TEXT,
  -- caminho no credential_vault do certificado X.509; nunca o certificado em claro
  certificate_secret_ref TEXT,
  enforced BOOLEAN NOT NULL DEFAULT false,
  scim_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workspace_sso_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT false,
  verification_token TEXT NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, domain),
  CONSTRAINT workspace_sso_domains_formato CHECK (domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);

-- um dominio so pode pertencer a um workspace: evita duas empresas reivindicando o mesmo dominio
CREATE UNIQUE INDEX IF NOT EXISTS workspace_sso_domains_global_uk
  ON public.workspace_sso_domains (lower(domain));

CREATE INDEX IF NOT EXISTS workspace_sso_domains_ws_idx
  ON public.workspace_sso_domains (workspace_id);

DROP TRIGGER IF EXISTS workspace_sso_config_updated_at ON public.workspace_sso_config;
CREATE TRIGGER workspace_sso_config_updated_at
  BEFORE UPDATE ON public.workspace_sso_config
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.workspace_sso_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_sso_domains ENABLE ROW LEVEL SECURITY;

-- Leitura: qualquer membro do workspace. Escrita: so admin do workspace.
DROP POLICY IF EXISTS workspace_sso_config_leitura ON public.workspace_sso_config;
CREATE POLICY workspace_sso_config_leitura ON public.workspace_sso_config
  FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

DROP POLICY IF EXISTS workspace_sso_config_escrita ON public.workspace_sso_config;
CREATE POLICY workspace_sso_config_escrita ON public.workspace_sso_config
  FOR ALL TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS workspace_sso_domains_leitura ON public.workspace_sso_domains;
CREATE POLICY workspace_sso_domains_leitura ON public.workspace_sso_domains
  FOR SELECT TO authenticated
  USING (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())));

DROP POLICY IF EXISTS workspace_sso_domains_escrita ON public.workspace_sso_domains;
CREATE POLICY workspace_sso_domains_escrita ON public.workspace_sso_domains
  FOR ALL TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_sso_config TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_sso_domains TO authenticated;

COMMENT ON TABLE public.workspace_sso_config IS
  'Configuracao SAML/OIDC por workspace. Consumida por EnterpriseSSOPage. O certificado fica no credential_vault (certificate_secret_ref).';
COMMENT ON COLUMN public.workspace_sso_config.enforced IS
  'Quando true, membros do workspace entram apenas por SSO. A aplicacao do bloqueio no login depende de edge (ver docs).';
COMMENT ON TABLE public.workspace_sso_domains IS
  'Dominios da organizacao para descoberta de SSO por e-mail.';

COMMIT;