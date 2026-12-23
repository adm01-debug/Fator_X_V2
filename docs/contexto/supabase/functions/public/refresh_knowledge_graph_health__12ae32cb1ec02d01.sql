CREATE OR REPLACE FUNCTION public.refresh_knowledge_graph_health()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$REFRESH MATERIALIZED VIEW CONCURRENTLY public.knowledge_graph_health$function$
