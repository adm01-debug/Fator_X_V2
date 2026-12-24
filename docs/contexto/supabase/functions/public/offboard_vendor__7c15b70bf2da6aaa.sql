CREATE OR REPLACE FUNCTION public.offboard_vendor(p_vendor_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.vendors WHERE id = p_vendor_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'vendor not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  UPDATE public.vendors
    SET status = 'offboarded',
        offboarded_at = now(),
        notes = COALESCE(p_notes, notes),
        updated_at = now()
    WHERE id = p_vendor_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.offboarded', 'vendor', p_vendor_id::text, 'vendor', jsonb_build_object('notes', p_notes));
END;$function$
