CREATE OR REPLACE FUNCTION public.get_current_oncall(p_workspace_id uuid)
 RETURNS TABLE(user_id uuid, user_name text, user_email text, escalation_order integer, ends_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    os.user_id,
    os.user_name,
    CASE
      WHEN os.user_id = auth.uid() THEN oce.user_email
      WHEN public.is_workspace_admin(auth.uid(), os.workspace_id) THEN oce.user_email
      ELSE NULL
    END AS user_email,
    os.escalation_order,
    os.ends_at
  FROM public.oncall_schedule os
  LEFT JOIN public.oncall_schedule_emails oce ON oce.schedule_id = os.id
  WHERE os.workspace_id = p_workspace_id
    AND os.starts_at <= now()
    AND os.ends_at > now()
  ORDER BY os.escalation_order ASC
  LIMIT 5;
$function$
