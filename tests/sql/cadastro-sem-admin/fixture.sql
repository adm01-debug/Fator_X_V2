-- Fixture isolada (Postgres descartável). Sem dado, dump ou credencial de produção.
-- Funções, gatilhos e policies copiados de produção (qdlnzopxrlsoljcrcmzv) em 13/12/2026, somente leitura:
-- pg_get_functiondef de handle_new_user, auto_assign_admin_role, is_workspace_admin(uuid,uuid),
-- get_user_workspace_ids, invite_workspace_member; pg_policies de workspaces, workspace_members, user_roles.
-- A migration NÃO é copiada aqui: run.sh aplica o arquivo real de supabase/migrations/.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb DEFAULT '{}'::jsonb
);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_id uuid,
  plan text DEFAULT 'free',
  max_agents integer DEFAULT 5
);
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid,
  role text DEFAULT 'editor',
  email text,
  name text,
  invited_at timestamptz DEFAULT now(),
  accepted_at timestamptz,
  UNIQUE (workspace_id, user_id),
  CONSTRAINT workspace_members_role_check CHECK (role = ANY (ARRAY['admin','editor','viewer','operator'])) NOT VALID
);
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.workspace_member_emails (
  member_id uuid, workspace_id uuid, user_id uuid, email text
);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role_key text NOT NULL,
  workspace_id uuid,
  assigned_by uuid,
  UNIQUE (user_id, workspace_id)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_user_workspace_ids(_user_id uuid)
 RETURNS SETOF uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT wm.workspace_id
    FROM public.workspace_members AS wm
    WHERE wm.user_id = _user_id
    UNION
    SELECT w.id
    FROM public.workspaces AS w
    WHERE w.owner_id = _user_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.workspaces AS w
    WHERE w.id = _workspace_id AND w.owner_id = _user_id
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members AS wm
    WHERE wm.workspace_id = _workspace_id
      AND wm.user_id = _user_id
      AND wm.role IN ('owner', 'admin')
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.auto_assign_admin_role()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.workspace_id IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
       SELECT 1
       FROM public.workspaces AS w
       WHERE w.id = NEW.workspace_id
         AND w.owner_id = NEW.user_id
     )
     AND NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.workspace_id = NEW.workspace_id
         AND ur.role_key = 'workspace_admin'
     ) THEN
    INSERT INTO public.user_roles (user_id, role_key, workspace_id, assigned_by)
    VALUES (NEW.user_id, 'workspace_admin', NEW.workspace_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;
CREATE TRIGGER trg_auto_assign_admin AFTER INSERT ON public.workspace_members
  FOR EACH ROW EXECUTE FUNCTION public.auto_assign_admin_role();

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  new_workspace_id UUID;
BEGIN
  INSERT INTO public.workspaces (name, owner_id)
  VALUES (COALESCE(NEW.raw_user_meta_data->>'full_name', 'Meu Workspace'), NEW.id)
  RETURNING id INTO new_workspace_id;
  
  INSERT INTO public.workspace_members (workspace_id, user_id, role, email, name)
  VALUES (new_workspace_id, NEW.id, 'admin', NEW.email, NEW.raw_user_meta_data->>'full_name');
  
  RETURN NEW;
END;
$function$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.invite_workspace_member(p_workspace_id uuid, p_email text, p_role text DEFAULT 'viewer'::text, p_name text DEFAULT NULL::text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_member_id uuid;
  v_user_id uuid;
BEGIN
  IF NOT (
    public.is_workspace_admin(auth.uid(), p_workspace_id)
    OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = p_workspace_id AND w.owner_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'forbidden: only admins can invite members';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('admin', 'editor', 'viewer', 'operator') THEN
    RAISE EXCEPTION 'forbidden: role % is not a member role', coalesce(p_role, 'null');
  END IF;
  SELECT u.id INTO v_user_id
  FROM auth.users AS u
  WHERE lower(u.email) = lower(trim(p_email))
  LIMIT 1;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'forbidden: invite requires an existing account for this e-mail';
  END IF;
  IF p_user_id IS NOT NULL AND p_user_id <> v_user_id THEN
    RAISE EXCEPTION 'forbidden: user_id does not match the invited e-mail';
  END IF;
  INSERT INTO public.workspace_members (workspace_id, user_id, role, name)
  VALUES (p_workspace_id, v_user_id, p_role, p_name)
  RETURNING id INTO v_member_id;
  INSERT INTO public.workspace_member_emails (member_id, workspace_id, user_id, email)
  VALUES (v_member_id, p_workspace_id, v_user_id, p_email);
  RETURN v_member_id;
END $function$;

-- Policies vivas (pg_policies, 13/12/2026).
CREATE POLICY user_roles_admin_delete ON public.user_roles AS PERMISSIVE FOR DELETE TO authenticated USING (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));
CREATE POLICY user_roles_admin_insert ON public.user_roles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));
CREATE POLICY user_roles_admin_update ON public.user_roles AS PERMISSIVE FOR UPDATE TO authenticated USING (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) WITH CHECK (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));
CREATE POLICY user_roles_member_select ON public.user_roles AS PERMISSIVE FOR SELECT TO authenticated USING (((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)));
CREATE POLICY members_admin_delete ON public.workspace_members AS PERMISSIVE FOR DELETE TO authenticated USING (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));
CREATE POLICY members_admin_insert ON public.workspace_members AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));
CREATE POLICY members_admin_update ON public.workspace_members AS PERMISSIVE FOR UPDATE TO authenticated USING (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) WITH CHECK (is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id));
CREATE POLICY members_select ON public.workspace_members AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)));
CREATE POLICY workspaces_all ON public.workspaces AS PERMISSIVE FOR ALL TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));

-- Pessoas que já existem ANTES da migration (cadastradas pelo gatilho antigo):
--   admin  = dono do workspace W1 (criado no cadastro), membro 'admin';
--   editor = convidado pelo admin para W1 como 'editor'.
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000a1', 'admin@x.test');
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000e1', 'editor@x.test');
-- O editor também ganhou workspace próprio no cadastro antigo; aqui ele entra em W1 como editor.
INSERT INTO public.workspace_members (workspace_id, user_id, role)
SELECT w.id, '00000000-0000-0000-0000-0000000000e1', 'editor'
FROM public.workspaces w WHERE w.owner_id = '00000000-0000-0000-0000-0000000000a1';
