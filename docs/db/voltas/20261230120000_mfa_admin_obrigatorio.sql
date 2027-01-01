-- Volta de 20261230120000_mfa_admin_obrigatorio.sql (ver LEIA-ME-20261230120000.txt).
-- Desfaz o que a ida mudou e preserva os dados de user_2fa:
--   1. apaga a prova de sessao (internal.mfa_sessao_verificada) e a funcao interna;
--   2. devolve is_workspace_admin (1 e 2 argumentos) aos corpos vigentes antes dela
--      (20261202210000_is_workspace_admin_fonte_unica + versao de 1 argumento);
--   3. devolve enable_my_2fa, disable_my_2fa, verify_my_2fa e verify_my_2fa_or_backup
--      aos corpos/grants originais (20261129000000_2fa_operante e
--      20261129140000_verifica_2fa_com_backup);
--   4. devolve as policies de escrita propria em user_2fa e os grants de escrita a
--      authenticated (secret, backup_codes seguem revogados para coluna, como na
--      20260418162623).
-- get_workspace_2fa_status e reset_user_2fa nao sao tocadas: nasceram na
-- 20261230100000 e a volta dela e a 20261230100000_administrador_ve_e_apaga_segundo_fator.sql.
-- Rodar a volta da 20261230120000 ANTES da volta da 20261230100000.

BEGIN;

-- 1. Prova de sessao
DROP FUNCTION IF EXISTS internal.sessao_mfa_verificada(uuid);
DROP TABLE IF EXISTS internal.mfa_sessao_verificada;

-- 2. is_workspace_admin (as duas sobrecargas) ------------------------------------------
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

  RETURN EXISTS (
    SELECT 1 FROM public.user_roles AS ur
    WHERE ur.user_id = _user_id AND ur.role_key = 'workspace_admin'
  );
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

-- 3. Rotinas de 2FA: corpos e grants originais ----------------------------------------
CREATE OR REPLACE FUNCTION public.enable_my_2fa(_secret text, _token text, _backup_codes text[])
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  _now timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF _secret IS NULL OR length(_secret) = 0 THEN
    RAISE EXCEPTION 'secret obrigatório' USING ERRCODE = '22023';
  END IF;
  IF _token IS NULL OR _token !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'código inválido' USING ERRCODE = '22023';
  END IF;
  IF _backup_codes IS NULL OR cardinality(_backup_codes) = 0 THEN
    RAISE EXCEPTION 'códigos de recuperação obrigatórios' USING ERRCODE = '22023';
  END IF;

  -- Janela de ±1 passo de 30s, igual ao validate({ window: 1 }) do cliente.
  IF public.totp_matches(_secret, _token) THEN
    INSERT INTO public.user_2fa (user_id, secret, enabled, backup_codes, last_verified_at)
    VALUES (auth.uid(), _secret, true, _backup_codes, _now)
    ON CONFLICT (user_id) DO UPDATE
      SET secret = EXCLUDED.secret,
          enabled = true,
          backup_codes = EXCLUDED.backup_codes,
          last_verified_at = EXCLUDED.last_verified_at;
    RETURN true;
  END IF;

  RAISE EXCEPTION 'código inválido' USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION public.enable_my_2fa(text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enable_my_2fa(text, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.disable_my_2fa()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.user_2fa WHERE user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.disable_my_2fa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disable_my_2fa() TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_my_2fa(_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  _secret text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  SELECT s.secret INTO _secret
    FROM public.user_2fa s
   WHERE s.user_id = auth.uid() AND s.enabled;
  IF _secret IS NULL THEN
    RETURN false;
  END IF;

  IF public.totp_matches(_secret, _token) THEN
    UPDATE public.user_2fa SET last_verified_at = now() WHERE user_id = auth.uid();
    RETURN true;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_my_2fa(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_my_2fa(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_my_2fa_or_backup(_code text)
RETURNS TABLE (ok boolean, used_backup boolean, remaining_backup integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _secret text;
  _norm text;
  _row public.user_2fa%ROWTYPE;
  _remaining integer;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  _norm := upper(btrim(coalesce(_code, '')));

  SELECT * INTO _row FROM public.user_2fa u WHERE u.user_id = _uid AND u.enabled;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, 0;
    RETURN;
  END IF;
  _secret := _row.secret;

  -- 1) TOTP de 6 digitos.
  IF _norm ~ '^[0-9]{6}$' AND public.totp_matches(_secret, _norm) THEN
    UPDATE public.user_2fa SET last_verified_at = now() WHERE user_id = _uid;
    RETURN QUERY SELECT true, false, coalesce(cardinality(_row.backup_codes), 0);
    RETURN;
  END IF;

  -- 2) Codigo de recuperacao: consome de forma atomica.
  UPDATE public.user_2fa u
     SET backup_codes = array_remove(u.backup_codes, _norm)
   WHERE u.user_id = _uid
     AND _norm = ANY (coalesce(u.backup_codes, '{}'))
  RETURNING coalesce(cardinality(u.backup_codes), 0) INTO _remaining;

  IF _remaining IS NOT NULL THEN
    UPDATE public.user_2fa SET last_verified_at = now() WHERE user_id = _uid;
    RETURN QUERY SELECT true, true, _remaining;
    RETURN;
  END IF;

  RETURN QUERY SELECT false, false, coalesce(cardinality(_row.backup_codes), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.verify_my_2fa_or_backup(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_my_2fa_or_backup(text) TO authenticated;

-- 4. Escrita direta em user_2fa de volta para authenticated ---------------------------
CREATE POLICY "Users manage own 2FA"
  ON public.user_2fa FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- user_2fa_own_select nao e tocada pela ida (ela so caiu nas policies FOR ALL/escrita).
DO $dj$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = 'user_2fa' AND policyname = 'user_2fa_own_select') THEN
    CREATE POLICY user_2fa_own_select ON public.user_2fa
      FOR SELECT TO authenticated
      USING (user_id = auth.uid());
  END IF;
END
$dj$;
CREATE POLICY user_2fa_own_insert ON public.user_2fa
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY user_2fa_own_update ON public.user_2fa
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
CREATE POLICY user_2fa_own_delete ON public.user_2fa
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_2fa TO authenticated;
REVOKE SELECT (secret, backup_codes) ON public.user_2fa FROM authenticated;
REVOKE UPDATE (secret, backup_codes) ON public.user_2fa FROM authenticated;
REVOKE INSERT (secret, backup_codes) ON public.user_2fa FROM authenticated;

COMMIT;
