-- Enforcement de 2FA para administradores - etapa 1 (AVISO, não bloqueio).
--
-- Estado real em produção (sondado em 2026-11-29):
--   4 usuários com papel workspace_admin, 0 com 2FA ativo, user_2fa vazia.
-- Ligar o bloqueio agora trancaria todos os administradores sem que nenhum
-- pudesse ligar o segundo fator. Por isso esta migration só expõe o prazo e
-- quem ainda está irregular; `is_workspace_admin` continua sem exigir 2FA.
--
-- Etapa 2 (após todos os admins terem ativado o 2FA): passar a retornar
-- bloqueado = true após a data limite, o que exige uma nova migration.

CREATE OR REPLACE FUNCTION public.get_mfa_enforcement_status()
RETURNS TABLE (
  is_admin boolean,
  has_2fa boolean,
  deadline date,
  days_left integer,
  blocked boolean
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $$
DECLARE
  -- Data limite para os administradores ativarem o segundo fator.
  v_deadline CONSTANT date := DATE '2027-01-31';
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_has_2fa boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = v_uid AND ur.role_key = 'workspace_admin'
  ) INTO v_is_admin;

  SELECT EXISTS (
    SELECT 1 FROM public.user_2fa u
    WHERE u.user_id = v_uid AND u.enabled AND u.last_verified_at IS NOT NULL
  ) INTO v_has_2fa;

  RETURN QUERY SELECT
    v_is_admin,
    v_has_2fa,
    v_deadline,
    GREATEST(0, v_deadline - CURRENT_DATE),
    -- Etapa 1: nunca bloqueia. Só sinaliza quem está em falta.
    false;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_mfa_enforcement_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mfa_enforcement_status() TO authenticated;
