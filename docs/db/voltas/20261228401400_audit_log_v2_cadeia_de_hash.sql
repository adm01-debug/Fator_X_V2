BEGIN;
-- VOLTA de 20261228401400_audit_log_v2_cadeia_de_hash.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- internal.audit_log_v2_hash: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS internal.audit_log_v2_hash;
-- internal.audit_log_v2_encadeia: criada por esta migration. Desfazer = DROP.
DROP TRIGGER IF EXISTS trg_audit_log_v2_cadeia ON public.audit_log_v2;
DROP FUNCTION IF EXISTS internal.audit_log_v2_encadeia CASCADE;
-- public.verify_audit_log_chain: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.verify_audit_log_chain CASCADE;
-- indice criado por esta migration:
DROP INDEX IF EXISTS public.idx_audit_log_v2_chain;

-- Colunas e sequencia criadas por esta migration: so saem se ninguem gravou nada nelas.
DO $volta$
DECLARE
  v_tem_col boolean;
  v_uso boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = 'public' AND c.relname = 'audit_log_v2'
                   AND a.attname = 'chain_seq' AND NOT a.attisdropped) INTO v_tem_col;
  IF NOT v_tem_col THEN RETURN; END IF;
  EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.audit_log_v2 WHERE chain_seq IS NOT NULL OR prev_hash IS NOT NULL OR row_hash IS NOT NULL)' INTO v_uso;
  IF v_uso THEN
    RAISE NOTICE 'volta 28401400: mantem chain_seq/prev_hash/row_hash (colunas em uso)';
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS trg_audit_log_v2_cadeia ON public.audit_log_v2;
  ALTER TABLE public.audit_log_v2 DROP COLUMN IF EXISTS chain_seq;
  ALTER TABLE public.audit_log_v2 DROP COLUMN IF EXISTS prev_hash;
  ALTER TABLE public.audit_log_v2 DROP COLUMN IF EXISTS row_hash;
  DROP SEQUENCE IF EXISTS internal.audit_log_v2_chain_seq;
END
$volta$;

COMMIT;
