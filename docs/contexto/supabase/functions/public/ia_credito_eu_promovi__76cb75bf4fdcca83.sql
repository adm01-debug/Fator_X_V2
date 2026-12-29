CREATE OR REPLACE FUNCTION public.ia_credito_eu_promovi(p_carteiras text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM unnest(p_carteiras) c, public.ia_credito_logins_da_carteira(c) l
                   JOIN public.ia_credito_papel p ON p.user_id = l AND p.concedido_por = auth.uid());
$function$
