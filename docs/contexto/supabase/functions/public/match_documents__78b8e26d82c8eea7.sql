CREATE OR REPLACE FUNCTION public.match_documents(query_embedding vector, match_threshold double precision DEFAULT 0.4, match_count integer DEFAULT 10, p_knowledge_base_id uuid DEFAULT NULL::uuid, p_embedding_model text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, document_id uuid, content text, similarity double precision)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT
    c.id,
    c.document_id,
    c.content,
    1 - (c.embedding OPERATOR(extensions.<=>) query_embedding) AS similarity
  FROM public.chunks c
  WHERE c.embedding IS NOT NULL
    AND c.embedding_status = 'done'
    AND (p_knowledge_base_id IS NULL OR c.knowledge_base_id = p_knowledge_base_id)
    AND 1 - (c.embedding OPERATOR(extensions.<=>) query_embedding) > match_threshold
  ORDER BY c.embedding OPERATOR(extensions.<=>) query_embedding
  LIMIT LEAST(GREATEST(match_count, 1), 100);
$function$
