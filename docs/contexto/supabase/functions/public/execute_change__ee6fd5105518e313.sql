CREATE OR REPLACE FUNCTION public.execute_change(p_change_id uuid, p_success boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID;
  v_status public.change_status;
BEGIN
  SELECT workspace_id, status INTO v_workspace, v_status
  FROM public.change_requests WHERE id = p_change_id;
  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'Mudança não encontrada';
  END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'Apenas admins executam mudanças';
  END IF;

  IF v_status = 'approved' THEN
    UPDATE public.change_requests
    SET status = 'in_progress', executed_at = now()
    WHERE id = p_change_id;
  ELSIF v_status = 'in_progress' THEN
    UPDATE public.change_requests
    SET status = CASE WHEN p_success THEN 'completed'::public.change_status ELSE 'failed'::public.change_status END,
        completed_at = now()
    WHERE id = p_change_id;
  ELSE
    RAISE EXCEPTION 'Mudança não está em estado executável (atual: %)', v_status;
  END IF;
END;
$function$
