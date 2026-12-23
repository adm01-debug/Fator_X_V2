CREATE OR REPLACE FUNCTION public.vault_caller_is_service()
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  SELECT coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role';
$function$
