-- Desfazer de 20270101100000_arquivar_lockout_vencido.sql.
-- Devolve a limpeza ao estado da main de 01/01/2027 (fd723f6ae + 20261230150000):
--   * cleanup_auth_attempts() volta a APAGAR o lockout vencido ha mais de 1 dia, so o que
--     nao esta arquivado (archived_at IS NULL): o historico ja arquivado nunca e apagado;
--   * admin_list_account_lockouts volta a listar sem filtrar arquivamento;
--   * restore_account_lockout e admin_list_account_lockouts_archived sao removidas.
-- As colunas archived_at e archive_reason ficam: remover coluna e destrutivo e so perderia o
-- historico ja arquivado. Com a funcao antiga de volta, o filtro deixa de existir e o bloqueio
-- arquivado volta a aparecer na tela.

BEGIN;

CREATE OR REPLACE FUNCTION public.cleanup_auth_attempts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    PERFORM 1 WHERE false;

    DELETE FROM public.account_lockouts
    WHERE expires_at IS NOT NULL
      AND archived_at IS NULL
      AND expires_at < (now() - interval '1 day');

    DELETE FROM public.ip_rate_limits
    WHERE last_attempt_at < (now() - interval '24 hours');
END;
$function$;

REVOKE ALL ON FUNCTION public.cleanup_auth_attempts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_auth_attempts() TO service_role;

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
  WHERE l.workspace_id = p_workspace
     OR (l.workspace_id IS NULL AND l.unlocked_at IS NULL)
  ORDER BY l.locked_at DESC
  LIMIT 200;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_account_lockouts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_account_lockouts(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.restore_account_lockout(uuid);
DROP FUNCTION IF EXISTS public.admin_list_account_lockouts_archived(uuid);

COMMIT;
