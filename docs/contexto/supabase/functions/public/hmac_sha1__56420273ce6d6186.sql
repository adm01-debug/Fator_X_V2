CREATE OR REPLACE FUNCTION public.hmac_sha1(_key bytea, _msg bytea)
 RETURNS bytea
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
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
$function$
