CREATE OR REPLACE FUNCTION public.handle_risk_review_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_interval INTERVAL;
BEGIN
  v_interval := CASE WHEN NEW.new_residual_score >= 15 THEN interval '30 days' ELSE interval '90 days' END;

  UPDATE public.risk_register
    SET residual_score = COALESCE(NEW.new_residual_score, residual_score),
        next_review_due = NEW.reviewed_at + v_interval,
        status = CASE WHEN status = 'identified' THEN 'assessed' ELSE status END,
        updated_at = now()
    WHERE id = NEW.risk_id;
  RETURN NEW;
END $function$
