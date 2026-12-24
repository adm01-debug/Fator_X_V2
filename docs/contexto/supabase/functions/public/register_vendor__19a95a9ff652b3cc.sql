CREATE OR REPLACE FUNCTION public.register_vendor(p_workspace_id uuid, p_name text, p_vendor_type text, p_criticality text DEFAULT 'medium'::text, p_data_classification text DEFAULT 'confidential'::text, p_website text DEFAULT NULL::text, p_contact_email text DEFAULT NULL::text, p_dpa_signed boolean DEFAULT false, p_dpa_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_soc2_valid_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_iso27001_valid_until timestamp with time zone DEFAULT NULL::timestamp with time zone, p_owner_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id UUID;
  v_interval INTERVAL;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;

  v_interval := CASE p_criticality
    WHEN 'critical' THEN interval '90 days'
    WHEN 'high' THEN interval '180 days'
    ELSE interval '365 days'
  END;

  INSERT INTO public.vendors(
    workspace_id, name, vendor_type, criticality, data_classification,
    website, contact_email, dpa_signed, dpa_expires_at,
    soc2_valid_until, iso27001_valid_until, owner_id, notes,
    next_review_due, created_by
  ) VALUES (
    p_workspace_id, p_name, p_vendor_type, p_criticality, p_data_classification,
    p_website, p_contact_email, p_dpa_signed, p_dpa_expires_at,
    p_soc2_valid_until, p_iso27001_valid_until, p_owner_id, p_notes,
    now() + v_interval, auth.uid()
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, resource_type, metadata)
  VALUES (auth.uid(), 'vendor.registered', 'vendor', v_id::text, 'vendor', jsonb_build_object('name', p_name, 'criticality', p_criticality, 'type', p_vendor_type));

  RETURN v_id;
END;$function$
