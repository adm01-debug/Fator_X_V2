-- VOLTA da 20261229400100_eventos_despachar_le_o_cofre.sql. Não é migration: rodar à mão, com o dono.
--
-- Devolve eventos_despachar_cron() à definição que estava em produção antes da
-- migration (copiada de pg_get_functiondef em 06/01/2027): lê o endereço e o
-- segredo de app.settings.*, não do Vault.
--
-- Consequência, e é a de antes: no Supabase gerenciado app.settings.supabase_url e
-- app.settings.eventos_cron_secret não existem, então a função sai sem chamar a
-- edge e o job `eventos-despachante` volta a rodar a cada minuto sem enviar nada.
-- O agendamento não muda. Roda duas vezes sem erro.
BEGIN;

CREATE OR REPLACE FUNCTION public.eventos_despachar_cron()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_base   text := NULLIF(current_setting('app.settings.supabase_url', true), '');
  v_secret text := NULLIF(current_setting('app.settings.eventos_cron_secret', true), '');
BEGIN
  IF v_base IS NULL OR v_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_base, '/') || '/functions/v1/eventos-despachante',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
EXCEPTION WHEN OTHERS THEN
  -- Best-effort: o proximo minuto tenta de novo, e a entrega ficou reservada no banco.
  RAISE WARNING 'eventos_despachar_cron falhou (best-effort): %', SQLERRM;
END;
$fn$;

COMMENT ON FUNCTION public.eventos_despachar_cron() IS
  'Dispara eventos-despachante via pg_net a cada minuto. Sem app.settings.supabase_url/eventos_cron_secret nao faz nada.';

REVOKE ALL ON FUNCTION public.eventos_despachar_cron() FROM PUBLIC, anon, authenticated;

COMMIT;