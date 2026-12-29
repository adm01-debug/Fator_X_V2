CREATE OR REPLACE FUNCTION public.ia_credito_minhas_carteiras()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT c.dp_colaborador_id
    FROM public.ia_credito_colaborador c JOIN auth.users u ON u.id = auth.uid()
   WHERE c.tipo = 'pessoa' AND (c.user_id = u.id OR lower(c.email_corporativo) = lower(u.email));
$function$
