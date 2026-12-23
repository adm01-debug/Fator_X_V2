CREATE OR REPLACE FUNCTION public.get_slo_summary(p_window_hours integer DEFAULT 24)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'window_hours', p_window_hours,
    'generated_at', NOW(),
    'note', 'SLO tracking stub'
  ) INTO result;
  RETURN result;
END;
$function$
