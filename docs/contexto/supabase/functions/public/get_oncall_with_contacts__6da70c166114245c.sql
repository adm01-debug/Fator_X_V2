CREATE OR REPLACE FUNCTION public.get_oncall_with_contacts(_workspace_id uuid)
 RETURNS TABLE(id uuid, workspace_id uuid, user_id uuid, user_name text, user_email text, starts_at timestamp with time zone, ends_at timestamp with time zone, escalation_order integer, notes text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), _workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT o.id,
           o.workspace_id,
           o.user_id,
           o.user_name,
           public.mask_email(e.user_email) AS user_email,
           o.starts_at,
           o.ends_at,
           o.escalation_order,
           o.notes
      FROM public.oncall_schedule o
      LEFT JOIN public.oncall_schedule_emails e ON e.schedule_id = o.id
     WHERE o.workspace_id = _workspace_id
     ORDER BY o.starts_at;
END;
$function$
