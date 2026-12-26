# Auditoria front-end — frente 8: camada de dados e bibliotecas

371 arquivos lidos na íntegra (`src/services`, `src/hooks`, `src/stores`, `src/contexts`,
`src/lib`, `src/types`, raiz de `src` e os dois clients do Supabase). Cada lote foi lido do
arquivo de lotes em disco pelo próprio agente — nenhuma lista digitada à mão.

- 245 arquivos da camada de dados: 178 achados brutos → **114 confirmados**.
- 126 arquivos de `lib`/raiz/types/clients: 40 achados brutos → **27 confirmados**.
- Total desta frente: **141 confirmados** (17 P0, 34 P1, 53 P2, 37 P3).
- 46 agentes, 1.965 chamadas de ferramenta, 0 erros.

## O achado que explica o projeto inteiro: a escrita nunca passou pela RLS

Não é um bug isolado, é uma classe. Dezenas de `insert` em `src/services` montam o payload
**sem `workspace_id`** (e muitas vezes sem `user_id`), enquanto a policy de INSERT da tabela
exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))`. A coluna é nullable e
**não tem default**, e na maioria dos casos não há trigger que a preencha. Resultado:
`42501` em **toda** chamada — o recurso nunca gravou uma linha sequer.

**Medido por mim no banco de produção `qdlnzopxrlsoljcrcmzv` (somente leitura), não
herdado dos agentes:**

- 30 das 31 tabelas citadas têm policy de INSERT cujo `WITH CHECK` cita `workspace_id`
  (a exceção é `agents`).
- Em **todas as 31**, `workspace_id` não tem `column_default`.
- **27 das 30** estão vazias em `pg_stat_user_tables`. As três com linha:
  `collections` (2), `document_ingestions` (2), `chat_threads` (1).

Isto é a causa mecânica do que o `ESTADO-ATUAL.md` §2.2 registra como sintoma (210 de 215
tabelas vazias). Não é "o produto é novo e ninguém usou ainda": é que o caminho de escrita
do front é recusado pela RLS desde sempre, e as telas mostram toast verde por cima.

Arquivos onde isso foi confirmado, com a linha do `insert`:

- `src/hooks/use-workflow-persistence.ts:84` — Insert em workflow_steps sem workspace_id/user_id: a RLS recusa SEMPRE, nenhuma etapa de workflow é gravada
- `src/lib/researchConfig.ts:109` — Configuração do Deep Research nunca é gravada: upsert sem workspace_id barrado pela RLS, com toast verde
- `src/services/agentsService.ts:244` — createAgentVersion grava em agent_versions sem workspace_id/user_id: a RLS barra todo salvamento de versão
- `src/services/chatThreadService.ts:125` — Histórico do chat nunca persiste: inserts em chat_threads/chat_messages sem workspace_id
- `src/services/credentialVaultService.ts:103` — Criar credencial no cofre falha sempre: insert sem workspace_id/user_id que a RLS exige
- `src/services/documentIngestionService.ts:152` — Upload de documento no Super Cérebro é barrado pela RLS em 100% das tentativas (insert sem workspace_id)
- `src/services/evaluationsService.ts:144` — createTestCase insere sem workspace_id/user_id: a RLS barra todo caso de teste
- `src/services/replayForkService.ts:68` — Insert em replay_forks com workspace_id null: criar fork falha em 100% das vezes
- `src/services/skillsRegistryService.ts:152` — Instalar skill falha sempre: insert sem workspace_id/user_id que a RLS exige, e FK para tabela vazia
- `src/services/skillsRegistryService.ts:227` — Publicar skill é recusado pela RLS: insert sem created_by e sem workspace_id
- `src/services/templateSkillLinkService.ts:223` — Vínculo manual de skill a template falha sempre: insert sem workspace_id/user_id que a RLS exige
- `src/services/vendorRiskService.ts:217` — uploadVendorDocument insere sem workspace_id/user_id: a RLS barra todo documento de fornecedor
- `src/lib/mcp/mcpRegistry.ts:174` — registerMCPServer insere em mcp_servers sem workspace_id — RLS rejeita toda inserção
- `src/lib/vault/formularioCredencial.ts:76` — Credential Vault não consegue criar credencial: insert sem workspace_id/user_id que a RLS exige
- `src/services/approvalService.ts:38` — Rejeitar workflow mostra toast verde mesmo quando a RLS barra o update
- `src/services/crmScoringService.ts:384` — persistDealScore devolve sucesso sem checar se a RLS deixou gravar — toast verde com score que o banco não guardou
- `src/services/deploymentsService.ts:45` — Criar canal de deploy falha sempre: insert em deploy_connections sem workspace_id/user_id
- `src/services/knowledgeManagementService.ts:174` — createArticle, createThread e createPost gravam sem workspace_id/user_id que o WITH CHECK exige: insert falha sempre
- `src/services/knowledgeService.ts:47` — Excluir coleção/documento mostra "removida" mesmo sem apagar nada, e pode deixar chunks órfãos
- `src/services/postmortemService.ts:143` — "Adicionar ação" no postmortem falha sempre: insert sem workspace_id barrado pela RLS
- `src/services/sbomService.ts:117` — Componentes de SBOM criados pela tela nascem com workspace_id/user_id nulos e a RLS de leitura nunca os devolve
- `src/services/teamsService.ts:208` — setMemberRole grava 'workspace_admin' na coluna que is_workspace_admin() lê esperando 'admin' — promover a admin pela tela revoga o privilégio de admin na RLS
- `src/services/workflowCheckpointService.ts:77` — startExecution insere em workflow_executions sem workspace_id — RLS recusa 100% das vezes
- `src/services/workflowCheckpointService.ts:198` — saveCheckpoint insere em workflow_checkpoints sem workspace_id nem user_id — RLS recusa sempre
- `src/services/workflowsService.ts:172` — saveWorkflow grava sem workspace_id/user_id que a RLS exige — criar workflow falha sempre
- `src/stores/agentBuilderStore.ts:320` — Politica de ferramenta do agente nunca persiste: insert/upsert em tool_policies sem workspace_id/user_id
- `src/stores/agentBuilderStore.ts:365` — Historico de versoes do agente nunca e gravado — insert em agent_versions barrado pela RLS, so com log
- `src/hooks/useAgentWorkflows.ts:104` — "Workflow salvo" sem checar se alguma linha foi atualizada
- `src/services/agentGraphService.ts:61` — createGraph grava created_by mas não user_id: só admin do workspace consegue criar grafo
- `src/services/chaosService.ts:81` — Criar experimento de caos falha para membro não-admin: insert sem user_id
- `src/services/crmService.ts:217` — Inserts do CRM sem user_id: criar negócio/contato/empresa falha para membro não-admin
- `src/services/hfConfigService.ts:164` — Configuracao HuggingFace so grava para admin do workspace — upsert sem user_id
- `src/services/incidentService.ts:72` — Membro não-admin nunca consegue criar playbook de incidente nem experimento de prompt
- `src/services/knowledgeService.ts:37` — Criar coleção não grava user_id/workspace_id que a RLS exige — falha sempre fora do caminho com KB
- `src/services/notesService.ts:91` — notesService.createNote não grava user_id — membro que não é admin do workspace não consegue criar nota (RLS barra)
- `src/services/skillHarvestService.ts:369` — saveHarvestCheckpoint insere sem user_id e sem workspace_id — o INSERT é sempre recusado pela RLS e o erro é engolido
- `src/services/teamsService.ts:105` — removeMember devolve sucesso sem checar linha afetada — toast 'Membro removido' com o membro ainda na lista
- `src/services/toolsService.ts:37` — createToolIntegration insere sem user_id — membro não-admin nunca consegue criar integração
- `src/lib/agentService.ts:281` — Contagem de agentes da barra lateral nao e do workspace exibido
- `src/lib/tracing/tracingExporters.ts:88` — usage_records: insert sem workspace_id/user_id é barrado pela RLS em 100% das chamadas, e o erro nunca é checado
- `src/services/budgetService.ts:195` — upsertBudget insere orçamento sem user_id exigido pela policy
- `src/services/canaryService.ts:219` — promoverVersao reporta sucesso sem checar linhas afetadas no agent_versions
- `src/services/chatThreadService.ts:242` — Limpar conversa e desfazer retry falham em silêncio
- `src/services/cronSchedulerService.ts:248` — createSchedule grava workspace por participação, mas a RLS de cron_schedules exige propriedade do workspace
- `src/services/notesService.ts:120` — deleteNote devolve sucesso sem checar linhas afetadas — toast "Nota excluída" com a nota intacta
- `src/services/syntheticService.ts:361` — Escritas de segurança e de monitoramento sintético omitem user_id: só admin do workspace consegue gravar
- `src/services/templateSkillLinkService.ts:334` — Restauração de vínculos reporta a quantidade enviada, não a quantidade restaurada

A correção certa não é espalhar `workspace_id` por 40 chamadas: é decidir entre (a) um
trigger `BEFORE INSERT` por tabela que preencha `workspace_id`/`user_id` a partir de
`auth.uid()`, (b) um `default` na coluna, ou (c) um wrapper único no client que injete os
dois em todo `insert`. Isso é mudança de arquitetura de dados — decisão do dono.

## P0 — nunca funcionou ou destrói dado

### Regra de alerta nunca grava: insert sem workspace_id e sem user_id e barrado pela RLS em 100% das chamadas

`(sem arquivo)`

**Defeito.** None

**O que o usuário vê.** None

**Evidência.** None

**Refutador.** Confirmei os dois lados. Front: src/services/alertRulesService.ts:91-107 toRow() monta exatamente {id, agent_id, workspace_id: workspaceId, name, description, metric, aggregation, operator, threshold, window_minutes, severity, channels, is_enabled} — sem user_id; :153 `.upsert(toRow(rule, workspaceId), { onConflict: 'id' })`. Chamador: src/pages/AgentAlertsPage.tsx:35 `const workspaceId = null; // local-scoped; could be plugged when workspaces propagate here`, usado em :114 (upsert) e :146 (template). Banco (pg_policies): alert_rules_member_insert WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity=true; nenhum default nem trigger BEFORE INSERT em alert_rules (so alert_rules_set_updated_at, BEFORE UPDATE). Com workspace_id NULL o primeiro termo nunca e TRUE, entao o insert falha sempre, para qualquer papel. `select count(*) from alert_rules` = 0. A tela cai em AgentAlertsPage.tsx:119 'Nao foi possivel salvar a regra'. Nao esta documentado: docs/auditoria-estado-2026-08/05-ui-agentes.md:99,297 diz o oposto (tabela `agent_alert_rules` nao existe, 'localStorage puro') e docs/auditoria-funcionalidades-2026-11/01-agentes-skills.md:64 diz 'regras agora no banco' — ninguem mediu que o insert nao passa. Linha citada correta.

### Insert em workflow_steps sem workspace_id/user_id: a RLS recusa SEMPRE, nenhuma etapa de workflow é gravada

`src/hooks/use-workflow-persistence.ts:84`

**Defeito.** syncSteps monta as linhas de `workflow_steps` apenas com workflow_id, name, role, step_order e config. A policy de INSERT da tabela exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Sem as duas colunas, ambos os lados do AND avaliam NULL -> WITH CHECK falso -> 42501 em toda tentativa. Não há DEFAULT nem trigger BEFORE INSERT que preencha as colunas (verificado no banco oficial). Como a etapa 242 passou a lançar em stepErr, o save nunca conclui bem.

**O que o usuário vê.** Tela: WorkflowsPage (src/pages/WorkflowsPage.tsx:430) -> aba Canvas (src/components/workflows/WorkflowCanvasTab.tsx:56,66). O usuário desenha o fluxo e clica em Salvar (ou o autosave dispara): o desenho vai para workflows.config, mas o insert das etapas é recusado e a tela mostra sempre 'Workflow criado, mas as etapas não foram gravadas. Salve de novo.' / 'Desenho salvo, mas as etapas não foram atualizadas.' — e salvar de novo nunca resolve. Efeito de negócio: o motor executa workflow_steps, então nenhum workflow desenhado no canvas é executável.

**Evidência.** FRONT src/hooks/use-workflow-persistence.ts:84-99 — `const stepsToInsert = nodes.map((node, index) => ({ workflow_id: wfId, name: ..., role: ..., step_order: index, config: {...} }));` seguido de `.from('workflow_steps').insert(stepsToInsert)` (sem workspace_id, sem user_id). BANCO (qdlnzopxrlsoljcrcmzv) policy `workflow_steps_member_insert`, WITH CHECK: `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `information_schema.columns`: workflow_steps.workspace_id e .user_id são nullable e `column_default` NULL; `pg_trigger` sobre workflow_steps: 0 triggers não-internos. `select count(*) from workflow_steps` = 0.

**Correção.** Incluir `workspace_id` (o mesmo resolvido por resolveWorkspaceId na criação, e o do workflow no update) e `user_id: userId` em cada linha de stepsToInsert.

**Refutador.** Conferi os dois lados. FRONT src/hooks/use-workflow-persistence.ts:84-99 — stepsToInsert só traz workflow_id, name, role, step_order, config; o insert é :97-99. BANCO (qdlnzopxrlsoljcrcmzv, via MCP): pg_class.relrowsecurity=true em workflow_steps; pg_policies tem UMA só policy de INSERT, workflow_steps_member_insert, PERMISSIVE, roles {authenticated}, WITH CHECK ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))) — sem as duas colunas o AND avalia NULL e o insert é recusado; information_schema.columns: workspace_id e user_id nullable e column_default NULL; pg_trigger sem gatilho não-interno nas 3 tabelas; count(*) workflow_steps = 0. Consumidor real: src/components/workflows/WorkflowCanvasTab.tsx:56,60-70 (Salvar + autosave de 3s), montado por WorkflowsPage. Como :102 agora lança (etapas 085/086 do docs/qa/04-PLANO.md:7120-7145 já aplicadas), o save termina no toast de erro de :124 / :166. Reforço: o mesmo descuido está em src/services/workflowsService.ts:458-463 (syncWorkflowSteps) — é contrato, não typo. Não encontrei isso documentado: o plano documenta só a propagação do erro (etapas 085/086), não a falta das colunas.

### Configuração do Deep Research nunca é gravada: upsert sem workspace_id barrado pela RLS, com toast verde

`src/lib/researchConfig.ts:109`

**Defeito.** upsertRemoteConfig grava `{ user_id, config }` em user_research_configs sem workspace_id. A policy de INSERT no banco exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND (user_id = auth.uid() OR is_workspace_admin(...))`; com workspace_id NULL o WITH CHECK nunca é verdadeiro, então todo upsert falha com 42501 (vale também para o caminho ON CONFLICT DO UPDATE, que ainda checa o WITH CHECK do INSERT). O erro é engolido: `upsertRemoteConfig` só faz logger.warn+throw, e os dois chamadores (linhas 167-171 e 203-207) capturam e seguem em silêncio.

**O que o usuário vê.** Tela Oracle → painel Deep Research → diálogo "Configurações" (src/components/oracle/ResearchSettingsDialog.tsx, consumido por src/components/oracle/DeepResearchPanel.tsx). O usuário muda profundidade/teto de custo, clica em salvar e recebe o toast verde "Configuração sincronizada" (ResearchSettingsDialog.tsx:81 — o catch de erro da linha 84 nunca dispara porque update() já engoliu). Em outro navegador/máquina a configuração volta ao padrão, sem qualquer aviso. Hoje a tabela tem 0 linhas em produção, o que confirma que nenhum salvamento jamais passou.

**Evidência.** src/lib/researchConfig.ts:110-115 `.from('user_research_configs').upsert([{ user_id: userId, config: cfg ... }], { onConflict: 'user_id' })` — nenhum workspace_id. Banco (MCP FATOR X V2, pg_policy de public.user_research_configs): policy `user_research_configs_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity = true; `select count(*) from public.user_research_configs` = 0. Colunas confirmadas em src/integrations/supabase/types.ts:14502-14512 (config, user_id, workspace_id). Engolimento: src/lib/researchConfig.ts:116-119, 167-171 e 203-207.

**Correção.** Incluir workspace_id (o mesmo usado pelo resto do app, ex.: workspace ativo do usuário) no objeto do upsert e deixar o erro subir até o diálogo, para o toast refletir a falha em vez de "sincronizada".

**Refutador.** Conferi os dois lados. src/lib/researchConfig.ts:110-115 faz `.upsert([{ user_id: userId, config: cfg }], { onConflict: 'user_id' })` — nenhum workspace_id. No banco (MCP FATOR X V2, pg_policy): a única policy de INSERT de public.user_research_configs é `user_research_configs_member_insert`, WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity=true; workspace_id é nullable, sem DEFAULT, e o único trigger da tabela é `update_user_research_configs_updated_at` (não preenche workspace_id). Com workspace_id NULL o primeiro conjunto do WITH CHECK nunca é verdadeiro → 42501 em toda inserção. O índice único `user_research_configs_user_uidx (user_id)` existe, então o onConflict é válido — a falha é de RLS, não de 42P10. Engolimento confirmado: researchConfig.ts:202-208 `catch { // Erro já logado }` dentro de `update`, e src/components/oracle/ResearchSettingsDialog.tsx:78-85 dá `toast.success('Configuração sincronizada')` logo após `await updateSaved(...)` — o catch da linha 84 nunca dispara. Consumidor real: src/components/oracle/DeepResearchPanel.tsx:128 renderiza `<ResearchSettingsDialog />`. count(*) de user_research_configs = 0.

### RPC get_slo_summary em produção é stub de 3 campos e o front faz `data as SLOSummary` sem validar — /slo quebra na renderização

`src/lib/slo/sloService.ts:65`

**Defeito.** `fetchSLOSummary` só checa `error` e devolve `data as SLOSummary`. A função no banco oficial (qdlnzopxrlsoljcrcmzv) devolve apenas `{window_hours, generated_at, note:'SLO tracking stub'}` — sem `total_traces`, `success_rate`, `p50/p95/p99_latency_ms`, `top_agents` nem `timeseries`. A asserção de tipo mente sobre dado não validado e o consumidor desreferencia campos inexistentes. Drift clássico: a migration 20260423115924 define o corpo real (com timeseries/tool_errors), mas o que está aplicado é o stub de 20260401000003/4.

**O que o usuário vê.** Usuário autenticado abre /slo (SLODashboard). `summary` chega truthy mas sem `timeseries`; `src/pages/SLODashboard.tsx:721` executa `summary?.timeseries.map(...)` → TypeError 'Cannot read properties of undefined (reading map)' durante o render, e `:1071` faria `summary.success_rate.toFixed(2)` no mesmo estado. A página inteira cai (error boundary/tela em branco), não cai no estado vazio — `:691` exige `total_traces === 0` e o campo é `undefined`.

**Evidência.** FRONT src/lib/slo/sloService.ts:63-65 `const { data, error } = await client.rpc('get_slo_summary', { p_window_hours: windowHours }); if (error) throw new Error(error.message); return data as SLOSummary;` · CONSUMO src/pages/SLODashboard.tsx:721 `summary?.timeseries.map((p) => ({` e :1071 `value={`${summary.success_rate.toFixed(2)}%`}` · BANCO (MCP FATOR X V2, pg_get_functiondef): `CREATE OR REPLACE FUNCTION public.get_slo_summary(p_window_hours integer DEFAULT 24) ... jsonb_build_object('window_hours', p_window_hours, 'generated_at', NOW(), 'note', 'SLO tracking stub')`; execução real: `{"note": "SLO tracking stub", "generated_at": "2026-12-26T01:54:29", "window_hours": 24}` · MIGRATION não aplicada: supabase/migrations/20260423115924_e275fccc-e6d1-4eda-880a-630f67958f81.sql:1-20 (corpo real, com v_timeseries/v_tool_errors) · Efeito colateral: o comentário de src/lib/slo/failureModes.ts:12-14 afirma que 'o RPC get_slo_summary já devolve tool_errors por bucket, então o filtro é real' — contra o banco atual isso é falso, `countByMode` sempre soma 0.

**Correção.** Validar o retorno da RPC antes de usar (schema zod ou checagem de `timeseries`/`total_traces`) e tratar stub/shape inesperado como indisponibilidade explícita na tela, em vez de `as SLOSummary`; e reaplicar no banco a definição completa de `get_slo_summary` (migration 20260423115924) pelo fluxo de docs/agentes/banco.md. As outras duas RPCs do arquivo (`get_tool_failure_summary`, `get_edge_slo_summary`) estão com corpo real no banco — o problema é só esta.

**Refutador.** Conferi os dois lados. BANCO (MCP FATOR X V2, pg_get_functiondef): a definição viva de public.get_slo_summary é só jsonb_build_object('window_hours',...,'generated_at', NOW(),'note','SLO tracking stub') — sem total_traces/success_rate/timeseries. FRONT src/lib/slo/sloService.ts:63-65 só checa `error` e devolve `data as SLOSummary`. src/pages/SLODashboard.tsx:583-604 faz setSummary(data) sem validar shape; :691 `summary.total_traces === 0` dá false (undefined) e :721 `summary?.timeseries.map(` estoura TypeError no render (o try/catch de :608 não pega erro de render). Corroboração forte: src/hooks/useSLOAlerts.ts:19,46 já tem o guard `temNumerosDeSLO(summary)` exatamente para esse shape — o guard existe no hook e NÃO existe no dashboard. Derrubei duas objeções possíveis: (a) a RPC não está revogada — has_function_privilege('authenticated', ...,'EXECUTE') = true hoje, então o doc docs/auditoria-funcionalidades-2026-11/06-observabilidade-resiliencia.md:39 ('usuário logado recebe permission denied') está desatualizado e não cobre este achado; (b) nenhum catch/QueryErrorState protege, porque a falha é no render. Única imprecisão: a rota é /observability/slo (src/App.tsx:1208), não /slo.

### createAgentVersion grava em agent_versions sem workspace_id/user_id: a RLS barra todo salvamento de versão

`src/services/agentsService.ts:244`

**Defeito.** O insert monta apenas agent_id, version, model, persona, mission, name, config e change_summary. A política de INSERT de `agent_versions` exige workspace_id dentro dos workspaces do usuário E (user_id = auth.uid() OU admin). Com workspace_id nulo, `NULL IN (...)` avalia NULL, o WITH CHECK nunca é TRUE e o PostgREST devolve 42501 em toda chamada. Atinge também restoreAgentVersion, que termina em createAgentVersion (linha 391).

**O que o usuário vê.** Em Agent Versioning / Agent Details, a pessoa clica em "Nova versão" (ou em "Restaurar" uma versão antiga), preenche e salva: aparece o toast vermelho com a mensagem crua da RLS (NewVersionDialog.tsx:122 `onError: (err) => toast.error(err.message ...)`) e nenhuma versão é criada. Nunca é possível versionar um agente pela tela. Medido no banco: `agent_versions` tem 0 linhas.

**Evidência.** FRONT src/services/agentsService.ts:242-255 — `.from('agent_versions').insert({ agent_id: input.agentId, version: nextVersion, model: ..., persona: ..., mission: ..., name: ..., config: ..., change_summary: ... })` (sem workspace_id, sem user_id). BANCO (pg_policies, projeto qdlnzopxrlsoljcrcmzv) — `agent_versions_member_insert` INSERT WITH CHECK: `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema: `agent_versions.workspace_id` e `user_id` sem DEFAULT; pg_trigger: nenhum BEFORE INSERT em agent_versions que preencha os dois campos; `select count(*) from agent_versions` = 0.

**Correção.** Preencher workspace_id (via getWorkspaceId()/resolveWorkspaceIdAtual()) e user_id (auth.getUser()) no insert de createAgentVersion, como createSchedule já faz em cronSchedulerService.ts:248-252.

**Refutador.** Conferi os dois lados. FRONT src/services/agentsService.ts:242-255: `.from('agent_versions').insert({ agent_id, version: nextVersion, model, persona, mission, name, config, change_summary })` — não há workspace_id nem user_id. BANCO (qdlnzopxrlsoljcrcmzv, pg_policies): agent_versions_member_insert, INSERT, with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; é a única policy de INSERT da tabela. pg_class.relrowsecurity = true; information_schema: workspace_id e user_id sem column_default; pg_trigger: só trg/BEFORE UPDATE em outras tabelas, nenhum BEFORE INSERT em agent_versions (consulta de pg_trigger não-interno sobre agent_versions devolveu zero linhas). Com workspace_id nulo, `NULL IN (...)` é NULL e o WITH CHECK nunca é TRUE — falha inclusive para o dono do workspace, não só para membro comum (is_workspace_admin(uid, ws) retorna true para owner, mas o primeiro AND já mata). `select count(*) from agent_versions` = 0. Caminho de UI real: src/components/agents/versioning/NewVersionDialog.tsx:106 chama createAgentVersion e o onError faz `toast.error(err.message ...)`; src/services/agentsService.ts:391 (`return createAgentVersion({...})`) arrasta restoreAgentVersion junto, usado em AgentVersioningPage.tsx:364 e AgentDetailPage.tsx:397.

### Histórico do chat nunca persiste: inserts em chat_threads/chat_messages sem workspace_id

`src/services/chatThreadService.ts:125`

**Defeito.** getOrCreateThread cria a thread só com agent_id e user_id, e appendMessage grava a mensagem sem workspace_id e sem user_id. As duas policies de INSERT exigem workspace_id dentro das workspaces do usuário e user_id = auth.uid() (ou admin) — com workspace_id NULL a checagem é NULL e o insert é recusado para todo mundo. Os dois catches transformam a recusa em `null`.

**O que o usuário vê.** ChatWithAgentPage: ao abrir um agente que ainda não tem thread, getOrCreateThread devolve null (catch da linha 138) → toast 'Não foi possível abrir a conversa' e, como threadId fica null, handleSend bloqueia com 'Conversa ainda carregando, tente novamente' (ChatWithAgentPage.tsx:369-372) — não dá para conversar com o agente. Onde já existe thread, appendMessage devolve null em silêncio (ChatWithAgentPage.tsx:421-439 não avisa) e a conversa some no reload.

**Evidência.** Front: src/services/chatThreadService.ts:123-129 `.from('chat_threads').insert({ agent_id: agentId, user_id: userId })`; 182-199 `.from('chat_messages').insert({ thread_id, parent_id, role, content, model, latency_ms, failed, attachments })` — sem workspace_id/user_id. Banco: `chat_threads_member_insert` e `chat_messages_member_insert` com WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; workspace_id sem DEFAULT e sem trigger BEFORE INSERT (só `trg_chat_threads_updated_at BEFORE UPDATE` e `trg_touch_chat_thread AFTER INSERT OR DELETE`). Estado atual: chat_threads = 1 linha, com workspace_id NULL e message_count 0 (criada em 2026-12-10, quando a policy ainda era outra); chat_messages = 0 linhas.

**Correção.** Enviar workspace_id e user_id nos dois inserts e propagar a falha para a UI em vez de devolver null.

**Refutador.** Front: src/services/chatThreadService.ts:123-125 `.from('chat_threads').insert({ agent_id: agentId, user_id: userId })` e 182-199 insert em chat_messages sem workspace_id/user_id; catches em 138-141 e 205-208 devolvem null. Banco: `chat_threads_member_insert` e `chat_messages_member_insert` com WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; workspace_id nullable e sem DEFAULT nas duas tabelas; nenhum trigger BEFORE INSERT (só `trg_chat_threads_updated_at BEFORE UPDATE` e `trg_touch_chat_thread AFTER INSERT OR DELETE`). Estado medido agora: chat_threads = 1 linha (workspace_id NULL, message_count 0, criada em 2026-12-10), chat_messages = 0 linhas — consistente com 'nenhuma mensagem nunca gravou'. Cadeia na UI conferida: ChatWithAgentPage.tsx:369-372 `if (!threadId) { toast.error('Conversa ainda carregando, tente novamente.'); return; }` e 421-439 ignora `persistedId` nulo sem avisar.

### Criar credencial no cofre falha sempre: insert sem workspace_id/user_id que a RLS exige

`src/services/credentialVaultService.ts:103`

**Defeito.** O insert em `credential_vault` preenche `created_by` mas nao `workspace_id` nem `user_id`. A policy de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com `workspace_id` NULL a expressao nunca e TRUE (NULL IN (...) = NULL), entao o PostgREST devolve 42501 em toda tentativa, inclusive para o dono do workspace. A chave do Vault ja foi criada antes (encryptData, linha 94), entao cada tentativa deixa um segredo orfao no Vault.

**O que o usuário vê.** Na tela Automacao > Cofre de Credenciais (src/components/automation/CredentialVaultPanel.tsx), o usuario preenche nome/tipo/servico e clica em salvar: a chamada sempre estoura com erro de RLS e nenhuma credencial e criada. Medido: `credential_vault` tem 0 linhas em producao.

**Evidência.** src/services/credentialVaultService.ts:103-119 `.insert({ name: input.name, ..., created_by: userId })` — sem workspace_id/user_id. Banco (pg_policies, projeto qdlnzopxrlsoljcrcmzv): policy `credential_vault_member_insert` cmd INSERT with_check `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity = true; colunas `user_id` e `workspace_id` existem e sao nullable sem default; nao ha trigger BEFORE INSERT que as preencha (pg_trigger: nenhum em credential_vault). `select count(*) from credential_vault` = 0.

**Correção.** Resolver o inquilino com getWorkspaceId() e enviar `workspace_id` + `user_id: userId` no insert (mesmo padrao dos outros ~20 chamadores), e so entao criar o segredo no Vault.

**Refutador.** Conferi os dois lados. src/services/credentialVaultService.ts:101-121 — o insert lista name/description/credential_type/service_name/encrypted_data/status/.../created_by: userId, sem workspace_id nem user_id. Banco (qdlnzopxrlsoljcrcmzv): policy credential_vault_member_insert, with_check ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); relrowsecurity=true; credential_vault.workspace_id e user_id nullable e sem default; pg_trigger nao tem nenhum trigger em credential_vault; count(*)=0. Consumidor real: src/components/automation/CredentialVaultPanel.tsx:79 await createCredential(...). Com workspace_id NULL o primeiro termo do AND e NULL, nunca TRUE — recusado inclusive para admin. Uma correcao ao achado: para membro NAO-admin a falha e antes, em encryptData (:94), porque vault_create_credential levanta 42501 'somente administrador de workspace cria segredo' (pg_get_functiondef); logo o segredo orfao no Vault so ocorre com admin de workspace. O defeito em si continua: nao existe caminho em que o insert passe.

### Upload de documento no Super Cérebro é barrado pela RLS em 100% das tentativas (insert sem workspace_id)

`src/services/documentIngestionService.ts:152`

**Defeito.** O insert em `document_ingestions` grava `user_id` mas não grava `workspace_id`. A única policy de INSERT da tabela (`document_ingestions_member_insert`, PERMISSIVE, role `authenticated`) exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com `workspace_id` nulo o `IN` devolve NULL, o WITH CHECK não é verdadeiro e o insert é recusado com 42501. Não há trigger BEFORE INSERT que preencha a coluna (os 3 triggers da tabela são `trg_log_ingestion_event_ins` AFTER INSERT, `trg_log_ingestion_event_upd` AFTER UPDATE e `trg_touch_document_ingestions` BEFORE UPDATE). A policy de UPDATE da mesma tabela aceita explicitamente `workspace_id IS NULL`; a de INSERT não — ou seja, só o caminho de criação quebra.

**O que o usuário vê.** Tela `src/components/super-cerebro/DocumentUploadTab.tsx:81` (Super Cérebro → aba de upload). O usuário arrasta um PDF/DOCX, vê o toast 'Enviando arquivo.pdf…' e logo em seguida 'Falha em arquivo.pdf' com a mensagem crua da RLS. Nenhum documento entra no notebook — o arquivo nem chega ao Storage, porque a row de rastreio é criada antes do upload.

**Evidência.** src/services/documentIngestionService.ts:152-166 — `.from('document_ingestions').insert({ user_id: user.id, collection_id: opts.collectionId, filename: file.name, mime, size_bytes: file.size, status: 'uploading', progress_pct: 5, content_hash: contentHash })` (sem `workspace_id`). Banco: `pg_policies` → document_ingestions_member_insert, with_check = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `pg_class.relrowsecurity = true`; `information_schema.columns` confirma a coluna `workspace_id` em document_ingestions. Dado atual: 2 linhas na tabela, as 2 com `workspace_id IS NULL` (criadas por service_role/policy anterior, não por este caminho).

**Correção.** Resolver o workspace do usuário antes do insert (o repo já tem `resolveWorkspaceId` em `@/hooks/useCurrentWorkspace`, usado em auditLogService.ts:79) e incluir `workspace_id` no payload de `uploadDocument`.

**Refutador.** Abri os dois lados. src/services/documentIngestionService.ts:152-166 insere em `document_ingestions` com user_id/collection_id/filename/mime/size_bytes/status/progress_pct/content_hash — nenhum `workspace_id`. Em produção: `document_ingestions_member_insert` (INSERT, {authenticated}) with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); `workspace_id` é nullable e sem default; os 3 triggers da tabela são trg_log_ingestion_event_ins (AFTER INSERT), trg_log_ingestion_event_upd (AFTER UPDATE) e trg_touch_document_ingestions (BEFORE UPDATE) — nenhum preenche a coluna. Com workspace_id NULL o IN é NULL, o WITH CHECK não é verdadeiro, insert negado até para o dono. `content_hash` existe (information_schema), então a causa é mesmo a RLS e não PGRST204. Consumidor real: DocumentUploadTab.tsx:81 `await uploadDocument(file, ...)`, montado em SuperCerebroPage.tsx:232. Achei também a origem e a datação, que o achado não tem: a policy endurecida veio da migration 20261212190000_rls_escopo_member_insert_update (aplicada, supabase_migrations.schema_migrations), posterior às 2 únicas linhas da tabela (20/11/2026, as duas com workspace_id NULL) — por isso o upload funcionava antes e não funciona agora. Não achei isso documentado: grep por document_ingestions_member_insert e uploadDocument em docs/ e ESTADO-ATUAL.md não devolve nada sobre o insert.

### createEvaluationRun grava dataset_id, coluna que nao existe em evaluation_runs: PGRST204 em toda criacao de avaliacao

`src/services/evaluationsService.ts:97`

**Defeito.** `createEvaluationRun` recebe `dataset_id` e espalha o objeto inteiro no insert. A tabela `evaluation_runs` nao tem a coluna `dataset_id` (nem no banco, nem no types.ts gerado). PostgREST responde PGRST204 ("Could not find the 'dataset_id' column of 'evaluation_runs' in the schema cache") — o proprio repo classifica esse codigo como objeto ausente em `src/lib/postgrestAvailability.ts:22`. O `as never` na linha 97 e o que esconde isso do typecheck: sem ele o TS acusaria, porque o tipo Insert gerado nao tem dataset_id.

**O que o usuário vê.** Tela Avaliacoes > botao "Nova avaliacao" (`src/components/dialogs/CreateEvaluationDialog.tsx`): qualquer submit, com ou sem dataset escolhido, estoura no primeiro passo e cai no catch da linha 139 com toast vermelho trazendo a mensagem crua do PostgREST. Nenhuma avaliacao e criada — nem na fila. O dialogo manda `dataset_id` sempre (string vazia quando nao ha dataset), entao nao ha caminho feliz.

**Evidência.** src/services/evaluationsService.ts:95-99 — `.from('evaluation_runs').insert({ ...run, status: run.status || 'running' } as never)`, com `dataset_id: string` declarado na assinatura (linha 89) | banco: colunas de evaluation_runs = id, agent_id, workspace_id, name, status, test_cases, pass_rate, results, created_at, completed_at, user_id, updated_at, version — sem dataset_id | src/integrations/supabase/types.ts:7072-7086 (bloco Insert de evaluation_runs) tambem nao tem dataset_id | chamador: src/components/dialogs/CreateEvaluationDialog.tsx:84 — `dataset_id: result.data.datasetId ?? ''`

**Correção.** Tirar `dataset_id` do payload do insert (e da assinatura) ou adicionar a coluna por migration. Remover o `as never` da linha 97 para o typecheck voltar a cobrir esse insert.

**Refutador.** Confere. src/services/evaluationsService.ts:95-99 espalha `{ ...run }` (assinatura inclui `dataset_id: string` na linha 89) com `as never` na 97. Banco: information_schema.columns de public.evaluation_runs devolve 13 colunas (id, agent_id, workspace_id, name, status, test_cases, pass_rate, results, created_at, completed_at, user_id, updated_at, version) — sem dataset_id; types.ts:7069-7085 (bloco Insert) tambem nao tem. Unico chamador de producao: src/components/dialogs/CreateEvaluationDialog.tsx:84 `dataset_id: result.data.datasetId ?? ''` — manda sempre, logo nao ha caminho feliz. O codigo PGRST204 esta mesmo classificado como objeto ausente em src/lib/postgrestAvailability.ts:20 (achado cita :22).

### createTestCase insere sem workspace_id/user_id: a RLS barra todo caso de teste

`src/services/evaluationsService.ts:144`

**Defeito.** O insert em `test_cases` manda so dataset_id, input, expected_output e tags. A policy de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Sem workspace_id e sem user_id (nao ha DEFAULT nem trigger que preencha), o WITH CHECK avalia NULL -> falso, e o Postgres devolve 42501 (new row violates row-level security policy) em TODA chamada. Nem o admin escapa: o primeiro conjunto ja e NULL porque workspace_id nunca vai no payload.

**O que o usuário vê.** Tela Avaliacoes (`src/pages/EvaluationsPage.tsx`) > painel Datasets > botao "Novo caso": o usuario preenche input/expected e salva; cai sempre no catch de `EvaluationDatasetsPanel.tsx:105` com toast vermelho. Nenhum caso de teste pode ser criado pela UI — e sem caso de teste nada roda no judge nem no test-runner. Medido: `select count(*) from public.test_cases` = 0 linhas em producao.

**Evidência.** src/services/evaluationsService.ts:144 — `const { data, error } = await supabaseExternal.from('test_cases').insert(tc).select().single();` (tc = { dataset_id, input, expected_output?, tags? }, linhas 137-142) | banco: policy `test_cases_member_insert` WITH CHECK = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `information_schema.columns`: test_cases.workspace_id e test_cases.user_id com column_default NULL; `pg_trigger` em public.test_cases: nenhum trigger (so os internos) | chamador: src/components/evaluations/EvaluationDatasetsPanel.tsx:98-104

**Correção.** Passar `workspace_id` (de `getWorkspaceId()`, como o painel ja faz para o dataset) e `user_id` do `supabase.auth.getUser()` no insert de `createTestCase`.

**Refutador.** Confere. src/services/evaluationsService.ts:144 insere so o objeto `tc` (dataset_id, input, expected_output, tags — assinatura 137-142), sem workspace_id. Banco: pg_policies.with_check de `test_cases_member_insert` = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); pg_class.relrowsecurity=true e ZERO triggers de usuario em public.test_cases; information_schema: test_cases.workspace_id e user_id com column_default NULL. Com workspace_id NULL o primeiro AND vira NULL -> WITH CHECK falha para TODOS, inclusive admin (conferi is_workspace_admin: so cobre o segundo ramo do OR interno). test_cases tem 0 linhas em producao. Chamador real: src/components/evaluations/EvaluationDatasetsPanel.tsx:101-106 com catch/toast.error em 108-111 (o achado cita :105, erro de 3 linhas, nao muda nada).

### createFreezeWindow nunca grava: coluna title e NOT NULL em producao e o insert nao a envia

`src/services/freezeWindowService.ts:60`

**Defeito.** O insert manda `name` (coluna NULLABLE) e nunca `title`, que em producao e NOT NULL, sem default e sem trigger. Todo insert morre com 23502. O `asJson(...)` na linha 63 apaga o tipo Insert do supabase-js, por isso `npx tsc --noEmit` passa: o types.ts gerado ja exige `title: string`.

**O que o usuário vê.** Em /freeze-windows (FreezeWindowsPage.tsx:121) ou /governance (GovernancePage.tsx:161) o usuario preenche nome, periodo e clica em criar a janela de congelamento: toast vermelho, nenhuma janela e criada, nunca. Mesma falha em /change-management via changeManagementService.ts:170 (fora deste lote, mesmo defeito).

**Evidência.** FRONT src/services/freezeWindowService.ts:63-71 `asJson({ workspace_id, name: input.name, reason, starts_at, ends_at, allow_emergency, created_by })` — sem `title`. BANCO information_schema.columns: title | is_nullable=NO | column_default=null; name | is_nullable=YES. pg_trigger para freeze_windows: 0 linhas (nenhum trigger preenche title). TYPES src/integrations/supabase/types.ts:7532 `title: string` (obrigatorio tambem no Insert). A migration 20260418143754_...sql:48 diz `name TEXT NOT NULL` — producao divergiu (drift, ESTADO-ATUAL.md §3) e o codigo seguiu a migration.

**Correção.** Enviar `title: input.name` (e manter `name` se a tela le `w.name`, FreezeWindowsPage.tsx:317). Tirar o `asJson()` do insert para o tipo Insert voltar a ser cobrado pelo tsc.

**Refutador.** Conferi os dois lados. src/services/freezeWindowService.ts:63-71 monta o insert com workspace_id/name/reason/starts_at/ends_at/allow_emergency/created_by — sem `title`. Banco (MCP FATOR X V2, information_schema.columns de public.freeze_windows): title is_nullable=NO, column_default=null; name is_nullable=YES; pg_trigger de freeze_windows devolveu 0 linhas (nenhum trigger preenche title). src/integrations/supabase/types.ts:7537-7550 (bloco Insert) exige `title: string`. O cast sai por src/lib/supabaseExtended.ts:45 `export const asJson = (value: unknown) => value as never;` — por isso o tsc nao pega. Consumidores reais existem: src/pages/FreezeWindowsPage.tsx:121 e src/pages/GovernancePage.tsx:161 chamam createFreezeWindow(workspaceId, {...}). freeze_windows tem 0 linhas hoje, o que e consistente com o insert nunca ter passado.

### Insert em replay_forks com workspace_id null: criar fork falha em 100% das vezes

`src/services/replayForkService.ts:68`

**Defeito.** `create()` grava `workspace_id: input.workspace_id ?? null` e o único chamador nunca passa workspace_id. A única policy de INSERT de replay_forks exige `workspace_id IN get_user_workspace_ids(auth.uid())`; com NULL o WITH CHECK é falso -> 42501. O serviço engole o erro (logger.error) e devolve null.

**O que o usuário vê.** Tela: src/pages/ReplayForkPage.tsx:179 (handleCreateFork). O usuário escolhe uma execução, posiciona o passo, abre 'Criar fork', preenche nome/override/seed e confirma — recebe sempre o toast vermelho 'Falha ao criar fork' (ReplayForkPage.tsx:188-190), sem motivo. O time-travel debugging é inutilizável de ponta a ponta.

**Evidência.** FRONT src/services/replayForkService.ts:66-68 — `.insert({ user_id: user.id, workspace_id: input.workspace_id ?? null, ...})`; chamador src/pages/ReplayForkPage.tsx:179-189 passa name, parent_execution_id, parent_agent_id, fork_step_index, parent_chain_hash, override_input, state_snapshot, deterministic_seed — nenhum workspace_id. BANCO policy `replay_forks_member_insert`, WITH CHECK: `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` (é a única policy de cmd 'a' na tabela); replay_forks.workspace_id nullable, sem default, sem trigger.

**Correção.** Resolver o workspace do usuário (resolveWorkspaceId, como em use-workflow-persistence.ts:137) e enviá-lo no insert; sem workspace, abortar com mensagem clara em vez de tentar o insert.

**Refutador.** src/services/replayForkService.ts:66-78 grava workspace_id: input.workspace_id ?? null; o único chamador, src/pages/ReplayForkPage.tsx:179-186 (handleCreateFork), passa name, parent_execution_id, parent_agent_id, fork_step_index, parent_chain_hash, override_input, state_snapshot, deterministic_seed — nenhum workspace_id. BANCO: replay_forks com RLS ligada e policy única de INSERT replay_forks_member_insert, WITH CHECK ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(...))) — NULL IN (...) é NULL, recusa; coluna nullable, sem default, sem trigger; count(*) replay_forks = 0. O erro é engolido em :81-84 (return null) e a página cai no toast vermelho de :189-191. Página roteada (src/App.tsx:100,978), logo é alcançável.

### Instalar skill falha sempre: insert sem workspace_id/user_id que a RLS exige, e FK para tabela vazia

`src/services/skillsRegistryService.ts:152`

**Defeito.** bulkInstallSkills monta a linha só com agent_id e skill_id. A policy de INSERT de agent_installed_skills exige workspace_id dentro das workspaces do usuário e user_id = auth.uid() (ou admin); com workspace_id NULL o WITH CHECK dá NULL e o insert é recusado (42501) para qualquer usuário, inclusive o dono. Além disso o skill_id vem de skill_registry enquanto a FK exige skill_registry_old, que tem 0 linhas (23503).

**O que o usuário vê.** Qualquer caminho de instalação: SkillsModule.tsx:96 (handleInstall → toast 'Não foi possível adicionar a skill'), SkillsModule.tsx:136 (lote), QuickCreateWizard.tsx:1002 e AgentTemplatesPage.tsx:125. Nenhum agente consegue receber skill nenhuma.

**Evidência.** Front: src/services/skillsRegistryService.ts:152 `const rows = requested.map((skill_id) => ({ agent_id: agentId, skill_id }))` e 153-157 `.upsert(rows, { onConflict: 'agent_id,skill_id', ignoreDuplicates: true })`. Banco: policy `agent_installed_skills_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; colunas workspace_id/user_id nullable, sem DEFAULT, e o único trigger da tabela é `increment_agent_installed_skills_version BEFORE UPDATE`. FK para skill_registry_old (0 linhas); agent_installed_skills tem 0 linhas hoje.

**Correção.** Enviar workspace_id (getWorkspaceId) e user_id (auth.uid()) em cada linha do upsert, e corrigir a FK para skill_registry.

**Refutador.** Front: src/services/skillsRegistryService.ts:152 `const rows = requested.map((skill_id) => ({ agent_id: agentId, skill_id }))` e 153-156 upsert com onConflict 'agent_id,skill_id'. Banco: policy `agent_installed_skills_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema confirma workspace_id/user_id nullable e sem DEFAULT; o único trigger da tabela é `increment_agent_installed_skills_version BEFORE UPDATE` (nada preenche as colunas). Com workspace_id NULL o IN é NULL → recusa para qualquer usuário, admin incluso. Segunda causa também confere: skill_registry=72 linhas, skill_registry_old=0 → qualquer skill_id do catálogo viola a FK (23503). O onConflict é válido (existe UNIQUE INDEX agent_installed_skills_agent_skill_uidx (agent_id, skill_id)), então não é essa a falha. Consumidor real: SkillsModule.tsx:96 cai em `toast.error('Não foi possível adicionar a skill')`. Mesma causa-raiz já documentada para outro call site em docs/auditoria-front-2026-12/03-ULTIMAS-87-PAGINAS.md:162-170. Mantenho crítico: falha em 100% das chamadas e nenhum agente recebe skill.

### Publicar skill é recusado pela RLS: insert sem created_by e sem workspace_id

`src/services/skillsRegistryService.ts:227`

**Defeito.** publishSkill insere em skill_registry sem created_by e sem workspace_id. A policy de INSERT aceita a linha só se workspace_id estiver entre as workspaces do usuário OU created_by = auth.uid(); com os dois NULL o WITH CHECK é NULL e o insert é recusado sempre.

**O que o usuário vê.** SkillComposerPage (src/pages/SkillComposerPage.tsx:112): o usuário preenche a skill, clica em Publicar e sempre recebe 'Erro ao publicar'. O fluxo inteiro do compositor de skills nunca grava nada.

**Evidência.** Front: src/services/skillsRegistryService.ts:226-243 — o objeto do insert tem name/slug/description/version/author/category/tags/skill_config/mcp_server_url/is_verified/is_public, sem created_by nem workspace_id. Banco: policy `skill_registry_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (created_by = auth.uid()))`. As 72 linhas existentes têm created_by e workspace_id nulos (entraram por service_role, pelo harvester), ou seja, nenhuma veio do front.

**Correção.** Preencher created_by com auth.uid() (e workspace_id quando a skill for de workspace) no insert.

**Refutador.** Front: src/services/skillsRegistryService.ts:226-246 — o objeto do insert tem name/slug/description/version/author/category/tags/skill_config/mcp_server_url/is_verified/is_public, sem created_by nem workspace_id. Banco: policy `skill_registry_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (created_by = auth.uid()))` — com os dois NULL o WITH CHECK é NULL e a linha é recusada; nenhum trigger BEFORE INSERT da tabela preenche esses campos (os 3 triggers BEFORE INSERT/UPDATE são de department provenance e meta_collection). Medi: `select count(*) from skill_registry where created_by is null and workspace_id is null` = 72 de 72, coerente com entrada por service_role. Consumidor existe: src/pages/SkillComposerPage.tsx:112 `await publishSkill({...})` com catch em 126-128 mostrando 'Erro ao publicar'.

### Vínculo manual de skill a template falha sempre: insert sem workspace_id/user_id que a RLS exige

`src/services/templateSkillLinkService.ts:223`

**Defeito.** O upsert de `addManualTemplateSkillLink` grava apenas template_id, skill_id, score, reason, is_strong_match, department_match, matched_keywords, origin, deleted_at, deleted_by. A política INSERT de `template_skill_links` exige `workspace_id IN (get_user_workspace_ids(auth.uid())) AND (user_id = auth.uid() OR is_workspace_admin(...))`. As colunas workspace_id e user_id são nullable e NÃO têm default; o único trigger BEFORE INSERT (`template_skill_links_set_actor`) preenche somente created_by/updated_by. Com workspace_id NULL o WITH CHECK nunca é verdadeiro -> 42501 em toda chamada, inclusive para admin de workspace. O mesmo payload incompleto é usado no upsert do rebuild (linha 916).

**O que o usuário vê.** Admin abre a galeria de templates (src/pages/AgentTemplatesPage.tsx -> src/components/agents/TemplateLinkedSkillsPanel.tsx:125), escolhe uma skill e clica em vincular. Sempre recebe o toast de erro 'Não foi possível vincular' (TemplateLinkedSkillsPanel.tsx:132). A curadoria manual inteira (painel de vínculos, feed de curadoria, badges da galeria, reaproveitamento no wizard rápido) nunca teve como funcionar.

**Evidência.** src/services/templateSkillLinkService.ts:223-239 `supabaseExternal.from('template_skill_links').upsert({ template_id, skill_id, score: 1, reason, is_strong_match: true, department_match: false, matched_keywords: [], origin: 'manual', deleted_at: null, deleted_by: null }, { onConflict: 'template_id,skill_id' })` — sem workspace_id e sem user_id. Banco (pg_policies, template_skill_links_member_insert): with_check = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`. information_schema.columns: workspace_id/user_id com column_default NULL, is_nullable YES. pg_get_functiondef(template_skill_links_set_actor): só `NEW.created_by := COALESCE(NEW.created_by, auth.uid()); NEW.updated_by := ...`. `select count(*) from template_skill_links` = 0.

**Correção.** Incluir `workspace_id` (do workspace ativo) e `user_id: auth.uid()` no payload do upsert em addManualTemplateSkillLink e nas linhas montadas por rebuildTemplateSkillLinks (RebuildRow), ou estender o trigger `template_skill_links_set_actor` para preencher os dois em INSERT.

**Refutador.** Conferi os dois lados. src/services/templateSkillLinkService.ts:216-248: o upsert não manda workspace_id nem user_id. pg_policies template_skill_links_member_insert with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))). information_schema.columns: workspace_id/user_id com column_default NULL. pg_get_triggerdef trg_template_skill_links_actor -> template_skill_links_set_actor() só seta created_by/updated_by (li a definição). pg_get_functiondef(is_workspace_admin(uuid,uuid)) retorna EXISTS sobre workspaces.id = _workspace_id / workspace_members.workspace_id = _workspace_id: com NULL dá false. Logo WITH CHECK falha até para admin. relrowsecurity=true. Consumidor real: src/components/agents/TemplateLinkedSkillsPanel.tsx:125 (mutationFn) com toast de erro em :131-134 que ainda culpa permissão. count(*) template_skill_links = 0.

### uploadVendorDocument insere sem workspace_id/user_id: a RLS barra todo documento de fornecedor

`src/services/vendorRiskService.ts:217`

**Defeito.** O insert em `vendor_documents` manda vendor_id, doc_type, title, file_url, valid_until, notes e uploaded_by — mas nao `workspace_id` nem `user_id`, que sao exatamente as duas colunas que a policy de INSERT exige. Sem DEFAULT e sem trigger, o WITH CHECK avalia NULL e o insert falha com 42501 em toda chamada, inclusive para admin de workspace (o conjunto `workspace_id IN (...)` ja e NULL). `uploaded_by` nao substitui `user_id`: a policy le `user_id`.

**O que o usuário vê.** Tela Fornecedores (`src/pages/VendorsPage.tsx`) > abrir um fornecedor > "Registrar documento" (DPA, SOC 2, relatorio de pentest): salvar sempre cai no toast vermelho de `VendorsPage.tsx:966`. Nenhum documento de compliance pode ser anexado pela UI — e essa e a tela que o header anuncia como evidencia de SOC 2 CC9.2 / ISO 27001 A.15. Medido: `select count(*) from public.vendor_documents` = 0 linhas em producao.

**Evidência.** src/services/vendorRiskService.ts:215-227 — `.from('vendor_documents').insert({ vendor_id, doc_type, title, file_url, valid_until, notes, uploaded_by: userId })` | banco: policy `vendor_documents_member_insert` WITH CHECK = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; vendor_documents.workspace_id e user_id com column_default NULL e sem trigger | chamador: src/pages/VendorsPage.tsx:947-966

**Correção.** Incluir `workspace_id` (o fornecedor ja carrega o dele) e `user_id: userId` no insert, ao lado de `uploaded_by`.

**Refutador.** Confere. src/services/vendorRiskService.ts:215-227 insere vendor_id, doc_type, title, file_url, valid_until, notes, uploaded_by — sem workspace_id nem user_id. Banco: `vendor_documents_member_insert` WITH CHECK identico ao de test_cases (exige workspace_id IN get_user_workspace_ids AND (user_id=auth.uid() OR is_workspace_admin)); RLS ligada, 0 triggers, ambas as colunas com default NULL; vendor_documents = 0 linhas. Chamador: src/pages/VendorsPage.tsx:952-958 com catch/toast.error em 965-966. docs/auditoria-estado-2026-08/02-services.md:119 ainda marca esse upload como "OK" — ou seja, nao esta documentado como defeito; a doc e que esta errada.

### Super Cérebro mostra os frames SSE crus na resposta: ninguém decodifica `data: {"token":...}`

`src/types/cerebroCitations.ts:22`

**Defeito.** splitCitationsSentinel é alimentado com o corpo bruto da edge `cerebro-query`, que apenas repassa (pipeThrough) o stream do `llm-gateway`. O gateway reemite SSE: `data: ${JSON.stringify({ token, model, provider })}\n\n` por token. Nenhuma camada do caminho (cerebroService.invokeCerebroQuery → SearchTab → splitCitationsSentinel) separa linhas `data: ` nem extrai `.token`; o texto concatenado vai direto para setSearchResults. O que a função devolve como "texto visível" é, na prática, o protocolo cru.

**O que o usuário vê.** Super Cérebro → aba Busca (src/components/super-cerebro/SearchTab.tsx). O usuário pergunta qualquer coisa (o modo é sempre stream: true, SearchTab.tsx:122) e vê no lugar da resposta uma sequência de linhas `data: {"token":"Olá","model":"claude-sonnet-4.6","provider":"..."}` seguidas de `data: [DONE]`, em vez do texto do modelo.

**Evidência.** Lado do produtor: supabase/functions/llm-gateway/index.ts:1381-1385 `controller.enqueue(encoder.encode(\`data: ${JSON.stringify({ token, model: opt.model, provider: opt.provider })}\n\n\`))` e :1346 `controller.enqueue(encoder.encode('data: [DONE]\n\n'))`. Repasse: supabase/functions/cerebro-query/index.ts:286-292 `resp.body.pipeThrough(new TransformStream({ flush(...) { controller.enqueue(tail); } }))`. Lado do consumidor: src/services/cerebroService.ts:95-99 devolve `resp.body` cru; src/components/super-cerebro/SearchTab.tsx:133-137 `fullText += chunkValue; const { text } = splitCitationsSentinel(fullText); setSearchResults(text);` — grep por `data: `/JSON.parse em SearchTab.tsx não acha nenhum parser de SSE. Minha função: src/types/cerebroCitations.ts:22-24 só corta no sentinela e devolve o resto como texto.

**Correção.** Decodificar o SSE antes de montar o texto: no SearchTab (ou num helper ao lado de splitCitationsSentinel), quebrar por linha, ignorar `data: [DONE]`, dar JSON.parse em cada `data: ` e concatenar apenas `.token`, aplicando o corte do sentinela sobre o texto já decodificado.

**Refutador.** Li os três elos. Produtor: supabase/functions/llm-gateway/index.ts:1380-1385 `controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token, model: opt.model, provider: opt.provider })}\n\n`))` e :1346-1347 enfileira `data: [DONE]\n\n`. Repasse sem decodificar: supabase/functions/cerebro-query/index.ts:280-292 `resp.body.pipeThrough(new TransformStream({ flush(controller) { controller.enqueue(tail); } }))` — e não há ramo por `mode` (grep de `mode|stream` no arquivo: só :103, :107, :276, :280 — caminho único, `mode: 'chat'` não desvia). Consumidor: src/services/cerebroService.ts:97 `return resp.body` cru; src/components/super-cerebro/SearchTab.tsx:126-137 lê o reader, faz `fullText += chunkValue` e `setSearchResults(text)` sem nenhum parser (grep por `data: `/JSON.parse no arquivo só acha o JSON.parse do histórico em localStorage, linha 41); o resultado vai para `<CitedMarkdown text={searchResults} .../>` em SearchTab.tsx:413. src/types/cerebroCitations.ts:22-26 só corta no sentinela. Rota consumida: Super Cérebro → aba Busca, com `stream: true` fixo (SearchTab.tsx:122).

## P1 — alto

### registerMCPServer insere em mcp_servers sem workspace_id — RLS rejeita toda inserção

`src/lib/mcp/mcpRegistry.ts:174`

**Defeito.** O insert monta name/url/transport/status/tools_discovered/error e NÃO manda workspace_id. A única policy da tabela (`ws_mcp_servers_all`, cmd ALL, authenticated) tem with_check `workspace_id IN (SELECT workspaces.id FROM workspaces WHERE workspaces.owner_id = auth.uid())`. Com workspace_id NULL a expressão vale NULL (não TRUE) e o Postgres rejeita com 42501 (`new row violates row-level security policy`). RLS está ligada (pg_class.relrowsecurity = true) e não existe trigger que preencha workspace_id (único trigger não-interno é `update_mcp_servers_updated_at`, BEFORE UPDATE). Logo o cadastro de MCP server falha 100% das vezes; e mesmo que gravasse, o USING da mesma policy esconderia a linha de `listMCPServers`.

**O que o usuário vê.** Tela Settings → painel "MCP Servers" (src/components/settings/MCPServersPanel.tsx:38) e a página /mcp-servers (src/pages/MCPServersPage.tsx:49): o usuário digita nome + URL, clica em adicionar e recebe sempre `Erro: new row violates row-level security policy for table "mcp_servers"`. Nenhum servidor MCP consegue ser registrado — a funcionalidade inteira está morta. Medição de apoio: `select count(*) from mcp_servers` devolve 0 linhas no projeto qdlnzopxrlsoljcrcmzv.

**Evidência.** Front — src/lib/mcp/mcpRegistry.ts:174-186: `await supabaseExternal.from('mcp_servers').insert({ name: server.name, url: server.url, transport: server.transport || 'streamable-http', status, tools_discovered: asJson(...), error: errorMsg })` (sem workspace_id). Banco — policy `ws_mcp_servers_all` with_check: `(workspace_id IN ( SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))`; information_schema.columns mostra `workspace_id uuid is_nullable=YES column_default=null` (sem default).

**Correção.** Resolver o workspace antes do insert (o repo já tem o resolvedor canônico `resolveWorkspaceId`/`resolveWorkspaceIdAtual` em src/hooks/useCurrentWorkspace.ts, usado no mesmo padrão por src/lib/agentExportImport.ts:189) e mandar `workspace_id` no insert, falhando com mensagem clara quando não houver workspace. Atenção: a policy exige workspace do qual o usuário é OWNER, enquanto `resolveWorkspaceId` devolve workspace de MEMBRO — conferir qual dos dois é a regra desejada antes de fechar.

**Refutador.** Confirmado, com a linha corrigida: o arquivo tem 175 linhas, não 174+; o insert está em src/lib/mcp/mcpRegistry.ts:52-61 (`.insert({ name, url, transport, status, tools_discovered, error })`), sem workspace_id. Conferi o outro lado no banco qdlnzopxrlsoljcrcmzv: única policy em public.mcp_servers é `ws_mcp_servers_all`, polcmd='*', permissiva, with_check = `workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = (SELECT auth.uid()))`, relrowsecurity=true; information_schema.columns confirma `workspace_id uuid, is_nullable=YES, column_default=null`; pg_trigger só tem `update_mcp_servers_updated_at` (BEFORE UPDATE) + 2 triggers internos de FK — nada preenche workspace_id. Com workspace_id NULL o with_check não é TRUE → 42501 em toda inserção. `select count(*) from mcp_servers` = 0 linhas (count(workspace_id)=0). Consumidores reais: SettingsPage.tsx:403 (MCPServersPanel) e rota /mcp-servers em App.tsx:45,472 — o toast de erro em MCPServersPanel.tsx:46 e MCPServersPage.tsx:60 aparece sempre. Agrava: MCPServerManager.tsx:51-56 insere pelo mesmo caminho, também sem workspace_id. Baixo de crítico para alto porque o recurso MCP já está documentado como não integrado ponta a ponta (docs/auditoria-estado-2026-08/09-integracoes.md:57 'MORTO_OU_ABANDONADO'; docs/auditoria-funcionalidades-2026-11/04-dados-integracoes.md:150: tools registradas não chegam a nenhum agente), então o impacto é uma tela que nunca grava, não uma perda de operação em produção. A ressalva da correção é pertinente: a policy exige OWNER do workspace, e resolveWorkspaceId devolve workspace de MEMBRO.

### Sanitizador do prompt apaga trechos inteiros entre um "<" solto e o proximo ">"

`src/lib/validations/promptSanitizer.ts:71`

**Defeito.** Quando QUALQUER tag perigosa ou URI `javascript:`/`vbscript:` e detectada, o codigo nao remove so o trecho perigoso: aplica `STRIP_ALL_TAGS_RE = /<[^>]*>|</g` sobre o texto inteiro. `[^>]*` casa quebra de linha, entao tudo que estiver entre um `<` solto (ex.: "margem < 5") e o proximo `>` (ex.: um blockquote markdown `> resumo`) e substituido por um espaco, mesmo que sejam varias linhas de regra do prompt. O aviso devolvido diz apenas "Tags HTML perigosas removidas (seguranca)" — nada indica que linhas de conteudo legitimo sumiram. O gatilho tambem dispara so com `javascript:` em texto puro, sem nenhuma tag HTML.

**O que o usuário vê.** Tela: Criar agente > wizard rapido > passo "Prompt" (src/components/agents/wizard/quickSteps/StepQuickPrompt.tsx). O `handleChange` roda `sanitizePromptInput` sobre o valor INTEIRO do textarea a cada tecla. O operador escreve "Regra A: margem < 5 reprova" e, linhas depois, "Regra C: encerre com resumo > 3 linhas"; no instante em que ele termina de digitar a palavra `javascript:` (ou cola um exemplo com `<script>`), o bloco entre o `<` e o `>` desaparece do textarea. Reproduzido com o regex real: entrada `<script>x</script>\nRegra A: margem < 5 reprova.\nRegra B: nunca prometa prazo.\nRegra C: encerre com resumo > 3 linhas.\nRegra D: escalone para humano.` devolve ` x \nRegra A: margem   3 linhas.\nRegra D: escalone para humano.` — Regra B e metade de A e C perdidas, com toast falando so de HTML.

**Evidência.** src/lib/validations/promptSanitizer.ts:25 `const STRIP_ALL_TAGS_RE = /<[^>]*>|</g;` e :71 `clean = clean.replace(STRIP_ALL_TAGS_RE, ' ').replace(JS_URI_RE, 'bloqueado:');` — gatilho em :67 `const removedTags = (tagMatches?.length ?? 0) + (jsUriMatches?.length ?? 0);` (soma URI ao contador de tags). Consumo: src/components/agents/wizard/quickSteps/StepQuickPrompt.tsx:270 `const result = sanitizePromptInput(raw, PROMPT_LIMITS.MAX_TOTAL);` dentro de `handleChange` (:267) e :272 `if (result.removedTags > 0) toast.warning('Conteudo removido por seguranca', { description: 'Tags HTML perigosas foram filtradas do prompt.' })`, seguido de :276 `handleManualEdit(result.clean)`.

**Correção.** Remover apenas o que casa `DANGEROUS_TAGS_RE` (e neutralizar `JS_URI_RE`), sem o passe global `STRIP_ALL_TAGS_RE`; se o passe amplo for mesmo necessario contra tag malformada, restringi-lo a `/<\/?\s*[a-zA-Z][^>\n]*>?/g` (sem atravessar `\n`) e reportar no warning quantos caracteres de conteudo foram descartados.

**Refutador.** Conferi os dois lados e rodei o regex real. promptSanitizer.ts:25 `const STRIP_ALL_TAGS_RE = /<[^>]*>|</g;` e :71 `clean = clean.replace(STRIP_ALL_TAGS_RE, ' ').replace(JS_URI_RE, 'bloqueado:');`, disparados por :67-68 que SOMA `jsUriMatches` ao contador de tags — ou seja, `javascript:` em texto puro, sem nenhuma tag, ja aciona o passe global. `[^>]` inclui `\n`. Executei em node: entrada `<script>x</script>\nRegra A: margem < 5 reprova.\nRegra B: nunca prometa prazo.\nRegra C: encerre com resumo > 3 linhas.\nRegra D: ...` devolve `" x \nRegra A: margem   3 linhas.\nRegra D: ..."` — Regra B inteira e metade de A e C sumiram; e sem tag nenhuma (`...margem < 5...resumo > 3...use javascript: nada`) devolve `"Regra A: margem   3 linhas. use bloqueado: nada"`. Consumidor confere: StepQuickPrompt.tsx:267-276 roda `sanitizePromptInput(raw, PROMPT_LIMITS.MAX_TOTAL)` dentro de `handleChange` (valor INTEIRO do textarea, a cada tecla) e so avisa `'Tags HTML perigosas foram filtradas do prompt.'` antes de `handleManualEdit(result.clean)`; `handlePaste` (:278+) usa o mesmo caminho. Nao ha tratamento noutro ponto: src/test/sanitizacao-tags-e-esquemas.test.ts:11-35 so testa `not.toContain('<')`, nenhum caso multi-linha. docs/qa/07-AUDITORIA-DESCARTADO.md:110 registra o `STRIP_ALL_TAGS_RE` como a versao de seguranca mais nova da main, mas nada sobre a perda de conteudo legitimo — logo nao e 'descartado de proposito'.

### Credential Vault não consegue criar credencial: insert sem workspace_id/user_id que a RLS exige

`src/lib/vault/formularioCredencial.ts:76`

**Defeito.** paraCriacao monta o payload de criação sem workspace_id nem user_id, e createCredential também não os preenche (só `created_by`). A policy de INSERT de credential_vault exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND ((user_id = auth.uid()) OR is_workspace_admin(...))` — com os dois NULL o insert é recusado em 100% das tentativas (42501).

**O que o usuário vê.** Automation Center → painel Credential Vault (src/components/automation/CredentialVaultPanel.tsx): o usuário escolhe um template, preenche a chave e clica em salvar; o painel mostra o toast vermelho "Falha ao armazenar credencial" com a mensagem crua de violação de RLS, e nenhuma credencial é criada — o recurso inteiro (criar/rotacionar/revogar) nunca sai do zero. Produção: credential_vault com 0 linhas.

**Evidência.** src/lib/vault/formularioCredencial.ts:76-87 `paraCriacao` devolve apenas { name, description, credential_type, service_name, data, expires_at, rotation_interval_days }. src/services/credentialVaultService.ts:99-118 `.from('credential_vault').insert({ ... created_by: userId })` — sem workspace_id e sem user_id. Chamada: src/components/automation/CredentialVaultPanel.tsx:79 `await createCredential(paraCriacao(rascunho))`. Banco (MCP FATOR X V2): policy `credential_vault_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; colunas created_by, user_id, workspace_id existem; relrowsecurity = true; count = 0.

**Correção.** Acrescentar workspace_id (workspace ativo) e user_id (auth.uid()) ao payload — em paraCriacao, se o rascunho passar a carregá-los, ou em createCredential antes do insert.

**Refutador.** Conferi os dois lados. src/services/credentialVaultService.ts:101-118 `.from('credential_vault').insert({ ... created_by: userId })` — sem workspace_id e sem user_id; src/lib/vault/formularioCredencial.ts:76-87 `paraCriacao` também não os carrega. Banco: policy `credential_vault_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity=true; workspace_id e user_id nullable, sem DEFAULT; zero triggers de usuário na tabela → com ambos NULL o WITH CHECK falha sempre (42501). count(*) = 0. Consumidor real: src/components/automation/CredentialVaultPanel.tsx:79 `await createCredential(paraCriacao(rascunho))`, com `toast.error('Falha ao armazenar credencial', { description: e.message })` em :84-86; o painel é montado em src/pages/AutomationCenterPage.tsx:129. Ressalva: a causa raiz está em credentialVaultService.ts:101-118, não na linha citada (formularioCredencial.ts:76) — o arquivo do lote é só o montador do payload.

### Falha na leitura de métricas diárias vira KPI zerado sem aviso de erro

`src/services/agentDailyMetricsService.ts:44`

**Defeito.** `fetchAgentDailyMetrics` converte qualquer falha (erro do PostgREST na linha 44-47 ou exceção na 73-76) em `[]`. Como a função nunca rejeita, o `isError` do React Query nunca fica verdadeiro — o ramo de erro das telas é inalcançável e o estado de falha é indistinguível de 'ainda não há dados'. O erro da segunda consulta (nomes de agentes, linha 53-56) é descartado na desestruturação, então todo agente vira 'Agente desconhecido'.

**O que o usuário vê.** No FinOps/Cost Optimizer (src/pages/CostOptimizerPage.tsx), uma falha de RLS ou rede na view `agent_daily_metrics` faz 'Custo por agente' aparecer vazio e `totalAgentCost` como US$ 0,00; a faixa de erro da página nem consulta essa query (linha 142 só olha spend/budget/alerts). Em src/pages/AgentMetricsPage.tsx o ramo `isError` da linha 185 nunca dispara e a tela cai no vazio da linha 187 ('sem dados'). O dono lê custo zero como medição real.

**Evidência.** src/services/agentDailyMetricsService.ts:44-47 `if (error) { logger.error('fetchAgentDailyMetrics failed', ...); return []; }` e :73-76 `catch (e) { logger.error('fetchAgentDailyMetrics crashed', ...); return []; }`; :53 `const { data: agents } = await supabaseExternal.from('agents').select('id, name').in('id', ids);` (erro ignorado). src/pages/CostOptimizerPage.tsx:142 `const hasError = spendQuery.isError || budgetQuery.isError || alertsQuery.isError;` — sem agentsQuery. src/pages/AgentMetricsPage.tsx:82,185,187. A view existe com todas as colunas consultadas (information_schema.columns em agent_daily_metrics: agent_id, day, executions, errors, avg_latency_ms, p95_latency_ms, total_tokens, total_cost_usd).

**Correção.** Relançar o erro (ou devolver `{ rows, error }`) em vez de `[]`, e incluir `agentsQuery.isError` em `hasError` no CostOptimizerPage.

**Refutador.** Li o arquivo inteiro (77 linhas). src/services/agentDailyMetricsService.ts:43-46 `if (error) { logger.error(...); return []; }` e :73-76 `catch { ... return []; }` — a função nunca rejeita, então isError do React Query nunca fica true. :52-55 `const { data: agents } = await supabaseExternal.from('agents')...` descarta o erro, caindo em 'Agente desconhecido' (:69). src/hooks/useAgentDailyMetrics.ts não acrescenta throw nenhum, só repassa a queryFn — logo o ramo isError de src/pages/AgentMetricsPage.tsx:185 é inalcançável e a tela cai no vazio de :187. src/pages/CostOptimizerPage.tsx:142 `const hasError = spendQuery.isError || budgetQuery.isError || alertsQuery.isError;` — agentsQuery (declarada em :78-80) fica de fora, embora apareça em loading (:141) e refreshAll (:154). A view existe com todas as colunas consultadas (information_schema.columns em agent_daily_metrics).

### Handoff entre agentes falha sempre: execution_id nulo em coluna NOT NULL e status 'accepted' fora do CHECK

`src/services/agentHandoffService.ts:66`

**Defeito.** Dois defeitos no mesmo fluxo. (1) `initiateHandoff` grava `execution_id: request.executionId ?? null`, mas a coluna e NOT NULL em producao — toda chamada sem contexto de execucao morre com 23502 (e a policy FOR ALL tambem reprova, porque o EXISTS depende do execution_id). (2) `acceptHandoff` grava status 'accepted', valor que nao esta no CHECK da coluna — 23514 em toda chamada.

**O que o usuário vê.** No Agent Builder, aba Agent Handoff (HandoffPanel): escolher o agente de destino e clicar em iniciar handoff da erro em 100% das vezes (o painel nao passa executionId, HandoffPanel.tsx:54-59). E nenhum handoff pendente pode ser aceito — o botao Aceitar sempre cai no toast 'Erro ao processar handoff'. A funcionalidade inteira esta morta.

**Evidência.** FRONT src/services/agentHandoffService.ts:70 `execution_id: request.executionId ?? null` e :90-92 `.update({ status: 'accepted' as const })`. BANCO information_schema.columns workflow_handoffs: execution_id | is_nullable=NO; pg_get_constraintdef(workflow_handoffs_status_check): `CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text, 'rejected'::text])))` — 'accepted' nao existe. CHAMADA src/components/agent-builder/HandoffPanel.tsx:54 `await initiateHandoff({ sourceAgentId, targetAgentId, reason, context: {...} })` (sem executionId) e :72 `if (action === 'accept') await acceptHandoff(id)`.

**Correção.** Decidir o modelo: ou handoff exige execucao (entao o painel manda executionId e a funcao recusa antes de ir ao banco), ou execution_id vira nullable e a policy passa a usar workspace_id/user_id. Para 'accepted', ou a migration acrescenta o valor ao CHECK, ou o servico usa um dos quatro estados existentes. DDL em producao: etapa do dono.

**Refutador.** Os dois defeitos conferem. Front: agentHandoffService.ts:70 `execution_id: request.executionId ?? null` e :90-92 `.update({ status: 'accepted' as const })`. Banco: information_schema.columns workflow_handoffs -> execution_id is_nullable=NO, e pg_get_constraintdef(workflow_handoffs_status_check) = `CHECK ((status = ANY (ARRAY['pending','completed','failed','rejected'])))` — 'accepted' nao existe. Chamada confirmada em src/components/agent-builder/HandoffPanel.tsx:54-59 (sem executionId) e :72 (`if (action === 'accept') await acceptHandoff(id)`), com `toast.error('Erro ao processar handoff')` no catch. Uma correcao no raciocinio do achado: a policy de workflow_handoffs nao e um EXISTS sobre execution_id; sao quatro policies por comando, e a de INSERT tem with_check `(workspace_id IN get_user_workspace_ids(auth.uid())) AND (user_id = auth.uid() OR is_workspace_admin(...))` — o insert tambem omite workspace_id e user_id, entao falharia na RLS mesmo com execution_id preenchido. Conclusao do achado intacta; workflow_handoffs tem 0 linhas.

### Simulador de prompt embute skill_registry pela FK errada e quebra em toda carga

`src/services/agentPromptSimulationService.ts:80`

**Defeito.** O embed `skill_registry:skill_id (id, name, description, category)` aponta o alvo pela coluna de FK `skill_id`, e a única FK de `agent_installed_skills` referencia `skill_registry_old`, não `skill_registry`. `skill_registry_old` não tem as colunas `description` nem `category` — o PostgREST responde 400 (42703, coluna inexistente) antes de ler qualquer linha. O service não absorve: linhas 89-92 fazem `throw new Error(skillsRes.error.message)`.

**O que o usuário vê.** O usuário abre o simulador de prompt (src/components/skills/SkillPromptSimulator.tsx:78-80 `queryFn: () => fetchAgentPromptContext(agentId)`), escolhe um agente qualquer e, em vez do prompt compilado, vê o bloco de erro da linha 280-282 ("Não foi possível carregar o agente: ..."). Acontece para todo agente, mesmo sem skill instalada.

**Evidência.** Front — src/services/agentPromptSimulationService.ts:79-82: `.from('agent_installed_skills').select('skill_registry:skill_id (id, name, description, category)').eq('agent_id', agentId)`; :89-92 `if (skillsRes.error) { ...; throw new Error(skillsRes.error.message); }`. Banco (leitura hoje) — pg_constraint contype='f' em `agent_installed_skills`: única FK `agent_installed_skills_skill_id_fkey (skill_id) → skill_registry_old`; information_schema.columns de `skill_registry_old` = id, agent_id, workspace_id, user_id, created_at, updated_at, version, install_count, department_source, success_rate, total_runs, is_public, confidence, is_verified, is_meta_collection, name, slug, author, department, department_confidence, source_repo (sem `description`, sem `category`); `skill_registry` e `skill_registry_old` são duas tabelas base distintas (pg_class relkind='r', 33 e 21 colunas) e `skill_registry_old` tem 0 linhas contra 72 em `skill_registry`. Mesmo contrato nos tipos gerados: src/integrations/supabase/types.ts:618-621 `referencedRelation: "skill_registry_old"`.

**Correção.** Ler as skills em duas etapas (ids de `agent_installed_skills`, depois `skill_registry` por `.in('id', ids)`) ou criar a FK `agent_installed_skills.skill_id → skill_registry(id)` e trocar o embed para `skill_registry(...)` — o mesmo vale para `supabase/functions/_shared/skills.ts:98`, que tem o select idêntico e engole o erro devolvendo `[]`.

**Refutador.** src/services/agentPromptSimulationService.ts:80 `.select('skill_registry:skill_id (id, name, description, category)')` e :89-92 `throw new Error(skillsRes.error.message)` — batem com o citado. Outro lado conferido nos dois lugares: src/integrations/supabase/types.ts:616-621 Relationships de `agent_installed_skills` tem uma única entrada, `agent_installed_skills_skill_id_fkey` → `referencedRelation: "skill_registry_old"`; pg_constraint contype='f' em produção confirma a mesma FK única. Colunas de skill_registry_old (information_schema): id, agent_id, workspace_id, user_id, created_at, updated_at, version, install_count, department_source, success_rate, total_runs, is_public, confidence, is_verified, is_meta_collection, name, slug, author, department, department_confidence, source_repo — sem `description` e sem `category`. O hint `skill_id` resolve para skill_registry_old (42703) ou não resolve (PGRST200): nos dois casos falha antes de ler linha, independente de a tabela ter 0 linhas (contei 0). Consumidor existe e a tela é roteada: SkillPromptSimulator.tsx:80 `queryFn: () => fetchAgentPromptContext(agentId)`, bloco de erro em :280-283, montado em SkillLibraryPage.tsx:108 (App.tsx:831). Não documentado (grep `skill_registry:skill_id` em docs/ = 0).

### Rejeitar workflow mostra toast verde mesmo quando a RLS barra o update

`src/services/approvalService.ts:38`

**Defeito.** `rejectWorkflowRun` faz UPDATE em `workflow_runs` e só verifica `error`. A política UPDATE é `USING (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`: quando o run não pertence ao aprovador e ele não é admin do workspace, o PostgREST devolve 204 sem erro e 0 linhas afetadas. A função retorna normalmente e a tela anuncia a rejeição.

**O que o usuário vê.** Aprovador abre a fila de aprovações (src/pages/ApprovalQueuePage.tsx) ou o painel em Deployments, clica em Rejeitar e vê 'Workflow rejeitado'. O run continua com status `awaiting_approval` e reaparece na fila no próximo refresh — ou pior, segue retomável por quem aprovar depois. A decisão de governança registrada na tela não existe no banco.

**Evidência.** src/services/approvalService.ts:38-47 `.from('workflow_runs').update({ status: 'failed', error: ..., completed_at: ... }).eq('id', runId); if (error) throw error;` — sem `.select()` nem checagem de linhas. src/pages/ApprovalQueuePage.tsx:49-50 `await rejectWorkflowRun(runId, feedback); toast.success('Workflow rejeitado');` e src/components/deployments/ApprovalQueuePanel.tsx:62-63 `await rejectWorkflowRun(...); toast.success('Rejeitado');`. Banco (pg_policies): workflow_runs_member_update, cmd UPDATE, qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** Encadear `.select('id').single()` (ou `{ count: 'exact' }`) no update e lançar erro explícito quando nenhuma linha for afetada, para o toast refletir o que o banco aceitou.

**Refutador.** src/services/approvalService.ts:36-47: `.update({...}).eq('id', runId)` e só `if (error) throw error` — sem .select() e sem contagem de linhas. Assimetria de política conferida em pg_policies: workflow_runs_member_select qual = (workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid()) enquanto workflow_runs_member_update qual = (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)) — membro não-admin VÊ runs do workspace que não pode atualizar, então o cenário é alcançável. Consumidores confirmados com toast incondicional: src/pages/ApprovalQueuePage.tsx:48-49 ('Workflow rejeitado') e src/components/deployments/ApprovalQueuePanel.tsx:61-62 ('Rejeitado').

### getAssetSummary trata RPC set-returning como objeto: os 4 KPIs de /ativos sao sempre 0

`src/services/assetInventoryService.ts:41`

**Defeito.** `get_asset_summary` retorna TABLE(...), entao o PostgREST devolve um ARRAY de uma linha, com as chaves total_assets / no_owner / no_audit_90d / warranty_expiring_30d. O servico faz `data as unknown as AssetSummary`, uma interface que espera objeto com total / active / audit_overdue / warranty_expiring / by_type. Duas camadas de mentira: e array, e os nomes nao batem.

**O que o usuário vê.** Em /ativos (AssetInventoryPage) o usuario cadastra ativos e a faixa de KPIs no topo continua mostrando Total de ativos 0, Sem responsavel 0, Auditoria vencida 0, Garantia a vencer 0 — para sempre, mesmo com a tabela abaixo cheia. Os alertas (variant warn, pulse) nunca disparam, entao ativo sem dono e auditoria vencida nunca sao sinalizados.

**Evidência.** FRONT src/services/assetInventoryService.ts:41-43 `const { data, error } = await supabaseExternal.rpc("get_asset_summary", ...); return data as unknown as AssetSummary;` e a interface em 19-28 (`total`, `audit_overdue`, `warranty_expiring`, `by_type`). BANCO pg_get_function_result: `TABLE(total_assets bigint, no_owner bigint, no_audit_90d bigint, warranty_expiring_30d bigint)`. CONSUMO src/pages/AssetInventoryPage.tsx:465 `value={summary?.total ?? 0}`, :474 `summary?.audit_overdue ?? 0`, :481 `summary?.warranty_expiring ?? 0` — em um array, todos sao undefined e caem no `?? 0`.

**Correção.** Tipar o retorno como linha unica e mapear os nomes reais: pegar `data?.[0]` (ou `.single()`) e ler total_assets / no_owner / no_audit_90d / warranty_expiring_30d. `active` e os `by_*` nao existem na RPC: ou somem da interface ou saem de um count separado.

**Refutador.** src/services/assetInventoryService.ts:41-43 `rpc("get_asset_summary", ...)` e `return data as unknown as AssetSummary`, com a interface em :19-28 (total/active/audit_overdue/warranty_expiring/by_type). O outro lado confirma: src/integrations/supabase/types.ts:17174-17182 `get_asset_summary ... Returns: { no_audit_90d, no_owner, total_assets, warranty_expiring_30d }[]` — array, e com nomes diferentes. Consumo conferido: src/pages/AssetInventoryPage.tsx:465 `summary?.total ?? 0`, :474 `summary?.audit_overdue ?? 0`, :481 `summary?.warranty_expiring ?? 0` — num array todos sao undefined. Rebaixei de critico para alto por medicao, nao por codigo: assets tem 0 linhas hoje (MCP), entao os zeros ainda nao mentem; o defeito aparece no primeiro ativo cadastrado.

### getBcpSummary: nenhum dos 5 campos lidos pela tela existe no retorno da RPC — painel de continuidade de negócio todo em zero

`src/services/bcpService.ts:297`

**Defeito.** `get_bcp_summary` também é set-returning e devolve TABLE(total_active, tier1, tests_overdue, breaches_rto, degraded). O service devolve o array cru como `BcpSummary`, cuja interface declara total, tier_1..tier_4, down, degraded, tests_overdue, never_tested, rto_breaches. Nem o formato (array vs objeto) nem os nomes batem.

**O que o usuário vê.** Tela: `src/pages/BCPPage.tsx`. Os 5 StatCards (`Sistemas`, `Tier 1`, `Testes em atraso`, `Violações de RTO`, `Fora do ar + degradado`) mostram sempre 0 mesmo com sistemas tier_1 fora do ar e testes vencidos, e os realces condicionais (`highlight`) nunca acendem — a tela afirma que está tudo em dia.

**Evidência.** src/services/bcpService.ts:298-302 `const { data, error } = await supabaseExternal.rpc('get_bcp_summary', { p_workspace_id: workspaceId }); ... return (data ?? {}) as unknown as BcpSummary;` | banco: `TABLE(total_active bigint, tier1 bigint, tests_overdue bigint, breaches_rto bigint, degraded bigint)`, proretset=true | interface em src/services/bcpService.ts:263-274 | consumo em src/pages/BCPPage.tsx:437 `value={summary?.total ?? 0}`, :443 `summary?.tier_1`, :456 `summary?.rto_breaches`, :463 `(summary?.down ?? 0) + (summary?.degraded ?? 0)`

**Correção.** Desembrulhar a linha e mapear nome a nome (total_active→total, tier1→tier_1, breaches_rto→rto_breaches); `down`, `never_tested` e tier_2..4 não existem na RPC — ou some da tela, ou entram na função.

**Refutador.** Defeito real, LINHAS ERRADAS: src/services/bcpService.ts tem 225 linhas (HEAD e working tree iguais, `git status` limpo); não existe :297 nem :263-274. O código está em :86-91 (`rpc('get_bcp_summary')` + `return (data ?? {}) as unknown as BcpSummary`) e a interface em :52-63. Banco: proretset=true, `TABLE(total_active, tier1, tests_overdue, breaches_rto, degraded)`; executei `select * from get_bcp_summary(...)` → 1 linha com esses nomes. Nenhum dos campos lidos em src/pages/BCPPage.tsx:437/443/449/456/463 (total, tier_1, tests_overdue, rto_breaches, down, degraded) casa com o retorno via array. Rebaixei para alto: business_systems=0 e bcp_test_runs=0 hoje, então os zeros ainda não mentem.

### Os 4 KPIs da Gestão de Mudanças ficam zerados: get_change_summary devolve array com outros nomes de campo

`src/services/changeManagementService.ts:162`

**Defeito.** A RPC `get_change_summary` é set-returning (`proretset = true`, `RETURNS TABLE(pending_approval, scheduled_7d, active_freezes, success_rate_30d)`), então o PostgREST devolve um ARRAY de linhas. O serviço faz `return data as unknown as ChangeSummary`, asserção de tipo sobre dado não validado: o objeto nunca existe e, mesmo que existisse, os nomes não batem (pending_approval ≠ pending, active_freezes ≠ in_freeze) e `total_30d`/`completed_30d` não são devolvidos pela função.

**O que o usuário vê.** Página Gestão de Mudanças (src/pages/ChangeManagementPage.tsx:142 → cards nas linhas 480-499). Os quatro cartões — Pendentes de aprovação, Agendadas 7d, Em freeze, Taxa de sucesso 30d — exibem sempre 0 e "0%", porque `summary?.pending` é undefined e cai no `?? 0`. Nenhum erro aparece: a RPC responde 200.

**Evidência.** Front — src/services/changeManagementService.ts:163-167: `const { data, error } = await supabaseExternal.rpc('get_change_summary', { p_workspace_id: workspaceId }); if (error) throw error; return data as unknown as ChangeSummary;` e a interface em :68-75 (`pending`, `in_freeze`, `total_30d`, `completed_30d`) | Banco: `pg_get_function_result` → `TABLE(pending_approval bigint, scheduled_7d bigint, active_freezes bigint, success_rate_30d numeric)`, `proretset = true` | Consumo — src/pages/ChangeManagementPage.tsx:480 `value={summary?.pending ?? 0}`, :492 `value={summary?.in_freeze ?? 0}`.

**Correção.** Ler a primeira linha do array e mapear os nomes reais: `const row = (data as unknown as Array<Record<string, number>>)?.[0]`, então `pending: Number(row?.pending_approval ?? 0)`, `in_freeze: Number(row?.active_freezes ?? 0)`, e remover `total_30d`/`completed_30d` da interface (ou calcular em outra fonte).

**Refutador.** Conferi os dois lados e o consumidor. Banco: `pg_get_function_result` de public.get_change_summary → `TABLE(pending_approval bigint, scheduled_7d bigint, active_freezes bigint, success_rate_30d numeric)` com `proretset = true` e args `p_workspace_id uuid` — set-returning, PostgREST devolve array. Front: src/services/changeManagementService.ts:163-167 `const { data, error } = await supabaseExternal.rpc('get_change_summary', { p_workspace_id: workspaceId }); if (error) throw error; return data as unknown as ChangeSummary;` — asserção sobre array, e a interface :68-75 declara `pending`, `in_freeze`, `total_30d`, `completed_30d`, nomes que a função não devolve (`total_30d`/`completed_30d` não existem em lugar nenhum do retorno). Consumo: src/pages/ChangeManagementPage.tsx:142 `getChangeSummary(workspaceId)`, :480 `value={summary?.pending ?? 0}`, :486 `summary?.scheduled_7d ?? 0`, :492/:494 `summary?.in_freeze ?? 0`, :499 `` `${summary?.success_rate_30d ?? 0}%` ``. Só `scheduled_7d` tem nome coincidente, e mesmo esse é undefined porque `data` é array. A RPC responde 200, então o catch de :149 não dispara: quatro cartões em 0/'0%' sem erro. Não encontrei nos docs: docs/auditoria-estado-2026-08/02-services.md:102 e docs/qa/01-INVENTARIO.md:2456 só registram que a RPC 'existe'; nenhuma menção a `getChangeSummary` como defeito.

### Criar janela de freeze falha sempre: coluna title é NOT NULL e o insert só manda name

`src/services/changeManagementService.ts:182`

**Defeito.** createFreezeWindow insere `{...input, created_by}` e `input` não tem `title`. Em `freeze_windows`, `title` é NOT NULL sem default e sem trigger de preenchimento; `name` é a coluna nullable. Toda tentativa quebra com 23502 (null value in column "title").

**O que o usuário vê.** Página Gestão de Mudanças → "Nova janela de freeze": o usuário preenche nome, motivo e datas, salva e recebe o toast de erro `Falha ao criar freeze: null value in column "title" of relation "freeze_windows"` (src/pages/ChangeManagementPage.tsx:211-225). O recurso de congelamento nunca funcionou — a tabela está com 0 linhas em produção.

**Evidência.** Front — src/services/changeManagementService.ts:182-186: `.from('freeze_windows').insert(asJson({ ...input, created_by: user.id }))`, com `input` tipado em :170-177 como `{ workspace_id; name; reason; starts_at; ends_at; allow_emergency }` | Banco: information_schema → freeze_windows.title `is_nullable = NO`, `column_default = null`; freeze_windows.name `is_nullable = YES`; `pg_get_triggerdef` em freeze_windows → 0 triggers; `select count(*) from freeze_windows` → 0.

**Correção.** Mandar `title: input.name` junto no insert (mantendo `name` para compatibilidade), ou decidir com o dono qual das duas colunas é a canônica e remover a outra por migration.

**Refutador.** Conferido nos dois lados, inclusive por que o TypeScript não barra. Banco (information_schema.columns): freeze_windows.title `is_nullable = NO`, `column_default = null`; freeze_windows.name `is_nullable = YES`; `pg_get_triggerdef` sobre freeze_windows → nenhum trigger (os únicos triggers nessas tabelas são 3 em `chunks` e `collections_fill_workspace_trg` em `collections`); `select count(*) from public.freeze_windows` → 0 linhas. Front: src/services/changeManagementService.ts:182-186 `.from('freeze_windows').insert(asJson({ ...input, created_by: user.id })).select().single()`, com `input` tipado em :170-177 como `{ workspace_id; name; reason; starts_at; ends_at; allow_emergency }` — sem `title`. O tipo gerado EXIGE o campo: types.ts, bloco `freeze_windows`, `Insert: { ... title: string ... }` (obrigatório, sem `?`), e quem anula a checagem é `asJson`, que é literalmente `export const asJson = (value: unknown) => value as never` (src/lib/supabaseExtended.ts:45) — por isso compila e quebra só em runtime com 23502. Consumo confirmado: src/pages/ChangeManagementPage.tsx:203-216 monta exatamente esse input a partir de `freezeForm` (:150-156, só `name`) e :224 `toast.error('Falha ao criar freeze', ...)`. A RLS não é o problema aqui: `freeze_windows_member_insert` exige só `workspace_id IN get_user_workspace_ids(auth.uid())`. Não documentado: `createFreezeWindow` não aparece em docs/ nem em ESTADO-ATUAL.md.

### persistDealScore devolve sucesso sem checar se a RLS deixou gravar — toast verde com score que o banco não guardou

`src/services/crmScoringService.ts:384`

**Defeito.** O UPDATE em crm_deals não pede `.select()` nem contagem. A policy de UPDATE de crm_deals é `USING ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, enquanto a de SELECT libera qualquer membro do workspace. Logo, um membro não-admin enxerga o negócio mas não pode atualizá-lo: o PostgREST casa 0 linhas, devolve 204 sem erro, e a função retorna void = sucesso. Agrava: `crmService.ts` insere negócio sem `user_id` (grep por `user_id` no arquivo: zero ocorrências), então `user_id` é NULL em todas as linhas e só admin/dono passa pelo USING.

**O que o usuário vê.** Em /crm (src/pages/CrmPage.tsx:147-168, mutation `rescoreOne`), um membro do workspace que não é admin/dono clica em recalcular o score de um card. rescoreDeal calcula o score no cliente, persistDealScore não grava nada, e o toast mostra `Score de "<negócio>" recalculado · 72 pontos · faixa Qualificado`. O invalidateQueries logo em seguida recarrega a lista com o score antigo. Mesmo padrão de escrita não verificada em updateIcpProfile (:353), updateCadence (crmCadenceService.ts:129) e stopEnrollment (crmCadenceService.ts:320).

**Evidência.** src/services/crmScoringService.ts:384-402 — `const { error } = await supabaseExternal.from('crm_deals').update({ lead_score: result.score, ... }).eq('id', dealId).eq('workspace_id', wsId); if (error) { ... throw error; }` (sem `.select()`, sem count). Outro lado, banco (pg_policies): `crm_deals_member_update` cmd=UPDATE qual=`((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `crm_deals_member_select` qual=`((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`. src/pages/CrmPage.tsx:152-160 monta o toast com `result.score` vindo do cálculo local, não do retorno do banco.

**Correção.** Trocar o update por `.update({...}).eq(...).select('id')` e tratar `data?.length === 0` como falha (`throw new Error('Sem permissão para gravar o score deste negócio')`), em persistDealScore e nas demais escritas citadas.

**Refutador.** Confirmei abrindo tudo. src/services/crmScoringService.ts:384-398 é exatamente `const { error } = await supabaseExternal.from('crm_deals').update({...}).eq('id', dealId).eq('workspace_id', wsId)` — sem `.select()`, sem count; o único tratamento é `if (error)` (:399-402). Banco (pg_policies, projeto qdlnzopxrlsoljcrcmzv): `crm_deals_member_update` cmd=UPDATE qual=`((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `crm_deals_member_select` libera `workspace_id IN get_user_workspace_ids(...)` — SELECT mais largo que UPDATE, como o achado diz. Conferi também o que o achado só afirmava: `information_schema.columns` → `crm_deals.user_id` é nullable e `column_default` NULL, e `createDeal` (src/services/crmService.ts:216-219) insere `{...input, workspace_id: wsId}` sem user_id (grep user_id no arquivo: zero), logo user_id fica NULL e só passa quem é admin; `pg_get_functiondef('is_workspace_admin')` exige owner da workspace ou `workspace_members.role IN ('owner','admin')`. O toast em src/pages/CrmPage.tsx:152-160 usa `result.score` do cálculo local, não do retorno do banco. Mesmo padrão em updateIcpProfile (:353-363), updateCadence (crmCadenceService.ts:129-140) e stopEnrollment (crmCadenceService.ts:320-331) — este último sem toast de sucesso, só refetch.

### Agendamento cron grava timezone mas calcula next_run_at em UTC: dispara 3h antes do combinado

`src/services/cronSchedulerService.ts:236`

**Defeito.** getNextCronRun aceita um 3º parâmetro `timezone` e sabe converter (computeTzOffset, linha 151), mas nenhum dos quatro pontos de produção passa esse argumento — todos calculam em UTC. A linha 258 grava `timezone: input.timezone ?? 'America/Sao_Paulo'`, então a coluna existe e é ignorada. A edge que executa de verdade repete o mesmo cálculo em UTC puro, logo o erro não é corrigido no servidor: ele se confirma a cada reagendamento.

**O que o usuário vê.** Em Automação › Agendamentos (CronSchedulerPanel) a pessoa escolha "Hora: 9" no editor visual, sem nenhum rótulo de fuso, e salva. O próprio painel passa a mostrar "Próx: 06:00" (linha 330-331 formata next_run_at com toLocaleString('pt-BR'), ou seja em BRT) e o agendamento roda às 06:00 de Brasília, não às 09:00. Vale para todo agendamento cron, daily, weekly e monthly.

**Evidência.** FRONT src/services/cronSchedulerService.ts:236 `next_run_at = getNextCronRun(input.cron_expression).toISOString();` (3º argumento omitido) contra a linha 258 `timezone: input.timezone ?? 'America/Sao_Paulo',`; mesma omissão nas linhas 241-243 (daily/weekly/monthly), 303 (updateSchedule) e 363 (recordExecution). EDGE supabase/functions/cron-executor/index.ts:243 `updatePayload.next_run_at = computeNextCronUtc(schedule.cron_expression);` e o comentário da própria função na linha 281-282: "Parses cron in UTC — use this for all schedule calculations" — o campo schedule.timezone não é lido em lugar nenhum do arquivo. Os testes exercitam o caminho com fuso (src/test/cron-scheduler.test.ts:83), por isso o defeito passa na CI.

**Correção.** Passar `input.timezone ?? 'America/Sao_Paulo'` como 3º argumento nos 6 pontos e fazer a edge converter pelo `schedule.timezone` (ou gravar sempre em UTC e exibir convertido). Atenção ao corrigir: getSaoPauloOffset (linha 185) ainda aplica horário de verão (UTC-2 de novembro a fevereiro), extinto no Brasil desde 2019 — habilitar o fuso sem corrigir essa função troca o erro de 3h por um de 1h entre novembro e fevereiro.

**Refutador.** Confirmado linha a linha. src/services/cronSchedulerService.ts:84 `getNextCronRun(expr, after = new Date(), timezone?)` e :89 `const offsetMs = timezone ? computeTzOffset(timezone, after) : 0`. Os quatro pontos de produção omitem o 3º argumento: :236 (cron), :241-243 (daily/weekly/monthly), :303 (updateSchedule), :363 (recordExecution) — grep de `getNextCronRun` no arquivo devolve exatamente essas 5 chamadas, todas com um argumento. Em contraste, :258 grava `timezone: input.timezone ?? 'America/Sao_Paulo'`. A UI nunca passa fuso: src/components/automation/CronSchedulerPanel.tsx:106-112 chama createSchedule só com name/frequency/cron_expression/target_*, e CronVisualEditor.tsx:40 rotula o campo apenas como 'Hora', sem fuso. O painel exibe o resultado em horário local — CronSchedulerPanel.tsx:331 `` ` • Próx: ${new Date(s.next_run_at).toLocaleString('pt-BR')}` `` —, então escolher hora 9 mostra 06:00. A edge não corrige: supabase/functions/cron-executor/index.ts:251 `updatePayload.next_run_at = computeNextCronUtc(schedule.cron_expression)` e a função em :284; grep por `timezone` nesse arquivo não devolve nenhuma ocorrência, ou seja schedule.timezone não é lido. Ressalvas de citação (não mudam o veredito): a chamada na edge é 251, não 243. Também confirmei a observação da correção: getSaoPauloOffset (:185-205) devolve UTC-2 de novembro a fevereiro, horário de verão extinto desde 2019.

### Criar canal de deploy falha sempre: insert em deploy_connections sem workspace_id/user_id

`src/services/deploymentsService.ts:45`

**Defeito.** `createDeployment` monta `{ agent_id, channel, config, status }` e nada mais. A policy de INSERT de `deploy_connections` exige workspace_id na lista do usuario e user_id = auth.uid(); sem eles o insert e recusado em toda chamada.

**O que o usuário vê.** No assistente de deploy (src/components/deployments/DeploymentWizard.tsx:44, canal 'web_chat'), o usuario conclui o wizard e recebe erro; nenhuma conexao de canal e criada, e a tela de deployments continua sem canais ativos.

**Evidência.** src/services/deploymentsService.ts:45-57 `const insertData = { agent_id, channel, config, status: 'active' }` → `.insert(asJson(insertData))`. Banco: `deploy_connections_member_insert` with_check `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `select count(*) from deploy_connections` = 0; os unicos triggers sao de auditoria e updated_at (nenhum preenche workspace_id).

**Correção.** Incluir workspace_id (getWorkspaceId()) e user_id: user.id no insert.

**Refutador.** src/services/deploymentsService.ts:45-57 — insertData = { agent_id, channel, config, status: 'active' } e nada mais. Banco: deploy_connections_member_insert with_check ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); RLS on; workspace_id/user_id nullable sem default; conferi pg_trigger: so trg_audit_deploy_connections (audit_trigger_fn) e update_deploy_connections_updated_at — nenhum preenche inquilino; count(*)=0. Consumidor real: src/components/deployments/DeploymentWizard.tsx:44 await createDeployment(agentId, 'web_chat', {...}).

### getSummary trata RETURNS TABLE como objeto e usa nome de campo que a RPC não tem — os 4 KPIs de Incident Response ficam zerados/NaN

`src/services/irPlaybookService.ts:207`

**Defeito.** `get_ir_summary` é set-returning (proretset=true) e devolve TABLE(active_playbooks, reviews_overdue, mttr_avg_minutes, open_gaps). O PostgREST entrega um ARRAY. O service faz `return data as unknown as IRSummary` — um array passado como objeto. Além disso a interface IRSummary declara `avg_mttr_minutes` (a RPC chama `mttr_avg_minutes`) e `by_type`, que a função não devolve. Dupla quebra de contrato: mesmo desembrulhando o array, 2 dos 5 campos não existiriam.

**O que o usuário vê.** Tela: `src/pages/IRPlaybooksPage.tsx` (Playbooks de resposta a incidente). Com 7 playbooks ativos e reviews vencidos, os 4 StatCards mostram `Playbooks ativos 0`, `Reviews em atraso 0`, `Gaps abertos 0` (array não tem essas chaves → `?? 0`) e `MTTR médio` renderiza NaN, porque `summary` é truthy (array) e `Math.round(undefined)` = NaN (IRPlaybooksPage.tsx:450). O dono lê "zero playbook ativo / zero review atrasado" como medição, não como falha de leitura.

**Evidência.** src/services/irPlaybookService.ts:208-210 `const { data, error } = await supabaseExternal.rpc('get_ir_summary', { p_workspace_id: workspaceId }); if (error) throw error; return data as unknown as IRSummary;` | banco: `pg_get_function_result` = `TABLE(active_playbooks bigint, reviews_overdue bigint, mttr_avg_minutes numeric, open_gaps bigint)`, proretset=true; `select * from get_ir_summary(...)` devolve 1 linha com a coluna `mttr_avg_minutes` | interface em src/services/irPlaybookService.ts:67-73 pede `avg_mttr_minutes` e `by_type` | consumo em src/pages/IRPlaybooksPage.tsx:438 `value={summary?.active_playbooks ?? 0}` e :450 `value={summary ? Math.round(summary.avg_mttr_minutes) : 0}` | contraprova de que o repo conhece o padrão: src/contexts/AuthContext.tsx:149 `const row = Array.isArray(status) ? status[0] : status;` para a também set-returning `get_my_2fa_status`

**Correção.** Pegar a primeira linha (`const row = Array.isArray(data) ? data[0] : data`) e alinhar os nomes: `mttr_avg_minutes` → campo usado pelo card; remover `by_type` da interface ou devolvê-lo na RPC.

**Refutador.** Conferi os dois lados. src/services/irPlaybookService.ts:207-210 = `rpc('get_ir_summary', ...)`; `return data as unknown as IRSummary` sem desembrulhar. No banco (MCP Fator X): proretset=true, `TABLE(active_playbooks bigint, reviews_overdue bigint, mttr_avg_minutes numeric, open_gaps bigint)`; `select * from get_ir_summary('843ffdc3-...')` devolve 1 linha, coluna `mttr_avg_minutes`. A interface em :67-73 pede `avg_mttr_minutes` e `by_type`, que a função não tem. Consumo confirmado: src/pages/IRPlaybooksPage.tsx:439/444/450/452, e StatCard (:1030) imprime `{value}` cru — `Math.round(undefined)` = NaN aparece na tela HOJE. Reduzi de crítico para alto porque ir_playbooks=0 em produção: os '0' coincidem com a realidade até o primeiro playbook; o NaN já é visível.

### createArticle, createThread e createPost gravam sem workspace_id/user_id que o WITH CHECK exige: insert falha sempre

`src/services/knowledgeManagementService.ts:174`

**Defeito.** Os três inserts mandam `author_id` mas não `workspace_id` nem `user_id`. O WITH CHECK das policies é `(workspace_id IN get_user_workspace_ids(auth.uid())) AND ((user_id = auth.uid()) OR is_workspace_admin(...))`. Com workspace_id NULL o primeiro termo vira NULL → a checagem nunca passa, para ninguém (nem admin). Não há default de coluna nem trigger BEFORE INSERT que preencha esses campos.

**O que o usuário vê.** Fórum público (`src/pages/PublicForumPage.tsx:137` criar tópico, :308 responder) e Gestão de Conhecimento (`src/pages/KnowledgeManagementPage.tsx:407` e :733 novo artigo): o usuário preenche o formulário, clica em criar e recebe erro de permissão (42501) em toda tentativa — a funcionalidade nunca gravou nada.

**Evidência.** knowledgeManagementService.ts:174-178 `.from('kb_articles').insert({ ...payload, author_id: user?.id, content_json: ... })`; 385-393 `.from('forum_threads').insert({ ...payload, author_id: user.id, author_name: ... })`; 408-416 idem para forum_posts. Banco: `kb_articles_member_insert`/`forum_threads_member_insert`/`forum_posts_member_insert` com o WITH CHECK acima; `information_schema.columns` → workspace_id e user_id nulláveis e com `column_default = null` nas 3 tabelas; `pg_trigger` nessas tabelas só tem `update_updated_at_column` (BEFORE UPDATE), `kb_article_create_version` (BEFORE UPDATE) e `forum_update_thread_stats` (AFTER INSERT) — nenhum BEFORE INSERT.

**Correção.** Incluir `workspace_id` (o mesmo que a tela já usa para listar) e `user_id: user.id` nos três payloads. `createHelpCenter` (linha 66) manda workspace_id mas não user_id: hoje só funciona para quem é admin do workspace.

**Refutador.** knowledgeManagementService.ts:174-178, 385-393 e 408-416: os três payloads mandam author_id e nenhum manda workspace_id/user_id. Banco: WITH CHECK de kb_articles_member_insert / forum_threads_member_insert / forum_posts_member_insert = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` — com workspace_id NULL o primeiro termo é NULL e a checagem nunca passa. Conferi que não há saída: information_schema.columns dá column_default null e nullable para workspace_id/user_id nas três tabelas, e pg_trigger só tem BEFORE UPDATE (tr_kb_article_version, tr_kb_articles_updated, tr_forum_posts_updated) e AFTER INSERT (tr_forum_thread_stats) — nenhum BEFORE INSERT. Corrobora: kb_articles, forum_threads, forum_posts e help_centers têm 0 linhas. Consumidores existem: PublicForumPage.tsx:137 e :308, KnowledgeManagementPage.tsx:407 e :733. A nota sobre createHelpCenter (linha 66, manda workspace_id e não user_id) também procede: is_workspace_admin(uid, ws) só é true para owner do workspace ou membro com role owner/admin.

### listTranslations ordena por coluna inexistente: aba Traduções sempre vazia (42703)

`src/services/knowledgeManagementService.ts:241`

**Defeito.** `.order('language')` em `kb_translations`. A tabela não tem coluna `language` — tem `source_language` e `target_language`. Toda chamada devolve 400 / 42703.

**O que o usuário vê.** Editor de artigo (`src/pages/ArticleEditorPage.tsx:261`, aba "Traduções"): o usuário clica em "Traduzir", a edge `kb-translate-article` grava a tradução, mas a lista abaixo continua exibindo "Nenhuma tradução. Use a IA para traduzir." — o `useQuery` erra, `data` fica undefined e o default `= []` cai no estado vazio. O usuário traduz de novo, e de novo.

**Evidência.** knowledgeManagementService.ts:236-245 `.from('kb_translations').select('*').eq('article_id', articleId).order('language')`. Banco (information_schema.columns, projeto qdlnzopxrlsoljcrcmzv): kb_translations tem agent_id, article_id, created_at, id, reviewed, source_hash, source_language, target_language, translated_content_json, translated_title, translation_method, updated_at, user_id, version, workspace_id — não existe `language`. Executado: `select id from public.kb_translations order by language limit 1` → `400: column "language" does not exist`.

**Correção.** Trocar por `.order('target_language')` (é o campo que a própria tela renderiza em ArticleEditorPage.tsx:315).

**Refutador.** knowledgeManagementService.ts:241 é literalmente `.order('language')` sobre `kb_translations`. Outro lado conferido nos dois: types.ts:8768-8829 (Row de kb_translations) não tem `language`, só source_language/target_language; executei `select id from public.kb_translations order by language limit 1` → `400: column "language" does not exist`. Consumidor existe: ArticleEditorPage.tsx:259-261 (`useQuery` com default `= []`) e o estado vazio 'Nenhuma tradução. Use a IA para traduzir.' em :321, renderizando `t.target_language` em :332. Rebaixei de crítico porque kb_articles e kb_translations têm 0 linhas hoje — não há artigo para abrir o editor.

### Excluir coleção/documento mostra "removida" mesmo sem apagar nada, e pode deixar chunks órfãos

`src/services/knowledgeService.ts:47`

**Defeito.** deleteCollection e deleteDocument chamam `.delete().eq(...)` sem `.select()` nem checagem de linhas afetadas. As policies de DELETE de collections, documents e chunks exigem `user_id = auth.uid() OR is_workspace_admin(...)`; os documentos e chunks gravados em produção estão com user_id NULL, então o delete de um não-admin não apaga nada e não devolve erro. Pior: deleteDocument apaga os chunks primeiro e só depois o documento — se as duas avaliações divergirem (chunks com user_id NULL, documento com user_id do usuário), os chunks ficam órfãos e seguem contados nos KPIs.

**O que o usuário vê.** Base de Conhecimento → detalhe da base: o usuário confirma a exclusão de uma coleção ou documento, vê "Collection removida" / "Documento removido" (src/components/knowledge/KnowledgeBaseDetail.tsx:191-209) e o item reaparece assim que a lista recarrega.

**Evidência.** Front — src/services/knowledgeService.ts:47-50: `const { error } = await supabaseExternal.from('collections').delete().eq('id', id); if (error) throw error;` e :384-392 em deleteDocument (`chunks` antes de `documents`) | Banco: pg_policies → `collections_member_delete` / `documents_member_delete` / `chunks_member_delete` com qual `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `select count(*), count(user_id) from documents` → 2 linhas, 0 com user_id; idem chunks (2 linhas, 0 com user_id).

**Correção.** Em ambos, usar `.delete().eq(...).select('id')` e lançar erro quando nada for devolvido; em deleteDocument, apagar o documento primeiro (ou confiar no ON DELETE CASCADE) para não remover chunks de um documento que vai permanecer.

**Refutador.** Núcleo confirmado; duas sub-afirmações corrigidas. Front: src/services/knowledgeService.ts:47-50 `deleteCollection` → `.from('collections').delete().eq('id', id); if (error) throw error;` sem `.select()`; :384-392 `deleteDocument` apaga `chunks` por `document_id` e só depois `documents`, também sem `.select()`. Consumo: src/components/knowledge/KnowledgeBaseDetail.tsx:193 `toast.success('Collection removida')` e :203 `toast.success('Documento removido')`, ambos só no caminho sem exceção. Banco (pg_policies): `collections_member_delete`, `documents_member_delete` e `chunks_member_delete`, todas USING `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))` — RLS filtra linhas, não gera erro: 0 linhas apagadas, PostgREST 204, toast verde. Correção 1: o achado erra ao dizer que coleções também ficam com user_id nulo — medi `select count(*), count(user_id) from public.collections` → 2 linhas, 2 com user_id; logo o dono apaga a própria coleção, e o no-op silencioso atinge OUTRO membro não-admin. Em documents e chunks a medição bate: 2 linhas cada, 0 com user_id → delete de não-admin nunca apaga nada. Correção 2: o cenário de chunks órfãos exige divergência de user_id que hoje não existe (todos NULL nas duas tabelas) — é hipotético; e a correção proposta ('confiar no ON DELETE CASCADE') está errada: conferi `pg_constraint` e NÃO existe FK `chunks.document_id → documents.id` (as únicas FKs são chunks.knowledge_base_id, chunks.parent_chunk_id, collections.knowledge_base_id e documents.collection_id). O risco de órfão é estrutural, só não é o que o achado descreve. Parcialmente tocado em docs/qa/05-PROGRESSO.md:637 (etapa 209), que só acrescentou `if (chunksError) throw` — não resolve o 0-linhas-sem-erro.

### searchNotebookChunks manda string vazia num parâmetro uuid — a busca do Super Cérebro quebra quando não há notebook ativo

`src/services/notebookSearchService.ts:65`

**Defeito.** `p_notebook_id` é `uuid` na RPC e o código passa `notebookId ?? ''`. O Postgres recusa `''::uuid` com 22P02 (`invalid input syntax for type uuid: ""`), então a chamada falha sempre que não há notebook selecionado. E a própria função trata `p_notebook_id IS NULL` como "todos os notebooks do workspace" — ou seja, o valor certo para esse caso é `null`/omitido, não string vazia.

**O que o usuário vê.** Tela: `src/components/super-cerebro/SearchTab.tsx`. O usuário abre a busca sem escolher notebook (activeNotebookId do store é null), digita o termo e, em vez dos trechos do banco, recebe `chunksError` com a mensagem crua do Postgres; o bloco de trechos fica vazio justamente no caminho que existe para "garantir resultado mesmo quando o LLM falha" (comentário em SearchTab.tsx:95-96).

**Evidência.** src/services/notebookSearchService.ts:63-68 `supabaseExternal.rpc('hybrid_search_notebook', { p_query: trimmed, p_notebook_id: notebookId ?? '', ... })` | banco: `pg_get_function_arguments` = `p_query text, p_notebook_id uuid, p_query_embedding extensions.vector DEFAULT NULL, p_limit integer DEFAULT 15`; corpo da função: `AND (p_notebook_id IS NULL OR col.knowledge_base_id = p_notebook_id)` | `select ''::uuid` → `invalid input syntax for type uuid: ""` (executado no projeto) | chamada com null em src/components/super-cerebro/SearchTab.tsx:105 `searchNotebookChunks(term, activeNotebookId ?? null)` | o teste src/test/notebook-search-service.test.ts:54 congela o defeito: `expect(params.p_notebook_id).toBe('')`

**Correção.** Passar `p_notebook_id: notebookId ?? undefined` (chave some do JSON e o default NULL vale) e corrigir a expectativa do teste.

**Refutador.** Linha citada confere: src/services/notebookSearchService.ts:65 `p_notebook_id: notebookId ?? ''`. Banco: `p_notebook_id uuid` (sem default) e o corpo da função tem `AND (p_notebook_id IS NULL OR col.knowledge_base_id = p_notebook_id)` — null é o valor correto para 'todos'. Executei `select ''::uuid` no projeto: `invalid input syntax for type uuid: ""`. Cenário alcançável: src/stores/cerebroStore.ts:57 inicia `activeNotebookId: null` e src/components/super-cerebro/SearchTab.tsx:105 passa null; o catch (:106-108) joga a mensagem crua em `chunksError` e zera os trechos — justamente o caminho que o comentário :95-96 diz existir para não depender do LLM. O teste src/test/notebook-search-service.test.ts:54 congela o defeito (`expect(params.p_notebook_id).toBe('')`).

### "Adicionar ação" no postmortem falha sempre: insert sem workspace_id barrado pela RLS

`src/services/postmortemService.ts:143`

**Defeito.** `createActionItem` recebe `Omit<ActionItem, 'id'|'created_at'|'updated_at'|'completed_at'>` — tipo que não tem `workspace_id` — e insere o objeto como veio. A policy de INSERT de `postmortem_action_items` exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com `workspace_id` e `user_id` ausentes o WITH CHECK nunca é verdadeiro, nem para o dono do workspace. Não há trigger preenchendo as colunas.

**O que o usuário vê.** `src/pages/PostmortemEditorPage.tsx` → bloco de itens de ação: o usuário digita a descrição, prioridade e dono, clica em adicionar e recebe o toast de erro com a mensagem da RLS (`new row violates row-level security policy`). Nenhum plano de ação de postmortem pode ser registrado pela tela.

**Evidência.** src/services/postmortemService.ts:143-151 — `.from('postmortem_action_items').insert(item as never).select('*').single()`; chamada em src/pages/PostmortemEditorPage.tsx:147-155 com `{ postmortem_id, description, owner_id, owner_name, due_date, priority, status }` (sem workspace_id/user_id). Banco: `postmortem_action_items_member_insert`, with_check = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; a tabela tem as colunas workspace_id e user_id; RLS ligada.

**Correção.** Incluir `workspace_id` (o do postmortem, já carregado na página) e `user_id` do usuário autenticado no payload de `createActionItem`, e refletir isso na assinatura em vez de `as never`.

**Refutador.** src/services/postmortemService.ts:143-151 `insert(item as never)` com o tipo Omit<ActionItem,...>, e o chamador PostmortemEditorPage.tsx:147-155 passa só postmortem_id/description/owner_id/owner_name/due_date/priority/status — sem workspace_id nem user_id. Policy em produção: postmortem_action_items_member_insert with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(...))); colunas workspace_id/user_id nullable sem default; único trigger é trg_pm_action_items_updated_at (BEFORE UPDATE). Insert negado para qualquer papel. Tentei derrubar pelo caminho "a UI não chega lá" (postmortems = 0 linhas, createManualPostmortem e generateFrom* sem chamador) e não derrubou: PostmortemsPage.tsx:132-141 tem insert próprio em `postmortems` com workspace_id + author_id, que passa pelo ramo is_workspace_admin, e :274 navega para o editor — logo o dono/admin cria o postmortem e esbarra no "Adicionar ação". O defeito irmão da leitura (KPI "Ações Abertas" zerado) está em docs/auditoria-front-2026-12/03-ULTIMAS-87-PAGINAS.md:1272, mas é o caminho de leitura, não este insert.

### Circuit breaker trava em half_open para sempre: compara contador vitalício com o limite da janela

`src/services/retryEngineService.ts:284`

**Defeito.** No estado `half_open`, `canExecute` decide por `cb.total_requests < cb.config.half_open_max_calls`. `total_requests` é o contador de vida inteira do breaker (incrementado em recordCircuitSuccess:244 e recordCircuitFailure:259) e nunca é zerado — nem em `resetCircuitBreaker`. Como o breaker só abre depois de 5 falhas, total_requests já vale ≥5 quando entra em half_open, e 5 < 3 é falso: nenhuma chamada passa. Sair de half_open exige 3 sucessos (success_threshold) ou 5 falhas, e ambos precisam de chamadas que passem por canExecute → deadlock.

**O que o usuário vê.** Tela: `src/pages/AIStudioPage.tsx` (usa useRetryAction com serviceName 'ai-studio-edge'). Depois de uma rajada de 5 falhas do provedor, o breaker abre; 60s depois UMA chamada passa; a partir da segunda, toda invocação do AI Studio devolve `Circuit breaker OPEN for service: ai-studio-edge` e a tela mostra esse erro indefinidamente, mesmo com a edge já saudável. Só um reload da página (o Map é estado de módulo) destrava.

**Evidência.** src/services/retryEngineService.ts:270-285 `export function canExecute(...) { ... return cb.total_requests < cb.config.half_open_max_calls; }` | incremento vitalício em :244 `cb.total_requests += 1;` e :259 | `resetCircuitBreaker` (:313-321) zera failure_count/success_count mas não total_requests | config em :91-97 `half_open_max_calls: 3`, `failure_threshold: 5` | consumidor: src/hooks/useRetryAction.ts:55 `await executeWithCircuitBreaker(options.serviceName, () => action(...args), policy)` chamado por src/pages/AIStudioPage.tsx:44-56

**Correção.** Contar as chamadas da janela half-open num campo próprio (ex.: `half_open_calls`, zerado na transição open→half_open) e comparar esse campo com `half_open_max_calls`.

**Refutador.** Confirmado na linha citada: src/services/retryEngineService.ts:284 `return cb.total_requests < cb.config.half_open_max_calls;`. `total_requests` só é incrementado (:244, :259), nunca zerado — `resetCircuitBreaker` (:313-319) zera failure_count/success_count e não ele. Config :92-95 (failure_threshold 5, half_open_max_calls 3). Rastreei a saída: em half_open passa 1 chamada (ramo open→half_open, :275-279) e depois 5<3 é falso para sempre; success_threshold 3 e failure_threshold 5 nunca são alcançados porque nada mais passa por canExecute → deadlock até reload (Map de módulo). Agrava o que o achado diz: em estado closed o sucesso NÃO zera failure_count (:248 só zera ao fechar de half_open), então bastam 5 falhas acumuladas na sessão, não 5 seguidas. Consumidor real: src/hooks/useRetryAction.ts:55 ← src/pages/AIStudioPage.tsx:44-56 (serviceName 'ai-studio-edge').

### Componentes de SBOM criados pela tela nascem com workspace_id/user_id nulos e a RLS de leitura nunca os devolve

`src/services/sbomService.ts:117`

**Defeito.** `createSnapshot` chama `create_sbom_snapshot`, que insere em `sbom_components` apenas (snapshot_id, name, version, ecosystem, license, direct, supplier, purl) — sem `workspace_id` e sem `user_id`. A policy de SELECT de `sbom_components` exige `workspace_id IN get_user_workspace_ids(auth.uid()) OR user_id = auth.uid()`; com as duas colunas NULL, nenhuma linha passa. `getSnapshotComponents` devolve sempre [] e a tela trata isso como "nao ha componentes", nao como "nao consigo ler".

**O que o usuário vê.** Tela SBOM / Supply Chain (`src/pages/SBOMPage.tsx`) > "Novo SBOM" colando o package.json: o toast verde diz "SBOM criado: 142 componentes" (linha 67) e a coluna da tabela mostra `total_components` = 142 (linha 143), mas ao abrir o detalhe a aba mostra "Componentes (0)" e a tabela vem vazia — permanentemente, em toda recarga. O inventario de dependencias, que e o proposito da tela, nunca aparece.

**Evidência.** src/services/sbomService.ts:117-125 — `.from('sbom_components').select('*').eq('snapshot_id', snapshotId).order('name').limit(GRC_PAGE_SIZE)` | banco: `create_sbom_snapshot` (prosecdef = true) contem `INSERT INTO public.sbom_components(snapshot_id, name, version, ecosystem, license, direct, supplier, purl) VALUES (v_snapshot_id, v_comp->>'name', ...)` — nenhuma das duas colunas de escopo | policy `sbom_components_member_select` USING = `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid())))) OR (user_id = ( SELECT auth.uid())))`; sbom_components.workspace_id e user_id sem DEFAULT | consumidor: src/pages/SBOMPage.tsx:101 e 208 (`Componentes ({components.length})`)

**Correção.** Fazer `create_sbom_snapshot` gravar `workspace_id = p_workspace_id` e `user_id = auth.uid()` nas linhas de `sbom_components` (e em `sbom_snapshots`, hoje tambem sem user_id).

**Refutador.** Confere, e e pior que "so para membro comum": li o corpo de create_sbom_snapshot (prosecdef=true) em pg_proc — `INSERT INTO public.sbom_components(snapshot_id, name, version, ecosystem, license, direct, supplier, purl)`, sem nenhuma das duas colunas de escopo. A policy `sbom_components_member_select` e USING ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid())) — nao tem ramo is_workspace_admin, entao com as duas colunas NULL NINGUEM le, nem o admin que criou. src/services/sbomService.ts:117-125 devolve [] e src/pages/SBOMPage.tsx:208 mostra `Componentes ({components.length})` = 0, enquanto a coluna da tabela (SBOMPage.tsx:143 `{s.total_components}`) e o toast da linha 67 mostram o numero cheio. sbom_components = 0 linhas em producao.

### getSecretsSummary trata RPC SETOF como objeto: os 5 KPIs de rotação de segredos sempre mostram 0

`src/services/secretsRotationService.ts:111`

**Defeito.** `get_secrets_status_summary` é `RETURNS TABLE(...)` (proretset = true), então o PostgREST devolve um ARRAY de uma linha. O serviço faz `return data as unknown as SecretsSummary` e a tela lê `summary?.total`, que em um array é `undefined`. Além disso o campo do banco chama-se `pending_rotation`, não `pending`, e `by_category` não existe na RPC.

**O que o usuário vê.** Tela /secrets-rotation (`src/pages/SecretsRotationPage.tsx:238-242`): os cards Total, Overdue, Pendentes, Ativos e Aposentados mostram 0 mesmo com segredos vencidos cadastrados (o `?? 0` converte undefined em zero), e o card Overdue nunca pulsa. Botão "Atualizar status" (linha 79) sempre emite o toast verde "0 em atraso, 0 a vencer em 7 dias".

**Evidência.** secretsRotationService.ts:110-116 `const { data, error } = await rpc('get_secrets_status_summary', {...}); return data as unknown as SecretsSummary`; interface em 56-63 declara `pending`. secretsRotationService.ts:184-185 `marked_overdue: summary.overdue ?? 0, marked_pending: summary.pending ?? 0`. Banco: `pg_get_function_result` = `TABLE(total bigint, active bigint, pending_rotation bigint, overdue bigint, retired bigint)` e `pg_proc.proretset = true` para get_secrets_status_summary (contra `proretset = false` em decide_skill_reclassification, que de fato volta objeto único).

**Correção.** `const row = Array.isArray(data) ? data[0] : data` e mapear `pending_rotation` → `pending` (ou renomear o campo da interface); `by_category` precisa sair da interface ou da RPC.

**Refutador.** secretsRotationService.ts:110-116 `rpc('get_secrets_status_summary')` + `return data as unknown as SecretsSummary`, interface com `pending` em :59 e `by_category` em :62; refreshSecretsStatus lê summary.overdue/pending em :184-185. Banco: `proretset = true` e `pg_get_function_result` = `TABLE(total bigint, active bigint, pending_rotation bigint, overdue bigint, retired bigint)` — array de 1 linha, sem `pending` nem `by_category` (contra `decide_skill_reclassification`, proretset = false). Consumidor conferido: SecretsRotationPage.tsx:238-242 lê `summary?.total ?? 0` etc. e :79-80 emite o toast com os dois zeros. Rebaixei de crítico: managed_secrets tem 0 linhas hoje, o sintoma aparece no primeiro segredo cadastrado na própria tela.

### API key gravada em texto puro e copiada para o log de auditoria

`src/services/settingsService.ts:60`

**Defeito.** createWorkspaceSecret grava o valor digitado direto em `encrypted_value` sem cifrar — não existe trigger de cifragem em workspace_secrets. O único trigger da tabela é de auditoria, AFTER INSERT/UPDATE/DELETE, e ele copia a linha inteira (to_jsonb(NEW)/to_jsonb(OLD)) para audit_log_v2.metadata, então cada chave salva, girada ou apagada deixa uma cópia legível na trilha.

**O que o usuário vê.** Settings → API keys: o dono cadastra uma chave de provedor; a tela passa a mostrar '••••••••' (o mascaramento é só na leitura, em get_masked_secrets), mas o valor fica legível em workspace_secrets.encrypted_value e duplicado em audit_log_v2 (lido por qualquer usuário com role_key 'admin'). Apagar ou girar a chave não remove a cópia antiga da auditoria.

**Evidência.** Front: src/services/settingsService.ts:60-65 `insert({ workspace_id, key_name, key_value: '', encrypted_value: params.keyValue })`. Banco: único trigger de workspace_secrets = `trg_audit_workspace_secrets AFTER INSERT OR DELETE OR UPDATE ... EXECUTE FUNCTION audit_trigger_fn()`; audit_trigger_fn grava `'old_value', to_jsonb(OLD)` e `'new_value', to_jsonb(NEW)` em public.audit_log_v2(metadata); get_masked_secrets devolve literal `'••••••••' AS masked_value`; policy de leitura de audit_log_v2 = `auth.uid() IN (SELECT user_id FROM user_roles WHERE role_key = 'admin')`. (Nenhum valor foi lido nesta auditoria; workspace_secrets tem 0 linhas hoje.)

**Correção.** Cifrar no servidor (RPC SECURITY DEFINER com pgcrypto/Vault, como já se faz em rotate_workspace_secret) e excluir workspace_secrets do audit_trigger_fn ou remover a coluna do metadata.

**Refutador.** Front: src/services/settingsService.ts:60-65 `insert({ workspace_id, key_name, key_value: '', encrypted_value: params.keyValue })` — valor cru; consumidor real em src/components/settings/ApiKeysTab.tsx:31. Banco: único trigger de workspace_secrets é `trg_audit_workspace_secrets AFTER INSERT OR DELETE OR UPDATE ... audit_trigger_fn()`; li audit_trigger_fn e ela grava `'old_value', to_jsonb(OLD)` e `'new_value', to_jsonb(NEW)` em public.audit_log_v2(metadata); get_masked_secrets devolve literal `'••••••••' AS masked_value`; policy de leitura de audit_log_v2 = `(auth.uid() IN (SELECT user_roles.user_id FROM user_roles WHERE role_key = 'admin'))`. Duas ressalvas: (1) a correção proposta está errada — rotate_workspace_secret NÃO cifra nada, faz `SET encrypted_value = trim(p_value)`, então não serve de modelo; (2) workspace_secrets tem 0 linhas hoje, ou seja, nenhuma chave vazou ainda — o defeito é do caminho de escrita.

### Embed skill_registry(*) não existe: a FK de agent_installed_skills aponta para skill_registry_old

`src/services/skillsRegistryService.ts:184`

**Defeito.** getInstalledSkills pede o embed `skill_registry(*)` sobre agent_installed_skills, mas não existe relacionamento entre as duas tabelas: a única FK de skill_id referencia skill_registry_old. PostgREST responde PGRST200 e a consulta inteira falha (não é degradação parcial).

**O que o usuário vê.** Agent Builder → aba Skills (src/components/agent-builder/modules/SkillsModule.tsx:47), além de SkillLibraryInstallPanel.tsx:67 e SkillAutoRecommendationsPanel.tsx:63: a lista 'skills instaladas' do agente nunca carrega — cai no estado de erro do useQuery em toda abertura da aba.

**Evidência.** Front: src/services/skillsRegistryService.ts:183-184 `.from('agent_installed_skills').select('skill_id, skill_registry(*)')`. Banco (pg_constraint): `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE` — nenhuma FK entre agent_installed_skills e skill_registry (nem em sentido inverso). Mesmo contrato em src/integrations/supabase/types.ts:618-621: `referencedRelation: "skill_registry_old"`. skill_registry (tabela, 72 linhas) e skill_registry_old (tabela, 0 linhas) são relações distintas.

**Correção.** Repontar a FK para skill_registry via migration (e migrar/descartar skill_registry_old) ou trocar o embed por duas consultas: `select('skill_id')` + `from('skill_registry').in('id', ids)`.

**Refutador.** Conferi os dois lados. Front: src/services/skillsRegistryService.ts:182-187 `.from('agent_installed_skills').select('skill_id, skill_registry(*)')` com `if (error) throw error` (188). Banco (pg_constraint, leitura em qdlnzopxrlsoljcrcmzv): agent_installed_skills tem só `agent_installed_skills_pkey` e `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE` — nenhuma FK para skill_registry; pg_class mostra skill_registry e skill_registry_old como duas tabelas base (relkind='r'). Bate com src/integrations/supabase/types.ts:613-623 (`Relationships` com item único, `referencedRelation: "skill_registry_old"`). Consumidores existem: SkillsModule.tsx:47, SkillLibraryInstallPanel.tsx:67, SkillAutoRecommendationsPanel.tsx:63. Correções ao achado: (a) a MESMA causa-raiz já está documentada em docs/auditoria-front-2026-12/03-ULTIMAS-87-PAGINAS.md:148-156 e docs/auditoria-front-2026-12/02-SEGUNDA-LEVA.md:69-77, para outros pontos de chamada (AgentInstalledSkillsPage.tsx:117 e skillbookAuditService.ts:96) — novo aqui é só o call site; (b) SkillsModule.tsx:45 destrutura `error`/`refetch`, então a tela tem estado de erro, não zero silencioso. Baixo crítico→alto pelo mesmo motivo que o refutador anterior registrou naquele doc: agent_installed_skills tem 0 linhas hoje (contagem minha), então não há dado existente escondido. Não rodei request real contra o PostgREST (NÃO VERIFICADO em runtime).

### setMemberRole grava 'workspace_admin' na coluna que is_workspace_admin() lê esperando 'admin' — promover a admin pela tela revoga o privilégio de admin na RLS

`src/services/teamsService.ts:208`

**Defeito.** setMemberRole escreve em `workspace_members.role` a chave do catálogo `public.roles` ('workspace_admin'). A função `is_workspace_admin(_user_id, _workspace_id)`, usada no WITH CHECK/USING de dezenas de políticas RLS, só aceita `wm.role IN ('owner','admin')` — 'workspace_admin' não entra. Quem não for dono do workspace perde o ramo admin da RLS no instante em que recebe o papel mais alto da tela.

**O que o usuário vê.** Tela Equipe & Papéis (src/pages/TeamPage.tsx:92). O dono abre o seletor de papel (montado a partir de listRoles(), logo oferece 'workspace_admin'), escolhe 'workspace_admin' para um membro, vê o toast verde 'Papel alterado para ...'. A partir daí esse membro passa a receber 'new row violates row-level security policy' ao criar ferramenta (ToolsPage), orçamento (BillingPage) ou candidato de skill, e os updates/deletes de equipe dele viram no-op silencioso. Já aconteceu: produção tem 1 linha workspace_members com role='workspace_admin' cujo user_id NÃO é owner do workspace (SELECT count(*) FROM workspace_members wm LEFT JOIN workspaces w ON w.id=wm.workspace_id AND w.owner_id=wm.user_id WHERE wm.role='workspace_admin' AND w.id IS NULL = 1), contra 11 linhas role='admin'.

**Evidência.** src/services/teamsService.ts:206-211 — `.from('workspace_members').update({ role: newRole }).eq('workspace_id', workspaceId).eq('user_id', userId)` com newRole vindo do catálogo. Banco (pg_get_functiondef de public.is_workspace_admin(uuid,uuid)): `EXISTS (SELECT 1 FROM public.workspace_members AS wm WHERE wm.workspace_id=_workspace_id AND wm.user_id=_user_id AND wm.role IN ('owner','admin'))`. Catálogo vivo `public.roles.key`: workspace_admin, editor, viewer, agent_editor, operator, auditor — nenhuma delas é 'admin'.

**Correção.** Manter `workspace_members.role` no vocabulário que a RLS lê (mapear 'workspace_admin' -> 'admin' na escrita) ou ampliar is_workspace_admin para aceitar 'workspace_admin'. Decisão de banco: chamar o dono antes de aplicar.

**Refutador.** Conferi os dois lados. src/services/teamsService.ts:206-211 faz `.from('workspace_members').update({ role: newRole })` com `newRole` vindo do catálogo (TeamPage.tsx:224 monta o SelectItem a partir de listRoles(); catálogo vivo medido: agent_editor, auditor, editor, operator, viewer, workspace_admin — não tem 'admin'). pg_get_functiondef(public.is_workspace_admin(uuid,uuid)) na produção hoje tem só DOIS ramos: owner_id do workspace OU `wm.role IN ('owner','admin')` — o terceiro ramo (user_roles.role_key) que docs/qa/04-PLANO.md:6285-6290 cita NÃO existe mais na função viva, o que torna o efeito pior que o documentado, não menor. Medido: 11 linhas wm.role='admin' e 1 'workspace_admin' (essa num workspace órfão, owner_id não resolve). Efeito real: membro não-dono que hoje é 'admin' e é 'promovido' pelo seletor perde o ramo admin de dezenas de policies (members_admin_*, user_roles_admin_*, tool_integrations/budgets/skill_harvest_* insert), ganhando ao mesmo tempo as permissões de app (role_permissions: só workspace_admin tem team.roles, team.remove, settings.billing). NÃO derrubo por 'já documentado': o risco genérico está em docs/qa/04-PLANO.md:6220-6231 ('Não renomeie as linhas existentes... um UPDATE SET role=workspace_admin remove o admin de todos os workspaces'), mas o que está no doc é a proibição de um UPDATE em massa futuro — o código em produção já faz isso linha a linha. Rebaixo de crítico para alto: o dono do workspace nunca é afetado (ramo owner_id) e o efeito é negação + mentira de rótulo, não perda nem vazamento de dado.

### getVendorSummary trata retorno SETOF (array) como objeto: os 5 KPIs da tela Fornecedores ficam zerados para sempre

`src/services/vendorRiskService.ts:237`

**Defeito.** A RPC `get_vendor_summary` e `RETURNS TABLE(total, active, critical, dpa_expiring, reviews_overdue)` com `RETURN QUERY` (proretset = true), entao o PostgREST devolve um ARRAY de uma linha. O service faz `data as unknown as VendorSummary` e entrega como objeto: `summary.active`, `summary.critical` etc. sao `undefined`, e a tela aplica `?? 0`. Os cards mostram 0 em qualquer cenario — zero apresentado como medicao, nao como falha. Alem do formato, os nomes tambem divergem: a RPC devolve `reviews_overdue` e a interface declara `overdue_reviews`; `dpa_expired`, `certs_expired`, `by_type` e `by_criticality` da interface nao existem na RPC. O `as unknown as` e o que cala o typecheck.

**O que o usuário vê.** Tela Fornecedores: os cinco MetricCards do topo ("Ativos", "Criticos", "DPAs vencendo", "DPAs/Certs expirados", "Reviews atrasados") exibem 0 mesmo com fornecedores cadastrados, criticos e DPA vencido na lista logo abaixo. Quem le a tela conclui que nao ha risco aberto.

**Evidência.** src/services/vendorRiskService.ts:233-237 — `const { data, error } = await supabaseExternal.rpc('get_vendor_summary', { p_workspace_id: workspaceId }); ... return data as unknown as VendorSummary;` | banco: `pg_get_function_result('get_vendor_summary')` = `TABLE(total bigint, active bigint, critical bigint, dpa_expiring bigint, reviews_overdue bigint)`, proretset = true, corpo com `RETURN QUERY SELECT COUNT(*)::bigint, ...` | consumidor: src/pages/VendorsPage.tsx:184-195 — `value={summary?.active ?? 0}`, `value={(summary?.dpa_expired ?? 0) + (summary?.certs_expired ?? 0)}`, `value={summary?.overdue_reviews ?? 0}`

**Correção.** Ler a primeira linha (`Array.isArray(data) ? data[0] : data`) e alinhar a interface aos campos que a RPC realmente devolve (`reviews_overdue`), ou trocar a RPC para `RETURNS jsonb`/`RETURNS SETOF ... ` com `.single()`.

**Refutador.** Confere no contrato. Banco: pg_get_function_result('get_vendor_summary') = TABLE(total bigint, active bigint, critical bigint, dpa_expiring bigint, reviews_overdue bigint), proretset = true -> PostgREST devolve array. src/services/vendorRiskService.ts:233-237 faz `return data as unknown as VendorSummary`. Consumidor: src/pages/VendorsPage.tsx:183-195 — os 5 MetricCards leem summary?.active/critical/dpa_expiring/dpa_expired/certs_expired/overdue_reviews, todos undefined -> `?? 0`. Confirmo tambem que dpa_expired, certs_expired, overdue_reviews e by_type/by_criticality da interface (vendorRiskService.ts:70-80) nao existem na RPC. Baixei de critico para alto por um unico motivo: public.vendors tem 0 linhas hoje, entao nao ha numero real sendo escondido ainda — o zero passa a ser mentira no instante em que cadastrarem o primeiro fornecedor.

### triggerWebhookViaEF manda o path em header, mas a edge só lê query param — o botão "Testar agora" falha em 100% dos casos

`src/services/webhookTriggerService.ts:420`

**Defeito.** O service envia o path do webhook no header `x-webhook-test-path`. A edge `webhook-receiver` resolve o endpoint por `url.searchParams.get('path')` e, sem esse parâmetro, responde 400 'Missing webhook path parameter' — o header não é lido em lugar nenhum do repo. Além disso o service devolve `status: 200` fixo, sem relação com a resposta real.

**O que o usuário vê.** Tela: `src/components/automation/WebhookManagerPanel.tsx`. O usuário abre um webhook, cola o payload de teste e clica em testar: `functions.invoke` recebe 400, lança FunctionsHttpError e o painel mostra `Falha no teste` com mensagem genérica — para qualquer webhook, sempre. O caminho de disparo de teste nunca chegou a funcionar.

**Evidência.** src/services/webhookTriggerService.ts:420-424 `await supabaseExternal.functions.invoke('webhook-receiver', { body: ..., method: 'POST', headers: { 'x-webhook-test-path': input.path } })` | supabase/functions/webhook-receiver/index.ts:31-35 `const webhookPath = url.searchParams.get('path'); if (!webhookPath) { return errorResponse(req, 'Missing webhook path parameter', 400); }` | `grep -rn "x-webhook-test-path" supabase/functions/` → nenhum resultado | status fixo em src/services/webhookTriggerService.ts:435 `status: 200` | chamada da tela em src/components/automation/WebhookManagerPanel.tsx:82-84

**Correção.** Invocar `webhook-receiver?path=<path>` (query param, como a edge espera) e devolver o status/resposta real em vez de 200 fixo.

**Refutador.** Confirmado nos dois lados. src/services/webhookTriggerService.ts:420-424 envia `headers: { 'x-webhook-test-path': input.path }` e nenhuma query string; supabase/functions/webhook-receiver/index.ts:30-34 lê `url.searchParams.get('path')` e devolve 400 'Missing webhook path parameter' quando falta. `grep -rn x-webhook-test-path supabase/ src/` só acha a própria linha 423 — ninguém lê o header. Status fixo em :435 `status: 200`. Consumidor real: src/components/automation/WebhookManagerPanel.tsx:82 e :127 (toast 'Falha no teste' no catch), renderizado por src/pages/AutomationCenterPage.tsx:111.

### startExecution insere em workflow_executions sem workspace_id — RLS recusa 100% das vezes

`src/services/workflowCheckpointService.ts:77`

**Defeito.** O insert manda apenas workflow_id, input, status e started_at. A única policy da tabela no banco é `ws_workflow_executions_all` (cmd=ALL) com WITH CHECK `workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = auth.uid())`. Com workspace_id NULL o predicado vira NULL (não TRUE) e o INSERT é recusado com 42501 — para todo usuário, inclusive o dono. Não há trigger BEFORE INSERT que preencha workspace_id (pg_trigger: nenhum trigger próprio em workflow_executions) e a coluna não tem default.

**O que o usuário vê.** Workflows → histórico de runs (WorkflowRunsHistory) → painel Time Travel → menu de um checkpoint → "Fork". WorkflowTimeTravelPanel.tsx:257 chama forkFromCheckpoint, que chama startExecution. O painel mostra "Erro ao criar fork" em toda tentativa; nunca existiu um fork criado por esta tela.

**Evidência.** Front — src/services/workflowCheckpointService.ts:77-85: `supabaseExternal.from('workflow_executions').insert({ workflow_id: workflowId, input: asJson(input), status: 'running', started_at: new Date().toISOString() })`. Banco — pg_policies: workflow_executions / ws_workflow_executions_all / ALL / with_check = `(workspace_id IN ( SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = ( SELECT auth.uid() AS uid))))`; pg_attribute+pg_attrdef: workspace_id attnotnull=false, padrao=NULL. Consumidor — src/components/workflows/WorkflowTimeTravelPanel.tsx:257 `const result = await forkFromCheckpoint({ checkpoint_id: checkpointId });`

**Correção.** Resolver o workspace do usuário (mesmo caminho de resolveWorkspaceId usado em use-workflow-persistence.ts) e enviar workspace_id (e user_id) no insert, ou passar o workspace como argumento de startExecution.

**Refutador.** Conferi os dois lados. src/services/workflowCheckpointService.ts:77-85 manda só workflow_id/input/status/started_at. No banco (pg_policies): workflow_executions tem UMA policy, ws_workflow_executions_all (cmd=ALL), with_check `workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = auth.uid())`; relrowsecurity=true; pg_attrdef não tem default para workspace_id (só updated_at=now()); pg_trigger não devolve NENHUM trigger em workflow_executions. Com workspace_id NULL o predicado é NULL, nunca TRUE — recusa para todo usuário, dono incluído (aqui não há escape por is_workspace_admin, diferente das outras tabelas). Consumidor único existe: WorkflowTimeTravelPanel.tsx:257 → handleFork → setError('Erro ao criar fork'). Baixei de crítico para alto: workflow_executions tem 0 linhas e workflow_checkpoints tem 0 linhas, então o botão Fork nunca chega a ser clicável hoje (o painel só lista checkpoints existentes) — o defeito é total, mas sem usuário atingido até a primeira gravação.

### saveCheckpoint insere em workflow_checkpoints sem workspace_id nem user_id — RLS recusa sempre

`src/services/workflowCheckpointService.ts:198`

**Defeito.** A policy de INSERT no banco exige as DUAS condições: workspace_id dentro dos workspaces do usuário E (user_id = auth.uid() OR admin). O insert não manda nenhuma das duas colunas e elas não têm default nem trigger. Toda gravação de checkpoint pelo front falha com 42501.

**O que o usuário vê.** Mesmo fluxo de fork do Time Travel: depois de criar a execução, forkFromCheckpoint (linhas 295-310) clona cada checkpoint via saveCheckpoint. Mesmo que o passo 1 fosse corrigido, a cópia do estado falharia e o fork nasceria sem nenhum checkpoint — a linha do tempo da execução forkada aparece vazia.

**Evidência.** Front — src/services/workflowCheckpointService.ts:198-212: `.from('workflow_checkpoints').insert({ execution_id, node_id, node_type, step_index, state, node_input, node_output, cost_usd, tokens_used, duration_ms, status, error })` (sem workspace_id/user_id). Banco — pg_policies: workflow_checkpoints_member_insert / with_check = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_attribute: user_id e workspace_id nullable, padrao NULL.

**Correção.** Incluir workspace_id e user_id no insert (herdando os da execução pai, que passam a ser gravados no achado anterior).

**Refutador.** src/services/workflowCheckpointService.ts:198-212: payload sem workspace_id e sem user_id. Banco: workflow_checkpoints_member_insert with_check `(workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; RLS ligada; workspace_id e user_id sem default; nenhum trigger na tabela. O conjunto decisivo é o primeiro: workspace_id NULL → NULL → AND nunca TRUE, mesmo para admin. Confere com a tabela vazia (0 linhas). Mesma ressalva de gravidade do achado anterior: único caminho de chamada é forkFromCheckpoint (:295-310), hoje inalcançável.

### saveWorkflow grava sem workspace_id/user_id que a RLS exige — criar workflow falha sempre

`src/services/workflowsService.ts:172`

**Defeito.** O `row` montado em saveWorkflow (linhas 172-181) não tem `workspace_id`, e a policy `ws_workflows_all` de `workflows` é FOR ALL com WITH CHECK `workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = auth.uid())`. Com `workspace_id` NULL (coluna nullable, sem default, e sem nenhum trigger BEFORE INSERT na tabela) o `IN` é NULL → nunca true → o INSERT é recusado com 42501. O mesmo vale para `syncWorkflowSteps` (linha 458-471): o insert manda só workflow_id/name/role/step_order/agent_id/config, enquanto `workflow_steps_member_insert` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))` — falha para qualquer usuário, admin incluso.

**O que o usuário vê.** Em /workflows (src/pages/WorkflowsPage.tsx:141 `await saveWorkflowService({...})`) o usuário abre "Novo workflow", digita nome e etapas e confirma: em vez do toast de sucesso da linha 157 cai no catch da linha 159 com a mensagem crua da RLS. Nenhum workflow pode ser criado pela tela — coerente com `select count(*) from workflows` = 0 no projeto oficial.

**Evidência.** Front — src/services/workflowsService.ts:172-183: `const row = { name: workflow.name, description: ..., config: {...}, status: ..., ...(workflow.id ? { id: workflow.id } : {}) };` + `.from('workflows').upsert(row)`; e :458-471 `nodes.map(...)` sem workspace_id/user_id + `.from('workflow_steps').insert(stepsToInsert)`. Banco (qdlnzopxrlsoljcrcmzv, leitura hoje) — pg_policy: `ws_workflows_all` polcmd='*' WITH CHECK `(workspace_id IN ( SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = ( SELECT auth.uid()))))`; `workflow_steps_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema.columns: workflows.workspace_id e workflow_steps.workspace_id/user_id nullable e `column_default` NULL; pg_trigger: nenhum trigger (nem interno) em `workflows`/`workflow_steps` que preencha as colunas.

**Correção.** Resolver o workspace antes do upsert (`getWorkspaceId()`, como fineTuningService.ts:237-240 já faz) e mandar `workspace_id` + `user_id` no row de `workflows` e em cada linha de `stepsToInsert`.

**Refutador.** Conferi os dois lados. src/services/workflowsService.ts:172-181 `const row = { name, description, config, status, ...(workflow.id ? {id} : {}) }` e :183 `.from('workflows').upsert(row).select().single()` — grep de `workspace_id` no arquivo só acha :49 (tipo) e :511 (mapper), nenhum no row. Banco (pg_policy, consulta minha hoje): `workflows` tem UMA política, `ws_workflows_all` polcmd='*', WITH CHECK `workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = (SELECT auth.uid()))`; relrowsecurity=true; information_schema: workflows.workspace_id nullable, column_default NULL; pg_trigger: 0 triggers não-internos em workflows e em workflow_steps. Com workspace_id NULL o IN é NULL → insert recusado para qualquer usuário, dono incluso. Consumidor real: WorkflowsPage.tsx:141 `await saveWorkflowService({...})`, sucesso em :154, catch em :160. `select count(*) from workflows` = 0 e `workflow_steps` = 0 (contei). syncWorkflowSteps (:458-471) idem, sem workspace_id/user_id contra `workflow_steps_member_insert`. Não documentado (grep `saveWorkflow` em docs/auditoria-front-2026-12/ = 0). Baixo de crítico para alto só porque a falha é visível (toast de erro na :160), não silenciosa — o efeito, feature de criar workflow morta, é o que o achado diz.

### isDirty invertido: save que falha marca o formulario como limpo e desabilita o botao Salvar

`src/stores/agentBuilderStore.ts:294`

**Defeito.** `isDirty: !error` inverte a semantica do flag. Quando o save falha (`error` definido), `!error` e `false` → o estado passa a 'sem alteracoes pendentes'; quando o save da certo, `isDirty` vira `true` e o builder fica eternamente marcado como nao salvo. Nao ha toast de erro no caminho generico de falha.

**O que o usuário vê.** O usuario edita o agente, o UPDATE falha (rede, RLS, conflito) e o botao Salvar fica desabilitado (`disabled={!isDirty || isSaving}`), sem nenhuma mensagem: ele nao consegue tentar de novo e as edicoes continuam so na memoria ate recarregar a pagina, quando somem. O autosave tambem para, porque so dispara se `state.isDirty` (linha 115).

**Evidência.** src/stores/agentBuilderStore.ts:292-298 `set({ isSaving: false, isDirty: !error, lastSaved: error ? undefined : now, ... })`; consumidor em src/components/agent-builder/AgentBuilderLayout.tsx:174 `disabled={!isDirty || isSaving}` e :177 (estilo 'nao salvo').

**Correção.** Trocar por `isDirty: !!error` (ou `isDirty: Boolean(error)`), e avisar o usuario quando o save falhar.

**Refutador.** src/stores/agentBuilderStore.ts:292-298 diz exatamente isso: set({ isSaving: false, isDirty: !error, lastSaved: error ? undefined : now, ... }) — com error definido, !error e false. Consumidor conferido: src/components/agent-builder/AgentBuilderLayout.tsx:174 disabled={!isDirty || isSaving}; e o handleSave em :88-90 e so `await saveAgent()`, sem catch nem toast, e o unico toast.error de saveAgent e o de workspace ausente (:183-185). Entao uma falha generica de UPDATE deixa o botao desabilitado e sem mensagem. O autosave tambem para: a guarda e `if (state.isDirty && state.agent.id)` em :115.

### Politica de ferramenta do agente nunca persiste: insert/upsert em tool_policies sem workspace_id/user_id

`src/stores/agentBuilderStore.ts:320`

**Defeito.** O payload gravado em `tool_policies` tem apenas agent_id/is_allowed/max_calls_per_run/requires_approval/config. A policy de INSERT exige workspace_id do chamador e user_id = auth.uid(); com os dois ausentes o insert e recusado sempre. Como a busca previa (linha 331) nunca acha linha (a tabela esta vazia), todo save cai no ramo do upsert, que e um INSERT ... ON CONFLICT e tambem passa pelo WITH CHECK.

**O que o usuário vê.** No Agent Builder, aba Ferramentas, o usuario habilita uma ferramenta e clica em Salvar: o agente e salvo, mas aparece o toast 'Agente salvo, mas N politica(s) de ferramenta nao foi(ram) gravada(s)' em todo save, e a permissao da ferramenta (is_allowed, requires_approval, max_calls) nao existe no banco — o guardrail de ferramenta fica sem fonte.

**Evidência.** src/stores/agentBuilderStore.ts:320-350 (payload sem workspace_id/user_id; upsert `onConflict: "agent_id,(config->>'name')"`) e 353-361 (toast de falha). Banco: `tool_policies_member_insert` with_check `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `select count(*) from tool_policies` = 0; sem trigger de preenchimento.

**Correção.** Incluir `workspace_id: workspaceId` (ja resolvido na linha 182) e `user_id: user.id` no payload de tool_policies.

**Refutador.** src/stores/agentBuilderStore.ts:320-337 — payload = { agent_id, is_allowed, max_calls_per_run, requires_approval, config }, sem workspace_id/user_id; :338-350 busca previa e upsert com onConflict "agent_id,(config->>'name')"; :353-361 toast.warning('Agente salvo, mas N politica(s) ... nao foi(ram) gravada(s)'). Banco: tool_policies_member_insert with_check identica a do cofre (workspace_id IN get_user_workspace_ids AND (user_id = auth.uid() OR is_workspace_admin)); RLS on; workspace_id/user_id nullable sem default; nenhum trigger em tool_policies; count(*)=0 — a busca previa nunca acha linha, entao todo save cai no upsert (INSERT ... ON CONFLICT, que passa pelo WITH CHECK). O guardrail de ferramenta fica sem fonte no banco, e o usuario ve o toast de falha em todo save.

### Historico de versoes do agente nunca e gravado — insert em agent_versions barrado pela RLS, so com log

`src/stores/agentBuilderStore.ts:365`

**Defeito.** O snapshot em `agent_versions` envia agent_id/version/config/system_prompt/model/created_by/change_summary/environment, mas nao `workspace_id` nem `user_id`, exigidos pela policy de INSERT. A rejeicao cai no handler de erro da promise e vira apenas `logger.error`, sem toast nem bloqueio: o save segue como sucesso.

**O que o usuário vê.** Usuario salva o agente varias vezes e depois abre o historico/rollback de versoes esperando os snapshots: a lista esta vazia. A promessa de 'auto-versioning a cada save' nao existe no banco.

**Evidência.** src/stores/agentBuilderStore.ts:365-396 `.from('agent_versions').insert({ agent_id, version, config, system_prompt, model, created_by: user.id, change_summary, environment })` e o handler `logger.error('Falha ao gravar agent_versions', ...)`. Banco: `agent_versions_member_insert` with_check `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `select count(*) from agent_versions` = 0.

**Correção.** Enviar workspace_id (do agente) e user_id no insert de agent_versions.

**Refutador.** src/stores/agentBuilderStore.ts:365-396 — .from('agent_versions').insert({ agent_id, version, config, system_prompt, model, created_by: user.id, change_summary, environment }); nao manda workspace_id nem user_id (created_by e outra coluna), e o handler de rejeicao so faz logger.error('Falha ao gravar agent_versions', ...) — o save segue como sucesso. Banco: agent_versions_member_insert with_check ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); RLS on; as duas colunas existem, nullable, sem default; nenhum trigger em agent_versions; count(*)=0. A tela de versoes (chave de cache 'agent-versions' invalidada em src/components/agent-builder/AgentBuilderLayout.tsx:84) fica sempre vazia.

## P2 — médio

### Criar notebook falha para membro que nao e owner/admin: insert em collections sem user_id

`(sem arquivo)`

**Defeito.** None

**O que o usuário vê.** None

**Evidência.** None

**Refutador.** Confirmado nos dois lados, inclusive os numeros. Front: src/services/notebooksService.ts:151-168, `.from('collections').insert({ workspace_id: workspaceId, knowledge_base_id: kbId, name: input.name.trim(), description, icon, color })` — sem user_id (linha citada correta). Consumidor existe: src/components/super-cerebro/NotebooksTab.tsx:6,23 `useCreateNotebook(workspaceId)`, submit em :36-44 e sugestoes em :64. Banco: collections_member_insert WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity=true; user_id e nullable, sem default. Checei a defesa obvia e ela nao salva: o unico trigger BEFORE INSERT da tabela e collections_fill_workspace_trg, e li o prosrc — ele so preenche workspace_id a partir de knowledge_bases, nunca user_id. is_workspace_admin(uuid,uuid) = owner da workspace OU role in ('owner','admin'). `select role, count(*) from workspace_members` = admin 11, workspace_admin 1, e o unico membro fora de ('owner','admin') esta na workspace 843ffdc3-22b8-4e56-98c3-0a60cef3a6ba com owner_id NULL — para ele a criacao esta quebrada hoje. Atinge 1 de 12 usuarios, por isso medio e o teto, nao mais.

### Criar canvas falha pelo mesmo motivo: insert grava created_by mas nao user_id

`(sem arquivo)`

**Defeito.** None

**O que o usuário vê.** None

**Evidência.** None

**Refutador.** Confirmado; so a linha esta errada (arquivo tem 175 linhas, nao :261-271): o insert real e src/services/canvasesService.ts:109-119, `.insert({ notebook_id, workspace_id: input.workspaceId, created_by: uid, name: input.name ?? 'Novo canvas', nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } })`, com o uid vindo de :106-108 (`supabase.auth.getSession()`), gravado em created_by e nunca em user_id. Banco: notebook_canvases_member_insert WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; a coluna user_id existe, e nullable, sem default, e o unico trigger e trg_notebook_canvases_updated_at (BEFORE UPDATE) — nada preenche user_id, como o achado diz. `select count(*) from notebook_canvases` = 0, e a mensagem 'Falha ao criar canvas' esta mesmo em CanvasesPanel.tsx:27. Mesmo recorte do achado 7: quebra para o unico membro nao-admin (workspace_admin, workspace sem owner_id).

### AuthContext lê user_roles com maybeSingle em chave que não é única por usuário: o gate de MFA do admin é pulado em silêncio

`src/contexts/AuthContext.tsx:140`

**Defeito.** A unicidade de `user_roles` é `(user_id, workspace_id)`, então um usuário com acesso a dois workspaces tem duas linhas. O código filtra só por `user_id` e usa `.maybeSingle()`, que devolve erro (PGRST116) quando vem mais de uma linha — e o erro é descartado na desestruturação (`const { data: roleData }`, sem `error`). Com `roleData` null, o teste `roleData?.role_key === 'workspace_admin'` dá falso e o bloco que exige segundo fator do admin (`is_mfa_valid_for_role`, :159-167) nem roda. Em um workspace só, ainda assim a role vem de uma linha arbitrária, podendo ser a de outro workspace.

**O que o usuário vê.** Tela: login (`src/pages/...`/AuthProvider) + `pendingMfaSetup` gate. Um admin que passe a ter acesso a um segundo workspace loga sem TOTP e entra no produto sem o gate de ativação de MFA — a tela não mostra nada de errado. Hoje é latente: `select count(*) from user_roles` = 9 linhas / 9 usuários distintos, nenhum com mais de uma. Vira real no primeiro usuário multi-workspace.

**Evidência.** src/contexts/AuthContext.tsx:140-144 `const { data: roleData } = await supabase.from('user_roles').select('role_key').eq('user_id', data.user.id).maybeSingle();` (erro não lido) e :156 `if (roleData?.role_key === 'workspace_admin') {` | banco: `CREATE UNIQUE INDEX user_roles_user_workspace_uidx ON public.user_roles USING btree (user_id, workspace_id)` — não há índice único só por user_id | comparar com :148-150, onde o mesmo arquivo trata corretamente retorno set-returning: `const row = Array.isArray(status) ? status[0] : status;`

**Correção.** Filtrar também pelo workspace ativo e ler o `error`; ou trocar por `.select('role_key').eq('user_id', id)` + checar se alguma linha é workspace_admin, nunca deixando um erro de leitura virar "não é admin".

**Refutador.** Linhas conferem: src/contexts/AuthContext.tsx:140-144 (`.eq('user_id', ...).maybeSingle()` com o `error` descartado na desestruturação) e :156 (`if (roleData?.role_key === 'workspace_admin')`, que guarda o bloco de is_mfa_valid_for_role em :159-167). Banco: `user_roles_user_workspace_uidx UNIQUE (user_id, workspace_id)` e nenhum índice único só por user_id — dois workspaces = duas linhas = PGRST116 = roleData null = gate pulado. Mantive como latente: medi `user_roles` = 9 linhas / 9 user_id distintos, nenhum com duas. Vira real no primeiro usuário multi-workspace.

### "Workflow salvo" sem checar se alguma linha foi atualizada

`src/hooks/useAgentWorkflows.ts:104`

**Defeito.** updateWorkflow e deleteWorkflow chamam update/delete sem `.select()` e tratam ausência de erro como sucesso. Quando a RLS não casa, o PostgREST devolve 204 sem erro e zero linhas afetadas — o hook dispara toast de sucesso. Agrava: createWorkflow grava created_by mas não user_id, e a policy de UPDATE/DELETE pede `user_id = auth.uid() OR is_workspace_admin(...)`, então linhas criadas pelo app ficam com user_id NULL e só admin consegue alterá-las.

**O que o usuário vê.** OrchestratorModule (src/components/agent-builder/modules/OrchestratorModule.tsx:77 e 251): um membro não-admin arrasta nós, renomeia, vê 'Workflow salvo' e perde tudo ao recarregar. O mesmo em 'Workflow removido' — o workflow continua lá depois do refetch.

**Evidência.** Front: src/hooks/useAgentWorkflows.ts:104-108 `.from('agent_workflows').update(patch as never).eq('id', id)` sem select, 112 `toast.success('Workflow salvo')`; 118-121 delete + 124 `toast.success('Workflow removido')`; 71-83 insert com `created_by: u.user.id` e sem user_id. Banco: `agent_workflows_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `agent_workflows_member_delete` igual; is_workspace_admin(uid, ws) = dono da workspace ou workspace_members.role IN ('owner','admin').

**Correção.** Usar `.select('id')` no update/delete e tratar retorno vazio como erro; gravar user_id no insert.

**Refutador.** Mecânica confirmada: src/hooks/useAgentWorkflows.ts:175-178 update sem `.select()`, 183 `toast.success('Workflow salvo')`; 190 delete sem select, 195 `toast.success('Workflow removido')`; 144-152 insert com `created_by: u.user.id` e sem user_id. Banco: `agent_workflows_member_update` e `_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; user_id nullable sem DEFAULT e sem trigger BEFORE INSERT. Consumidor: OrchestratorModule.tsx:76-77 (handleSave) e 251 (rename inline). CORRIJO o cenário: um membro não-admin não consegue sequer CRIAR workflow — o WITH CHECK de INSERT exige `user_id = auth.uid()` e o hook manda só created_by, então o insert dele falha com erro visível; o toast verde falso só acontece com workflow criado por admin/dono e editado por membro. Baixo alto→medio: agent_workflows tem 0 linhas hoje (medido) e o caminho exige um workspace com admin + membro.

### Widget de automacao do dashboard mostra 0 e 'Tudo em dia' quando os servicos falham

`src/hooks/useAutomation.ts:43`

**Defeito.** As quatro leituras entram num Promise.allSettled e cada rejeicao vira `null` sem tocar em `error`, que fica preso em null. O `catch` externo nunca dispara (allSettled nao rejeita). O hook devolve 'carregou com sucesso, tudo zero' para falha de RLS, rede ou edge fora do ar.

**O que o usuário vê.** No dashboard, o card Automation Center mostra Agendamentos 0, Execucoes (24h) 0 com '0% sucesso', Notificacoes 0 com '0% entregues' e Credenciais 0 com o subtitulo 'Tudo em dia' em verde — exatamente o mesmo visual de um ambiente saudavel e ocioso. Credencial vencida nao gera alerta porque `expiring_soon`/`rotation_due` vem de um objeto nulo.

**Evidência.** FRONT src/hooks/useAutomation.ts:43-58: `const [schedules, notifications, executions, vault] = await Promise.allSettled([...])` seguido de `schedules.status === 'fulfilled' ? schedules.value : null` nos quatro, e `setError(null)` na linha 58 mesmo com as quatro rejeitadas. CONSUMO src/components/automation/AutomationOverviewWidget.tsx:35-61 (`data.schedules?.active_schedules ?? 0`, `(data.executions?.success_rate ?? 0).toFixed(0)}% sucesso`, `data.vault?.rotation_due ? ... : 'Tudo em dia'`) e :64-67 (`hasAlerts`). O widget nao tem estado de erro.

**Correção.** Guardar os motivos das rejeicoes (`.reason`) e expor por metrica: o widget precisa diferenciar 'zero medido' de 'nao consegui ler' (um tracinho ou icone de indisponivel, como o `disponibilidade` de rateLimitInsightsService.ts).

**Refutador.** Conferi a cadeia inteira. src/hooks/useAutomation.ts:43-58: Promise.allSettled dos quatro, cada um vira `null` no `status === 'fulfilled' ? ... : null`, e `setError(null)` na :58; o catch da :59 so pega erro fora do allSettled. Os quatro servicos de fato rejeitam (nao engolem): cronSchedulerService.ts:404 `if (error) throw error`, notificationEngineService.ts:262, executionHistoryService.ts:313, e getVaultStats (credentialVaultService.ts:323) depende de listCredentials. Consumo: src/components/automation/AutomationOverviewWidget.tsx:16 destrutura so `{ data, loading }` — `error` nao aparece nenhuma vez no arquivo (grep 'error' = 0 ocorrencias) — e :35-61 produz 'Agendamentos 0', '0% sucesso', '0% entregues' e `data.vault?.rotation_due ? ... : 'Tudo em dia'`. Renderizado em src/pages/DashboardPage.tsx:525.

### useBillingData monta 4 semanas de 30 dias com dados de 7: o gráfico mostra custo real zerado em S1–S3

`src/hooks/useBillingData.ts:322`

**Defeito.** A única consulta a usage_records filtra `created_at >= weekAgo` (7 dias). O laço da projeção, porém, começa em `monthAgo` (30 dias) e recorta 4 janelas de 7 dias sobre o MESMO array já restrito a 7 dias. As semanas S1, S2 e S3 (dias -30 a -9) não têm como conter registro nenhum, então `real` sai 0 por construção; e como S4 termina em now-2d, os dois últimos dias não entram em nenhuma semana.

**O que o usuário vê.** No Billing do agente, no bloco "Histórico de Tendência", a linha azul "Real" encosta em $0.00 nas três primeiras semanas e só sobe na quarta, mesmo com custo lançado no mês inteiro. A pessoa lê como queda de consumo ou como mês quase todo sem custo.

**Evidência.** src/hooks/useBillingData.ts:266 `.gte('created_at', weekAgo.toISOString())` (weekAgo = now − 7d, linha 259) contra a linha 322 `const weekStart = new Date(monthAgo.getTime() + w * 7 * 24 * 60 * 60 * 1000);` (monthAgo = now − 30d, linha 260) e a linha 330 `const weekRecords = (records ?? []).filter(...)` — o filtro das semanas roda sobre `records`, que é o resultado da consulta de 7 dias. Consumidor: src/components/agent-builder/modules/BillingModule.tsx:530 `data={billing.projection}` com a série `{ dataKey: 'real', name: 'Real' }` sob o subtítulo "Uso real vs Tendência".

**Correção.** Buscar usage_records desde `monthAgo` (uma consulta só serve às duas contas) e manter o recorte de 7 dias apenas para dailyUsage/avgDaily, ou reduzir a projeção à janela realmente consultada.

**Refutador.** Substância confirmada, linhas citadas erradas: src/hooks/useBillingData.ts tem 173 linhas — não existem as linhas 266, 322, 330 nem 259-260. O que existe de fato: :58-59 `weekAgo = now − 7d` e `monthAgo = now − 30d`; :62-66 a única consulta a usage_records com `.gte('created_at', weekAgo.toISOString())`; :120-122 o laço `for (let w = 0; w < 4; w++)` com `weekStart = new Date(monthAgo.getTime() + w * 7 * 24 * 60 * 60 * 1000)`; :129-132 `const weekRecords = (records ?? []).filter(...)` filtrando o MESMO array de 7 dias. Logo S1–S3 (dias −30 a −9) são 0 por construção, e S4 termina em now−2d, deixando os dois últimos dias fora. Consumidor conferido e exato: src/components/agent-builder/modules/BillingModule.tsx:530 `data={billing.projection}`, módulo carregado em src/pages/AgentBuilder.tsx:83-85/:134. Gravidade medio (não alto): usage_records está com 0 linhas, então hoje o gráfico é zero inteiro; a conta errada aparece assim que houver custo lançado.

### Falha no billing vira custo R$ 0,00 apresentado como medição: nenhum consumidor lê `error`/`loading`

`src/hooks/useBillingData.ts:355`

**Defeito.** O catch preserva o estado anterior (`...prev`, que nasce todo em zero) e só preenche o campo `error`. O único consumidor do hook não referencia `error` nem `loading` em lugar nenhum — lê apenas os números. Qualquer falha (RLS, rede, timeout) é indistinguível de "nenhum custo no período".

**O que o usuário vê.** No Billing do agente, com a consulta falhando, os cartões mostram "Total da semana $0.00", "Média diária $0.00" e "Projeção do mês $0", e os gráficos aparecem vazios — sem spinner, sem aviso. A pessoa toma decisão de custo em cima de um zero que é erro de leitura.

**Evidência.** src/hooks/useBillingData.ts:355-363 — `catch (err) { ... setData((prev) => ({ ...prev, loading: false, error: err instanceof Error ? err.message : 'Failed to load billing data' })); }` com o comentário "Fallback to zeros instead of crashing". Consumidor: src/components/agent-builder/modules/BillingModule.tsx:52-54 `const totalWeek = billing.totalWeek; const avgDaily = billing.avgDaily; const projectedMonth = billing.projectedMonth;` — `grep -n "loading\|error" BillingModule.tsx` não devolve nenhuma linha, ou seja os dois campos nunca são lidos.

**Correção.** Renderizar estado de carregamento e de erro no BillingModule a partir de `billing.loading` / `billing.error` (o hook já expõe os dois), em vez de mostrar os zeros como valor medido.

**Refutador.** Substância confirmada; a linha do hook está errada (355 não existe em arquivo de 173 linhas). O catch real está em src/hooks/useBillingData.ts:154-162: `catch (err) { if (!cancelled) { // Fallback to zeros instead of crashing  setData((prev) => ({ ...prev, loading: false, error: err instanceof Error ? err.message : 'Failed to load billing data' })) } }` — e o estado inicial (:41-50) nasce com totalWeek/avgDaily/projectedMonth em 0, logo `...prev` devolve zeros. Consumidor conferido com linhas exatas: src/components/agent-builder/modules/BillingModule.tsx:52-54 `const totalWeek = billing.totalWeek; const avgDaily = billing.avgDaily; const projectedMonth = billing.projectedMonth;`; grep de `loading|error` nesse arquivo só devolve as linhas 5/22/44/52-54/180/213/303/309/530 — nenhuma referência a `billing.loading` ou `billing.error`. Gravidade medio pelo mesmo motivo do item anterior: usage_records vazia hoje.

### Falha de rede/RLS nas notificações vira "Nenhuma notificação"

`src/hooks/useNotifications.ts:29`

**Defeito.** O catch zera a lista e o contador e não expõe estado de erro; getInAppNotifications faz `throw error`, então qualquer 401/403/RLS/queda de rede é apresentada como ausência de notificação. Em markAllAsRead o contador vai a zero sem olhar o retorno de markAllRead (que devolve o número de linhas realmente atualizadas).

**O que o usuário vê.** Sino do header (src/components/shared/NotificationBell.tsx:14 e 61-65): o usuário abre o sino durante uma falha e lê 'Nenhuma notificação' — nunca sabe que havia alerta. Em 'Marcar todas', se a RLS atualizar 0 linhas o badge zera e volta no poll seguinte (30s).

**Evidência.** Front: src/hooks/useNotifications.ts:29-33 `} catch { // Table may not exist — silently return empty; setNotifications([]); setUnreadCount(0); }` e 54-61 `await markAllRead(user.id); ... setUnreadCount(0)`. Outro lado: src/services/notificationEngineService.ts:207-209 `const { data, error } = await query; if (error) throw error;` e 212-222 markAllRead devolve `data?.length ?? 0`, retorno ignorado pelo hook. A tabela notifications existe e tem RLS por workspace/recipient.

**Correção.** Expor `error` no retorno do hook (e renderizar no sino) em vez de devolver lista vazia; usar o número de linhas devolvido por markAllRead para decidir o badge.

**Refutador.** Front: src/hooks/useNotifications.ts:29-32 `} catch { setNotifications([]); setUnreadCount(0); }` sem expor erro, e 54-60 `await markAllRead(user.id); ... setUnreadCount(0)` ignorando o retorno. Outro lado: src/services/notificationEngineService.ts:207-209 `if (error) throw error` e 212-222 markAllRead devolvendo `data?.length ?? 0`. Tela: NotificationBell.tsx:14 destrutura só notifications/unreadCount/loading/markOneRead/markAllAsRead (não há campo de erro a destruir) e 62-66 renderiza 'Nenhuma notificação'. Tabela notifications existe com RLS por workspace/recipient. Baixo alto→medio: notifications tem 0 linhas hoje, então nenhuma notificação real está sendo escondida — o defeito é o mascaramento do 401/403/rede, não perda de dado existente.

### Médias de observabilidade calculadas sobre a página de 20 traces e erro que não chega à tela

`src/hooks/useTracesData.ts:90`

**Defeito.** avgLatency, avgCost e successRate são calculados só sobre o recorte `range(offset, offset+limit-1)` (limit 20) enquanto `total` vem de count exact, então o hook devolve uma média de 20 execuções ao lado de um total de milhares. Além disso o catch só preenche `error`, e o consumidor não lê esse campo: a falha vira métrica zerada. No caso vazio successRate sai 100.

**O que o usuário vê.** Agent Builder → aba Observabilidade (src/components/agent-builder/modules/ObservabilityModule.tsx:78): com falha de RLS/rede a tela mostra 'Execuções 0 · Taxa de Sucesso 0% · Latência Média 0ms · Custo Total $0.0000' como se fosse medição, sem aviso; com histórico grande, 'Latência Média' e 'Custo Total' são apenas dos 20 traces mais recentes.

**Evidência.** Front: src/hooks/useTracesData.ts:70-71 `.select('*', { count: 'exact' }).range(offset, offset + limit - 1)` com limit 20 (linha 51), 90-94 reduções sobre `traces` (a página) e `successRate ... : 100`, 101 `total: count || traces.length`; ObservabilityModule.tsx:84 usa só `tracesData.avgLatency` e 79 `tracesData.traces` — `error`, `loading` e `total` nunca são lidos (grep em tracesData. devolve apenas as linhas 79 e 84). Banco: trace_events tem data/created_at e o filtro `data->>agent_id` casa com o que o exportador grava (src/lib/tracing/tracingExporters.ts:20-22) — o defeito é de recorte/erro, não de contrato.

**Correção.** Agregar no banco (RPC/view por agente) ou expor claramente que a métrica é da página; e renderizar `error`/`loading` no módulo em vez de zeros.

**Refutador.** Front: src/hooks/useTracesData.ts:277 `limit = 20` por padrão, 293-297 `.select('*', { count: 'exact' }).range(offset, offset + limit - 1)`, 315-320 médias sobre `traces` (a página) e 327 `total: count || traces.length`. Grep meu em ObservabilityModule.tsx: `tracesData.` aparece só nas linhas 79 e 84 — `error`, `loading` e `total` nunca são lidos; confirma. O ponto fica até mais forte do que o achado diz: a linha 137-139 mostra 'Execuções' = `String(traces.length)`, isto é, no máximo 20, enquanto o `count: 'exact'` já disponível é descartado. Duas correções: (1) o `successRate: 100` do caso vazio nunca chega à tela — o módulo calcula o seu próprio nas linhas 81-87 e mostra 0%; (2) 'Custo Total' também é soma da página, calculada no módulo (linha 80), não no hook.

### Check de "Canal de deploy configurado" ignora o flag enabled e infla o score de prontidao

`src/lib/agentReadiness.ts:69`

**Defeito.** O check `deploy` passa com `deploy_channels.length > 0`, sem olhar `enabled` — divergindo de todos os outros consumidores do mesmo campo, que exigem canal habilitado. Os checks vizinhos do proprio arquivo (`tools` :44 e `guardrails` :50) usam `.some(t => t.enabled)`, entao a inconsistencia e so neste. Como `DeployModule.updateChannel` persiste o array inteiro (incluindo os canais default desligados) assim que o usuario mexe em qualquer switch, o array fica com itens e nenhum habilitado.

**O que o usuário vê.** Tela: Agent Builder > badge de prontidao no cabecalho (src/components/agent-builder/ReadinessBadge.tsx) e wizard de criacao (CreateAgentWizard.tsx:262). O usuario abre a aba Deploy e desliga o canal API (o unico default habilitado). A partir dai: o painel Blueprint marca o item de canais como NAO ok e a publicacao no OpenClaw nao encontra canal habilitado, mas o badge continua contando o ponto de "Canal de deploy configurado" — 1 ponto em 12, suficiente para o rotulo saltar de "Quase la" para "Pronto" (score >= 9 vem de 11/12 acertos).

**Evidência.** src/lib/agentReadiness.ts:68-71 `passed: ((agent as { deploy_channels?: unknown[] }).deploy_channels ?? []).length > 0 || !!(agent as { deploy_channel?: unknown }).deploy_channel,`. Outro lado, mesmo campo com criterio diferente: src/components/agent-builder/modules/BlueprintModule.tsx:79 `ok: agent.deploy_channels.filter((c) => c.enabled).length > 0`; src/components/agent-builder/modules/DeployModule.tsx:602 `ok: agent.deploy_channels.some((c) => c.enabled)`; src/lib/openclawCompiler.ts:134 `const enabledChannels = (a.deploy_channels ?? [])` (filtra por enabled). Persistencia dos canais desligados: DeployModule.tsx:225-227 `const updated = channels.map((c) => (c.id === id ? { ...c, ...partial } : c)); updateAgent({ deploy_channels: updated });` com `channels` vindo de :149 `agent.deploy_channels.length > 0 ? agent.deploy_channels : DEFAULT_CHANNELS`.

**Correção.** Trocar por `(agent.deploy_channels ?? []).some((c) => c.enabled)`, igual ao Blueprint e ao compilador do OpenClaw.

**Refutador.** Confirmado nos dois lados. agentReadiness.ts:68-71 `passed: ((agent as { deploy_channels?: unknown[] }).deploy_channels ?? []).length > 0 || !!(agent as { deploy_channel?: unknown }).deploy_channel` — sem `enabled`, ao contrario dos vizinhos :44 `(agent.tools ?? []).some(t => t.enabled)` e :50 idem guardrails. Outro lado com criterio diferente, conferido: BlueprintModule.tsx:79 `ok: agent.deploy_channels.filter(c => c.enabled).length > 0`, DeployModule.tsx:601-602 `ok: agent.deploy_channels.some(c => c.enabled)`, agentBuilderStore.ts:636 `Canais: ${a.deploy_channels.filter(c => c.enabled).length}`. O cenario e permitido pela UI: DEFAULT_CHANNELS tem `ch-api` como UNICO `enabled: true` (DeployModule.tsx:63-69; web/whatsapp/slack/telegram/email/discord/bitrix/hfspace todos false) e `updateChannel` (:225-227) persiste o array inteiro vindo de :149 `agent.deploy_channels.length > 0 ? agent.deploy_channels : DEFAULT_CHANNELS` — desligar o API grava 10 canais, nenhum habilitado. Efeito visivel nao fica so no limiar 11/12: ReadinessBadge.tsx:52-67 renderiza cada check com `Check`/`X`, entao 'Canal de deploy configurado' aparece com ✓ verde riscado em qualquer score enquanto a aba Deploy e o Blueprint dizem o contrario. Mantenho medio (indicador errado, nao perda de dado).

### Item 'Audit trail ativo' do score de prontidão é `passed: true` fixo e vale 3 dos 100 pontos que liberam publicar

`src/lib/agentReadinessScore.ts:209`

**Defeito.** O item é escrito como `passed: true` literal, sem olhar nada do agente: aparece sempre como atendido na aba Prontidão e soma 3 pontos incondicionais no mesmo número que o Deploy usa como gate de publicação (PRODUCTION_READY_THRESHOLD = 80). Na mesma conta, dois itens de Testing (6 pontos) são inalcançáveis: `last_test_results` nunca é gravado em lugar nenhum do app (só lido), então '≥1 bateria executada' e 'Accuracy >80%' nunca passam.

**O que o usuário vê.** Usuário abre um agente recém-criado, sem guardrail, sem teste e sem logging: a aba Prontidão mostra score 3/100 e, na categoria Guardrails, 'Audit trail ativo' com check verde — os 3 pontos são exatamente esse item falso. Quem lê o painel entende que a trilha de auditoria do agente está ligada e medida; não está. O mesmo total é o que o DeployModule compara com 80 para liberar a publicação.

**Evidência.** src/lib/agentReadinessScore.ts:209 `{ label: 'Audit trail ativo', passed: true, weight: 3, is_blocker: false },` · GATE src/components/agent-builder/modules/DeployModule.tsx:152-153 `const readiness = useMemo(() => computeReadiness(agent), [agent]); const notProductionReady = readiness.total < PRODUCTION_READY_THRESHOLD;` · Execução verificada (bundle esbuild de computeReadiness com agente vazio): `READINESS total= 3 guardrails= [{Prompt injection ativo,false,5},{≥5 guardrails ativos,false,4},{PII redaction ativo,false,3},{Audit trail ativo,true,3}]` · Pontos inalcançáveis: src/lib/agentReadinessScore.ts:229,235 (`!!agent.last_test_results`, `(agent.last_test_results?.accuracy ?? 0) > 80`) — grep de `last_test_results` em src/ só acha leitura (agentTypes.ts:382, TestingModule.tsx:384-399, este arquivo), nenhuma escrita.

**Correção.** Derivar o item de um sinal real (ex.: `agent.logging_enabled` + a configuração de audit_trail das memórias, que já existe em MemoryGovernance.audit_trail) ou remover o item e baixar o `max` de Guardrails para 12, para o 100 continuar somando. Os 6 pontos de Testing só fazem sentido depois que alguma tela gravar `last_test_results`.

**Refutador.** src/lib/agentReadinessScore.ts:209 é literalmente `{ label: 'Audit trail ativo', passed: true, weight: 3, is_blocker: false },` — nenhum campo do agente é lido. O item é renderizado: src/components/agent-builder/modules/ReadinessModule.tsx:84-87 `cat.items.map(...)` com `{item.passed ? '✅' : '❌'}`, então sempre aparece ✅. O mesmo total alimenta o gate: src/components/agent-builder/modules/DeployModule.tsx:152-153 `computeReadiness(agent)` + `readiness.total < PRODUCTION_READY_THRESHOLD` e :160-165 bloqueia o publish. Confirmei também os 6 pontos inalcançáveis de Testing: :229 `!!agent.last_test_results` e :235 `accuracy > 80`, e grep de last_test_results em src/ só devolve leitura (agentTypes.ts:382, TestingModule.tsx:384-399, o próprio score) — nenhuma escrita.

### Plano, limite e nome do workspace sao inventados quando a linha de `workspaces` nao e legivel

`src/lib/agentService.ts:286`

**Defeito.** A policy de SELECT de `workspaces` e `owner_id = auth.uid()` (unica policy de leitura, medida no banco: `workspaces_all`, cmd ALL, using `(owner_id = (SELECT auth.uid()))`). Quem e MEMBRO e nao dono nao enxerga a linha. Como a leitura usa `.maybeSingle()`, o resultado e `data: null` SEM erro, e a funcao devolve valores fabricados como se fossem medidos. O `error` das tres consultas tambem e descartado (nenhuma e verificada), entao falha de rede produz o mesmo resultado.

**O que o usuário vê.** Usuario convidado para um workspace Enterprise (fluxo de `src/components/dialogs/InviteMemberDialog.tsx`) abre qualquer pagina: a barra lateral (`src/components/layout/AppSidebar.tsx:319` consome `getWorkspaceInfo`) mostra o workspace com nome 'Meu Workspace', selo 'Free' e 'Limit 5' em vez do nome e do plano reais — e o aviso de cota aparece a partir de 4 agentes (AppSidebar.tsx:480 `usage >= 80 && planLabel === 'Free'`).

**Evidência.** src/lib/agentService.ts:275-290 `.from('workspaces').select('name, plan, max_agents')...maybeSingle()` e depois `name: workspace?.name ?? 'Meu Workspace', plan: (workspace?.plan ?? 'free'), maxAgents: workspace?.max_agents ?? 5`. Banco (MCP FATOR X V2, pg_policies de public.workspaces): policy `workspaces_all` cmd ALL using `(owner_id = (SELECT auth.uid() AS uid))`; policy `members_select` de workspace_members permite ao membro ler so a propria linha de membership. Consumidor: src/components/layout/AppSidebar.tsx:477-478 `<span>{agentCount} Agentes</span><span>Limit {maxAgents}</span>`.

**Correção.** Separar 'nao achei' de 'nao pude ler': devolver `plan/maxAgents/name` como `null` quando `workspace` vier nulo (e propagar o `error` das tres consultas), com a UI exibindo 'plano indisponivel' em vez de 'Free'. Em paralelo, criar policy de SELECT em `workspaces` para membros (`id in (select get_user_workspace_ids(auth.uid()))`), que e o que o resto do app assume.

**Refutador.** Codigo confere: src/lib/agentService.ts:275-279 `.from('workspaces').select('name, plan, max_agents').eq('id', workspaceId).maybeSingle()` sem destruturar `error`, e :286-288 `name: workspace?.name ?? 'Meu Workspace', plan: (workspace?.plan ?? 'free'), maxAgents: workspace?.max_agents ?? 5`. As tres consultas (:268, :275, :281) descartam o `error`. RLS confere (pg_policies, projeto qdlnzopxrlsoljcrcmzv): unica policy de leitura de `public.workspaces` e `workspaces_all`, cmd ALL, using `(owner_id = (SELECT auth.uid()))` — membro nao-dono nao enxerga a linha. Consumidor confere: src/components/layout/AppSidebar.tsx:319 `getWorkspaceInfo().then((info) => info && setWsInfo(info))` (sem catch), :327-331 planLabel/maxAgents/usage, :477-478, :480. Existe hoje 1 membro que nao e dono do proprio workspace (medido: 12 workspaces, 12 memberships, 1 membro nao-dono). DERRUBO o cenario escrito: nao ha workspace Enterprise nem limite diferente de 5 — todos os 12 workspaces tem `plan='free'` e `max_agents=5` (medido), e o unico membro nao-dono esta em 'Workspace Padrao' (plan free, max_agents 5, role workspace_admin). Logo hoje o unico valor visivelmente errado e o NOME ('Meu Workspace' no lugar de 'Workspace Padrao'); selo 'Free', 'Limit 5' e o aviso de cota coincidem por acaso com a realidade. Tambem corrijo a evidencia: `members_select` de workspace_members nao limita o membro a propria linha — e `workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))`. Por isso rebaixo de alto para medio: defeito real (nome fabricado + erro engolido), impacto hoje bem menor que o descrito.

### Métrica 'Memória usada' das regras de alerta é inventada a partir do hash do id do trace

`src/lib/alertMetrics.ts:43`

**Defeito.** `deriveMemoryMb` usa `metadata.memory_mb` quando existe e, quando não existe, devolve `200 + (hash(trace.id) % 800)` — número fabricado entre 200 e 1000 MB. Nada no produto grava `memory_mb` em `agent_traces.metadata`: a coluna `memory_mb` só existe em `code_executions` (outro fluxo). Ou seja, 100% dos valores da métrica `memory_mb` são sintéticos, e alimentam avaliação de regra de alerta como se fossem medição. Pior: o catálogo de regras já vem com 'Memória excedida' (> 800 MB) habilitada, e como o agregador padrão é `max` sobre a janela, basta um trace com hash alto para a regra disparar.

**O que o usuário vê.** Assim que houver traces (a tabela está vazia hoje, 0 linhas), o usuário abre /agents/:id/alerts, cria a regra do template 'Memória excedida' (ou abre o editor/simulador): o cartão mostra 'Memória usada' com valor em MB, a regra aparece como disparada e o simulador de 24h pinta buckets violados. O número não veio de medição nenhuma — muda só se o id do trace mudar.

**Evidência.** src/lib/alertMetrics.ts:42-50 `/** Deterministic memory_mb fallback when metadata.memory_mb is missing. */ ... let h = 0; for (...) h = (h * 31 + t.id.charCodeAt(i)) | 0; return 200 + (Math.abs(h) % 800); // 200..1000 MB` e :96-100 (`case 'memory_mb'` usa `traces.map(deriveMemoryMb)`) · TEMPLATE src/services/alertRulesService.ts:211-218 `name: 'Memória excedida' ... metric: 'memory_mb', aggregation: 'max', operator: '>', threshold: 800 ... is_enabled: true` · AVALIAÇÃO src/services/alertRulesService.ts:243 `const value = computeMetric(rule.metric, rule.aggregation, window);` consumido em src/pages/AgentAlertsPage.tsx:94 `if (evaluateRule(r, traces).triggers) set.add(r.id);` e em AlertSimulationPanel.tsx:20-24 · CONTRATO: grep `memory_mb` em src/ e supabase/ só encontra a coluna de `code_executions` (migrations 20260417002933:12, 20261126220000:698) — nenhuma escrita em `agent_traces.metadata`; consulta no banco: `select count(*) filter (where metadata ? 'memory_mb'), count(*) from public.agent_traces` → 0 / 0.

**Correção.** Remover o fallback: quando `metadata.memory_mb` não existir, a métrica não tem amostra — devolver ausência (e a UI mostrar 'sem instrumentação' e impedir criar/disparar regra), em vez de número derivado do id. Enquanto a instrumentação não existir, tirar 'Memória excedida' dos templates habilitados.

**Refutador.** Código confirmado: src/lib/alertMetrics.ts:42-50 devolve `200 + (Math.abs(h) % 800)` a partir do hash de t.id quando metadata.memory_mb não existe, e :96-99 usa `traces.map(deriveMemoryMb)`. Template habilitado confirmado em src/services/alertRulesService.ts:210-215 (metric memory_mb, agg max, > 800, is_enabled: true) e avaliação em :241-248 → src/pages/AgentAlertsPage.tsx:90-96. Contrato confirmado: grep de memory_mb em src/ e supabase/ só acha a coluna de code_executions (migrations 20260417002933:12, 20261126220000:698) e o sandbox/code-interpreter — nada escreve em agent_traces.metadata. Rebaixei de alto para médio porque hoje não há efeito observável: `select count(*) from public.agent_traces` = 0 e computeMetric devolve 0 com janela vazia (alertMetrics.ts:60), então a regra só passa a mostrar número fabricado quando houver traces. Não achei isso documentado em docs/ nem no ESTADO-ATUAL.md.

### removeMCPServer ignora o erro do delete e o painel passa a URL no lugar do id — toast verde sem apagar nada

`src/lib/mcp/mcpRegistry.ts:262`

**Defeito.** A função faz duas chamadas sem conferir resultado: o `.select('url').eq('id', serverId).single()` desestrutura só `data` (descarta `error`) e o `.delete().eq('id', serverId)` não desestrutura nada. supabase-js não lança em erro de PostgREST — devolve `{ data, error }`. Então qualquer falha (id inválido, RLS barrando, 0 linhas afetadas) faz a função resolver normalmente, e quem chamou entende como sucesso. O chamador agrava: MCPServersPanel passa `server.url`, não o id, para um `.eq('id', ...)` sobre coluna uuid — o PostgREST responde 400 `invalid input syntax for type uuid`, o erro é descartado, `url` fica undefined e o delete seguinte vai com `id=eq.undefined`, também 400 e também descartado.

**O que o usuário vê.** Settings → painel MCP Servers → ícone de lixeira num servidor. O usuário vê o toast verde "Server removido" e a linha some da tela (filtro só no estado local, MCPServersPanel.tsx:54). Ao recarregar a página o servidor reaparece, porque nada foi apagado no banco. Mesmo na página /mcp-servers, que passa o id correto (MCPServersPage.tsx:64), um delete barrado pela RLS devolve 0 linhas sem erro e a UI confirma remoção que não aconteceu.

**Evidência.** src/lib/mcp/mcpRegistry.ts:262-273: `const { data } = await supabaseExternal.from('mcp_servers').select('url').eq('id', serverId).single();` … `await supabaseExternal.from('mcp_servers').delete().eq('id', serverId);` — nenhum `error` lido, nenhum `count` pedido. Chamador — src/components/settings/MCPServersPanel.tsx:51-57 `const handleRemove = async (url: string) => { await removeMCPServer(url); setServers(prev => prev.filter(s => s.url !== url)); toast.success('Server removido'); }` e :131 `onClick={() => handleRemove(server.url)}`. Banco — `mcp_servers.id` é `uuid NOT NULL default gen_random_uuid()`, então `eq('id', '<url>')` é erro de sintaxe de uuid, não "não encontrado".

**Correção.** Em `removeMCPServer`: ler `error` nas duas chamadas e lançar; pedir `{ count: 'exact' }` no delete e lançar quando `count === 0` (linha inexistente ou barrada pela RLS). Em MCPServersPanel: passar `server.id` para `handleRemove`, não `server.url`.

**Refutador.** Metade duplicada, metade nova. DUPLICADA: 'removeMCPServer não checa error no delete' é exatamente docs/auditoria-front-2026-12/01-PAGINAS-RESTANTES.md:167-181, onde o refutador já corrigiu de alto para médio e já derrubou o cenário de RLS (delete barrado por RLS devolve 204 com 0 linhas, não 42501 — checar `error` não pegaria esse caso; o achado aqui repete o cenário errado). NOVA e confirmada por mim: MCPServersPanel.tsx:51 `const handleRemove = async (url: string)` + :53 `await removeMCPServer(url)` + :131 `onClick={() => handleRemove(server.url)}` passa a URL para um parâmetro que vira `.eq('id', serverId)` sobre uuid (mcp_servers.id é `uuid NOT NULL default gen_random_uuid()`, medido no banco) → 22P02; e em mcpRegistry.ts:141-145 o `.single()` desestrutura só `data` (sem `error`), então `url` fica undefined e o delete de :150 sai com id=eq.undefined, também descartado, e :54-55 filtra o estado local e dá `toast.success('Server removido')`. Linhas do achado erradas (cita 262-273; o código está em 140-151). Gravidade medio, não alto: o caminho exige uma linha listada, e hoje a tabela tem 0 linhas e nenhum insert do front consegue gravar (achado 1).

### Falha de leitura das preferencias de notificacao vira "padrao de fabrica" apresentado como escolha do usuario

`src/lib/notifications/preferencias.ts:69`

**Defeito.** `carregarNotificacoes` chama `getUserFilters`, que JA engole o erro e devolve `null` (catch -> `return null`). Com `null`, `normalizarNotificacoes` devolve PADRAO_NOTIFICACOES inteiro (email/errors/weekly/slack = true), e esse valor e gravado no cache por 60s e transmitido aos ouvintes como se fosse a matriz salva. O `catch` da propria funcao (:74-77) tambem devolve o padrao. Nao ha nenhum campo distinguindo "li do banco" de "nao consegui ler": o modulo que existe justamente para fazer valer o desligamento do aviso volta a ligar tudo quando a leitura falha.

**O que o usuário vê.** Tela: Configuracoes > Notificacoes (src/pages/SettingsPage.tsx). O usuario desligou "Erros" e salvou. Em outra sessao, sem rede/sessao expirada/RLS negando o SELECT em `user_filter_preferences`, o `useEffect` recebe os padroes e marca os switches como LIGADOS; o `.catch()` logo abaixo nunca executa (a promise nunca rejeita). Dois efeitos: (a) `useAvisoNotificacao` volta a disparar os toasts de `agent.error`/`agent.failed` que estavam desligados; (b) se o usuario mexer em qualquer switch e clicar em salvar, o `upsert` grava os padroes por cima da linha real — a preferencia antiga e perdida sem aviso.

**Evidência.** src/lib/notifications/preferencias.ts:69 `const salvo = await carregarFiltros<Record<string, unknown>>(ESCOPO_NOTIFICACOES);` -> :70 `const valores = normalizarNotificacoes(salvo);` -> :71 `cache = { em: Date.now(), valores };` e :76 `return cache?.valores ?? { ...PADRAO_NOTIFICACOES };`. Outro lado: src/services/userFilterPreferencesService.ts:32-34 `} catch (e) { logger.warn('[userFilterPreferences] read failed', e); return null; }` (e :21 `if (!userId) return null;`). Consumo: src/pages/SettingsPage.tsx:70-77 `carregarNotificacoes().then((saved) => { ... setNotifications(saved); }).catch(() => { /* leitura falhou: mantem os padroes */ })` e :86 `const ok = await saveUserFilters(ESCOPO_NOTIFICACOES, normalizarNotificacoes(notifications));`; src/hooks/useAvisoNotificacao.ts:18-19. Tabela confirmada no banco: `user_filter_preferences (id,user_id,scope,filters,created_at,updated_at)` com UNIQUE (user_id, scope) — o contrato de escrita esta certo; o defeito e so a degradacao silenciosa da leitura.

**Correção.** Fazer `getUserFilters` distinguir "sem linha" de "falhou" (ex.: devolver `{ ok, data }` ou relancar) e, em `carregarNotificacoes`, nao cachear nem emitir aos ouvintes quando a leitura falhou; na tela, bloquear o botao de salvar e mostrar estado de erro em vez de renderizar o padrao como se fosse o salvo.

**Refutador.** Cadeia conferida linha a linha: userFilterPreferencesService.ts:30-34 `} catch (e) { logger.warn(...); return null; }` engole erro de SELECT/RLS; preferencias.ts:69-72 `const salvo = await carregarFiltros(...); const valores = normalizarNotificacoes(salvo); cache = { em: Date.now(), valores }; ouvintes.forEach(...)` — e normalizarNotificacoes(null) (:42-51) devolve PADRAO_NOTIFICACOES inteiro (:13-20, errors/email/weekly/slack = true). Sem campo algum distinguindo 'li' de 'falhei'. Consumo confirmado: useAvisoNotificacao.ts:18-20 `const valores = await carregarNotificacoes(); if (!avisoPermitido(evento, valores)) return;` → os toasts de `agent.error`/`agent.failed` desligados voltam a disparar; SettingsPage.tsx:68-76 `.then(saved => setNotifications(saved)).catch(() => {})` com o `.catch` morto (a promise nunca rejeita). Rebaixo de alto para medio por dois motivos que o achado nao pesa: o estado inicial da tela ja e `{...PADRAO_NOTIFICACOES}` (SettingsPage.tsx:56-58), entao a tela mostraria o padrao mesmo sem a leitura; e exige falha de rede/RLS, que fica logada (`logger.warn`). O contrato de escrita esta certo (saveUserFilters + notificarMudanca, SettingsPage.tsx:86-88) — o defeito e so a degradacao silenciosa da leitura.

### 'Custo Total' e 'Sessoes' do Oracle Analytics somam so as 50 ultimas sessoes

`src/lib/oracleHistory.ts:78`

**Defeito.** `fetchOracleHistory` tem `.limit(50)` fixo e nao devolve `count` nem sinal de recorte. O painel de analytics soma esse recorte e apresenta o resultado como acumulado do periodo inteiro.

**O que o usuário vê.** Workspace com 300 sessoes do Oracle: o card 'Custo Total' mostra o custo das 50 mais recentes (ex.: $0,9 em vez de $5,4) sob o texto 'Metricas consolidadas de performance e custo acumulado'; 'Sessoes' mostra 50; a media de confianca e de latencia tambem e so do recorte. Telas: OracleAnalyticsPanel e a aba de historico (`Historico (50)`).

**Evidência.** src/lib/oracleHistory.ts:256-260 `.from('oracle_history').select('*').order('created_at', {ascending:false}).limit(50)`. Consumidores: src/components/oracle/OracleAnalyticsPanel.tsx:84 `const totalCost = history.reduce((a, e) => a + (e.total_cost_usd ?? 0), 0)` e :140 `label: 'Custo Total'`; src/components/oracle/OracleHistory.tsx:108 `Historico ({entries.length})`.

**Correção.** Agregar no banco (RPC ou `select` com `sum()`) para os KPIs, e manter o `.limit()` so para a lista — devolvendo `count: 'exact'` e um `parcial: boolean` como ja faz `src/services/skillDemandService.ts:63-67`, para a tela dizer '50 de 300'.

**Refutador.** Codigo confere, mas nas linhas 74-78 (a evidencia cita 256-260, que nem existem — o arquivo tem 97 linhas; o campo `linha: 78` esta certo): src/lib/oracleHistory.ts:74-78 `.from('oracle_history').select('*').order('created_at',{ascending:false}).limit(50)`, sem `count` e sem sinal de recorte. Consumidores conferem: src/components/oracle/OracleAnalyticsPanel.tsx:83 `const totalCost = history.reduce((a, e) => a + (e.total_cost_usd ?? 0), 0)`, :139-140 `label: 'Custo Total'` e `label: 'Sessoes', value: totals.totalQueries` (= history.length), sob o texto 'Metricas consolidadas de performance e custo acumulado' (:112); src/components/oracle/OracleHistory.tsx:108 `Historico ({entries.length})`. Confianca e latencia medias tambem saem so do recorte (:84-88). Impacto hoje e zero porque `oracle_history` tem 0 linhas (medido) e a propria auditoria registra a feature como sem uso: docs/auditoria-estado-2026-08/06-componentes-a.md:40 ('`oracle_history` vazia'). Rebaixo de alto para medio: so passa a mentir a partir da 51a sessao.

### Falha de leitura do historico do Oracle vira 'Sem Dados Operacionais'

`src/lib/oracleHistory.ts:88`

**Defeito.** `fetchOracleHistory` captura o erro, loga e devolve `[]`. Como o erro nunca sobe, o `error` do react-query nunca e preenchido e o bloco de erro que o painel ja tem (`QueryErrorState`) e codigo morto: a tela cai sempre no estado vazio.

**O que o usuário vê.** Sessao expirada, RLS negando ou rede caida: o usuario que tem centenas de sessoes gravadas ve 'Sem Dados Operacionais — As metricas surgirao apos a primeira sessao do conselho' e o custo total $0.0000, sem nenhum botao de tentar de novo. Mesma coisa no painel de deep research ('nenhuma execucao').

**Evidência.** src/lib/oracleHistory.ts:267-272 `if (error) { logger.error('Failed to fetch oracle history', ...); return []; }`. Consumidor: src/components/oracle/OracleAnalyticsPanel.tsx:66-70 (`queryFn: () => fetchOracleHistory({})`), :120 `{erroConsulta ? (<QueryErrorState .../>)` — ramo inalcancavel — e :127-131 estado vazio; src/components/oracle/ResearchHistoryPanel.tsx:223.

**Correção.** `throw error` em vez de `return []` (o `fetchSkillDemand` do mesmo repo ja faz isso) e deixar o `QueryErrorState` do painel funcionar.

**Refutador.** Confere, nas linhas 86-89 (nao 267-272): src/lib/oracleHistory.ts:86-89 `if (error) { logger.error('Failed to fetch oracle history', { error: error.message }); return []; }`. Como a funcao nunca lanca, o `error` do react-query nunca e preenchido e o ramo src/components/oracle/OracleAnalyticsPanel.tsx:120 `{erroConsulta ? (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)` e inalcancavel — a tela cai sempre em :127-131 ('Sem Dados Operacionais' / 'As metricas surgirao apos a primeira sessao do conselho') e o custo em $0.0000. O painel de deep research e pior do que o achado diz: src/components/oracle/ResearchHistoryPanel.tsx:221-225 `const data = await fetchOracleHistory(...); setRuns(data.map(parseRun)); setLoading(false);` nao tem nem variavel de erro. Rebaixo de alto para medio apenas porque `oracle_history` esta vazia hoje (medido), entao o estado vazio exibido ainda coincide com a verdade.

### Auto-fix de caracteres invisíveis apaga todas as tags do prompt e o texto entre `<` e `>`, reportando só 'chars invisíveis'

`src/lib/promptAutoFixers.ts:79`

**Defeito.** `fixInvisibleChars` dispara quando encontra QUALQUER um dos quatro padrões (controle, zero-width, tag perigosa, javascript:), mas o conserto aplica `STRIP_ALL_TAGS_RE = /<[^>]*>|</g` substituindo por espaço — ou seja, remove toda tag e, pior, todo trecho entre um `<` solto e o próximo `>`. Um único zero-width colado do Word/Notion basta para destruir a estrutura do prompt. A `description` (linha 96) e o `summary` (linha 97) só contam os quatro padrões detectados, então a mensagem diz '1 zero-width' enquanto dezenas de caracteres de conteúdo foram apagados; `tags` (linha 52) conta apenas as tags perigosas, logo um prompt com `<exemplo>` reporta '0 tags HTML'.

**O que o usuário vê.** No wizard de agente, o dono cola um prompt com estrutura XML (`<exemplo>…</exemplo>`, padrão em prompt de sistema) que veio de uma página web com um zero-width invisível. O painel oferece 'Remover caracteres invisíveis'; ao clicar, `onApply(fix.result.fixed, ...)` grava o texto mutilado (src/components/agents/wizard/quickSteps/PromptAutoFixPanel.tsx:81). Verificado rodando o algoritmo: entrada `"Voce e um analista.\n<exemplo>\nEntrada: 5 < 3\n</exemplo>\nResponda em JSON.\u200b"` → saída `"Voce e um analista.\n \nEntrada: 5  \nResponda em JSON."`; as tags somem e `< 3\n</exemplo>` inteiro vira um espaço (22 chars perdidos), com o chip anunciando '−22 chars invisíveis' e o resumo 'Removidos 1 caracteres/tags inválidos (1 zero-width)'. O agente passa a rodar sem os exemplos, sem aviso.

**Evidência.** src/lib/promptAutoFixers.ts:16 — `const STRIP_ALL_TAGS_RE = /<[^>]*>|</g;`; :54-55 — `const total = ctrl + zw + tags + jsuri; if (total === 0) return emptyResult('invisible', prompt);`; :79-81 — `const fixed = semControle.replace(STRIP_ALL_TAGS_RE, ' ').replace(JS_URI_RE, 'bloqueado:');`; :96-97 — `description: \`−${removedChars...} chars invisíveis\`, summary: \`Removidos ${total} caracteres/tags inválidos (${parts.join(', ')}).\``. Consumidor: src/components/agents/wizard/quickSteps/PromptAutoFixPanel.tsx:81 — `onApply={() => onApply(fix.result.fixed, fix.result.summary)}`.

**Correção.** Separar os dois consertos: o botão 'Remover caracteres invisíveis' deve aplicar só `CONTROL_CHARS_RE`/`ZERO_WIDTH_RE`; a limpeza de tags vira um fixer próprio, com rótulo e contagem próprios, e o `summary` tem de declarar quantos caracteres de conteúdo foram removidos (hoje `total` conta ocorrências de padrão, não o estrago).

**Refutador.** Rodei o algoritmo exatamente como está em src/lib/promptAutoFixers.ts:10-17 e :76-81 com a entrada citada: saída "Voce e um analista.\n \nEntrada: 5  \nResponda em JSON." e removedChars = 22 — bate com o relatado, inclusive o `< 3\n</exemplo>` inteiro virando um espaço por causa da alternativa `|<` de STRIP_ALL_TAGS_RE (:16). O gatilho (:54-55 `total = ctrl+zw+tags+jsuri; if (total===0) return`) e os rótulos (:96 `−${removedChars} chars invisíveis`, :97 `Removidos ${total} ... (${parts})`, com `tags` contando só DANGEROUS_TAGS_RE em :52) também batem, e o consumidor existe: PromptAutoFixPanel.tsx:81 `onApply(fix.result.fixed, ...)`, usado por PromptValidationFeedback.tsx. Baixo a gravidade de alto para medio por dois fatos que o achado ignora: (a) a remoção de QUALQUER tag é deliberada, declarada no comentário :13-15 ('nenhum `<` sobrevive, então não há sequência perigosa para remontar') — o defeito que sobra é o rótulo/contagem enganosos e o `<` solto comendo conteúdo legítimo, não a limpeza de tags em si; (b) o painel oferece diff antes de aplicar (PromptAutoFixPanel.tsx:80 `onPreview={() => openPreview(...)}`), então o estrago não é obrigatoriamente invisível para quem clica.

### Chip 'Sem tags' da busca avancada devolve TODAS as notas

`src/lib/searchDsl.ts:144`

**Defeito.** O avaliador nao tem glob: `tag:*` vira comparacao literal `foldForSearch(tag).includes('*')`, que e falso para qualquer tag. Com o prefixo `-`, a negacao transforma esse falso em 'passa', entao `-tag:*` casa com toda nota — inclusive as que tem tags.

**O que o usuário vê.** Na Busca avancada do Super Cerebro o usuario clica no chip 'Sem tags' e recebe a lista inteira de notas (ex.: 1.200 resultados, quase todas com tags), em vez das notas sem tag. Nao ha mensagem de sintaxe invalida: o resultado errado parece certo.

**Evidência.** src/lib/searchDsl.ts:143-144 `case "tag": return note.tags.some((t) => foldForSearch(t).includes(v));` + :135 `if (f.negated ? ok : !ok) return false;`; `foldForSearch` nao remove `*` (src/lib/normalize.ts:12). O chip esta em src/components/super-cerebro/notebook/AdvancedSearchPanel.tsx:43 `{ label: 'Sem tags', q: '-tag:*' }` e o resultado e so `notes.filter((n) => matchNote(n, parsed))` (AdvancedSearchPanel.tsx:91).

**Correção.** Tratar `tag:*` em `evalFilter` como 'tem alguma tag' (`note.tags.length > 0`), ou trocar o chip por um filtro proprio (`is:untagged`) e implementa-lo.

**Refutador.** Conferi os dois lados. Parse: `-tag:*` casa TOKEN_RE (src/lib/searchDsl.ts:41), negated=true, key='tag', value='*' (o cmpMatch de :72 devolve group2='*'). Avaliacao: :143-144 `case "tag": return note.tags.some((t) => foldForSearch(t).includes(v));` com v='*' — e `foldForSearch` NAO remove `*` (src/lib/normalize.ts:19-21 so faz stripDiacritics + toLowerCase + trim; stripDiacritics em :12 so remove `\p{Diacritic}`), entao `includes('*')` e falso para toda tag; em :135 `if (f.negated ? ok : !ok) return false;` com ok=false a nota passa — inclusive as que tem tags. Chip confere: src/components/super-cerebro/notebook/AdvancedSearchPanel.tsx:43 `{ label: 'Sem tags', q: '-tag:*' }`, e o resultado e `notes.filter((n) => matchNote(n, parsed))` (:91). Nenhum teste cobre `tag:*` (src/test/searchDsl.test.ts so testa `tag:comercial`, `-tag:draft`, `-tag:comercial`). Unica correcao ao achado: a tela corta em 200, nao mostra 1.200 — `const results = useMemo(() => matched.slice(0, 200), [matched])` (AdvancedSearchPanel.tsx:94). Mantenho medio.

### PDF do drill-down SLO rotula como 'P95' a média aritmética dos P95 por bucket, divergindo do KPI da própria tela

`src/lib/slo/exportDrilldownPdf.ts:167`

**Defeito.** O PDF imprime as linhas 'P95 com tools' e 'P95 sem tools' a partir de `tf.p95Ms`/`tf.p95MsNoTools`, mas o chamador monta esses números somando o `p95_ms` de cada bucket e dividindo pelo número de buckets — média de percentis, que não é um percentil. O número é apresentado como medição, num documento que o próprio comentário do chamador diz existir para que 'os números no PDF batam com o que o revisor está vendo'. O KPI na tela usa outro valor, o P95 real vindo da RPC (`summary.p95_latency_ms`). Em janela com tráfego desigual a diferença entre os dois é grande (a média dilui o bucket de pico), e quem lê o PDF não tem como saber qual dos dois é o verdadeiro.

**O que o usuário vê.** Na SLO Dashboard o dono vê 'P95 2.400ms' no card de latência, clica em exportar o PDF do drill-down para mandar ao time e o PDF diz 'P95 com tools: 900ms'. Dois relatórios do mesmo minuto, dois números, nenhum marcado como aproximação — e a decisão sobre estourar ou não o alvo de SLO sai do número errado.

**Evidência.** PDF (meu lote) src/lib/slo/exportDrilldownPdf.ts:167-168 — `['P95 com tools', fmtMs(tf.p95Ms)], ['P95 sem tools', fmtMs(tf.p95MsNoTools)]`. CHAMADOR src/pages/SLODashboard.tsx:1312-1318 — `const p95Ms = buckets.length ? buckets.reduce((s, b) => s + (b.p95_ms ?? 0), 0) / buckets.length : 0;` (idem para `p95MsNoTools`). TELA src/pages/SLODashboard.tsx:1083 — `value={\`${summary.p95_latency_ms}ms\`}` (P95 real da RPC).

**Correção.** Passar ao PDF o mesmo `summary.p95_latency_ms` que o card exibe (e o equivalente sem tools da RPC), ou, se só houver bucket, rotular explicitamente 'média dos P95 por bucket' em vez de 'P95'.

**Refutador.** Conferi as três linhas citadas, uma a uma: src/lib/slo/exportDrilldownPdf.ts:167-168 são exatamente `['P95 com tools', fmtMs(tf.p95Ms)]` e `['P95 sem tools', fmtMs(tf.p95MsNoTools)]`; src/pages/SLODashboard.tsx:1312-1313 monta `const p95Ms = buckets.length ? buckets.reduce((s, b) => s + (b.p95_ms ?? 0), 0) / buckets.length : 0` (média de percentis, idem p95MsNoTools em :1315-1318); e src/pages/SLODashboard.tsx:1083 é `value={`${summary.p95_latency_ms}ms`}`, o P95 da RPC no card. O botão existe e é alcançável (:1518 `onClick={handleExportPdf}`). Dois números diferentes com o mesmo rótulo, no mesmo minuto, e nenhum marcado como aproximação — o comentário em :1302-1305 ('para os números do PDF baterem com o que o revisor está vendo') torna a divergência pior, não aceitável.

### Wizard oferece (e recomenda) Claude 3.7 Sonnet, mas o schema rejeita o modelo e trava o passo

`src/lib/validations/quickAgentSchema.ts:36`

**Defeito.** `quickModelSchema` so aceita 9 ids google/* e openai/* (quickAgentSchema.ts:36-47). O catalogo de cards do wizard inclui `anthropic/claude-3.7-sonnet` (wizardConstants.ts:127) e dois dos sete templates o aplicam como modelo recomendado (quickAgentTemplates.ts:589 analyst/Atlas, :610 support/Scout). Como o passo Modelo e validado por esse schema (QuickCreateWizard.tsx:102 + validateStep/goNext :829-856), a selecao do card estrelado como recomendado nunca passa.

**O que o usuário vê.** Tela: Agentes > Criar rapido (QuickCreateWizard, passo 'Modelo' = StepQuickModel.tsx). O usuario escolhe o tipo 'Analista' (ou 'Suporte'), aceita o template (toast 'Template Atlas aplicado'), chega no passo Modelo com o card 'Claude 3.7 Sonnet' ja selecionado e marcado com a estrela de recomendado, clica em Proximo e recebe 'Corrija os campos destacados antes de avancar' + 'Modelo invalido' no proprio card recomendado. Sem trocar de modelo manualmente o agente nao pode ser criado. Mesmo no caminho de teste a edge trocaria por outro modelo: quick-agent-test/index.ts:56 faz `if (m.includes('claude')) return 'google/gemini-2.5-pro'`.

**Evidência.** src/lib/validations/quickAgentSchema.ts:36-47 lista fechada sem nenhum id anthropic/*: `['google/gemini-2.5-flash', ..., 'openai/gpt-5.2'].includes(m)` com mensagem 'Modelo invalido'. Outro lado — src/components/agents/wizard/wizardConstants.ts:127 `id: 'anthropic/claude-3.7-sonnet'` (card renderizado em StepQuickModel.tsx:33-41 `MODELS.map(... onClick={() => update('model', m.id)})`); src/data/quickAgentTemplates.ts:589 e :610 `recommendedModel: 'anthropic/claude-3.7-sonnet'`, aplicado em QuickCreateWizard.tsx:738 `model: t.recommendedModel`; gate em QuickCreateWizard.tsx:852-855 `if (!validateStep(step)) { toast.error('Corrija os campos destacados antes de avancar'); return; }`. O teste src/test/catalogo-modelos.test.ts:24-30 so compara templates x MODELS, nunca MODELS x quickModelSchema — por isso a divergencia passa na CI.

**Correção.** Alinhar as tres listas numa fonte unica. O caminho de menor risco e remover o card `anthropic/claude-3.7-sonnet` de wizardConstants.ts:127 e trocar o `recommendedModel` de analyst/support (quickAgentTemplates.ts:589,610) por um id aceito (ex.: 'openai/gpt-5' ou 'google/gemini-2.5-pro'), ja que a edge quick-agent-test tambem nao aceita claude (index.ts:33-43). Estender o teste de paridade (quick-agent-test-modelos-paridade.test.ts) para comparar tambem MODELS do wizard com a lista do quickModelSchema.

**Refutador.** Conferi os dois lados. src/lib/validations/quickAgentSchema.ts:36-47 e lista fechada de 9 ids (5 google/* + 4 openai/*), sem nenhum anthropic/*, com mensagem 'Modelo inválido' (:48). O card existe: src/components/agents/wizard/wizardConstants.ts:127 `id: 'anthropic/claude-3.7-sonnet'`, renderizado como botao clicavel em quickSteps/StepQuickModel.tsx:41 `onClick={() => update('model', m.id)}`, e marcado com estrela via `recommended === m.id` (:38, :51). src/data/quickAgentTemplates.ts:589 (analyst/Atlas) e :610 (support/Scout) usam `recommendedModel: 'anthropic/claude-3.7-sonnet'`, aplicado ao form em QuickCreateWizard.tsx:738 `model: t.recommendedModel` pelo botao 'Aplicar template' (quickSteps/StepQuickType.tsx:78). O gate e real: STEPS tem `{ key: 'model', schema: quickModelSchema }` (QuickCreateWizard.tsx:102), validateStep faz `def.schema.safeParse(form)` (:830) e goNext bloqueia com toast (:852-853). Erro aparece no proprio passo (StepQuickModel.tsx:64). A lista fechada e deliberada (etapa 042, espelhada em supabase/functions/quick-agent-test/index.ts:33-43 e travada por src/test/quick-agent-test-modelos-paridade.test.ts) — o defeito e o card/template anthropic que ninguem removeu, nao o schema. O teste src/test/catalogo-modelos.test.ts:24-30 so compara templates x MODELS, nunca MODELS x quickModelSchema, entao a divergencia passa na CI (conferido). Nao esta documentado: o unico registro de 'anthropic/claude-3.7-sonnet' em docs/ e sobre preco (docs/qa/01-INVENTARIO.md:7484 B-06), outro assunto. Baixei de alto para medio: atinge 2 dos 7 tipos, o erro e visivel no campo e o usuario sai do bloqueio clicando outro card.

### admin_release_account_lockout nao tem guarda de admin, ao contrario do que o servico afirma

`src/services/accountLockoutService.ts:36`

**Defeito.** O comentario de 17-19 diz que a RPC e SECURITY DEFINER com guard de administrador. A RPC de leitura tem o guard; a de liberacao nao tem nenhum. Como e SECURITY DEFINER, qualquer usuario autenticado que chame `admin_release_account_lockout` com um id de bloqueio o libera, carimba unlocked_by com o proprio uid e ainda apaga as tentativas falhas de login daquele e-mail nos ultimos 15 minutos (em qualquer workspace, porque o DELETE filtra so por e-mail).

**O que o usuário vê.** Usuario comum do workspace (ou qualquer conta autenticada) chama a RPC com um lockout_id e destrava uma conta que o sistema bloqueou por forca bruta, zerando o contador para o proximo login nao reabrir o bloqueio. A tela de bloqueios mostra 'liberado' com o evento de auditoria registrado como se tivesse sido um admin.

**Evidência.** FRONT src/services/accountLockoutService.ts:17-19 ('A RPC e SECURITY DEFINER com guard de administrador') e :37 `rpc('admin_release_account_lockout', { p_lockout: lockoutId })`. BANCO pg_get_functiondef(admin_release_account_lockout): o corpo so faz `SELECT ... INTO v_email`, `IF NOT FOUND THEN RAISE EXCEPTION 'Bloqueio nao encontrado'`, o UPDATE, o `DELETE FROM public.auth_attempts WHERE email = v_email AND success = false AND created_at > now() - interval '15 minutes'` e o INSERT em security_events — nenhuma chamada a is_workspace_admin. Comparacao: pg_get_functiondef(admin_list_account_lockouts) comeca com `IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN RAISE EXCEPTION ... ERRCODE = '42501'`.

**Correção.** Migration que recria `admin_release_account_lockout` com o mesmo guard da RPC de listagem (resolvendo o workspace pelo proprio lockout) e restringe o DELETE em auth_attempts ao workspace do bloqueio. E DDL em producao: etapa do dono.

**Refutador.** Confirmado no banco: pg_get_functiondef(admin_release_account_lockout) e SECURITY DEFINER e o corpo vai direto do SELECT ... INTO v_email para o UPDATE, o DELETE em auth_attempts (filtrado so por email) e o INSERT em security_events — nenhuma chamada a is_workspace_admin; admin_list_account_lockouts, ao lado, comeca com `IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN RAISE EXCEPTION ... 42501`. proacl das duas: `authenticated=X/postgres`. O comentario de src/services/accountLockoutService.ts:16-20 de fato afirma 'A RPC e SECURITY DEFINER com guard de administrador'. Rebaixei de alto para medio: o unico parametro e um UUID de lockout nao enumeravel (so admin_list_account_lockouts lista, e ela tem guard), account_lockouts tem 0 linhas hoje e todos os 12 workspace_members sao admin/owner do proprio workspace — o caminho de escalonamento existe no SQL mas nao e alcancavel pela UI hoje. Consumidor: src/components/security/AccountLockoutsPanel.tsx:29,37.

### Falha ao ler agent_traces vira "Nenhum trace registrado" e o estado de erro do painel nunca aparece

`src/services/agentBehaviorImpactService.ts:146`

**Defeito.** Tanto o erro da consulta (linha 146) quanto qualquer exceção (linha 257) devolvem o objeto `empty`, com totalTraces 0. Como a função nunca rejeita, `isError` do useQuery nunca fica true e o bloco de erro do painel é código morto: o usuário lê a mensagem de "sem dados de uso" quando na verdade a leitura falhou (RLS, rede, timeout).

**O que o usuário vê.** Agentes → detalhe do agente → rollback de versão com qualquer toggle (prompt/tools/model) ligado → bloco "Impacto comportamental estimado". Com a consulta falhando, o painel afirma "Nenhum trace registrado nos últimos 7 dias — não temos dados de uso para estimar o impacto", e o dono aprova o rollback acreditando que o agente não tem tráfego.

**Evidência.** Front — src/services/agentBehaviorImpactService.ts:146-149: `if (error) { logger.error(...); return empty; }` e :257-260 `catch (e) { ...; return empty; }`. Consumidor — src/components/agents/detail/BehaviorImpactPanel.tsx:53-59 (`if (isError || !data) return <... >Não foi possível calcular o impacto comportamental...`) e :80-82 (`Nenhum trace registrado nos últimos {data.windowDays} dias`).

**Correção.** Propagar o erro (throw) e deixar o useQuery cair no estado de erro que o painel já implementa.

**Refutador.** Li o serviço inteiro e o painel. src/services/agentBehaviorImpactService.ts:146-149 (`if (error) { logger.error(...); return empty; }`) e :257-260 (`catch { ...; return empty; }`) — a função nunca rejeita, e `empty` (:124-136) tem prompt.totalTraces 0. O painel consome com useQuery (BehaviorImpactPanel.tsx:33-39) e só mostra o bloco de erro em `isError || !data` (:52-59), que assim é inalcançável; o caminho real é `noTrafficAtAll = data.prompt.totalTraces === 0` (:62) → texto 'Nenhum trace registrado nos últimos {windowDays} dias' (:75-78). Consumidor confirmado em src/pages/AgentDetailPage.tsx:689. Falha de leitura é apresentada como ausência de tráfego.

### getAgentDayDetails engole o erro e devolve zeros: o estado de erro do drawer é inalcançável

`src/services/agentDayDetailsService.ts:85`

**Defeito.** Tanto o ramo `if (error)` quanto o `catch` devolvem `{ traces: [], byModel: [], byTool: [], totals: emptyTotals() }`. A função nunca lança, então o `error` do useQuery nunca é preenchido e o `QueryErrorState` que o drawer já implementa nunca aparece.

**O que o usuário vê.** Usuário abre o drill-down de um dia no detalhe do agente: se a RLS barrar ou a rede cair, o painel mostra "Sem custos registrados neste dia" e "Sem tool calls" — falha de leitura apresentada como medição de que naquele dia não houve execução nem custo. Com retry disponível na tela, o usuário não tem como saber que deveria usá-lo.

**Evidência.** agentDayDetailsService.ts:85-88 `if (error) { logger.error(...); return { date, traces: [], byModel: [], byTool: [], totals: emptyTotals() }; }` e :150-153 (catch idêntico). Consumidor: `src/components/agents/detail/DayDrillDownDrawer.tsx:60-66` (`const { data, isLoading, error, refetch } = useQuery(...)`, :118 `{erroConsulta ? <QueryErrorState error={erroConsulta} onRetry={recarregar} /> : ...}`) e :161 `<EmptySection label="Sem custos registrados neste dia." />`.

**Correção.** `throw error` no ramo de erro (e relançar no catch) — o drawer já sabe renderizar o erro com retry.

**Refutador.** agentDayDetailsService.ts:85-88 (`if (error) { logger.error(...); return { date, traces: [], byModel: [], byTool: [], totals: emptyTotals() }; }`) e :150-153 (catch idêntico) — a função nunca lança. Consumidor conferido linha a linha: DayDrillDownDrawer.tsx:60-66 captura `error`/`refetch` do useQuery e :118-119 renderiza `<QueryErrorState error={erroConsulta} onRetry={recarregar} />`, que portanto nunca aparece; o usuário cai em :163 `<EmptySection label="Sem custos registrados neste dia." />`. O tratamento existe e está morto por causa do service — não é caso de 'tratamento noutro ponto'.

### createGraph grava created_by mas não user_id: só admin do workspace consegue criar grafo

`src/services/agentGraphService.ts:61`

**Defeito.** O insert em `agent_graphs` envia `workspace_id` e `created_by`, mas a policy de INSERT exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` — `created_by` não é lido por ela. Para um membro comum do workspace a checagem falha sempre.

**O que o usuário vê.** Membro não-admin abre o editor de grafos de agentes e clica em "novo grafo": recebe erro de permissão em toda tentativa, enquanto o admin do mesmo workspace cria normalmente. O sintoma parece intermitente/por usuário, não um bug de código.

**Evidência.** agentGraphService.ts:61-78 `.from('agent_graphs').insert({ workspace_id: workspaceId, created_by: u.user.id, name, description, nodes: [], edges: [] })`. Banco: `agent_graphs_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`.

**Correção.** Acrescentar `user_id: u.user.id` ao payload (mantendo created_by).

**Refutador.** agentGraphService.ts:64-75 (o `createGraph` começa em :61) insere `{ workspace_id, created_by: u.user.id, name, description, nodes: [], edges: [] }` — sem user_id. Banco: WITH CHECK de `agent_graphs_member_insert` = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `created_by` não aparece na policy. Conferi `is_workspace_admin(uuid, uuid)` no banco: só é true para owner do workspace ou membro com role owner/admin — logo membro comum falha sempre. Sem default e sem BEFORE INSERT em agent_graphs (pg_trigger só tem increment_agent_graphs_version e trg_agent_graphs_updated, ambos BEFORE UPDATE). Consumidor existe: AgentOrchestrationPage.tsx:90. agent_graphs tem 0 linhas, o que é consistente.

### getAgentFailures engole o erro e devolve lista vazia: a tela afirma "Nenhuma falha registrada"

`src/services/agentsService.ts:174`

**Defeito.** Os erros das duas consultas (alerts e agent_traces) são apenas logados e a função segue com `(alertsRes.data ?? [])` / `(tracesRes.data ?? [])`. Como a função nunca lança, o `error` do useQuery é sempre indefinido e o estado de erro que a tabela já tem pronto nunca é alcançado.

**O que o usuário vê.** Em Agent Details › tabela de falhas: se a leitura de alerts ou de agent_traces for barrada por RLS (ou estourar o statement_timeout de 8s), a tabela mostra a frase afirmativa "Nenhuma falha registrada para este agente." e os chips de resumo Críticos/Erros/Avisos ficam em 0 — a pessoa conclui que o agente está saudável. O componente tem `<QueryErrorState error={erroConsulta} onRetry={recarregar} />` preparado para esse caso, e ele é código morto.

**Evidência.** src/services/agentsService.ts:174-178 `if (alertsRes.error) logger.error(...); if (tracesRes.error) logger.error(...);` (só log) e 179/188 `(alertsRes.data ?? []).map(...)` / `(tracesRes.data ?? []).map(...)`. Consumidor: src/components/agents/detail/AgentFailuresTable.tsx:32-36 (`error` vindo do useQuery), linha 146 `<QueryErrorState error={erroConsulta} .../>` inalcançável, linha 154 `{failures.length === 0 ? 'Nenhuma falha registrada para este agente.' : ...}` e linha 97 `<SummaryChip label="Erros" value={counts.errors} .../>`.

**Correção.** Lançar quando alguma das duas consultas falhar (ou devolver um marcador de parcialidade que a tabela saiba distinguir de "vazio"), para que QueryErrorState apareça em vez da frase de ausência de falhas.

**Refutador.** Linhas exatas. src/services/agentsService.ts:174-177 `if (alertsRes.error) logger.error('Failed to fetch failure alerts', ...); if (tracesRes.error) logger.error('Failed to fetch failure traces', ...)` — só log, sem throw; :179 e :188 seguem com `(alertsRes.data ?? []).map` / `(tracesRes.data ?? []).map` e :205 retorna o array concatenado. Comparei com as irmãs do mesmo arquivo, que fazem o contrário (`throw error` em :76, :93, :120, :138), o que mostra que aqui a omissão não é padrão do arquivo. Consumidor conferido: src/components/agents/detail/AgentFailuresTable.tsx:32-36 pega `error`/`refetch` do useQuery, renderiza `<QueryErrorState error={erroConsulta} onRetry={recarregar} />` e, no ramo vazio, 'Nenhuma falha registrada para este agente.' — com o service nunca lançando, o ramo de erro é inalcançável para falha de consulta. Gravidade para medio: alerts e agent_traces estão com 0 linhas hoje, então a frase afirmativa já aparece por ausência de dado; o defeito é não distinguir falha de vazio.

### BcpSummary/BusinessSystem declaram dependencies como string[], mas em produção a coluna é text — o painel de detalhe quebra no .map

`src/services/bcpService.ts:236`

**Defeito.** A migration cria `dependencies TEXT[] NOT NULL DEFAULT '{}'`, mas o banco de produção tem `dependencies` do tipo `text` (drift real). O service assere `as unknown as BusinessSystem[]` sobre o retorno, então o campo chega como string (`'{a,b}'` ou `'{}'`, porque `register_business_system` insere um text[] numa coluna text via cast de atribuição) e a tela chama `.map` nele.

**O que o usuário vê.** Tela: `src/pages/BCPPage.tsx`. O usuário clica num sistema para abrir o detalhe: `selected.dependencies.length > 0` passa (comprimento da string, `'{}'` já tem 2) e a linha seguinte estoura `selected.dependencies.map is not a function` — o painel de detalhe do sistema não abre (error boundary / tela branca) para qualquer sistema cadastrado.

**Evidência.** src/services/bcpService.ts:236 `dependencies: string[];` e :284 `return (data ?? []) as unknown as BusinessSystem[];` | banco (produção): information_schema.columns → `business_systems.dependencies | text` | migration divergente: supabase/migrations/20260418142049_5591a5aa-c9f5-46a6-aceb-48695c6f648a.sql:18 `dependencies TEXT[] NOT NULL DEFAULT '{}'` | gravação: `register_business_system(... p_dependencies text[] ...)` faz `INSERT INTO business_systems (... dependencies ...) VALUES (... p_dependencies ...)` | consumo em src/pages/BCPPage.tsx:665-669 `{selected.dependencies.length > 0 && ... selected.dependencies.map((d) => ...)}`

**Correção.** Resolver o drift (a coluna deveria ser text[], conforme a migration) ou normalizar na leitura; enquanto o drift existir, a tela precisa tratar string. Alteração de tipo em produção é DDL — chamar o dono.

**Refutador.** Drift confirmado por medição, LINHA ERRADA (o arquivo tem 225 linhas; não existe :236): `information_schema.columns` → `business_systems.dependencies | text`, enquanto supabase/migrations/20260418142049_*.sql:18 cria `dependencies TEXT[]`. No código o campo é declarado em src/services/bcpService.ts:25 (`dependencies: string[]`) e a asserção está em :73 (`as unknown as BusinessSystem[]`). O consumo em src/pages/BCPPage.tsx:665-669 confere: `selected.dependencies.length > 0 &&` + `.map(...)` — com string '{}' o length é 2 e o .map estoura. Rebaixei para médio latente: medi `select ... from business_systems` = 0 linhas, então nenhum detalhe abre hoje; bate na primeira chamada de registerBusinessSystem (BCPPage.tsx:203). Correção envolve DDL em produção — é caso de chamar o dono, como o achado diz.

### Canary nunca tem métrica: metadata.version não é gravado por nenhum produtor de agent_traces

`src/services/canaryService.ts:52`

**Defeito.** `metricasPorVersao` agrupa traces por `metadata.version`. Nenhuma escrita em `agent_traces` no repositório grava essa chave (nem `metadata.csat`). Resultado: todo trace cai em `semVersao` e toda versão sai com `total: 0, erros: 0, p95_ms: null, csat: null`. Pior: o evento `agent_response`, documentado no cabeçalho como "uma por resposta do agente", não é emitido por nenhuma edge; e `agent.invoke`, que É emitido, não está em EVENTOS_DE_EXECUCAO.

**O que o usuário vê.** Tela /canary (`src/pages/CanaryDeploymentsPage.tsx:82`): com tráfego real rodando, a comparação estável × canary mostra error rate 0%, p95 0ms, CSAT 0 e o veredito fixo "Canary com 0 execução(ões); mínimo de 20 para decidir" — o botão Promover nunca libera, ou libera sem base. É a tela que existe justamente para substituir os números inventados de antes.

**Evidência.** canaryService.ts:52-61 `const bruto = (metadata as Record<string, unknown>).version` e :16-23 `EVENTOS_DE_EXECUCAO = ['agent_response','llm_call',...]`. Do outro lado, o único gravador de agent_traces com esses eventos é `supabase/functions/llm-gateway/index.ts:435-441`: `metadata: { prompt_tokens, completion_tokens, guardrails, caller }` — sem `version` e sem `csat`. `supabase/functions/agent-invoke/index.ts:288-293` grava `event: 'agent.invoke'` com `metadata: { porta, sistema_origem, colaborador, via_api_key }`. `grep -rn agent_response supabase/ src/` só acha o próprio canaryService.ts (linhas 7 e 17).

**Correção.** Passar a versão do agente para `recordTrace` e gravá-la em `metadata.version` no llm-gateway e no agent-invoke, e incluir `agent.invoke` em EVENTOS_DE_EXECUCAO. Enquanto isso, a tela deveria exibir `semVersao` como aviso de "sem instrumentação" em vez de 0 execuções.

**Refutador.** canaryService.ts:52-61 agrupa por `metadata.version` e :16-23 lista EVENTOS_DE_EXECUCAO sem `agent.invoke`. Conferi todos os gravadores: llm-gateway/index.ts:435-440 grava `metadata: { prompt_tokens, completion_tokens, guardrails, caller }`; agent-invoke/index.ts:280-293 grava `event: 'agent.invoke'` com `metadata: { porta, sistema_origem, colaborador, via_api_key }`; smolagent-runtime/index.ts:812-834 grava `event: 'smolagent_run'` com metadata sem version. Nenhum grava `version` nem `csat`. `grep -rn agent_response src/ supabase/` só devolve canaryService.ts:7 e :17 — o evento que o cabeçalho diz ser 'uma por resposta do agente' não é emitido por ninguém. Rebaixei de alto: agent_traces tem 0 linhas (confirmei `select count(*)`), então hoje a tela mostra zero por falta de tráfego, não só por falta de instrumentação; o defeito aparece no primeiro tráfego real.

### Rollback nunca grava promoted_at: guarda invertida deixa o update de agent_versions inalcançável

`src/services/canaryService.ts:277`

**Defeito.** `reverterParaVersao` primeiro grava `agents.version = version`; logo em seguida lê a mesma coluna com `versaoNoAr` e faz `if (atual !== null) return`. Como o update acabou de pôr um número ali, `atual` nunca é null e a função sempre retorna antes do update de `agent_versions`. O bloco das linhas 280-285 é código morto.

**O que o usuário vê.** Tela /canary, botão Rollback: o toast diz "Rollback executado — tráfego retornou para vX", mas a linha de vX em `agent_versions` continua sem `promoted_at` e com `environment` antigo. No reload, `separarVersoes` (`src/lib/canary/criterios.ts:180-186`) escolhe a estável pela maior `promoted_at`, então a versão da qual se acabou de sair continua aparecendo como "stable" na tabela, enquanto o runtime (`agents.version`) já roda outra.

**Evidência.** canaryService.ts:253-286: update em `agents` (linhas 265-273) → `const atual = await versaoNoAr(agentId);` (277) → `if (atual !== null) return;` (278) → `.from('agent_versions').update({ environment: 'production', promoted_at: ... })` (280-285, nunca executado). `versaoNoAr` (180-188) lê `agents.version` com `.single()`.

**Correção.** Inverter a ordem (gravar `agent_versions` antes de `agents`) ou remover a guarda — ela foi escrita para o estado anterior ao update que a precede.

**Refutador.** canaryService.ts:265-275 grava `agents.version = version` (o parâmetro é number, vindo de CanaryDeploymentsPage.tsx:173 `reverterParaVersao(agentId, estavel.version)`); :277 `const atual = await versaoNoAr(agentId)` lê a MESMA coluna via :180-188; :278 `if (atual !== null) return;`. Como o update acabou de pôr um número ali, atual nunca é null e as linhas 280-285 (update de agent_versions com environment/promoted_at) são código morto. Só escaparia se o update anterior tivesse falhado, mas ali qualquer erro é lançado em :275. Confirmado por leitura, independe de dado.

### Criar experimento de caos falha para membro não-admin: insert sem user_id

`src/services/chaosService.ts:81`

**Defeito.** createChaosExperiment grava `created_by` mas não `user_id`. A policy de INSERT de `chaos_experiments` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))` — com user_id NULL o segundo termo só é satisfeito por admin. As páginas de caos não têm gate de papel, então o botão está visível para quem não pode usá-lo.

**O que o usuário vê.** Chaos Lab / Experimentos de Caos: um membro comum preenche alvo, tipo de falha e duração, clica em criar e recebe o erro cru de violação de RLS. A tabela chaos_experiments está com 0 linhas.

**Evidência.** Front — src/services/chaosService.ts:81-95: `.from('chaos_experiments').insert({ workspace_id, name, target, fault_type, probability, latency_ms, enabled: true, created_by: userData.user.id, expires_at })` (sem user_id) | Banco: pg_policies → `chaos_experiments_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `select count(*) from chaos_experiments` → 0; nenhum gate de RBAC em src/pages/ChaosLabPage.tsx / ChaosExperimentsPage.tsx.

**Correção.** Acrescentar `user_id: userData.user.id` ao insert (mantendo created_by).

**Refutador.** Confirmado nos dois lados, com um ajuste no cenário e uma sobreposição com docs/. Front: src/services/chaosService.ts:81-95 insere `{ workspace_id, name, target, fault_type, probability, latency_ms, enabled: true, created_by: userData.user.id, expires_at }` — sem `user_id`. Banco: `chaos_experiments_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `chaos_experiments.user_id` é nullable sem default e `pg_get_triggerdef` mostra ZERO triggers na tabela, logo nada preenche a coluna → com user_id NULL o segundo termo só passa para admin. `select count(*) from public.chaos_experiments` → 0 linhas. Sem gate de papel: grep por useRBAC/isAdmin/can( em src/pages/ChaosLabPage.tsx e src/pages/ChaosExperimentsPage.tsx não retorna nada, e as duas páginas estão roteadas (src/App.tsx:1220 e :1439). Ajuste no cenário: só ChaosExperimentsPage.tsx:111 mostra a mensagem crua (`toast.error('Erro: ' + err.message)`); ChaosLabPage.tsx:88 mostra o genérico 'Falha ao criar experimento'. Sobreposição: o mesmo fato (created_by gravado no lugar de user_id) já está em docs/auditoria-front-2026-12/03-ULTIMAS-87-PAGINAS.md:310, mas lá como causa do delete/update silencioso, não do insert bloqueado — o efeito deste achado é novo.

### Recálculo em lote soma o limite da consulta e devolve como total; empresa/atividade fora do corte derruba o score em silêncio

`src/services/crmScoringService.ts:582`

**Defeito.** Três problemas na mesma função: (a) `updated += chunk.length` conta as linhas enviadas, não as gravadas, e `skipped: deals.length - updated` é sempre 0 por construção; (b) `evaluated` é o resultado de `.limit(2000)` em crm_deals, então passando de 2000 negócios abertos o excedente nunca é pontuado e o número exibido é o teto, não o total; (c) os mapas auxiliares vêm de `.limit(5000)` em crm_companies/crm_contacts e `.limit(10000)` em crm_activities — um negócio cuja empresa/contato ficou fora do corte entra em scoreLead com `industry: null` e `jobTitle: null`, pontua "Setor desconhecido"/"Cargo desconhecido", e esse score rebaixado é gravado em lead_score e mostrado como medição.

**O que o usuário vê.** Em /crm, o usuário clica em "Recalcular scores". Com 2.500 negócios abertos, o toast diz `2000 negócio(s) pontuados` e os outros 500 ficam com o score antigo sem qualquer aviso. Com mais de 5.000 empresas no workspace, negócios de empresas fora do corte caem de faixa (ex.: de Qualificado para Frio) por falta de dado que existe no banco, e aparecem no kanban com o badge da faixa errada.

**Evidência.** src/services/crmScoringService.ts:468 `.limit(2000)`, :474 `.limit(5000)`, :480 `.limit(5000)`, :487 `.limit(10000)`; :582 `updated += chunk.length;` (o upsert da linha 577 não pede `.select()`); :590 `return { evaluated: deals.length, updated, tierChanges, skipped: deals.length - updated };`; :538-548 `const company = deal.company_id ? companyById.get(deal.company_id) : undefined;` → `industry: company?.industry ?? null`. Consumo na tela: src/pages/CrmPage.tsx:132-137 — `description: \`${outcome.updated} negócio(s) pontuados · ${outcome.tierChanges.length} mudança(s) de faixa.\``

**Correção.** Paginar em vez de cortar (range sucessivo até esgotar), buscar empresas/contatos por `.in('id', ids)` dos negócios do lote em vez de varrer a tabela inteira com teto, e contar `updated` a partir do retorno do upsert (`.select('id')`); se o teto for mantido, devolver no resultado que a leitura foi truncada e dizer isso no toast.

**Refutador.** Linhas conferidas uma a uma em src/services/crmScoringService.ts: :468 `.limit(2000)` em crm_deals, :474 e :480 `.limit(5000)` em crm_companies/crm_contacts, :487 `.limit(10000)` em crm_activities; :577 upsert sem `.select()` e :582 `updated += chunk.length`; :590 `return { evaluated: deals.length, updated, tierChanges, skipped: deals.length - updated }` — como `updated` acumula o tamanho dos chunks de `payload` (que tem o mesmo comprimento de `deals`) e qualquer erro dá throw, `skipped` é 0 por construção, sem cenário. :538-548 confirma `industry: company?.industry ?? null` quando a empresa ficou fora do corte. O toast é src/pages/CrmPage.tsx:132-137 `${outcome.updated} negócio(s) pontuados`. Parte (a) vale sempre; (b) e (c) exigem >2000 negócios abertos ou >5000 empresas, e crm_deals/crm_companies têm 0 linhas hoje — por isso mantenho medio, não alto.

### KPIs de Vendas somados sobre recorte de 200 negócios e apresentados como total do funil

`src/services/crmService.ts:184`

**Defeito.** listDeals aplica `.limit(200)` por padrão com ordenação por updated_at, e summarizeDeals agrega exatamente essa janela: openAmount, weightedForecast, wonAmount e winRate são da amostra, não do funil. Com status 'all' a janela mistura abertos/ganhos/perdidos, então a taxa de conversão é a dos 200 registros mais recentes.

**O que o usuário vê.** Página Vendas (src/pages/CrmPage.tsx:77 chama listDeals sem limit; 173 passa para summarizeDeals): acima de 200 negócios os cards 'Negócios abertos', 'Forecast ponderado', 'Ganhos' e 'Taxa de conversão' mostram números menores que a realidade, sem nenhuma indicação de recorte. Hoje latente: crm_deals tem 0 linhas.

**Evidência.** Front: src/services/crmService.ts:183-184 `.order('updated_at', { ascending: false }).limit(filters.limit ?? 200)`; 587-621 summarizeDeals itera `deals` recebidos; src/components/crm/CrmSummaryCards.tsx:14-38 rotula os quatro cards. Banco: crm_deals existe com as colunas usadas (amount, status, stage_id, deleted_at) — o defeito é de recorte, não de contrato.

**Correção.** Calcular o resumo no banco (agregação/RPC por workspace) ou, no mínimo, buscar os agregados com `count: 'exact'` e rotular o card quando houver mais linhas que o limite.

**Refutador.** Front: src/services/crmService.ts:183-184 `.order('updated_at', { ascending: false }).limit(filters.limit ?? 200)`; 587-621 summarizeDeals itera só o array recebido (openAmount, weightedForecast, wonAmount e winRate saem da janela). Consumidor: src/pages/CrmPage.tsx:76-77 `listDeals({ status, search })` sem limit e 173 `summarizeDeals(deals, stages)`; os quatro cards são rotulados em src/components/crm/CrmSummaryCards.tsx. Contrato com o banco OK (crm_deals existe com amount/status/stage_id/deleted_at). Latente como o próprio achado diz: crm_deals = 0 linhas (medido).

### Inserts do CRM sem user_id: criar negócio/contato/empresa falha para membro não-admin

`src/services/crmService.ts:217`

**Defeito.** Nenhum insert do serviço envia user_id. As policies crm_*_member_insert exigem workspace_id na workspace do usuário E (user_id = auth.uid() OU is_workspace_admin). Com user_id NULL só passa quem é dono da workspace ou membro com role owner/admin; membro comum recebe 42501 em toda criação. Pior em moveDealToStage: o UPDATE do estágio já foi aplicado quando logActivity lança.

**O que o usuário vê.** Página Vendas, com usuário convidado como 'member': 'Novo negócio', 'Novo contato', 'Nova empresa' e 'Criar funil padrão' falham sempre; ao arrastar um negócio de coluna o estágio muda no banco, a timeline não registra nada e a tela mostra erro (estado parcial). A mesma omissão está em src/services/settingsService.ts:152 (environments) e src/services/noteTemplatesService.ts:55 (templates).

**Evidência.** Front: src/services/crmService.ts:217 e 434 e 487 `.insert(asJson({ ...input, workspace_id: wsId }))`, 360 e 380 (pipeline/estágios), 557-563 (crm_activities) — nenhum com user_id; 276-291 moveDealToStage faz o update e só depois `await logActivity(...)`. Banco: `crm_deals_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` — idêntico em crm_contacts/crm_companies/crm_pipelines/crm_stages/crm_activities; is_workspace_admin(uid, ws) exige owner da workspace ou workspace_members.role IN ('owner','admin').

**Correção.** Incluir `user_id: (await supabaseExternal.auth.getUser()).data.user?.id` (ou equivalente) em todos os inserts do serviço.

**Refutador.** Inserts conferidos um a um, nenhum manda user_id: crmService.ts:217 (deals), 360 (pipelines), 380 (stages), 434 (contacts), 487 (companies), 557-563 (activities). Banco: `crm_deals_member_insert`, `crm_contacts_member_insert`, `crm_companies_member_insert`, `crm_pipelines_member_insert`, `crm_stages_member_insert` e `crm_activities_member_insert` têm todas o mesmo WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; li is_workspace_admin(uid, ws) = dono da workspace OU workspace_members.role IN ('owner','admin'). REFUTO a sub-afirmação de moveDealToStage (linhas 276-291): não há estado parcial. A policy de UPDATE de crm_deals é `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e as linhas gravadas pelo app ficam com user_id NULL, então para o mesmo membro não-admin o UPDATE do estágio casa 0 linhas e volta sem erro — o estágio NÃO muda antes de logActivity lançar. Resto do achado confirmado; latente hoje (crm_deals 0 linhas).

### Falha ao listar agentes vira tela de onboarding: o dashboard convida a 'Criar Primeiro Agente' quando a consulta quebra

`src/services/dashboardService.ts:160`

**Defeito.** listAgentsForDashboard() trata erro de consulta e exceção devolvendo `[]`. Quem consome não distingue 'não há agentes' de 'não consegui ler os agentes'.

**O que o usuário vê.** Dashboard (src/pages/DashboardPage.tsx:67 `queryFn: listAgentsForDashboard`): com rede caindo, token expirado ou RLS negando, `agents.length === 0` dispara o empty state 'Inicie sua Frota Neural / Criar Primeiro Agente' (DashboardPage.tsx:156-163). O dono vê a frota como se não existisse e é convidado a recriar agentes que já existem; os KPIs 'Agentes Totais' e 'Live Deployment' (DashboardPage.tsx:174) aparecem zerados como medição.

**Evidência.** src/services/dashboardService.ts:166-174 `if (error) { logger.error('Failed to list dashboard agents', ...); return []; } ... catch (e) { logger.error('Dashboard agents fetch crashed', ...); return []; }`. Consumo: src/pages/DashboardPage.tsx:156 `{agents.length === 0 ? (<SharedEmptyState title="Inicie sua Frota Neural" actionLabel="Criar Primeiro Agente" ...`.

**Correção.** Relançar o erro (`throw error`) e deixar o React Query expor `isError`; a tela já tem o componente QueryErrorState para esse caso. Mesmo tratamento em getRecentDashboardTraces (dashboardService.ts:246-263), que zera o feed de atividade pelo mesmo caminho.

**Refutador.** Comportamento confirmado, mas a linha citada esta errada: dashboardService.ts tem 136 linhas, nao existe :160/:166-174. O codigo real esta em src/services/dashboardService.ts:38-46 (`if (error) { logger.error('Failed to list dashboard agents', ...); return []; } ... catch (e) { logger.error('Dashboard agents fetch crashed', ...); return []; }`) — o trecho citado e textualmente correto, so ancorado na linha errada. Consumo confirmado: src/pages/DashboardPage.tsx:67 `queryFn: listAgentsForDashboard`, :156 `{agents.length === 0 ? (<SharedEmptyState`, :159 title="Inicie sua Frota Neural", :161 actionLabel="Criar Primeiro Agente", :174 `value: agents.length`. Cenario real: `select count(*) from agents` = 1, entao uma falha de leitura realmente trocaria a frota existente pelo convite de onboarding. Dois reparos no achado: (a) a correcao proposta e falsa — `grep -c QueryErrorState src/pages/DashboardPage.tsx` = 0, a tela NAO tem esse componente; (b) o padrao ja esta registrado em docs/auditoria-estado-2026-08/02-services.md:144, que lista os `return []` de dashboardService em ':40,45,62,67,97,101,125,132' e os classifica como 'catches defensivos, nao stubs' — a consequencia na UI nao esta la, por isso mantenho confirmado, mas baixo de alto para medio.

### Trigger sobrescreve o updated_at enviado pelo sync e quebra o last-write-wins entre dispositivos

`src/services/e2eeService.ts:254`

**Defeito.** O update manda `updated_at: n.updated_at` (o carimbo da nota recebida), mas existe um trigger BEFORE UPDATE em notebook_notes que faz `NEW.updated_at = NOW()` incondicionalmente. O relógio em que toda a reconciliação se apoia (planReconciliation compara `loc.updated_at` com `inc.updated_at`) passa a registrar a hora do import, não a da edição.

**O que o usuário vê.** Usuário edita no dispositivo A, exporta, importa em B. Em B as notas ficam com updated_at = hora do import. Ao exportar de B e importar de volta em A, tudo que A editou depois aparece como "local mais novo" ou o contrário conforme a hora do import, e o plano classifica como keep/update pelo motivo errado — edições reais são descartadas em silêncio no painel Sync E2EE.

**Evidência.** Front — src/services/e2eeService.ts:252-255: `.update({ title: n.title, body_md: n.body_md, tags: ..., is_archived: ..., updated_at: n.updated_at })`; comparação em src/services/e2eeService.ts:199-203 (`const tLoc = Date.parse(loc.updated_at || ""); ... if (tInc > tLoc + conflictWindowMs) plan.toUpdate.push(inc);`). Banco — pg_trigger: `CREATE TRIGGER update_notebook_notes_updated_at BEFORE UPDATE ON public.notebook_notes FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`, e a função é `BEGIN NEW.updated_at = NOW(); RETURN NEW; END;`.

**Correção.** Guardar o carimbo de origem numa coluna própria (ou desativar o trigger para esta gravação via função SECURITY DEFINER) e comparar por ela; hoje o updated_at do banco significa "hora da última escrita local", não "hora da edição".

**Refutador.** Conferi os dois lados. Front: src/services/e2eeService.ts:252-255 manda `updated_at: n.updated_at`; a classificação depende dele em :199-203 (`tLoc`/`tInc`) e :202-211. Banco: pg_trigger devolve `CREATE TRIGGER update_notebook_notes_updated_at BEFORE UPDATE ON public.notebook_notes FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()` e pg_get_functiondef mostra `NEW.updated_at = NOW(); RETURN NEW;` — incondicional. Então o carimbo enviado no UPDATE é descartado (o do INSERT, :236, sobrevive: não há trigger BEFORE INSERT). O relógio do last-write-wins passa a ser 'hora do último import', e no round-trip seguinte uma edição mais nova pode ser classificada como toUpdate e sobrescrita. Baixei para médio: notebook_notes está vazia (0 linhas), então a perda é latente.

### Configuracao HuggingFace so grava para admin do workspace — upsert sem user_id

`src/services/hfConfigService.ts:164`

**Defeito.** O upsert em `hf_config` manda `workspace_id` e o patch, mas nao `user_id`. A policy de INSERT exige `(user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))` e a de UPDATE exige `(user_id = auth.uid() OR is_workspace_admin(...))`; com user_id NULL so passa quem for admin do workspace. Membro comum recebe erro de RLS ao salvar, e nenhum valor fica gravado.

**O que o usuário vê.** Em Configuracoes > HuggingFace, um membro nao-admin altera um toggle (ex.: reranker do RAG) e salva: a chamada estoura e a tela volta aos defaults; ele acha que a preferencia foi aplicada ao workspace quando nada mudou. Tabela `hf_config` com 0 linhas hoje.

**Evidência.** src/services/hfConfigService.ts:164-172 `.upsert({ workspace_id: workspaceId, ...patch, updated_at }, { onConflict: 'workspace_id' })`. Banco: `hf_config_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `hf_config_member_update` qual `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `select count(*) from hf_config` = 0.

**Correção.** Incluir `user_id` do chamador no upsert (ou decidir no banco que config de workspace e sempre de admin e dizer isso na UI).

**Refutador.** src/services/hfConfigService.ts:164-172 — .upsert({ workspace_id: workspaceId, ...patch, updated_at }, { onConflict: 'workspace_id' }); nao manda user_id, e HfConfig (:17-26) nao tem esse campo, entao o patch nunca o traz. Banco: hf_config_member_insert with_check ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))) e hf_config_member_update qual ((user_id = auth.uid()) OR is_workspace_admin(...)); RLS on; user_id nullable sem default; nenhum trigger em hf_config; count(*)=0. Com user_id NULL o termo user_id = auth.uid() e NULL, entao so passa admin de workspace. Consumidor real: src/components/settings/HuggingFaceTab.tsx:8 via src/hooks/useHfConfig.ts:25 (mutationFn saveHfConfig).

### Membro não-admin nunca consegue criar playbook de incidente nem experimento de prompt

`src/services/incidentService.ts:72`

**Defeito.** `createPlaybook` monta o payload com workspace_id e created_by, mas sem `user_id`. A política INSERT de `incident_playbooks` é `workspace_id IN (...) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`: com user_id NULL, a primeira metade do OR é NULL e só `is_workspace_admin` pode salvar a inserção. Não há default nem trigger que preencha user_id. Mesmo defeito em `promptExperimentService.create` (src/services/promptExperimentService.ts:109-114, que grava created_by mas não user_id).

**O que o usuário vê.** Um membro do workspace sem papel de admin abre src/pages/IncidentPlaybooksPage.tsx, preenche o playbook e salva: recebe 'Falha ao criar' com erro 42501 (linha 141). Admins conseguem; qualquer outro perfil não. O mesmo acontece ao criar um experimento A/B.

**Evidência.** src/services/incidentService.ts:73-83 `const payload = { workspace_id, name, description, trigger_type, trigger_config, actions, enabled, cooldown_minutes, created_by }` — sem user_id. src/services/promptExperimentService.ts:111 `.insert({ ...input, created_by: u.user.id })` — `input` (linhas 94-106) não tem user_id. Banco (pg_policies): incident_playbooks_member_insert e prompt_experiments_member_insert, with_check = `((workspace_id IN (...)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema.columns: user_id com column_default NULL nas duas tabelas; pg_trigger só traz triggers de updated_at.

**Correção.** Acrescentar `user_id: auth.uid()` ao payload dos dois inserts (ou preencher no trigger BEFORE INSERT da tabela).

**Refutador.** Conferi os dois inserts e as duas políticas. src/services/incidentService.ts:72-85: payload com workspace_id e created_by, sem user_id. src/services/promptExperimentService.ts:109-114: `.insert({ ...input, created_by: u.user.id })` e o tipo de `input` (:94-106) não tem user_id. pg_policies incident_playbooks_member_insert e prompt_experiments_member_insert, with_check = ((workspace_id IN (...)) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); user_id com column_default NULL nas duas tabelas; pg_trigger só traz update_*_updated_at (nenhum BEFORE INSERT que preencha). pg_get_functiondef(is_workspace_admin(uuid,uuid)) exige owner do workspace ou workspace_members.role IN ('owner','admin') — membro comum não passa. Consumidores reais e SEM gate de RBAC na página: src/pages/IncidentPlaybooksPage.tsx:119 e :149 (grep por admin/RBAC/Permission na página não retorna nada) e src/components/prompts/CreateExperimentDialog.tsx:66.

### Relatório de decaimento devolve tudo zerado quando a consulta falha

`src/services/knowledgeDecayService.ts:92`

**Defeito.** Tanto o erro do PostgREST (linha 92-95) quanto qualquer exceção (linha 129-134) devolvem o objeto `empty`, com `total_scanned: 0` e as quatro contagens em 0. A tela não tem como distinguir 'nenhuma memória decaída' de 'não consegui ler o banco'.

**O que o usuário vê.** Usuário abre a tela de decaimento de conhecimento; com a leitura de `agent_memories` barrada por RLS ou rede, a página mostra 'total analisado: 0' e nenhum item — ele conclui que o conhecimento está todo em dia, quando na verdade nada foi medido.

**Evidência.** src/services/knowledgeDecayService.ts:76-83 define `const empty: DecayReport = { total_scanned: 0, fresh_count: 0, review_count: 0, refresh_count: 0, archive_count: 0, items: [] }`; :92-95 `if (memErr) { logger.error(...); return empty; }`; :129-134 `catch (e) { logger.error('detectKnowledgeDecay threw', ...); return empty; }`. Consumidor: src/pages/KnowledgeDecayPage.tsx:74,121 `const total = report?.total_scanned ?? 0;`.

**Correção.** Propagar o erro para o React Query (throw) e deixar a tela renderizar estado de falha, reservando o relatório zerado para o caso de leitura bem-sucedida sem linhas.

**Refutador.** src/services/knowledgeDecayService.ts:76-83 define `empty` com total_scanned 0 e as 4 contagens 0; :92-95 devolve `empty` no erro do PostgREST e :129-134 no catch. src/pages/KnowledgeDecayPage.tsx:72-76 consome via useQuery sem ramo de erro algum e :121 `const total = report?.total_scanned ?? 0;` — 'não consegui ler' e 'nada decaído' viram a mesma tela. Confirmado nos dois lados (serviço e consumidor).

### Help Center público é sempre vazio para visitante deslogado: kb_articles e help_centers não têm policy para anon

`src/services/knowledgeManagementService.ts:105`

**Defeito.** As leituras públicas (`getHelpCenterBySlug`, `listPublicArticles`, `getPublicArticleBySlug`) batem em `help_centers` e `kb_articles`, que têm RLS ligada e NENHUMA policy de SELECT para o papel `anon` — só `*_member_select` para `authenticated` por workspace. O GRANT de SELECT para anon existe, então não há erro: a consulta devolve 0 linhas.

**O que o usuário vê.** Rota pública `/help/:slug` (fora do AuthGuardLayout, `src/App.tsx:271-301`): qualquer pessoa sem login abre o link do Help Center e vê "central não encontrada" / lista de artigos vazia, mesmo com `is_published = true`. Logado e membro do workspace, a mesma tela funciona — por isso o bug não aparece em teste interno.

**Evidência.** knowledgeManagementService.ts:45-54 (`help_centers ... .eq('is_published', true).maybeSingle()`) e 105-120 (`kb_articles ... .eq('status','published')`). Banco: `pg_policies` para help_centers → apenas `help_centers_member_select {authenticated}`; para kb_articles → apenas `kb_articles_member_select {authenticated}`; `pg_class.relrowsecurity = true` nas duas. Para comparação, forum_threads/forum_posts TÊM `*_public_read` com roles `{anon,authenticated}` — o par faltou só nessas duas tabelas.

**Correção.** Criar policy de SELECT para `anon` em help_centers (is_published = true) e kb_articles (status = 'published' e help_center publicado), espelhando `forum_threads_public_read`. É DDL em produção — chamar o dono.

**Refutador.** Rotas públicas confirmadas fora do AuthGuardLayout: App.tsx:271-301 (`/help/:slug`, `/help/:slug/:articleSlug`), o guard só começa em :302. Serviço: knowledgeManagementService.ts:45-54 e 105-120. Banco: pg_policy em help_centers e kb_articles só tem `*_member_select/insert/update/delete` com roles `{authenticated}`, relrowsecurity = true nas duas, e `role_table_grants` mostra SELECT para `anon` nas duas — logo 0 linhas sem erro, como o achado diz. forum_threads/forum_posts de fato têm `*_public_read` com `{anon,authenticated}`. Rebaixei de crítico: help_centers tem 0 linhas, não existe Help Center publicado para o link quebrar hoje; e a correção é DDL em produção (dono).

### Card de saúde de embeddings sempre 0/0/0: escopo passa por knowledge_bases, que não liga nas collections reais

`src/services/knowledgeManagementService.ts:466`

**Defeito.** `workspaceDocumentIds` monta o universo em 3 saltos (knowledge_bases → collections.knowledge_base_id → documents.collection_id). Em produção `knowledge_bases` tem 0 linhas e as 2 collections existentes têm `knowledge_base_id = NULL`, então `kbIds` sai vazio e a função devolve `[]` no primeiro salto — `getEmbeddingHealth` retorna `{pending:0, failed_retryable:0, dead_letter:0}` sem nunca consultar `chunks`.

**O que o usuário vê.** Gestão de Conhecimento (`src/pages/KnowledgeManagementPage.tsx:98` e :105): o card de saúde mostra 0 pendentes / 0 falhas / 0 dead-letter e a lista de chunks mortos fica vazia, mesmo que existam chunks parados em 'failed' com 5 tentativas. É exatamente o que o comentário do arquivo diz que o recurso existe para evitar: "chunk morto é invisível — o documento fica no banco mas nunca é achado pela busca".

**Evidência.** knowledgeManagementService.ts:466-489 (`knowledge_bases` → `.in('knowledge_base_id', kbIds)` → `.in('collection_id', colIds)`) e :491-495 (`if (docIds.length === 0) return { pending: 0, failed_retryable: 0, dead_letter: 0 }`). Banco: `select count(*) from knowledge_bases` = 0, `collections` = 2, `documents` = 2, `chunks` = 2; join chunks→documents→collections devolve `knowledge_base_id = null` nas duas linhas. A própria tabela `chunks` já tem as colunas `workspace_id` e `knowledge_base_id` (types.ts, Row de chunks), dispensando o fan-out.

**Correção.** Filtrar `chunks` direto por `.eq('workspace_id', workspaceId)` (a RLS já restringe) em vez dos 3 saltos — elimina também o risco de 414 por URL gigante no `.in('document_id', [...])` quando o workspace tiver centenas de documentos.

**Refutador.** knowledgeManagementService.ts:466-489 faz os 3 saltos (knowledge_bases → collections.knowledge_base_id → documents.collection_id) e :491-495 devolve `{pending:0, failed_retryable:0, dead_letter:0}` sem tocar em chunks quando docIds é vazio. Banco: knowledge_bases = 0 linhas, collections = 2 (as duas com knowledge_base_id null), documents = 2, chunks = 2 — kbIds sai vazio e a função retorna [] no primeiro salto, como o achado diz. A alternativa citada existe: chunks tem as colunas workspace_id e knowledge_base_id. Consumidor conferido: KnowledgeManagementPage.tsx:92-107. Rebaixei de alto porque hoje os chunks têm 0 'pending' e 0 'failed' (conferi), então o 0/0/0 exibido está correto por acaso; o número vira mentira no primeiro chunk parado.

### Criar coleção não grava user_id/workspace_id que a RLS exige — falha sempre fora do caminho com KB

`src/services/knowledgeService.ts:37`

**Defeito.** Os três criadores de coleção inserem sem `user_id` e sem `workspace_id`. A policy de INSERT de `collections` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`. O único preenchimento automático é o trigger `collections_fill_workspace`, que copia workspace_id da KB **apenas quando knowledge_base_id vem preenchido** e nunca preenche user_id. Resultado: createCollection (sem KB) falha sempre com 42501; createCollectionForKB/createCollectionInKB só passam para quem é admin do workspace.

**O que o usuário vê.** Base de Conhecimento → detalhe da base → "Nova collection": um membro comum do workspace preenche nome/descrição, salva e recebe o toast cru `new row violates row-level security policy for table "collections"` (src/components/knowledge/KnowledgeBaseDetail.tsx:97-105). Só admin consegue criar coleção.

**Evidência.** Front — src/services/knowledgeService.ts:37-41 `.from('collections').insert({ name, description })`; :283-285 `.insert({ name, knowledge_base_id: kb_id })`; :378-380 `.insert({ name, description, knowledge_base_id: kbId })` | Banco: pg_policies → `collections_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `collections_fill_workspace` = `IF NEW.workspace_id IS NULL AND NEW.knowledge_base_id IS NOT NULL THEN SELECT workspace_id INTO NEW.workspace_id FROM knowledge_bases ...` (não toca em user_id).

**Correção.** Incluir `user_id` do usuário autenticado (e `workspace_id` resolvido por `resolveWorkspaceIdAtual()`, como já faz createKnowledgeBaseWithWorkspace em :260) nos três inserts de coleção.

**Refutador.** Confirmado só no caminho que a UI usa; a parte mais grave do achado é sobre código sem consumidor. Banco: `collections_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; o trigger `collections_fill_workspace_trg` roda `collections_fill_workspace`, cujo corpo medi por pg_proc: `IF NEW.workspace_id IS NULL AND NEW.knowledge_base_id IS NOT NULL THEN SELECT workspace_id INTO NEW.workspace_id FROM public.knowledge_bases WHERE id = NEW.knowledge_base_id; END IF;` — não toca em user_id, como o achado diz. Front conferido: :37-41 `createCollection` insere `{ name, description }`; :283-285 `createCollectionInKB` insere `{ name, knowledge_base_id: kb_id }`; :378-380 `createCollectionForKB` insere `{ name, description, knowledge_base_id: kbId }`. DERRUBO a parte 'createCollection (sem KB) falha sempre com 42501' por falta de consumidor: a única referência a `createCollection` fora do service é src/test/knowledge-service.test.ts:21 `expect(typeof mod.createCollection).toBe('function')`; `createCollectionInKB` não tem nenhum chamador. O único caminho vivo é `createCollectionForKB`, chamado em src/components/knowledge/KnowledgeBaseDetail.tsx:97 (toast :98), que passa knowledge_base_id → trigger preenche workspace_id, user_id fica NULL → só workspace_admin cria coleção; o membro comum recebe o erro cru da RLS via `toast.error(e instanceof Error ? e.message : 'Erro')` (:104). Por isso rebaixo de alto para médio: o efeito real é 'só admin cria coleção na base', não 'criação de coleção quebrada em geral'.

### Gráfico de ingestões perde o fim do dia: buckets por data UTC a partir da meia-noite local

`src/services/knowledgeService.ts:525`

**Defeito.** getIngestionThroughput monta as chaves dos buckets com `d.toISOString().slice(0,10)` sobre datas fixadas em meia-noite LOCAL (`since.setHours(0,0,0,0)`), mas classifica cada linha por `row.created_at.slice(0,10)`, que é a data UTC. Em UTC-3, tudo que acontece das 21h à meia-noite local cai na data UTC seguinte: as ingestões do fim do dia de hoje não encontram bucket (`if (!bucket) continue`) e somem do gráfico, e as de ontem à noite são contadas como se fossem de hoje.

**O que o usuário vê.** Base de Conhecimento → gráfico "Ingestões por dia" (src/components/knowledge/RealtimeVectorCharts.tsx:45): quem ingere documentos à noite (depois das 21h, horário de Brasília) vê a barra de hoje sem aquelas ingestões, e no dia seguinte elas aparecem somadas no dia errado. O total do período também fica menor que a realidade.

**Evidência.** Front — src/services/knowledgeService.ts:526-528 `since.setHours(0, 0, 0, 0);`, :541 `const day = d.toISOString().slice(0, 10);`, :546-548 `const day = String(row.created_at ?? '').slice(0, 10); const bucket = buckets.get(day); if (!bucket) continue;` | Banco: document_ingestions.created_at é `timestamp with time zone` (information_schema), ou seja, devolvido em UTC pelo PostgREST.

**Correção.** Derivar a chave do bucket e a da linha na mesma referência — ex.: formatar `created_at` no fuso local (`toLocaleDateString('sv-SE')` ou `Intl.DateTimeFormat` com timeZone fixo) antes do slice, ou montar os buckets em UTC puro (`setUTCHours(0,0,0,0)`).

**Refutador.** Conferido linha a linha e no tipo da coluna. src/services/knowledgeService.ts:526-528 `const since = new Date(); since.setDate(since.getDate() - (days - 1)); since.setHours(0, 0, 0, 0);` — meia-noite LOCAL; :538-543 monta as chaves com `const day = d.toISOString().slice(0, 10)` (data UTC dessa meia-noite local); :546-548 classifica cada linha por `const day = String(row.created_at ?? '').slice(0, 10); const bucket = buckets.get(day); if (!bucket) continue;` — data UTC do registro. Banco: information_schema.columns → document_ingestions.created_at é `timestamp with time zone`, devolvido em UTC pelo PostgREST. Em UTC-3 cada balde passa a valer de 21h do dia anterior a 21h do dia, então o que entra das 21h à meia-noite local é contado no dia seguinte; e o que entra depois das 21h de HOJE cai numa chave UTC de amanhã, que não existe no mapa, e é descartado pelo `continue` — some do gráfico e do total do período. Consumo confirmado: src/components/knowledge/RealtimeVectorCharts.tsx:41-47 `useQuery({ queryKey: ['ingestion_throughput'], queryFn: () => getIngestionThroughput(14), refetchInterval: 60_000 })` e :54 `maxDay`. Não documentado como defeito: as únicas menções a `getIngestionThroughput` em docs/ são docs/qa/05-PROGRESSO.md:764 (etapa 304, que apenas registra a criação da função) e docs/auditoria-2026-12-14/detalhe/A2.md:100, que fecha o componente como CONCLUÍDO.

### Marketplace: filtro de preço/nota e "Total instalações" aplicados depois do limite de 60

`src/services/marketplaceService.ts:128`

**Defeito.** listSkills busca no máximo `limit` (60) linhas ordenadas por install_count e só então filtra pricing/minRating e reordena por avg_rating em memória. O resultado é um recorte: as skills pagas ou bem avaliadas que ficaram fora das 60 primeiras somem do catálogo, e a soma de install_count da página é exibida como total.

**O que o usuário vê.** Marketplace Monetizado (src/pages/MarketplaceMonetizedPage.tsx:67): filtrar 'Pagas' ou 'Melhor avaliadas' devolve apenas o que havia entre as 60 mais instaladas; o card 'Total instalações' (linha 77 `skills.reduce((s,k)=>s+k.install_count,0)`, rótulo em 106-110) conta só a página — já hoje skill_registry tem 72 skills públicas, 12 fora da conta.

**Evidência.** Front: src/services/marketplaceService.ts:128 `.select('*').eq('is_public', true).limit(limit)` (limit default 60, linha 125), 131-132 ordenação no banco por created_at/install_count, 148-151 filtros e sort em memória; src/pages/MarketplaceMonetizedPage.tsx:77 e 106-110. Banco: `select count(*) filter (where is_public) from skill_registry` = 72.

**Correção.** Levar pricing/minRating/sort para a consulta (join ou view com skill_marketplace_meta) e buscar o total com `count: 'exact'` em vez de somar a página.

**Refutador.** Front: src/services/marketplaceService.ts:125 `limit = 60` por padrão, 128 `.from('skill_registry').select('*').eq('is_public', true).limit(limit)`, 131-132 ordenação no banco e 148-151 `pricing`/`minRating`/`top_rated` aplicados em memória sobre o recorte. Tela: src/pages/MarketplaceMonetizedPage.tsx:65-68 `queryFn: () => listSkills({ ...filters, search })` e 77 `skills.reduce((s, k) => s + k.install_count, 0)` exibido no StatCard 'Total instalações' (linhas ~105-110). Banco: `select count(*) from skill_registry where is_public` = 72 (medido), logo 12 skills públicas ficam fora do recorte e da conta.

### getDashboardMetrics ignora o erro das três consultas: falha de RLS/rede vira KPI zerado em Implantações

`src/services/monitoringService.ts:426`

**Defeito.** As três consultas do Promise.all devolvem `{data, error}` e nenhuma tem o `error` conferido. O builder do supabase-js não rejeita a promise em erro de consulta, então uma negativa de RLS, um timeout de statement (authenticated tem statement_timeout=8s) ou uma falha de rede terminam em `count` indefinido e `data` nulo — e o serviço devolve 0 como se fosse medição.

**O que o usuário vê.** Na página Implantações os três cartões do topo ("Execuções 24h", "Custo diário", "Alertas ativos") mostram 0, $0.00 e 0. A pessoa lê "nenhum alerta ativo e custo zero" quando o que houve foi a consulta falhar; o refetchInterval de 30s repinta o mesmo zero indefinidamente, sem nenhum indicador de erro na tela.

**Evidência.** src/services/monitoringService.ts:426-448 — `const [tracesResult, alertsResult, usageResult] = await Promise.all([...]);` seguido direto de `const dailyCost = ((usageResult.data ?? []) as ...).reduce(...)` e `return { executions24h: tracesResult.count || 0, activeAlerts: alertsResult.count || 0, dailyCost }` — nenhum `if (error) throw`. Consumidor: src/pages/DeploymentsPage.tsx:57-61 (`queryFn: getDashboardMetrics, refetchInterval: 30000`) e linhas 264/270/276 `val: metrics?.executions24h?.toLocaleString() || '0'`, `val: `$${metrics?.dailyCost?.toFixed(2) || '0.00'}``, `val: metrics?.activeAlerts || '0'`.

**Correção.** Conferir `tracesResult.error`, `alertsResult.error` e `usageResult.error` e lançar (o useQuery da página já tem como mostrar estado de erro), em vez de devolver zeros.

**Refutador.** A linha citada está errada: src/services/monitoringService.ts tem 240 linhas; não existe linha 426. A função está em :192-217. Mas o trecho citado é literal: :195 `const [tracesResult, alertsResult, usageResult] = await Promise.all([...])` (trace_events head/count, alerts head/count, usage_records select cost_usd) e :209-216 `const dailyCost = ((usageResult.data ?? []) ...).reduce(...)` e `return { executions24h: tracesResult.count || 0, activeAlerts: alertsResult.count || 0, dailyCost }` — nenhum `if (error) throw` em nenhuma das três. Consumidor conferido e com linhas exatas: src/pages/DeploymentsPage.tsx:56-60 (`queryFn: getDashboardMetrics, refetchInterval: 30000`, sem leitura de isError) e :264/:270/:276 (`metrics?.executions24h?.toLocaleString() || '0'`, `` `$${metrics?.dailyCost?.toFixed(2) || '0.00'}` ``, `metrics?.activeAlerts || '0'`). Baixei de alto para medio: as três tabelas estão vazias hoje (usage_records 0, trace_events 0, alerts 0), então o zero é indistinguível de qualquer jeito; o defeito é o engolir do erro, que só aparece quando houver dado.

### Daily Note duplica e depois quebra com PGRST116

`src/services/noteTemplatesService.ts:119`

**Defeito.** openOrCreateDailyNote procura a nota do dia com `.maybeSingle()` sobre (collection_id, is_daily, note_date) — trio sem índice único no banco. E quando o UPDATE que marca is_daily/note_date falha, a função devolve a nota não marcada (só loga warn), de modo que a próxima abertura cria outra nota. A partir de duas linhas no mesmo dia, maybeSingle passa a devolver PGRST116 e a função lança. O mesmo padrão em 130-135: busca o template por name='Daily Note' com maybeSingle, sem filtro is_builtin, e createTemplate aceita nome livre.

**O que o usuário vê.** Super Cérebro → Daily Note: o botão passa a criar nota nova a cada clique/dia; depois do primeiro par duplicado (duas abas, ou um UPDATE barrado pela RLS) a abertura do dia falha com erro e não abre mais. Basta também o usuário criar um template chamado 'Daily Note' para a abertura quebrar.

**Evidência.** Front: src/services/noteTemplatesService.ts:119-126 `.eq('collection_id', ...).eq('is_daily', true).eq('note_date', today).maybeSingle()`; 161-170 `.update({ is_daily: true, note_date: today })` com `if (upErr) { logger.warn(...); return note; }`; 130-135 `.eq('name', 'Daily Note').maybeSingle()`. Banco: pg_indexes de notebook_notes só tem `notebook_notes_pkey` (nenhum único em collection_id/note_date/is_daily) e notebook_note_templates só tem `notebook_note_templates_pkey` (nenhum único em workspace_id/name).

**Correção.** Criar índice único parcial em notebook_notes(collection_id, note_date) WHERE is_daily, usar upsert em vez de select+insert, e filtrar o template por is_builtin com `.limit(1).maybeSingle()`.

**Refutador.** Front: src/services/noteTemplatesService.ts:119-125 `.eq('collection_id', ...).eq('is_daily', true).eq('note_date', today).maybeSingle()`; 161-170 `.update({ is_daily: true, note_date: today })` com `if (upErr) { logger.warn('daily.mark.failed', ...); return note; }` — devolve a nota não marcada; 130-135 busca o template por `.eq('name', 'Daily Note').maybeSingle()` sem filtro is_builtin, e createTemplate (linhas 49-58) aceita nome livre (`insert({ ...input, is_builtin: false })`), então o usuário consegue criar um segundo 'Daily Note' no mesmo workspace. Banco (pg_indexes, consultado por mim): notebook_notes só tem `notebook_notes_pkey` e notebook_note_templates só tem `notebook_note_templates_pkey` — nenhum único em (collection_id, note_date, is_daily) nem em (workspace_id, name). Consumidor real: src/pages/SuperCerebroPage.tsx:118 `openOrCreateDailyNote({...})`. Latente hoje: notebook_notes = 0 e notebook_note_templates = 0 linhas.

### notesService.createNote não grava user_id — membro que não é admin do workspace não consegue criar nota (RLS barra)

`src/services/notesService.ts:91`

**Defeito.** A policy de INSERT de `notebook_notes` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`. O insert manda workspace_id/collection_id/title/body_md e nada de `user_id` (nem `created_by`): com user_id NULL a primeira perna vira NULL e a policy só passa para owner/admin. Consequência em cadeia: como `user_id` nunca existe na linha, as policies de UPDATE e DELETE (`user_id = auth.uid() OR is_workspace_admin`) também só valem para admin.

**O que o usuário vê.** Tela: Super Cérebro → `src/components/super-cerebro/notebook/NoteEditor.tsx` / `useCreateNote`. Um membro cujo papel em `workspace_members` não seja 'owner' nem 'admin' clica em "Nova nota" e recebe erro de permissão (42501) — e hoje isso já atinge pelo menos uma conta real: `select role, count(*) from workspace_members` devolve 11 linhas 'admin' e **1 linha 'workspace_admin'**, valor que `is_workspace_admin` NÃO aceita (a função testa `role IN ('owner','admin')`).

**Evidência.** src/services/notesService.ts:91-100 `.from('notebook_notes').insert({ workspace_id: input.workspaceId, collection_id: input.collectionId, title: ..., body_md: ... })` | policy `notebook_notes_member_insert` with-check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` | `is_workspace_admin(uuid,uuid)`: `w.owner_id = _user_id OR wm.role IN ('owner','admin')` | coluna: `notebook_notes.user_id | YES | null` (nunca preenchida por trigger: só há trg_note_snapshot e update_updated_at, ambos BEFORE UPDATE)

**Correção.** Incluir `user_id: (await supabase.auth.getUser()).data.user?.id` (e `created_by`) no insert de createNote — e no de knowledge_links, pela mesma policy.

**Refutador.** Código e policy conferem: src/services/notesService.ts:91-100 insere workspace_id/collection_id/title/body_md e nada de user_id; `notebook_notes_member_insert` with-check = `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`; `is_workspace_admin(uuid,uuid)` testa `w.owner_id = _user_id OR wm.role IN ('owner','admin')`; a coluna user_id é nullable e nenhum trigger a preenche (só trg_note_snapshot e update_updated_at, ambos BEFORE UPDATE). Rebaixei para médio e corrigi o alcance: medi `workspace_members` — 11 linhas 'admin' em que o membro É o owner do workspace (passam pela policy) e 1 linha 'workspace_admin' num workspace com `owner_id IS NULL` (843ffdc3-22b8-4e56-98c3-0a60cef3a6ba) → só essa conta é barrada hoje. O consumidor também está errado no achado: quem chama useCreateNote é src/components/super-cerebro/notebook/SourcesPanel.tsx:13, não o NoteEditor.

### Girar segredo exige workspace_members enquanto a listagem usa owner_id

`src/services/settingsService.ts:100`

**Defeito.** listMaskedSecrets e rotateWorkspaceSecret usam critérios de permissão diferentes no servidor: get_masked_secrets libera pelo owner_id da workspace, rotate_workspace_secret exige uma linha em workspace_members com role owner/admin e lança 42501 quando não existe. Dono de workspace sem linha em workspace_members vê as chaves e nunca consegue girá-las.

**O que o usuário vê.** Settings → API keys: o dono da workspace lista as chaves normalmente, clica em 'Girar', e recebe 'sem permissao para girar este segredo' em toda tentativa — a chave comprometida continua valendo. Hoje 1 das 12 workspaces está nessa situação.

**Evidência.** Front: src/services/settingsService.ts:41-43 `rpc('get_masked_secrets', { p_workspace_id })` e 100-103 `rpc('rotate_workspace_secret', { p_secret_id, p_value })`. Banco: get_masked_secrets filtra `JOIN workspaces w ... WHERE w.owner_id = auth.uid()`; rotate_workspace_secret faz `IF NOT EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = auth.uid() AND m.role IN ('owner','admin')) THEN RAISE EXCEPTION 'sem permissao para girar este segredo' USING ERRCODE = '42501'`. Contagem: 12 workspaces, 1 sem o owner em workspace_members.

**Correção.** Alinhar rotate_workspace_secret ao mesmo critério da listagem (aceitar workspaces.owner_id além de workspace_members).

**Refutador.** Li as duas funções no banco. get_masked_secrets: `JOIN public.workspaces w ON w.id = ws.workspace_id WHERE ws.workspace_id = p_workspace_id AND w.owner_id = auth.uid()`. rotate_workspace_secret: `IF NOT EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = _workspace_id AND m.user_id = auth.uid() AND m.role IN ('owner','admin')) THEN RAISE EXCEPTION 'sem permissao para girar este segredo' USING ERRCODE = '42501'`. Front bate: src/services/settingsService.ts:41-43 e 100-103. Contagem conferida por mim: 12 workspaces, 1 cujo owner não tem linha em workspace_members — exatamente o caso que lista e não gira. Latente hoje: workspace_secrets tem 0 linhas.

### saveHarvestCheckpoint insere sem user_id e sem workspace_id — o INSERT é sempre recusado pela RLS e o erro é engolido

`src/services/skillHarvestService.ts:369`

**Defeito.** O upsert manda só repo_key, repos, file_offset e total_files. `skill_harvest_checkpoints.user_id` e `workspace_id` são nullable SEM default (a migration que previa `DEFAULT auth.uid()` foi no-op: ADD COLUMN IF NOT EXISTS sobre coluna já existente) e não há trigger BEFORE INSERT. O WITH CHECK da política exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`; com ambos NULL o predicado nunca é TRUE, então todo INSERT volta 42501. Além disso o `onConflict: 'user_id,repo_key'` jamais casaria, porque NULL não conflita no índice único.

**O que o usuário vê.** Tela de curadoria de skills (src/pages/SkillHarvestPage.tsx:261 e :272). O usuário roda uma varredura longa de monorepo, o toast diz 'O progresso foi salvo — rode de novo para continuar'. Nada foi salvo no banco: só o localStorage daquele navegador. Em outro dispositivo (ou depois de limpar o storage) a varredura recomeça do zero e queima cota da API do GitHub de novo, e o card de retomadas (HarvestCheckpointsCard, que some quando a lista vem vazia) nunca aparece. Medido: `select count(*) from public.skill_harvest_checkpoints` = 0.

**Evidência.** src/services/skillHarvestService.ts:369-377 — `.from('skill_harvest_checkpoints').upsert({ repo_key: ..., repos, file_offset: offset, total_files: total }, { onConflict: 'user_id,repo_key' })`; o erro só vira logger.warn em :379-384. Banco: information_schema.columns -> user_id uuid, is_nullable YES, column_default NULL; workspace_id idem. pg_policy `skill_harvest_checkpoints_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`. pg_trigger: só `update_skill_harvest_checkpoints_updated_at` (BEFORE UPDATE). pg_indexes: `skill_harvest_checkpoints_user_repo_uidx ON (user_id, repo_key)`.

**Correção.** Incluir `user_id` (do `supabase.auth.getUser()`) e o `workspace_id` corrente no payload do upsert, e deixar de engolir o erro remoto quando o INSERT falha por RLS (hoje o chamador não tem como saber que o checkpoint não existe).

**Refutador.** src/services/skillHarvestService.ts:368-377: upsert com apenas repo_key, repos, file_offset, total_files e onConflict 'user_id,repo_key'; erro vira logger.warn em :379-384. Banco conferido: skill_harvest_checkpoints.user_id e .workspace_id são nullable com column_default NULL; o único trigger é update_skill_harvest_checkpoints_updated_at (BEFORE UPDATE); a policy skill_harvest_checkpoints_member_insert tem WITH CHECK `(workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` — com os dois NULL nunca é TRUE. count(*) = 0. Consumidor real: SkillHarvestPage.tsx:261 (onCheckpoint) e :272. Rebaixo de alto para medio: writeLocalCheckpoint roda antes (:366) e loadHarvestCheckpoint devolve o local quando o remoto falta (:355-357), então a retomada no mesmo navegador funciona; o que se perde é a retomada em outro dispositivo e o card de retomadas.

### Fila de curadoria mostra só os pedidos do próprio usuário e apresenta o resultado como a fila inteira

`src/services/skillObservabilityService.ts:72`

**Defeito.** fetchReviewQueue lê skill_reclassification_reviews sem nenhum filtro, e o cabeçalho do arquivo declara que usuário sem permissão recebe conjunto vazio e que a UI trata vazio como estado legítimo. A policy de SELECT da tabela é `requested_by = auth.uid()`: cada pessoa só enxerga as revisões que ela mesma pediu. O painel então soma pendentes, pendentes travados e confiança média sobre um recorte por autor e exibe isso como medição da fila de governança.

**O que o usuário vê.** Um curador abre o painel de observabilidade de skills (src/components/skills/SkillObservabilityPanel.tsx:31) e lê "0 pendentes" / "0 travados" enquanto a fila real tem revisões pedidas por outras pessoas. É exatamente o backlog que o comentário da função diz existir para enxergar ("pendentes antigos são exatamente o que o painel precisa enxergar") que fica invisível — e sem nenhum aviso de que a leitura foi recortada.

**Evidência.** src/services/skillObservabilityService.ts:9-10 — `* Todas as tabelas têm RLS restrita; um usuário sem permissão recebe conjunto * VAZIO do PostgREST (não erro), então a UI trata "vazio" como estado legítimo.`; :72-76 — `.from('skill_reclassification_reviews').select('id, status, source, confidence, created_at, reviewed_at').order('created_at', { ascending: false }).limit(ROW_LIMIT)`. Outro lado, banco (pg_policies): `skill_reclassification_reviews_own_select` cmd=SELECT qual=`(requested_by = (SELECT auth.uid()))`. Consumo dos números: src/lib/skills/observability.ts:208-245 (summarizeQueue conta pending/stalePending sobre as linhas recebidas).

**Correção.** Ou ampliar a policy de SELECT para curadores/admins do workspace (decisão do dono, é mudança de RLS), ou o serviço passar a devolver, junto do snapshot, que a leitura é limitada ao próprio usuário, e o painel rotular os números como "meus pedidos" em vez de "fila".

**Refutador.** Contrato confere nos dois lados. src/services/skillObservabilityService.ts:72-76 lê `skill_reclassification_reviews` sem filtro algum; pg_policies: `skill_reclassification_reviews_own_select` cmd=SELECT qual=`(requested_by = (SELECT auth.uid()))` (criada de propósito em supabase/migrations/20261114093000_rls_policies_17_tabelas.sql:246). A UI rotula como fila, não como 'meus pedidos': src/components/skills/SkillObservabilityPanel.tsx:114 `Fila de classificação` com métricas 'Pendentes', 'Mais antigo', '... parado(s) > N d' (:118-130), consumido em src/pages/SkillLibraryPage.tsx:104. Evidência extra que o achado não tinha e que fecha a incoerência: `decide_skill_reclassification` é SECURITY DEFINER e exige `is_workspace_admin(auth.uid())` — quem decide é admin, mas o SELECT só mostra o que ele mesmo pediu, então o admin curador não enxerga a fila que ele tem poder de decidir. Baixei de alto para medio porque o efeito só aparece com mais de um usuário pedindo revisão na mesma workspace e a tabela tem 0 linhas hoje (count no banco).

### Fila de reclassificação não tem o índice único que o código assume: duplicatas entram em silêncio

`src/services/skillReclassificationReviewService.ts:87`

**Defeito.** Toda a detecção de duplicata depende de `idx_skill_reclass_one_pending` (índice único parcial em skill_id WHERE status='pendente'). Esse índice NÃO existe em produção — a tabela só tem a PK. Os CHECKs de `status`, `source`, `confidence 0..1`, `skill_reclass_not_noop` e a FK para skill_registry também não existem (drift entre a migration e o banco).

**O que o usuário vê.** Tela de curadoria de skills: o curador clica em "enviar para revisão" duas vezes (ou dois curadores propõem a mesma skill) e a fila passa a ter duas pendências para a mesma skill, cada uma com um departamento. `submitReclassificationReviews` devolve `duplicates: []` sempre e reporta ambas como enfileiradas. Na aprovação, a primeira muda o departamento e a segunda estoura o conflito 40001 — trabalho de revisão jogado fora.

**Evidência.** skillReclassificationReviewService.ts:87 `if (code === '23505' || msg.includes('idx_skill_reclass_one_pending')) return 'duplicate'` e :240-292 ("um insert em lote falharia inteiro no primeiro conflito com o índice de pendência única"). Migration `supabase/migrations/20260728134423_4c544f99-0bd6-4b2b-ade0-88f3197d74da.sql:49-52` cria `CREATE UNIQUE INDEX IF NOT EXISTS idx_skill_reclass_one_pending ... WHERE status = 'pendente'`. Banco: `pg_indexes` em skill_reclassification_reviews devolve só `skill_reclassification_reviews_pkey1 (id)`; `pg_constraint` devolve só a PK — nenhum dos 4 CHECKs da migration e nenhuma FK.

**Correção.** Reaplicar o índice e os CHECKs em produção pelo fluxo de `docs/agentes/banco.md` (DDL — é do dono). Até lá, a RPC `decide_skill_reclassification` é a única proteção e ela não impede duas pendências simultâneas.

**Refutador.** skillReclassificationReviewService.ts:87 é `if (code === '23505' || msg.includes('idx_skill_reclass_one_pending')) return 'duplicate'`, e o comentário em :236-241 declara que o insert é um a um justamente por causa do 'índice de pendência única'. Migration confere: 20260728134423_4c544f99-0bd6-4b2b-ade0-88f3197d74da.sql:49-51 cria `idx_skill_reclass_one_pending ... WHERE status = 'pendente'` e :44 o CHECK skill_reclass_not_noop. Banco: pg_indexes em skill_reclassification_reviews devolve só `skill_reclassification_reviews_pkey1 (id)` e pg_constraint só a PK — nenhum CHECK, nenhuma FK, nenhum índice parcial. Drift real. Conferi também que o insert de fato passa: as policies são `*_own_insert/select/update/delete` com `requested_by = auth.uid()`, então duas pendências entram e, como o SELECT é por requested_by, um curador não enxerga a pendência do outro. Não vouch pela parte sobre o 40001 na aprovação (não li a RPC). O drift de migrations em geral está em ESTADO-ATUAL.md §3, mas esta instância não está nomeada lá.

### removeMember devolve sucesso sem checar linha afetada — toast 'Membro removido' com o membro ainda na lista

`src/services/teamsService.ts:105`

**Defeito.** Os dois deletes só olham `error`. A política `members_admin_delete` é USING `is_workspace_admin(auth.uid(), workspace_id)`: quando ela não bate, o PostgREST devolve 204 com 0 linhas e nenhum erro, então a função retorna normalmente. Pior: a tela chama a função condicionalmente (`if (member?.user_id)`) mas dá o toast de sucesso incondicionalmente, de modo que para convite pendente (user_id NULL) nada chega a ser executado.

**O que o usuário vê.** Tela Equipe & Papéis. Caso 1 — convite pendente: o botão de remover é renderizado para ele (TeamPage.tsx:238 `m.user_id !== user?.id` é true quando user_id é null), o usuário confirma, aparece 'Membro removido' e, no refetch, a linha continua lá para sempre. Caso 2 — quem não passa no is_workspace_admin (inclusive quem foi promovido a 'workspace_admin' pelo primeiro achado): mesmo toast verde, membro e papel intactos, privilégio preservado.

**Evidência.** src/services/teamsService.ts:105-111 — `.from('workspace_members').delete().eq('workspace_id', ...).eq('user_id', ...)` seguido só de `if (error) throw error`; e :117-123 o mesmo para `user_roles`. Consumidor: src/pages/TeamPage.tsx:107 `if (member?.user_id) await removeMember(wsId, member.user_id);` e :108 `toast.success('Membro removido')`. Banco: pg_policy `members_admin_delete` cmd=d USING `is_workspace_admin((SELECT auth.uid()), workspace_id)`; `user_roles_admin_delete` cmd=d USING a mesma função.

**Correção.** Pedir as linhas apagadas (`.delete().select('id')`) e lançar erro quando vier vazio; na tela, só dar o toast de sucesso quando removeMember tiver de fato rodado (convite pendente precisa de caminho próprio).

**Refutador.** Metade cai, metade fica. CAI o Caso 1 (convite pendente com user_id NULL): invite_workspace_member (pg_get_functiondef) faz `IF v_user_id IS NULL THEN RAISE EXCEPTION 'forbidden: invite requires an existing account for this e-mail'`, ou seja, convite nunca grava user_id NULL; medido: 0 linhas com user_id NULL em workspace_members (12 de 12 têm user_id, todas com accepted_at NULL). FICA o Caso 2: teamsService.ts:105-111 e :117-123 só checam `error`, e as policies members_admin_delete e user_roles_admin_delete são USING is_workspace_admin((SELECT auth.uid()), workspace_id) — DELETE filtrado devolve 0 linhas sem erro, e TeamPage.tsx:108 dá `toast.success('Membro removido')` (fora de qualquer condicional, apesar de o removeMember em :107 ser condicional). Alcançável em dois passos pela própria UI: o dono promove alguém a 'workspace_admin' (achado 1), esse membro passa a ter team.remove (role_permissions) mas não passa no is_workspace_admin, e cada remoção vira toast verde sem efeito. Rebaixo para medio: hoje todos os portadores de team.remove são donos, então o estado atual não reproduz; depende da promoção.

### Snapshot temporal devolve zero quando a consulta falha — erro vira medição

`src/services/temporalKnowledgeService.ts:104`

**Defeito.** Falha de leitura de `agent_memories` devolve o objeto `empty` (linhas 81-90: totais 0, buckets [], velocity 0, `parcial: false`); falha de `chunks` só é logada e segue com `chunks = []`; e o `catch` da linha 194 também devolve `empty`. A função nunca lança, então a UI não distingue "não há memória no período" de "a consulta foi barrada pela RLS/rede".

**O que o usuário vê.** Na aba Temporal do Super Cérebro (src/components/super-cerebro/TemporalGraphTab.tsx:88-98), se a leitura de agent_memories falhar o painel exibe "Memórias 0", "Chunks 0", "Velocidade 0 /dia" com o selo de parcial desligado. O `QueryErrorState` da linha 159, que existe justamente para esse caso, nunca aparece porque `snapshotError` fica sempre undefined.

**Evidência.** Front — src/services/temporalKnowledgeService.ts:104-107 `if (memErr) { logger.error(...); return empty; }`, :120-122 `if (chunkErr) { logger.error(...); }` (sem return nem flag) e :194-197 `catch (e) { logger.error(...); return empty; }`; consumo em src/components/super-cerebro/TemporalGraphTab.tsx:174 `{snapshot?.total_memories ?? 0}` e :175 `{(snapshot?.parcial ?? false) && ...}`, com o ramo de erro em :159 `<QueryErrorState error={erroConsulta} onRetry={recarregar} />`.

**Correção.** Propagar o erro (ou devolver um campo `falhou`/`erro` no snapshot) para a aba cair no `QueryErrorState` em vez de pintar zero; no mínimo marcar `parcial: true` quando `chunkErr` ocorrer.

**Refutador.** Linhas batem: temporalKnowledgeService.ts:104-106 `if (memErr) { logger.error(...); return empty; }`, :120-121 `if (chunkErr) { logger.error(...) }` sem return nem flag, :194-196 `catch (e) { logger.error(...); return empty; }`, com `empty` em :81-90 (totais 0, parcial:false). Consumidor conferido: TemporalGraphTab.tsx:86 `error: snapshotError`, :100 `const erroConsulta = snapshotError`, :158-159 `<QueryErrorState error={erroConsulta} onRetry={recarregar} />`, :174 `{snapshot?.total_memories ?? 0}`, :175 `{(snapshot?.parcial ?? false) && ...}`; e a própria queryFn (:90-98) ainda embrulha tudo num try/catch que cai em `getTemporalSnapshot(window)` — como o service nunca lança, snapshotError é sempre undefined e o QueryErrorState é código morto. Não documentado (grep temporalKnowledgeService em docs/auditoria-front-2026-12/ = 0). Corrijo de alto para medio por um exagero do achado: SELECT barrado por RLS no PostgREST filtra linhas, não devolve erro — só rede/5xx/400 chegam em memErr, então o cenário é falha de rede, não de permissão.

### createToolIntegration insere sem user_id — membro não-admin nunca consegue criar integração

`src/services/toolsService.ts:37`

**Defeito.** O insert manda workspace_id, name, description e type. A política de INSERT exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)`; `tool_integrations.user_id` é nullable sem default e não há trigger que o preencha, então o primeiro ramo nunca é TRUE. Só passa quem for dono do workspace ou tiver `workspace_members.role IN ('owner','admin')`.

**O que o usuário vê.** Tela Ferramentas (src/pages/ToolsPage.tsx:164). Um membro comum (ou qualquer um cujo papel tenha sido trocado para 'workspace_admin' pelo defeito anterior) preenche o diálogo 'Nova capacidade' e clica salvar: o toast de erro mostra 'new row violates row-level security policy for table "tool_integrations"' em toda tentativa. Medido: `select count(*) from public.tool_integrations` = 0 — a tabela nunca recebeu uma linha.

**Evidência.** src/services/toolsService.ts:37-42 — `.from('tool_integrations').insert({ workspace_id: params.workspaceId, name: ..., description: ..., type: params.type })`. Banco: information_schema.columns -> tool_integrations.user_id uuid, is_nullable YES, column_default NULL. pg_policy `tool_integrations_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`. pg_trigger em tool_integrations: nenhum. pg_class.relrowsecurity = true.

**Correção.** Acrescentar `user_id` (id do usuário autenticado) ao payload do insert.

**Refutador.** src/services/toolsService.ts:37-42 insere só workspace_id, name, description, type. Banco: tool_integrations.user_id nullable sem default, nenhum trigger na tabela, policy tool_integrations_member_insert com WITH CHECK `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` — o primeiro ramo (que é o motivo de a coluna existir) está morto. Reachability conferida: a rota /tools NÃO tem ProtectedRoute (src/App.tsx:461-467) e ToolsPage não tem AccessControl, então qualquer membro abre o diálogo; ToolsPage.tsx:174 mostra `toast.error(e.message)`, ou seja, a mensagem crua de RLS. count(*) tool_integrations = 0. Rebaixo para medio porque dono/wm.role admin consegue criar (ramo is_workspace_admin).

## P3 — baixo

### Banner de alertas criticos desaparece em vez de avisar a falha — e o QueryErrorState da tela e codigo morto

`(sem arquivo)`

**Defeito.** None

**O que o usuário vê.** None

**Evidência.** None

**Refutador.** Codigo morto confirmado, impacto quase nulo. Linha errada de novo (:217/:226-232 nao existem em arquivo de 136 linhas): o real e src/services/dashboardService.ts:89-105, `if (error) { logger.error('Failed to fetch unresolved alerts', ...); return []; } return data ?? []; } catch { return []; }` — nunca lanca. Consumo: src/components/dashboard/DashboardAlerts.tsx:11-15 `useQuery({ queryKey: ['dashboard_alerts'], queryFn: () => getUnresolvedAlerts(5), retry: 1 })`, :16 `const erroConsulta = error`, :25-29 `if (erroConsulta) return <QueryErrorState error={erroConsulta} onRetry={recarregar} />`, :32 `if (alerts.length === 0) return null`. Como o queryFn nunca rejeita, `error` e sempre null e o ramo :25-29 e de fato inalcancavel — isso e verdade. O que derruba a gravidade: o cenario de dano descrito ('ha alerta nao resolvido no banco') nao existe nem pode existir. `select count(*) from alerts` = 0 e nao ha UM writer: grep por `from('alerts')` em src/ devolve so leituras (agentsService.ts:131,160; monitoringService.ts:101,114,201; NotificationsDrawer.tsx:72; dashboardService.ts:92) e zero ocorrencias em supabase/functions. A ausencia de produtor ja esta em docs/auditoria-estado-2026-08/07-componentes-b.md:42 ('Tabela alerts vazia + nenhum job que gere alerta'). Sobra o defeito de error handling, sem consequencia observavel hoje: alto -> baixo.

### Excluir canvas mostra toast verde mesmo quando a RLS nao apagou nada

`(sem arquivo)`

**Defeito.** None

**O que o usuário vê.** None

**Evidência.** None

**Refutador.** Defeito real, premissa exagerada. Linha citada nao existe (canvasesService.ts tem 175 linhas, nao :312-321): o codigo e src/services/canvasesService.ts:160-175, `const { error } = await supabaseExternal.from('notebook_canvases').delete().eq('id', input.id); if (error) throw error; return input;` — sem `{ count: 'exact' }`, confirmado. Toast confirmado em src/components/super-cerebro/notebook/CanvasesPanel.tsx:34-36 (`await deleteCanvas.mutateAsync({ id, notebookId }); ... toast.success("Canvas excluido")`). Policy confirmada: notebook_canvases_member_delete USING `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))`, e o insert em :111-119 grava created_by mas nao user_id. O que corrijo: o achado diz que 'o caso e a regra, nao a excecao' — e falso. Quem cria o canvas so consegue criar se passar no WITH CHECK, isto e, se for owner/admin do workspace (is_workspace_admin = owner da workspace ou role in ('owner','admin')); para esse mesmo usuario o DELETE passa pelo segundo termo. O silencio so aparece no recorte estreito 'admin criou, membro nao-admin tenta excluir', e `select count(*) from notebook_canvases` = 0. Medio -> baixo.

### Painel de armazenamento apresenta 0 como medicao quando a contagem falha

`(sem arquivo)`

**Defeito.** None

**O que o usuário vê.** None

**Evidência.** None

**Refutador.** Comportamento confirmado, decisao declarada. A linha citada nao existe: src/services/dataStorageService.ts tem 49 linhas, nao :294-302. O codigo e :18-26, `const { count, error } = await fromTable(tableName).select('id', { count: 'exact', head: true }); if (error) { logger.error(...); return 0; } return count ?? 0;`. Consumo confirmado e roteado: src/pages/DataStoragePage.tsx:19-21 (`queryFn: getDataStorageStats`) e :36-41 (cards Agentes/Knowledge Bases/Traces/Avaliacoes/Prompt Versions/Total), registrada em src/App.tsx:67,673. O que puxa a gravidade para baixo: o engolimento nao e descuido, esta escrito como escolha no comentario :28-32 ('Errors per-table are swallowed (return 0) so a single missing table does not blank the entire dashboard') — o proprio achado reconhece isso ao citar 'o comentario assumindo o engolimento'. Pagina so de leitura, sem decisao pendurada nela, e a auditoria anterior ja passou por esse service (docs/auditoria-estado-2026-08/02-services.md:236) tratando o escopo como declarado. Medio -> baixo.

### fetchWorkflows engole o erro e deixa a lista de workflows vazia

`src/hooks/use-workflow-persistence.ts:42`

**Defeito.** O catch só registra no logger; `workflows` permanece `[]` e nenhum estado de erro é exposto no retorno do hook (só `loading`). Falha de leitura é apresentada como ausência de dados.

**O que o usuário vê.** Tela: WorkflowsPage -> aba Canvas (src/components/workflows/WorkflowCanvasTab.tsx:56). Se listWorkflowSummaries falhar (RLS, token expirado, edge/rede), o seletor de workflows some e o canvas abre em branco: o usuário acha que seus workflows sumiram. Pior: `loadCanvas` tira as arestas do fallback legado de `workflows.find(...)` (linha 191,213), então com a lista vazia um workflow aberto perde as conexões do desenho.

**Evidência.** src/hooks/use-workflow-persistence.ts:42-48 — `} catch (e) { logger.error('Failed to fetch workflows', {...}); } finally { setLoading(false); }`; retorno do hook em 251-261 não expõe erro; uso das arestas em 213 — `const edges: CanvasEdge[] = wf?.config?.edges ?? [];`.

**Correção.** Guardar o erro em estado e expô-lo no retorno do hook para a aba mostrar 'não foi possível carregar' em vez de lista vazia.

**Refutador.** Primeira metade confere: src/hooks/use-workflow-persistence.ts:42-48 só faz logger.error, o retorno do hook em :251-261 não expõe erro, e listWorkflowSummaries lança em erro (src/services/workflowsService.ts:126 `if (error) throw error;`), então falha de leitura vira lista vazia em WorkflowCanvasTab.tsx:56. Segunda metade cai: o 'pior' alegado (workflow aberto perde as arestas por `wf?.config?.edges ?? []`, :213) depende de cenário que a UI não permite — loadCanvas só é chamado por handleLoad (WorkflowCanvasTab.tsx:95-106), a partir do seletor alimentado pela mesma lista; com a lista vazia não há o que abrir. Sobra o mascaramento do erro: baixo, não médio.

### `return` no lugar de `continue` aborta o stream inteiro e deixa a tela 'gerando...' para sempre

`src/hooks/useStreamingResponse.ts:312`

**Defeito.** No catch de parse das linhas SSE, uma linha `data:` com payload vazio cai em `JSON.parse('')` -> SyntaxError -> chega em `const linha = raw.trim(); if (!linha) return;`. Esse `return` sai da função `stream()` inteira (não do loop de linhas): o reader é abandonado, `onComplete`/`onError` nunca são chamados e o estado fica `isStreaming: true, isComplete: false` permanentemente — não há `finally` que reverta.

**O que o usuário vê.** Telas que consomem o hook: src/pages/ChatWithAgentPage.tsx, src/components/shared/StreamingChat.tsx, src/components/agent-builder/AgentPlayground.tsx e src/stores/oracleStore.ts. Basta o gateway emitir uma linha `data: ` vazia (heartbeat/padding de proxy, comum em gateways OpenAI-compatíveis) no meio da resposta: o chat congela no spinner com a resposta pela metade, sem erro, sem botão de concluído — só recarregando a página.

**Evidência.** src/hooks/useStreamingResponse.ts:311-312 — `const linha = raw.trim();` / `if (!linha) return;` dentro do `catch (parseErr)` que está dentro de `for (const line of lines)` dentro de `while (true)` (linhas 176-338). Os demais ramos do mesmo catch usam `throw` ou seguem; só este usa `return`. Nenhum `finally` no bloco 125-396 restaura `isStreaming`.

**Correção.** Trocar `return` por `continue` (linha ignorada é não-evento, não fim do stream).

**Refutador.** O código é o que o achado diz: src/hooks/useStreamingResponse.ts:312 `if (!linha) return;` está no catch (:285) dentro do for-of de linhas (:186) dentro do while(true) (:175), tudo no corpo da própria função async do useCallback (:87-88) — o return sai da função, não do loop; isStreaming é ligado em :114 e não há finally no bloco. Até aí confirmado. Mas o cenário está superdimensionado: só uma linha `data: ` com payload vazio chega ali (JSON.parse('') -> SyntaxError, filtrado em :305-311 por ser SyntaxError), e nenhum produtor de SSE deste repo emite isso — os três consumidores apontam para a nossa própria llm-gateway (AgentPlayground.tsx:85-86, ChatWithAgentPage.tsx:315, StreamingChat.tsx:82) e supabase/functions/llm-gateway/index.ts:1333-1411 reencoda tudo como `data: {json}` ou `data: [DONE]`; grep nas 90 edges só encontra `data: ${JSON.stringify(...)}`. Defeito latente, dependente de um gateway de terceiro no caminho — não 'alto'.

### `getWorkspaceInfo` ignora o workspace ativo: trocar de workspace nao muda plano, limite nem role

`src/lib/agentService.ts:263`

**Defeito.** O mesmo arquivo tem DOIS resolvedores de workspace ativo com criterios diferentes: `getWorkspaceId()` (linha 72-84) usa a lista ordenada por NOME + `localStorage` + `setActiveWorkspace`, e e o que todos os ~20 servicos usam para gravar; `getWorkspaceInfo()` usa `resolveWorkspaceId(user.id)`, que escolhe por `invited_at`/`id` (src/hooks/useCurrentWorkspace.ts:27-38) e nao le o cache nem o localStorage. Para quem participa de mais de um workspace os dois apontam para linhas diferentes, e `setActiveWorkspace` nao tem efeito nenhum sobre o painel.

**O que o usuário vê.** Usuario em dois workspaces troca de workspace no seletor (`src/components/shared/WorkspaceSwitcher.tsx:117`), recebe o toast 'Agora voce esta em <B>', mas a barra lateral continua exibindo nome, plano, limite de agentes e role do workspace A — enquanto todo agente/segredo/guardrail que ele criar a partir dali vai gravado no workspace B.

**Evidência.** src/lib/agentService.ts:79 `const active = workspaces.find((w) => w.id === stored) ?? workspaces[0];` (ordenado por nome na linha 63) vs src/lib/agentService.ts:263 `const workspaceId = await resolveWorkspaceId(user.id);`; src/hooks/useCurrentWorkspace.ts:32-34 `.order('invited_at', ...).order('id', ...).limit(1)`. Banco: 12 linhas em workspace_members / 12 workspaces (MCP), ou seja a tabela ja e multi-workspace.

**Correção.** Fazer `getWorkspaceInfo()` usar `getWorkspaceId()` (o resolvedor que o seletor escreve) e invalidar a query da barra lateral em `setActiveWorkspace`.

**Refutador.** Os dois resolvedores existem como descrito: src/lib/agentService.ts:79 `const active = workspaces.find((w) => w.id === stored) ?? workspaces[0];` (lista ordenada por nome em :63) contra src/lib/agentService.ts:263 `const workspaceId = await resolveWorkspaceId(user.id);`, e src/hooks/useCurrentWorkspace.ts:32-34 `.order('invited_at', {ascending:true,nullsFirst:true}).order('id',...).limit(1)`, que nao le localStorage nem o cache. Mas o cenario nao e alcancavel hoje: ZERO usuarios participam de mais de um workspace (medido: `select count(*) from (select user_id from workspace_members group by user_id having count(*)>1)` = 0), e src/components/shared/WorkspaceSwitcher.tsx:43 `const canSwitch = workspaces.length > 1;` so vira seletor com dois ou mais — com um vinculo e apenas rotulo (comentario :17-19). Fica alcancavel por convite (src/components/dialogs/InviteMemberDialog.tsx:38 `insertWorkspaceMember`, policy `members_admin_insert` permite ao workspace_admin inserir), entao e defeito latente, nao hipotetico. DERRUBO a correcao proposta: `handleSwitch` ja chama `queryClient.invalidateQueries()` sem chave (WorkspaceSwitcher.tsx:49) — invalidar query nao resolve porque a barra lateral nao usa react-query para `wsInfo`, e um `useEffect` com dep `[user?.id]` (AppSidebar.tsx:319-325). Rebaixo de alto para baixo: nenhum usuario atual pode disparar.

### Contagem de agentes da barra lateral nao e do workspace exibido

`src/lib/agentService.ts:281`

**Defeito.** O `count` e feito sem nenhum `.eq('workspace_id', ...)`: ele conta tudo que a RLS deixa o usuario ver — os agentes dele em TODOS os workspaces mais os templates de todos os workspaces de que participa — e esse numero e comparado com o `max_agents` de um unico workspace.

**O que o usuário vê.** Usuario com 3 agentes no workspace A e 0 no workspace B: estando em B, a barra lateral mostra '3 Agentes / Limit 5' e a barra de uso em 60%, para um workspace vazio. Com templates de colegas no workspace, o numero sobe sem que o usuario tenha criado nada.

**Evidência.** src/lib/agentService.ts:281-283 `const { count } = await supabaseExternal.from('agents').select('id', { count: 'exact', head: true });` (sem filtro) e :288-289 `maxAgents: workspace?.max_agents ?? 5, agentCount: count ?? 0`. Banco: policy SELECT de `agents` libera `user_id = auth.uid()` em qualquer workspace mais `is_template = true` dos workspaces do usuario. Consumidor: src/components/layout/AppSidebar.tsx:329-331 e 477-478.

**Correção.** Adicionar `.eq('workspace_id', workspaceId)` (e `.eq('user_id', user.id)` ou `.neq('is_template', true)`, conforme o que o limite deve contar) na mesma consulta.

**Refutador.** Codigo confere: src/lib/agentService.ts:281-283 `const { count } = await supabaseExternal.from('agents').select('id', { count: 'exact', head: true });` sem `.eq('workspace_id', ...)`, comparado em :288-289 com o `max_agents` de um unico workspace, e consumido em src/components/layout/AppSidebar.tsx:331 (`usage`) e :477-478. DERRUBO metade do defeito: a parcela 'templates de todos os workspaces' nao existe — nada no produto grava `is_template` e ha 0 templates (medido), entao o count hoje ve so os agentes proprios. E o cenario 'workspace A vs B' exige usuario em 2 workspaces, coisa que ZERO usuarios tem hoje (medido) — o numero exibido hoje esta correto (1 agente no banco inteiro). Alcancavel apos um convite (InviteMemberDialog -> insertWorkspaceMember), por isso confirmo como defeito latente, mas rebaixo de medio para baixo.

### Apagar todas as regras de alerta faz as tres regras padrao voltarem sozinhas

`src/lib/metricsAlertRules.ts:37`

**Defeito.** `loadMetricRules` trata lista vazia como 'sem configuracao' e devolve `defaultMetricRules()`. Como a pagina persiste o estado a cada mudanca, apagar a ultima regra grava `[]` no localStorage e na proxima carga as 3 regras padrao (custo > US$5, p95 > 2000ms, erro > 5%) reaparecem e voltam a disparar violacoes que o usuario removeu de proposito.

**O que o usuário vê.** Tela: Metricas do agente (src/pages/AgentMetricsPage.tsx, bloco de regras de alerta). O usuario apaga as regras uma a uma pelo botao de lixeira (AgentMetricsPage.tsx:361 -> removeRule :150); os alertas somem. Ao recarregar a pagina (ou abrir em outra aba), as tres regras padrao estao de volta com os mesmos alertas vermelhos — e nao ha como ficar sem nenhuma regra.

**Evidência.** src/lib/metricsAlertRules.ts:36-37 `const parsed = JSON.parse(raw) as MetricAlertRule[]; return Array.isArray(parsed) && parsed.length ? parsed : defaultMetricRules();` — `[]` cai no fallback. Persistencia e leitura do outro lado: src/pages/AgentMetricsPage.tsx:85-86 `useState(() => loadMetricRules())` e `useEffect(() => { saveMetricRules(rules); }, [rules])`; remocao em :150 `setRules((prev) => prev.filter((r) => r.id !== id))` sem piso minimo.

**Correção.** Distinguir 'nunca configurado' de 'configurado como vazio': devolver `parsed` sempre que `Array.isArray(parsed)` (so cair no padrao quando a chave nao existe ou o JSON quebra). O botao 'Restaurar padrao' (AgentMetricsPage.tsx:317) ja cobre a volta intencional aos defaults.

**Refutador.** Linha citada confere: src/lib/metricsAlertRules.ts:37 `return Array.isArray(parsed) && parsed.length ? parsed : defaultMetricRules();` — `[]` cai no fallback de :48-53 (custo > 5, p95 > 2000, erro > 0.05). O outro lado tambem: src/pages/AgentMetricsPage.tsx:85 `useState(() => loadMetricRules())`, :86 `useEffect(() => { saveMetricRules(rules); }, [rules])` grava `[]`, :150 removeRule sem piso minimo, lixeira em :361. Que vazio e estado legitimo esta provado na propria tela: :316-317 renderiza 'Sem regras. Restaurar padrao?' com botao de restaurar — ou seja, a UI permite ficar sem regra na sessao e a recarga desfaz. Rebaixei para baixo: e localStorage por navegador e o efeito se limita a toasts/violacoes do painel de alerta, sem tocar dado ou decisao de negocio.

### Filtro de data do historico do Oracle corta em meia-noite UTC, nao local

`src/lib/oracleHistory.ts:82`

**Defeito.** O valor vem de um `<input type="date">` ('2026-12-26') e vai direto no `.gte('created_at', ...)`. O Postgres converte a data nua para timestamptz no fuso do banco (UTC), ou seja 21:00 do dia anterior no horario de Brasilia.

**O que o usuário vê.** O usuario filtra 'a partir de 26/12' no historico do Oracle e recebe tambem as sessoes rodadas em 25/12 depois das 21h; no inicio do mes, a mesma janela de 3 horas faz uma sessao aparecer no mes errado.

**Evidência.** src/lib/oracleHistory.ts:82 `if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);` com entrada de src/components/oracle/OracleHistory.tsx:166-169 `type="date" ... dateFrom: e.target.value`. Coluna `oracle_history.created_at` e `timestamp with time zone` (types.ts, Row de oracle_history).

**Correção.** Converter a data no cliente para o instante local correspondente antes de enviar (`new Date(`${dateFrom}T00:00:00`).toISOString()`), e o mesmo para `dateTo` com o fim do dia, quando ele for ligado na UI.

**Refutador.** Conferido nos dois lados: src/lib/oracleHistory.ts:82 `if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);` e a entrada vem de src/components/oracle/OracleHistory.tsx:166-169 `type="date" ... dateFrom: e.target.value || undefined` (string 'AAAA-MM-DD' crua). Coluna `oracle_history.created_at` e `timestamp with time zone` (information_schema, medido) e o banco roda em UTC: `current_setting('TimeZone')` = 'UTC' e `'2026-12-26'::timestamptz` = 2026-12-26T00:00:00+00:00 — ou seja 21:00 de 25/12 em Brasilia. Mantenho baixo: a tabela esta vazia (0 linhas) e `dateTo` sequer tem campo na UI, entao hoje nao ha o que filtrar errado.

### estimateCost devolve NaN e o painel imprime 'US$ NaN' como se fosse um custo

`src/lib/otel-genai.ts:130`

**Defeito.** Quando a edge `cost-calculator` falha e o modelo não tem preço na tabela gerada, `estimateCost` devolve `Number.NaN`. O painel guarda o retorno em `cost` e só verifica `cost !== null` antes de renderizar `cost.toFixed(6)` — NaN passa pelo teste e vira a string 'NaN' na tela. O campo de modelo é texto livre, então basta digitar um id fora da tabela (`gemini-2.5-flash-lite` sem prefixo, por exemplo, não casa exatamente e nem é coberto por `id.includes(k)` com a chave `google/...`).

**O que o usuário vê.** Em Monitoramento → Atributos GenAI, o dono digita o id do modelo, clica em 'Estimar custo' com a edge indisponível e o painel mostra 'US$ NaN' em negrito no lugar do valor, sem toast de erro — `handleEstimateCost` só cai no `catch` se a função lançar, e ela não lança.

**Evidência.** src/lib/otel-genai.ts:127-130 — `logger.warn('estimateCost: modelo sem preço na fonte única e edge cost-calculator indisponível', { model }); return Number.NaN;`. Consumidor: src/components/monitoring/GenAIProtocolPanel.tsx:111 `const value = await estimateCost(model, inputTokens, outputTokens); setCost(value);`, :265 `{cost !== null && (`, :268 `US$ {cost.toFixed(6)}`.

**Correção.** Devolver `null` em vez de `NaN` (o tipo de retorno já seria `number | null`, como em `localCostUsd`), ou trocar a guarda do painel para `Number.isFinite(cost)` e mostrar 'preço não disponível para este modelo'.

**Refutador.** src/lib/otel-genai.ts:130 é `return Number.NaN;` mesmo, depois de `localCostUsd` devolver null (:125-126) e da edge ter falhado (:105-114 — o `throw error` cai no catch local, que só loga). No consumidor: src/components/monitoring/GenAIProtocolPanel.tsx:83 `useState<number | null>(null)`, :112 `setCost(value)` sem filtro, :265 guarda `cost !== null` e :268 renderiza `cost.toFixed(6)` → a string 'NaN'. O campo de modelo é texto livre de verdade (:173-176, `<Input id="genai-model" onChange={(e) => setModel(e.target.value)}`), e o `catch` de handleEstimateCost (:113) não dispara porque estimateCost não lança. Consumidor real: MonitoringPage.tsx renderiza o painel. Mantenho baixo: exige a edge fora E um id de modelo sem preço na tabela local, e o efeito é cosmético numa aba de diagnóstico.

### Trilha de seções do prompt marca seção existente como 'Seção ausente' quando um heading cobre duas seções

`src/lib/promptSectionLocator.ts:83`

**Defeito.** `locateSections` resolve a linha do heading com `findSectionLineIndex` (que casa os aliases de UMA chave, isolado) mas pega o motivo em `analyzeSectionContent` (que atribui cada heading à PRIMEIRA chave canônica cujos aliases casam). Com um heading que casa duas seções, a segunda recebe `headingLine !== -1` e, ao mesmo tempo, o relatório `present:false / thinReason:'Seção ausente'` — o status vira 'thin' com motivo 'Seção ausente', contradição que vai direto para a tela.

**O que o usuário vê.** No wizard rápido o usuário escreve '## Escopo e Regras' num bloco só (uso natural). A trilha ao lado do editor mostra a seção Regras em amarelo com 'Linha 4 · Seção ausente', apontando para uma linha que existe e tem conteúdo; a validação do passo, que usa outra função, considera Regras presente e deixa avançar. O usuário fica sem saber o que corrigir.

**Evidência.** src/lib/promptSectionLocator.ts:59 `presentLine[sec.key] = findSectionLineIndex(prompt, sec.key);` e :83 `const status: SectionStatus = report.thinReason ? 'thin' : 'ok';` · src/lib/validations/quickAgentSchema.ts:127-130 (`REQUIRED_PROMPT_SECTIONS.find(sec => sec.aliases.some(...))` — um heading recebe só a primeira chave) e :135-146 (`hitIdx === -1` → `thinReason: 'Seção ausente'`), contra :204-214 (`findSectionLineIndex` casa os aliases da chave pedida) · RENDER src/components/agents/wizard/quickSteps/PromptSectionGutter.tsx:94 `{loc.status === 'thin' && `Linha ${loc.headingLine + 1} · ${loc.thinReason}`}` · Execução verificada (bundle esbuild, prompt com '## Escopo e Regras'): `{k:'rules', s:'thin', r:'Seção ausente', line:3}`.

**Correção.** Usar uma única fonte para presença: tirar `headingLine` do próprio relatório de `analyzeSectionContent` (que já sabe qual heading pertence a qual chave) e tratar `present === false` como 'missing', em vez de cruzar duas funções com regras de casamento diferentes.

**Refutador.** Reproduzi eu mesmo (bundle esbuild de locateSections, prompt com '## Escopo e Regras'): rules sai `{status:'thin', thinReason:'Seção ausente', headingLine:3}` — aponta a linha 4, que existe e tem conteúdo. Causa confirmada nas duas funções: promptSectionLocator.ts:59 usa findSectionLineIndex (casa os aliases da chave pedida, quickAgentSchema.ts:204-214) e :83 tira o motivo de analyzeSectionContent (quickAgentSchema.ts:126-130 atribui o heading só à PRIMEIRA chave canônica). Confirmei também que a validação deixa avançar: getMissingSections usa detectPromptSections (quickAgentSchema.ts:80-87, por chave → rules detectado) e getThinSections (:196-197) filtra `r.present`, que é false para rules, então sectionStatus.blocked (QuickCreateWizard.tsx:303-314) é false. Fica em baixo porque a contradição só aparece no tooltip da trilha (PromptSectionGutter.tsx:94) e não bloqueia nada.

### Painel de simulacao de skills sempre mostra '0 ms de execucao local'

`src/lib/skills/skillsSimulation.ts:1166`

**Defeito.** `runSkillsSimulation` captura `started` do mesmo objeto `Date` que usa no fim do calculo, entao `elapsedMs` e sempre exatamente 0 — nenhum tempo real e medido, mas o numero e exibido como medicao.

**O que o usuário vê.** Tela: painel 'Simulacao da biblioteca' de Skills (src/components/skills/SkillSimulationPanel.tsx). O cabecalho mostra '<N> cenarios em 4 suites - 0 ms de execucao local' para ~800 cenarios que rodam sincronos no mount, e continua 0 ms a cada clique em re-executar (SkillSimulationPanel.tsx:61). Quem le o painel conclui que a suite e instantanea e nao percebe o travamento da thread.

**Evidência.** src/lib/skills/skillsSimulation.ts:1130-1131 `const now = options?.now ?? new Date(); const started = now.getTime();` e :1166 `elapsedMs: now.getTime() - started` — `now` e congelado, logo a diferenca e 0. Consumo em src/components/skills/SkillSimulationPanel.tsx:54 `{report.elapsedMs} ms de execucao local.`. Comparar com o irmao correto: src/services/e2eeSimulationService.ts:227 `elapsedMs: performance.now() - started`.

**Correção.** Medir com relogio monotonico real: `const started = performance.now()` antes de montar `cases` e `elapsedMs: performance.now() - started` no retorno (mantendo `options.now` apenas onde ele serve de data fixa para os cenarios).

**Refutador.** Linhas exatas: src/lib/skills/skillsSimulation.ts:1130 `const now = options?.now ?? new Date();`, :1131 `const started = now.getTime();`, :1166 `elapsedMs: now.getTime() - started` — `now` e um Date congelado, entao a diferenca e 0 sempre, independente de options.now. Ha consumidor real: src/components/skills/SkillSimulationPanel.tsx:54 `{report.elapsedMs} ms de execucao local.`, montado em src/pages/SkillLibraryPage.tsx:113, e o botao 'Rodar de novo' (:61) recalcula o mesmo 0. Irmao correto conferido: src/services/e2eeSimulationService.ts usa performance.now(). Rebaixei para baixo: e um rotulo informativo do painel; nenhum numero de negocio, custo ou KPI deriva dele.

### usage_records: insert sem workspace_id/user_id é barrado pela RLS em 100% das chamadas, e o erro nunca é checado

`src/lib/tracing/tracingExporters.ts:88`

**Defeito.** `exportUsageRecord` faz `supabaseExternal.from('usage_records').insert({ agent_id, record_type, cost_usd, tokens, metadata })` — sem `workspace_id` e sem `user_id`. A policy de INSERT da tabela exige os dois: `WITH CHECK ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`. Com `workspace_id` NULL, `NULL IN (...)` é NULL, o WITH CHECK reprova e o insert falha sempre (42501). Além disso o `try/catch` nunca dispara: supabase-js devolve `{ data, error }` e NÃO lança — o `await ... .insert()` resolve normalmente, o `catch` não roda e o `logger.error` das linhas 95-99 nunca é executado. Falha silenciosa e total.

**O que o usuário vê.** Qualquer chamada de LLM passa por `startTrace` (src/services/llmGatewayService.ts:33) e `TraceContext.end()` (src/lib/tracing.ts:144) dispara `exportUsageRecord`. Nenhum registro de consumo chega ao banco. A tela /billing (src/hooks/useBillingData.ts:63 lê `usage_records`), o painel de custo diário (src/components/billing/DailyUsagePanel.tsx) e o ticker em tempo real (src/components/billing/RealTimeCostStream.tsx:55, que escuta INSERT em `usage_records`) mostram custo zero/linha reta, e o dono lê isso como 'não houve consumo' em vez de 'nada foi gravado'. O banco confirma: `select count(*) from usage_records` = 0.

**Evidência.** FRONT src/lib/tracing/tracingExporters.ts:88-94 — `await supabaseExternal.from('usage_records').insert({ agent_id: trace.agent_id, record_type: 'llm_call', cost_usd: totalCost, tokens: totalTokens, metadata: { trace_id: trace.trace_id } });` (nenhum workspace_id/user_id, nenhum `if (error)`). BANCO (MCP SUPABASE FATOR X V2, pg_policies) — policy `usage_records_member_insert`, cmd INSERT, with_check: `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `pg_class.relrowsecurity = true`; `count(*) = 0`.

**Correção.** Preencher `workspace_id` (workspace ativo da sessão) e `user_id` (`auth.uid()`) no insert — `TraceOptions` já carrega `userId`, e o atributo `nexus.workspace.id` existe em src/lib/otel-genai.ts:46; e checar o retorno (`const { error } = await ...; if (error) logger.error(...)`) para que a falha apareça no log em vez de sumir.

**Refutador.** O código está como descrito: src/lib/tracing/tracingExporters.ts:88-94 insere agent_id/record_type/cost_usd/tokens/metadata, sem workspace_id nem user_id, e sem `if (error)`. Banco (MCP FATOR X V2, pg_policies): `usage_records_member_insert`, with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema.columns: workspace_id e user_id nullable, sem default; information_schema.triggers: só `trg_usage_update_budget` AFTER INSERT — nenhum BEFORE preenche os campos. Logo o WITH CHECK reprova mesmo. MAS o cenário/gravidade está errado em dois pontos que eu conferi: (a) o gravador real de usage_records é a edge, não o front — supabase/functions/llm-gateway/index.ts:534-541 insere com workspace_id (service_role, ignora RLS), e docs/auditoria-funcionalidades-2026-11/06-observabilidade-resiliencia.md:72 já registra isso; portanto 'nenhum registro de consumo chega ao banco' e 'o painel mostra zero por causa deste insert' não se sustenta — este caminho do browser é duplicado/redundante; (b) a correção proposta (preencher workspace_id/user_id no front) passaria a gravar DOIS registros por chamada, dobrando custo e tokens em /billing. `count(*) = 0` em usage_records é fato (conferido), mas não é prova de que a causa seja esta linha.

### Percentual de custo por modelo calculado sobre recorte de 500 traces e exibido ao lado do total real do dia

`src/services/agentDayDetailsService.ts:83`

**Defeito.** A consulta traz no máximo 500 traces (os mais recentes do dia) e `totals.totalCost`/`traceCount` são somados só sobre esse recorte, mas o cabeçalho do drawer mostra o total real do dia vindo de outra fonte.

**O que o usuário vê.** Agente com mais de 500 execuções no dia: o cabeçalho mostra "Requests: 1.240" e "Custo: US$ 18,40", e logo abaixo a seção "Custo por modelo" divide percentuais sobre um subtotal menor, somando 100% de um custo que não bate com o do cabeçalho. Quem olha conclui que falta custo ou que um modelo sumiu.

**Evidência.** agentDayDetailsService.ts:76-90 `.limit(500)` e :142-148 `totals: { traceCount: traces.length, totalCost, ... }`. Consumidor: `src/components/agents/detail/DayDrillDownDrawer.tsx:91-105` usa `day.requests`/`day.cost` (total real, vindo do pai) no cabeçalho, e :135-137 `const totalPct = data.totals.totalCost > 0 ? (m.costUsd / data.totals.totalCost) * 100 : 0` usa o subtotal do recorte.

**Correção.** Agregar por modelo/ferramenta no banco (RPC ou view) em vez de somar no cliente; ou, no mínimo, devolver `truncado: traces.length === 500` e a tela avisar que o detalhamento cobre só as 500 execuções mais recentes.

**Refutador.** agentDayDetailsService.ts:83 `.limit(500)` e :142-148 somam totals só sobre esse recorte. Conferi que as duas fontes são mesmo diferentes: DayDrillDownDrawer.tsx:93-112 mostra `day.requests`/`day.cost` no cabeçalho, e `day` vem de AgentRichMetrics.tsx:304-308, cujo `daily` sai de buildDailySeries(usage) sobre `getAgentUsage(agentId, days)` (agregado diário, agentMetricsHelpers.ts:25-47) — não dos traces. Já o percentual em DayDrillDownDrawer.tsx:136-138 divide por `data.totals.totalCost`, o subtotal do recorte. Divergência real. Gravidade baixa: só aparece em dia com mais de 500 traces para um agente, e agent_traces tem 0 linhas hoje.

### listAgentTraces filtra a busca só na página já baixada e devolve a contagem do banco sem o filtro

`src/services/agentTracesService.ts:78`

**Defeito.** O `search` é aplicado em memória sobre as 500 linhas da página (`.range(offset, offset + limit - 1)`), não na consulta; e o `total` devolvido é o `count: 'exact'` do banco, que ignora tanto o recorte quanto a busca. As duas contas discordam entre si e nenhuma mede o que a tela diz medir.

**O que o usuário vê.** Em Traces de Agente, com mais de 500 traces na janela, buscar por um session_id ou por um texto de input que existe no 501º trace devolve "nada encontrado"; e os KPIs "Traces", "Erros" e "Custo total" medem apenas as 500 mais recentes, apresentados sem recorte nenhum no rótulo — o custo exibido fica abaixo do real.

**Evidência.** src/services/agentTracesService.ts:56-60 `.select('id, agent_id, ...', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1)` com `limit = 500` (linha 55); 78-86 `if (search) { ... rows = rows.filter(...) }` depois do fetch; 87 `return { traces: rows, total: count ?? 0 };`. Consumidor: src/pages/AgentTracesPage.tsx:224-234 `listAgentTraces({ ..., search: debouncedSearch, limit: 500 })`, 308-313 `const cost = rows.reduce((s, t) => s + Number(t.cost_usd ?? 0), 0); return { execs: executions.length, traces: rows.length, errors, cost };` e 543-545 `<Kpi label="Traces" .../> <Kpi label="Custo total" value={`$${totals.cost.toFixed(4)}`} />` — o `total` do serviço não é usado em lugar nenhum da página.

**Correção.** Mandar a busca para o banco (`.or('event.ilike.%s%,session_id.ilike.%s%')`) para que o filtro e o `count` falem do mesmo conjunto, e paginar/rotular os KPIs pelo total real.

**Refutador.** Confirmo metade, e a metade que confirmo é a menor. Código exato: src/services/agentTracesService.ts:56-60 `.select('id, agent_id, ...', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1)` com `limit = 500` em :55; :78-86 o `if (search) { rows = rows.filter(...) }` DEPOIS do fetch; :87 `return { traces: rows, total: count ?? 0 }`. Consumidor: src/pages/AgentTracesPage.tsx:224-233 (search: debouncedSearch, limit: 500), :308-313 e :542-545 (Kpi Traces/Erros/Custo total sobre `rows`). O que derrubo: a parte do 'total' não tem efeito nenhum — o próprio achado reconhece, e eu confirmei por grep, que `total` não é lido em lugar nenhum da página, então não há número errado mostrado por causa dele; o que resta é a busca cega além da 500ª linha e KPIs limitados a 500. E isso exige mais de 500 traces na janela: agent_traces tem 0 linhas hoje. Daí baixo, não medio.

### groupBySession zera o contador quando o trace tem nível fora de info/warning/error

`src/services/agentTracesService.ts:115`

**Defeito.** `counts[t.level]++` incrementa um objeto com apenas três chaves. Para um trace com level 'critical' ou 'debug' o acesso devolve undefined, `undefined++` grava NaN numa chave nova, e o trace não entra em nenhum dos três contadores. O tipo `level: TraceLevel` declarado na linha 14 é uma asserção: `agent_traces.level` é `string | null` no schema gerado e não tem CHECK no banco — o próprio repositório consulta 'critical' nessa coluna.

**O que o usuário vê.** Em Traces de Agente, uma execução com trace de nível 'critical' aparece na lista com os selos de contagem da execução todos em 0 (ou sem o aviso de erro), como se tivesse corrido limpa.

**Evidência.** FRONT src/services/agentTracesService.ts:110 `const counts = { info: 0, warning: 0, error: 0 };` e 115 `counts[t.level]++;`; a prova de que 'critical' é um valor real da coluna está em src/services/agentsService.ts:169 `.in('level', ['error', 'critical', 'warning'])`. BANCO — src/integrations/supabase/types.ts (bloco agent_traces) `level: string | null`; consulta a pg_constraint em qdlnzopxrlsoljcrcmzv: nenhuma CHECK em agent_traces (só alerts tem, com 'info'/'warning'/'critical').

**Correção.** Mapear níveis desconhecidos para 'error' (ou incluir 'critical' nas chaves de `counts` e no tipo TraceLevel) antes de incrementar.

**Refutador.** Conferido nos dois lados. src/services/agentTracesService.ts:110 `const counts = { info: 0, warning: 0, error: 0 };` e :115 `counts[t.level]++;` — para level fora dessas três chaves, `undefined++` grava NaN numa chave nova e o trace não entra em contador nenhum. O tipo é mesmo asserção: types.ts (bloco agent_traces) traz `level: string | null`, e consultei pg_constraint em qdlnzopxrlsoljcrcmzv — zero CHECK em agent_traces, então nada no banco restringe o valor; src/services/agentsService.ts:169 `.in('level', ['error', 'critical', 'warning'])` prova que 'critical' é valor esperado pelo próprio repo. Única imprecisão: a declaração `level: TraceLevel` está na linha 13 (a 14 é `event: string`). Baixo confere: `select count(*) from agent_traces where level not in ('info','warning','error')` = 0 (a tabela inteira está vazia).

### Falha de leitura do audit trail vira "Nenhuma entrada de audit ainda"

`src/services/auditLogService.ts:126`

**Defeito.** Os dois leitores capturam o erro do PostgREST, logam e devolvem `[]`. Falha de RLS, de rede ou objeto ausente fica indistinguível de 'não há registro'. Como a função nunca rejeita, o `QueryErrorState` que o painel já tem ligado ao `error` do React Query nunca é renderizado — o tratamento de erro existe na tela e está morto.

**O que o usuário vê.** AdminPage → Audit Trail: com a view inacessível (sem GRANT, RLS ou drift) a tela mostra o estado vazio 'Nenhuma entrada de audit ainda', e o administrador conclui que ninguém executou ação sensível, em vez de ver que a consulta falhou.

**Evidência.** src/services/auditLogService.ts:126-129 — `if (error) { logger.error('list audit entries failed', …); return []; }` (idem :148-151 em `listAuditEntriesByAction`). Consumo: src/components/admin/AuditTrailPanel.tsx:68-77 (`data: entries = []`, `error`) e :199-206 (bloco 'Nenhuma entrada de audit ainda'), com `QueryErrorState` em :158-160 dependendo de `erroConsulta`.

**Correção.** Lançar o erro (como os outros serviços deste lote fazem) ou classificar com `classificarErro` de `src/lib/postgrestAvailability.ts`, devolvendo o estado para a tela distinguir 'vazio' de 'não consegui ler'.

**Refutador.** Linhas conferidas: src/services/auditLogService.ts:126-129 `if (error) { logger.error(...); return []; }` e o mesmo em :148-151. Consumidor: AuditTrailPanel.tsx:68-77 (`data: entries = []`, `error`), :157-161 renderiza QueryErrorState a partir de `erroConsulta` (dentro do botão de recarregar) e :199-206 mostra "Nenhuma entrada de audit ainda." — como o service nunca rejeita, `error` nunca é preenchido e o QueryErrorState é código morto. Nada disso aparece em docs/ (grep listAuditEntries e "Nenhuma entrada de audit" = 0 ocorrências). Rebaixei de medio para baixo por medição, não por código: `audit_events` = 0 linhas e a view audit_log_safe lê dessa tabela, então a tela já é sempre vazia por causa documentada (docs/auditoria-2026-12-14/detalhe/C1.md:125, RLS-07) — hoje não há diferença observável entre "vazio" e "não consegui ler".

### upsertBudget insere orçamento sem user_id exigido pela policy

`src/services/budgetService.ts:195`

**Defeito.** O insert manda `workspace_id` e `created_by`, mas `workspace_budgets_member_insert` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`. Com `user_id` NULL (nullable, sem default, sem trigger de preenchimento) o primeiro salvamento só funciona para admin do workspace.

**O que o usuário vê.** Um membro não-admin configura limite mensal/diário pela tela de orçamento quando ainda não existe linha para o workspace: o insert é recusado por RLS e a configuração não é salva. No caminho de update (linhas 184-191) o problema não aparece, porque a linha já tem os campos preenchidos.

**Evidência.** Front — src/services/budgetService.ts:193-196 `.from("workspace_budgets").insert({ workspace_id: workspaceId, created_by: userId, ...payload })`. Banco (leitura hoje) — pg_policy `workspace_budgets_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema.columns: workspace_budgets.user_id nullable, column_default NULL.

**Correção.** Acrescentar `user_id: userId` ao insert.

**Refutador.** Defeito real, linha errada: budgetService.ts tem 119 linhas, não existe linha 195. O insert é em :74-78 `.from("workspace_budgets").insert({ workspace_id: workspaceId, created_by: userId, ...payload })`, sem `user_id`, e só no ramo em que `getBudget` não achou linha (:63-73 faz update). Banco conferido por mim: `workspace_budgets_member_insert` WITH CHECK `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`; workspace_budgets.user_id nullable, column_default NULL, único trigger `trg_workspace_budgets_updated` BEFORE UPDATE. Não documentado (grep upsertBudget em docs/auditoria-front-2026-12/ = 0; o que está lá, 01-PAGINAS-RESTANTES.md:396-410, é outro defeito, o defaultValue 0 de BudgetsPage). Derrubo a gravidade de medio para baixo: o consumidor do service é BudgetSettingsPage.tsx:67 (App.tsx:750) e `is_workspace_admin` dá true para dono e admin do workspace, então falha só para membro comum e só na primeira gravação; a tela principal de orçamento (BudgetsPage.tsx:164-174) nem usa este service, faz upsert próprio — que, aliás, também não manda user_id.

### promoverVersao reporta sucesso sem checar linhas afetadas no agent_versions

`src/services/canaryService.ts:219`

**Defeito.** O update de `agent_versions` não tem `.select()`, então 0 linhas afetadas por RLS passa como sucesso. A policy `agent_versions_member_update` exige `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`, e nenhuma escrita do front preenche `user_id`/`workspace_id` nessa tabela — toda linha criada pelo app tem os dois nulos.

**O que o usuário vê.** Tela /canary, botão Promover: o toast verde "vX promovido a 100% — rollout completo" aparece, `agents.version` muda, mas a linha de vX em `agent_versions` fica sem `environment='production'`/`promoted_at`. Ao recarregar, a tabela continua mostrando a versão antiga como estável e a nova como canary.

**Evidência.** canaryService.ts:219-224 `.from('agent_versions').update({ environment: 'production', promoted_at: new Date().toISOString() }).eq('agent_id', agentId).eq('version', version)` — sem `.select()`; `if (verErr) throw verErr` só pega erro, não linha zerada. Banco: policy `agent_versions_member_update` com `qual = ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`. Gravadores de agent_versions no front não passam user_id: `src/services/agentsService.ts:243-252` e `src/stores/agentBuilderStore.ts:366-381`. Contraste correto no mesmo lote: `src/services/agentRoutingService.ts:114-122` usa `.select('id')` e devolve a contagem real.

**Correção.** Acrescentar `.select('version')` nos dois updates de `promoverVersao` e falhar quando vier vazio.

**Refutador.** O fato de código procede: canaryService.ts:220-225 faz `.update({environment,promoted_at}).eq('agent_id',...).eq('version',...)` sem `.select()`, e `if (verErr) throw verErr` só pega erro, não linha zerada. Mas a justificativa de RLS do achado se contradiz: ele diz que toda linha criada pelo app tem user_id e workspace_id nulos (confirmei: agentsService.ts:243-252 e agentBuilderStore.ts:366-381 não passam nenhum dos dois) — só que a policy de SELECT `agent_versions_member_select` é `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`, que com ambos nulos dá NULL: a linha nem é visível, logo não existe botão Promover sobre ela. O caminho real que sobra é outro: canaryService.ts:146-149 monta a lista de versões com `acumulado.keys()` (números vindos de traces), então pode haver versão na tela sem nenhuma linha em agent_versions — aí o update casa 0 linhas, não dá erro e o toast verde de CanaryDeploymentsPage.tsx:157 sai igual. Mantenho o defeito, com o mecanismo corrigido e gravidade baixa (agent_versions e agent_traces têm 0 linhas hoje).

### Limpar conversa e desfazer retry falham em silêncio

`src/services/chatThreadService.ts:242`

**Defeito.** clearThread, deleteMessagesAfter e markMessageFailed capturam o erro, logam warn e devolvem void — a UI não tem como saber que o banco não mudou. A policy de DELETE de chat_messages exige user_id = auth.uid() ou admin, e as linhas gravadas pelo app ficam com user_id NULL, então o delete casa 0 linhas.

**O que o usuário vê.** ChatWithAgentPage: 'Limpar conversa' (linha 477) esvazia a tela e as mensagens voltam no próximo reload; o retry (linha 461) acha que apagou as respostas quebradas e a conversa fica com mensagens duplicadas depois do refresh.

**Evidência.** Front: src/services/chatThreadService.ts:242-252 `clearThread` com `catch (err) { logger.warn('Falha ao limpar conversa', err); }`; 228-239 e 212-222 mesmo padrão; src/pages/ChatWithAgentPage.tsx:477 `await clearThread(threadId)` seguido da limpeza do estado local. Banco: `chat_messages_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e o insert do serviço (linha 183-199) não grava user_id.

**Correção.** Devolver boolean/throw dessas funções (com `.select('id')` para medir linhas afetadas) e só limpar o estado da tela após confirmação.

**Refutador.** Padrão confirmado: src/services/chatThreadService.ts:242-252 clearThread com `catch (err) { logger.warn('Falha ao limpar conversa', err); }` e retorno void; 228-239 deleteMessagesAfter e 212-222 markMessageFailed idênticos. Tela: ChatWithAgentPage.tsx limpa o estado local ANTES (`setMessages([])`) e depois chama `await clearThread(threadId)` seguido de `toast.success('Conversa limpa.')`; o retry em ~461 chama deleteMessagesAfter + markMessageFailed sem checar nada. Banco: `chat_messages_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e o insert do serviço (182-199) não grava user_id. CORRIJO o cenário e baixo medio→baixo: o efeito descrito ('as mensagens voltam no próximo reload', 'conversa fica com mensagens duplicadas') não é alcançável hoje — nenhuma mensagem chega a persistir (achado #4, confirmado; chat_messages = 0 linhas), e o caminho 'delete casa 0 linhas por RLS' pressupõe linhas existentes. O que resta de real é a falha não reportada.

### Prévias da lista de conversas somem por teto global de 500 mensagens

`src/services/chatThreadService.ts:277`

**Defeito.** fetchThreadPreviews busca as 500 mensagens mais recentes de até 50 threads em uma consulta só. Como o corte é global e ordenado por created_at, uma única thread ativa pode consumir as 500 linhas e as demais ficam sem entrada no mapa — o código pula a thread quando não acha mensagem (`if (!last) continue`).

**O que o usuário vê.** Lista lateral de agentes do ChatWithAgentPage (src/pages/ChatWithAgentPage.tsx:213): agentes com conversa aparecem sem prévia nem data, como se nunca tivessem sido usados.

**Evidência.** Front: src/services/chatThreadService.ts:262-269 seleciona até 50 threads com message_count > 0; 276-284 `.from('chat_messages').select('thread_id, content, created_at').in('thread_id', threads.map(t => t.id)).order('created_at', { ascending: false }).limit(500)`; 300-308 `const last = latestByThread.get(t.id); if (!last) continue;`. Banco: chat_messages existe com thread_id/content/created_at (contrato ok) — o defeito é o teto compartilhado.

**Correção.** Buscar a última mensagem por thread (RPC com DISTINCT ON (thread_id)) ou usar chat_threads.last_message_at + uma consulta por página visível.

**Refutador.** Estrutura confirmada: src/services/chatThreadService.ts:262-269 até 50 threads com message_count > 0; 276-284 uma única consulta `.in('thread_id', ...).order('created_at', { ascending: false }).limit(500)` — teto compartilhado entre todas as threads; 300-302 `const last = latestByThread.get(t.id); if (!last) continue;` pula a thread sem entrada. Consumidor: ChatWithAgentPage.tsx:213 `const previewMap = await fetchThreadPreviews()`. Contrato com o banco OK (chat_messages tem thread_id/content/created_at). Baixo medio→baixo: duplamente latente — chat_messages = 0 linhas e, pelo achado #4 (que confirmei), appendMessage nunca consegue gravar, então nenhuma thread tem prévia hoje; o cenário exige um volume que o produto não produz.

### createSchedule grava workspace por participação, mas a RLS de cron_schedules exige propriedade do workspace

`src/services/cronSchedulerService.ts:248`

**Defeito.** O workspace_id vem de getWorkspaceId(), que escolhe entre os workspaces de que o usuário PARTICIPA. A única política de cron_schedules (cmd ALL) só reconhece workspace cujo `owner_id = auth.uid()`. Para quem participa sem ser dono, o WITH CHECK reprova o insert e o USING esconde todas as linhas — inclusive as que a pessoa acabou de tentar criar.

**O que o usuário vê.** Um membro convidado abre Automação › Agendamentos, cria um agendamento e recebe erro de RLS; e, mesmo que outro usuário tenha criado agendamentos naquele workspace, a lista aparece vazia para ele, com os KPIs em 0. Hoje só o dono da conta usa o sistema, então o defeito fica latente até o primeiro convite aceito.

**Evidência.** FRONT src/services/cronSchedulerService.ts:248-252 `const workspaceId = await getWorkspaceId(); ... .insert({ workspace_id: workspaceId, ... })`; src/lib/agentService.ts:72-84 `getWorkspaceId` resolve a partir de `listUserWorkspaces()` (participação). BANCO (pg_policies) — `cron_schedules_all` ALL, USING e WITH CHECK iguais: `(workspace_id IN ( SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = ( SELECT auth.uid()))))`.

**Correção.** Decidir o critério e alinhar os dois lados: ou a política passa a aceitar participação (get_user_workspace_ids, como as demais tabelas do módulo), ou o serviço resolve explicitamente um workspace de que o usuário é dono e avisa quando não houver. DDL em produção: chamar o dono antes de aplicar.

**Refutador.** Os dois lados batem. FRONT src/services/cronSchedulerService.ts:248-252 `const workspaceId = await getWorkspaceId(); ... .insert({ workspace_id: workspaceId, ... })`; src/lib/agentService.ts:71-83 getWorkspaceId escolhe entre `listUserWorkspaces()`, que em :49-52 consulta `.from('workspace_members').select('workspace_id, workspaces(id, name)').eq('user_id', user.id)` — participação, não propriedade. BANCO: cron_schedules_all, cmd ALL, USING e WITH CHECK idênticos: `(workspace_id IN (SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = (SELECT auth.uid()))))` — é a única policy da tabela, RLS ligada. Então a divergência de critério é real e afeta USING (lista vazia) e WITH CHECK (insert recusado). Derrubei a gravidade media: medi em workspace_members que todo membro hoje é o próprio dono do seu workspace (11 de 12 linhas; a 12ª é de workspace sem owner_id), e cron_schedules tem 0 linhas — nenhum usuário atual cai no caso. Latente.

### getScheduleStats calcula taxa de sucesso e total sobre um recorte de 1000 execuções e devolve como total

`src/services/cronSchedulerService.ts:399`

**Defeito.** A consulta de execuções tem `.limit(1000)` e os agregados somam exatamente esse recorte: `total_executions: execs.length`, `success_rate: (successCount / execs.length) * 100` e `avg_duration_ms` sobre as mesmas 1000 linhas. Passado o milésimo registro, o número deixa de ser o total e vira "as 1000 mais recentes", sem nada na API nem na tela indicando o corte.

**O que o usuário vê.** Em Automação › Agendamentos, o cartão "Taxa Sucesso" passa a refletir só as últimas 1000 execuções: um agendamento que falhou em massa no mês passado some da conta e a taxa sobe sozinha de um dia para o outro, sem nenhuma mudança no comportamento dos agendamentos.

**Evidência.** src/services/cronSchedulerService.ts:399-403 `.from('cron_schedule_executions').select('status, duration_ms').order('started_at', { ascending: false }).limit(1000)` e 414-420 `total_executions: execs.length, success_rate: execs.length > 0 ? (successCount / execs.length) * 100 : 0, avg_duration_ms: ...`. Consumidor: src/components/automation/CronSchedulerPanel.tsx:146-147 `{ label: 'Taxa Sucesso', value: `${(stats?.success_rate ?? 0).toFixed(1)}%` }`.

**Correção.** Trocar os agregados por contagem no banco (`select('*', { count: 'exact', head: true })` por status, ou uma RPC de agregação) ou rotular o cartão como "últimas 1000 execuções".

**Refutador.** Linhas conferidas: src/services/cronSchedulerService.ts:395 abre getScheduleStats, :399-403 `.from('cron_schedule_executions').select('status, duration_ms').order('started_at', { ascending: false }).limit(1000)`, :417-420 `total_executions: execs.length, success_rate: execs.length > 0 ? (successCount / execs.length) * 100 : 0, avg_duration_ms: durations.reduce(...)/durations.length`. Consumidor exato: src/components/automation/CronSchedulerPanel.tsx:146 `label: 'Taxa Sucesso'` com `(stats?.success_rate ?? 0).toFixed(1)%`. O padrão é o do item 4 do escopo (recorte somado e devolvido como total), então não derrubo. Baixo e não medio: `select count(*) from cron_schedule_executions` = 0 e cron_schedules = 0 — o corte em 1000 está a milhares de execuções de distância de qualquer efeito.

### Falha na consulta de conexoes zera status e contagem de mensagens dos canais

`src/services/deploymentsService.ts:93`

**Defeito.** `listDeployedAgents` destrutura apenas `data` da segunda consulta (`deploy_connections`) e ignora `error`. Qualquer falha (RLS, rede, coluna) deixa `connections` nulo, o mapa vazio e todo canal do agente e apresentado como `status: 'inactive'` e `messages: 0` — um KPI zerado exibido como medicao, sem nenhum sinal de erro.

**O que o usuário vê.** Na tela de Deployments, o usuario ve todos os canais do agente como inativos e com 0 mensagens enquanto o canal pode estar ativo; nao ha aviso de que a leitura falhou.

**Evidência.** src/services/deploymentsService.ts:93-96 `const { data: connections } = await supabaseExternal.from('deploy_connections').select('agent_id, channel, status, message_count, last_message_at, error_message').in('agent_id', agentIds);` (sem `error`) e :125-126 `status: (live?.status as string) || 'inactive', messages: (live?.message_count as number) || 0`. Colunas conferidas em src/integrations/supabase/types.ts (deploy_connections: message_count, last_message_at, error_message existem).

**Correção.** Capturar `error` e propagar (ou devolver um estado 'indisponivel' por canal) em vez de apresentar inativo/0 como leitura real.

**Refutador.** O codigo e o que o achado diz: src/services/deploymentsService.ts:93-96 desestrutura so `{ data: connections }` (sem error) e :125-127 faz status: (live?.status as string) || 'inactive', messages: (live?.message_count as number) || 0. Consumidor: src/pages/DeploymentsPage.tsx:48 queryFn: listDeployedAgents. Derrubo a gravidade, nao o defeito: hoje nada e exibido errado, porque o filtro de :88 e .in('status', ['production','staging','monitoring']) e o unico agente em producao esta em status 'draft' (agents: 1 linha, is_template=false), e deploy_connections tem 0 linhas — a funcao devolve [] e a tela nao mostra canal nenhum. O engolimento de erro e real, o 'KPI zerado apresentado como medicao' so aparece quando houver agente publicado.

### Gerador de cenários do simulador E2EE produz casos impossíveis quando a janela de conflito é 0

`src/services/e2eeSimulationService.ts:86`

**Defeito.** `bigOffset = conflictWindowMs * 5`: com janela 0 o offset é 0, então os cenários "update" nascem com local e incoming no mesmo instante (a reconciliação os classifica como keep) e os "conflict", com tinyOffset = 1 ms, passam a ser update. A tela acusa falhas que são do gerador, não de `planReconciliation`.

**O que o usuário vê.** Página de simulação E2EE: o campo "Janela de conflito (ms)" aceita 0 (min={0}). Rodando com 0, o relatório mostra os buckets update e conflict com ~100% de falhas ("Esperava update, obteve keep"), sugerindo que a reconciliação está quebrada quando quem está errado é o cenário sintético.

**Evidência.** src/services/e2eeSimulationService.ts:86-87: `const bigOffset = conflictWindowMs * 5; const tinyOffset = Math.max(1, Math.floor(conflictWindowMs / 4));` e :104-105 `local: makeNote(id, ..., iso(-bigOffset, base)), incoming: makeNote(id, ..., iso(0, base))`. Classificação em src/services/e2eeService.ts:202-211 (`if (tInc > tLoc + conflictWindowMs) ... else if (tInc !== tLoc) plan.conflicts.push(...) else plan.toKeep.push(inc.id)`). Entrada — src/pages/E2EESimulationPage.tsx:119-124: `<Input id="win" type="number" min={0} ... onChange={(e) => setConflictWindowMs(Math.max(0, Number(e.target.value) || 0))} />`.

**Correção.** Usar um piso no gerador (`const bigOffset = Math.max(1000, conflictWindowMs * 5)`) ou exigir janela > 0 no formulário.

**Refutador.** Refiz a conta nas linhas citadas. src/services/e2eeSimulationService.ts:86-87: `bigOffset = conflictWindowMs * 5`, `tinyOffset = Math.max(1, floor(conflictWindowMs/4))`. Com janela 0: cenário 'update' (:100-106) nasce local=base e incoming=base → em planReconciliation (e2eeService.ts:202-211) `tInc > tLoc + 0` é falso, `tInc !== tLoc` é falso → toKeep (esperado update, obteve keep); cenário 'conflict' (:116-123) nasce incoming=base+1 → `1 > 0` → toUpdate (esperado conflict, obteve update). A entrada permite 0: src/pages/E2EESimulationPage.tsx:119-124 tem `min={0}` e `Math.max(0, ...)`. Baixei para baixo: o default é 60_000 (E2EESimulationPage.tsx:33), então é preciso digitar 0 de propósito, e o efeito é um relatório de diagnóstico falso, não dado de produção.

### LGPD: lgpd-manager descarta o erro das listagens e o service devolve [], a tela anuncia 'nenhum registro'

`src/services/lgpdService.ts:29`

**Defeito.** As acoes `list_consents` e `list_deletion_requests` da edge `lgpd-manager` desestruturam so `data`, ignorando `error`, e respondem `{ consents: [] }` / `{ requests: [] }` com HTTP 200. O service nao tem erro para propagar (`error` do invoke vem null) e aplica `?? []`. Falha de leitura vira ausencia de registro — justamente no modulo cujo proposito e provar que o registro existe.

**O que o usuário vê.** Tela Conformidade LGPD (`src/pages/LGPDCompliancePage.tsx`): se a consulta a `consent_records`/`data_deletion_requests` falhar no servidor, a pagina mostra "Nenhum registro de consentimento ou exclusao." (linha 293) sem nenhum sinal de erro — o titular/auditor conclui que nao ha consentimento registrado.

**Evidência.** src/services/lgpdService.ts:25-29 — `const { data, error } = await supabaseExternal.functions.invoke('lgpd-manager', { body: { action: 'list_consents' } }); ... return ((data as { consents?: ConsentRecord[] })?.consents ?? [])` | supabase/functions/lgpd-manager/index.ts:215-221 — `const { data } = await supabaseAdmin.from('consent_records').select('*').eq('user_id', targetId).order(...); return jsonResponse(req, { consents: data || [] });` (o `error` nunca e lido); mesmo padrao em 223-230 para `data_deletion_requests` | consumidor: src/pages/LGPDCompliancePage.tsx:41, 46 e 293

**Correção.** Na edge, ler o `error` das duas consultas e responder `errorResponse(req, ..., 500)`; o service ja estoura quando o invoke devolve erro.

**Refutador.** Confere. supabase/functions/lgpd-manager/index.ts:214-221 (`case 'list_consents'`) e 223-230 (`list_deletion_requests`) desestruturam apenas `const { data } = await supabaseAdmin.from(...)` e respondem `{ consents: data || [] }` / `{ requests: data || [] }` com 200 — o `error` nunca e lido. src/services/lgpdService.ts:25-29 e 32-37 aplicam `?? []` e o `error` do invoke vem null, entao nao ha o que propagar. Consumidor: src/pages/LGPDCompliancePage.tsx:291-294 mostra "Nenhum registro de consentimento ou exclusao." sem distinguir falha de vazio. Reduzi para baixo porque conferi que consent_records e data_deletion_requests existem no schema e a consulta roda como service_role (`.eq('user_id', targetId)`), entao nao e falha permanente — o silencio so aparece quando a leitura falha de fato.

### deleteNote devolve sucesso sem checar linhas afetadas — toast "Nota excluída" com a nota intacta

`src/services/notesService.ts:120`

**Defeito.** O delete não pede `count` nem `.select()`; quando a policy de DELETE filtra a linha (ela exige `user_id = auth.uid() OR is_workspace_admin`, e `user_id` nunca é gravado por createNote), o PostgREST responde 204 sem erro e a função retorna normalmente — ainda registrando `note.deleted` na auditoria.

**O que o usuário vê.** Tela: `src/components/super-cerebro/notebook/NoteEditor.tsx`. Membro sem papel owner/admin confirma "Excluir a nota": aparece o toast verde `Nota excluída`, a nota some da seleção (`setActiveNote(null)`) e volta na próxima listagem/refresh. A trilha de auditoria registra uma exclusão que não aconteceu.

**Evidência.** src/services/notesService.ts:120-124 `const { error } = await supabaseExternal.from('notebook_notes').delete().eq('id', id); if (error) throw error; await logAudit('note.deleted', id, {});` | policy `notebook_notes_member_delete` using = `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))` | consumo em src/components/super-cerebro/notebook/NoteEditor.tsx:131-133 `await deleteNote(note.id); setActiveNote(null); toast.success("Nota excluída");`

**Correção.** Usar `.delete({ count: 'exact' })` (ou `.select('id')`) e lançar quando count/linhas = 0, para o toast verde só aparecer quando a linha realmente saiu.

**Refutador.** Confere linha a linha: src/services/notesService.ts:120-124 (`delete().eq('id', id)` sem count/select, seguido de `logAudit('note.deleted')`) e o chamador src/components/super-cerebro/notebook/NoteEditor.tsx:131-133 (`await deleteNote(...)`, `setActiveNote(null)`, `toast.success('Nota excluída')`). A policy `notebook_notes_member_delete` usa `user_id = auth.uid() OR is_workspace_admin(...)` e createNote nunca grava user_id, então para um membro não-admin o PostgREST devolve 204 sem erro. Rebaixei para baixo latente: `notebook_notes` = 0 linhas e os 11 membros atuais são owner do próprio workspace (passam na policy); o cenário precisa de um membro não-admin vendo nota alheia (o SELECT libera todo o workspace).

### hydrateSkillsFromDB engole o erro e devolve 0; o painel mostra toast VERDE de sucesso

`src/services/progressiveSkillLoader.ts:369`

**Defeito.** Qualquer falha na leitura de `agent_skills` (RLS, rede, tabela fora do cache) vira `logger.warn` + `return 0`. O painel nao tem como distinguir isso de "nao ha skill cadastrada" e exibe `toast.success("0 skill(s) hidratada(s) do banco")` — confirmacao verde para uma leitura que falhou. O catch da linha 395 faz o mesmo com erro de exceção.

**O que o usuário vê.** Painel Progressive Skill Loader > botao "Hidratar do DB": com a leitura barrada, o usuario ve um toast verde "0 skill(s) hidratada(s) do banco" e o badge "0 registrada(s)". Em seguida, ao clicar "Simular carregamento", recebe "Nenhuma skill registrada — hidrate do banco primeiro", sem nunca saber que a consulta nao chegou ao banco.

**Evidência.** src/services/progressiveSkillLoader.ts:368-374 — `if (error) { logger.warn('Failed to hydrate skills from DB — running in-memory only', { error: error.message }); return 0; }` e 395-398 `catch (e) { logger.warn(...); return 0; }` | consumidor: src/components/skills/ProgressiveSkillLoaderPanel.tsx:47-48 — `const count = await hydrateSkillsFromDB(); toast.success("${count} skill(s) hidratada(s) do banco");`

**Correção.** Propagar o erro (ou devolver `{ count, erro }`) para o painel distinguir "0 skills" de "nao consegui ler" — o catch da linha 50 do painel ja esta pronto para mostrar o toast vermelho.

**Refutador.** Confere literalmente. src/services/progressiveSkillLoader.ts:368-373 — `if (error) { logger.warn('Failed to hydrate skills from DB — running in-memory only', { error: error.message }); return 0; }` e 395-398 o mesmo no catch. Consumidor: src/components/skills/ProgressiveSkillLoaderPanel.tsx:47-48 `const count = await hydrateSkillsFromDB(); toast.success(`${count} skill(s) hidratada(s) do banco`)`, com catch (toast.error) na 50-51 que nunca dispara; painel montado em src/pages/SkillsMarketplacePage.tsx:188, rota viva. Reduzi para baixo: a tabela agent_skills existe (conferi information_schema.tables), entao a leitura nao falha sempre — o toast verde enganoso depende de uma falha de RLS/rede acontecer, nao e estado permanente.

### list() de forks devolve [] em erro: falha de RLS/rede vira 'nenhum fork criado'

`src/services/replayForkService.ts:52`

**Defeito.** No catch do select, o serviço loga e devolve `[]`. A tela não distingue 'não há forks' de 'não consegui ler'.

**O que o usuário vê.** Tela: src/pages/ReplayForkPage.tsx:113 (loadForks). Com sessão expirada, RLS negando ou rede caindo, o painel de forks aparece vazio e o usuário conclui que perdeu os forks (ou que nunca criou nenhum) e cria tudo de novo — nenhuma mensagem de erro é exibida, porque loadForks só faz `setForks(list)`.

**Evidência.** src/services/replayForkService.ts:52-56 — `if (error) { logger.error("[replayForkService.list]", error); return []; }`; consumidor src/pages/ReplayForkPage.tsx:111-115 — `const list = await replayForkService.list(); setForks(list);` sem estado de erro.

**Correção.** Propagar o erro (throw) e deixar a página distinguir vazio de falha, como já faz o bloco try/catch de loadSnapshots.

**Refutador.** Código confere: src/services/replayForkService.ts:52-56 `if (error) { logger.error(...); return []; }` e o consumidor src/pages/ReplayForkPage.tsx:111-115 faz `const list = await replayForkService.list(); setForks(list);` sem estado de erro (diferente de loadSnapshots, que tem try/catch em :103-108, também só logando). Rebaixo de médio para baixo: como o create é recusado pela RLS (achado 2) e replay_forks tem 0 linhas no banco, 'nenhum fork' é hoje a leitura correta — o mascaramento só passa a enganar depois que o achado 2 for corrigido.

### Ordenacao por severity/criticality em coluna text sai em ordem alfabetica, e o teto de 50 corta justamente os 'medium'

`src/services/sbomService.ts:134`

**Defeito.** `severity` (vulnerability_findings) e `criticality` (vendors) sao `text`, nao enum ordenado. `.order(..., { ascending: true })` devolve critical, high, low, medium — ou seja, `low` acima de `medium`. Em `listVendors` o efeito piora porque a ordenacao e combinada com `.limit(50)`: num workspace com mais de 50 fornecedores, a janela retem os `low` e descarta todos os `medium`, e os filtros da tela rodam em memoria sobre essa janela, entao escolher "medium" no seletor devolve lista vazia enquanto os cards (vindos da RPC, que varre a tabela toda) contam o workspace inteiro.

**O que o usuário vê.** Tela SBOM > detalhe de um snapshot > aba Vulnerabilidades: os achados LOW aparecem acima dos MEDIUM. Tela Fornecedores: com mais de 50 fornecedores, filtrar por criticidade "medium" nao traz nenhum, embora existam.

**Evidência.** src/services/sbomService.ts:130-135 — `.from('vulnerability_findings').select('*').eq('snapshot_id', snapshotId).order('severity', { ascending: true })` | src/services/vendorRiskService.ts:87-88 — `.order('criticality', { ascending: true }).order('name', ...).limit(GRC_PAGE_SIZE)` com GRC_PAGE_SIZE = 50 (linha 10) | banco: `information_schema.columns` -> vulnerability_findings.severity data_type = text; vendors.criticality data_type = text, default 'medium' | consumidores: src/pages/SBOMPage.tsx:230 (`detailVulns.map`), src/pages/VendorsPage.tsx:145-154 (filtro client-side sobre `vendors`)

**Correção.** Ordenar por expressao de peso explicito (CASE/array_position via RPC ou view) em vez de pelo texto, e paginar a lista de fornecedores em vez de truncar em 50.

**Refutador.** Confirmo so a primeira metade. information_schema: vulnerability_findings.severity data_type = text e vendors.criticality data_type = text (default 'medium'), nenhum enum. src/services/sbomService.ts:130-135 ordena `.order('severity', { ascending: true })` -> critical, high, low, medium; e medi que o efeito e visivel em TODOS os 10 snapshots (cada um tem low e medium simultaneos — ex.: 03329b7c… com high 2, low 1, medium 13), renderizados em src/pages/SBOMPage.tsx:226-230. A segunda metade esta DERRUBADA: public.vendors tem 0 linhas, e o recorte de vendorRiskService.ts:87-88 so descarta 'medium' acima de 50 fornecedores — cenario inalcancavel hoje, e nada na UI permite chegar la. Por isso baixei de medio para baixo: o dano real e ordem de exibicao numa aba, nao numero errado.

### Sessoes Ativas inventa uma sessao e nunca permite encerrar as outras

`src/services/securityService.ts:390`

**Defeito.** `getActiveSessions` nao consulta sessao nenhuma: monta um array de um elemento com o userAgent do navegador atual e `lastActive: new Date()` (o instante do carregamento). Como o array sempre tem tamanho 1, o botao de encerrar outras sessoes nunca aparece, e `signOutOtherSessions` (que funciona) fica inalcancavel pela UI.

**O que o usuário vê.** Em /security o usuario abre Sessoes Ativas para ver de quais aparelhos esta logado: ve sempre exatamente um aparelho, o que esta usando, com 'ultima atividade' igual a agora — mesmo com sessoes abertas no celular e em outro navegador. E nao tem como desconectar as outras.

**Evidência.** FRONT src/services/securityService.ts:390-403: `if (!session) return []; return [{ id: session.access_token.substring(0, 8), device: navigator.userAgent, lastActive: new Date().toISOString(), current: true }];`. CONSUMO src/components/security/SessionManagement.tsx:22 e :58 `{sessions.length > 1 && (<Button ... onClick={() => signOutOtherSessions()...}`.

**Correção.** Ou listar de verdade (edge function com service_role sobre auth.sessions / GoTrue admin) ou assumir a limitacao na tela: mostrar so 'este dispositivo' e deixar o botao 'encerrar outras sessoes' sempre disponivel, sem a condicao `length > 1`.

**Refutador.** Codigo confirmado linha a linha: securityService.ts:390-403 nao consulta sessao nenhuma — `if (!session) return []` e devolve um array de um elemento com `device: navigator.userAgent` e `lastActive: new Date().toISOString()`. O consumidor fecha o circuito: src/components/security/SessionManagement.tsx:22 (`getActiveSessions()`) e :59 `{sessions.length > 1 && (<Button ... onClick={() => signOutOtherSessions()...}`, ou seja, com tamanho fixo 1 o botao nunca renderiza e signOutOtherSessions (que funciona, :405-408) fica inalcancavel pela UI. Montado em SecurityPage.tsx:381. Rebaixei para baixo: o efeito e um botao morto e um 'ultima atividade' que e a hora do carregamento, sem perda de dado nem metrica falsa de negocio. Observacao: docs/auditoria-estado-2026-08/06-componentes-a.md:79 classifica esse item como IMPLEMENTADO_TOTAL / 'Auth nativo. OK' — o documento esta errado, nao e documentacao previa do defeito.

### getDepartmentCoverage devolve contagens zeradas em caso de erro e a aba Cobertura mostra isso como medição

`src/services/skillHarvestService.ts:660`

**Defeito.** No ramo de erro a função loga e retorna `{ counts: {}, parcial: false, lidas: 0 }`. Como não lança, o try/catch da página nem é acionado: a falha de leitura (RLS, rede, 400) vira um resultado válido com zero em tudo e `parcial: false`, que é exatamente a afirmação 'a contagem está completa e dá zero'.

**O que o usuário vê.** Tela de curadoria de skills, aba Cobertura (src/pages/SkillHarvestPage.tsx:152 e :707-719). Cada departamento aparece com badge vermelho '0' ao lado de 'Meta: N', e o aviso de contagem parcial fica oculto — o curador conclui que o catálogo está vazio e manda rodar varredura nova, quando na verdade há 72 skills em `skill_registry`.

**Evidência.** src/services/skillHarvestService.ts:660-663 — `if (error) { logger.error(...); return { counts: {}, parcial: false, lidas: 0 }; }`. Consumidor: src/pages/SkillHarvestPage.tsx:709 `const count = coverage[d] ?? 0;` e :716 `<Badge variant={below ? 'destructive' : 'secondary'}>{count}</Badge>`. Banco: `select count(*) from public.skill_registry` = 72.

**Correção.** Propagar o erro (ou devolver um estado de indisponibilidade explícito, como `getUsoDiario` já faz com `DisponibilidadeObjeto`) em vez de contagens zeradas.

**Refutador.** Linha confere: src/services/skillHarvestService.ts:659-662 `if (error) { logger.error(...); return { counts: {}, parcial: false, lidas: 0 }; }` — não lança, então o catch de SkillHarvestPage.tsx:157 não dispara toast. Consumidor confere: SkillHarvestPage.tsx:709 `const count = coverage[d] ?? 0;` e :718 `<Badge variant={below ? 'destructive' : 'secondary'}>{count}</Badge>`, e o aviso de parcial em :701-706 fica oculto com parcial=false. skill_registry tem 72 linhas, então o zero seria mentira. Rebaixo de medio para baixo: a falha só vira 'medição zerada' se a leitura de skill_registry falhar enquanto listCandidates (mesmo Promise.all, :149-153) tem sucesso — numa queda geral o toast de erro aparece e setCoverage nem roda.

### Fila de curadoria corta justamente os pendentes antigos: order desc + limit 200 contradiz o próprio comentário

`src/services/skillObservabilityService.ts:75`

**Defeito.** O comentário diz que não há filtro de data porque "pendentes antigos são exatamente o que o painel precisa enxergar — recortar por janela esconderia o backlog esquecido". Mas a consulta ordena por created_at decrescente e corta em 200: passando de 200 linhas, as removidas são as mais antigas, ou seja, o backlog que o comentário quer mostrar. Os indicadores derivados (stalePending, oldestPendingMs, tempo médio de decisão) são então calculados sobre as 200 mais recentes e exibidos como se fossem a fila toda.

**O que o usuário vê.** Com mais de 200 revisões na tabela, o painel de observabilidade de skills mostra "0 pendentes travados" e "pendente mais antigo: 3 dias" mesmo havendo pedidos parados há meses — números que levam o curador a concluir que não há backlog.

**Evidência.** src/services/skillObservabilityService.ts:70-76 — `// Sem filtro de data: pendentes antigos são exatamente o que o painel precisa // enxergar — recortar por janela esconderia o backlog esquecido.` seguido de `.order('created_at', { ascending: false }).limit(ROW_LIMIT)` com `const ROW_LIMIT = 200;` (:37). Consumo: src/lib/skills/observability.ts:241-244 — `if (oldestPendingMs === null || criado < oldestPendingMs) oldestPendingMs = criado; if (agora - criado >= staleDays * DIA_MS) stalePending += 1;`

**Correção.** Pedir os pendentes em ordem crescente de created_at (ou filtrar `status = 'pendente'` e ordenar asc) e devolver no snapshot se o limite foi atingido, para o painel marcar o número como parcial.

**Refutador.** A contradição existe e é literal: src/services/skillObservabilityService.ts:70-71 diz que não há filtro de data porque 'pendentes antigos são exatamente o que o painel precisa enxergar', e :75-76 faz `.order('created_at', { ascending: false }).limit(ROW_LIMIT)` com `const ROW_LIMIT = 200` (:37) — passando de 200 linhas as descartadas são as mais antigas, e src/lib/skills/observability.ts:240-243 calcula `oldestPendingMs`/`stalePending` sobre o que chegou. Derrubei a gravidade de medio para baixo: o teto é decisão declarada no próprio código (:36-37, 'painel é diagnóstico, não relatório'), o efeito só existe acima de 200 revisões e a tabela tem 0 linhas (count no banco), então hoje não há nada observável para o usuário — e o recorte por autor (achado anterior) já domina esse erro de medição.

### Escritas de segurança e de monitoramento sintético omitem user_id: só admin do workspace consegue gravar

`src/services/syntheticService.ts:361`

**Defeito.** createSyntheticCheck, addIpWhitelist e addAllowedCountry gravam workspace_id mas não gravam user_id. As três políticas de INSERT exigem `workspace_id IN (workspaces do usuário) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`. Com user_id nulo, a primeira metade do OR é NULL e tudo passa a depender de is_workspace_admin — quem é membro comum é barrado, mesmo tendo acesso à tela. createSyntheticCheck ainda preenche `created_by`, que nenhuma política consulta.

**O que o usuário vê.** Um membro não-administrador abre Segurança › Controle de Acesso e tenta liberar um IP, ou abre Monitoramento Sintético e cria um check: o toast devolve o erro de violação de RLS e nada é gravado, sem explicar que falta papel de administrador. Para o dono do workspace funciona, o que faz o defeito só aparecer quando o produto ganha um segundo usuário.

**Evidência.** FRONT src/services/syntheticService.ts:359-363 `.from("synthetic_checks").insert({ ...input, created_by: uid })` (input = workspace_id, name, target, interval_minutes, expected_status_max_ms — sem user_id); src/services/accessControlService.ts:200-205 `.from("ip_whitelist").insert({ workspace_id: workspaceId, ip_address: ipAddress, label: label ?? null })`; src/services/accessControlService.ts:239-247 `.from("geo_allowed_countries").insert({ workspace_id: workspaceId, country_code: ..., country_name: ... })`. BANCO (pg_policies) — `synthetic_checks_member_insert`, `ip_whitelist_member_insert` e `geo_allowed_countries_member_insert`, as três com WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; as colunas user_id das três tabelas não têm DEFAULT e não há trigger BEFORE INSERT.

**Correção.** Incluir `user_id: uid` nos três inserts (o uid já está em mão em createSyntheticCheck; nos outros dois, buscar com supabase.auth.getUser()).

**Refutador.** Código confirmado, linhas citadas todas erradas, e o efeito é mais estreito do que o achado diz. Linhas reais: src/services/syntheticService.ts:81-85 `.from("synthetic_checks").insert({ ...input, created_by: uid })` (o arquivo tem 114 linhas; a linha 361 citada não existe); src/services/accessControlService.ts:57-61 `.insert({ workspace_id: workspaceId, ip_address: ipAddress, label: label ?? null })` e :95-103 `.insert({ workspace_id, country_code: countryCode.toUpperCase(), country_name })` (arquivo com 135 linhas; 200-205 e 239-247 não existem). As três policies de INSERT estão como descrito (pg_policies: synthetic_checks_member_insert, ip_whitelist_member_insert, geo_allowed_countries_member_insert, todas com o mesmo WITH CHECK), sem DEFAULT nas colunas user_id e sem BEFORE INSERT. Consumidores existem (src/components/security/AccessControlPanel.tsx, src/pages/GovernancePage.tsx, src/pages/SyntheticMonitoringPage.tsx). Mas, diferente do caso de agent_versions, aqui o workspace_id é preenchido, então o OR salva quem é admin: is_workspace_admin(uid, ws) (pg_proc) retorna true para owner OU membro com role owner/admin, e no banco 11 das 12 linhas de workspace_members são o próprio dono do workspace (1 linha com workspace sem owner_id). Ou seja: hoje nenhum usuário real é barrado — é defeito latente, não gravidade media.

### Restauração de vínculos reporta a quantidade enviada, não a quantidade restaurada

`src/services/templateSkillLinkService.ts:334`

**Defeito.** `bulkRestoreTemplateSkillLinks` devolve `ids.length` — o número de ids que mandou — e não as linhas efetivamente atualizadas. O UPDATE ainda filtra `.eq('template_id')`, `.in('skill_id')` e `.not('deleted_at','is',null)`; se a RLS (`user_id = auth.uid() OR is_workspace_admin`) excluir as linhas, ou se elas já tiverem sido restauradas por outra aba, o retorno é 0 linhas sem erro e a função devolve o total cheio. `runRestorePlan` soma esses valores em `restored`, que vira a mensagem ao curador. `removeTemplateSkillLink` (:265) tem o mesmo buraco no sentido inverso.

**O que o usuário vê.** Curador abre o feed de curadoria recente (src/components/agents/RecentCurationsPanel.tsx), clica em 'restaurar tudo' e lê '12 vínculo(s) voltaram a ser recomendados'. Nenhum voltou: o feed continua marcando as mesmas remoções e as skills seguem fora das recomendações do wizard.

**Evidência.** src/services/templateSkillLinkService.ts:318-334 `.update({ deleted_at: null, deleted_by: null }).eq('template_id', templateId).in('skill_id', ids).not('deleted_at','is',null); ... return ids.length;`; :559 `restored += await bulkRestoreTemplateSkillLinks(grupo.templateId, grupo.skillIds);`. src/components/agents/RecentCurationsPanel.tsx:263 `description: "${restored} vínculo(s) voltaram a ser recomendados."` e :197 `toast({ title: 'Vínculo restaurado', description: 'A skill voltou a ser recomendada.' })`. Banco (pg_policies): template_skill_links_member_update, qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** Encadear `.select('skill_id')` no UPDATE e devolver `data?.length ?? 0`, para que o número no toast seja o que o banco mudou.

**Refutador.** src/services/templateSkillLinkService.ts:323-342: o UPDATE não encadeia .select() e a função faz `return ids.length`. runRestorePlan soma esse valor em :559 (`restored += await bulkRestoreTemplateSkillLinks(...)`) e src/components/agents/RecentCurationsPanel.tsx:262 exibe `${restored} vínculo(s) voltaram a ser recomendados.`. O cenário é alcançável por assimetria de policy: template_skill_links_member_select qual = (workspace_id IN ... OR user_id = auth.uid()) vs template_skill_links_member_update qual = (user_id = auth.uid() OR is_workspace_admin(...)) — membro não-admin lê o feed e não atualiza. REBAIXO para baixo: hoje é latente (count(*) = 0 e, pelo achado 1, nenhuma linha pode nascer), e o JSDoc em :331 já declara 'quantidade de ids efetivamente enviados' — a mentira está no toast da UI, não no contrato da função.

### Export de vault trunca em 5000 notas em silêncio e grava a contagem truncada no manifesto

`src/services/vaultSyncService.ts:56`

**Defeito.** A leitura usa `.limit(5000)` sem paginação e sem checar se o teto foi atingido; o `_vault.json` grava `notes: notes.length`, que é o recorte. Um notebook com mais de 5000 notas gera um .zip incompleto apresentado como backup completo — o inverso do que o e2eeService faz, que recusa a exportação em vez de truncar.

**O que o usuário vê.** Super Cérebro → notebook → painel Vault Sync → "Exportar vault". O toast diz "Vault exportado com sucesso" e o manifesto diz 5000 notas; a perda só aparece quando alguém tentar restaurar.

**Evidência.** src/services/vaultSyncService.ts:52-56 (`.from('notebook_notes').select('*').eq('collection_id', collectionId).limit(5000)`) e :73-86 (`'_vault.json', JSON.stringify({ ..., notes: notes.length })`). Contraste no mesmo repo — src/services/e2eeService.ts:156-158: `throw new Error('Notebook com mais de ${BUNDLE_MAX_NOTES} notas: exportação abortada para não gerar backup incompleto.')`. Consumidor — src/components/super-cerebro/notebook/VaultSyncPanel.tsx:43 `toast.success("Vault exportado com sucesso")`.

**Correção.** Paginar com `.range()` como em buildBundleFromNotebook e abortar (ou avisar na UI) quando o teto for atingido.

**Refutador.** src/services/vaultSyncService.ts:52-56 usa `.limit(5000)` sem `.range()` e sem checar o teto; :73-86 grava `notes: notes.length` no _vault.json; o consumidor dá toast verde em VaultSyncPanel.tsx:43 ('Vault exportado com sucesso'). O contraste citado é real: src/services/e2eeService.ts:142-158 pagina de 500 em 500 e lança em vez de truncar. Não achei o item em docs/ nem no ESTADO-ATUAL.md. Baixei para baixo: notebook_notes tem 0 linhas no banco, então nenhum notebook chega perto de 5000 — é backup incompleto latente, não perda atual.

### JSON de citações partido no stream vaza o sentinela e o JSON cru para dentro da resposta

`src/types/cerebroCitations.ts:31`

**Defeito.** No catch de JSON.parse a função devolve `{ text: raw }` — ou seja, o texto COM o sentinela e com o JSON de citações colado. O payload de citações (um snippet por fonte) é enviado num único enqueue no flush e pode ser entregue partido entre leituras do reader; como o SearchTab chama splitCitationsSentinel a cada chunk, a iteração que vê "sentinela + JSON incompleto" renderiza o blob. Se a conexão cair no meio desse trecho final, o blob fica na tela de forma permanente.

**O que o usuário vê.** Super Cérebro → aba Busca: ao final da resposta aparece, colado no texto, algo como `␞{"citations":[{"n":1,"chunk_id":"...","snippet":"...` — e as citações não são exibidas no painel, porque o parse falhou.

**Evidência.** src/types/cerebroCitations.ts:28-33 `try { const parsed = JSON.parse(jsonPart); ... } catch { return { text: raw, citations: [] }; }`. Consumidor por chunk: src/components/super-cerebro/SearchTab.tsx:130-137 (`while (!done) { ... fullText += chunkValue; const { text } = splitCitationsSentinel(fullText); setSearchResults(text); }`). Produtor do bloco único: supabase/functions/cerebro-query/index.ts:283-292 (`const tail = encoder.encode(CITATIONS_SENTINEL + citationsPayload)` no `flush`).

**Correção.** No catch, devolver `{ text, citations: [] }` (o texto já cortado no sentinela) em vez de `raw`, para que um JSON incompleto nunca apareça como resposta.

**Refutador.** O mecanismo existe e eu li as três peças: src/types/cerebroCitations.ts:31-32 `catch { return { text: raw, citations: [] }; }` devolve o texto COM o sentinela e o JSON parcial; supabase/functions/cerebro-query/index.ts:283-287 enfileira `CITATIONS_SENTINEL + citationsPayload` num único enqueue no `flush`; src/components/super-cerebro/SearchTab.tsx:130-137 chama `splitCitationsSentinel(fullText)` a cada leitura do reader e joga em `setSearchResults`. Logo, uma iteração que veja sentinela + JSON incompleto renderiza o blob. Duas ressalvas que baixam a gravidade: é transitório (SearchTab.tsx:138-140 refaz o split sobre o `fullText` completo ao fim do laço, e aí o parse funciona), e enquanto o achado 2 valer não há efeito incremental — a resposta inteira já é SSE cru. A permanência na tela depende de a conexão cair exatamente nessa janela, o que eu não verifiquei.

