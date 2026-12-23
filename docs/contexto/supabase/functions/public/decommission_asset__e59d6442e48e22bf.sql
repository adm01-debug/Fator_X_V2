CREATE OR REPLACE FUNCTION public.decommission_asset(p_asset_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_ws UUID;
BEGIN
  SELECT workspace_id INTO v_ws FROM public.assets WHERE id = p_asset_id;
  IF v_ws IS NULL THEN RAISE EXCEPTION 'asset not found'; END IF;
  IF NOT public.is_workspace_admin(auth.uid(), v_ws) THEN
    RAISE EXCEPTION 'forbidden: workspace admin required';
  END IF;
  UPDATE public.assets
    SET status = 'decommissioned', updated_at = now()
    WHERE id = p_asset_id;
  INSERT INTO public.asset_audits(asset_id, audited_by, findings, status_after, notes)
  VALUES (p_asset_id, auth.uid(), 'Decommissioned: ' || p_reason, 'decommissioned', p_reason);
END $function$
