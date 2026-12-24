-- Fecha o ultimo CHECK que ainda aceitava 'bitrix24'.
--
-- Depois do sunset (20261222120000) as tabelas `bitrix` e `bitrix24_webhook_events`
-- foram para o schema `arquivo` e a edge de webhook deixou de existir. Sobrou so o
-- CHECK de `deploy_connections.channel`, escrito em 20260404200000, que ainda
-- permitia gravar um canal `bitrix24` — um valor que nenhum codigo produz mais e
-- que apontaria para uma integracao inexistente.
--
-- Medido em producao antes desta migration: `deploy_connections` tem 0 linhas e
-- 0 linhas com channel='bitrix24'; `agent_routing_config` tem 0 com source='bitrix24'.
-- Logo, apertar o CHECK nao invalida nenhuma linha existente.
--
-- `agent_routing_config.source` ja foi tratado no sunset (vira 'crm'), por isso
-- nao aparece aqui.

DO $$
DECLARE
  v_nome text;
BEGIN
  IF to_regclass('public.deploy_connections') IS NULL THEN
    RETURN;
  END IF;

  -- Nome do CHECK pode variar (o de producao veio de um ALTER sem nome explicito);
  -- procuramos pelo texto da definicao.
  SELECT c.conname INTO v_nome
  FROM pg_constraint c
  WHERE c.conrelid = 'public.deploy_connections'::regclass
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%bitrix24%'
  LIMIT 1;

  IF v_nome IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.deploy_connections DROP CONSTRAINT %I', v_nome);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.deploy_connections'::regclass
      AND conname = 'deploy_connections_channel_check'
  ) THEN
    ALTER TABLE public.deploy_connections
      ADD CONSTRAINT deploy_connections_channel_check
      CHECK (channel IN ('api','whatsapp','web_chat','slack','email','telegram','discord'));
  END IF;
END
$$;
