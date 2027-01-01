-- Volta de 20261228100200_papel_de_plataforma_nao_autoatribuivel.sql.
-- Devolve is_platform_admin(uuid) a versao que estava em producao (so platform_admins)
-- e remove as duas policies RESTRICTIVE que a migration criou em public.user_roles.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id);
$function$;

REVOKE EXECUTE ON FUNCTION public.is_platform_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS user_roles_sem_plataforma_insert ON public.user_roles;
DROP POLICY IF EXISTS user_roles_sem_plataforma_update ON public.user_roles;

COMMIT;