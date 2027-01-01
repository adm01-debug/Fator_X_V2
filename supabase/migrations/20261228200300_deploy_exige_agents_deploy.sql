-- L10-069: `user_has_permission` juntava `roles.workspace_id = user_roles.workspace_id`,
-- e o catalogo de papeis e global (workspace_id NULL): devolvia sempre false.
-- L10-041: `agents.deploy` so era conferida no front. Passa a valer no banco para
-- conexoes de deploy, deploys OpenClaw e promocao de versao a producao.
-- Policies RESTRICTIVE: somam-se as existentes (e as `somente_leitura_*`).
-- service_role (edges) nao passa por RLS; a checagem na edge e separada.
-- A trava de `agents.status` para producao e a de 20261228300400.
--
-- Como desfazer: DROP POLICY deploy_exige_permissao_ins/_upd/_del nas tabelas
-- abaixo e versao_producao_exige_permissao_ins/_upd/_del em agent_versions.

-- Volta: docs/db/voltas/20261228200300_deploy_exige_agents_deploy.sql
CREATE OR REPLACE FUNCTION public.user_has_permission(p_user_id uuid, p_workspace_id uuid, p_permission_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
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
      ON r.key = ur.role_key
     AND (r.workspace_id IS NULL OR r.workspace_id = ur.workspace_id)
    JOIN public.role_permissions AS rp ON rp.role_id = r.id
    JOIN public.permissions AS p ON p.id = rp.permission_id
    WHERE ur.user_id = p_user_id
      AND ur.workspace_id = p_workspace_id
      AND p.key = p_permission_key
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.pode_fazer_deploy(p_workspace_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT public.is_workspace_admin(auth.uid(), p_workspace_id)
      OR public.user_has_permission(auth.uid(), p_workspace_id, 'agents.deploy');
$function$;

REVOKE ALL ON FUNCTION public.pode_fazer_deploy(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_fazer_deploy(uuid) TO authenticated, service_role;

DO $$
DECLARE
  t text;
  -- Linha antiga sem workspace segue com o proprio autor (nao ha permissao a
  -- conferir), como ja permitiam as policies existentes.
  cond constant text := '((workspace_id IS NULL AND user_id = (SELECT auth.uid())) OR public.pode_fazer_deploy(workspace_id))';
BEGIN
  FOREACH t IN ARRAY ARRAY['deploy_connections', 'openclaw_deployments'] LOOP
    CONTINUE WHEN to_regclass('public.' || t) IS NULL;
    EXECUTE format('DROP POLICY IF EXISTS deploy_exige_permissao_ins ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY deploy_exige_permissao_ins ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK %s', t, cond);
    EXECUTE format('DROP POLICY IF EXISTS deploy_exige_permissao_upd ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY deploy_exige_permissao_upd ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING %s WITH CHECK %s', t, cond, cond);
    EXECUTE format('DROP POLICY IF EXISTS deploy_exige_permissao_del ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY deploy_exige_permissao_del ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING %s', t, cond);
  END LOOP;
END $$;

-- Salvar versao continua livre; so a que vai (ou ja esta) em producao exige a
-- permissao. Versao pessoal (sem workspace) segue com o autor.
DROP POLICY IF EXISTS versao_producao_exige_permissao_ins ON public.agent_versions;
CREATE POLICY versao_producao_exige_permissao_ins ON public.agent_versions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    environment IS DISTINCT FROM 'production'
    OR (workspace_id IS NULL AND user_id = (SELECT auth.uid()))
    OR public.pode_fazer_deploy(workspace_id)
  );

DROP POLICY IF EXISTS versao_producao_exige_permissao_upd ON public.agent_versions;
CREATE POLICY versao_producao_exige_permissao_upd ON public.agent_versions
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    environment IS DISTINCT FROM 'production'
    OR (workspace_id IS NULL AND user_id = (SELECT auth.uid()))
    OR public.pode_fazer_deploy(workspace_id)
  )
  WITH CHECK (
    environment IS DISTINCT FROM 'production'
    OR (workspace_id IS NULL AND user_id = (SELECT auth.uid()))
    OR public.pode_fazer_deploy(workspace_id)
  );

DROP POLICY IF EXISTS versao_producao_exige_permissao_del ON public.agent_versions;
CREATE POLICY versao_producao_exige_permissao_del ON public.agent_versions
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    environment IS DISTINCT FROM 'production'
    OR (workspace_id IS NULL AND user_id = (SELECT auth.uid()))
    OR public.pode_fazer_deploy(workspace_id)
  );
