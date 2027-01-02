-- L08-064: `notify_slack_on_agent_run` lia `app.settings.*`, que nao existem no
-- Supabase gerenciado, e saia sem avisar ninguem. Passa a ler do Vault, como os
-- outros disparos. Falta cadastrar no cofre `slack_notify_secret` com o mesmo
-- valor de SLACK_NOTIFY_SECRET da edge `slack-agent-notify`; ate la nada e
-- enviado. O segredo nao vai para este arquivo.
-- L02-085 (parte do Slack): o request_id do http_post fica no log do Postgres,
-- para casar com `net._http_response`.

-- Volta: docs/db/voltas/20261228200900_aviso_slack_le_o_cofre.sql
CREATE OR REPLACE FUNCTION public.notify_slack_on_agent_run()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'net', 'pg_catalog'
AS $function$
DECLARE
  v_base text;
  v_secret text;
  v_status text;
  v_workspace uuid;
  v_agent uuid;
  v_duration int;
  v_cost numeric;
  v_error text;
  v_bucket text := 'user';
  v_request_id bigint;
BEGIN
  IF TG_TABLE_NAME = 'traces' THEN
    IF NEW.status IS DISTINCT FROM 'error' THEN
      RETURN NEW;
    END IF;
    -- `traces` é gravada via service_role (telemetria), não por usuário final:
    -- o balde mais apertado evita que notificações de job consumam o de usuário.
    v_bucket := 'service';
    v_status := 'failure';
    v_agent := NEW.agent_id;
    v_duration := CASE
      WHEN NEW.end_time IS NOT NULL
        THEN ROUND(EXTRACT(EPOCH FROM (NEW.end_time - NEW.start_time)) * 1000)::int
      ELSE NULL
    END;
    v_error := NULL;
  ELSE
    IF NEW.event IS NULL OR NEW.event NOT IN ('run_completed', 'run_failed') THEN
      RETURN NEW;
    END IF;
    v_status := CASE WHEN NEW.event = 'run_failed' THEN 'failure' ELSE 'success' END;
    v_agent := NEW.agent_id;
    v_duration := NEW.latency_ms;
    v_cost := NEW.cost_usd;
    v_error := CASE
      WHEN v_status = 'failure'
        THEN left(COALESCE(NEW.metadata->>'error', NEW.output::text, 'erro na execucao'), 2000)
      ELSE NULL
    END;
  END IF;

  IF v_agent IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO v_secret
    FROM vault.decrypted_secrets AS ds WHERE ds.name = 'slack_notify_secret' LIMIT 1;
  IF NULLIF(v_secret, '') IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO v_base
    FROM vault.decrypted_secrets AS ds WHERE ds.name = 'supabase_url' LIMIT 1;
  v_base := COALESCE(NULLIF(v_base, ''), 'https://qdlnzopxrlsoljcrcmzv.supabase.co');

  SELECT a.workspace_id INTO v_workspace FROM public.agents a WHERE a.id = v_agent LIMIT 1;
  IF v_workspace IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/slack-agent-notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-slack-notify-secret', v_secret,
      'x-rate-limit-bucket', v_bucket
    ),
    -- A edge aceita campo ausente, nao `null` (contrato zod): sem o strip, todo
    -- aviso de sucesso ou vindo de `traces` seria recusado.
    body := jsonb_strip_nulls(jsonb_build_object(
      'agent_id', v_agent,
      'workspace_id', v_workspace,
      'status', v_status,
      'duration_ms', v_duration,
      'cost_usd', v_cost,
      -- Via jsonb: citar NEW.trace_id num trigger de `agent_traces` (que nao
      -- tem a coluna) falha mesmo no ramo nao escolhido do CASE.
      'trace_id', to_jsonb(NEW) ->> CASE WHEN TG_TABLE_NAME = 'traces' THEN 'trace_id' ELSE 'session_id' END,
      'error', v_error
    )),
    timeout_milliseconds := 5000
  ) INTO v_request_id;

  RAISE LOG 'notify_slack_on_agent_run: request_id=% agente=%', v_request_id, v_agent;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_slack_on_agent_run falhou (best-effort): %', SQLERRM;
  RETURN NEW;
END;
$function$;
