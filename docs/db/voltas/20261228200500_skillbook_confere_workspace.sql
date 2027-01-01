-- VOLTA de 20261228200500_skillbook_confere_workspace.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- public.pode_usar_skillbook: criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.pode_usar_skillbook;

-- public.read_skillbook: definicao anterior, de 20261204150000_skillbook_ciclo_aprendizado.sql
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

-- public.record_agent_skill_outcome: definicao anterior, de 20261204150000_skillbook_ciclo_aprendizado.sql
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
