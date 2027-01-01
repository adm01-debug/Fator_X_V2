-- L08-118: /help/:slug nao carregava sem login (nenhuma policy para anon).
-- Leitura apenas do que esta publicado. So `anon`: para logado, as policies por
-- workspace continuam iguais. O artigo precisa ser do mesmo workspace da
-- central: a policy de INSERT nao confere `help_center_id`, e o id da central
-- publicada e publico.

-- Volta: docs/db/voltas/20261228101100_central_de_ajuda_publica.sql
DROP POLICY IF EXISTS help_centers_publico_select ON public.help_centers;
CREATE POLICY help_centers_publico_select ON public.help_centers
  FOR SELECT TO anon
  USING (is_published);

DROP POLICY IF EXISTS kb_articles_publico_select ON public.kb_articles;
CREATE POLICY kb_articles_publico_select ON public.kb_articles
  FOR SELECT TO anon
  USING (
    status = 'published'
    AND EXISTS (
      SELECT 1 FROM public.help_centers h
       WHERE h.id = kb_articles.help_center_id AND h.is_published
         AND h.workspace_id = kb_articles.workspace_id
    )
  );

GRANT SELECT ON public.help_centers, public.kb_articles TO anon;
