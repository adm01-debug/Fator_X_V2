-- Etapa 447: teste diario das chaves de provedor na porta do Fator X.
--
-- O que falta medir todos os dias: se cada chave de provedor ainda e aceita, se a conta
-- tem credito e se o modelo configurado ainda existe. Medido em 31/12/2026 (D237/D240):
-- tres chaves recusadas em dois sistemas sem ninguem tratar; no Gifts uma chave invalida
-- parou 13 funcoes por cinco meses; no Singu 19.569 chamadas perdidas em 14 dias contra
-- um modelo retirado.
--
-- Quem faz o teste e o proprio `llm-gateway`, que ja tem as chaves na mao: o cron chama a
-- porta com o cabecalho `x-cron-secret` do job `llm-gateway-chaves`, e a porta pergunta
-- ao provedor de cada chave listada em `chavesDeProvedor.ts` (`CHAVES_DA_PORTA`). O aviso
-- ao gestor de TI sai pelo `ia_credito_avisar_gestor` (canal da carteira, que nao repete
-- o mesmo `origem`): um aviso por provedor, situacao e dia.
--
-- O token nasce como o das outras edges de job (20261202140000): gerado pelo banco, por
-- job, para o dia em que o agendamento existir. Sem `app.settings.supabase_url` o job
-- nao chama nada (mesma guarda do `synthetic_runner_cron`). Nada aqui mexe em dado.

INSERT INTO internal.cron_tokens (name, token)
VALUES ('llm-gateway-chaves', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.llm_gateway_chaves_cron()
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
  WHERE t.name = 'llm-gateway-chaves';

  IF v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/llm-gateway',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', v_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o proximo ciclo diario tenta de novo e o aviso nao pode
  -- derrubar o job nem a transacao do cron.
  RAISE WARNING 'llm_gateway_chaves_cron falhou (best-effort): %', SQLERRM;
END;
$fn$;

COMMENT ON FUNCTION public.llm_gateway_chaves_cron() IS
  'Dispara o teste diario das chaves de provedor no llm-gateway via pg_net (etapa 447). Sem app.settings.supabase_url ou sem token em internal.cron_tokens nao faz nada.';

REVOKE ALL ON FUNCTION public.llm_gateway_chaves_cron() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('llm-gateway-chaves');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    -- 12:40 UTC = 09:40 em Brasilia: o gestor ve o aviso no inicio do dia util.
    PERFORM cron.schedule('llm-gateway-chaves', '40 12 * * *',
      $cron$SELECT public.llm_gateway_chaves_cron()$cron$);
  END IF;
END
$$;