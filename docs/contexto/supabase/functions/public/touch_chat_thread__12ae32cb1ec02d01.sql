CREATE OR REPLACE FUNCTION public.touch_chat_thread()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.chat_threads
       SET last_message_at = NEW.created_at,
           message_count = message_count + 1
     WHERE id = NEW.thread_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.chat_threads
       SET message_count = GREATEST(0, message_count - 1)
     WHERE id = OLD.thread_id;
  END IF;
  RETURN NULL;
END;
$function$
