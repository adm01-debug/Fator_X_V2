CREATE OR REPLACE FUNCTION public.ia_parametro_maestria_valido(p jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_typeof(p) = 'object'
     AND p ? 'habilidades'
     AND jsonb_typeof(p -> 'habilidades') = 'array'
     AND jsonb_array_length(p -> 'habilidades') > 0
     AND NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(p -> 'habilidades') AS h
            WHERE COALESCE(btrim(h ->> 'habilidade'), '') = ''
               OR jsonb_typeof(h -> 'pesos') IS DISTINCT FROM 'object'
               -- As três provas do método aprovado (D258): treino, aplicação e resultado.
               OR NOT ((h -> 'pesos') ? 'treino')
               OR NOT ((h -> 'pesos') ? 'aplicacao')
               OR NOT ((h -> 'pesos') ? 'resultado')
               OR EXISTS (
                    SELECT 1 FROM jsonb_each_text(h -> 'pesos') AS w
                     WHERE w.key NOT IN ('treino', 'aplicacao', 'resultado')
                        OR w.value !~ '^[0-9]+$'
                        OR w.value::numeric < 0
                        OR w.value::numeric > 100
                  )
               OR (SELECT sum(w.value::numeric) FROM jsonb_each_text(h -> 'pesos') AS w) <> 100
         )
     AND (SELECT count(*) FROM jsonb_array_elements(p -> 'habilidades')) =
         (SELECT count(DISTINCT lower(btrim(h ->> 'habilidade'))) FROM jsonb_array_elements(p -> 'habilidades') AS h);
$function$
