CREATE OR REPLACE FUNCTION public.get_current_spend(p_workspace_id uuid, p_period text DEFAULT 'monthly'::text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_since TIMESTAMPTZ;
  v_spend NUMERIC := 0;
BEGIN
  IF NOT (p_workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  v_since := CASE
    WHEN p_period = 'daily' THEN date_trunc('day', now())
    ELSE date_trunc('month', now())
  END;
  SELECT COALESCE(SUM(t.cost_usd), 0) INTO v_spend
  FROM public.agent_traces t
  JOIN public.agents a ON a.id = t.agent_id
  WHERE a.workspace_id = p_workspace_id
    AND t.created_at >= v_since
    AND t.cost_usd IS NOT NULL;
  RETURN v_spend;
END;
$function$
