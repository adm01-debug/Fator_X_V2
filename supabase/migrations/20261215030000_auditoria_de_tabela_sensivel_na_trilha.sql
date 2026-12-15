-- Etapa NOVO-09 — `audit_trigger_fn` existe e não audita nada.
--
-- Medido em 14/12: nenhum trigger chamava a função nas tabelas sensíveis (a
-- contagem de triggers com essa função era 0). A causa está na própria
-- `20260402100000_advanced_features.sql`: o bloco `DO` que criaria os triggers
-- vinha ANTES da criação das tabelas `agents`, `budgets`, `guardrail_policies` e
-- `deploy_connections` no mesmo arquivo, então o `CREATE TRIGGER` falhava e o
-- arquivo inteiro abortava.
--
-- Segundo problema: a função grava em `public.audit_log`, que é a trilha LEGADA
-- (`20261203000000`: 2 linhas, trigger de partição com DDL por linha). A trilha
-- viva é `public.audit_log_v2`, particionada. Gravar na legada volta a disparar o
-- erro 55006 que aquela migration corrigiu. Aqui a função passa a gravar em
-- `audit_log_v2`, e a criação dos triggers é idempotente e roda depois das
-- tabelas existirem.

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

-- A trilha é escrita só pela função: o cliente não ganha INSERT direto por aqui.
REVOKE ALL ON FUNCTION public.audit_trigger_fn() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['agents', 'workspace_secrets', 'budgets', 'guardrail_policies', 'deploy_connections'] LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      RAISE NOTICE 'auditoria: tabela % nao existe, trigger ignorado', tbl;
      CONTINUE;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%s ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%s AFTER INSERT OR UPDATE OR DELETE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.audit_trigger_fn()',
      tbl, tbl
    );
    RAISE NOTICE 'auditoria: trigger trg_audit_% criado', tbl;
  END LOOP;
END $$;

COMMENT ON FUNCTION public.audit_trigger_fn() IS
  'Auditoria genérica de tabela: grava INSERT/UPDATE/DELETE em audit_log_v2 (trilha particionada).';
