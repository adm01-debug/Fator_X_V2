-- ???????????????????????????????????????????????????????????????????????
-- Sunset do Bitrix24 ? etapa final: tira as tabelas legadas da API p?blica
-- e aposenta a fonte 'bitrix24' do roteamento de agentes.
--
-- Substituto j? em produ??o no c?digo (sem depender de Bitrix):
--   * eventos de neg?cio -> CRM nativo (crm_events) + crm-event-dispatch
--   * roteamento         -> agent_routing_config.source = 'crm'
--   * credenciais        -> cofre por workspace (workspace_secrets)
--
-- As 4 edges Bitrix foram removidas do c?digo (bitrix24-api, bitrix24-oauth,
-- bitrix24-webhook, crm-bitrix-sync) e o invent?rio registra 0 edges Bitrix.
--
-- Por que ARQUIVAR em vez de DROP:
--   `bitrix` n?o tem CREATE TABLE versionado (tabela legada criada fora do
--   repo) e `bitrix24_webhook_events` pode guardar o hist?rico de webhooks.
--   A regra do dono ? zero perda de dado: as tabelas saem de `public`
--   (fora do PostgREST, da API e dos tipos gerados) preservando o conte?do
--   no schema `arquivo`. Se o dono decidir apagar de vez, um DROP em
--   `arquivo.*` pode ser feito depois ? sem pressa e sem perda.
-- ???????????????????????????????????????????????????????????????????????

-- 1. Schema de arquivo sem acesso p?blico.
CREATE SCHEMA IF NOT EXISTS arquivo;
REVOKE ALL ON SCHEMA arquivo FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA arquivo TO service_role;

-- 2. Move as tabelas legadas para o arquivo (no-op se n?o existirem).
DO $$
BEGIN
  IF to_regclass('public.bitrix') IS NOT NULL THEN
    ALTER TABLE public.bitrix SET SCHEMA arquivo;
    REVOKE ALL ON TABLE arquivo.bitrix FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE arquivo.bitrix TO service_role;
  END IF;

  IF to_regclass('public.bitrix24_webhook_events') IS NOT NULL THEN
    ALTER TABLE public.bitrix24_webhook_events SET SCHEMA arquivo;
    REVOKE ALL ON TABLE arquivo.bitrix24_webhook_events FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE arquivo.bitrix24_webhook_events TO service_role;
  END IF;
END $$;

-- 3. Regras de roteamento que apontavam para a fonte 'bitrix24' passam a
--    valer para o CRM nativo (mesmo evento, mesmo agente). Sem isso, a
--    remo??o do valor no CHECK falharia em ambiente com linhas antigas.
UPDATE public.agent_routing_config
   SET source = 'crm', updated_at = now()
 WHERE source = 'bitrix24';

-- 4. Fecha o CHECK de source sem 'bitrix24'. Derruba qualquer CHECK que
--    cite a coluna (o nome inline varia entre ambientes, ver
--    20261221000000_crm_eventos_nativos.sql) e recria o can?nico.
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
  CHECK (source IN ('whatsapp','slack','email','api','crm'));
