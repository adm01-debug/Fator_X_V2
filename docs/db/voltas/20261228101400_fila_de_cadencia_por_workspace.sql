-- VOLTA de 20261228101400_fila_de_cadencia_por_workspace.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.

-- public.claim_due_cadence_enrollments(integer, integer, uuid): criada por esta migration. Desfazer = DROP.
DROP FUNCTION IF EXISTS public.claim_due_cadence_enrollments(integer, integer, uuid);
-- public.claim_due_cadence_enrollments: definicao anterior, de 20261126230000_recuperar_funcoes_e_triggers.sql
CREATE OR REPLACE FUNCTION public.claim_due_cadence_enrollments(
  p_limit INTEGER DEFAULT 50,
  p_lease_minutes INTEGER DEFAULT 10
)
RETURNS TABLE (
  id UUID,
  workspace_id UUID,
  cadence_id UUID,
  deal_id UUID,
  contact_id UUID,
  current_step INTEGER,
  attempts INTEGER
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT e.id
    FROM public.crm_cadence_enrollments e
    JOIN public.crm_cadences c ON c.id = e.cadence_id
    WHERE e.status = 'active'
      AND e.next_run_at <= now()
      AND c.is_active
      AND c.deleted_at IS NULL
    ORDER BY e.next_run_at
    LIMIT GREATEST(p_limit, 0)
    FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE public.crm_cadence_enrollments AS e
  SET next_run_at = now() + make_interval(mins => GREATEST(p_lease_minutes, 1)),
      attempts = e.attempts + 1
  FROM due
  WHERE e.id = due.id
  RETURNING e.id, e.workspace_id, e.cadence_id, e.deal_id, e.contact_id,
            e.current_step, e.attempts;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_cadence_enrollments(integer, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_due_cadence_enrollments(integer, integer) TO service_role;
