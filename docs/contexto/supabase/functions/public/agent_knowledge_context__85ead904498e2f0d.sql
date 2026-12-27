CREATE OR REPLACE FUNCTION public.agent_knowledge_context(p_agente uuid, p_consulta text, p_limite integer DEFAULT 6)
 RETURNS TABLE(bases_usadas integer, trechos integer, contexto text, regras_fixas text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_workspace uuid;
  v_bases     uuid[];
  v_regras    text[];
  v_consulta  text := btrim(coalesce(p_consulta, ''));
  v_limite    integer := greatest(1, least(coalesce(p_limite, 6), 30));
BEGIN
  SELECT a.workspace_id, a.knowledge_base_ids, a.regras_fixas
    INTO v_workspace, v_bases, v_regras
  FROM public.agents AS a
  WHERE a.id = p_agente;

  -- Agente inexistente, sem workspace e de outro workspace dão o mesmo erro: não revela qual é.
  IF v_workspace IS NULL OR NOT (
    coalesce(auth.role(), '') = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.workspace_members AS wm
      WHERE wm.workspace_id = v_workspace AND wm.user_id = auth.uid()
    )
  ) THEN
    RAISE EXCEPTION 'agente fora do alcance do usuario' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH bases AS (
    SELECT kb.id FROM public.knowledge_bases AS kb
    WHERE kb.id = ANY (v_bases) AND kb.workspace_id = v_workspace
  ),
  escolhidos AS (
    SELECT c.content, c.chunk_index,
           extensions.word_similarity(v_consulta, c.content) AS relevancia
    FROM public.chunks AS c
    JOIN public.documents AS d ON d.id = c.document_id
    JOIN public.collections AS col ON col.id = d.collection_id
    JOIN bases AS b ON b.id = col.knowledge_base_id
    WHERE coalesce(c.is_active, true)
      AND coalesce(col.is_archived, false) = false
      AND coalesce(c.content, '') <> ''
      AND v_consulta <> ''
    ORDER BY relevancia DESC, c.chunk_index ASC
    LIMIT v_limite
  )
  SELECT
    (SELECT count(*)::integer FROM bases),
    count(*)::integer,
    coalesce(string_agg(e.content, E'\n\n---\n\n' ORDER BY e.relevancia DESC, e.chunk_index), ''),
    v_regras
  FROM escolhidos AS e
  WHERE e.relevancia > 0;
END;
$function$
