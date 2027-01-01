CREATE OR REPLACE FUNCTION public.lgpd_send_review_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.alerts (workspace_id, title, message, severity, is_resolved)
  SELECT dpr.workspace_id,
         'LGPD: Revisão de tratamento pendente',
         format('Registro %s "%s" (categoria: %s, finalidade: %s, risco: %s) precisa ser revisado até %s.',
                dpr.id, dpr.data_type, dpr.data_category, dpr.processing_purpose,
                dpr.risk_level, dpr.next_review_due::date),
         CASE dpr.risk_level WHEN 'critical' THEN 'critical' WHEN 'high' THEN 'warning' ELSE 'info' END,
         false
    FROM public.data_processing_register AS dpr
   WHERE dpr.next_review_due > now()
     AND dpr.next_review_due <= now() + interval '7 days'
     AND EXISTS (SELECT 1 FROM public.lgpd_settings AS ls
                  WHERE ls.workspace_id = dpr.workspace_id AND ls.dpo_email IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.alerts AS a
                      WHERE a.title = 'LGPD: Revisão de tratamento pendente'
                        AND a.is_resolved = false
                        AND a.message LIKE '%' || dpr.id::text || '%');
END;
$function$
