-- ═══════════════════════════════════════════════════════════════════════
-- Trigger de alerta do Slack: parar de montar a mensagem com colunas que não
-- existem e parar de descartar alerta de infraestrutura.
--
-- Medido em produção (qdlnzopxrlsoljcrcmzv, somente leitura, 23/12/2026):
--
--  1. `internal.dispatch_security_alert_to_slack` montava o corpo com
--     `NEW.title` e `NEW.description`. `public.security_alerts` NÃO tem essas
--     colunas (information_schema.columns: id, agent_id, workspace_id, user_id,
--     created_at, updated_at, version, is_resolved, message, metadata,
--     resolved_at, resolved_by, severity, category). O texto do alerta está em
--     `message`. O erro só não aparece hoje porque a função retorna antes, na
--     checagem de rota — quando chegasse lá, o `EXCEPTION WHEN OTHERS` engoliria
--     tudo em WARNING. O mesmo engano já quebrou jobs: `cron.job_run_details`
--     tem 1.814 falhas com `column "title" of relation "security_alerts" does
--     not exist`.
--
--  2. A checagem de rota exigia `workspace_id = NEW.workspace_id`. Os 5.574
--     alertas da tabela têm `workspace_id` NULL (count(workspace_id) = 0): são
--     alertas de infraestrutura, emitidos por job do banco, que não pertencem a
--     workspace nenhum. `NULL = NULL` nunca é verdadeiro, então nenhum deles
--     passava — inclusive os 710 `critical`. Passa a valer também a rota global
--     (`slack_channel_routes.workspace_id IS NULL`), que é a rota padrão para o
--     que não tem workspace.
--
--  3. A chamada era `extensions.http_post(...)`. Essa funcao NAO existe neste
--     banco: `to_regprocedure('extensions.http_post(text,jsonb,jsonb,jsonb,integer)')`
--     devolve NULL e o unico `http_post` de `pg_proc` e
--     `net.http_post(url text, body jsonb, params jsonb, headers jsonb, timeout_milliseconds integer)`.
--     Passa a chamar `net.http_post`, com `net` no search_path - o mesmo padrao
--     de `public.notify_slack_on_agent_run` e `public.pg_net_smoke_post`.
--
--  4. O `title` ia sem limite. O destinatario valida com
--     `z.string().min(1).max(300)` (slack-alert-dispatcher/index.ts), entao
--     mensagem longa reprovaria o payload inteiro: agora vai truncado em 300 e
--     com fallback para nunca ir vazio.
--
--  No mesmo PR, o destinatario passou a aceitar `workspace_id` nulo e a buscar a
--  rota global nesse caso (supabase/functions/slack-alert-dispatcher/index.ts),
--  e o enum de severidade do zod foi alinhado ao CHECK real da tabela
--  (info, low, warning, medium, high, critical).
--
-- O resto do corpo é o que já estava em produção (pg_get_functiondef), sem
-- alteração: guarda anti-loop da categoria 'slack_integration', leitura do
-- segredo e da URL no vault, e o EXCEPTION que impede o trigger de bloquear o
-- INSERT do alerta.
--
-- ATENÇÃO: `public.slack_channel_routes` tem 0 linhas. Mesmo com esta correção
-- nada chega ao Slack enquanto o dono não cadastrar a rota (o INSERT está no
-- relatório desta tarefa). Cadastrar canal do Slack é decisão dele.
-- ═══════════════════════════════════════════════════════════════════════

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
$function$;
