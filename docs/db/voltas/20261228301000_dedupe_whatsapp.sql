-- VOLTA de 20261228301000_dedupe_whatsapp.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: nada. Os indices nao existiam em producao (conferido em 27/12/2026).
BEGIN;
DROP INDEX IF EXISTS public.idx_wa_webhook_dedup;
DROP INDEX IF EXISTS public.idx_openclaw_whatsapp_msgs_external;
COMMIT;