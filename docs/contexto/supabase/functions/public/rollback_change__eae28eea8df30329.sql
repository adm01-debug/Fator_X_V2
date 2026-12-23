CREATE OR REPLACE FUNCTION public.rollback_change(p_change_id uuid, p_post_mortem_url text)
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
    RAISE EXCEPTION 'Apenas admins podem fazer rollback';
  END IF;
  IF p_post_mortem_url IS NULL OR length(trim(p_post_mortem_url)) = 0 THEN
    RAISE EXCEPTION 'post_mortem_url é obrigatório para rollback';
  END IF;

  UPDATE public.change_requests
  SET status = 'rolled_back', post_mortem_url = p_post_mortem_url, completed_at = now()
  WHERE id = p_change_id;
END;
$function$
