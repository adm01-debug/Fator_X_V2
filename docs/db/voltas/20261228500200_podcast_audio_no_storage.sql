-- VOLTA de 20261228500200_podcast_audio_no_storage.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- O que NAO se desfaz: coluna notebook_podcasts.user_id fica (apagar coluna com dado e proibido).
BEGIN;
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Members read workspace podcasts" ON storage.objects';
    EXECUTE 'DROP POLICY IF EXISTS "Author or admin delete workspace podcasts" ON storage.objects';
  END IF;
END $$;
COMMIT;