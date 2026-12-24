CREATE OR REPLACE FUNCTION internal.dispatch_security_alert_to_slack()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'internal', 'vault'
AS $function$
DECLARE
  fn_url TEXT;
  dispatch_secret TEXT;
BEGIN
  -- Evita loop: alertas gerados pela propria integracao Slack nao redisparam
  IF NEW.category = 'slack_integration' THEN
    RETURN NEW;
  END IF;
  -- So dispara se houver ao menos uma rota ativa para o workspace
  IF NOT EXISTS (
    SELECT 1 FROM public.slack_channel_routes
    WHERE workspace_id = NEW.workspace_id AND enabled = TRUE
  ) THEN
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO dispatch_secret
    FROM vault.decrypted_secrets ds
   WHERE ds.name = 'slack_dispatch_secret'
   LIMIT 1;

  IF dispatch_secret IS NULL OR dispatch_secret = '' THEN
    RAISE WARNING 'dispatch_security_alert_to_slack: segredo slack_dispatch_secret ausente no vault â€” alerta % nao enviado ao Slack', NEW.id;
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO fn_url
    FROM vault.decrypted_secrets ds
   WHERE ds.name = 'slack_dispatch_url'
   LIMIT 1;

  IF fn_url IS NULL OR fn_url = '' THEN
    RAISE WARNING 'dispatch_security_alert_to_slack: URL slack_dispatch_url ausente no vault â€” alerta % nao enviado ao Slack', NEW.id;
    RETURN NEW;
  END IF;

  PERFORM extensions.http_post(
    url := fn_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-slack-dispatch-secret', dispatch_secret
    ),
    body := jsonb_build_object(
      'record', jsonb_build_object(
        'id', NEW.id,
        'workspace_id', NEW.workspace_id,
        'category', NEW.category,
        'severity', NEW.severity,
        'title', NEW.title,
        'description', NEW.description,
        'metadata', NEW.metadata
      )
    )
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Nunca bloqueia insert do alerta
  RAISE WARNING 'dispatch_security_alert_to_slack failed: %', SQLERRM;
  RETURN NEW;
END;
$function$
