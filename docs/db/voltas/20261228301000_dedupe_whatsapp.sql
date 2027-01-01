-- VOLTA de 20261228301000_dedupe_whatsapp.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- indice idx_wa_webhook_dedup: ja existia em 20260408190000_whatsapp_webhook.sql (a migration trocou o formato). Restaurar de la.
-- indice idx_openclaw_whatsapp_msgs_external: ja existia em 20260721153331_c664fb87-ea39-4e7d-8418-c12f589310b1.sql (a migration trocou o formato). Restaurar de la.

