CREATE OR REPLACE FUNCTION public.is_user_locked_out(target_email text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  failed_count integer;
BEGIN
  IF target_email IS NULL OR btrim(target_email) = '' THEN
    RETURN false;
  END IF;

  SELECT count(*) INTO failed_count
  FROM public.auth_attempts
  WHERE lower(email) = lower(btrim(target_email))
    AND success = false
    AND created_at > now() - interval '15 minutes';

  RETURN failed_count >= 5;
END;
$function$
