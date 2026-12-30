-- Etapa 447 do plano de IA: teste diário das chaves de provedor.
--
-- Por que existe: no Gifts uma chave inválida parou 13 funções por cinco meses sem ninguém
-- ser avisado (D236); no Singu o modelo configurado foi retirado pelo provedor e ninguém
-- soube por 14 dias, às custas de 19.569 chamadas perdidas (D240). O aviso existe desde a
-- 20261230040000..; falta quem o dispare todo dia.
--
-- O gatilho é o próprio pg_cron, com o mesmo `x-cron-secret` dos outros jobs: a edge
-- `teste-diario-das-chaves` confere o token em `public.verify_cron_token` e só roda para o
-- job. O endereço e o segredo vêm de `app.settings` (iguais aos do `eventos-despachante`);
-- sem eles, o job não faz nada e não inventa segredo.
--
-- O corpo do job é idêntico ao da 20261224120000 (mesmo padrão de leitura de settings e de
-- try/catch best-effort). Nada de tabela nova: o aviso cai em `alerts` e `security_alerts`.

CREATE OR REPLACE FUNCTION public.teste_diario_das_chaves_cron()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'net'
AS $fn$
DECLARE
  v_base   text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text := NULLIF(current_setting('app.settings.eventos_cron_secret', true), '');
BEGIN
  IF v_base IS NULL OR v_secret IS NULL THEN
    RAISE WARNING 'teste_diario_das_chaves_cron: app.settings.supabase_url/eventos_cron_secret ausente, nada a fazer';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/teste-diario-das-chaves',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o dia seguinte tenta de novo, e o aviso já aberto não se repete.
  RAISE WARNING 'teste_diario_das_chaves_cron falhou (best-effort): %', SQLERRM;
END;
$fn$;

REVOKE ALL ON FUNCTION public.teste_diario_das_chaves_cron() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.teste_diario_das_chaves_cron() IS
  'Etapa 447: dispara teste-diario-das-chaves as 06:10 UTC. Sem app.settings.supabase_url/eventos_cron_secret nao faz nada.';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'teste-diario-das-chaves') THEN
      PERFORM cron.unschedule('teste-diario-das-chaves');
    END IF;
    PERFORM cron.schedule('teste-diario-das-chaves', '10 6 * * *',
      $cron$SELECT public.teste_diario_das_chaves_cron()$cron$);
  END IF;
END;
$$;