CREATE OR REPLACE FUNCTION public.ia_credito_avisar_pessoa(p_carteira text, p_excedente bigint, p_origem text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  INSERT INTO public.notifications
    (user_id, recipient_id, subject, body, channel, source_type, source_id, priority, status)
  SELECT u.id, u.id, 'Seu crédito de IA acabou',
         'A IA volta quando o crédito renovar, no dia 1, ou quando um pedido de mais crédito for aprovado.'
         || CASE WHEN p_excedente > 0
              THEN format(' A última resposta passou %s tokens do saldo; eles saem do crédito do mês seguinte.', p_excedente)
              ELSE '' END,
         'in_app', 'ia_credito', 'acabou:' || p_origem, 'normal', 'pending'
    FROM public.ia_credito_colaborador c
    JOIN auth.users u ON u.id = c.user_id
      OR (c.user_id IS NULL AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = lower(c.email_corporativo))
   WHERE c.dp_colaborador_id = p_carteira AND c.tipo = 'pessoa'
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = u.id AND n.source_type = 'ia_credito' AND n.source_id = 'acabou:' || p_origem)
   LIMIT 1;
$function$
