CREATE OR REPLACE FUNCTION public.handle_secret_rotation_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_interval INTEGER;
BEGIN
  SELECT rotation_interval_days INTO v_interval
    FROM public.managed_secrets WHERE id = NEW.secret_id;

  UPDATE public.managed_secrets
    SET last_rotated_at = NEW.rotated_at,
        next_rotation_due = NEW.rotated_at + (v_interval || ' days')::interval,
        status = 'active',
        updated_at = now()
    WHERE id = NEW.secret_id;

  RETURN NEW;
END;
$function$
