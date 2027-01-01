CREATE OR REPLACE FUNCTION public.claim_due_cadence_enrollments(p_limit integer DEFAULT 50, p_lease_minutes integer DEFAULT 10, p_workspace_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, workspace_id uuid, cadence_id uuid, deal_id uuid, contact_id uuid, current_step integer, attempts integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      AND (p_workspace_id IS NULL OR e.workspace_id = p_workspace_id)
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
$function$
