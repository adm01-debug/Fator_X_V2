CREATE OR REPLACE FUNCTION public.ia_credito_papel_recente(p_carteiras text[])
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT string_agg(format('%s %s o papel %s em %s', u.email,
           CASE WHEN p.revogado_em IS NULL THEN 'recebeu' ELSE 'perdeu' END, p.papel,
           to_char(COALESCE(p.revogado_em, p.concedido_em) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY')), '; '
           ORDER BY COALESCE(p.revogado_em, p.concedido_em))
    FROM public.ia_credito_papel p JOIN auth.users u ON u.id = p.user_id
   WHERE COALESCE(p.revogado_em, p.concedido_em) > now() - interval '7 days'
     AND (p.user_id = auth.uid()
       OR p.user_id IN (SELECT l FROM unnest(p_carteiras) c, public.ia_credito_logins_da_carteira(c) l));
$function$
