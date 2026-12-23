-- ═══════════════════════════════════════════════════════════════════════
-- CRM nativo vira fonte de eventos de negócio (substituto do webhook Bitrix24).
--
-- Contexto: o Bitrix24 era o único emissor de eventos de CRM que alimentava
-- `agent_routing_config` (source='bitrix24'). Em produção não há credencial
-- Bitrix configurada nem registro espelhado — as 4 edges Bitrix respondem 503.
-- O substituto é o CRM nativo (crm_deals/crm_contacts/crm_companies) emitindo
-- os mesmos eventos de negócio por uma fonte própria: 'crm'.
--
--   1. `agent_routing_config.source` passa a aceitar 'crm'.
--   2. `crm_events` guarda a trilha de auditoria + a decisão de roteamento de
--      cada evento emitido (mesmo desenho de `whatsapp_webhook_events`).
-- ═══════════════════════════════════════════════════════════════════════

-- 1. Libera a fonte 'crm' no CHECK de source. O nome da constraint inline não
--    é garantido entre ambientes; derruba qualquer CHECK que cite a coluna.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.agent_routing_config'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%source%'
  LOOP
    EXECUTE format('ALTER TABLE public.agent_routing_config DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.agent_routing_config
  ADD CONSTRAINT agent_routing_config_source_check
  CHECK (source IN ('bitrix24','whatsapp','slack','email','api','crm'));

-- 2. Trilha de eventos do CRM nativo.
CREATE TABLE IF NOT EXISTS public.crm_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  dedupe_key TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_id UUID,
  routed_agent_id UUID,
  routing_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (routing_status IN ('pending','routed','no_route','failed')),
  routing_error TEXT,
  trace_id TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

GRANT SELECT ON public.crm_events TO authenticated;
GRANT ALL ON public.crm_events TO service_role;
ALTER TABLE public.crm_events ENABLE ROW LEVEL SECURITY;

<<<<<<< HEAD
-- Idempotente: `CREATE POLICY` não aceita IF NOT EXISTS e o `CREATE TABLE IF NOT EXISTS`
-- acima mantém as policies de uma execução anterior (ex.: reaplicação após falha parcial).
DROP POLICY IF EXISTS "crm events readable by members" ON public.crm_events;
=======
>>>>>>> origin/main
CREATE POLICY "crm events readable by members" ON public.crm_events
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = crm_events.workspace_id
      AND wm.user_id = auth.uid()
  ));

<<<<<<< HEAD
DROP POLICY IF EXISTS "crm events service write" ON public.crm_events;
=======
>>>>>>> origin/main
CREATE POLICY "crm events service write" ON public.crm_events
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Idempotência: o emissor manda `dedupe_key`; a corrida entre duas entregas
-- simultâneas é fechada por este índice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_events_dedupe
  ON public.crm_events (workspace_id, event_type, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_crm_events_workspace_received
  ON public.crm_events (workspace_id, received_at DESC);
