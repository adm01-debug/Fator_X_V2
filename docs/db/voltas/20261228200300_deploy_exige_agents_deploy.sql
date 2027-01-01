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
CREATE OR REPLACE FUNCTION public.user_has_permission(
  p_user_id UUID,
  p_workspace_id UUID,
  p_permission_key TEXT
) RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role_id = (SELECT id FROM public.roles WHERE key = ur.role_key)
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id
      AND ur.workspace_id = p_workspace_id
      AND p.key = p_permission_key
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public;
