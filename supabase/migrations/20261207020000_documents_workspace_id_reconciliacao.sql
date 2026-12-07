-- A coluna `documents.workspace_id` existe em producao (esta em
-- `src/integrations/supabase/types.ts`) e e usada pela etapa 172
-- (`rag_embed_pending_chunks`), mas nenhuma migration a cria: a
-- reconciliacao de 20261126234500 lista as colunas de `documents` e omite
-- justamente essa. Banco novo (preview, clone, restore) quebra com
-- `column d.workspace_id does not exist` (SQLSTATE 42703).
--
-- Aditivo e idempotente: em producao nao faz nada.

ALTER TABLE IF EXISTS public.documents
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_documents_workspace_id
  ON public.documents (workspace_id);

COMMENT ON COLUMN public.documents.workspace_id IS
  'Workspace dono do documento. Usada por rag_embed_pending_chunks (etapa 172) e pelo escopo de cobertura de embedding.';