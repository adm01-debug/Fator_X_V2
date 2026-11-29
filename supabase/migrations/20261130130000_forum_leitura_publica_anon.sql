-- O forum publico (/help/:slug/forum e /help/:slug/forum/:threadId) e servido fora do
-- ProtectedRoute para visitantes anonimos, mas a unica policy de SELECT em forum_threads
-- e forum_posts e "forum_threads_member_select"/"forum_posts_member_select", que exige
-- membership do workspace:
--   (workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid())
-- Para `anon`, auth.uid() e NULL e get_user_workspace_ids(NULL) nao retorna nada, entao
-- o forum publico lista vazio para todo visitante nao logado.
--
-- A view forum_threads_safe ja aplica WHERE is_published, mas security_invoker preserva
-- a RLS -- que negava. Esta policy devolve a leitura anonima apenas do que e publicado
-- E pertence a um help center publicado, mantendo o isolamento de workspace para o resto.

DROP POLICY IF EXISTS "forum_threads_public_read" ON public.forum_threads;
CREATE POLICY "forum_threads_public_read"
  ON public.forum_threads
  FOR SELECT
  TO anon, authenticated
  USING (
    is_published = true
    AND help_center_id IN (
      SELECT hc.id FROM public.help_centers hc WHERE hc.is_published = true
    )
  );

DROP POLICY IF EXISTS "forum_posts_public_read" ON public.forum_posts;
CREATE POLICY "forum_posts_public_read"
  ON public.forum_posts
  FOR SELECT
  TO anon, authenticated
  USING (
    is_published = true
    AND EXISTS (
      SELECT 1
      FROM public.forum_threads t
      JOIN public.help_centers hc ON hc.id = t.help_center_id
      WHERE t.id = forum_posts.thread_id
        AND t.is_published = true
        AND hc.is_published = true
    )
  );

COMMENT ON POLICY "forum_threads_public_read" ON public.forum_threads IS
  'Leitura anonima de threads publicadas em help centers publicados (forum publico).';
COMMENT ON POLICY "forum_posts_public_read" ON public.forum_posts IS
  'Leitura anonima de respostas publicadas em threads publicadas de help centers publicados.';
