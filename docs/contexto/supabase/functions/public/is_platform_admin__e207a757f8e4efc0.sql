CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT _user_id IS NOT NULL
     AND (
       EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id)
       -- honra a intencao das policies que ja citam este role_key, sem depender dele
       OR EXISTS (
         SELECT 1 FROM public.user_roles AS ur
         WHERE ur.user_id = _user_id AND ur.role_key = 'platform_admin'
       )
     );
$function$
