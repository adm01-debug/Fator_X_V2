CREATE OR REPLACE FUNCTION public.publish_postmortem(p_postmortem_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pm RECORD;
  v_action_count INTEGER;
BEGIN
  SELECT * INTO v_pm FROM public.postmortems WHERE id = p_postmortem_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'postmortem not found'; END IF;

  IF v_pm.author_id <> auth.uid() AND NOT public.is_workspace_admin(auth.uid(), v_pm.workspace_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF v_pm.summary IS NULL OR length(trim(v_pm.summary)) < 10 THEN
    RAISE EXCEPTION 'summary required (min 10 chars)';
  END IF;
  IF v_pm.root_cause IS NULL OR length(trim(v_pm.root_cause)) < 10 THEN
    RAISE EXCEPTION 'root cause required (min 10 chars)';
  END IF;

  SELECT COUNT(*) INTO v_action_count FROM public.postmortem_action_items WHERE postmortem_id = p_postmortem_id;
  IF v_action_count < 1 THEN
    RAISE EXCEPTION 'at least 1 action item required';
  END IF;

  UPDATE public.postmortems
    SET status = 'published', published_at = now()
    WHERE id = p_postmortem_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'postmortem.published', 'postmortem', p_postmortem_id::text, 'postmortem', jsonb_build_object('severity', v_pm.severity, 'action_items', v_action_count));

  RETURN jsonb_build_object('status', 'published', 'published_at', now(), 'action_items', v_action_count);
END;$function$
