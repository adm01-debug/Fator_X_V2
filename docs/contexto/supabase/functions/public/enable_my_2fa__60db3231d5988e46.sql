CREATE OR REPLACE FUNCTION public.enable_my_2fa(_secret text, _token text, _backup_codes text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
$function$
