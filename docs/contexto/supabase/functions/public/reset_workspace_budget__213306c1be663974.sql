CREATE OR REPLACE FUNCTION public.reset_workspace_budget(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.agents SET status='active' WHERE workspace_id=p_workspace_id AND status='paused';
  INSERT INTO public.budget_events(workspace_id,event_type,period,period_spend_usd,period_limit_usd,pct_used,metadata)
    VALUES(p_workspace_id,'reset','monthly',0,0,0,jsonb_build_object('reset_by',auth.uid()));
  RETURN jsonb_build_object('status','ok','reset_at',now());
END;
$function$
