-- 20261203010000_consent_records_agent_id_e_version.sql
--
-- As colunas `agent_id` e `version` de `public.consent_records` foram criadas
-- direto em produção (drift) e só existem no banco de origem. A tentativa
-- anterior de declará-las as colocou dentro de
-- `20261126234500_objetos_raiz_tipos_e_colunas.sql`, que JÁ está aplicado no
-- projeto de preview: migration aplicada nunca roda de novo, então a coluna
-- continuava ausente e `20261129023000_consentimento_lgpd.sql` quebrava com
-- "column c.version does not exist" (falha medida no check "Supabase Preview").
--
-- Aqui a declaração ganha migration própria, posterior a todas as que já
-- rodaram, para que o banco reconstruído do zero (preview, CI e restore de
-- backup) fique idêntico à produção.

ALTER TABLE IF EXISTS public.consent_records ADD COLUMN IF NOT EXISTS agent_id UUID;
ALTER TABLE IF EXISTS public.consent_records ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'consent_records'
      AND column_name = 'version'
      AND is_nullable = 'YES'
  ) THEN
    UPDATE public.consent_records SET version = 1 WHERE version IS NULL;
    ALTER TABLE public.consent_records ALTER COLUMN version SET DEFAULT 1;
  END IF;
END $$;
