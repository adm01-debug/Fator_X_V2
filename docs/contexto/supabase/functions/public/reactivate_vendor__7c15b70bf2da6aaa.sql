CREATE OR REPLACE FUNCTION public.reactivate_vendor(p_vendor_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws UUID;
  v_status TEXT;
BEGIN
  SELECT workspace_id, status INTO v_ws, v_status FROM public.vendors WHERE id = p_vendor_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'vendor not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  IF v_status <> 'suspended' THEN
    RAISE EXCEPTION 'vendor not suspended (status=%)', v_status;
  END IF;

  UPDATE public.vendors
    SET status = 'active',
        notes = COALESCE(p_notes, notes),
        updated_at = now()
    WHERE id = p_vendor_id;

  INSERT INTO public.audit_log_v2(user_id, workspace_id, action, resource_type, resource_id, reason)
  VALUES (auth.uid(), v_ws, 'vendor.reactivated', 'vendor', p_vendor_id::text, p_notes);
END;
$function$
