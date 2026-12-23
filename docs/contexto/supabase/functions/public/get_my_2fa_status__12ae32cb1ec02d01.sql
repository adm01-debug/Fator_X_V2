CREATE OR REPLACE FUNCTION public.get_my_2fa_status()
 RETURNS TABLE(enabled boolean, last_verified_at timestamp with time zone, configured_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT enabled, last_verified_at, created_at
  FROM public.user_2fa
  WHERE user_id = auth.uid();
$function$
