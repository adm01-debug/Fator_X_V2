-- VOLTA de 20261228200700_trilha_de_auditoria_com_workspace.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- Desfaz exatamente o que a migration criou:
--   * funcao public.audit_log_v2_preencher_workspace() e trigger trg_audit_log_v2_a_workspace
--     (em audit_log_v2 e nas particoes);
--   * policy audit_log_autor_insert e trigger trg_audit_log_espelho em public.audit_log;
--   * public.log_audit_entry volta a versao de 20261204180000;
--   * public.audit_log.status/reason/resource_name voltam a versao antiga se ninguem gravou nelas;
--   * trigger trg_audit_log_partition em public.audit_log volta (o auditoria nao e particionada).
BEGIN;

DROP TRIGGER IF EXISTS trg_audit_log_v2_a_workspace ON public.audit_log_v2;
DO $volta$
DECLARE
  p regclass;
BEGIN
  FOR p IN SELECT inhrelid::regclass FROM pg_inherits WHERE inhparent = 'public.audit_log_v2'::regclass
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_log_v2_a_workspace ON %s', p);
  END LOOP;
END
$volta$;
DROP FUNCTION IF EXISTS public.audit_log_v2_preencher_workspace();

DROP TRIGGER IF EXISTS trg_audit_log_espelho ON public.audit_log;
DROP FUNCTION IF EXISTS public.espelhar_audit_log_na_trilha();
DROP POLICY IF EXISTS audit_log_autor_insert ON public.audit_log;

-- public.log_audit_entry: definicao anterior, de 20261204180000_auditoria_todas_as_funcoes_na_trilha_particionada.sql
CREATE OR REPLACE FUNCTION public.log_audit_entry(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), p_action, p_entity_type, p_entity_id, p_entity_type, p_metadata);
END;
$fn$;

-- Colunas criadas por esta migration: so saem se ninguem gravou nada nelas.
DO $volta$
DECLARE
  v_tem_col boolean;
  v_uso boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relname = 'audit_log'
                   AND a.attname = 'status' AND NOT a.attisdropped) INTO v_tem_col;
  IF NOT v_tem_col THEN RETURN; END IF;
  EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.audit_log WHERE status IS NOT NULL OR reason IS NOT NULL OR resource_name IS NOT NULL)' INTO v_uso;
  IF v_uso THEN
    RAISE NOTICE 'volta 28200700: mantem status/reason/resource_name (colunas em uso)';
    RETURN;
  END IF;
  ALTER TABLE public.audit_log DROP COLUMN IF EXISTS status;
  ALTER TABLE public.audit_log DROP COLUMN IF EXISTS reason;
  ALTER TABLE public.audit_log DROP COLUMN IF EXISTS resource_name;
END
$volta$;

-- Trigger que a migration derrubou por engano (audit_log nao e particionada):
-- volta o que a versao anterior tinha, sem inventar funcao.
DO $volta$
BEGIN
  IF to_regprocedure('public.trg_auto_partition()') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_audit_log_partition ON public.audit_log';
    EXECUTE 'CREATE TRIGGER trg_audit_log_partition BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.trg_auto_partition()';
  END IF;
END
$volta$;

COMMIT;
