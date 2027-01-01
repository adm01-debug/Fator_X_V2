-- L03-075: trg_openclaw_whatsapp_autoreply le o token so do GUC
-- `app.whatsapp_router_token`, que nao esta configurado (nem pode ser, no
-- Supabase gerenciado, sem superusuario): a chamada saia sem token e o
-- whatsapp-router respondia 401. Passa a aceitar tambem o segredo
-- `whatsapp_router_token` do Vault, com o mesmo valor do WHATSAPP_ROUTER_TOKEN
-- da edge. Sem token, registra o motivo em openclaw_events em vez de chamar.
-- Com o token valido, a chamada passa a sair de fato: so dispara para mensagem
-- gravada pelo servidor (webhooks) e do mesmo workspace da instancia. Sem isto,
-- um usuario gravava no proprio workspace uma mensagem apontando a instancia de
-- outro e fazia o agente e o numero dele responderem.

-- Volta: docs/db/voltas/20261228400800_openclaw_token_do_vault.sql
CREATE OR REPLACE FUNCTION public.trg_openclaw_whatsapp_autoreply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_auto BOOLEAN;
  v_agent UUID;
  v_workspace UUID;
  v_url TEXT;
  v_token TEXT;
BEGIN
  IF NEW.direction <> 'inbound' OR auth.uid() IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT i.auto_reply, i.agent_id, i.workspace_id
    INTO v_auto, v_agent, v_workspace
  FROM public.openclaw_whatsapp_instances i
  WHERE i.id = NEW.instance_id AND i.workspace_id = NEW.workspace_id;
  IF COALESCE(v_auto, false) = false OR v_agent IS NULL THEN
    RETURN NEW;
  END IF;
  v_url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/whatsapp-router';
  v_token := NULLIF(current_setting('app.whatsapp_router_token', true), '');
  IF v_token IS NULL THEN
    SELECT s.decrypted_secret INTO v_token
      FROM vault.decrypted_secrets AS s
     WHERE s.name = 'whatsapp_router_token';
  END IF;
  IF COALESCE(v_token, '') = '' THEN
    INSERT INTO public.openclaw_events (workspace_id, kind, level, source, payload)
    VALUES (v_workspace, 'autoreply_sem_token', 'error', 'router',
            jsonb_build_object('message_id', NEW.id));
    RETURN NEW;
  END IF;
  PERFORM net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Router-Token', v_token
    ),
    body := jsonb_build_object('message_id', NEW.id)
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- nunca bloquear insert por falha de rota
  RETURN NEW;
END;
$function$;
