CREATE OR REPLACE FUNCTION public.rag_embed_pending_chunks(_workspace_id uuid)
 RETURNS TABLE(id uuid, content text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
