-- `openclaw-webhook` grava evento de origem externa (source +
-- external_event_id), que nao tem linha em `webhook_endpoints`. Com
-- `webhook_id` NOT NULL todo evento era recusado (23502) e a edge devolvia 500.
--
-- Leitores conferidos: `webhookTriggerService` filtra por webhook_id,
-- `WebhookEventsPage` ja trata webhook_id nulo, a RLS e por workspace_id.

ALTER TABLE public.webhook_events ALTER COLUMN webhook_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.webhook_events'::regclass
      AND conname = 'webhook_events_origem_check'
  ) THEN
    ALTER TABLE public.webhook_events
      ADD CONSTRAINT webhook_events_origem_check
      CHECK (webhook_id IS NOT NULL OR source IS NOT NULL);
  END IF;
END $$;

-- O indice unico (webhook_id, external_event_id) nao deduplica linhas com
-- webhook_id nulo. Inclui workspace_id para o id de um tenant nao descartar o
-- evento de outro.
CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_events_external_source
  ON public.webhook_events (workspace_id, source, external_event_id)
  WHERE webhook_id IS NULL AND external_event_id IS NOT NULL;
