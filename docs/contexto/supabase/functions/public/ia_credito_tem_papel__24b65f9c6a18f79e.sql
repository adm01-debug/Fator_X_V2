CREATE OR REPLACE FUNCTION public.ia_credito_tem_papel(p_papel text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.ia_credito_papel
     WHERE user_id = auth.uid() AND papel = p_papel AND revogado_em IS NULL
  );
$function$
