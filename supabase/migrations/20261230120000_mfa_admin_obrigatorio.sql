-- Etapa 2 do 2FA para administradores: `is_workspace_admin` passa a exigir segundo fator.
--
-- Estado real em produção (medido em 2026-12-30): 1 administrador, 1 com 2FA ativo em
-- `user_2fa`. A premissa que adiava o bloqueio na migration 20261129130000 (admins sem
-- segundo fator, bloqueio trancaria todo mundo) deixou de existir.
--
-- `is_workspace_admin` é quem autoriza escrita de admin em `user_roles` e em várias outras
-- tabelas. Sem esta checagem, a policy `user_roles_admin_manage` aceita escrita de um admin
-- que não passou pelo segundo fator: a barreira existia só no cliente (AuthContext). Agora o
-- banco também recusa. `service_role` não é afetado (a função só age sobre usuários do app).
--
-- `SET search_path = public` fica como está: `auth.uid()` e `auth.jwt()` resolvem sem prefixo
-- nas policies do Supabase, e mudar o search_path quebraria isso.

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role_key = 'workspace_admin'
  )
  AND COALESCE(
    -- Sessão MFA verificada pelo Supabase Auth.
    (auth.jwt() ->> 'aal') = 'aal2'
    -- Ou segundo fator do produto (TOTP local) ativo e verificado: o login do app não eleva AAL.
    OR EXISTS (
      SELECT 1 FROM public.user_2fa s
      WHERE s.user_id = _user_id
        AND s.enabled
        AND s.last_verified_at IS NOT NULL
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    EXISTS (
      SELECT 1 FROM public.workspaces
      WHERE id = _workspace_id AND owner_id = _user_id
    ) OR EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = _user_id
        AND workspace_id = _workspace_id
        AND role_key = 'workspace_admin'
    )
  )
  AND COALESCE(
    (auth.jwt() ->> 'aal') = 'aal2'
    OR EXISTS (
      SELECT 1 FROM public.user_2fa s
      WHERE s.user_id = _user_id
        AND s.enabled
        AND s.last_verified_at IS NOT NULL
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_workspace_admin(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) TO authenticated, service_role;