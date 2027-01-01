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

-- public.audit_trigger_fn: definicao anterior, de 20261215030000_auditoria_de_tabela_sensivel_na_trilha.sql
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

REVOKE ALL ON FUNCTION public.audit_trigger_fn() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_trigger_fn() TO anon, authenticated, service_role;

-- policy "Admins can view audit logs" ON public.audit_log_v2 (versao anterior)
DROP POLICY IF EXISTS "Admins can view audit logs" ON public.audit_log_v2;
CREATE POLICY "Admins can view audit logs" ON public.audit_log_v2
  FOR SELECT
  USING (auth.uid() IN (SELECT user_roles.user_id FROM public.user_roles WHERE user_roles.role_key = 'admin'::text));

-- Particoes: a definicao anterior vinha de 20261223230000_particoes_so_service_role
-- (em producao as particoes ficam sem policy e so com service_role). No replay do
-- zero, a policy "Admins only" e os grants originais sao recriados.
DO $volta$
DECLARE
  p regclass;
  -- no banco novo (replay) a policy original estava publica;
  -- em producao ('service_only' em policy_kind) a particao e fechada.
BEGIN
  FOR p IN SELECT inhrelid::regclass FROM pg_inherits WHERE inhparent = 'public.audit_log_v2'::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', p);
  END LOOP;
END
$volta$;

-- policy "Admins inspect slack event dedupe" ON public.slack_event_dedupe (versao anterior)
DROP POLICY IF EXISTS "Admins inspect slack event dedupe" ON public.slack_event_dedupe;
CREATE POLICY "Admins inspect slack event dedupe" ON public.slack_event_dedupe
  FOR SELECT TO authenticated
  USING (public.is_platform_admin((SELECT auth.uid())));

-- policy "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs (versao anterior)
DROP POLICY IF EXISTS "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs;
CREATE POLICY "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin((SELECT auth.uid())));

COMMIT;
