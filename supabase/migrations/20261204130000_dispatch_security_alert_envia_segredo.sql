-- Etapa 073 do docs/qa/04-PLANO.md (SEC / CI).
--
-- O `internal.dispatch_security_alert_to_slack` (trigger de `security_alerts`) chamava a
-- Edge Function `slack-alert-dispatcher` com `Authorization: Bearer <anon>`. Desde a etapa
-- 073 a função exige, para chamada de máquina, o segredo compartilhado no header
-- `x-slack-dispatch-secret` (porta A) e, sem ele, cai na porta B — que exige JWT de um
-- membro do workspace DO ALERTA. A chave `anon` não é JWT de usuário: `auth.getUser()`
-- devolve vazio, então a porta B responde 401, o `EXCEPTION WHEN OTHERS` do trigger engole
-- o erro num RAISE WARNING e TODO alerta de segurança de um workspace com rota Slack ativa
-- é descartado sem ninguém ver.
--
-- Medido em produção em 04/12/2026 (`pg_get_functiondef`): a função viva não envia o
-- header — `position('x-slack-dispatch-secret' in ...) = 0` — e ainda carrega a chave
-- `anon` literal no corpo, que é o segredo embutido que a etapa 117 pede para tirar.
--
-- Correção: URL e segredo passam a vir do `vault` (mesmo cofre da etapa 067), e o trigger
-- só chama a função quando o segredo existe. Ausência de configuração não vira passe livre
-- nem falha silenciosa: fica um WARNING com o id do alerta.
--
-- Aplicar o segredo é operação de dono (troca a variável `SLACK_DISPATCH_SECRET` da Edge
-- Function para o MESMO valor cadastrado aqui em `vault.create_secret`, nome
-- 'slack_dispatch_secret'). Até lá o trigger não dispara para o Slack, mas também não
-- descarta em silêncio.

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
    RAISE WARNING 'dispatch_security_alert_to_slack: segredo slack_dispatch_secret ausente no vault — alerta % nao enviado ao Slack', NEW.id;
    RETURN NEW;
  END IF;

  SELECT ds.decrypted_secret INTO fn_url
    FROM vault.decrypted_secrets ds
   WHERE ds.name = 'slack_dispatch_url'
   LIMIT 1;

  IF fn_url IS NULL OR fn_url = '' THEN
    RAISE WARNING 'dispatch_security_alert_to_slack: URL slack_dispatch_url ausente no vault — alerta % nao enviado ao Slack', NEW.id;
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
$function$;
