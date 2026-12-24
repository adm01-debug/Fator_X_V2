-- ═══════════════════════════════════════════════════════════════════════
-- UNIQUE para os alvos de `.upsert(..., { onConflict })`.
--
-- O problema, medido em producao (qdlnzopxrlsoljcrcmzv) em 2026-12-23:
-- 25 pares (tabela, colunas do onConflict) existem no codigo; 16 deles NAO
-- tinham nenhum indice unico cobrindo exatamente aquelas colunas. Sem o
-- indice, o PostgREST nao consegue inferir o arbitro do ON CONFLICT: o
-- upsert nao atualiza a linha existente, insere outra. O caso mais grave e
-- `idempotency_keys`, que so tinha a PK em `id` (indexname unico medido:
-- apenas idempotency_keys_pkey) -- ou seja, a tabela que existe para impedir
-- processamento repetido nao impedia nada.
--
-- Duplicatas hoje: ZERO nas 16 tabelas (contagem real por GROUP BY/HAVING,
-- nao estimativa). 15 estao vazias; `user_roles` tem 9 linhas, 0 duplicatas
-- e 0 nulos em (user_id, workspace_id). Por isso os indices entram direto.
--
-- Sem CONCURRENTLY, pelo mesmo motivo de 20261205010000: tabela vazia (ou
-- com 9 linhas) nao segura escrita de ninguem, e CONCURRENTLY nao roda
-- dentro de transacao. Quando essas tabelas tiverem volume, indice novo
-- tera de ser CONCURRENTLY em arquivo proprio.
--
-- Os 9 pares restantes ja tinham cobertura e nao sao tocados aqui:
-- agent_memories_v2, agent_sandbox_configs, consent_records, tool_policies,
-- user_filter_preferences, workspace_secrets, e os tres onConflict:'id'
-- (alert_rules, crm_cadence_steps, crm_deals), servidos pela PK.
-- ═══════════════════════════════════════════════════════════════════════

-- 1. idempotency_keys: a coluna que carrega a chave de idempotencia era
--    nullable e sem unique. A tabela esta vazia (0 linhas, 0 nulos), entao
--    o NOT NULL nao rejeita nada que ja exista.
ALTER TABLE public.idempotency_keys ALTER COLUMN key SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idempotency_keys_key_uidx
  ON public.idempotency_keys (key);

-- 2. Demais alvos de onConflict sem unique correspondente.
--    supabase/functions/_shared/idempotency.ts:164 ja esta coberto acima.

-- src/services/skillsRegistryService.ts:155
CREATE UNIQUE INDEX IF NOT EXISTS agent_installed_skills_agent_skill_uidx
  ON public.agent_installed_skills (agent_id, skill_id);

-- src/services/bitrix24WebhookService.ts:98, crmEventDispatch.ts:142,
-- whatsappWebhookService.ts:104
CREATE UNIQUE INDEX IF NOT EXISTS agent_routing_config_ws_source_event_uidx
  ON public.agent_routing_config (workspace_id, source, event_type);

-- src/services/lgpdGovernanceService.ts:270
CREATE UNIQUE INDEX IF NOT EXISTS data_retention_policies_ws_data_type_uidx
  ON public.data_retention_policies (workspace_id, data_type);

-- src/services/hfConfigService.ts:168
CREATE UNIQUE INDEX IF NOT EXISTS hf_config_workspace_uidx
  ON public.hf_config (workspace_id);

-- supabase/functions/kb-analyze-gaps/index.ts:103
CREATE UNIQUE INDEX IF NOT EXISTS kb_query_gaps_kb_query_uidx
  ON public.kb_query_gaps (knowledge_base_id, query_normalized);

-- src/services/lgpdGovernanceService.ts:308
CREATE UNIQUE INDEX IF NOT EXISTS lgpd_settings_workspace_uidx
  ON public.lgpd_settings (workspace_id);

-- supabase/functions/skill-harvester/index.ts:471
CREATE UNIQUE INDEX IF NOT EXISTS skill_harvest_candidates_content_hash_uidx
  ON public.skill_harvest_candidates (content_hash);

-- src/services/skillHarvestService.ts:376
CREATE UNIQUE INDEX IF NOT EXISTS skill_harvest_checkpoints_user_repo_uidx
  ON public.skill_harvest_checkpoints (user_id, repo_key);

-- src/services/marketplaceService.ts:260
CREATE UNIQUE INDEX IF NOT EXISTS skill_marketplace_meta_skill_uidx
  ON public.skill_marketplace_meta (skill_id);

-- src/services/marketplaceService.ts:202
CREATE UNIQUE INDEX IF NOT EXISTS skill_reviews_skill_reviewer_uidx
  ON public.skill_reviews (skill_id, reviewer_id);

-- supabase/functions/slack-verify-connection/index.ts:109
CREATE UNIQUE INDEX IF NOT EXISTS slack_workspace_config_workspace_uidx
  ON public.slack_workspace_config (workspace_id);

-- src/services/templateSkillLinkService.ts:238 e :918. Indice total (sem
-- WHERE deleted_at IS NULL) de proposito: o servico "ressuscita" a linha
-- removida zerando deleted_at no proprio upsert, entao a linha apagada tem
-- de continuar sendo o alvo do conflito.
CREATE UNIQUE INDEX IF NOT EXISTS template_skill_links_template_skill_uidx
  ON public.template_skill_links (template_id, skill_id);

-- src/lib/researchConfig.ts:114
CREATE UNIQUE INDEX IF NOT EXISTS user_research_configs_user_uidx
  ON public.user_research_configs (user_id);

-- src/services/rbacService.ts:212 e teamsService.ts:198
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_user_workspace_uidx
  ON public.user_roles (user_id, workspace_id);

-- src/pages/BudgetsPage.tsx:173
CREATE UNIQUE INDEX IF NOT EXISTS workspace_budgets_workspace_uidx
  ON public.workspace_budgets (workspace_id);

-- ═══════════════════════════════════════════════════════════════════════
-- Nenhum bloco comentado por duplicata: a medicao de 2026-12-23 achou ZERO
-- duplicata em todos os 16 alvos, entao nada aqui precisa de decisao do dono
-- sobre apagar linha. Se esta migration for aplicada muito depois da medicao,
-- reconte antes:
--   SELECT <colunas>, count(*) FROM public.<tabela> GROUP BY 1.. HAVING count(*)>1;
-- ═══════════════════════════════════════════════════════════════════════
