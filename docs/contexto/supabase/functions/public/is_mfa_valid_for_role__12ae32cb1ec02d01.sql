CREATE OR REPLACE FUNCTION public.is_mfa_valid_for_role()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _role text;
  _has_2fa boolean;
BEGIN
  SELECT ur.role_key INTO _role
    FROM public.user_roles ur
   WHERE ur.user_id = auth.uid()
   LIMIT 1;

  IF _role IS NULL OR _role <> 'workspace_admin' THEN
    RETURN true;
  END IF;

  IF (auth.jwt() ->> 'aal') = 'aal2' THEN
    RETURN true;
  END IF;

  SELECT (s.enabled AND s.last_verified_at IS NOT NULL) INTO _has_2fa
    FROM public.user_2fa s
   WHERE s.user_id = auth.uid();

  RETURN COALESCE(_has_2fa, false);
END;
$function$
