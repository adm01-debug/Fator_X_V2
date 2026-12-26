-- O OpenClaw entrega evento assinado numa URL fixa, sem linha em `webhook_endpoints`. Com
-- `webhook_id` obrigatório, todo evento dele era recusado (500 `persist_failed`).
-- Continua obrigatório dizer a origem: ou o endpoint, ou `source`.

ALTER TABLE public.webhook_events ALTER COLUMN webhook_id DROP NOT NULL;

ALTER TABLE public.webhook_events DROP CONSTRAINT IF EXISTS webhook_events_origem_check;
ALTER TABLE public.webhook_events
  ADD CONSTRAINT webhook_events_origem_check CHECK (webhook_id IS NOT NULL OR source IS NOT NULL);

-- Reentrega do mesmo evento cai em 23505, que a edge já trata como duplicata. O índice que existe
-- usa `webhook_id`, e NULL nunca conflita.
CREATE UNIQUE INDEX IF NOT EXISTS uq_webhook_events_origem_externa
  ON public.webhook_events (workspace_id, source, external_event_id)
  WHERE webhook_id IS NULL AND external_event_id IS NOT NULL;
