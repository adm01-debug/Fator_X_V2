CREATE OR REPLACE FUNCTION public.ia_parametro_cargos_valido(p jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_typeof(p) = 'object'
     AND p ? 'cargos'
     AND jsonb_typeof(p -> 'cargos') = 'array'
     AND jsonb_array_length(p -> 'cargos') > 0
     AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(p -> 'cargos') AS c
            WHERE jsonb_typeof(c) <> 'object'
               OR COALESCE(btrim(c ->> 'nome'), '') = ''
               OR COALESCE(btrim(c ->> 'setor'), '') = ''
               OR jsonb_typeof(c -> 'coordenacao') IS DISTINCT FROM 'boolean'
         )
     AND (SELECT count(*) FROM jsonb_array_elements(p -> 'cargos')) =
         (SELECT count(DISTINCT lower(btrim(c ->> 'nome'))) FROM jsonb_array_elements(p -> 'cargos') AS c);
$function$
