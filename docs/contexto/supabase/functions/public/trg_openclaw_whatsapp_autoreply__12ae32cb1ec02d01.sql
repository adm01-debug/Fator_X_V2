CREATE OR REPLACE FUNCTION public.trg_openclaw_whatsapp_autoreply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_auto BOOLEAN;
  v_agent UUID;
  v_url TEXT;
  v_token TEXT;
BEGIN
  IF NEW.direction <> 'inbound' THEN
    RETURN NEW;
  END IF;
  SELECT i.auto_reply, i.agent_id
    INTO v_auto, v_agent
  FROM public.openclaw_whatsapp_instances i
  WHERE i.id = NEW.instance_id;
  IF COALESCE(v_auto, false) = false OR v_agent IS NULL THEN
    RETURN NEW;
  END IF;
  v_url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/whatsapp-router';
  v_token := current_setting('app.whatsapp_router_token', true);
  -- fire-and-forget; token opcional se GUC nao estiver setada (EF valida)
  PERFORM net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Router-Token', COALESCE(v_token, '')
    ),
    body := jsonb_build_object('message_id', NEW.id)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- nunca bloquear insert por falha de rota
  RETURN NEW;
END;
$function$
