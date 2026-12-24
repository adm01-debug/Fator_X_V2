CREATE OR REPLACE FUNCTION public.handle_asset_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.assets
    SET last_seen_at = NEW.audited_at,
        status = NEW.status_after,
        updated_at = now()
    WHERE id = NEW.asset_id;
  RETURN NEW;
END $function$
