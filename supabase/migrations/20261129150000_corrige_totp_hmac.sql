-- BUG QUE IMPEDIA O 2FA DE FUNCIONAR.
--
-- `totp_matches()` chamava `public.hmac(...)`. Em Supabase a pgcrypto vive no
-- schema `extensions`, nao em `public` (sondado: extname=pgcrypto,
-- schema=extensions). Resultado: toda chamada estourava
--
--   ERROR 42883: function public.hmac(bytea, bytea, unknown) does not exist
--
-- ou seja, o TOTP nunca validou nada desde que foi criado. Nenhum teste pegou
-- porque a funcao nunca tinha sido executada a partir de um usuario real.
--
-- Correcao: schema qualificado `extensions.hmac` e `extensions` no search_path
-- (qualificar sem por no search_path quebraria se a extensao mudasse de lugar).

CREATE OR REPLACE FUNCTION public.totp_matches(_secret text, _token text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = 'pg_catalog', 'public', 'extensions'
AS $fn$
DECLARE
  _key        bytea;
  _counter    bigint;
  _msg        bytea;
  _hash       bytea;
  _code       text;
  _step       constant integer := 30;
  _i          integer;
  _window     constant integer := 1;   -- aceita 1 passo antes/depois
BEGIN
  IF _secret IS NULL OR _token IS NULL OR btrim(_token) !~ '^[0-9]{6}$' THEN
    RETURN false;
  END IF;

  _key := public.base32_decode(_secret);
  IF _key IS NULL OR octet_length(_key) = 0 THEN
    RETURN false;
  END IF;

  FOR _i IN -_window.._window LOOP
    _counter := floor(extract(epoch FROM now()) / _step)::bigint + _i;
    _msg := substring(int8send(_counter) FROM 1);
    _hash := extensions.hmac(_msg, _key, 'sha1');

    -- truncamento dinamico RFC 4226 5.3
    _code := lpad(
      (
        (
          (get_byte(_hash, 19) & 15) * 16777216
          + get_byte(_hash, (get_byte(_hash, 19) & 15) + 1) * 65536
          + get_byte(_hash, (get_byte(_hash, 19) & 15) + 2) * 256
          + get_byte(_hash, (get_byte(_hash, 19) & 15) + 3)
        ) % 1000000
      )::text, 6, '0');

    IF _code = btrim(_token) THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$fn$;

REVOKE ALL ON FUNCTION public.totp_matches(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.totp_matches(text, text) TO service_role;
