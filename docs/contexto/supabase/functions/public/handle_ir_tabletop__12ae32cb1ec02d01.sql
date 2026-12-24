CREATE OR REPLACE FUNCTION public.handle_ir_tabletop()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sev public.ir_severity;
  v_days INTEGER;
  v_when TIMESTAMPTZ;
BEGIN
  v_when := COALESCE(NEW.executed_at, NEW.scheduled_for);
  IF NEW.outcome = 'scheduled' THEN
    RETURN NEW;
  END IF;
  SELECT severity_default INTO v_sev FROM public.ir_playbooks WHERE id = NEW.playbook_id;
  v_days := CASE v_sev WHEN 'critical' THEN 90 WHEN 'high' THEN 180 ELSE 365 END;
  UPDATE public.ir_playbooks
    SET last_reviewed_at = v_when,
        next_review_due = v_when + (v_days || ' days')::INTERVAL,
        updated_at = now()
    WHERE id = NEW.playbook_id;
  RETURN NEW;
END $function$
