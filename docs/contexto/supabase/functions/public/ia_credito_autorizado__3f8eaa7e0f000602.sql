CREATE OR REPLACE FUNCTION public.ia_credito_autorizado(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  SELECT p_user_id IS NOT NULL
     AND (p_user_id = auth.uid() OR COALESCE(auth.role(), '') = 'service_role');
$function$
