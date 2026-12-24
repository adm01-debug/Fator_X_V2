CREATE OR REPLACE FUNCTION public.decide_change(p_change_id uuid, p_decision change_decision, p_comment text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_workspace UUID;
BEGIN
  SELECT workspace_id INTO v_workspace FROM public.change_requests WHERE id = p_change_id;
  IF v_workspace IS NULL THEN
    RAISE EXCEPTION 'Mudança não encontrada';
  END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_workspace) THEN
    RAISE EXCEPTION 'Apenas admins podem decidir mudanças';
  END IF;

  INSERT INTO public.change_approvals (change_id, approver_id, decision, comment)
  VALUES (p_change_id, auth.uid(), p_decision, p_comment);

  UPDATE public.change_requests
  SET status = CASE
    WHEN p_decision = 'approve' THEN 'approved'::public.change_status
    WHEN p_decision = 'reject' THEN 'rejected'::public.change_status
    ELSE 'draft'::public.change_status
  END
  WHERE id = p_change_id;
END;
$function$
