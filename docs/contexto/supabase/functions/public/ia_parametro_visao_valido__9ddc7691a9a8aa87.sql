CREATE OR REPLACE FUNCTION public.ia_parametro_visao_valido(p jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_typeof(p) = 'object'
     AND p ? 'procedimentos'
     AND jsonb_typeof(p -> 'procedimentos') = 'array'
     AND jsonb_array_length(p -> 'procedimentos') > 0
     AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(p -> 'procedimentos') AS pr
            WHERE COALESCE(btrim(pr ->> 'procedimento'), '') = ''
               OR jsonb_typeof(pr -> 'passos') IS DISTINCT FROM 'array'
               OR jsonb_array_length(pr -> 'passos') = 0
               OR EXISTS (
                    SELECT 1 FROM jsonb_array_elements(pr -> 'passos') AS s
                     WHERE COALESCE(btrim(s #>> '{}'), '') = ''
                  )
               OR COALESCE(btrim(pr ->> 'avisa'), '') = ''
         )
     AND (SELECT count(*) FROM jsonb_array_elements(p -> 'procedimentos')) =
         (SELECT count(DISTINCT lower(btrim(pr ->> 'procedimento'))) FROM jsonb_array_elements(p -> 'procedimentos') AS pr);
$function$
