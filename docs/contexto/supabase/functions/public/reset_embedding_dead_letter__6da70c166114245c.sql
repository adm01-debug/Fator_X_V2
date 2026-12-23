CREATE OR REPLACE FUNCTION public.reset_embedding_dead_letter(_workspace_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = _workspace_id AND user_id = auth.uid()
      AND role IN ('owner','admin')
  ) THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  UPDATE public.agent_memories_v2 m
  SET embed_attempts = 0, embed_last_error = NULL
  FROM public.agents a
  WHERE m.agent_id = a.id
    AND a.workspace_id = _workspace_id
    AND m.embedding IS NULL
    AND m.embed_attempts >= 3;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$
