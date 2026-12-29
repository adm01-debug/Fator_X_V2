CREATE OR REPLACE FUNCTION public.ia_parametro_cargos()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(public.ia_parametro_vigente('cargos_vigentes') -> 'cargos', '[]'::jsonb);
$function$
