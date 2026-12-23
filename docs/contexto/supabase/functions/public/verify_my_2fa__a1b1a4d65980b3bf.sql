CREATE OR REPLACE FUNCTION public.verify_my_2fa(_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  _secret text;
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
    RETURN true;
  END IF;

  RETURN false;
END;
$function$
