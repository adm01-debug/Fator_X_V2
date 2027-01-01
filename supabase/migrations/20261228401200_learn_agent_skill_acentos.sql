-- L02-102: a mensagem de validacao de learn_agent_skill saia com acentuacao
-- corrompida (UTF-8 lido como Latin-1) — 20261215100000 foi gravada assim. Mesmo
-- corpo, com o texto corrigido e o dono do workspace fora da lista de membros
-- aceito, como em `pode_usar_skillbook` (20261228200500).

-- Volta: docs/db/voltas/20261228401200_learn_agent_skill_acentos.sql
CREATE OR REPLACE FUNCTION public.learn_agent_skill(
  p_agent_id uuid,
  p_skill_name text,
  p_description text,
  p_pattern text,
  p_workspace_id uuid DEFAULT NULL,
  p_user_id uuid DEFAULT NULL,
  p_trace_id uuid DEFAULT NULL
)
RETURNS public.agent_skills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(coalesce(p_skill_name, ''));
  v_row public.agent_skills;
  v_workspace uuid;
  v_user uuid;
  v_agent_workspace uuid;
  v_agent_owner uuid;
BEGIN
  IF p_agent_id IS NULL OR v_name = '' THEN
    RAISE EXCEPTION 'agent_id e skill_name são obrigatórios'
      USING ERRCODE = '22023';
  END IF;

  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    v_workspace := p_workspace_id;
    v_user := p_user_id;
  ELSE
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'learn_agent_skill exige sessao autenticada'
        USING ERRCODE = '42501';
    END IF;

    SELECT a.workspace_id, a.user_id
      INTO v_agent_workspace, v_agent_owner
    FROM public.agents AS a
    WHERE a.id = p_agent_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'agente inexistente' USING ERRCODE = '22023';
    END IF;

    IF v_agent_workspace IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.workspace_members AS wm
        WHERE wm.workspace_id = v_agent_workspace
          AND wm.user_id = auth.uid()
      ) AND NOT EXISTS (
        SELECT 1 FROM public.workspaces AS w
        WHERE w.id = v_agent_workspace
          AND w.owner_id = auth.uid()
      ) THEN
        RAISE EXCEPTION 'agente fora do workspace do usuario'
          USING ERRCODE = '42501';
      END IF;
    ELSIF v_agent_owner IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'agente sem workspace e de outro usuario'
        USING ERRCODE = '42501';
    END IF;

    v_workspace := v_agent_workspace;
    v_user := auth.uid();
  END IF;

  INSERT INTO public.agent_skills AS s (
    agent_id, workspace_id, user_id, skill_name, description, pattern,
    success_count, failure_count, confidence, source_trace_id
  ) VALUES (
    p_agent_id, v_workspace, v_user, left(v_name, 200),
    left(coalesce(p_description, ''), 2000), left(coalesce(p_pattern, ''), 4000),
    1, 0, 0.6, p_trace_id
  )
  ON CONFLICT (agent_id, skill_name) DO UPDATE
  SET success_count = coalesce(s.success_count, 0) + 1,
      confidence = (coalesce(s.success_count, 0) + 1)::numeric
                   / (coalesce(s.success_count, 0) + 1 + coalesce(s.failure_count, 0)),
      description = coalesce(nullif(s.description, ''), excluded.description),
      pattern = coalesce(nullif(s.pattern, ''), excluded.pattern),
      updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) TO authenticated, service_role;
