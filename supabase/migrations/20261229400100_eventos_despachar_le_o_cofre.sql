-- L02-110: `eventos_despachar_cron` lia `app.settings.supabase_url` e
-- `app.settings.eventos_cron_secret`, que nao existem (nem podem ser criados) no
-- Supabase gerenciado: o job `eventos-despachante` rodava a cada minuto e nunca
-- chamava a edge. Passa a ler do Vault, como `notify_slack_on_agent_run`.
-- Nada passa a ser enviado sozinho: enquanto `eventos_cron_secret` nao estiver
-- no cofre, com o mesmo valor do CRON_SECRET da edge `eventos-despachante`, a
-- funcao sai sem chamar. O segredo nao vai para este arquivo e o agendamento
-- nao muda.

-- Volta: docs/db/voltas/20261229400100_eventos_despachar_le_o_cofre.sql
CREATE OR REPLACE FUNCTION public.eventos_despachar_cron()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_base   text;
  v_secret text;
BEGIN
  SELECT NULLIF(ds.decrypted_secret, '') INTO v_secret
    FROM vault.decrypted_secrets AS ds WHERE ds.name = 'eventos_cron_secret' LIMIT 1;
  IF v_secret IS NULL THEN
    RETURN;
  END IF;

  SELECT NULLIF(ds.decrypted_secret, '') INTO v_base
    FROM vault.decrypted_secrets AS ds WHERE ds.name = 'supabase_url' LIMIT 1;
  v_base := COALESCE(v_base, 'https://qdlnzopxrlsoljcrcmzv.supabase.co');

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
  'Dispara eventos-despachante via pg_net a cada minuto. Sem o segredo eventos_cron_secret no Vault nao faz nada.';

REVOKE ALL ON FUNCTION public.eventos_despachar_cron() FROM PUBLIC, anon, authenticated;
