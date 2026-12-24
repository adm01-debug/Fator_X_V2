-- Tira o Bitrix24 das 4 ferramentas de agente que ainda o citavam.
--
-- O catalogo de 32 arquetipos (20261201000000_catalogo_de_agentes_por_squad.sql)
-- foi escrito em 2026-12-01, antes do sunset do Bitrix24 entrar em producao. Quatro
-- templates ainda listavam `bitrix24` em config.tools: Vendas Closer, Pos-Venda CS,
-- Gestor de Pedidos e Contas a Pagar e Receber.
--
-- O objetivo do projeto e explicito: nenhuma funcionalidade nova pode depender do
-- Bitrix24, e o CRM nativo (crm_* , deals, contacts) assume o papel dele. Um agente
-- criado a partir destes templates herdaria uma tool que nao existe mais.
--
-- Substituicao por dominio:
--   Vendas Closer        bitrix24 -> crm_action (cria/atualiza deal no CRM proprio)
--   Pos-Venda CS         bitrix24 -> crm_action
--   Gestor de Pedidos    bitrix24 -> crm_action
--   Contas a Pagar/Rec.  bitrix24 -> crm_action
--
-- Idempotente: casa por name entre os templates publicos e reescreve so a chave
-- `tools`, preservando persona/model/prompt/guardrails de cada um.
--
-- DISTINCT nao e decorativo: um template que ja tivesse `crm_action` ao lado de
-- `bitrix24` ficaria com a tool duplicada, e o orquestrador passaria a chamar o
-- CRM duas vezes por turno.

UPDATE public.agent_templates
SET config = jsonb_set(
      config,
      '{tools}',
      (
        SELECT jsonb_agg(DISTINCT CASE WHEN t = 'bitrix24' THEN 'crm_action' ELSE t END)
        FROM jsonb_array_elements_text(config->'tools') AS t
      ),
      false
    )
WHERE is_public
  AND config->'tools' ? 'bitrix24';

COMMENT ON TABLE public.agent_templates IS
  'Catalogo de 32 arquetipos (docs/AGENTES-A-IMPLEMENTAR.md). Sem dependencia de Bitrix24 desde 20261223213000: a tool de CRM e crm_action, que e o nome do no executavel em agent-workflow-runner (linha 308).';
