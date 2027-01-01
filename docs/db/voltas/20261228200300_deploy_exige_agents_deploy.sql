-- VOLTA de 20261228200300_deploy_exige_agents_deploy.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- public.pode_fazer_deploy: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.pode_fazer_deploy CASCADE;
-- policy "versao_producao_exige_permissao_ins" ON public.agent_versions: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "versao_producao_exige_permissao_ins" ON public.agent_versions;
-- policy "versao_producao_exige_permissao_upd" ON public.agent_versions: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "versao_producao_exige_permissao_upd" ON public.agent_versions;
-- policy "versao_producao_exige_permissao_del" ON public.agent_versions: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "versao_producao_exige_permissao_del" ON public.agent_versions;

-- public.user_has_permission: definicao anterior, de 20260405000002_rbac_system.sql
CREATE OR REPLACE FUNCTION public.user_has_permission(p_user_id uuid, p_workspace_id uuid, p_permission_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL OR p_permission_key IS NULL THEN
    RETURN false;
  END IF;

  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
     AND (auth.uid() IS NULL OR (
       p_user_id IS DISTINCT FROM auth.uid()
       AND NOT public.is_workspace_admin(auth.uid(), p_workspace_id)
     )) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    JOIN public.roles AS r
      ON r.workspace_id = ur.workspace_id AND r.key = ur.role_key
    JOIN public.role_permissions AS rp ON rp.role_id = r.id
    JOIN public.permissions AS p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id
      AND ur.workspace_id = p_workspace_id
      AND p.key = p_permission_key
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.user_has_permission(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_has_permission(uuid, uuid, text) TO authenticated;
