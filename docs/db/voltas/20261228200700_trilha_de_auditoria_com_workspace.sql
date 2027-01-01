BEGIN;
-- VOLTA de 20261228200700_trilha_de_auditoria_com_workspace.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.audit_log_v2_preencher_workspace: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.audit_log_v2_preencher_workspace;
-- public.espelhar_audit_log_na_trilha: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.espelhar_audit_log_na_trilha CASCADE;
-- policy "audit_log_autor_insert" ON public.audit_log: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "audit_log_autor_insert" ON public.audit_log;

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

COMMIT;
