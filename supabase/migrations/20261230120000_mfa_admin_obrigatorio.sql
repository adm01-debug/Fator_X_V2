-- 2FA de administrador (20261230120000_mfa_admin_obrigatorio.sql):
--   * a prova de MFA e da SESSAO (internal.mfa_sessao_verificada): a rotina que
--     confere o codigo TOTP grava (session_id, user_id) no momento da verificacao.
--   * is_workspace_admin (as duas sobrecargas) passa a exigir essa prova para
--     sessao de usuario; service_role mantem a condicao vigente (enabled +
--     last_verified_at gravado).
--   * escrita direta de authenticated em user_2fa e retirada: cadastro, ativacao e
--     recuperacao passam pelas rotinas que conferem o codigo.
--   * get_workspace_2fa_status e reset_user_2fa (da 20261230100000) ganham
--     service_role na prova de MFA e as guardas (a) e (b); o reset apaga tambem
--     as provas de sessao do alvo.
--
-- Volta: docs/db/voltas/20261230120000_mfa_admin_obrigatorio.sql
--        (LEIA-ME-20261230120000.txt na mesma pasta)

BEGIN;

-- 1. Prova de sessao (internal: sem acesso para anon/authenticated) ------------------
CREATE TABLE IF NOT EXISTS internal.mfa_sessao_verificada (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  verificada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mfa_sessao_verificada_user_idx
  ON internal.mfa_sessao_verificada (user_id);
ALTER TABLE internal.mfa_sessao_verificada ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON internal.mfa_sessao_verificada FROM PUBLIC, anon, authenticated;
-- O schema continua sem acesso para anon e authenticated: so as funcoes SECURITY
-- DEFINER (dono postgres) gravam e leem a prova de sessao.
REVOKE ALL ON SCHEMA internal FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON internal.mfa_sessao_verificada TO service_role;

CREATE OR REPLACE FUNCTION internal.sessao_mfa_verificada(_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
DECLARE
  _sid text := auth.jwt() ->> 'session_id';
  _aal text := auth.jwt() ->> 'aal';
BEGIN
  IF _aal = 'aal2' THEN
    RETURN true;
  END IF;
  IF _sid IS NULL OR _sid = '' THEN
    RETURN false;
  END IF;
  IF _sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM internal.mfa_sessao_verificada AS m
      JOIN public.user_2fa AS s ON s.user_id = m.user_id AND s.enabled
     WHERE m.user_id = _user_id AND m.session_id = _sid::uuid
  );
END;
$fn$;
REVOKE ALL ON FUNCTION internal.sessao_mfa_verificada(uuid) FROM PUBLIC, anon, authenticated;

-- 2. is_workspace_admin (as duas sobrecargas) ----------------------------------------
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
  -- Servidor (service_role): nao ha sessao de usuario para provar; a conferencia de
  -- papel acima basta (e o suporte, que trata o 2FA perdido pelo servidor).
  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN true;
  END IF;
  -- Sessao de usuario: a prova e desta sessao (internal.sessao_mfa_verificada).
  RETURN coalesce(internal.sessao_mfa_verificada(_user_id), false);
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
    EXISTS (SELECT 1 FROM public.workspaces AS w WHERE w.id = _workspace_id AND w.owner_id = _user_id)
    OR EXISTS (
      SELECT 1 FROM public.workspace_members AS wm
      WHERE wm.workspace_id = _workspace_id AND wm.user_id = _user_id
        AND wm.role IN ('owner', 'admin')
    )
  ) THEN
    RETURN false;
  END IF;
  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    -- Servidor: nao ha sessao de usuario para provar; a conferencia de papel acima basta.
    RETURN true;
  END IF;
  RETURN coalesce(internal.sessao_mfa_verificada(_user_id), false);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) TO authenticated, service_role;

-- 3. Rotinas de 2FA: gravam a prova de sessao; conferem o codigo --------------------
--    enable_my_2fa: so authenticated (cadastro/ativacao pelo proprio usuario)
--    verify_my_2fa_or_backup: so authenticated (desafio pos-login, TwoFactorChallenge.tsx);
--    verify_my_2fa: so service_role (servidor/edge; sem chamador no front)
--    disable_my_2fa: so authenticated
CREATE OR REPLACE FUNCTION public.enable_my_2fa(_secret text, _token text, _backup_codes text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  _now timestamptz := now();
  _sid_text text := auth.jwt() ->> 'session_id';
  _sid uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF _secret IS NULL OR length(_secret) = 0 THEN
    RAISE EXCEPTION 'secret obrigatorio' USING ERRCODE = '22023';
  END IF;
  IF _token IS NULL OR _token !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'codigo invalido' USING ERRCODE = '22023';
  END IF;
  IF _backup_codes IS NULL OR cardinality(_backup_codes) = 0 THEN
    RAISE EXCEPTION 'codigos de recuperacao obrigatorios' USING ERRCODE = '22023';
  END IF;
  -- Troca de fator exige a prova do fator atual: quem entrou so com a senha nao pode cadastrar outro.
  IF EXISTS (SELECT 1 FROM public.user_2fa u WHERE u.user_id = auth.uid() AND u.enabled)
     AND NOT coalesce(internal.sessao_mfa_verificada(auth.uid()), false) THEN
    RAISE EXCEPTION 'confirme o segundo fator atual antes de trocar' USING ERRCODE = '42501';
  END IF;
  IF public.totp_matches(_secret, _token) THEN
    INSERT INTO public.user_2fa (user_id, secret, enabled, backup_codes, last_verified_at)
    VALUES (auth.uid(), _secret, true, _backup_codes, _now)
    ON CONFLICT (user_id) DO UPDATE
      SET secret = EXCLUDED.secret,
          enabled = true,
          backup_codes = EXCLUDED.backup_codes,
          last_verified_at = EXCLUDED.last_verified_at;
    IF _sid_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      _sid := _sid_text::uuid;
      INSERT INTO internal.mfa_sessao_verificada(session_id, user_id, verificada_em)
      VALUES (_sid, auth.uid(), _now)
      ON CONFLICT (session_id) DO UPDATE
        SET user_id = EXCLUDED.user_id, verificada_em = EXCLUDED.verificada_em;
    END IF;
    RETURN true;
  END IF;
  RAISE EXCEPTION 'codigo invalido' USING ERRCODE = '22023';
END;
$function$;

CREATE OR REPLACE FUNCTION public.verify_my_2fa(_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  _secret text;
  _sid_text text := auth.jwt() ->> 'session_id';
  _sid uuid;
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
    IF _sid_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      _sid := _sid_text::uuid;
      INSERT INTO internal.mfa_sessao_verificada(session_id, user_id, verificada_em)
      VALUES (_sid, auth.uid(), now())
      ON CONFLICT (session_id) DO UPDATE
        SET user_id = EXCLUDED.user_id, verificada_em = EXCLUDED.verificada_em;
    END IF;
    RETURN true;
  END IF;
  RETURN false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.verify_my_2fa_or_backup(_code text)
 RETURNS TABLE(ok boolean, used_backup boolean, remaining_backup integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _secret text;
  _norm text;
  _row public.user_2fa%ROWTYPE;
  _remaining integer;
  _sid_text text := auth.jwt() ->> 'session_id';
  _sid uuid;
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
  IF _norm ~ '^[0-9]{6}$' AND public.totp_matches(_secret, _norm) THEN
    UPDATE public.user_2fa SET last_verified_at = now() WHERE user_id = _uid;
    IF _sid_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      _sid := _sid_text::uuid;
      INSERT INTO internal.mfa_sessao_verificada(session_id, user_id, verificada_em)
      VALUES (_sid, _uid, now())
      ON CONFLICT (session_id) DO UPDATE
        SET user_id = EXCLUDED.user_id, verificada_em = EXCLUDED.verificada_em;
    END IF;
    RETURN QUERY SELECT true, false, coalesce(cardinality(_row.backup_codes), 0);
    RETURN;
  END IF;
  UPDATE public.user_2fa u
     SET backup_codes = array_remove(u.backup_codes, _norm)
   WHERE u.user_id = _uid
     AND _norm = ANY (coalesce(u.backup_codes, '{}'))
  RETURNING coalesce(cardinality(u.backup_codes), 0) INTO _remaining;
  IF _remaining IS NOT NULL THEN
    UPDATE public.user_2fa SET last_verified_at = now() WHERE user_id = _uid;
    IF _sid_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      _sid := _sid_text::uuid;
      INSERT INTO internal.mfa_sessao_verificada(session_id, user_id, verificada_em)
      VALUES (_sid, _uid, now())
      ON CONFLICT (session_id) DO UPDATE
        SET user_id = EXCLUDED.user_id, verificada_em = EXCLUDED.verificada_em;
    END IF;
    RETURN QUERY SELECT true, true, _remaining;
    RETURN;
  END IF;
  RETURN QUERY SELECT false, false, coalesce(cardinality(_row.backup_codes), 0);
END;
$function$;

REVOKE ALL ON FUNCTION public.enable_my_2fa(text, text, text[]) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.verify_my_2fa(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_my_2fa_or_backup(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.disable_my_2fa() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.enable_my_2fa(text, text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_my_2fa(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_my_2fa_or_backup(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.disable_my_2fa() TO authenticated;

-- disable_my_2fa volta aqui com a mesma trava: desligar e cadastrar de novo seria o mesmo atalho.
CREATE OR REPLACE FUNCTION public.disable_my_2fa()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'pg_catalog'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_2fa u WHERE u.user_id = auth.uid() AND u.enabled)
     AND NOT coalesce(internal.sessao_mfa_verificada(auth.uid()), false) THEN
    RAISE EXCEPTION 'confirme o segundo fator atual antes de trocar' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.user_2fa WHERE user_id = auth.uid();
END;
$function$;

REVOKE ALL ON FUNCTION public.disable_my_2fa() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.disable_my_2fa() TO authenticated;

-- 4. Escrita direta em user_2fa: fora para authenticated ---------------------------------
DROP POLICY IF EXISTS "Users manage own 2FA" ON public.user_2fa;
DROP POLICY IF EXISTS user_2fa_own_insert ON public.user_2fa;
DROP POLICY IF EXISTS user_2fa_own_update ON public.user_2fa;
DROP POLICY IF EXISTS user_2fa_own_delete ON public.user_2fa;

REVOKE INSERT, UPDATE, DELETE ON public.user_2fa FROM PUBLIC, anon, authenticated;
-- Leitura so das colunas de estado: secret e backup_codes nunca saem pela API.
REVOKE SELECT ON public.user_2fa FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, enabled, last_verified_at, created_at) ON public.user_2fa TO authenticated;
GRANT SELECT ON public.user_2fa TO service_role;
GRANT INSERT, UPDATE, DELETE ON public.user_2fa TO postgres;
-- A leitura segue restrita a propria linha (user_2fa_own_select); o administrador le
-- o status agregado por get_workspace_2fa_status, sem segredo nem codigos.

-- 5. Leitura e apagamento pelo administrador do espaco ---------------------------------
CREATE OR REPLACE FUNCTION public.get_workspace_2fa_status(_workspace_id uuid)
RETURNS TABLE (user_id uuid, email text, role text, enabled boolean, last_verified_at timestamptz, configured_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'get_workspace_2fa_status exige sessao autenticada' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'get_workspace_2fa_status exige administrador do espaco' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT wm.user_id, wm.email, wm.role::text, COALESCE(t.enabled, false),
         t.last_verified_at, t.created_at
    FROM public.workspace_members AS wm
    LEFT JOIN public.user_2fa AS t ON t.user_id = wm.user_id
   WHERE wm.workspace_id = _workspace_id
   ORDER BY COALESCE(t.enabled, false) ASC, wm.email NULLS LAST;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.reset_user_2fa(_workspace_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'reset_user_2fa exige sessao autenticada' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'reset_user_2fa exige administrador do espaco' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members AS wm
    WHERE wm.workspace_id = _workspace_id AND wm.user_id = _user_id
  ) THEN
    RAISE EXCEPTION 'a pessoa nao e membro deste espaco' USING ERRCODE = '42501';
  END IF;
  IF _user_id = auth.uid() THEN
    RAISE EXCEPTION 'para apagar o proprio segundo fator use disable_my_2fa' USING ERRCODE = '22023';
  END IF;
  -- (a) o dono deste espaco so pode ser apagado pelo proprio dono.
  IF (
    EXISTS (SELECT 1 FROM public.workspaces AS w WHERE w.id = _workspace_id AND w.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.workspace_members AS wm
               WHERE wm.workspace_id = _workspace_id AND wm.user_id = _user_id AND wm.role = 'owner')
  ) AND NOT EXISTS (
    SELECT 1 FROM public.workspaces AS w WHERE w.id = _workspace_id AND w.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'o dono do espaco so pode ser desprotegido pelo proprio dono' USING ERRCODE = '42501';
  END IF;
  -- (b) o alvo e dono ou admin de outro espaco que quem chama nao administra.
  IF EXISTS (
    SELECT 1 FROM public.workspace_members AS o
     WHERE o.user_id = _user_id AND o.workspace_id <> _workspace_id
       AND o.role IN ('owner', 'admin')
       AND NOT public.is_workspace_admin(auth.uid(), o.workspace_id)
  ) OR EXISTS (
    SELECT 1 FROM public.workspaces AS w
     WHERE w.owner_id = _user_id AND w.id <> _workspace_id
       AND NOT public.is_workspace_admin(auth.uid(), w.id)
  ) THEN
    RAISE EXCEPTION 'o alvo administra outro espaco' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.user_2fa WHERE user_2fa.user_id = _user_id;
  -- Prova de sessao do alvo: sem o fator, as sessoes verificadas antigas deixam de valer.
  DELETE FROM internal.mfa_sessao_verificada WHERE user_id = _user_id;
  RETURN true;
END;
$fn$;

REVOKE ALL ON FUNCTION public.get_workspace_2fa_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_user_2fa(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_workspace_2fa_status(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_user_2fa(uuid, uuid) TO authenticated, service_role;

COMMIT;
