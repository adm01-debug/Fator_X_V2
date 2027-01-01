-- Volta de 20261228100200_papel_de_plataforma_nao_autoatribuivel.sql.
-- Recria is_platform_admin(uuid) na versao de 20261202200000 (platform_admins
-- OU user_roles.role_key = 'platform_admin') e remove as duas policies
-- RESTRICTIVE que a migration criou em public.user_roles.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $"function$"
  SELECT _user_id IS NOT NULL
     AND (
       EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id)
       OR EXISTS (
         SELECT 1 FROM public.user_roles AS ur
         WHERE ur.user_id = _user_id AND ur.role_key = 'platform_admin'
       )
     );
$"function$";

REVOKE EXECUTE ON FUNCTION public.is_platform_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS user_roles_sem_plataforma_insert ON public.user_roles;
DROP POLICY IF EXISTS user_roles_sem_plataforma_update ON public.user_roles;

COMMIT;