CREATE OR REPLACE FUNCTION public.ia_credito_avisar_dono(p_assunto text, p_texto text, p_origem text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  INSERT INTO public.notifications
    (user_id, recipient_id, subject, body, channel, source_type, source_id, priority, status)
  SELECT d.user_id, d.user_id, p_assunto, p_texto, 'in_app', 'ia_credito', p_origem, 'high', 'pending'
    FROM public.platform_admins d
   WHERE NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = d.user_id AND n.source_type = 'ia_credito' AND n.source_id = p_origem);
$function$
