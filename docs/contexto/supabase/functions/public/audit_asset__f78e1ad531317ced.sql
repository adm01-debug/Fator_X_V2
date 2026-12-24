CREATE OR REPLACE FUNCTION public.audit_asset(p_asset_id uuid, p_findings text, p_status_after asset_status DEFAULT 'active'::asset_status, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id UUID; v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.assets WHERE id = p_asset_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'asset not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  INSERT INTO public.asset_audits(asset_id, audited_by, findings, status_after, notes)
  VALUES (p_asset_id, auth.uid(), p_findings, p_status_after, p_notes)
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$
