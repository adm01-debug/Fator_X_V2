-- L10-049 e L10-051: as policies de leitura destas tres tabelas exigiam
-- role_key `admin`, `owner` ou `platform_admin`, que ninguem tem (user_roles so
-- tem `workspace_admin`, medido em 27/12/2026): nada era legivel.
--
-- audit_log_v2: admin do workspace da linha, so pela coluna `workspace_id`
-- (20261228200700 a preenche, inclusive nas antigas). `metadata` vem do cliente
-- (log_audit_entry): le-la aqui deixaria qualquer logado plantar entrada na
-- trilha de outro workspace. Linhas de workspace_secrets e deploy_connections
-- copiam o registro auditado, que pode carregar credencial em `config`: so o
-- dono do workspace as ve. Linha sem workspace continua invisivel.
-- audit_trigger_fn (L10-092) deixa de copiar valor de segredo para a trilha.
-- slack_event_dedupe e pg_net_smoke_runs sao de plataforma (sem workspace):
-- is_platform_admin, que le `platform_admins` (20261228100200).

-- Volta: docs/db/voltas/20261228400900_leitura_admin_sem_papel_inexistente.sql
DROP POLICY IF EXISTS "Admins can view audit logs" ON public.audit_log_v2;
CREATE POLICY "Admins can view audit logs" ON public.audit_log_v2
  FOR SELECT TO authenticated
  USING (
    public.is_workspace_admin((SELECT auth.uid()), workspace_id)
    AND (
      COALESCE(entity_type, '') NOT IN ('workspace_secrets', 'deploy_connections')
      OR EXISTS (SELECT 1 FROM public.workspaces AS w
                  WHERE w.id = audit_log_v2.workspace_id
                    AND w.owner_id = (SELECT auth.uid()))
    )
  );

-- A regra acima vale na tabela-pai. Cada particao ainda tinha "Admins only" FOR
-- ALL e acesso direto para `authenticated`: um admin lia e apagava a trilha pela
-- particao. A trilha passa a ser acessada so pelo pai; `service_only` faz
-- `ensure_monthly_partitions` criar as proximas ja fechadas.
DO $$
DECLARE
  p regclass;
BEGIN
  IF to_regclass('internal.partitioned_families') IS NOT NULL THEN
    UPDATE internal.partitioned_families SET policy_kind = 'service_only'
     WHERE parent_table = 'audit_log_v2';
  END IF;
  DROP POLICY IF EXISTS "Admins only" ON public.audit_log_v2;
  FOR p IN SELECT inhrelid::regclass FROM pg_inherits WHERE inhparent = 'public.audit_log_v2'::regclass
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', p);
    EXECUTE format('DROP POLICY IF EXISTS "Admins only" ON %s', p);
    EXECUTE format('REVOKE ALL ON %s FROM anon, authenticated', p);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.audit_trigger_fn()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  ws_id UUID;
  row_id TEXT;
  -- Valor de segredo nunca entra na trilha.
  segredos CONSTANT text[] := ARRAY['key_value', 'encrypted_value', 'webhook_secret',
    'secret', 'api_key', 'token', 'access_token', 'refresh_token', 'password'];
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
      'old_value', CASE TG_OP WHEN 'INSERT' THEN NULL ELSE to_jsonb(OLD) - segredos END,
      'new_value', CASE TG_OP WHEN 'DELETE' THEN NULL ELSE to_jsonb(NEW) - segredos END
    )
  );
  RETURN COALESCE(NEW, OLD);
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_trigger_fn() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Admins inspect slack event dedupe" ON public.slack_event_dedupe;
CREATE POLICY "Admins inspect slack event dedupe" ON public.slack_event_dedupe
  FOR SELECT TO authenticated
  USING (public.is_platform_admin((SELECT auth.uid())));

DROP POLICY IF EXISTS "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs;
CREATE POLICY "Platform admins can read pg_net smoke runs" ON public.pg_net_smoke_runs
  FOR SELECT TO authenticated
  USING (public.is_platform_admin((SELECT auth.uid())));
