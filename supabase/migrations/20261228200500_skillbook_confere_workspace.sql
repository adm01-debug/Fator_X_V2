-- L01-014: `read_skillbook` e `record_agent_skill_outcome` sao SECURITY DEFINER,
-- executaveis por qualquer logado, e nao conferiam de quem e o agente. Mesma
-- regra de `learn_agent_skill`: membro do workspace do agente (ou dono, se o
-- agente nao tem workspace), mais o dono do workspace que nao esta na lista de
-- membros (ha um em producao). service_role segue livre.

-- Volta: docs/db/voltas/20261228200500_skillbook_confere_workspace.sql
CREATE OR REPLACE FUNCTION public.pode_usar_skillbook(p_agent_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(auth.role(), '') = 'service_role'
      OR EXISTS (
        SELECT 1 FROM public.agents AS a
         WHERE a.id = p_agent_id
           AND CASE
                 WHEN a.workspace_id IS NULL THEN a.user_id = auth.uid()
                 ELSE EXISTS (
                   SELECT 1 FROM public.workspace_members AS wm
                    WHERE wm.workspace_id = a.workspace_id AND wm.user_id = auth.uid())
                   OR EXISTS (
                   SELECT 1 FROM public.workspaces AS w
                    WHERE w.id = a.workspace_id AND w.owner_id = auth.uid())
               END
      );
$function$;

REVOKE ALL ON FUNCTION public.pode_usar_skillbook(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.read_skillbook(p_agent_id uuid, p_min_confidence numeric DEFAULT 0.5, p_limit integer DEFAULT 8)
 RETURNS TABLE(skill_name text, pattern text, description text, confidence numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT s.skill_name, s.pattern, s.description, s.confidence
  FROM public.agent_skills s
  WHERE s.agent_id = p_agent_id
    AND public.pode_usar_skillbook(p_agent_id)
    AND s.skill_name IS NOT NULL
    AND coalesce(s.confidence, 0) >= coalesce(p_min_confidence, 0.5)
  ORDER BY s.confidence DESC NULLS LAST, s.updated_at DESC NULLS LAST
  LIMIT greatest(1, least(coalesce(p_limit, 8), 25));
$function$;

CREATE OR REPLACE FUNCTION public.record_agent_skill_outcome(p_agent_id uuid, p_skill_name text, p_success boolean)
 RETURNS public.agent_skills
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.agent_skills;
BEGIN
  IF NOT public.pode_usar_skillbook(p_agent_id) THEN
    RAISE EXCEPTION 'agente fora do workspace do usuario' USING ERRCODE = '42501';
  END IF;

  UPDATE public.agent_skills s
  SET success_count = coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END,
      failure_count = coalesce(s.failure_count, 0) + CASE WHEN p_success THEN 0 ELSE 1 END,
      confidence = (coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END)::numeric
                   / nullif(
                       coalesce(s.success_count, 0) + CASE WHEN p_success THEN 1 ELSE 0 END
                       + coalesce(s.failure_count, 0) + CASE WHEN p_success THEN 0 ELSE 1 END, 0),
      updated_at = now()
  WHERE s.agent_id = p_agent_id
    AND s.skill_name = btrim(coalesce(p_skill_name, ''))
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;
