-- Etapa 2 do 2FA para administradores: `is_workspace_admin` passa a exigir segundo fator.
--
-- Estado real medido em producao em 2026-12-30: 1 administrador, 1 com 2FA ativo,
-- 0 administradores sem segundo fator. A premissa que adiava o bloqueio na migration
-- 20261129130000 (admins sem 2FA, o bloqueio trancaria todo mundo) deixou de existir.
--
-- IMPORTANTE: o corpo abaixo parte do estado REAL de producao (lido de pg_get_functiondef),
-- nao do arquivo antigo do repositorio: a funcao de 1 argumento em producao e plpgsql, com
-- `search_path = pg_catalog, public` e guarda "so o proprio usuario ou service_role"; a de
-- 2 argumentos e plpgsql e reconhece `workspace_members.role IN ('owner','admin')`, nao
-- `user_roles.role_key`. Trocada por engano, isso reabre ou fecha escrita de admin.
--
-- `is_workspace_admin` e quem autoriza escrita de admin em `user_roles` (policy
-- `user_roles_admin_manage`) e em varias outras tabelas. Antes, um admin que nao passou pelo
-- segundo fator escrevia em papeis e permissoes: a barreira existia so no cliente
-- (AuthContext chama is_mfa_valid_for_role e mostra o gate), bastava falar com a API.
--
-- search_path fica como esta: auth.uid() e auth.jwt() resolvem sem prefixo nas policies do
-- Supabase, e mudar o search_path quebraria isso.

-- Volta: docs/db/voltas/20261230120000_mfa_admin_obrigatorio.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles AS ur
    WHERE ur.user_id = _user_id AND ur.role_key = 'workspace_admin'
  ) THEN
    RETURN false;
  END IF;

  -- Sessao MFA verificada pelo Supabase Auth, ou segundo fator do produto (TOTP local) ativo e
  -- verificado: o login do app nao eleva o AAL.
  -- coalesce: sem claim no JWT e sem linha em user_2fa a expressao seria NULL, e NULL dentro de
  -- policy nao bloqueia — tem que ser false explicito.
  RETURN coalesce((auth.jwt() ->> 'aal') = 'aal2'
      OR EXISTS (
        SELECT 1 FROM public.user_2fa AS s
        WHERE s.user_id = _user_id
          AND s.enabled
          AND s.last_verified_at IS NOT NULL
      ), false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN false;
  END IF;

  IF NOT (
    EXISTS (
      SELECT 1 FROM public.workspaces AS w
      WHERE w.id = _workspace_id AND w.owner_id = _user_id
    ) OR EXISTS (
      SELECT 1 FROM public.workspace_members AS wm
      WHERE wm.workspace_id = _workspace_id
        AND wm.user_id = _user_id
        AND wm.role IN ('owner', 'admin')
    )
  ) THEN
    RETURN false;
  END IF;

  RETURN coalesce((auth.jwt() ->> 'aal') = 'aal2'
      OR EXISTS (
        SELECT 1 FROM public.user_2fa AS s
        WHERE s.user_id = _user_id
          AND s.enabled
          AND s.last_verified_at IS NOT NULL
      ), false);
END;
$function$;

COMMIT;
