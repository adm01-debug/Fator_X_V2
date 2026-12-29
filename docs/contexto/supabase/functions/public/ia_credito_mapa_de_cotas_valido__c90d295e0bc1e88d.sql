CREATE OR REPLACE FUNCTION public.ia_credito_mapa_de_cotas_valido(p_mapa jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE WHEN jsonb_typeof(p_mapa) = 'object' THEN NOT EXISTS (
    SELECT 1 FROM jsonb_each(p_mapa) e
     WHERE jsonb_typeof(e.value) <> 'number' OR (e.value #>> '{}') !~ '^\d{1,15}$'
  ) ELSE false END;
$function$
