-- L03-013: os indices unicos de dedupe declarados em 20260408190000 e
-- 20260721153331 nao existem em producao (so a PK), entao duas entregas
-- simultaneas do mesmo evento eram gravadas duas vezes. whatsapp-webhook ja
-- trata 23505 como duplicata. Medido em 27/12/2026: nenhuma linha repetida
-- (2.363 eventos sem message_id; 0 mensagens). Se houver repetida na hora de
-- aplicar, o indice falha e nada e apagado.

-- Volta: docs/db/voltas/20261228301000_dedupe_whatsapp.sql
CREATE UNIQUE INDEX IF NOT EXISTS idx_wa_webhook_dedup
  ON public.whatsapp_webhook_events (provider, message_id)
  WHERE message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_openclaw_whatsapp_msgs_external
  ON public.openclaw_whatsapp_messages (instance_id, external_message_id)
  WHERE external_message_id IS NOT NULL;
