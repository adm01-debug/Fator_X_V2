-- Etapas 186/187 — o skillbook passa a ser escrito e lido no caminho de execução.
--
-- 186: `learnSkill` fazia upsert com `onConflict: 'agent_id,skill_name'`, mas a tabela
--      não tem índice único nessas colunas — o upsert falharia ao achar o conflito.
--      Aqui o índice existe, e a escrita passa a ser atômica em uma RPC (o front e a
--      borda chamam a mesma função: uma implementação, dois pontos de entrada).
-- 187: `read_skillbook` é a leitura única usada tanto pela edge (injeção no prompt)
--      quanto pela tela, com o mesmo teto e o mesmo piso de confiança.

-- Habilidades repetidas em um mesmo agente impediriam o índice. Consolida antes:
-- mantém a de maior confiança (a que o prompt usaria) e soma os contadores.
WITH dup AS (
  SELECT agent_id, skill_name
  FROM public.agent_skills
  WHERE agent_id IS NOT NULL AND skill_name IS NOT NULL
  GROUP BY agent_id, skill_name
  HAVING count(*) > 1
), keep AS (
  SELECT DISTINCT ON (s.agent_id, s.skill_name)
    s.agent_id, s.skill_name, s.id AS keep_id
  FROM public.agent_skills s
  JOIN dup d ON d.agent_id = s.agent_id AND d.skill_name = s.skill_name
  ORDER BY s.agent_id, s.skill_name, s.confidence DESC NULLS LAST, s.created_at ASC NULLS LAST
), agg AS (
  SELECT s.agent_id, s.skill_name,
         sum(coalesce(s.success_count, 0)) AS success_count,
         sum(coalesce(s.failure_count, 0)) AS failure_count,
         max(s.confidence) AS confidence
  FROM public.agent_skills s
  JOIN dup d ON d.agent_id = s.agent_id AND d.skill_name = s.skill_name
  GROUP BY s.agent_id, s.skill_name
)
UPDATE public.agent_skills s
SET success_count = a.success_count,
    failure_count = a.failure_count,
    confidence = a.confidence,
    updated_at = now()
FROM agg a, keep k
WHERE s.id = k.keep_id AND a.agent_id = k.agent_id AND a.skill_name = k.skill_name;

DELETE FROM public.agent_skills s
USING (
  SELECT agent_id, skill_name
  FROM public.agent_skills
  WHERE agent_id IS NOT NULL AND skill_name IS NOT NULL
  GROUP BY agent_id, skill_name
  HAVING count(*) > 1
) d
WHERE s.agent_id = d.agent_id AND s.skill_name = d.skill_name
  AND s.id <> (
    SELECT s2.id FROM public.agent_skills s2
    WHERE s2.agent_id = s.agent_id AND s2.skill_name = s.skill_name
    ORDER BY s2.confidence DESC NULLS LAST, s2.created_at ASC NULLS LAST
    LIMIT 1
  );

CREATE UNIQUE INDEX IF NOT EXISTS agent_skills_agent_nome_uidx
  ON public.agent_skills (agent_id, skill_name);

-- Aprende (ou reforça) uma habilidade. Chamada pela borda no fim da execução do
-- agente, e pelo front em `learnSkill`.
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
BEGIN
  IF p_agent_id IS NULL OR v_name = '' THEN
    RAISE EXCEPTION 'agent_id e skill_name são obrigatórios'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.agent_skills AS s (
    agent_id, workspace_id, user_id, skill_name, description, pattern,
    success_count, failure_count, confidence, source_trace_id
  ) VALUES (
    p_agent_id, p_workspace_id, p_user_id, left(v_name, 200),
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

-- Registra o resultado do uso de uma habilidade (sucesso/falha) e recalcula a
-- confiança = sucesso / (sucesso + falha). Atômico, sem ler-e-escrever no cliente.
CREATE OR REPLACE FUNCTION public.record_agent_skill_outcome(
  p_agent_id uuid,
  p_skill_name text,
  p_success boolean
)
RETURNS public.agent_skills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.agent_skills;
BEGIN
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
$$;

-- Leitura única do skillbook: piso de confiança e teto iguais aos do prompt.
CREATE OR REPLACE FUNCTION public.read_skillbook(
  p_agent_id uuid,
  p_min_confidence numeric DEFAULT 0.5,
  p_limit integer DEFAULT 8
)
RETURNS TABLE (skill_name text, pattern text, description text, confidence numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.skill_name, s.pattern, s.description, s.confidence
  FROM public.agent_skills s
  WHERE s.agent_id = p_agent_id
    AND s.skill_name IS NOT NULL
    AND coalesce(s.confidence, 0) >= coalesce(p_min_confidence, 0.5)
  ORDER BY s.confidence DESC NULLS LAST, s.updated_at DESC NULLS LAST
  LIMIT greatest(1, least(coalesce(p_limit, 8), 25));
$$;

REVOKE ALL ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_agent_skill_outcome(uuid, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.read_skillbook(uuid, numeric, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_agent_skill_outcome(uuid, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.read_skillbook(uuid, numeric, integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.learn_agent_skill(uuid, text, text, text, uuid, uuid, uuid)
  IS 'Etapa 186: cria/reforça habilidade aprendida (confiança inicial 0.6).';
COMMENT ON FUNCTION public.record_agent_skill_outcome(uuid, text, boolean)
  IS 'Etapa 186: registra sucesso/falha do uso de uma habilidade e recalcula a confiança.';
COMMENT ON FUNCTION public.read_skillbook(uuid, numeric, integer)
  IS 'Etapa 187: skillbook para injeção no prompt (piso de confiança 0.5, teto 8).';
