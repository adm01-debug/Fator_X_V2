CREATE OR REPLACE FUNCTION public.acknowledge_cost_alert(p_alert_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.cost_alerts WHERE id = p_alert_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'alert not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.cost_alerts
    SET acknowledged_at = now(), acknowledged_by = auth.uid()
    WHERE id = p_alert_id;
END;
$function$
