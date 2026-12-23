CREATE OR REPLACE FUNCTION public.get_knowledge_graph_health(p_workspace_id uuid)
 RETURNS TABLE(workspace_id uuid, orphans_score numeric, broken_links_score numeric, dedup_score numeric, freshness_score numeric, coverage_score numeric, total_score numeric, computed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$SELECT h.workspace_id, h.orphans_score, h.broken_links_score, h.dedup_score, h.freshness_score, h.coverage_score, h.total_score, h.computed_at FROM public.knowledge_graph_health h WHERE h.workspace_id = p_workspace_id AND EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = p_workspace_id AND wm.user_id = auth.uid() )$function$
