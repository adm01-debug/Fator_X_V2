-- Etapa 171 do docs/qa/04-PLANO.md — o `rag-embed-backfill` nunca foi agendado.
--
-- MEDIDO em producao em 04/12/2026 (`select jobname, schedule from cron.job`,
-- 27 jobs): NAO existe job de backfill. O cabecalho da edge
-- (`supabase/functions/rag-embed-backfill/index.ts:3`) afirma "executada via cron a
-- cada 5 min" e a afirmacao nunca teve migration por tras.
--
-- Impacto real (nao o do achado RAG-01): na ingestao normal os embeddings sao
-- preenchidos, porque `doc-parse:645` e `doc-rechunk:222` invocam esta edge apos a
-- indexacao. O que faltava era o caminho de RECUPERACAO:
--   1. chunk que falhou (`embedding_status = 'failed'`) so volta se alguem
--      reindexar aquele documento (a consulta escopa por `document_id`);
--   2. `agent_memories_v2` sem vetor so e varrida de carona numa ingestao, e
--      `slack-rag-sync:183` grava memoria sem embedding e sem chamar o backfill.
--
-- Periodo: 15 minutos, e nao os 5 do comentario. Cada execucao varre ate 200
-- linhas de `agent_memories_v2` + chunks e paga chamada ao provedor de embedding;
-- 15 min cobre recuperacao com 1/3 do custo. O comentario da edge passou a dizer
-- 15 min.
--
-- Credencial: NAO usa `current_setting('app.settings.service_role_key')`, que
-- nenhuma migration define (achado CRON-01, etapa 006) e faria o header sair
-- vazio. Usa o mecanismo que o repositorio ja tem — `internal.cron_tokens` +
-- `public.verify_cron_token`, o mesmo de `slack-dlq-retry` (007) e
-- `crm-cadence-runner`. Token por job: um vazado nao dispara outro.
--
-- Reversao: `SELECT cron.unschedule('rag-embed-backfill')` e
-- `DELETE FROM internal.cron_tokens WHERE name = 'rag-embed-backfill'`.

INSERT INTO internal.cron_tokens (name, token)
VALUES ('rag-embed-backfill', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'rag-embed-backfill') THEN
      PERFORM cron.unschedule('rag-embed-backfill');
    END IF;
    PERFORM cron.schedule(
      'rag-embed-backfill',
      '*/15 * * * *',
      $sql$
        SELECT net.http_post(
          url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/rag-embed-backfill',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'rag-embed-backfill')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 25000
        );
      $sql$
    );
  END IF;
END $$;
