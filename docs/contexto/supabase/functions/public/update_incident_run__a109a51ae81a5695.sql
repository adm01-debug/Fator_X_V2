CREATE OR REPLACE FUNCTION public.update_incident_run(p_run_id uuid, p_status text, p_action_results jsonb, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.incident_runs
    SET status = p_status,
        action_results = p_action_results,
        notes = COALESCE(p_notes, notes),
        ended_at = CASE WHEN p_status IN ('succeeded','failed','partial') THEN now() ELSE ended_at END
    WHERE id = p_run_id;
END;
$function$
