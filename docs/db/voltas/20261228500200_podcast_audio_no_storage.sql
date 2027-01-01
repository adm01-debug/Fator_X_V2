-- VOLTA de 20261228500200_podcast_audio_no_storage.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- policy "Members read workspace podcasts" ON storage.objects: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "Members read workspace podcasts" ON storage.objects;
-- policy "Author or admin delete workspace podcasts" ON storage.objects: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "Author or admin delete workspace podcasts" ON storage.objects;
-- O que NAO se desfaz: coluna notebook_podcasts.user_id fica (apagar coluna com dado e proibido).

