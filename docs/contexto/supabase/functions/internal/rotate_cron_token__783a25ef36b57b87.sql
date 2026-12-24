CREATE OR REPLACE FUNCTION internal.rotate_cron_token(_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'internal', 'public'
AS $function$BEGIN UPDATE internal.cron_tokens SET token = [REDACTED]), 'hex'), rotated_at = now() WHERE name = _name; IF NOT FOUND THEN RAISE EXCEPTION 'Token de cron desconhecido: %', _name; END IF; END;$function$
