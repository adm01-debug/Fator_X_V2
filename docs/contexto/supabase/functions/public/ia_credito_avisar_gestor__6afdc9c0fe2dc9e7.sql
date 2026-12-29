CREATE OR REPLACE FUNCTION public.ia_credito_avisar_gestor(p_assunto text, p_texto text, p_origem text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_total integer;
BEGIN
  INSERT INTO public.notifications
    (user_id, recipient_id, subject, body, channel, source_type, source_id, priority, status)
  SELECT d.user_id, d.user_id, p_assunto, p_texto, 'in_app', 'ia_credito', p_origem, 'high', 'pending'
    FROM (
      SELECT user_id FROM public.ia_credito_papel WHERE papel = 'gestor_ti' AND revogado_em IS NULL
      UNION
      SELECT user_id FROM public.platform_admins
       WHERE NOT EXISTS (SELECT 1 FROM public.ia_credito_papel WHERE papel = 'gestor_ti' AND revogado_em IS NULL)
    ) d
   WHERE NOT EXISTS (
     SELECT 1 FROM public.notifications n
      WHERE n.user_id = d.user_id AND n.source_type = 'ia_credito' AND n.source_id = p_origem
   );
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END;
$function$
