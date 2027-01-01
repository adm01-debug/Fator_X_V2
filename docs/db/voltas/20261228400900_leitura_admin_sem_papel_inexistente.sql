-- VOLTA de 20261228400900_leitura_admin_sem_papel_inexistente.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- policy "Admins can view audit logs" ON public.audit_log_v2: devolver a definicao de 20260513143630_cc1271a4-4da5-41f3-8c30-6527ccb75e84.sql.
-- policy "Admins inspect slack event dedupe" ON public.slack_event_dedupe: devolver a definicao de 20261126234500_objetos_raiz_tipos_e_colunas.sql.
-- policy "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs: devolver a definicao de 20261126234500_objetos_raiz_tipos_e_colunas.sql.
--
-- A migration tirou "Admins only" das particoes de audit_log_v2, o acesso direto
-- de anon/authenticated a elas e o EXECUTE de audit_trigger_fn. A volta devolve
-- isso (prod: particoes so com service_role, sem policy; replay do zero:
-- "Admins only" e os grants originais de cada particao).
BEGIN;

-- Policies de public.permissions: texto exato de producao.
DROP POLICY IF EXISTS permissions_member_select ON public.permissions;
CREATE POLICY permissions_member_select ON public.permissions FOR SELECT TO authenticated
  USING (((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids)) OR (user_id = ( SELECT auth.uid() AS uid))));
DROP POLICY IF EXISTS permissions_member_delete ON public.permissions;
CREATE POLICY permissions_member_delete ON public.permissions FOR DELETE TO authenticated
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)));
DROP POLICY IF EXISTS permissions_member_insert ON public.permissions;
CREATE POLICY permissions_member_insert ON public.permissions FOR INSERT TO authenticated
  WITH CHECK (((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))));
DROP POLICY IF EXISTS permissions_member_update ON public.permissions;
CREATE POLICY permissions_member_update ON public.permissions FOR UPDATE TO authenticated
  USING (((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))
  WITH CHECK (((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) OR ((workspace_id IS NULL) AND (user_id = auth.uid()))));

-- public.audit_trigger_fn: definicao anterior (20261215030000): sem a lista de
-- segredos, search_path public, pg_catalog e so service_role executa.
CREATE OR REPLACE FUNCTION public.audit_trigger_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $fn$
DECLARE
  ws_id UUID;
  row_id TEXT;
BEGIN
  -- Sem sessão (job, migration, service_role sem claim de usuário) não há autor
  -- a registrar: `user_id` é NOT NULL nas duas trilhas.
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    ws_id := COALESCE((to_jsonb(OLD))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(OLD))->>'id';
  ELSE
    ws_id := COALESCE((to_jsonb(NEW))->>'workspace_id', NULL)::UUID;
    row_id := (to_jsonb(NEW))->>'id';
  END IF;

  -- `resource_type` é NOT NULL na trilha: sem ele o INSERT quebra a auditoria em vez
  -- de gravá-la, e o trigger derruba a transação da tabela auditada.
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (
    auth.uid(),
    TG_OP || '.' || TG_TABLE_NAME,
    TG_TABLE_NAME,
    TG_TABLE_NAME,
    row_id,
    jsonb_build_object(
      'workspace_id', ws_id,
      'old_value', CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
      'new_value', CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
    )
  );
  RETURN COALESCE(NEW, OLD);
END;
$fn$;

REVOKE ALL ON FUNCTION public.audit_trigger_fn() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_trigger_fn() TO service_role;
DROP POLICY IF EXISTS "Admins can view audit logs" ON public.audit_log_v2;
CREATE POLICY "Admins can view audit logs" ON public.audit_log_v2
  FOR SELECT
  USING (auth.uid() IN (SELECT user_roles.user_id FROM public.user_roles WHERE user_roles.role_key = 'admin'::text));

-- Particoes de audit_log_v2: a definicao anterior vinha de 20261223230000_particoes_so_service_role.
-- Em producao as particoes ficam sem policy e so com service_role. No replay do
-- zero, a policy "Admins only" e os grants originais sao recriados. Em producao o
-- loop so fecha a RLS (ja fechada) e nao reabre acesso a ninguem.
DO $volta$
DECLARE
  p regclass;
  r record;
  v_service_only boolean := false;
  v_tem_admins boolean;
BEGIN
  IF to_regclass('internal.partitioned_families') IS NOT NULL THEN
    SELECT policy_kind = 'service_only' INTO v_service_only
      FROM internal.partitioned_families WHERE parent_table = 'audit_log_v2';
    IF v_service_only IS NULL AND to_regprocedure('public.is_workspace_admin(uuid, uuid)') IS NOT NULL THEN
      v_service_only := true;
    END IF;
  END IF;
  IF v_service_only IS TRUE THEN
    FOR p IN SELECT inhrelid::regclass FROM pg_inherits WHERE inhparent = 'public.audit_log_v2'::regclass
    LOOP
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', p);
      EXECUTE format('DROP POLICY IF EXISTS "Admins only" ON %s', p);
      FOR r IN SELECT n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = p::oid
      LOOP
        EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon, authenticated', r.nspname, r.relname);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE %I.%I TO service_role', r.nspname, r.relname);
      END LOOP;
    END LOOP;
    RETURN;
  END IF;
  FOR p IN SELECT inhrelid::regclass FROM pg_inherits WHERE inhparent = 'public.audit_log_v2'::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', p);
    CONTINUE WHEN v_service_only;
    SELECT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = p AND polname = 'Admins only') INTO v_tem_admins;
    IF NOT v_tem_admins THEN
      EXECUTE format('CREATE POLICY "Admins only" ON %s FOR ALL TO authenticated USING (( SELECT user_roles.role_key FROM public.user_roles WHERE ((user_roles.user_id = auth.uid()) AND (user_roles.role_key = ANY (ARRAY[''admin''::text, ''owner''::text])))) IS NOT NULL)', p);
    END IF;
    FOR r IN SELECT n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = p::oid
    LOOP
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE %I.%I TO anon, authenticated', r.nspname, r.relname);
    END LOOP;
  END LOOP;
END
$volta$;
DROP POLICY IF EXISTS "Admins inspect slack event dedupe" ON public.slack_event_dedupe;
CREATE POLICY "Admins inspect slack event dedupe" ON public.slack_event_dedupe
  FOR SELECT TO authenticated
  USING (EXISTS ( SELECT 1
   FROM public.user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = ANY (ARRAY['admin'::text, 'owner'::text]))))); 

-- policy "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs (versao anterior)
DROP POLICY IF EXISTS "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs;
CREATE POLICY "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs
  FOR SELECT TO authenticated
  USING (EXISTS ( SELECT 1
   FROM public.user_roles ur
  WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = 'platform_admin'::text)))); 

COMMIT;
