CREATE OR REPLACE FUNCTION public.verify_cron_token(_name text, _token text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'internal', 'public'
AS $function$SELECT EXISTS ( SELECT 1 FROM internal.cron_tokens WHERE name = _name AND token = _token AND length(_token) >= 32 );$function$
