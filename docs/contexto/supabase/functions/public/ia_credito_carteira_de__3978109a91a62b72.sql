CREATE OR REPLACE FUNCTION public.ia_credito_carteira_de(p_user_id uuid, p_dp_colaborador_id text, p_email text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT c.dp_colaborador_id
    FROM public.ia_credito_colaborador c
   WHERE c.ativo AND c.tipo = 'pessoa'
     AND CASE
           WHEN p_dp_colaborador_id IS NOT NULL THEN c.dp_colaborador_id = p_dp_colaborador_id
           WHEN p_user_id IS NOT NULL THEN c.user_id = p_user_id OR (c.user_id IS NULL AND
             lower(c.email_corporativo) = (SELECT lower(u.email) FROM auth.users u
                                            WHERE u.id = p_user_id AND u.email_confirmed_at IS NOT NULL))
           ELSE lower(c.email_corporativo) = lower(btrim(p_email))
         END
   ORDER BY (c.user_id IS NOT NULL) DESC
   LIMIT 1;
$function$
