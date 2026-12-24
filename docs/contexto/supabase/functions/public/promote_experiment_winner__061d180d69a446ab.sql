CREATE OR REPLACE FUNCTION public.promote_experiment_winner(p_experiment_id uuid, p_winner text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID;
  v_owner UUID;
BEGIN
  IF p_winner NOT IN ('a','b') THEN RAISE EXCEPTION 'invalid winner'; END IF;
  SELECT workspace_id, created_by INTO v_workspace, v_owner
    FROM public.prompt_experiments WHERE id = p_experiment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'experiment not found'; END IF;
  IF v_owner <> auth.uid() AND NOT is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  UPDATE public.prompt_experiments
    SET winner = p_winner, status = 'completed', ended_at = now()
    WHERE id = p_experiment_id;
  RETURN jsonb_build_object('experiment_id', p_experiment_id, 'winner', p_winner, 'status', 'completed');
END $function$
