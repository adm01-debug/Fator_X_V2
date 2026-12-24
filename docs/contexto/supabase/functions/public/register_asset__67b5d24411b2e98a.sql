CREATE OR REPLACE FUNCTION public.register_asset(p_workspace_id uuid, p_name text, p_asset_type asset_type, p_classification asset_classification DEFAULT 'internal'::asset_classification, p_environment asset_environment DEFAULT 'production'::asset_environment, p_category text DEFAULT NULL::text, p_owner_id uuid DEFAULT NULL::uuid, p_vendor text DEFAULT NULL::text, p_model text DEFAULT NULL::text, p_serial_number text DEFAULT NULL::text, p_hostname text DEFAULT NULL::text, p_ip_address text DEFAULT NULL::text, p_os text DEFAULT NULL::text, p_version text DEFAULT NULL::text, p_location text DEFAULT NULL::text, p_purchased_at date DEFAULT NULL::date, p_warranty_until date DEFAULT NULL::date, p_tags text[] DEFAULT '{}'::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID;
BEGIN
  IF NOT public.is_workspace_admin(auth.uid(), p_workspace_id) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.assets(
    workspace_id, name, asset_type, classification, environment, category,
    owner_id, vendor, model, serial_number, hostname, ip_address, os, version,
    location, purchased_at, warranty_until, tags, created_by
  ) VALUES (
    p_workspace_id, p_name, p_asset_type, p_classification, p_environment, p_category,
    p_owner_id, p_vendor, p_model, p_serial_number, p_hostname, p_ip_address, p_os, p_version,
    p_location, p_purchased_at, p_warranty_until, p_tags, auth.uid()
  ) RETURNING id INTO v_id;
  RETURN v_id;
END $function$
