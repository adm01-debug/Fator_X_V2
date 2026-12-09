-- Etapa 172: o card de cobertura só é honesto se o botão dele conseguir
-- reprocessar. Até aqui o clique em "liberar para nova tentativa" zerava
-- `embed_attempts` e avisava que o reprocessamento dependia de um novo envio de
-- documento — porque a edge `rag-embed-backfill` só aceitava chamada interna
-- (secret de cron) ou escopo por `document_id`, nunca por workspace.
--
-- Aqui a edge passa a aceitar `workspace_id` de um usuário autenticado:
--   * a autorização é verificada aqui, no banco (membro do workspace), e o
--     chamador só recebe as linhas daquele workspace;
--   * o usuário NUNCA executa como service_role — é ele mesmo (`auth.uid()`);
--   * a service_role continua com acesso total (chamada de cron/plataforma).
--
-- Não há `workspace_id` em `agent_memories_v2`: o vínculo é via
-- `agents.workspace_id` (mesmo caminho de `get_embedding_coverage`).

-- REPLAY: a coluna `documents.workspace_id` existe em producao, mas nenhuma
-- migration anterior a esta a cria (a reconciliacao ficou em
-- 20261207020000_documents_workspace_id_reconciliacao.sql, que roda DEPOIS).
-- Banco novo (preview, clone, restore) quebrava aqui com
-- `column d.workspace_id does not exist` (SQLSTATE 42703).
-- Aditivo e idempotente: em producao nao faz nada.
ALTER TABLE IF EXISTS public.documents
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public.rag_embed_pending_memories(_workspace_id uuid)
RETURNS TABLE(id uuid, content text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.id, m.content
  FROM public.agent_memories_v2 m
  JOIN public.agents a ON a.id = m.agent_id
  WHERE a.workspace_id = _workspace_id
    AND m.embedding IS NULL
    AND m.embed_attempts < 3
    AND m.content IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = _workspace_id
         AND wm.user_id = auth.uid()
    )
  ORDER BY m.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.rag_embed_pending_memories(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rag_embed_pending_memories(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.rag_embed_pending_memories(uuid) IS
  'Memorias pendentes de embedding de um workspace. Membro do workspace (authenticated) ou service_role.';

CREATE OR REPLACE FUNCTION public.rag_embed_pending_chunks(_workspace_id uuid)
RETURNS TABLE(id uuid, content text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.content
  FROM public.chunks c
  JOIN public.documents d ON d.id = c.document_id
  WHERE d.workspace_id = _workspace_id
    AND c.embedding IS NULL
    AND c.embedding_status IN ('pending', 'failed')
    AND c.embed_attempts < 5
    AND c.content IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = _workspace_id
         AND wm.user_id = auth.uid()
    )
  ORDER BY c.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.rag_embed_pending_chunks(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rag_embed_pending_chunks(uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.rag_embed_pending_chunks(uuid) IS
  'Chunks pendentes de embedding de um workspace. Membro do workspace (authenticated) ou service_role.';