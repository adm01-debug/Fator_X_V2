CREATE OR REPLACE FUNCTION internal.dispatch_security_alert_to_slack()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'extensions', 'internal', 'vault'
AS $function$
DECLARE
  fn_url TEXT;
  dispatch_secret TEXT;
BEGIN
  -- Evita loop: alertas gerados pela propria integracao Slack nao redisparam
  IF NEW.category = 'slack_integration' THEN
    RETURN NEW;
  END IF;
  -- So dispara se houver rota ativa do workspace do alerta ou rota global
  -- (workspace_id NULL), usada pelos alertas de infraestrutura
  IF NOT EXISTS (
    SELECT 1 FROM public.slack_channel_routes r
    WHERE r.enabled = TRUE
      AND (r.workspace_id = NEW.workspace_id OR r.workspace_id IS NULL)
  ) THEN
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO dispatch_secret
    FROM vault.decrypted_secrets ds
   WHERE ds.name = 'slack_dispatch_secret'
   LIMIT 1;

  IF dispatch_secret IS NULL OR dispatch_secret = '' THEN
    RAISE WARNING 'dispatch_security_alert_to_slack: segredo slack_dispatch_secret ausente no vault - alerta % nao enviado ao Slack', NEW.id;
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO fn_url
    FROM vault.decrypted_secrets ds
   WHERE ds.name = 'slack_dispatch_url'
   LIMIT 1;

  IF fn_url IS NULL OR fn_url = '' THEN
    RAISE WARNING 'dispatch_security_alert_to_slack: URL slack_dispatch_url ausente no vault - alerta % nao enviado ao Slack', NEW.id;
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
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
        -- `message` e a coluna real do texto; o destinatario le o campo `title`,
        -- que la e `z.string().min(1).max(300)` - dai o left() e o fallback
        'title', left(COALESCE(NULLIF(NEW.message, ''), NEW.category, 'alerta de seguranca'), 300),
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
