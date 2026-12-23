CREATE OR REPLACE FUNCTION public.log_ingestion_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.progress_pct IS DISTINCT FROM OLD.progress_pct
     OR NEW.error_message IS DISTINCT FROM OLD.error_message THEN
    INSERT INTO public.document_ingestion_events
      (ingestion_id, user_id, status, progress_pct, message, metadata)
    VALUES (
      NEW.id, NEW.user_id, NEW.status, COALESCE(NEW.progress_pct, 0), NEW.error_message,
      jsonb_build_object('extraction_method', NEW.extraction_method, 'pages', NEW.pages, 'cancel_requested', NEW.cancel_requested)
    );
  END IF;
  RETURN NEW;
END; $function$
