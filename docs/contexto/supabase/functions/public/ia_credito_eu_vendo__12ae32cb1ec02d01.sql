CREATE OR REPLACE FUNCTION public.ia_credito_eu_vendo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.ia_credito_lancamento
                  WHERE tipo = 'venda' AND dp_colaborador_id IN (SELECT public.ia_credito_minhas_carteiras()))
      OR EXISTS (SELECT 1 FROM public.evento_inbox
                  WHERE tipo = 'pedido.formalizado'
                    AND (ids->>'dp_colaborador_id' IN (SELECT public.ia_credito_minhas_carteiras())
                      OR ids->>'dp_sdr_colaborador_id' IN (SELECT public.ia_credito_minhas_carteiras())));
$function$
