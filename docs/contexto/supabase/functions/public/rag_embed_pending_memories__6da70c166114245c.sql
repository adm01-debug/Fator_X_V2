CREATE OR REPLACE FUNCTION public.rag_embed_pending_memories(_workspace_id uuid)
 RETURNS TABLE(id uuid, content text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
