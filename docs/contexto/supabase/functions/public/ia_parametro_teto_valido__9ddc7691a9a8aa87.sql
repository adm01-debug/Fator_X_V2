CREATE OR REPLACE FUNCTION public.ia_parametro_teto_valido(p jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_typeof(p) = 'object'
     AND (p ->> 'alertas_por_conversa') ~ '^[0-9]+$'
     AND (p ->> 'alertas_por_conversa')::numeric <= 100
     AND COALESCE(p ->> 'ao_passar', '') IN ('segura_e_avisa', 'descarta_os_extras', 'junta_num_resumo');
$function$
