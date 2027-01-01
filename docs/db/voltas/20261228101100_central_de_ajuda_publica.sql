-- VOLTA de 20261228101100_central_de_ajuda_publica.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- policy "help_centers_publico_select" ON public.help_centers: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "help_centers_publico_select" ON public.help_centers;
-- policy "kb_articles_publico_select" ON public.kb_articles: criada por esta migration. Desfazer = DROP.
DROP POLICY IF EXISTS "kb_articles_publico_select" ON public.kb_articles;
-- Grants dados a anon nesta migration (leitura publica de artigos publicados).
REVOKE SELECT ON public.help_centers, public.kb_articles FROM anon;
