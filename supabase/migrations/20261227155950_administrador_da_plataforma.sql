-- Administrador da plataforma é quem está em public.platform_admins, a lista gerida pelo servidor.
-- Papel de área continua em user_roles e não muda. Nenhuma linha de dado muda.
CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id);
$function$;

-- 'platform_admin' não é papel de área.
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_papel_de_area;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_papel_de_area CHECK (role_key <> 'platform_admin');
