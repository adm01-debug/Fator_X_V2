CREATE OR REPLACE FUNCTION public.enforce_freeze_window()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_freeze RECORD;
BEGIN
  IF NEW.scheduled_for IS NULL OR NEW.status NOT IN ('approved', 'scheduled') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_freeze
  FROM public.freeze_windows
  WHERE workspace_id = NEW.workspace_id
    AND NEW.scheduled_for BETWEEN starts_at AND ends_at
  LIMIT 1;

  IF FOUND THEN
    IF NEW.change_type = 'emergency' AND v_freeze.allow_emergency THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Mudança agendada dentro de janela de freeze ativa: %', v_freeze.name;
  END IF;

  RETURN NEW;
END;
$function$
