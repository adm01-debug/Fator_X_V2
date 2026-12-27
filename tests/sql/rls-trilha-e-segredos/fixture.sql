-- Fixture isolada (Postgres descartável). Sem dado, dump ou credencial de produção.
-- Tabelas reduzidas às colunas que os casos usam; as obrigatoriedades (NOT NULL), policies de `agents`
-- e `workspace_secrets` e a função get_masked_secrets foram copiadas de produção (qdlnzopxrlsoljcrcmzv)
-- em 27/12/2026, somente leitura. As funções da trilha (log_audit_entry e audit_trigger_fn) NÃO são
-- copiadas: run.sh aplica os arquivos reais de supabase/migrations/.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can view" ON public.workspaces FOR SELECT USING (owner_id = auth.uid());

CREATE TABLE public.agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Novo Agente',
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE SET NULL
);
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own agents" ON public.agents FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users can insert own agents" ON public.agents FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

CREATE TABLE public.workspace_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  key_name text NOT NULL,
  key_value text NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
ALTER TABLE public.workspace_secrets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can view workspace secrets" ON public.workspace_secrets FOR SELECT
  USING (workspace_id IN (SELECT ws.id FROM public.workspaces ws WHERE ws.owner_id = (SELECT auth.uid())));

CREATE FUNCTION public.get_masked_secrets(p_workspace_id uuid)
RETURNS TABLE(id uuid, key_name text, masked_value text, created_at timestamptz, updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT ws.id, ws.key_name, '••••••••' AS masked_value, ws.created_at, ws.updated_at
  FROM public.workspace_secrets ws
  JOIN public.workspaces w ON w.id = ws.workspace_id
  WHERE ws.workspace_id = p_workspace_id AND w.owner_id = auth.uid();
$$;

CREATE TABLE public.audit_log_v2 (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  workspace_id uuid,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  resource_name text,
  reason text,
  status text DEFAULT 'success',
  metadata jsonb DEFAULT '{}'::jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  entity_id text,
  entity_type text,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE TABLE public.audit_log_v2_unica PARTITION OF public.audit_log_v2 DEFAULT;
ALTER TABLE public.audit_log_v2 ENABLE ROW LEVEL SECURITY;

INSERT INTO auth.users VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'alice@x.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'bob@x.test');
INSERT INTO public.workspaces (id, name, owner_id) VALUES
  ('00000000-0000-0000-0000-00000000a001', 'alice-ws', '00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.workspace_secrets (workspace_id, key_name, key_value) VALUES
  ('00000000-0000-0000-0000-00000000a001', 'CHAVE', 'valor-secreto');
