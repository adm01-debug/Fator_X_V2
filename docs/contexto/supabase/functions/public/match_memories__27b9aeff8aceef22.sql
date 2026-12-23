CREATE OR REPLACE FUNCTION public.match_memories(query_embedding vector, p_agent_id uuid, match_count integer DEFAULT 5, match_threshold double precision DEFAULT 0.6)
 RETURNS TABLE(id uuid, memory_type text, content text, source text, similarity double precision)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    m.id,
    m.memory_type,
    m.content,
    m.source,
    1 - (m.embedding <=> query_embedding) AS similarity
  FROM public.agent_memories m
  WHERE m.agent_id = p_agent_id
    AND m.embedding IS NOT NULL
    AND (m.expires_at IS NULL OR m.expires_at > now())
    AND 1 - (m.embedding <=> query_embedding) > match_threshold
  ORDER BY m.embedding <=> query_embedding
  LIMIT match_count;
END;
$function$
