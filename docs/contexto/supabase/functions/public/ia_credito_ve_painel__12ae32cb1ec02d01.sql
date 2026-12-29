CREATE OR REPLACE FUNCTION public.ia_credito_ve_painel()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT public.ia_credito_tem_papel('gestor_ti')
      OR public.ia_credito_tem_papel('gestor_venda')
      OR public.ia_credito_admin_da_plataforma();
$function$
