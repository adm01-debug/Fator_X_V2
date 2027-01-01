-- L09-030: as policies de `user_roles` so conferem se quem grava administra o
-- workspace. Quem cria um workspace podia gravar para si
-- role_key = 'platform_admin' e `is_platform_admin` passava a devolver true.
-- Medido em producao (27/12/2026): nenhuma linha de user_roles usa esse papel;
-- os admins de plataforma estao em `platform_admins`.
--
-- Como desfazer: recriar `is_platform_admin` de 20261202200000 e
--   DROP POLICY user_roles_sem_plataforma_insert / _update ON public.user_roles;

-- Volta: docs/db/voltas/20261228100200_papel_de_plataforma_nao_autoatribuivel.sql
CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT _user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.platform_admins AS pa WHERE pa.user_id = _user_id);
$function$;

-- `pg_net_smoke_runs` e outras policies ainda leem o role_key direto, por isso
-- a gravacao tambem e barrada. RESTRICTIVE: soma-se as policies existentes.
DROP POLICY IF EXISTS user_roles_sem_plataforma_insert ON public.user_roles;
CREATE POLICY user_roles_sem_plataforma_insert ON public.user_roles
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (role_key IS DISTINCT FROM 'platform_admin');

DROP POLICY IF EXISTS user_roles_sem_plataforma_update ON public.user_roles;
CREATE POLICY user_roles_sem_plataforma_update ON public.user_roles
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (role_key IS DISTINCT FROM 'platform_admin');
