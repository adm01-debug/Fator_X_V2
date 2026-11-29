-- 2FA NAO FUNCIONAVA: `extensions.hmac` nao e o HMAC do RFC 2104.
--
-- A migration anterior (20261129150000) corrigiu o schema da pgcrypto, mas a
-- funcao continuou devolvendo `false` para qualquer codigo TOTP valido.
-- Sondado no banco vivo com chave/mensagem fixas:
--
--   RFC 2104 (Python):  ae042262e3a4ef6ce66043dce62740df73202a28
--   extensions.hmac():  fcb4a41a622647d9e887cb537afa310f7cff41a5
--   inversa trocada:    73e4aa69b6d24e10917e083df3f76517c795475b
--
-- `extensions.digest()` esta correto (SHA1 de 'abc' = a9993e36...), entao o
-- HMAC passa a ser montado aqui, com ipad/opad do RFC 2104 sobre `digest`:
--
--   hmac_sha1(key,msg) = sha1( opad || sha1( ipad || msg ) )
--
-- validado byte a byte contra o Python (ae042262e3a4ef6ce66043dce62740df73202a28).
--
-- `totp_matches` tambem virou STABLE: usava `now()` dentro de funcao IMMUTABLE,
-- o que permite ao planner dobrar o resultado em constante.

CREATE OR REPLACE FUNCTION public.hmac_sha1(_key bytea, _msg bytea)
RETURNS bytea
LANGUAGE plpgsql
IMMUTABLE
SET search_path = 'pg_catalog', 'public', 'extensions'
AS $fn$
DECLARE
  _k    bytea;
  _ipad bytea := decode(repeat('00', 64), 'hex');
  _opad bytea := decode(repeat('00', 64), 'hex');
  _i    int;
BEGIN
  IF _key IS NULL OR _msg IS NULL THEN
    RETURN NULL;
  END IF;

  _k := CASE WHEN octet_length(_key) > 64 THEN extensions.digest(_key, 'sha1') ELSE _key END;
  _k := _k || decode(repeat('00', 64 - octet_length(_k)), 'hex');

  FOR _i IN 0..63 LOOP
    _ipad := set_byte(_ipad, _i, get_byte(_k, _i) # 54);
    _opad := set_byte(_opad, _i, get_byte(_k, _i) # 92);
  END LOOP;

  RETURN extensions.digest(_opad || extensions.digest(_ipad || _msg, 'sha1'), 'sha1');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.totp_matches(_secret text, _token text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'extensions'
AS $fn$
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
$fn$;

REVOKE ALL ON FUNCTION public.hmac_sha1(bytea, bytea) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hmac_sha1(bytea, bytea) TO authenticated, service_role;
