-- Etapa 142 (HK-UPSERT-01): a chave logica de tool_policies nunca foi decidida no banco.
--
-- Situacao medida em producao (04/12/2026): tool_policies e tool_integrations
-- tem 0 linhas e o unico indice de tool_policies e a PK (id). O plano recomenda
-- a opcao (a) -- chave (agent_id, tool_integration_id) com NOT NULL -- mas ela
-- exige tool_integrations populada para o store resolver o id pelo nome; com a
-- tabela vazia, toda gravacao seria rejeitada pela FK. Logo vale a opcao (b),
-- prevista no passo 3 do plano: a identidade da ferramenta aqui e o nome, que e
-- o que src/stores/agentBuilderStore.ts ja grava em config.
--
-- PARCIAL de proposito: NOT NULL em (agent_id, config->>'name') e um dos
-- requisitos do ON CONFLICT do PostgREST; o outro e que a inferencia de indice
-- unico parcial funcione no PostgREST self-hosted deste projeto. Isso NAO foi
-- verificado (sem banco descartavel e sem poder aplicar DDL em producao pela
-- PR). O codigo do store ja funciona sem o indice -- procura a linha e escolhe
-- entre UPDATE e INSERT --, entao o indice e defesa contra corrida e contra
-- outro cliente gravando direto; a normalizacao da chave fica pendente e
-- registrada no progresso.
CREATE UNIQUE INDEX IF NOT EXISTS ux_tool_policies_agent_nome
  ON public.tool_policies (agent_id, (config->>'name'))
  WHERE agent_id IS NOT NULL AND config->>'name' IS NOT NULL;

COMMENT ON INDEX public.ux_tool_policies_agent_nome IS
  'Etapa 142: impede duas politicas do mesmo agente para a mesma ferramenta (nome em config).';
