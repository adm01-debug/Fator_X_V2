CREATE OR REPLACE FUNCTION public.totp_matches(_secret text, _token text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  _key     bytea;
  _counter bigint;
  _hash    bytea;
  _offset  int;
  _binary  bigint;
  _code    text;
  _token_limpo text;
  _i       int;
BEGIN
  IF _secret IS NULL OR _token IS NULL THEN
    RETURN false;
  END IF;

  _token_limpo := regexp_replace(_token, '\s', '', 'g');
  IF _token_limpo !~ '^[0-9]{6}$' THEN
    RETURN false;
  END IF;

  _key := public.base32_decode(_secret);
  IF _key IS NULL OR octet_length(_key) = 0 THEN
    RETURN false;
  END IF;

  -- janela de +-1 passo (30s) para tolerar desvio de relogio do autenticador
  FOR _i IN -1..1 LOOP
    _counter := floor(extract(epoch FROM now()) / 30)::bigint + _i;
    _hash := public.hmac_sha1(_key, int8send(_counter));

    _offset := get_byte(_hash, 19) & 15;
    _binary := (get_byte(_hash, _offset) & 127)::bigint * 16777216
             +  get_byte(_hash, _offset + 1)::bigint * 65536
             +  get_byte(_hash, _offset + 2)::bigint * 256
             +  get_byte(_hash, _offset + 3)::bigint;

    _code := lpad((_binary % 1000000)::text, 6, '0');
    IF _code = _token_limpo THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$function$
