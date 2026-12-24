CREATE OR REPLACE FUNCTION public.get_slow_query_alerts_history(_days integer DEFAULT 7)
 RETURNS TABLE(id uuid, severity text, message text, metadata jsonb, created_at timestamp with time zone, resolved_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT a.id, a.severity, a.message, a.metadata, a.created_at, a.resolved_at
  FROM public.security_alerts a
  WHERE a.category = 'performance.slow_query'
    AND a.created_at > now() - make_interval(days => GREATEST(_days, 1))
    AND public.is_workspace_admin(auth.uid())
  ORDER BY a.created_at DESC
  LIMIT 500;
$function$
