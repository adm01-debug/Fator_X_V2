-- Etapa 006 do docs/qa/04-PLANO.md — segredo das chamadas agendadas, antes de religar o JWT.
--
-- MEDIDO em producao em 02/12/2026 (schema-probe, cron.job): 26 jobs ativos, e
-- apenas UM monta chamada HTTP com o GUC inexistente:
--   jobid 3  slack-dlq-retry  */5 * * * *
--     net.http_post(..., 'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true))
-- e `select current_setting('app.settings.service_role_key', true) is null` -> true.
-- Ou seja: esse job manda `Bearer ` vazio e so funciona porque as edges estao
-- publicadas sem verificacao de JWT. Os outros 25 jobs sao SQL interno
-- (internal.*/public.*), nao fazem requisicao e nao dependem de credencial.
-- A lista de 12 jobs do achado CRON-01 vinha das migrations, nao do banco.
--
-- Caminho (opcao (b) do plano, preferida: segredo dedicado em vez da service_role):
--   1. O BANCO gera o segredo. Nenhuma pessoa digita, cola ou ve o valor, e ele
--      nao vai para variavel de ambiente, log, codigo nem resposta de agente.
--   2. A edge nao recebe o valor: ela pergunta ao banco se o que chegou confere,
--      por uma RPC SECURITY DEFINER com EXECUTE so para service_role.
--   3. O job le o segredo na hora de rodar -- rotacionar e um UPDATE, sem
--      reagendar nada.
--
-- Reversao: ver a segunda migration citada no fim deste arquivo.

CREATE TABLE IF NOT EXISTS internal.service_call_secret (
  id         boolean     NOT NULL DEFAULT true,
  secret     text        NOT NULL DEFAULT (
                           replace(gen_random_uuid()::text, '-', '') ||
                           replace(gen_random_uuid()::text, '-', '')
                         ),
  rotated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_call_secret_pk PRIMARY KEY (id),
  CONSTRAINT service_call_secret_singleton CHECK (id)
);

INSERT INTO internal.service_call_secret (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- Defesa em dois niveis: sem grant e com RLS sem policy. `internal` tambem nao e
-- exposto pelo PostgREST, portanto a tabela nao tem rota HTTP.
REVOKE ALL ON internal.service_call_secret FROM PUBLIC;
ALTER TABLE internal.service_call_secret ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE internal.service_call_secret IS
  'Etapa 006: segredo compartilhado entre os jobs do pg_cron e as edge functions. Gerado pelo banco; ninguem digita o valor. Rotacao: UPDATE internal.service_call_secret SET secret = DEFAULT, rotated_at = now();';

-- A edge manda o que recebeu e o banco responde sim/nao. O valor nunca sai do banco.
CREATE OR REPLACE FUNCTION public.verify_service_call(p_secret text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = internal, pg_temp
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM internal.service_call_secret
    WHERE id AND p_secret IS NOT NULL AND length(p_secret) > 0 AND secret = p_secret
  );
$$;

REVOKE ALL ON FUNCTION public.verify_service_call(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_service_call(text) FROM anon;
REVOKE ALL ON FUNCTION public.verify_service_call(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.verify_service_call(text) TO service_role;

COMMENT ON FUNCTION public.verify_service_call(text) IS
  'Etapa 006: confere o cabecalho x-cron-secret de uma chamada agendada. EXECUTE apenas para service_role.';

-- Reagenda o unico job que fazia requisicao HTTP: sai o `Bearer ` vazio, entra o
-- cabecalho x-cron-secret lido do banco em tempo de execucao.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'slack-dlq-retry') THEN
      PERFORM cron.unschedule('slack-dlq-retry');
    END IF;
    PERFORM cron.schedule(
      'slack-dlq-retry',
      '*/5 * * * *',
      $sql$
        SELECT net.http_post(
          url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/slack-dlq-retry',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (SELECT secret FROM internal.service_call_secret WHERE id)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$
    );
  END IF;
END $$;
