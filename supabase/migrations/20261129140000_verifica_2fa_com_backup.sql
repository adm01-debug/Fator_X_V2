-- Fecha o 2FA de ponta a ponta.
--
-- Estado encontrado (sondado no codigo, 2026-11-29):
--   * `verify_my_2fa` nao tinha NENHUM chamador em `src/` -> nao existia desafio
--     de segundo fator no login, apesar de o backend estar completo.
--   * Os 8 codigos de recuperacao eram gerados e gravados, mas nenhuma RPC os
--     consumia: quem perdesse o celular ficava sem acesso para sempre.
--
-- Esta funcao aceita as duas provas (TOTP de 6 digitos ou codigo de recuperacao)
-- e faz o consumo do backup code no mesmo statement que o valida, para que um
-- codigo nao possa ser gasto duas vezes por requisicoes concorrentes.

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
COMMENT ON FUNCTION public.verify_my_2fa_or_backup(text) IS
  'Valida TOTP ou codigo de recuperacao e consome o backup code usado. Usada no desafio pos-login.';
