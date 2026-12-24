CREATE OR REPLACE FUNCTION public.get_active_chaos_faults(p_target text)
 RETURNS TABLE(id uuid, fault_type text, probability numeric, latency_ms integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, fault_type, probability, latency_ms
  FROM public.chaos_experiments
  WHERE target = p_target
    AND enabled = true
    AND expires_at > now();
$function$
