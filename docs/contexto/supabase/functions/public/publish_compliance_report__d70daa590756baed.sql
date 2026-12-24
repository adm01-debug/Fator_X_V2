CREATE OR REPLACE FUNCTION public.publish_compliance_report(_report_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _workspace_id UUID;
BEGIN
  SELECT workspace_id INTO _workspace_id FROM public.compliance_reports WHERE id = _report_id;
  IF NOT public.is_workspace_admin(_workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can publish reports';
  END IF;

  UPDATE public.compliance_reports
  SET status = 'published', published_at = now()
  WHERE id = _report_id;
END;
$function$
