CREATE OR REPLACE FUNCTION public.ia_credito_logins_da_carteira(p_carteira text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT u.id
    FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id OR lower(u.email) = lower(c.email_corporativo)
   WHERE c.dp_colaborador_id = p_carteira AND c.tipo = 'pessoa';
$function$
