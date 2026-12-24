CREATE OR REPLACE FUNCTION public.base32_decode(_value text)
 RETURNS bytea
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  _alphabet text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  _clean text;
  _bits int := 0;
  _buffer int := 0;
  _out bytea := ''::bytea;
  _idx int;
  _ch text;
BEGIN
  IF _value IS NULL THEN
    RETURN NULL;
  END IF;
  _clean := upper(replace(replace(replace(_value, ' ', ''), '-', ''), '=', ''));

  FOR i IN 1..length(_clean) LOOP
    _ch := substr(_clean, i, 1);
    _idx := position(_ch in _alphabet);
    IF _idx = 0 THEN
      RETURN NULL;
    END IF;
    _buffer := (_buffer << 5) | (_idx - 1);
    _bits := _bits + 5;
    IF _bits >= 8 THEN
      _bits := _bits - 8;
      _out := _out || set_byte('\x00'::bytea, 0, (_buffer >> _bits) & 255);
      _buffer := _buffer & ((1 << _bits) - 1);
    END IF;
  END LOOP;

  RETURN _out;
END;
$function$
