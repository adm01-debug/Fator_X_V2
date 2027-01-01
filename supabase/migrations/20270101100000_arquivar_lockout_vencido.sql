-- Arquivar, e nao apagar, o bloqueio de conta vencido (ordem do dono: guardar tudo, auditavel).
--
-- O que estava acontecendo: o job `auth-attempts-cleanup-daily` (cron, `15 3 * * *`, ligado) chama
-- `public.cleanup_auth_attempts()`, que apagava com DELETE todo `account_lockouts` com
-- `expires_at < now() - interval '1 day'`. O bloqueio vencido e historico de seguranca do login:
-- e so sai da tela de ativos (deixa de contar como bloqueio vigente), mas continua consultavel,
-- pode ser desfeito e volta a tela se o arquivamento for revertido.
--
-- O que muda:
--   1. `account_lockouts.archived_at` (timestamptz, nulo = ativo) e `archive_reason`.
--   2. `cleanup_auth_attempts()` arquiva o lockout vencido (marca, nunca apaga) em vez de DELETE.
--      O DELETE de `ip_rate_limits` continua: e so contador. `auth_attempts` ja nao era apagado
--      desde 20261230150000.
--   3. `admin_list_account_lockouts` (tela de ativos) devolve so o que nao esta arquivado.
--   4. `restore_account_lockout(p_lockout)` desfaz o arquivamento (admin do workspace ou service_role).
--   5. `admin_list_account_lockouts_archived(p_workspace)` lista o historico arquivado.
--   6. `is_user_locked_out` (se existir) continua ignorando expirado: arquivado ou vencido nao bloqueia ninguem.
-- Idempotente: reaplicar nao altera nada.
--
-- Desfazer: supabase/voltas/volta-20270101100000-arquivar_lockout_vencido.sql

BEGIN;

ALTER TABLE public.account_lockouts
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archive_reason text;

COMMENT ON COLUMN public.account_lockouts.archived_at IS
  'Nulo = ativo. Preenchido = bloqueio vencido guardado para auditoria; nao bloqueia ninguem e sai da tela de ativos.';
COMMENT ON COLUMN public.account_lockouts.archive_reason IS
  'Motivo do arquivamento (ex.: expired_lockout_cleanup).';

CREATE INDEX IF NOT EXISTS idx_lockouts_archived_at ON public.account_lockouts(archived_at)
  WHERE archived_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.cleanup_auth_attempts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    -- Tentativas de login: guardadas (o expurgo de auth_attempts foi pausado em 20261230150000).
    PERFORM 1 WHERE false;

    -- Lockout vencido ha mais de 1 dia: arquiva, nunca apaga (historico de seguranca do login).
    UPDATE public.account_lockouts
       SET archived_at = coalesce(archived_at, now()),
           archive_reason = coalesce(archive_reason, 'expired_lockout_cleanup')
     WHERE expires_at IS NOT NULL
       AND expires_at < (now() - interval '1 day')
       AND archived_at IS NULL;

    -- Rate limit por IP antigo: e so contador, segue apagando.
    DELETE FROM public.ip_rate_limits
    WHERE last_attempt_at < (now() - interval '24 hours');
END;
$function$;

COMMENT ON FUNCTION public.cleanup_auth_attempts() IS
  'Rotina de cron; somente service_role. Guarda auth_attempts, arquiva account_lockouts vencidos (archived_at, nao apaga) e limpa ip_rate_limits vencido.';

REVOKE ALL ON FUNCTION public.cleanup_auth_attempts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_auth_attempts() TO service_role;

-- Tela de ativos: so bloqueio vigente (nao arquivado).
CREATE OR REPLACE FUNCTION public.admin_list_account_lockouts(p_workspace uuid)
RETURNS TABLE (
  id uuid,
  email text,
  ip_address text,
  lockout_type text,
  reason text,
  failure_count integer,
  locked_at timestamptz,
  expires_at timestamptz,
  unlocked_at timestamptz
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.id, l.email, l.ip_address, l.lockout_type, l.reason,
         l.failure_count, l.locked_at, l.expires_at, l.unlocked_at
  FROM public.account_lockouts l
  WHERE (l.workspace_id = p_workspace
     OR (l.workspace_id IS NULL AND l.unlocked_at IS NULL))
    AND l.archived_at IS NULL
  ORDER BY l.locked_at DESC
  LIMIT 200;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_account_lockouts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_account_lockouts(uuid) TO authenticated;

-- Historico: bloqueios arquivados continuam consultaveis.
CREATE OR REPLACE FUNCTION public.admin_list_account_lockouts_archived(p_workspace uuid)
RETURNS TABLE (
  id uuid,
  email text,
  ip_address text,
  lockout_type text,
  reason text,
  failure_count integer,
  locked_at timestamptz,
  expires_at timestamptz,
  unlocked_at timestamptz,
  archived_at timestamptz,
  archive_reason text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN
    RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.id, l.email, l.ip_address, l.lockout_type, l.reason,
         l.failure_count, l.locked_at, l.expires_at, l.unlocked_at,
         l.archived_at, l.archive_reason
  FROM public.account_lockouts l
  WHERE (l.workspace_id = p_workspace
     OR (l.workspace_id IS NULL AND l.unlocked_at IS NULL))
    AND l.archived_at IS NOT NULL
  ORDER BY l.locked_at DESC
  LIMIT 200;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_account_lockouts_archived(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_account_lockouts_archived(uuid) TO authenticated;

-- Desfazer: tira do arquivo e devolve o bloqueio a tela de ativos (continua vencido, nao bloqueia ninguem).
CREATE OR REPLACE FUNCTION public.restore_account_lockout(p_lockout uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.account_lockouts;
BEGIN
  SELECT * INTO v_row FROM public.account_lockouts WHERE id = p_lockout FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'bloqueio nao encontrado' USING ERRCODE = 'P0002';
  END IF;

  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    IF v_row.workspace_id IS NULL OR NOT public.is_workspace_admin(auth.uid(), v_row.workspace_id) THEN
      RAISE EXCEPTION 'Acesso negado: requer administrador do workspace' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_row.archived_at IS NULL THEN
    RETURN jsonb_build_object('id', p_lockout, 'restored', false, 'archived_at', NULL);
  END IF;

  UPDATE public.account_lockouts
     SET archived_at = NULL,
         archive_reason = NULL
   WHERE id = p_lockout;

  RETURN jsonb_build_object('id', p_lockout, 'restored', true, 'archived_at', NULL);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.restore_account_lockout(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_account_lockout(uuid) TO authenticated, service_role;

COMMIT;
