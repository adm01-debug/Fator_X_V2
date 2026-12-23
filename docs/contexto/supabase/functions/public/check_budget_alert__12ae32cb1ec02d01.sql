CREATE OR REPLACE FUNCTION public.check_budget_alert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  budget_rec RECORD;
BEGIN
  -- Only fire if current_usd actually increased
  IF NEW.current_usd <= OLD.current_usd THEN
    RETURN NEW;
  END IF;
  
  IF NEW.current_usd >= (NEW.limit_usd * NEW.alert_threshold) THEN
    INSERT INTO public.alerts (workspace_id, severity, title, message)
    VALUES (
      NEW.workspace_id,
      CASE WHEN NEW.current_usd >= NEW.limit_usd THEN 'critical' ELSE 'warning' END,
      CASE WHEN NEW.current_usd >= NEW.limit_usd
        THEN 'Budget "' || NEW.name || '" estourado!'
        ELSE 'Budget "' || NEW.name || '" atingiu ' || ROUND((NEW.current_usd / NEW.limit_usd * 100)::numeric, 1) || '%'
      END,
      'Gasto atual: $' || ROUND(NEW.current_usd::numeric, 4) || ' / Limite: $' || ROUND(NEW.limit_usd::numeric, 2)
    )
    ON CONFLICT (workspace_id, title) DO UPDATE SET
      message = EXCLUDED.message,
      severity = EXCLUDED.severity,
      is_resolved = false,
      created_at = now();
  END IF;
  
  RETURN NEW;
END;
$function$
