CREATE OR REPLACE FUNCTION public.activate_ir_playbook(p_playbook_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.ir_playbooks WHERE id = p_playbook_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'playbook not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.ir_playbooks
    SET status = 'active', version = version + 1, updated_at = now()
    WHERE id = p_playbook_id;
END $function$
