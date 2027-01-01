-- L11-118: as duas telas so promovem com `significant` (100 medidas por variante
-- e p < 0,05). O banco passa a conferir a amostra, a significancia pela funcao
-- que a tela le (`compute_experiment_stats`) e a recusar vencedor nulo.

-- Volta: docs/db/voltas/20261228500100_promover_experimento_exige_significancia.sql
CREATE OR REPLACE FUNCTION public.promote_experiment_winner(p_experiment_id uuid, p_winner text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID;
  v_owner UUID;
  v_a INTEGER;
  v_b INTEGER;
BEGIN
  IF p_winner IS NULL OR p_winner NOT IN ('a','b') THEN RAISE EXCEPTION 'invalid winner'; END IF;
  SELECT workspace_id, created_by INTO v_workspace, v_owner
    FROM public.prompt_experiments WHERE id = p_experiment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'experiment not found'; END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND v_owner IS DISTINCT FROM auth.uid()
     AND NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COUNT(*) FILTER (WHERE variant = 'a'), COUNT(*) FILTER (WHERE variant = 'b')
    INTO v_a, v_b
    FROM public.prompt_experiment_runs
    WHERE experiment_id = p_experiment_id AND origin = 'measured';
  IF v_a < 100 OR v_b < 100 THEN
    RAISE EXCEPTION 'amostra insuficiente: % (A) e % (B) execuções medidas; o mínimo é 100 por variante', v_a, v_b
      USING ERRCODE = '22023';
  END IF;
  IF (public.compute_experiment_stats(p_experiment_id)->>'significant')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'resultado ainda não é estatisticamente significativo (p < 0,05)'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.prompt_experiments
    SET winner = p_winner, status = 'completed', ended_at = now()
    WHERE id = p_experiment_id;
  RETURN jsonb_build_object('experiment_id', p_experiment_id, 'winner', p_winner, 'status', 'completed');
END $function$;

REVOKE EXECUTE ON FUNCTION public.promote_experiment_winner(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_experiment_winner(uuid, text) TO authenticated, service_role;
