CREATE OR REPLACE FUNCTION public.get_workspace_daily_usage_v2(p_workspace_id uuid, p_days integer DEFAULT 30)
 RETURNS TABLE(usage_date date, total_tokens bigint, total_cost_usd numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    created_at::date as usage_date,
    SUM(tokens) as total_tokens,
    SUM(cost_usd) as total_cost_usd
  FROM public.usage_records
  WHERE workspace_id = p_workspace_id
    AND created_at > now() - (p_days || ' days')::interval
  GROUP BY 1
  ORDER BY 1 DESC;
END;
$function$
