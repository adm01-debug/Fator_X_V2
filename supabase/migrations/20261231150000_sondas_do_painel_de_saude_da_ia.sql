-- Etapa 020 do PLANO-IA (E761): o painel de saude da IA ja existe
-- (`/observability/synthetic`, edge `synthetic-runner`), mas nunca teve dado:
-- MEDIDO em 31/12/2026 em producao -- `synthetic_checks` com 0 linhas e nenhum
-- job de cron chamando o runner (a migration 20261202140000 registrou o token e
-- documentou "nenhum dos 26 jobs ativos chama estas tres functions hoje").
--
-- Sem sonda agendada, o "Pronto quando" da E761 ("uma chamada aceita e
-- registrada na porta de modelo e na de agente, com contingencia e painel de
-- saude") fica sem a prova de vida. Esta migration fecha o ciclo:
--   1. sonda de `llm-gateway` e de `agent-workflow-runner` por workspace ativo;
--   2. funcao de cron que chama o `synthetic-runner` por `net.http_post`, com o
--      `x-cron-secret` lido de `internal.cron_tokens` (o runner pergunta ao
--      banco se o token confere -- `_shared/callerIdentity.ts`);
--   3. agendamento a cada 5 minutos.
--
-- A sonda NAO gasta credito de LLM: o `synthetic-runner` considera vivo qualquer
-- status < 500, e o request sai sem workspace/usuario (o gateway recusa com 4xx
-- antes de chamar provedor). O que se mede e "a porta responde", que e o que cai
-- quando a edge quebra.
--
-- MEDIDO em 31/12/2026: o `llm-gateway` exige token de USUARIO (auth.getUser) e a
-- sonda sai com service_role -> 401 sempre. Ate esta rodada o runner contava esse
-- 401 como sucesso ("< 500"), entao a sonda nunca media o modelo. O runner agora
-- marca 401/403 como "sonda nao autenticada (nao mediu o alvo)" e nao como verde;
-- o `agent-workflow-runner` estava devolvendo 500 a qualquer chamada sem token
-- (catch generico em cima de `throw new Error('Unauthorized')`) e passou a
-- responder 401, que tambem e "nao mediu" e nao "fora do ar".
--
-- `created_by` e NOT NULL sem default e a coluna referencia o autor humano da
-- sonda. A sonda e do sistema, nao de uma pessoa: usa o dono do workspace
-- (`workspaces.owner_id`). Workspace sem dono legivel nao ganha sonda.

-- 1. Semeia uma sonda por workspace, uma vez so. `NOT EXISTS` pelo par
--    (workspace, target) para rodar a migration duas vezes nao duplicar.
INSERT INTO public.synthetic_checks
  (workspace_id, name, target, interval_minutes, expected_status_max_ms, enabled, created_by)
SELECT w.id,
       CASE c.target
         WHEN 'llm-gateway' THEN 'Porta de modelo responde'
         ELSE 'Executor de workflow responde'
       END,
       c.target,
       5,
       CASE c.target WHEN 'llm-gateway' THEN 8000 ELSE 5000 END,
       true,
       w.owner_id
FROM public.workspaces w
CROSS JOIN (VALUES ('llm-gateway'), ('agent-workflow-runner')) AS c(target)
WHERE w.owner_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.synthetic_checks sc
    WHERE sc.workspace_id = w.id AND sc.target = c.target
  );

-- 2. Disparo do runner pelo cron. O token e lido do banco, nunca de
--    `app.settings`: e o mesmo valor que `verify_cron_token('synthetic-runner', ...)`
--    confere do outro lado. Sem `pg_net` ou sem a linha do token a funcao nao faz
--    nada -- nao quebra o job nem vaza segredo.
CREATE OR REPLACE FUNCTION public.synthetic_runner_cron()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_base   text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text;
BEGIN
  IF v_base IS NULL THEN
    RETURN;
  END IF;

  SELECT t.token INTO v_secret
  FROM internal.cron_tokens t
  WHERE t.name = 'synthetic-runner';

  IF v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/synthetic-runner',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o proximo ciclo tenta de novo. Sonda que falha nao pode
  -- derrubar o job nem a transacao do cron.
  RAISE WARNING 'synthetic_runner_cron falhou (best-effort): %', SQLERRM;
END;
$fn$;

COMMENT ON FUNCTION public.synthetic_runner_cron() IS
  'Dispara synthetic-runner via pg_net (sondas do painel de saude da IA). Sem app.settings.supabase_url ou sem token em internal.cron_tokens nao faz nada.';

REVOKE ALL ON FUNCTION public.synthetic_runner_cron() FROM PUBLIC, anon, authenticated;

-- 3. Agendamento. A cada 5 minutos porque o menor `interval_minutes` das sondas
--    e 5 -- rodar mais rapido so gastaria invocacao sem medir nada novo.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('sondas-do-painel-de-saude');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    PERFORM cron.schedule('sondas-do-painel-de-saude', '*/5 * * * *',
      $cron$SELECT public.synthetic_runner_cron()$cron$);
  END IF;
END
$$;