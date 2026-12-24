CREATE OR REPLACE FUNCTION public.handle_vendor_assessment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_crit TEXT;
  v_interval INTERVAL;
  v_next TIMESTAMPTZ;
BEGIN
  SELECT criticality INTO v_crit FROM public.vendors WHERE id = NEW.vendor_id;
  v_interval := CASE v_crit
    WHEN 'critical' THEN interval '90 days'
    WHEN 'high' THEN interval '180 days'
    ELSE interval '365 days'
  END;
  v_next := NEW.assessed_at + v_interval;

  -- Set on assessment row
  NEW.next_review_due := v_next;

  -- Update vendor
  UPDATE public.vendors
    SET next_review_due = v_next,
        updated_at = now()
    WHERE id = NEW.vendor_id;

  RETURN NEW;
END;
$function$
