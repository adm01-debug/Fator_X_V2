CREATE OR REPLACE FUNCTION public.hybrid_memory_search_notebook(p_query text, p_notebook_id uuid, p_limit integer DEFAULT 15)
 RETURNS TABLE(id uuid, document_id uuid, content text, metadata jsonb, score double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT c.id, c.document_id, c.content, c.metadata,
         ts_rank(to_tsvector('portuguese', c.content),
                 plainto_tsquery('portuguese', p_query))::float AS score
  FROM public.chunks c
  JOIN public.documents d ON d.id = c.document_id
  JOIN public.collections col ON col.id = d.collection_id
  JOIN public.knowledge_bases kb ON kb.id = col.knowledge_base_id
  WHERE c.embedding_status = 'done'
    -- notebook = knowledge base dona dos chunks (mesmo mapeamento do cerebro-query)
    AND (p_notebook_id IS NULL OR col.knowledge_base_id = p_notebook_id)
    -- isolamento multi-tenant: o chamador so enxerga bases do proprio workspace
    AND kb.workspace_id IN (
      SELECT public.get_user_workspace_ids(auth.uid())
    )
    AND to_tsvector('portuguese', c.content)
        @@ plainto_tsquery('portuguese', p_query)
  ORDER BY score DESC
  LIMIT p_limit;
$function$
