# Auditoria front-end — frente 9: os 574 componentes

Todo `src/components` lido na íntegra: dialogs, wizards, canvas, tabelas, gráficos,
formulários e as primitivas de `ui/`. Cada lote veio do arquivo de lotes em disco, lido pelo
próprio agente.

- **574 arquivos esperados, 574 declarados lidos, 0 sem declaração.**
- 378 achados brutos → **266 confirmados** por refutador independente (112 derrubados).
- 72 agentes, 3.329 chamadas de ferramenta, 0 erros.

A mesma classe da frente 8 reaparece aqui em **46 componentes** que gravam direto,
sem passar por service: o `insert` monta o payload sem `workspace_id` e a policy recusa.

## P0 — nunca funcionou ou destrói dado

### "Executar" do Visual Orchestrator não executa nada e mostra "Execução concluída"

`src/components/agent-builder/modules/OrchestratorModule.tsx:90`

**Defeito.** runWorkflow() chama a edge `agent-workflow-runner` por functions.invoke (JSON, sem header accept: text/event-stream). A edge só executa os nós no ramo isStream; no ramo JSON ela insere a linha em agent_workflow_runs com status 'running' e devolve {run_id, status:'queued'} sem rodar nenhum nó. A UI não olha o retorno e dá toast de sucesso.

**O que o usuário vê.** Tela Agent Builder › aba Visual Orchestrator (src/pages/AgentBuilder.tsx). O usuário monta o fluxo, clica em Executar, recebe "Execução concluída" em verde — e o Histórico de Runs lista a execução parada em status `running` com "0 nós" para sempre, porque nenhum outro processo consome agent_workflow_runs (grep: só a própria edge referencia a tabela).

**Evidência.** OrchestratorModule.tsx:90-92 `const result = await runWorkflow(active.id, parsed); toast.success('Execução concluída');` · useAgentWorkflows.ts:150 `supabaseExternal.functions.invoke('agent-workflow-runner', { body: ... })` (sem accept SSE) · supabase/functions/agent-workflow-runner/index.ts:385 `const isStream = req.headers.get('accept') === 'text/event-stream';` e :507 `// Sync fallback \n return new Response(JSON.stringify({ run_id: run.id, status: 'queued' }))` — nenhum nó roda nesse caminho.

**Correção.** Ou invocar via fetch com `Accept: text/event-stream` e consumir o SSE (como cerebroService faz em invokeCerebroQuery), ou tratar `status === 'queued'` na UI como "execução enfileirada" e só declarar conclusão quando a linha em agent_workflow_runs virar `completed`.

**Refutador.** Conferi os três pontos. OrchestratorModule.tsx:90-92 chama `runWorkflow` e dá `toast.success('Execução concluída')` sem olhar o retorno; useAgentWorkflows.ts:150-152 usa `functions.invoke` só com `body` (nenhum header accept); supabase/functions/agent-workflow-runner/index.ts:385 `const isStream = req.headers.get('accept') === 'text/event-stream'`, :428-436 insere a run com `status: 'running'`, :438 abre o ramo SSE (onde os nós rodam, :457-497) e :506-508 `// Sync fallback` devolve `{run_id, status:'queued'}` sem executar nó nenhum. Consumidor real: src/pages/AgentBuilder.tsx:48-50,127 (aba `orchestrator`). O Histórico (OrchestratorModule.tsx:339,366) lê `agent_workflow_runs` e mostra `r.trace?.length || 0` = 0 nós, status `running`. Único detalhe impreciso: a tabela também é lida pelo front (useAgentWorkflows.ts:137) e a edge é alvo de cron-executor/index.ts:176 — nada disso retoma a run enfileirada.

### Criar nova versão de agente falha sempre: insert em agent_versions sem workspace_id/user_id que a RLS exige

`src/components/agents/versioning/NewVersionDialog.tsx:106`

**Defeito.** O botão "Salvar como nova versão" chama createAgentVersion, que insere em public.agent_versions sem workspace_id e sem user_id. A policy de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com workspace_id NULL, `NULL IN (...)` nunca é TRUE, então o WITH CHECK reprova a linha para qualquer usuário, inclusive admin. Não há DEFAULT nas colunas nem trigger BEFORE INSERT que as preencha.

**O que o usuário vê.** Tela: Agentes → detalhe do agente → aba Versões → "Nova versão". O usuário edita prompt/modelo/ferramentas, clica em "Salvar como nova versão" e recebe o toast vermelho com a mensagem crua do Postgres (42501, new row violates row-level security policy). Nenhuma versão é criada, em nenhuma tentativa — o versionamento de agente não funciona.

**Evidência.** src/components/agents/versioning/NewVersionDialog.tsx:104-113 `mutationFn: () => createAgentVersion({ agentId, model: model || null, persona: ..., config: nextConfig, change_summary: ... })` — nenhum workspace_id/user_id. src/services/agentsService.ts:242-255 `.from('agent_versions').insert({ agent_id, version: nextVersion, model, persona, mission, name, config, change_summary })`. Banco (MCP SUPABASE FATOR X V2, pg_policies): policy `agent_versions_member_insert` cmd=INSERT with_check=`((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_class.relrowsecurity=true; pg_attrdef sem default para user_id/workspace_id; pg_trigger sem BEFORE INSERT na tabela; `select count(*) from agent_versions` = 0 linhas.

**Correção.** Em createAgentVersion, incluir `workspace_id: await getWorkspaceId()` e `user_id: (await supabase.auth.getUser()).data.user?.id` no insert (mesmo padrão já usado em crmCadenceService.createCadence para workspace_id).

**Refutador.** Confirmei os dois lados. NewVersionDialog.tsx:104-113 chama createAgentVersion sem workspace_id/user_id; agentsService.ts:242-255 insere `{agent_id, version, model, persona, mission, name, config, change_summary}` em agent_versions — nenhuma das duas colunas. No banco (qdlnzopxrlsoljcrcmzv): pg_policies `agent_versions_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_attrdef sem default para user_id/workspace_id; pg_trigger sem nenhum trigger não-interno em agent_versions (só UPDATE em outras tabelas); relrowsecurity=true; `count(*) from agent_versions` = 0. `NULL IN (...)` nunca é TRUE, logo reprova inclusive admin. Tela existe e é roteada: AgentVersioningPage.tsx:692 e App.tsx:349,359.

### Implantação nunca grava: INSERT em deploy_connections sem workspace_id/user_id é barrado pela RLS

`src/components/deployments/DeploymentWizard.tsx:44`

**Defeito.** O wizard chama createDeployment(agentId,'web_chat',{...}) e o service monta o insert só com agent_id, channel, config e status. A policy de INSERT de deploy_connections exige workspace_id dentro de get_user_workspace_ids(auth.uid()) E user_id = auth.uid(); as duas colunas são nullable, sem DEFAULT e sem trigger BEFORE INSERT que as preencha, então workspace_id NULL faz o WITH CHECK dar NULL e o Postgres recusa (42501) em toda chamada.

**O que o usuário vê.** Tela /deployments (src/pages/DeploymentsPage.tsx:308): o usuário escolhe o agente, clica em implantar, seleciona Produção, passa pelo checklist e clica em 'Confirmar Implantação' — recebe toast vermelho de violação de RLS e nada é gravado; a lista de canais/deploys continua vazia para sempre. A tabela está literalmente zerada no banco (0 linhas), confirmando que nenhum deploy jamais persistiu.

**Evidência.** DeploymentWizard.tsx:44 `await createDeployment(agentId, 'web_chat', { environment: targetEnv, agent_name: agentName, deployed_at: ... })` · src/services/deploymentsService.ts:45-55 `const insertData = { agent_id: agentId, channel, config, status: 'active' }; ... .from('deploy_connections').insert(asJson(insertData))` (sem workspace_id/user_id) · banco: policy `deploy_connections_member_insert` with_check = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `relrowsecurity = true`; information_schema: deploy_connections.workspace_id e user_id com column_default NULL; pg_trigger: só `trg_audit_deploy_connections` (AFTER) e `update_deploy_connections_updated_at` (BEFORE UPDATE); `select count(*) from deploy_connections` = 0.

**Correção.** Em createDeployment, preencher workspace_id (getWorkspaceId()) e user_id (user.id já obtido no auth.getUser() da linha 41) no objeto do insert.

**Refutador.** Conferi os dois lados. DeploymentWizard.tsx:44 `await createDeployment(agentId, 'web_chat', {...})`; deploymentsService.ts:45-55 `const insertData = { agent_id: agentId, channel, config, status: 'active' }` → `.from('deploy_connections').insert(asJson(insertData)).select().single()` — nenhum workspace_id/user_id. Banco (MCP FATOR X V2): pg_policy `deploy_connections_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity=true; information_schema: workspace_id e user_id nullable, column_default NULL; pg_trigger só `update_deploy_connections_updated_at` (BEFORE UPDATE) e `trg_audit_deploy_connections` (AFTER) — nenhum preenche o inquilino; count(*)=0. Consumidor real existe: DeploymentsPage.tsx:308-317. Ressalva: o mesmo achado já está registrado em docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:516-522 (relatório desta própria série de auditoria), então é duplicata, não novidade.

### Cadastrar MCP server falha sempre (insert sem workspace_id) e o erro nunca chega na tela

`src/components/integrations/MCPServerManager.tsx:51`

**Defeito.** addServer() insere em `mcp_servers` só name/url/status/tools_discovered. A policy `ws_mcp_servers_all` (ALL) exige `workspace_id IN (SELECT id FROM workspaces WHERE owner_id = auth.uid())`; a coluna workspace_id é nullable e sem default, então grava NULL e `NULL IN (...)` é NULL → RLS recusa (42501) em TODA chamada. Pior: `fromTable()` devolve o PostgrestQueryBuilder puro (supabaseExtended.ts:29), que entrega o erro em `{ error }` e NÃO lança — o try/catch das linhas 60-62 é código morto, então nem o logger.error roda. Nenhum toast, nenhum texto de erro.

**O que o usuário vê.** Configurações › aba de integrações (src/pages/SettingsPage.tsx:404) ou Ferramentas (src/pages/ToolsPage.tsx:698): o usuário digita nome + URL, clica no "+", os campos limpam, a lista recarrega e o servidor não está lá. Repete e nada acontece, sem nenhuma mensagem.

**Evidência.** MCPServerManager.tsx:51-56 `await fromTable('mcp_servers').insert({ name: newName, url: newUrl, status: 'disconnected', tools_discovered: [] })` — sem workspace_id, sem checar `{ error }`. Banco: `select policyname, qual from pg_policies where tablename='mcp_servers'` → `ws_mcp_servers_all` / ALL / `(workspace_id IN ( SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = (SELECT auth.uid()))))`; `information_schema.columns` para mcp_servers → `workspace_id | uuid | is_nullable=YES | column_default=null`. src/lib/supabaseExtended.ts:29 `export const fromTable = (table: string) => looseClient.from(table);`

**Correção.** Mandar `workspace_id: await getWorkspaceId()` no insert e ler `{ error }` do retorno, com toast de erro — mesmo padrão de whatsappWebhookService.upsertWhatsAppRoute (src/services/whatsappWebhookService.ts:94-110).

**Refutador.** Conferido dos dois lados. MCPServerManager.tsx:51-56 insere só name/url/status/tools_discovered. No banco: pg_policies → `ws_mcp_servers_all` (ALL) with_check = `(workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = (SELECT auth.uid())))`; information_schema.columns → mcp_servers.workspace_id uuid, is_nullable=YES, column_default=null; pg_trigger só tem `update_mcp_servers_updated_at` BEFORE UPDATE — não existe trigger de INSERT que preencha workspace_id, então grava NULL e `NULL IN (...)` nunca é true. O catch de :60-62 é código morto: supabaseExtended.ts:29 `fromTable = (table) => looseClient.from(table)` devolve o builder puro, sem `.throwOnError()`, que resolve com `{ error }` em vez de lançar — nenhum toast, nem o logger.error. Corroboração no banco: `select count(*) from mcp_servers` = 0 linhas (tabela existe, 32 colunas). Consumidores confirmados: SettingsPage.tsx:404 (aba mcp) e ToolsPage.tsx:698.

### Resumo IA / Perguntas sugeridas do notebook: a edge cerebro-query devolve 500 em toda chamada não-streaming

`src/components/super-cerebro/notebook/AiStudio.tsx:32`

**Defeito.** AiStudio invoca `cerebro-query` com `stream: false`. O único retorno de sucesso dessa edge chama `jsonResponse(payload, req)`, mas a assinatura é `jsonResponse(req, data, status)` — os argumentos estão trocados. Com isso `getCorsHeaders(payload)` executa `payload.headers.get('Origin')` sobre um objeto comum (sem `.headers`) → TypeError → cai no catch e vira `errorResponse(req, 'Internal server error', 500)`. O caminho não-streaming nunca devolve 200. As outras 97 chamadas do repositório usam a ordem correta, então é erro isolado desta edge.

**O que o usuário vê.** Super Cérebro › nota aberta › painel Studio (src/components/super-cerebro/notebook/StudioPanel.tsx:114): clicar em "Gerar" no Resumo IA ou em Perguntas sugeridas sempre termina no toast "Falha ao consultar o Super Cérebro". Mesma falha atinge SearchTab.tsx:143 e BrainSandboxTab.tsx:51, que também chamam sem stream.

**Evidência.** AiStudio.tsx:32-34 `supabaseExternal.functions.invoke("cerebro-query", { body: { query, notebook_id, source_ids, stream: false } })`. supabase/functions/cerebro-query/index.ts:300-310 `return jsonResponse(\n  {\n    response: result.content || result.error,\n    citations, ...\n  },\n  req,\n);` vs supabase/functions/_shared/cors.ts:153 `export function jsonResponse(req: Request, data: unknown, status = 200)` e :162-165 `headers: { ...getCorsHeaders(req) }`, com cors.ts:120-121 `export function getCorsHeaders(req: Request) { const origin = req.headers.get('Origin');`. `grep -c "jsonResponse(req" supabase/functions` → 97 usos na ordem certa.

**Correção.** Trocar para `jsonResponse(req, { response: ..., citations, ... })` em cerebro-query/index.ts:300.

**Refutador.** Conferido. supabase/functions/cerebro-query/index.ts:300-310 é a ÚNICA chamada de jsonResponse do arquivo (grep: só :8 import e :300) e passa `jsonResponse({ response, citations, ... }, req)`; _shared/cors.ts:153 declara `jsonResponse(req: Request, data: unknown, status = 200)` e :162-165 faz `...getCorsHeaders(req)`, com cors.ts:120 `const origin = req.headers.get('Origin')` — com um objeto comum no lugar do Request, `.headers` é undefined → TypeError. O return está dentro do try (catch em :313, `return errorResponse(req, 'Internal server error', 500)` em :315), então o caminho não-streaming devolve 500 sempre. AiStudio.tsx:32-34 chama com `stream: false`; AiStudio é montado em StudioPanel.tsx:116 (aba studio).

### Simulador de prompt: embed pede colunas que a tabela do FK não tem (400/42703) — a tela nunca compila

`src/services/agentPromptSimulationService.ts:80`

**Defeito.** `fetchAgentPromptContext` embeda `skill_registry:skill_id (id, name, description, category)` a partir de `agent_installed_skills`. O único FK dessa tabela aponta para `skill_registry_old` (medido no banco oficial qdlnzopxrlsoljcrcmzv), e `skill_registry_old` não tem as colunas `description` nem `category`. O PostgREST resolve o alvo pelo nome da coluna do FK (`skill_id` → skill_registry_old) e devolve 400/42703 por coluna inexistente; se resolvesse pelo nome `skill_registry` seria PGRST200, porque não existe FK entre `agent_installed_skills` e `skill_registry`. Nos dois caminhos a query falha, e o serviço faz `throw new Error(error.message)` (linha 91).

**O que o usuário vê.** Tela: Biblioteca de Skills (src/pages/SkillLibraryPage.tsx:108 renderiza <SkillPromptSimulator />). O curador escolhe qualquer agente no seletor; em vez do prompt compilado aparece só a faixa vermelha 'Não foi possível carregar o agente: ...' (SkillPromptSimulator.tsx:280-284) e as abas Prompt final / Seção de skills / Diagnóstico / Comparar nunca renderizam, porque `result` fica null. Falha em 100% das seleções, para qualquer agente.

**Evidência.** FRONT — src/services/agentPromptSimulationService.ts:78-82: `.from('agent_installed_skills').select('skill_registry:skill_id (id, name, description, category)').eq('agent_id', agentId)`; consumido em src/components/skills/SkillPromptSimulator.tsx:78-83 (`queryFn: () => fetchAgentPromptContext(agentId)`) e exibido como erro em :280-284. BANCO — pg_constraint do projeto qdlnzopxrlsoljcrcmzv: `agent_installed_skills_skill_id_fkey | agent_installed_skills | skill_registry_old | skill_id` (único FK da tabela); information_schema.columns de `skill_registry_old` filtrando ('id','name','description','category') devolve apenas `id` e `name`. Mesmo contrato em src/integrations/supabase/types.ts:618-623 (`referencedRelation: "skill_registry_old"`).

**Correção.** Ler as skills em duas consultas (ids em `agent_installed_skills`, depois `skill_registry` por `.in('id', ids)`), como já é feito em src/services/agentSkillLoadService.ts:42 — ou criar o FK `agent_installed_skills.skill_id → skill_registry(id)` por migration e só então usar embed.

**Refutador.** Confirmado nos dois lados. FRONT: src/services/agentPromptSimulationService.ts:78-82 traz literalmente `.from('agent_installed_skills').select('skill_registry:skill_id (id, name, description, category)')`, e :86-92 lança `throw new Error(skillsRes.error.message)` quando a consulta falha. BANCO (MCP Fator X V2): `select conname, confrelid::regclass from pg_constraint where conrelid='public.agent_installed_skills'::regclass and contype='f'` devolve UMA linha — `agent_installed_skills_skill_id_fkey -> skill_registry_old`; `information_schema.columns` para skill_registry_old filtrando ('id','name','description','category') devolve só `id` e `name` (skill_registry tem as quatro). Mesmo contrato no campo Relationships de types.ts:616-623 (`referencedRelation: "skill_registry_old"`). Logo: resolvendo pelo nome da coluna do FK -> skill_registry_old sem description/category (42703); resolvendo pelo alias `skill_registry` -> não existe FK (PGRST200). Os dois caminhos falham. Consumidor real conferido: SkillPromptSimulator.tsx:73-83 (`queryFn: () => fetchAgentPromptContext(agentId)`), erro exibido em :279-284 ('Não foi possível carregar o agente: ...') e `result` só existe se `context` existir (:92-93), então as abas em :293+ nunca renderizam; renderizado em src/pages/SkillLibraryPage.tsx:108. NÃO documentado: docs/qa/04-PLANO.md:18561-18600 (etapa 217) fala desse service, mas só do erro descartado em Promise.all — que já foi corrigido (hoje lança); o descasamento de FK/coluna não aparece lá nem em docs/auditoria-estado-2026-08/02-services.md:136.

### Criar versão de agente falha sempre: insert sem workspace_id/user_id que a RLS exige

`src/services/agentsService.ts:242`

**Defeito.** createAgentVersion (chamada por restoreAgentVersion, que é o que o RestoreVersionDialog confirma) insere em agent_versions sem workspace_id e sem user_id. A política de INSERT da tabela exige workspace_id dentro dos workspaces do usuário E (user_id = auth.uid() OR admin). Com as duas colunas NULL o WITH CHECK dá NULL, não true, e o insert é recusado (42501) em toda chamada. Não há default nem trigger BEFORE INSERT que preencha as colunas.

**O que o usuário vê.** Tela /versoes (AgentVersioningPage → VersionDetailPanel → RestoreVersionDialog): o usuário escolhe o que copiar, clica em 'Criar v{N}' e recebe erro de RLS; nenhuma versão é criada, nunca. O mesmo vale para qualquer gravação de nova versão do agente. Sintoma coerente com o banco: agent_versions tem 0 linhas.

**Evidência.** src/services/agentsService.ts:242-255 → `.from('agent_versions').insert({ agent_id, version, model, persona, mission, name, config, change_summary })` (sem workspace_id/user_id). Banco (MCP FATOR X V2): pg_policies agent_versions_member_insert WITH CHECK = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); pg_class.relrowsecurity = true; information_schema.columns: workspace_id e user_id '(sem default)'; pg_trigger: nenhum trigger não-interno em agent_versions. SELECT count(*) FROM agent_versions = 0.

**Correção.** Preencher workspace_id e user_id no insert (workspace atual + auth.uid(), como crmService.createContact faz com getWorkspaceId()), ou criar trigger BEFORE INSERT que os derive do agente.

**Refutador.** Confirmado abrindo os dois lados. src/services/agentsService.ts:241-253: `.from('agent_versions').insert({ agent_id, version, model, persona, mission, name, config, change_summary })` — nenhuma das 8 chaves é workspace_id ou user_id. Banco (MCP FATOR X V2): pg_policies agent_versions_member_insert WITH CHECK = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); pg_class.relrowsecurity = true; information_schema.columns: workspace_id e user_id com column_default NULL; pg_trigger: agent_versions não tem NENHUM trigger não-interno (conferi, rowCount 0). Com workspace_id NULL o WITH CHECK não é true (NULL IN (...) → NULL; conjunto vazio → false) e o insert é recusado em toda chamada. Consumidores reais: src/pages/AgentVersioningPage.tsx:364 → restoreAgentVersion → agentsService.ts:391 createAgentVersion, e src/components/agents/versioning/NewVersionDialog.tsx:106 chama direto. count(*) agent_versions = 0, coerente. Não achei o defeito documentado: docs/auditoria-estado-2026-08/05-ui-agentes.md:26 registra só o sintoma (tabela com 0 linhas), não a causa.

### Criar fork falha sempre: insert sem workspace_id que a RLS exige

`src/services/replayForkService.ts:67`

**Defeito.** `replayForkService.create` grava `workspace_id: input.workspace_id ?? null` e a página nunca passa `workspace_id`. A policy de INSERT de `replay_forks` tem WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(...)))`: com `workspace_id` nulo o primeiro operando é NULL, o AND nunca é verdadeiro e o insert é recusado (42501) em toda chamada, para qualquer usuário, inclusive admin.

**O que o usuário vê.** Tela Replay & Fork: o usuário escolhe um step, clica em Fork, preenche o nome e recebe sempre "Falha ao criar fork" (`src/pages/ReplayForkPage.tsx:189-191`). O painel do lote (`ForkHistoryPanel`) fica permanentemente em "Nenhum fork ainda". A tabela `replay_forks` tem 0 linhas em produção, coerente com insert que nunca passou.

**Evidência.** Front: src/services/replayForkService.ts:67 `workspace_id: input.workspace_id ?? null`; src/pages/ReplayForkPage.tsx:179-188 chama `replayForkService.create({...})` sem `workspace_id` (grep por `workspace_id` em ReplayForkPage.tsx não retorna nenhuma ocorrência). Banco: policy `replay_forks_member_insert`, with_check `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `select count(*) from public.replay_forks` → 0.

**Correção.** Passar o `workspace_id` ativo (`useWorkspaceId`) de ReplayForkPage para `create` e exigi-lo no tipo `CreateForkInput` em vez de aceitar `null`.

**Refutador.** Conferi os dois lados. Front: src/services/replayForkService.ts:68 `workspace_id: input.workspace_id ?? null`; src/pages/ReplayForkPage.tsx:179-188 chama create() sem workspace_id (grep 'workspace' no arquivo inteiro: zero ocorrências) e :190 `toast.error('Falha ao criar fork')`. Banco: policy replay_forks_member_insert, with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; RLS ligada (relrowsecurity=true); replay_forks.workspace_id sem column_default e a tabela não tem nenhum trigger (pg_trigger não-interno = vazio). Com workspace_id NULL o primeiro operando é NULL (ou FALSE se o conjunto vier vazio) e o AND nunca é verdadeiro — recusado para qualquer usuário, admin e owner inclusive. Coerente com select count(*) from replay_forks = 0.

### Instalar skill em agente falha sempre: insert sem workspace_id/user_id barrado pela RLS

`src/services/skillsRegistryService.ts:152`

**Defeito.** bulkInstallSkills faz upsert em agent_installed_skills apenas com { agent_id, skill_id }. A política de INSERT exige workspace_id nos workspaces do usuário E (user_id = auth.uid() OR admin); as duas colunas não têm default nem trigger BEFORE INSERT. Todo insert é recusado pela RLS.

**O que o usuário vê.** Painel 'Instalar em um agente' (SkillLibraryInstallPanel): escolhe o agente, marca skills, clica em 'Instalar selecionadas' e cai sempre no onError com toast vermelho 'Falha ao instalar skills'. Nenhuma skill é instalada. Banco: agent_installed_skills tem 0 linhas.

**Evidência.** src/services/skillsRegistryService.ts:152-157 → `const rows = requested.map((skill_id) => ({ agent_id: agentId, skill_id }));` + `.upsert(rows, { onConflict: 'agent_id,skill_id', ignoreDuplicates: true })`. Chamador: src/components/skills/SkillLibraryInstallPanel.tsx:115 `mutationFn: () => bulkInstallSkills(agentId, selected)`. Banco: pg_policies agent_installed_skills_member_insert WITH CHECK = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); colunas workspace_id/user_id '(sem default)'; único trigger é BEFORE UPDATE (increment_agent_installed_skills_version).

**Correção.** Incluir workspace_id (do agente/workspace corrente) e user_id = auth.uid() nas linhas do upsert, ou trigger BEFORE INSERT que os copie de agents.

**Refutador.** Confirmado. src/services/skillsRegistryService.ts:152-156: `const rows = requested.map((skill_id) => ({ agent_id: agentId, skill_id }))` + `.upsert(rows, { onConflict: 'agent_id,skill_id', ignoreDuplicates: true })` — só duas colunas. Banco: agent_installed_skills_member_insert WITH CHECK = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); relrowsecurity = true; workspace_id e user_id sem default; único trigger não-interno é `increment_agent_installed_skills_version BEFORE UPDATE` (pg_get_triggerdef), nada em BEFORE INSERT. Consumidor conferido: src/components/skills/SkillLibraryInstallPanel.tsx:114-115 (`mutationFn: () => bulkInstallSkills(agentId, selected)`) e :145-146 onError com toast 'Falha ao instalar skills'; painel montado em src/pages/SkillLibraryPage.tsx:117. count(*) agent_installed_skills = 0.

## P1 — alto

### Criar experimento A/B é impossível para agente aberto do banco: workspace_id não volta na carga

`src/components/agent-builder/modules/ExperimentsModule.tsx:44`

**Defeito.** O módulo lê o workspace do agente em memória (`agent.workspace_id`), mas `dbRowToAgent` — usado por `loadAgentFromDB` para abrir qualquer agente salvo — não lê `workspace_id` da linha (o campo é destruturado para fora em `agentToDbRow` e não entra em `config`). Só depois de um save na mesma sessão o store preenche `agent.workspace_id` (agentBuilderStore.ts:273). Então, em toda sessão que abre um agente existente, `workspaceId` é `undefined` e o diálogo aborta com erro.

**O que o usuário vê.** Tela AgentBuilder (src/pages/AgentBuilder.tsx), aba Experimentos A/B. O usuário abre um agente já salvo pela lista, clica 'Novo experimento', preenche nome e variante B, clica 'Criar experimento' → toast vermelho 'Workspace não encontrado' e nada é gravado. Repete quantas vezes quiser: só funciona se, na mesma sessão, ele tiver salvado o agente antes.

**Evidência.** ExperimentsModule.tsx:44 `const workspaceId = (agent as unknown as { workspace_id?: string }).workspace_id;` · ExperimentsModule.tsx:391-394 `if (!workspaceId) { toast.error('Workspace não encontrado'); return; }` · outro lado: src/stores/agentBuilderHelpers.ts:24-41 `dbRowToAgent` (retorna id/name/mission/.../tags, sem `workspace_id`) e :6 `const { id, created_at: _ca, updated_at: _ua, workspace_id, ...rest }` (workspace_id fica fora de `config`) · comentário do próprio repo em src/stores/agentBuilderStore.ts:176 'E `dbRowToAgent` nao le `workspace_id` do banco'

**Correção.** Resolver o inquilino com `getWorkspaceId()` no módulo (como fazem os demais chamadores) em vez de depender de `agent.workspace_id`, ou passar a mapear `workspace_id: row.workspace_id` em `dbRowToAgent`.

**Refutador.** Conferi os dois lados. src/stores/agentBuilderHelpers.ts:24-42 `dbRowToAgent` devolve id/name/mission/persona/model/avatar_emoji/reasoning/status/version/tags/created_at/updated_at — nenhum `workspace_id`; e :6 `const { id, created_at: _ca, updated_at: _ua, workspace_id, ...rest }` tira o campo de `config`, então nem pelo spread `...config` ele volta. src/stores/agentBuilderStore.ts:142 `const agent = dbRowToAgent(data)` é o caminho de `loadAgentFromDB`; o único ponto que preenche o campo em memória é :273 `set((s) => ({ agent: { ...s.agent, id: data.id, workspace_id: data.workspace_id } }))`, no ramo de INSERT — no ramo de UPDATE a coluna é removida de propósito (:236). ExperimentsModule.tsx:44 lê `(agent as ...).workspace_id` e :391-394 aborta com `toast.error('Workspace não encontrado')`. O próprio repo documenta a causa em agentBuilderStore.ts:176. Grep em src/pages/AgentBuilder.tsx: nenhuma outra escrita de `workspace_id`. Cenário alcançável pela UI (abrir agente salvo pela lista). Mantenho alto: trava o fluxo inteiro de criação.

### Criar teste A/B grava sem workspace_id/user_id: a RLS recusa sempre e o toast é verde

`src/components/agent-builder/modules/ObservabilityModule.tsx:431`

**Defeito.** O insert em `prompt_ab_tests` manda só agent_id, name, variantes, traffic_split, status e started_at. A policy de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com workspace_id NULL o WITH CHECK dá NULL (nunca true) e o insert é recusado em 100% das vezes. O retorno não é checado (`await fromTable(...).insert(...)` sem ler `error`, e supabase-js não lança sem `throwOnError`), então a função segue para o toast de sucesso.

**O que o usuário vê.** Agent Builder → aba Traces & Observabilidade (src/pages/AgentBuilder.tsx:132) → liga 'A/B Testing' → preenche nome → Criar. Aparece 'Teste A/B criado!' em verde, o formulário limpa, a lista recarrega vazia e nenhum teste existe no banco. Não há tabela/trigger que preencha workspace_id ou user_id (pg_trigger em prompt_ab_tests: nenhum).

**Evidência.** ObservabilityModule.tsx:431-440 `await fromTable('prompt_ab_tests').insert({ agent_id: agentId, name: ..., traffic_split: ..., status: 'running', started_at: ... });` seguido de 440 `toast.success('Teste A/B criado!')`. Banco (pg_policies, prompt_ab_tests_member_insert, WITH CHECK): `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_class.relrowsecurity = true.

**Correção.** Mandar `workspace_id` (do useWorkspaceId) e `user_id` (auth.uid()) no payload e checar `error` antes do toast, com `.select().single()` ou leitura explícita de `{ error }`.

**Refutador.** Conferi os dois lados. ObservabilityModule.tsx:431-442: insert manda agent_id, name, variant_a/b_prompt_id, traffic_split, status, started_at — sem workspace_id nem user_id — e o retorno não é lido (sem .select(), supabase-js não lança, então o catch de 443 nunca vê o erro e cai no toast.success de 440). Banco: pg_policies prompt_ab_tests_member_insert WITH CHECK ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))), pg_class.relrowsecurity = true. Confirmei também que não há defesa noutro ponto: information_schema.columns não dá default para workspace_id/user_id em prompt_ab_tests e pg_trigger não tem nenhum trigger não-interno na tabela. Prova empírica: select count(*) from prompt_ab_tests = 0, e o grep mostra que este componente é o ÚNICO escritor da tabela no repo — nunca gravou nada.

### Versionamento de prompt: 'Nova versão salva!' mesmo quando nada foi gravado

`src/components/agent-builder/modules/PromptModule.tsx:197`

**Defeito.** `handleSaveVersion` faz `await savePromptVersion(...)` e dispara `toast.success('Nova versão salva!')` sem olhar resultado — e a action não tem resultado para olhar: `savePromptVersion` é `Promise<void>`, sai no início com `if (!user || !agent.id) return;` (agente ainda não salvo não tem `id`: DEFAULT_AGENT não define o campo) e, quando chega a inserir, aplica o retorno só em `if (!error && data)`, sem ramo de erro. O mesmo vale para os botões Ativar e Rollback, que anunciam sucesso sobre updates cujos erros são descartados.

**O que o usuário vê.** Tela: Agent Builder, aba Prompt. Em agente novo (ainda não salvo) o usuário escreve o system prompt, clica 'Salvar Versão', recebe o toast verde e o campo de resumo é limpo — mas a lista 'Versionamento de Prompt' continua com 0 versões e nada foi para `prompt_versions`. Com RLS barrando o insert/update o efeito é idêntico. O mesmo ocorre ao clicar Ativar ('Versão vX ativada') e Rollback ('Rollback concluído!') com o update bloqueado: a lista muda na tela por `set(...)` local e volta ao estado antigo no próximo `loadPromptVersions`.

**Evidência.** FRONT — PromptModule.tsx:192-200: `await savePromptVersion(versionSummary || 'Atualização de prompt'); setVersionSummary(''); toast.success('Nova versão salva!');`; :304-307 `activatePromptVersion(pv.id); toast.success(...)`; :322-325 `rollbackToVersion(pv.id); toast.success('Rollback concluído! ...')`. STORE — src/stores/agentBuilderStore.ts:449 `if (!user || !agent.id) return;`; :475 `if (!error && data) {` (sem else, erro descartado); :520-524 (activate) e :550-553 (rollback) fazem `.update(...)` sem ler `error`. Tipo da action em :52 `savePromptVersion: (summary: string) => Promise<void>`. DEFAULT_AGENT sem `id`: src/data/agentBuilderData.ts:25-37.

**Correção.** Fazer as três actions devolverem o erro (ou lançá-lo) e só então emitir o toast; bloquear o botão com mensagem explícita quando `agent.id` não existe ('salve o agente antes de versionar o prompt').

**Refutador.** Conferido linha a linha. src/components/agent-builder/modules/PromptModule.tsx:192-200: `await savePromptVersion(versionSummary || 'Atualização de prompt'); setVersionSummary(''); toast.success('Nova versão salva!');` — sem olhar resultado (a action é `Promise<void>`, tipada em src/stores/agentBuilderStore.ts:52). STORE: agentBuilderStore.ts:449 `if (!user || !agent.id) return;` (saída silenciosa) e :475 `if (!error && data) {` sem ramo else — erro de RLS descartado. Ativar/Rollback idem: PromptModule.tsx:303-307 (`activatePromptVersion(pv.id); toast.success(...)` sem await) e :316-328 (`rollbackToVersion(pv.id); toast.success('Rollback concluído! ...')`); no store, activatePromptVersion (:513-527) e rollbackToVersion (:530+) fazem `.update(...)` sem ler `error` e já atualizam a lista por `set(...)` local. Cenário acessível: DEFAULT_AGENT não define `id` (src/data/agentBuilderData.ts:25-44) e src/pages/AgentBuilder.tsx:163-170 chama `resetAgent()` quando não há `:id` na rota, sem travar nenhuma aba — a aba Prompt (AgentBuilder.tsx:125) abre normalmente em agente novo. NÃO documentado: docs/auditoria-estado-2026-08/05-ui-agentes.md:57 classifica a aba como IMPLEMENTADO_TOTAL.

### Geração Mágica trava o botão para sempre quando a ideia tem espaço duplo ou inicial

`src/components/agents/CreateAgentWizard.tsx:223`

**Defeito.** `magicIdea.split(' ')` sobre texto com espaço inicial ou duplo produz string vazia, e `w[0].toUpperCase()` lança TypeError. O throw acontece dentro da async `handleMagicCreate`, depois do `setIsGeneratingMagic(true)` e antes do `setIsGeneratingMagic(false)` da linha 256 — não há try/catch, então o estado de carregamento nunca é desfeito.

**O que o usuário vê.** Tela: Agentes > Criação de Agente > card 'Geração Mágica'. O usuário digita ' agente de suporte' (espaço antes) ou 'agente  de suporte' (dois espaços) e clica na varinha: o botão vira spinner e fica girando e desabilitado indefinidamente. Só sai recarregando a página. Verificado em node: TypeError 'Cannot read properties of undefined (reading toUpperCase)'.

**Evidência.** CreateAgentWizard.tsx:219-224 `magicIdea.split(' ').slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1))` · :166 `if (!magicIdea.trim()) return;` (valida só vazio, usa `magicIdea` cru depois) · :170-171 `setIsGeneratingMagic(true)` ... :256 `setIsGeneratingMagic(false)` sem try/finally

**Correção.** `magicIdea.trim().split(/\s+/).filter(Boolean)` e envolver o corpo em try/finally com `setIsGeneratingMagic(false)`.

**Refutador.** Confirmado nas linhas citadas e reproduzido: CreateAgentWizard.tsx:219-224 `magicIdea.split(' ').slice(0,3).map((w) => w[0].toUpperCase() + w.slice(1))`; :166 valida só `!magicIdea.trim()`; :170 `setIsGeneratingMagic(true)` e :256 `setIsGeneratingMagic(false)` sem try/finally; o campo é um `<Input>` cru em :327-330 (`onChange={(e) => setMagicIdea(e.target.value)}`), sem trim, então a UI permite espaço inicial/duplo; :332 `disabled={isGeneratingMagic}`. `node -e` com ' agente de suporte' devolve TypeError: Cannot read properties of undefined (reading 'toUpperCase'). Não é mutation, então o onError global de mutations (App.tsx:181-185) não cobre; o rejeito fica não tratado e o spinner só sai recarregando a página.

### "Vínculo removido" em verde sem remover nada (update sem checar linhas afetadas)

`src/components/agents/TemplateLinkedSkillsPanel.tsx:141`

**Defeito.** removeTemplateSkillLink faz UPDATE ... .eq().eq().is() sem `.select()` nem count. Update barrado pela RLS (USING exige `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`; com workspace_id/user_id nulos nas linhas, nenhum casa) devolve 0 linhas e error null, então a mutation "sucede".

**O que o usuário vê.** Galeria/wizard de templates: o usuário clica no X de um vínculo, vê "Vínculo removido", o invalidate refaz a consulta e a skill continua lá. O cabeçalho do próprio arquivo promete o contrário ("usuários sem privilégio recebem erro e vêem um toast explicativo") — eles recebem sucesso.

**Evidência.** TemplateLinkedSkillsPanel.tsx:137-141 `mutationFn: (skillId) => removeTemplateSkillLink(template.id, skillId)` → `onSuccess: ... toast.success('Vínculo removido')` · templateSkillLinkService.ts:265-275 `.update({ deleted_at: ... }).eq('template_id', ...).eq('skill_id', ...).is('deleted_at', null); if (error) throw` — sem select/count · banco: política `template_skill_links_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** Pedir as linhas de volta (`.select('id')`) e lançar erro quando vier vazio, como o próprio arquivo já argumenta no comentário de removeTemplateSkillLink sobre ids vazios.

**Refutador.** templateSkillLinkService.ts:265-275 faz `.update({deleted_at}).eq().eq().is()` e só checa `error` — sem `.select()` nem count; TemplateLinkedSkillsPanel.tsx:137-142 dá `toast.success('Vínculo removido')` no onSuccess. Corrijo o mecanismo: não depende de RLS para ser alcançável. O botão X (:217-229) aparece para TODO item de `linked`, inclusive os calculados localmente por `linkSkillsToTemplate` (:93-101, `origin:'auto'`) que não existem na tabela — e a tabela está vazia (count = 0 no banco). Então hoje qualquer clique no X casa 0 linhas, devolve error null e a UI diz "removido" com a skill ainda na lista. A política que o achado cita existe mesmo (`template_skill_links_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`).

### "Vincular" skill ao template falha sempre: insert sem workspace_id/user_id é negado pela RLS

`src/components/agents/TemplateLinkedSkillsPanel.tsx:257`

**Defeito.** addManualTemplateSkillLink faz upsert em template_skill_links sem workspace_id e sem user_id. A política de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`; com workspace_id NULL a comparação é NULL (nunca verdadeira). Não há default de coluna nem trigger que preencha esses campos — o único BEFORE INSERT (template_skill_links_set_actor) só preenche created_by/updated_by.

**O que o usuário vê.** Galeria/wizard de templates (src/pages/AgentTemplatesPage.tsx): o admin escolhe uma skill em "Adicionar skill manualmente…", clica em Vincular e recebe sempre "Não foi possível vincular — apenas administradores podem curar vínculos", mesmo sendo admin do workspace. A curadoria manual é inoperante para qualquer perfil.

**Evidência.** TemplateLinkedSkillsPanel.tsx:257 `onClick={() => addLink.mutate(pendingSkillId)}` · src/services/templateSkillLinkService.ts:223-239 upsert com `{ template_id, skill_id, score, reason, is_strong_match, department_match, matched_keywords, origin, deleted_at, deleted_by }` — sem workspace_id/user_id · banco (medido 26/12/2026): política `template_skill_links_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema: workspace_id e user_id sem default; único trigger BEFORE INSERT = template_skill_links_set_actor, que só escreve created_by/updated_by.

**Correção.** Incluir `workspace_id` (do workspace ativo) e `user_id: auth.uid()` no upsert de addManualTemplateSkillLink, como crmService.createCompany já faz com workspace_id.

**Refutador.** Conferi o outro lado no banco (MCP Fator X V2, qdlnzopxrlsoljcrcmzv): `template_skill_links_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`, `relrowsecurity = true`; `workspace_id` e `user_id` são nullable e sem default; o único BEFORE INSERT é `trg_template_skill_links_actor` → `template_skill_links_set_actor()`, cujo corpo só escreve `created_by`/`updated_by`. Com workspace_id NULL o primeiro conjunto nunca é TRUE, logo nem admin passa. O upsert em templateSkillLinkService.ts:223-239 não manda workspace_id nem user_id. Reachable: AgentTemplatesPage.tsx:490-494 monta o painel com `allowCuration` no default (true), sem gate de role; TemplateLinkedSkillsPanel.tsx:252-265 é o botão Vincular. Evidência de que nunca entrou nada: `select count(*) from template_skill_links` = 0.

### Editor de alerta oferece agregações que o CHECK do banco recusa (p99 e rate)

`src/components/agents/alerts/AlertRuleEditor.tsx:176`

**Defeito.** O select de Agregação lista `metricCfg.allowedAggs`, que inclui `p99` (latency_ms) e `rate` (tool_failure_rate e error_rate — a única agregação permitida nessas métricas). A constraint `alert_rules_aggregation_check` só aceita avg, sum, max, min, p95, count. Toda gravação com essas opções viola o CHECK (23514) e nenhuma regra desse tipo chega a existir.

**O que o usuário vê.** Página de alertas do agente → Nova regra → métrica 'Taxa de falha de tools' ou 'Taxa de erro geral' (agregação fixa em 'rate'), ou 'Latência' com p99 → Criar regra: erro 'Não foi possível salvar a regra' em toda tentativa. O mesmo vale para o template 'Tool failure rate crítico' (alertRulesService.ts:218-222), que nunca pode ser aplicado.

**Evidência.** AlertRuleEditor.tsx:176 `{metricCfg.allowedAggs.map((a) => (<SelectItem key={a} value={a}>{a}</SelectItem>))}`; alertMetrics.ts:26-32 `allowedAggs: ['avg','p95','p99','max']` (latency_ms), `defaultAgg: 'rate', allowedAggs: ['rate']` (tool_failure_rate e error_rate). Banco (pg_constraint, alert_rules): `alert_rules_aggregation_check CHECK ((aggregation = ANY (ARRAY['avg','sum','max','min','p95','count'])))`. Erro chega ao usuário em src/pages/AgentAlertsPage.tsx:119 `toast.error('Não foi possível salvar a regra', ...)`.

**Correção.** Alinhar os dois lados: incluir 'p99' e 'rate' no CHECK por migration, ou remover essas agregações do catálogo (e com elas as métricas que só funcionam com 'rate').

**Refutador.** Contrato conferido nos dois lados. Front: AlertRuleEditor.tsx:176 popula o select com metricCfg.allowedAggs; alertMetrics.ts:26 traz allowedAggs ['avg','p95','p99','max'] para latency_ms e :29/:32 defaultAgg 'rate' com allowedAggs ['rate'] para tool_failure_rate e error_rate (ou seja, essas duas métricas SÓ têm agregação proibida). Banco (pg_constraint): alert_rules_aggregation_check CHECK ((aggregation = ANY (ARRAY['avg','sum','max','min','p95','count']))) — sem p99 e sem rate. O valor chega mesmo ao banco: alertRulesService.toRow inclui aggregation e upsert (:149-157) faz `if (error) throw error`, que vira o toast.error de AgentAlertsPage.tsx:119. O template 'Tool failure rate crítico' (alertRulesService.ts:205-209, aggregation 'rate') é, de fato, inaplicável.

### Tendencia de latencia compara SOMA de medias diarias e imprime a soma como "ms"

`src/components/agents/detail/AgentRichMetrics.tsx:70`

**Defeito.** compareWindows soma o valor escolhido na janela (`reduce((s,d) => s + pick(d), 0)`). Para requests e custo somar faz sentido; para avgLatency nao. Pior: buildDailySeries preenche dia sem trafego com avgLatency 0, entao dia parado derruba a soma da janela. O banner ainda formata current/previous com `${Math.round(v)}ms`, ou seja, exibe a soma de 7 medias diarias como se fosse latencia media.

**O que o usuário vê.** Tela /agents/:id (AgentDetailPage), banner "Tendencia: ultimos 7 dias vs 7 dias anteriores" e card "Latencia p95". Agente que rodou nos 7 dias anteriores (700ms/dia) e so em 1 dos ultimos 7 (800ms): soma anterior 4900, atual 800 -> o banner mostra em verde "Latencia media caiu -83.7% (4900ms -> 800ms) - positivo", quando a latencia na verdade PIOROU de 700ms para 800ms. O dono le melhora de 83% onde houve piora.

**Evidência.** AgentRichMetrics.tsx:70 `const latCmp = compareWindows(daily, (d) => d.avgLatency, { inverted: true });` | AgentRichMetrics.tsx:101 `{ key: 'latency', label: 'Latencia media', cmp: totals.latCmp, format: (v) => `${Math.round(v)}ms`, priority: 2 }` | agentMetricsHelpers.ts:175-176 `const current = last.reduce((s, d) => s + pick(d), 0); const previous = prev.reduce((s, d) => s + pick(d), 0);` | agentMetricsHelpers.ts:44 `avgLatency: Number(row?.avg_latency_ms ?? 0),` (dia sem registro vira 0) | TrendInsightsBanner.tsx:71 `({i.format(cmp.previous)} -> {i.format(cmp.current)})`

**Correção.** Para avgLatency usar media ponderada por requests (sum(avgLatency*requests)/sum(requests)) e ignorar dias com requests=0, em vez de somar as medias diarias.

**Refutador.** Confirmado, com uma correcao de linha: o reduce esta em agentMetricsHelpers.ts:178-179 (`const current = last.reduce((s, d) => s + pick(d), 0); const previous = prev.reduce(...)`), nao 175-176. O resto bate: src/components/agents/detail/agentMetricsHelpers.ts e o arquivo (fica em src/components/agents/detail/, nao em src/utils). AgentRichMetrics.tsx:70 passa `(d) => d.avgLatency` com `{ inverted: true }` e o proprio comentario da linha 69 diz "media da janela de avgLatency" — mas compareWindows soma. Dia sem trafego entra como zero: agentMetricsHelpers.ts:44 `avgLatency: Number(row?.avg_latency_ms ?? 0)` dentro do loop que preenche todos os dias (linhas 33-46). A formatacao como ms e a impressao do par confirmam-se em AgentRichMetrics.tsx:101 (`format: (v) => ${Math.round(v)}ms`) e TrendInsightsBanner.tsx:71 `({i.format(cmp.previous)} → {i.format(cmp.current)})`. Coluna existe no banco: agent_usage.avg_latency_ms integer. Ressalva de impacto, nao de validade: agent_usage tem 0 linhas hoje (contei no banco), entao ninguem ve o numero errado ainda.

### Calculadora de custos abre com provider inexistente e o botao Calcular nao faz nada

`src/components/billing/CostCalculatorPanel.tsx:40`

**Defeito.** O estado inicial e `provider = 'openai'`, mas os providers sao derivados de `model_pattern.split('/')[0]` e nenhum pattern do banco tem '/' — os valores reais sao 'gpt-4o', 'claude-opus-4', 'deepseek-r1' etc. O efeito de correcao (linhas 58-62) so roda `if (!provider)`, e provider nunca e vazio, entao nunca corrige. Resultado: `modelsForProvider` fica vazio, o select de Modelo fica em branco e `handleCalculate` sai no `if (!m) return` sem nenhum aviso.

**O que o usuário vê.** Tela: /billing (src/pages/BillingPage.tsx:238). O usuario abre a aba, ve os selects Provider e Modelo em branco, digita os tokens, clica em "Calcular" e nada acontece — sem erro, sem toast, sem resultado. So funciona depois que ele descobre sozinho que precisa escolher um provider na lista.

**Evidência.** Front: CostCalculatorPanel.tsx:40 `const [provider, setProvider] = useState('openai');`; :58-62 `if (providers.length > 0 && !provider) setProvider(providers[0]);`; :67-68 `const m = model || modelsForProvider[0]?.model || ''; if (!m) return;`. Derivacao do provider: src/services/costCalculatorService.ts:70 `provider: (p.model_pattern ?? '').split('/')[0] || 'auto'`. Seeds sem '/': supabase/migrations/20260401200000_implement_all_features.sql:118-124 ('claude-opus-4','gpt-4o','gemini-2.5-pro',...) e 20260404200000_huggingface_integration.sql:8-13.

**Correção.** Iniciar `provider` como string vazia e deixar o efeito 58-62 escolher `providers[0]` quando os precos carregarem; e trocar o `if (!m) return` por um aviso ao usuario quando nao houver modelo.

**Refutador.** Conferi as tres linhas: CostCalculatorPanel.tsx:40 `useState('openai')`, :59 `if (providers.length > 0 && !provider)` — provider nunca e vazio, o efeito nunca corrige — e :67-68 `const m = model || modelsForProvider[0]?.model || ''; if (!m) return;` (retorno silencioso, e o catch de :72-74 e `/* ignore */`). O outro lado bate: costCalculatorService.ts:70 deriva `provider` de `model_pattern.split('/')[0]` e nenhum seed tem '/' (20260401200000_implement_all_features.sql:118-125 e 20260404200000_huggingface_integration.sql:8-13), entao 'openai' nunca casa com nenhum provider. Montado de verdade: BillingPage.tsx:49 e :238. Nao esta em docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md (grep por CostCalculatorPanel = vazio). Ressalva ao cenario: hoje `model_pricing` tem 0 linhas (medido), entao os selects ja aparecem vazios por falta de dado e o cabecalho mostra '0 modelos · 0 providers'; o defeito do estado inicial e o que mantem a tela quebrada mesmo depois de popular a tabela.

### Adicionar passo de cadência insere sem user_id — insert barrado pela RLS para membro não-admin

`src/components/crm/CadenceStepsEditor.tsx:64`

**Defeito.** `upsertCadenceStep` monta o payload com workspace_id/cadence_id/position/channel/delay_hours/subject/body e nenhum `user_id`. A política `crm_cadence_steps_member_insert` exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)`; sem default nem trigger de insert na coluna, o insert só passa para owner/admin.

**O que o usuário vê.** CRM → painel de cadências (src/components/crm/CadencesPanel.tsx) → editor de passos: o colaborador escreve a mensagem e clica em "Adicionar passo"; toast destrutivo "Falha ao adicionar passo" em toda tentativa, e a cadência fica sem passos — que, pelo próprio texto da tela (linha 132), "nunca envia nada".

**Evidência.** CadenceStepsEditor.tsx:64-72 `await upsertCadenceStep(cadenceId, { position, channel, delay_hours, subject, body })`; src/services/crmCadenceService.ts:154-169 payload sem `user_id`. Outro lado: política `crm_cadence_steps_member_insert` com `with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `crm_cadence_steps.user_id` default NULL; triggers da tabela: só `trg_crm_cadence_steps_updated_at` BEFORE UPDATE.

**Correção.** Incluir `user_id` do usuário autenticado no payload de `upsertCadenceStep` (mesma correção serve para `createCadence`, crmCadenceService.ts:114-119).

**Refutador.** Conferi os dois lados e não há registro em docs/ (grep por `upsertCadenceStep`/`crm_cadence_steps` em docs/ retorna vazio). Front: CadenceStepsEditor.tsx:64-72 chama `upsertCadenceStep(cadenceId, {position, channel, delay_hours, subject, body})`; crmCadenceService.ts:154-163 monta o payload com workspace_id/cadence_id/position/channel/delay_hours/subject/body e NENHUM `user_id`, e :167 faz `.insert(payload)` no caminho novo. Banco: `crm_cadence_steps_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `crm_cadence_steps.user_id` default NULL; único trigger `trg_crm_cadence_steps_updated_at` BEFORE UPDATE (nenhum BEFORE INSERT). Consumidor real: CadencesPanel.tsx:242 → CrmPage.tsx:333, sem AccessControl. O texto da tela que o achado cita existe (CadenceStepsEditor.tsx:132 "Uma cadência sem passos nunca envia nada"). Mesma ressalva do achado anterior: 1 membro não-admin no banco hoje.

### Criar cadência e inscrever negócios falham para quem não é admin do workspace: insert sem user_id exigido pela RLS

`src/components/crm/CadencesPanel.tsx:75`

**Defeito.** createCadence e enrollDealsByTier preenchem workspace_id mas não user_id. As policies de INSERT de crm_cadences e crm_cadence_enrollments exigem `(user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`. Com user_id NULL, só passa quem é admin do workspace; qualquer outro membro é barrado em toda tentativa.

**O que o usuário vê.** Tela: CRM → aba Cadências. Um operador comum (membro do workspace, não admin) digita o nome, escolhe a faixa e clica em "Criar": toast vermelho "Falha ao criar cadência — new row violates row-level security policy for table crm_cadences". Mesmo efeito no botão "Inscrever negócios da faixa quente" (crm_cadence_enrollments). Para o admin funciona, o que faz o bug parecer intermitente.

**Evidência.** src/components/crm/CadencesPanel.tsx:74-83 `mutationFn: () => createCadence({ name: name.trim(), trigger_tier: tier })` e :92-102 `enrollDealsByTier(id, target)`. src/services/crmCadenceService.ts:112-121 `.from('crm_cadences').insert({ workspace_id: wsId, name, description, trigger_tier })` (sem user_id); :274-282 `.map((deal) => ({ workspace_id: wsId, cadence_id: cadenceId, deal_id: deal.id, contact_id: deal.contact_id }))` + `.from('crm_cadence_enrollments').insert(rows)`. Banco (pg_policies): `crm_cadences_member_insert` e `crm_cadence_enrollments_member_insert` with_check=`((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; sem default e sem trigger BEFORE INSERT em public.crm_cadence_enrollments (só trg_..._updated_at em UPDATE).

**Correção.** Incluir `user_id` do usuário autenticado nos inserts de crm_cadences, crm_cadence_steps e crm_cadence_enrollments (ou criar trigger BEFORE INSERT que preencha user_id/workspace_id em todas as tabelas com essa policy).

**Refutador.** crmCadenceService.ts:112-121 insere em crm_cadences com workspace_id e sem user_id; :274-282 monta as linhas de crm_cadence_enrollments com workspace_id/cadence_id/deal_id/contact_id e insere sem user_id. pg_policies: `crm_cadences_member_insert` e `crm_cadence_enrollments_member_insert` exigem `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)`; sem default (pg_attrdef) e sem BEFORE INSERT (só trg_..._updated_at em UPDATE). is_workspace_admin(uid, ws) = dono do workspace OU membro com role owner/admin. Hoje há 12 linhas em workspace_members, 11 com role owner/admin — ou seja, 1 membro real já cai nesse bloqueio. Chamadas conferidas em CadencesPanel.tsx:74-83 e :92-102; painel roteado em CrmPage.tsx:333.

### CompanyDialog confirma "Empresa atualizada"/"Empresa excluída" sem a gravação ter ocorrido

`src/components/crm/CompanyDialog.tsx:101`

**Defeito.** updateCompany e softDeleteCompany executam UPDATE sem `.select()`/count: 0 linhas afetadas chega como sucesso. E createCompany nunca grava `user_id`, então as linhas criadas só são editáveis por workspace_admin (USING da política de UPDATE: `user_id = auth.uid() OR is_workspace_admin(...)`; user_id NULL nunca casa).

**O que o usuário vê.** Tela CRM (src/pages/CrmPage.tsx): um membro não-admin abre uma empresa, altera setor/porte e clica em Salvar — o diálogo fecha com "Empresa atualizada", a listagem recarrega com os dados antigos. Mesmo efeito em Excluir empresa: toast "Empresa excluída" e a empresa continua na lista.

**Evidência.** CompanyDialog.tsx:96 `await updateCompany(company.id, payload)` e :101-108 `onSuccess: toast({ title: isEdit ? 'Empresa atualizada' : 'Empresa criada' })`; :120-126 idem para softDeleteCompany · src/services/crmService.ts:508-514 `.update(asJson(patch)).eq('id', id); if (error) throw error;` (sem select) e :516-525 idem · :487 `.insert(asJson({ ...input, workspace_id: wsId }))` — sem user_id · banco: `crm_companies_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, coluna user_id sem default e sem trigger que a preencha.

**Correção.** Devolver as linhas afetadas (`.select('id').maybeSingle()`) em updateCompany/softDeleteCompany e lançar erro quando vazio; gravar `user_id` no insert de createCompany.

**Refutador.** crmService.ts:507-513 (`updateCompany`) e :516-525 (`softDeleteCompany`) fazem `.update(...).eq('id', id)` checando só `error`, sem `.select()`; `createCompany` (:481-489) insere `{...input, workspace_id: wsId}` — sem `user_id`. CompanyDialog.tsx:96 chama updateCompany e :102-105 dá toast "Empresa atualizada"; :121-124 idem para "Empresa excluída". No banco: `crm_companies_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, RLS ligada, `user_id` nullable sem default e sem trigger que preencha (só `update_crm_companies_updated_at`, BEFORE UPDATE). Tela reachable sem gate de role: src/pages/CrmPage.tsx:27,310-314,356 e rota /crm em App.tsx:645-651 sem ProtectedRoute.

### Erro ao carregar o perfil de ICP deixa a tela em esqueleto para sempre

`src/components/crm/IcpProfilePanel.tsx:88`

**Defeito.** A ordem dos early-returns torna o tratamento de erro inalcançável: quando a query falha, `isLoading` é false mas `draft` continua null, e o `if (profileQuery.isLoading || !draft)` da linha 88 devolve `<Skeleton />` antes de o bloco de erro da linha 92 ser avaliado. A mensagem "Falha ao carregar o perfil de ICP" nunca aparece.

**O que o usuário vê.** Usuário abre a tela de scoring do CRM (painel de Perfil de Cliente Ideal). A query de `ensureDefaultIcpProfile` falha (RLS, rede, ou o insert do perfil default barrado) e ele fica com um retângulo cinza animado indefinidamente — sem mensagem, sem botão de recarregar, sem o simulador de score ao lado.

**Evidência.** src/components/crm/IcpProfilePanel.tsx:88-90 `if (profileQuery.isLoading || !draft) { return <Skeleton className="h-96 w-full" />; }` seguido de :92-101 `if (profileQuery.error) { return (<Card>... Falha ao carregar o perfil de ICP ...`; o draft só é preenchido no efeito :49-51 `if (profileQuery.data) setDraft(profileQuery.data);`.

**Correção.** Inverter a ordem: checar `profileQuery.error` antes do bloco de loading/`!draft` (e idealmente separar `isLoading` de `!draft`).

**Refutador.** Confirmado: src/components/crm/IcpProfilePanel.tsx:88-90 `if (profileQuery.isLoading || !draft) return <Skeleton className="h-96 w-full" />` vem ANTES de :92-101 `if (profileQuery.error)`, e `draft` só é preenchido no efeito :49-51 a partir de profileQuery.data. Com a query em erro, isLoading=false e data=undefined → draft null → Skeleton eterno e o bloco de erro (com a mensagem real) é inalcançável. Não há ErrorBoundary nem QueryErrorState em volta: o consumidor é src/pages/CrmPage.tsx:321 (`{tab === 'icp' && <IcpProfilePanel />}`), renderização direta. O save tem onError com toast (:80-85), mas isso é outro caminho.

### Falha ao ler alertas some com o banner; o tratamento de erro da tela e codigo morto

`src/components/dashboard/DashboardAlerts.tsx:25`

**Defeito.** getUnresolvedAlerts engole o erro e devolve [] (tanto no `if (error)` quanto no catch). Como a queryFn nunca rejeita, `error` do useQuery nunca fica preenchido: o bloco QueryErrorState das linhas 25-29 nunca executa. Com alerts=[] a linha 32 retorna null e o banner inteiro desaparece.

**O que o usuário vê.** Tela / (DashboardPage). RLS negando a tabela alerts, token expirado ou rede caindo: o dashboard fica visualmente limpo, sem banner e sem aviso. O dono conclui que nao ha alerta critico aberto quando na verdade nao foi possivel ler nenhum.

**Evidência.** DashboardAlerts.tsx:11-15 `const { data: alerts = [], error, refetch} = useQuery({ queryKey: ['dashboard_alerts'], queryFn: () => getUnresolvedAlerts(5), retry: 1 });` | DashboardAlerts.tsx:25-32 `if (erroConsulta) { return <QueryErrorState .../> } if (alerts.length === 0) return null;` | src/services/dashboardService.ts:97-104 `if (error) { logger.error('Failed to fetch unresolved alerts', ...); return []; } return data ?? []; } catch { return []; }`

**Correção.** Em dashboardService.ts:97-104 lancar o erro (como fazem listCompanies/getAgentUsage) para o QueryErrorState ja presente na tela funcionar.

**Refutador.** Confirmado; so a numeracao do service muda. getUnresolvedAlerts comeca em src/services/dashboardService.ts:89; o engole-erro esta nas linhas 95-99 (`if (error) { logger.error('Failed to fetch unresolved alerts', ...); return []; }`) e o catch mudo logo abaixo (`} catch { return []; }`), nao em 97-104. O lado da tela bate exato: DashboardAlerts.tsx:11-15 (useQuery com queryFn que nunca rejeita, retry: 1), DashboardAlerts.tsx:25-29 (QueryErrorState) e DashboardAlerts.tsx:32 `if (alerts.length === 0) return null;` — com a queryFn resolvendo [], `error` fica undefined e o QueryErrorState e inalcancavel. Consumidor: src/pages/DashboardPage.tsx:521. Nenhum tratamento compensa noutro ponto: nao ha ErrorBoundary nem toast nesse caminho, o componente retorna null.

### Checklist de integridade e versão do deploy são hardcoded e aparecem como medição antes de subir para produção

`src/components/deployments/DeploymentWizard.tsx:126`

**Defeito.** O passo 2 ('Checklist de Integridade') renderiza um array literal com 'Verificação de Guardrails: Passou', 'Análise de Latência P95: < 800ms' e 'Consistência de Memória: Ok', todos em verde, sem nenhuma consulta a guardrails, traces ou memória. O passo 3 afirma que será implantada 'a versão v2.4.1', string fixa que não vem do agente (agents.version não é lido em lugar nenhum do componente).

**O que o usuário vê.** Tela /deployments: antes de confirmar uma implantação em PRODUÇÃO o usuário lê três checagens verdes e um número de versão — todos inventados. Ele aprova o deploy achando que guardrails e latência foram validados para aquele agente, e o número de versão exibido não corresponde ao que seria publicado.

**Evidência.** DeploymentWizard.tsx:126-129 `{ label: "Verificação de Guardrails", status: "Passou", icon: ShieldCheck }, { label: "Análise de Latência P95", status: "< 800ms", ... }, { label: "Consistência de Memória", status: "Ok", ... }` · DeploymentWizard.tsx:150 `implantar a versão <span ...>v2.4.1</span>` · o componente só recebe agentId/agentName nas props (linhas 10-16), não há fetch de métricas nem de version.

**Correção.** Ou remover os três cards e o número de versão, ou alimentá-los com dados reais (agents.version e as métricas de SLO já existentes em agentMetricsHelpers), mostrando estado de carregamento/indisponível quando não houver medição.

**Refutador.** Li o arquivo inteiro (184 linhas). DeploymentWizard.tsx:126-129 é array literal com `{ label: "Verificação de Guardrails", status: "Passou" }`, `"Análise de Latência P95", status: "< 800ms"`, `"Consistência de Memória", status: "Ok"`, todos pintados de nexus-emerald (:133-136); DeploymentWizard.tsx:150 `implantar a versão <span ...>v2.4.1</span>`. As props são só agentId/agentName/isOpen/onOpenChange/onDeploy (:10-16) e não há nenhum fetch, hook ou import de métrica no arquivo — confirmado por leitura integral, não por grep. Ressalva: já documentado em docs/auditoria-estado-2026-08/07-componentes-b.md:196-204 (os 3 cards verdes e a 'versão de release inventada v2.4.1'), com números de linha antigos (105-107, 128).

### "Convite enviado" sem nenhum envio; convite falha para quem ainda nao tem conta

`src/components/dialogs/InviteMemberDialog.tsx:44`

**Defeito.** O dialogo chama a RPC invite_workspace_member, que nao envia e-mail nenhum: ela busca o usuario em auth.users pelo e-mail e, se nao achar, lanca excecao. Mesmo assim a UI mostra "Convite enviado para X!". Para quem ja tem conta nada e enviado (a pessoa so ganha acesso silenciosamente); para quem nao tem conta o fluxo quebra com mensagem crua do Postgres em ingles.

**O que o usuário vê.** Tela /team (TeamPage), botao "Convidar". (a) Convidando um colaborador novo: toast vermelho "forbidden: invite requires an existing account for this e-mail" - nao ha como convidar ninguem de fora. (b) Convidando alguem que ja tem conta: toast verde "Convite enviado", mas a pessoa nao recebe e-mail algum. (c) Reconvidando um membro existente: toast com "duplicate key value violates unique constraint workspace_members_workspace_id_user_id_key".

**Evidência.** InviteMemberDialog.tsx:38-44 `await insertWorkspaceMember({...}); toast.success(`Convite enviado para ${result.data.email}!`);` | src/services/teamsService.ts:222 `.rpc('invite_workspace_member', {...})` | banco, corpo da RPC: `IF v_user_id IS NULL THEN RAISE EXCEPTION 'forbidden: invite requires an existing account for this e-mail'; END IF;` seguido apenas de `INSERT INTO public.workspace_members ...` (nenhum envio de e-mail) | banco: `workspace_members_workspace_id_user_id_key UNIQUE (workspace_id, user_id)`

**Correção.** Ou trocar o texto para "Acesso concedido a X" e barrar e-mail sem conta com mensagem em PT-BR antes de chamar a RPC, ou criar o fluxo real de convite (edge que gera link e envia e-mail) antes de prometer envio.

**Refutador.** Confirmei o corpo da RPC no banco oficial (pg_get_functiondef de public.invite_workspace_member): ela resolve o usuario em auth.users por e-mail e `IF v_user_id IS NULL THEN RAISE EXCEPTION 'forbidden: invite requires an existing account for this e-mail'`, depois so faz dois INSERT (workspace_members e workspace_member_emails). Nao ha nenhuma chamada de envio de e-mail. O caminho do cliente bate: InviteMemberDialog.tsx:38-44 (`await insertWorkspaceMember({...}); toast.success(\`Convite enviado para ${result.data.email}!\`)`) e src/services/teamsService.ts:222 `.rpc('invite_workspace_member', ...)`. Erro cru do Postgres chega ao usuario em InviteMemberDialog.tsx:49 `toast.error(e instanceof Error ? e.message : ...)`. A constraint do reconvite existe: `workspace_secrets`-style unique em workspace_members => `workspace_members_workspace_id_user_id_key UNIQUE (workspace_id, user_id)`, conferida em pg_constraint. Consumidor: src/pages/TeamPage.tsx:120.

### Insert de test case sem workspace_id/user_id: RLS barra 100% das inclusões

`src/components/evaluations/EvaluationDatasetsPanel.tsx:101`

**Defeito.** handleCreateTestCase chama createTestCase({dataset_id, input, expected_output, tags}) — não manda workspace_id nem user_id. A policy de INSERT de test_cases exige os dois, e a coluna não tem default nem trigger que os preencha: workspace_id/user_id chegam NULL, o WITH CHECK dá NULL/false e o PostgREST devolve 42501 em toda chamada. Note o contraste no mesmo arquivo: a criação de dataset (linha 77-81) manda workspace_id.

**O que o usuário vê.** Tela Evaluations (src/pages/EvaluationsPage.tsx:73, aba Datasets): usuário seleciona um dataset, clica em 'Adicionar', preenche Input e confirma. Sempre volta toast de erro de permissão e nenhum caso é gravado — a lista de Test Cases continua vazia, então avaliação nenhuma pode ser montada por essa tela.

**Evidência.** Front: EvaluationDatasetsPanel.tsx:101-106 `await createTestCase({ dataset_id: selectedDatasetId, input: caseInput.trim(), expected_output: ..., tags: ... })`; service src/services/evaluationsService.ts:144 `supabaseExternal.from('test_cases').insert(tc)` (insere exatamente esse objeto). Banco (qdlnzopxrlsoljcrcmzv, pg_policies): policy `test_cases_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_attrdef: test_cases.workspace_id e test_cases.user_id sem default; pg_trigger: nenhum trigger em test_cases; `select count(*) from test_cases` = 0.

**Correção.** Passar workspace_id (getWorkspaceId(), já importado no arquivo) e user_id (auth.uid da sessão) no createTestCase — ou preencher os dois no próprio evaluationsService.createTestCase, como já é feito para dataset.

**Refutador.** Confirmei os dois lados. EvaluationDatasetsPanel.tsx:101-106 chama createTestCase({dataset_id,input,expected_output,tags}) e evaluationsService.ts:137-144 insere exatamente esse objeto em test_cases. Banco: pg_policies test_cases_member_insert WITH CHECK ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); pg_class.relrowsecurity=true; information_schema: workspace_id e user_id nullable e column_default NULL; zero triggers de usuário em test_cases (pg_trigger); count(*) test_cases = 0. Com workspace_id NULL o primeiro AND vira NULL e falha até para o owner. JÁ DOCUMENTADO: docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:41 e :214-226 (o refutador de lá confirmou o mesmo). Rebaixei de crítico para alto: é uma tela que nunca gravou (0 linhas), não perda de operação em produção.

### RAGAS escolhe o workspace por um SELECT que a RLS só libera para o dono — membro comum nunca consegue rodar

`src/components/evaluations/RAGASMetricsPanel.tsx:93`

**Defeito.** O painel resolve o workspace com `supabase.from('workspaces').select('id')` e usa `workspaces[0]?.id`. A policy de workspaces no banco é `workspaces_all` com USING `(owner_id = auth.uid())` — quem é membro (workspace_members) mas não dono recebe zero linhas, e o fluxo cai em toast.error('Workspace não encontrado') em toda tentativa. Para quem é dono de mais de um workspace, o SELECT não tem filtro nem order: pega um arbitrário e ignora o workspace ativo escolhido pelo usuário, então a avaliação é executada e gravada no workspace errado. O caminho canônico do repo é getWorkspaceId()/useWorkspaceId(), que lê via workspace_members e respeita o workspace ativo guardado.

**O que o usuário vê.** Em Avaliações (src/pages/EvaluationsPage.tsx) o usuário seleciona o agente, cola as perguntas e clica 'Executar RAGAS'. Se ele é membro convidado do workspace, recebe sempre 'Workspace não encontrado' e o botão nunca funciona. Se é dono de dois workspaces, o RAGAS roda contra um deles ao acaso — o score aparece atribuído ao workspace errado.

**Evidência.** src/components/evaluations/RAGASMetricsPanel.tsx:93 `const { data } = await supabase.from('workspaces').select('id');` · :103-107 `const wsId = workspaces[0]?.id; if (!wsId) { toast.error('Workspace não encontrado'); return; }` · :120 `await runRAGASEvaluation(wsId, agentId, testCases)` → src/services/evalEngineService.ts:31 `body: { workspace_id: workspaceId, ... }` · banco (MCP Fator X V2), pg_policy de public.workspaces: polname `workspaces_all`, polcmd `*`, USING `(owner_id = ( SELECT auth.uid() AS uid))` · contraste: src/lib/agentService.ts:50-53 `.from('workspace_members').select('workspace_id, workspaces(id, name)').eq('user_id', user.id)` e :72-84 getWorkspaceId() respeitando o workspace armazenado

**Correção.** Trocar a consulta solta por `useWorkspaceId()` / `getWorkspaceId()` (mesma resolução do resto do app, via workspace_members e workspace ativo).

**Refutador.** CONFIRMADO, conferi os dois lados. Código: src/components/evaluations/RAGASMetricsPanel.tsx:93 `const { data } = await supabase.from('workspaces').select('id');` (sem eq, sem order, sem filtro) e :103-107 `const wsId = workspaces[0]?.id; if (!wsId) { toast.error('Workspace não encontrado'); return; }`, com :120 `runRAGASEvaluation(wsId, agentId, testCases)` → src/services/evalEngineService.ts:31 `body: { workspace_id: workspaceId, ... }`. Banco (MCP FATOR X V2, db_list_policies public.workspaces): única policy de leitura é `workspaces_all`, cmd ALL, role authenticated, USING `(owner_id = ( SELECT auth.uid() AS uid))` — membro não-dono recebe 0 linhas. Os dois cenários existem nos dados reais: `select count(*) from workspaces`=12, `workspace_members`=12, membros que não são donos do próprio workspace=1, donos distintos=11 (logo ao menos um dono tem 2 workspaces, e para ele workspaces[0] é arbitrário). A segunda via não é barrada pela edge: supabase/functions/eval-engine-v2/index.ts:261-290 só confere pertencimento via get_user_workspace_ids, e o dono pertence aos dois — então a avaliação é gravada mesmo, no workspace errado. O caminho canônico citado existe: src/lib/agentService.ts:42-63 (listUserWorkspaces via workspace_members) e :71-84 (getWorkspaceId respeitando o armazenado). O painel tem consumidor: src/pages/EvaluationsPage.tsx:69. Não achei este caso em docs/ (grep por RAGASMetricsPanel em docs/ só traz fio de integração e estado vazio/loading, docs/qa/04-PLANO.md:19960).

### Insert de documento sem workspace_id/user_id: RLS bloqueia 100% das vezes

`src/components/knowledge/KnowledgeBaseDetail.tsx:121`

**Defeito.** O insert em `documents` manda apenas title/collection_id/source_type/source_url/status. A policy `documents_member_insert` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com workspace_id NULL, `NULL IN (...)` nao e verdadeiro, entao o WITH CHECK falha para qualquer usuario, inclusive admin. A tabela `documents` nao tem trigger de preenchimento (so `collections` tem `collections_fill_workspace_trg`) nem default nessas colunas.

**O que o usuário vê.** Tela Conhecimento (src/pages/KnowledgePage.tsx:112 -> KnowledgeBaseDetail): seleciona collection, clica "Adicionar", preenche titulo e clica "Adicionar documento" -> toast de erro "new row violates row-level security policy for table documents". Nunca e possivel criar documento por esta tela. Mesmo defeito no caminho do service (knowledgeService.ts:398-406, `createDocumentWithIngest`), entao nao ha caminho alternativo que funcione.

**Evidência.** KnowledgeBaseDetail.tsx:120-129 `.from('documents').insert({ title: docTitle.trim(), collection_id: selectedCollectionId, source_type: ..., source_url: ..., status: 'pending' })` | banco (pg_policies): documents_member_insert with_check = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_trigger: nenhum trigger nao-interno em `documents`; information_schema: `documents.workspace_id` e `documents.user_id` sem default

**Correção.** Preencher workspace_id (do knowledge_base/collection) e user_id (auth.uid()) no insert, ou criar trigger BEFORE INSERT equivalente ao `collections_fill_workspace` incluindo user_id.

**Refutador.** Conferi os dois lados. KnowledgeBaseDetail.tsx:121-127 manda só title/collection_id/source_type/source_url/status (cliente `supabase` de auth, não o externalClient). No banco (pg_policies, MCP FATOR X V2): documents_member_insert with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; pg_attrdef: documents.workspace_id e documents.user_id sem default; pg_trigger: nenhum trigger não-interno em `documents` (só `collections` tem `collections_fill_workspace_trg`). Com workspace_id NULL o primeiro conjunto nunca é verdadeiro → falha para todos, inclusive o dono. Mesmo buraco em knowledgeService.ts:397-406 (`createDocumentWithIngest`), que aliás não tem nenhum consumidor (grep em src/ só acha a definição). Baixei de crítico para alto por alcance: knowledge_bases tem 0 linhas em produção e KnowledgePage.tsx:109-113 só monta o detalhe com uma KB selecionada, então ninguém chegou nesta tela ainda; basta criar uma KB para o defeito aparecer. Nada disso está em docs/ (o que há sobre esta tela é env var e estado vazio: docs/auditoria-estado-2026-08/06-componentes-a.md:84).

### "Salvar automação" do WhatsApp mostra toast verde sem nunca gravar nada

`src/components/openclaw/OpenclawWhatsappSetup.tsx:88`

**Defeito.** O update é feito por `.eq('instance_name', ...)` e a função só checa `updErr`. Um UPDATE que não casa nenhuma linha não é erro no PostgREST: `updErr` é null e o código vai direto para `toast.success('Automação atualizada.')`. Como nenhum caminho do repositório insere linha em `openclaw_whatsapp_instances` (só `openclaw-webhook` faz UPDATE em linha existente) e a tabela está vazia em produção, o filtro nunca casa — a gravação falha em 100% dos casos e sempre reporta sucesso.

**O que o usuário vê.** Tela Openclaw / WhatsApp — Pareamento (aba Automação): o dono escolhe o agente responsável, liga "Resposta automática", clica em "Salvar automação", vê "Automação atualizada." e sai achando que o robô vai responder. Nada foi gravado; o WhatsApp continua sem agente e sem auto-reply. Ao voltar na tela, o prefill (linhas 66-74) devolve os campos vazios porque não há linha — e isso é lido como "a tela perdeu meu ajuste", não como falha de gravação.

**Evidência.** src/components/openclaw/OpenclawWhatsappSetup.tsx:88-96 `const { error: updErr } = await supabaseExternal.from('openclaw_whatsapp_instances').update({ agent_id: selectedAgentId || null, auto_reply: autoReply }).eq('instance_name', instanceName.trim()); if (updErr) throw updErr; toast.success('Automação atualizada.');` — sem `.select()` e sem checar count. Outro lado (MCP SUPABASE FATOR X V2, qdlnzopxrlsoljcrcmzv): `select count(*) from public.openclaw_whatsapp_instances` -> 0 linhas. Busca por escritores: `grep -rn "openclaw_whatsapp_instances" src supabase` só devolve SELECT (OpenclawWhatsappSetup.tsx:67, AgentSessionsPage.tsx:135, whatsapp-router/index.ts:102, whatsapp-webhook/index.ts:586, openclaw-webhook/index.ts:188) e UPDATE (openclaw-webhook/index.ts:211,220) — nenhum INSERT. `supabase/functions/openclaw-proxy/index.ts:189` mostra que `whatsapp.pair` só repassa para `/api/v1/whatsapp/pair` da OpenClaw, não cria a linha.

**Correção.** Trocar por `.upsert({ instance_name, agent_id, auto_reply, workspace_id }, { onConflict: 'instance_name' }).select('id')` e só dar toast de sucesso se vier linha; se vier vazio, erro explícito ("instância ainda não existe / sem permissão").

**Refutador.** Conferi o arquivo inteiro: src/components/openclaw/OpenclawWhatsappSetup.tsx:88-96 faz `.update({agent_id, auto_reply}).eq('instance_name', ...)` sem `.select()` e só testa `updErr`; UPDATE que não casa linha não é erro no PostgREST, então cai em `toast.success('Automação atualizada.')`. Outro lado conferido por mim no MCP FATOR X V2 (qdlnzopxrlsoljcrcmzv): `count(*) from public.openclaw_whatsapp_instances` = 0. Nenhum INSERT existe: grep em src e supabase/functions só devolve SELECT (OpenclawWhatsappSetup.tsx:67, AgentSessionsPage.tsx:135, whatsapp-webhook:586, whatsapp-router:102, openclaw-webhook:188) e UPDATE (openclaw-webhook:211,220). Rebaixo de crítico para alto: com a tabela vazia e nada no produto escrevendo nela, a aba toda é inerte — o dano real é o falso sucesso, não perda de configuração existente. Uma imprecisão no cenário (não material): ao voltar na tela o prefill (61-82) faz `return` quando `data` é null, não limpa campo — o estado nasce vazio por remount.

### Pareamento do WhatsApp trava em "Aguardando QR": o polling morre depois de 1 ciclo e o botão fica desabilitado

`src/components/openclaw/OpenclawWhatsappSetup.tsx:140`

**Defeito.** `scheduleNext` é um useCallback que lê `uiStatus` do fechamento da renderização em que foi criado. `handlePair` chama `setUiStatus(...'pending')` e, na mesma passagem, `scheduleNext(...)` — ou seja, o timer é armado com `uiStatus === 'idle'` capturado. Quando o timeout dispara (2s), a re-arma depende de `uiStatus === 'pending' || uiStatus === 'connected'` avaliado nesse mesmo fechamento antigo ('idle'), então é falso e o `setTimeout` nunca é reagendado. Nenhum useEffect re-arma o timer. Resultado: exatamente uma consulta de status, 2s após o clique.

**O que o usuário vê.** Tela Openclaw / WhatsApp — Pareamento: o dono clica em "Conectar WhatsApp", o QR aparece, ele escaneia no celular. O WhatsApp conecta de verdade, mas a tela continua em "Aguardando QR" para sempre — não vira "Conectado", não mostra o número, e o timeout de 90s que viraria "QR expirado" também nunca roda (a checagem na linha 124 usa o mesmo `uiStatus` velho). Pior: o Input e o botão estão `disabled={starting || uiStatus === 'pending'}` (linhas 207 e 212), então ele não consegue nem gerar outro QR — só recarregando a página.

**Evidência.** src/components/openclaw/OpenclawWhatsappSetup.tsx:116-146 `const scheduleNext = useCallback((name: string) => { ... timerRef.current = window.setTimeout(async () => { ... if (mountedRef.current && (uiStatus === 'pending' || uiStatus === 'connected')) { scheduleNext(name); } }, interval); }, [applyResult, uiStatus]);` combinado com src/components/openclaw/OpenclawWhatsappSetup.tsx:160-162 `applyResult(r.data); setUiStatus((prev) => (prev === 'connected' || prev === 'error' ? prev : 'pending')); scheduleNext(instanceName.trim());` — `scheduleNext` aqui ainda é a versão com `uiStatus = 'idle'`. Travamento da UI: linhas 207 e 212 `disabled={starting || uiStatus === 'pending'}`.

**Correção.** Guardar o status em um ref (`statusRef.current`) e ler o ref dentro do setTimeout, ou trocar o setTimeout recursivo por um useEffect com `setInterval` que dependa de `uiStatus`.

**Refutador.** Confirmei lendo 116-171: `scheduleNext` é useCallback com deps [applyResult, uiStatus] (linha 145) e, dentro do setTimeout, re-arma só `if (mountedRef.current && (uiStatus === 'pending' || uiStatus === 'connected'))` (linha 140) — lendo o `uiStatus` do fechamento. `handlePair` (148-171) chama `setUiStatus(...)` e `scheduleNext(...)` na mesma passagem (161-162), então o timer armado carrega `uiStatus === 'idle'`: a condição da 140 é falsa e não há nenhum useEffect que re-arme. Uma consulta só, 2s após o clique. O timeout de 90s (123-127) usa o mesmo fechamento velho, logo também não dispara. Travamento conferido: `disabled={starting || uiStatus === 'pending'}` no Input (207) e no Button (212). Não depende de banco nem de RLS.

### Oráculo renderiza resultado parcial como final: "undefined%" de confiança e crash na aba Matriz

`src/components/oracle/OracleResultsPanel.tsx:65`

**Defeito.** O painel só checa `if (!results) return null`, mas o store publica objetos parciais em `results` durante o streaming e durante o replay — com `stage1_results` e `metrics`, sem `confidence_score`, `consensus_degree` nem `final_response`. Os cartões de KPI interpolam campos ausentes (`${undefined}%`) e a aba "Matriz" chama `.match()` em `final_response` indefinido, derrubando o componente.

**O que o usuário vê.** Tela: página do Oráculo (`/oracle`). O usuário envia a consulta; assim que chega o primeiro `member_response` o painel aparece mostrando "undefined%" em Confiança e em Consenso, pintados de vermelho (`undefined >= 80` é falso, cai no `text-nexus-rose`), e a aba Síntese em branco. Se nesse intervalo o usuário clicar em "Matriz" (os quatro botões já estão clicáveis), `results.consensus_points` é indefinido, cai no ramo do `else` e `results.final_response.match(...)` lança TypeError — a tela de resultados some. O mesmo vale ao reexecutar um item do histórico (`replayEntry`), que leva ~4s publicando parciais.

**Evidência.** src/components/oracle/OracleResultsPanel.tsx:19 `if (!results) return null;`; :65 `v: \`${results.confidence_score}%\``; :169 `results.final_response.match(/## Pontos de Consenso[\s\S]*?(?=##|$)/)?.[0]`. Do outro lado: src/stores/oracleStore.ts:209-212 `tempResults.stage1_results.push(data); set({ results: { ...tempResults } as unknown as OracleResult });` com `tempResults` declarado em :208-211 só com `stage1_results` e `metrics`; e src/stores/oracleStore.ts:121-127 (replay) `const results: Record<string, unknown> & { stage1_results: unknown[]; metrics: unknown } = { stage1_results: [], metrics: entry.metrics };`. Montagem: src/pages/OraclePage.tsx:115 `{store.results && <OracleResultsPanel />}`.

**Correção.** Trocar a guarda por `if (!results?.final_response) return null;` (ou separar `partialResults` de `results` no store) e só montar o painel completo com o evento `final`; enquanto isso, mostrar apenas o progresso por membro.

**Refutador.** OracleResultsPanel.tsx:19 (`if (!results) return null`), :65 (`${results.confidence_score}%`) e :169 (`results.final_response.match(...)`) batem exatamente. Do outro lado conferi o store: `tempResults` é declarado só com stage1_results+metrics em oracleStore.ts:211-212 e publicado em `results` a cada member_response em :241-242 e em review_complete em :246; o replay publica parcial em :124-125/:131. Montagem confirmada: OraclePage.tsx:115 `{store.results && <OracleResultsPanel />}`, irmão de `{store.isRunning && <StageProgress/>}` (:105). Único ajuste: as linhas do store citadas no achado (209-212, 208-211, 121-127) estão deslocadas ~30 linhas; o código citado é literal, nas linhas que listei. Não depende de dado em tabela — vem do próprio stream.

### Falha de rede/RLS no RBAC vira tela "Acesso Restrito" em todas as rotas protegidas

`src/components/rbac/ProtectedRoute.tsx:62`

**Defeito.** useRBAC captura qualquer erro de carregamento (resolveWorkspaceId, roles, role_permissions, permissions) e devolve loading=false com role=null e permissions=Set vazio, expondo o motivo só em `error`. ProtectedRoute não lê `error`: trata ausência de permissão e falha de consulta como a mesma coisa.

**O que o usuário vê.** Qualquer das 91 rotas envolvidas por ProtectedRoute em src/App.tsx (ex.: /settings/billing, governança, segurança). Oscilação de rede ou erro na consulta de permissões mostra ao usuário "Você não tem permissão para acessar esta página. Entre em contato com o administrador do workspace" — sem botão de tentar de novo, e o administrador será procurado por um problema que não é de permissão.

**Evidência.** ProtectedRoute.tsx:42 `const { can, isAtLeast, loading: rbacLoading } = useRBAC();` (não desestrutura `error`) e :62 `if (permission && !can(permission, mode))` → bloco "Acesso Restrito" · src/hooks/useRBAC.ts:77-84 `catch (err) { setState((prev) => ({ ...prev, loading: false, error: ... })) }` — permissions continua vazio · useRBAC.ts:143 expõe `error` que ninguém consome aqui.

**Correção.** Ler `error` do useRBAC em ProtectedRoute e, quando presente, renderizar estado de falha com retry (recarregar permissões), distinto de negação de permissão.

**Refutador.** ProtectedRoute.tsx:42 desestrutura só `can, isAtLeast, loading` — `error` não é lido; :62-81 renderiza o bloco "Acesso Restrito" sem retry. useRBAC.ts:77-85 captura o erro e devolve `loading:false` mantendo `permissions` vazio (`prev` nasce `new Set()` em :34-39), com `error` exposto só em :143. Confirmei que os erros realmente sobem: rbacService.ts:151 (`getUserRole`), :169, :177, :188 fazem `throw error`, e useRBAC não tem retry (useEffect puro, não react-query). Correção do número: são 45 rotas com `permission=` em src/App.tsx, não 91.

### Controle de Acesso lê RLS vazia como "todos permitidos" — e todo papel abre a tela

`src/components/security/AccessControlPanel.tsx:191`

**Defeito.** As três abas tratam "zero linhas" como "nenhuma restrição configurada". A RLS das três tabelas é `USING is_workspace_admin(auth.uid(), workspace_id)`: para quem não é admin do workspace o SELECT não dá erro, devolve zero linhas. O painel então afirma o oposto da realidade: que o workspace está sem restrição de IP e sem restrição de país, e que não houve bloqueio nenhum. A rota exige só `security.read`, que a migration de RBAC concede a TODO papel (viewer, auditor, operator, editor, agent_viewer, agent_editor), não só ao admin — então o caso não é hipotético. O tratamento de erro existente (`rulesError`, linha 187) não cobre isto, porque não há erro algum.

**O que o usuário vê.** Um auditor (papel `auditor`, não admin do workspace) abre Segurança › aba "Controle de Acesso" (src/pages/SecurityPage.tsx:378). Lê: "Nenhuma regra. Quando vazia, todos os IPs são permitidos", "Nenhum país listado. Quando vazio, todos os países são permitidos" e "Nenhum bloqueio registrado". As três frases são falsas: as regras existem, só não são visíveis para ele. Ele registra o workspace como sem controle de acesso e sem tentativas bloqueadas.

**Evidência.** AccessControlPanel.tsx:191-195 `{rules.length === 0 && !isLoading && !rulesError && (... "Nenhuma regra. Quando vazia, todos os IPs são permitidos.")}`; :304-308 `{countries.length === 0 ? (... "Nenhum país listado. Quando vazio, todos os países são permitidos.")}`; :357-364 `{log.length === 0 ? (... "Nenhum bloqueio registrado.")}`. Outro lado: supabase/migrations/20260416181540_566842ef-1a29-4b09-9fb8-5b3772213bb4.sql:58-78 `CREATE POLICY "ws admins manage ip_whitelist" ... USING (public.is_workspace_admin(auth.uid(), workspace_id))` (idem geo_allowed_countries e access_blocked_log, este só SELECT). Concessão do permission: supabase/migrations/20261204235900_rbac_permissoes_seguranca_compliance_governanca.sql:44-58 `WHERE r.key IN ('workspace_admin','agent_editor','editor','operator','auditor','viewer','agent_viewer') AND ( ... OR p.key IN ('security.read','compliance.read') )`. Serviço não mascara nada: src/services/accessControlService.ts:42-50,80-88,114-126 fazem `if (error) throw error` — o retorno vazio é da RLS, não de falha.

**Correção.** Não derivar "sem restrição" da lista vazia. Ou confirmar a permissão antes de renderizar o texto (ler se o usuário é admin do workspace e, se não for, dizer "você não tem permissão para ver as regras deste workspace"), ou perguntar ao servidor pelo count real por RPC SECURITY DEFINER — o mesmo padrão já usado em src/services/dbPostureService.ts, que distingue `ausente`/`sem_permissao`/`ok` e cuja tela escreve "nada aqui foi auditado".

**Refutador.** Conferi os dois lados. AccessControlPanel.tsx:191-195 diz literalmente `{rules.length === 0 && !isLoading && !rulesError && (..."Nenhuma regra. Quando vazia, todos os IPs são permitidos.")}`; :304-308 e :357-364 idem para país e log. A aba geo é pior que o relatado: o useQuery de :248-251 nem desestrutura `error`, então erro real também cai no texto "todos os países são permitidos". Outro lado: migration 20260416181540...sql:53-78 põe RLS `FOR ALL USING (public.is_workspace_admin(auth.uid(), workspace_id))` nas três tabelas (access_blocked_log só SELECT) e is_workspace_admin (20260905120000_rls_complete_reconciliation.sql:47-66) exige owner/admin/workspace_admin — logo não-admin recebe 0 linhas sem erro. Rota realmente só exige security.read (src/App.tsx:699 `<ProtectedRoute permission="security.read">`), e 20261204235900_rbac...sql:44-58 concede security.read a viewer/auditor/operator/editor/agent_*. Serviço não mascara (accessControlService.ts:48,86,124 `if (error) throw error`). Corrijo a gravidade: é relato falso de postura, não furo de acesso, e nos docs (auditoria-estado-2026-08/06-componentes-a.md:77) consta que não há regras cadastradas em prod — hoje a frase coincide com a realidade para o admin.

### RPC de liberar bloqueio de login nao tem o guard de administrador que o painel afirma ter

`src/components/security/AccountLockoutsPanel.tsx:37`

**Defeito.** O painel/servico documentam 'RPC SECURITY DEFINER com guard de administrador'. A leitura (`admin_list_account_lockouts`) realmente checa `is_workspace_admin`; a escrita (`admin_release_account_lockout`) e SECURITY DEFINER, tem EXECUTE para `authenticated` e NAO checa nada: qualquer usuario logado que conheca o id do bloqueio libera a conta e ainda apaga as tentativas falhas dos ultimos 15 minutos daquele e-mail.

**O que o usuário vê.** Tela /security > Bloqueios de Login. Um usuario comum (nao admin) que obtenha um `lockout_id` (log, print, resposta de API, id vazado em outro painel) chama a RPC e destrava a conta bloqueada por forca bruta, apagando o rastro recente de falhas — sem RBAC e sem que o painel consiga impedir, porque a autorizacao real deveria estar no banco.

**Evidência.** AccountLockoutsPanel.tsx:34-39 `await releaseAccountLockout(id); toast.success(...)` + src/services/accountLockoutService.ts:16-19 (comentario 'guard de administrador') e :36-41 `supabaseExternal.rpc('admin_release_account_lockout', { p_lockout: lockoutId })` — do outro lado, `pg_get_functiondef('admin_release_account_lockout')` nao tem nenhum `IF NOT public.is_workspace_admin(...) THEN RAISE`, so `IF NOT FOUND`, e `proacl` concede EXECUTE a `authenticated` (comparar com admin_list_account_lockouts, que tem `IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN RAISE EXCEPTION ... ERRCODE = '42501'`).

**Correção.** Acrescentar na funcao o mesmo guard do irmao (checar is_workspace_admin do workspace do bloqueio antes do UPDATE) — e DDL em producao, entao passa pelo fluxo de docs/agentes/banco.md e pelo dono.

**Refutador.** Confirmado abrindo a funcao no banco. `pg_get_functiondef('admin_release_account_lockout(uuid)')`: SECURITY DEFINER, corpo com apenas `IF NOT FOUND THEN RAISE ... P0002`, depois UPDATE em account_lockouts, `DELETE FROM public.auth_attempts WHERE email = v_email AND success = false AND created_at > now() - interval '15 minutes'` e insert em security_events — nenhuma chamada a is_workspace_admin. O irmao admin_list_account_lockouts(uuid) tem sim `IF NOT (public.is_workspace_admin(auth.uid(), p_workspace)) THEN RAISE EXCEPTION ... ERRCODE='42501'`. E `has_function_privilege('authenticated','public.admin_release_account_lockout(uuid)','EXECUTE')` = true. O comentario que promete o guard esta em accountLockoutService.ts:16-20 e AccountLockoutsPanel.tsx:2-8. Mantenho alto, com a ressalva de que a correcao e DDL em producao (fluxo de docs/agentes/banco.md) e que account_lockouts hoje tem 0 linhas.

### Instalar guardrail insere sem user_id — mesma RLS barra membro não-admin em toda instalação

`src/components/security/GuardrailsLibrary.tsx:62`

**Defeito.** `installGuardrailPreset` monta o insert com name/type/workspace_id/is_enabled/config e nenhum `user_id`; a política `guardrail_policies_member_insert` exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` e a coluna não tem default nem trigger de insert. Para membro não-admin, tanto "Instalar" quanto "Instalar pacote" falham sempre.

**O que o usuário vê.** Tela de Segurança → Biblioteca de Guardrails: o usuário clica em "Instalar" e recebe o toast "Erro ao instalar" (ou a mensagem crua do Postgres) em toda tentativa; em "Instalar pacote" o `Promise.all` da linha 86 aborta no primeiro erro e o toast de sucesso nunca aparece, podendo deixar o lote parcialmente aplicado quando o usuário é admin e só algum insert falha.

**Evidência.** GuardrailsLibrary.tsx:65-66 e :85-86 chamam `installGuardrailPreset(preset, wsId)`; src/services/securityService.ts:302-314 `.from('guardrail_policies').insert({ name, type, workspace_id, is_enabled: true, config: {...} })` — sem `user_id`. Outro lado: política `guardrail_policies_member_insert` (with_check citado acima), coluna `guardrail_policies.user_id` default NULL, nenhum trigger BEFORE INSERT (só `trg_audit_guardrail_policies` AFTER).

**Correção.** Passar `user_id` do usuário autenticado no insert de `installGuardrailPreset` (e em `createGuardrailPolicy`, securityService.ts:258-260, que tem o mesmo buraco).

**Refutador.** Conferi os dois lados e não achei registro em docs/ nem em ESTADO-ATUAL.md (grep por `installGuardrailPreset` e `guardrail_policies` em docs/auditoria-front-2026-12/ não retorna nada). Front: securityService.ts:289-314 `.insert({ name, type, workspace_id, is_enabled: true, config: {...} })` — sem `user_id`; chamadores GuardrailsLibrary.tsx:65-66 (Instalar) e :83-85 (`Promise.all` do pacote, que aborta no primeiro erro). Banco (qdlnzopxrlsoljcrcmzv): `guardrail_policies_member_insert` with_check `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `guardrail_policies.user_id` default NULL, nullable; único trigger é `trg_audit_guardrail_policies` AFTER INSERT (não preenche nada antes do check); `is_workspace_admin(_user_id,_workspace_id)` só passa para owner do workspace ou `workspace_members.role IN ('owner','admin')`. Tela SecurityPage.tsx:370 sem gate de RBAC. Ressalva honesta: hoje só existe 1 membro fora de owner/admin no banco, então o impacto real está limitado a esse caso e a futuros convites. `createGuardrailPolicy` (securityService.ts:254-262) tem o mesmo buraco.

### RollbackRateCard mostra '0.000% / Saudável' quando as RPCs falham

`src/components/security/RollbackRateCard.tsx:63`

**Defeito.** Se `get_db_rollback_rate` devolve erro (ou lista vazia), `stats` fica `null`, `rate` cai no `?? 0`, `loading` vira false e o card exibe 0.000% com badge verde 'Saudável'. Nao existe nenhum ramo de erro: a tela apresenta ausencia de medicao como medicao saudavel. O mesmo vale para o bloco por minuto, que simplesmente desaparece.

**O que o usuário vê.** Tela /security (src/pages/SecurityPage.tsx): o banco pode estar com 30% de transacoes abortadas e, se a chamada falhar (sem GRANT, timeout, RPC indisponivel), o dono le 'Rollback Rate 0.000% — Saudável' e conclui que esta tudo bem.

**Evidência.** RollbackRateCard.tsx:37-39 `if (!cumul.error && Array.isArray(cumul.data) && cumul.data.length > 0) { setStats(...) }` (sem `else`), :52 `setLoading(false)`, :63-64 `const rate = stats?.rollback_rate_pct ?? 0; const healthy = rate < 1;` e :100 `{rate.toFixed(3)}` — do outro lado a RPC existe (`get_db_rollback_rate()` RETURNS TABLE(commits bigint, rollbacks bigint, rollback_rate_pct numeric, deadlocks bigint)), entao o unico caminho para 0 e a falha.

**Correção.** Guardar o erro em estado e renderizar '—' + motivo quando `stats === null`, nunca 0/Saudável; a badge so deve classificar com dado medido.

**Refutador.** Confirmado e PIOR do que o relatado. O codigo bate: RollbackRateCard.tsx:37-39 (if sem else), :52 `setLoading(false)`, :63-64 `const rate = stats?.rollback_rate_pct ?? 0; const healthy = rate < 1`, :100 `{rate.toFixed(3)}`; renderizado sem gate em SecurityPage.tsx:360. O que acrescento medindo o banco: `authenticated` NAO tem EXECUTE nas duas RPCs — proacl de get_db_rollback_rate e get_rollback_rate_per_min e `{postgres=X/postgres,service_role=X/postgres}` e `has_function_privilege('authenticated','public.get_db_rollback_rate()','EXECUTE')` = false. Como o front chama pelo externalClient (chave anon -> role authenticated), a chamada falha com 42501 em TODO carregamento: o card nao mostra 0.000%/Saudável 'se falhar', ele mostra isso sempre, e o bloco por minuto nunca aparece. A RPC de fato existe e so devolveria 0 se commits+rollbacks=0 (definicao conferida via pg_get_functiondef).

### Card de WAL: RPC negada pela permissão vira '0.00 MB/min · Saudável'

`src/components/security/WalGenerationCard.tsx:158`

**Defeito.** O `useEffect` só preenche `samples` quando `!error && Array.isArray(data)`; no ramo de erro apenas desliga o loading, sem estado de falha. Com `samples` vazio, `latest` cai para 0 (`samples[0]?.mb_per_min ?? 0`), `level` vira 'healthy' e o selo verde 'Saudável' é pintado. A RPC `get_wal_generation_rate` levanta `access denied` (ERRCODE 42501) para quem não é `is_workspace_admin(auth.uid())`, então para todo usuário não-admin — e em qualquer queda de rede — a tela afirma medição saudável sem ter medido nada.

**O que o usuário vê.** Tela: Segurança (src/pages/SecurityPage.tsx:361 renderiza <WalGenerationCard />). Usuário não-admin abre a página e lê '0.00 MB/min', 'Média 60min 0.00', 'Pico 60min 0.00' e o selo verde 'Saudável' — indistinguível de um banco realmente ocioso. O card se auto-atualiza a cada 60 s repetindo a mesma afirmação falsa.

**Evidência.** FRONT — WalGenerationCard.tsx:157-171: `const { data, error } = await supabaseExternal.rpc("get_wal_generation_rate", { _minutes: 60 }); if (!cancelled && !error && Array.isArray(data)) { ... } else if (!cancelled) { setLoading(false); }`; :181-186 `const latest = samples[0]?.mb_per_min ?? 0; const level = latest > 500 ? "critical" : ... : "healthy";`; :189-192 selo 'Saudável'. BANCO — pg_get_functiondef de public.get_wal_generation_rate: `IF NOT public.is_workspace_admin(auth.uid()) THEN RAISE EXCEPTION 'access denied' USING ERRCODE = '42501'; END IF;` (assinatura `_minutes integer DEFAULT 60` confere).

**Correção.** Guardar o erro em estado e renderizar 'sem leitura' / 'sem permissão' no lugar do número e do selo; nunca derivar o nível de severidade de uma lista vazia.

**Refutador.** Substância confirmada, LINHAS CITADAS ERRADAS: o arquivo tem 108 linhas (wc -l), não existe linha 158/181/189. O código citado existe, mas em src/components/security/WalGenerationCard.tsx:24-38 (`const { data, error } = await supabaseExternal.rpc("get_wal_generation_rate", { _minutes: 60 }); if (!cancelled && !error && Array.isArray(data)) {...} else if (!cancelled) { setLoading(false); }`), :48-53 (`const latest = samples[0]?.mb_per_min ?? 0;` e `level = ... : "healthy"`) e :55-59 (selo verde 'Saudável'); auto-refresh a cada 60s em :41. BANCO: pg_get_functiondef confirma `IF NOT public.is_workspace_admin(auth.uid()) THEN RAISE EXCEPTION 'access denied' USING ERRCODE='42501'`. E é PIOR do que o achado diz: `proacl` de get_wal_generation_rate é `postgres=X/postgres | service_role=X/postgres` — nenhum EXECUTE para `authenticated`, então a RPC falha para TODO usuário logado, inclusive admin, em 100% das cargas. Cenário acessível: src/pages/SecurityPage.tsx:361 renderiza o card, rota /security exige só `security.read` (src/App.tsx:696-703) e no banco viewer, auditor, operator, editor e agent_editor têm security.read sem serem workspace_admin. Parcialmente documentado: docs/auditoria-funcionalidades-2026-11/06-observabilidade-resiliencia.md:40 registra a revogação do grant, mas não que a falha vira '0.00 Saudável' — e docs/auditoria-estado-2026-08/06-componentes-a.md:83 ainda marca o card como IMPLEMENTADO_TOTAL.

### Cadastro de MCP Server sempre falha: insert sem workspace_id contra policy que o exige

`src/components/settings/MCPServersPanel.tsx:38`

**Defeito.** handleAdd chama registerMCPServer({url, name}); o registry insere em mcp_servers sem workspace_id. A única policy da tabela é ALL com qual/with_check `workspace_id IN (SELECT id FROM workspaces WHERE owner_id = auth.uid())`; com workspace_id NULL o WITH CHECK nunca passa. A tabela está com RLS ligada e 0 linhas — nunca houve gravação bem-sucedida por esse caminho. Como o SELECT usa a mesma condição, mesmo que algo fosse gravado sem workspace_id não voltaria na listagem.

**O que o usuário vê.** Settings (src/pages/SettingsPage.tsx) → painel MCP Servers: usuário digita nome e URL, clica 'Conectar'. Sempre aparece 'Erro: new row violates row-level security policy' e nada é salvo; a lista segue em 'Nenhum MCP server conectado'. O recurso de expandir capacidades dos agentes via MCP está morto na UI.

**Evidência.** Front: MCPServersPanel.tsx:38-40 `registerMCPServer({ url: newUrl, name: newName || new URL(newUrl).hostname })`; src/lib/mcp/mcpRegistry.ts:52-65 `.from('mcp_servers').insert({ name, url, transport, status, tools_discovered, error })` — sem workspace_id/user_id. Banco: pg_policies `ws_mcp_servers_all` (cmd ALL) with_check `(workspace_id IN (SELECT workspaces.id FROM workspaces WHERE workspaces.owner_id = auth.uid()))`; pg_class.relrowsecurity = true; `select count(*) from mcp_servers` = 0; information_schema: mcp_servers.workspace_id uuid nullable, sem default.

**Correção.** Incluir workspace_id (e user_id) no insert de registerMCPServer, vindo do workspace ativo, antes de prometer 'MCP Server adicionado'.

**Refutador.** MCPServersPanel.tsx:38-40 → mcpRegistry.ts:52-61 insere {name,url,transport,status,tools_discovered,error} sem workspace_id (o achado cita 'linha 38' do painel e 52-65 do registry, confere). Banco: única policy em mcp_servers é ws_mcp_servers_all (cmd ALL) com qual e with_check 'workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = (SELECT auth.uid()))'; relrowsecurity=true; workspace_id uuid nullable sem default; único trigger não-interno é update_mcp_servers_updated_at (BEFORE UPDATE); count(*) = 0. JÁ DOCUMENTADO: docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:47 e :330-340, onde já foi rebaixado de crítico para alto (MCP não está integrado ponta a ponta: docs/auditoria-funcionalidades-2026-11/04-dados-integracoes.md:150). Mantenho alto.

### Sino de notificações nunca mostra nada: quem grava não preenche recipient_id, quem lê filtra por recipient_id

`src/components/shared/NotificationBell.tsx:14`

**Defeito.** O único gravador real de `notifications` (edge `notification-sender`) insere sem `recipient_id`, sem `user_id` e sem `workspace_id`; a leitura do sino filtra exatamente por `recipient_id = user.id`. Nenhuma linha gravada satisfaz o filtro, então a consulta sempre volta vazia. O outro caminho de escrita (`sendNotification`) também não grava `workspace_id`/`user_id`, e a policy de INSERT exige os dois — ou seja, não existe caminho que produza uma notificação legível.

**O que o usuário vê.** Usuário abre qualquer tela (o sino está no header via App.tsx), clica no sino e vê sempre 'Nenhuma notificação' e badge zerado, mesmo com alertas emitidos. Tela que consome: NotificationBell (header global) → useNotifications → getInAppNotifications.

**Evidência.** Leitor: src/services/notificationEngineService.ts:199-205 `.from('notifications').select('*').eq('channel','in_app').eq('recipient_id', userId)`. Gravador: supabase/functions/notification-sender/index.ts:140-156 `.insert({ channel, priority, status, recipient_address: recipient, subject, body, ... })` — sem recipient_id/user_id/workspace_id. Banco (MCP FATOR X V2): colunas `recipient_id uuid NULL` e `user_id uuid NULL` existem, ambas sem default; `select count(*) from notifications` = 0. Consumo: src/components/shared/NotificationBell.tsx:14 `const { notifications, unreadCount, ... } = useNotifications()`; vazio em src/components/shared/NotificationBell.tsx:61-65.

**Correção.** Gravar `recipient_id` (e `user_id`/`workspace_id` exigidos pela RLS) no insert do notification-sender e no sendNotification, ou ler por `recipient_address`/`user_id` — um dos dois lados, não os dois meio-caminho.

**Refutador.** Confirmei os dois lados. Leitor: src/services/notificationEngineService.ts:195-205 (`getInAppNotifications`) com `.eq('channel','in_app')` (:202) e `.eq('recipient_id', userId)` (:203); hook src/hooks/useNotifications.ts:26 chama com `user.id`; consumidor real é o header (src/components/layout/AppLayout.tsx:8,259 → NotificationBell.tsx:14, vazio em :61-65). Gravador real: a UI só usa `sendNotificationViaEF` (src/components/automation/NotificationCenterPanel.tsx:100, MultiChannelComposer.tsx:90) → supabase/functions/notification-sender/index.ts:138-157, insert sem recipient_id, sem user_id e sem workspace_id, e com service_role (:83), logo a linha entra mas fica invisível por DOIS motivos: o filtro recipient_id e a policy de SELECT `notifications_member_select` (`workspace_id IN get_user_workspace_ids(uid) OR user_id = uid`), ambos nulos. Banco (MCP FATOR X V2): notifications = 0 linhas, 0 com recipient_id/user_id/workspace_id. Correção ao achado: `sendNotification` (src/services/notificationEngineService.ts:91) GRAVA sim `recipient_id`; o que falta nele é workspace_id/user_id, exigidos pelo WITH CHECK de `notifications_member_insert` — o insert é recusado de qualquer forma, e nenhuma tela o chama. Não está documentado: o item de docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:900-912 é outro defeito (catch do hook virando 'Nenhuma notificação'), não o contrato recipient_id.

### Broadcast de teste do Slack avisa "enviado" sem nenhuma mensagem ter saído

`src/components/slack/SlackTestBroadcastButton.tsx:31`

**Defeito.** A mutation só olha `error` (que o supabase-js só preenche em resposta não-2xx) e dispara `toast.success`. A edge function responde HTTP 200 com `{skipped:true, reason:'no_matching_routes'}` quando não há rota, e 200 com `results[].ok === false` quando a rota recusa (severidade abaixo do mínimo) ou o Slack falha. Hoje a tabela de rotas está vazia, então todo clique cai no caminho `skipped` e mesmo assim pinta sucesso.

**O que o usuário vê.** Usuário abre Configurações do Slack e clica em "Broadcast de teste" para popular o health card (src/pages/SlackSettingsPage.tsx:154). Recebe "Broadcast de teste enviado", nada chega em canal nenhum e o health card continua vazio — ele conclui que o Slack está integrado.

**Evidência.** src/components/slack/SlackTestBroadcastButton.tsx:18-34 `const { data, error } = await supabaseExternal.functions.invoke("slack-alert-dispatcher", {...}); if (error) throw error; return data;` ... `onSuccess: () => toast.success("Broadcast de teste enviado")` — `data` nunca é inspecionado. Outro lado (edge): supabase/functions/slack-alert-dispatcher/index.ts:140-142 `if (!routes || routes.length === 0) { return jsonResponse(req, { skipped: true, reason: 'no_matching_routes' }); }` e :149-152 `if (alertRank < routeMin) { results.push({ channel, ok: false, error: 'below_min_severity' }); continue; }`. Banco (MCP FATOR X V2, leitura): `select count(*) from public.slack_channel_routes group by ...` → 0 linhas.

**Correção.** Checar o corpo da resposta: `skipped` ou `results.every(r => !r.ok)` devem virar aviso ("nenhuma rota ativa / mensagem recusada"), não toast verde.

**Refutador.** Conferido nos dois lados. Front: src/components/slack/SlackTestBroadcastButton.tsx:18-34 — `const { data, error } = await ...functions.invoke('slack-alert-dispatcher', ...); if (error) throw error; return data;` e :34 `onSuccess: () => toast.success("Broadcast de teste enviado")`; `data` nunca é inspecionado. Edge: supabase/functions/slack-alert-dispatcher/index.ts:139-141 devolve HTTP 200 `{skipped:true, reason:'no_matching_routes'}` e :148-151 empilha `{ok:false, error:'below_min_severity'}` também em 200. O contrato aceita o corpo enviado (contracts.ts:1767-1779: severity 'info' válido, `test` opcional), então não cai em 422. Banco (MCP FATOR X V2): `select count(*) ... from public.slack_channel_routes` → total 0, enabled 0, logo todo clique hoje cai em `skipped` com toast verde. Consumidor real: src/pages/SlackSettingsPage.tsx:154.

### Série horária de SLO mostra "9900.0%" de sucesso e nunca pinta a hora ruim de vermelho

`src/components/slo/SloHourlySeriesPanel.tsx:40`

**Defeito.** A view `slo_metrics_hourly` já devolve `success_rate` em PERCENTUAL (0–100): `round(count(*) FILTER (WHERE level <> 'error')::numeric / count(*)::numeric * 100, 2)`. A tela trata como fração: `pct()` multiplica por 100 de novo, então 99,00 vira "9900.0%". Pela mesma razão o limiar `(l.success_rate ?? 1) < 0.99` nunca é verdadeiro (99 < 0.99 é falso), e o badge `destructive` só dispara em hora com sucesso abaixo de 0,99% — ou seja, nunca na prática. A hora degradada sai com badge neutro.

**O que o usuário vê.** Observabilidade › SLO (src/pages/SLODashboard.tsx:784), card "Série horária": o resumo da janela mostra "sucesso 99.0%" (calculado à parte, correto) e logo abaixo cada hora mostra "9900.0%" em badge cinza. O painel existe exatamente para apontar quando o SLO caiu e esconde a hora ruim.

**Evidência.** SloHourlySeriesPanel.tsx:39-41 `function pct(v: number | null): string { return v === null ? '—' : `${(v * 100).toFixed(1)}%`; }`; :136-141 `variant={(l.success_rate ?? 1) < 0.99 ? 'destructive' : 'outline'}` e `{pct(l.success_rate)}`. Outro lado: `pg_get_viewdef('public.slo_metrics_hourly')` → `CASE WHEN count(*) > 0 THEN round(count(*) FILTER (WHERE level <> 'error'::text)::numeric / count(*)::numeric * 100::numeric, 2) ELSE 100::numeric END AS success_rate`. Comparar com :112 `sucesso {pct(totais.taxaSucesso)}`, onde `taxaSucesso` é fração de verdade (src/services/sloHourlyService.ts:103 `(traces - erros) / traces`).

**Correção.** Dividir por 100 na leitura (em `lerSerieHoraria`, normalizando `success_rate` para fração) ou usar `pct` sem multiplicar e comparar com `< 99` no badge — um dos dois lados, não os dois.

**Refutador.** Conferido dos dois lados. `pg_get_viewdef('public.slo_metrics_hourly')` → `round(count(*) FILTER (WHERE level <> 'error')::numeric / count(*)::numeric * 100, 2) ... AS success_rate` (percentual 0–100, ELSE 100). SloHourlySeriesPanel.tsx:39-41 `pct` multiplica por 100 de novo e :140 usa `pct(l.success_rate)`; :137 `variant={(l.success_rate ?? 1) < 0.99 ? 'destructive' : 'outline'}` — 99 < 0.99 é falso, o badge vermelho só acenderia abaixo de 0,99%. sloHourlyService.ts:103 confirma que `taxaSucesso` (usada em :112) é fração de verdade, então a mesma tela mostra as duas convenções. Ressalva medida: `select count(*) from agent_traces` = 0 → hoje a view não devolve linha e o painel cai no estado vazio do EstadoObjetoBanco; o defeito aparece assim que houver tráfego.

### Lista de notebooks vazia por erro é mostrada como 'Crie seu primeiro notebook'

`src/components/super-cerebro/NotebooksTab.tsx:34`

**Defeito.** `useNotebooks` propaga o erro (listNotebooks faz `throw error`), mas o componente desestrutura só `{ data: notebooks = [], isLoading }`. Em erro, `notebooks` cai no default `[]` e `isLoading` vira false, então `isEmpty` fica true e a tela renderiza o onboarding de 'primeiro notebook'. Não há nenhum ramo de erro na aba.

**O que o usuário vê.** Super Cérebro → aba Notebooks. Se a leitura de `collections`/`documents` falhar (RLS, rede, timeout), o usuário que já tem notebooks vê 'Crie seu primeiro notebook' com as sugestões Comercial/Jurídico/Financeiro — e, se clicar numa sugestão, cria notebook duplicado achando que não tinha nenhum.

**Evidência.** NotebooksTab.tsx:22 `const { data: notebooks = [], isLoading } = useNotebooks(workspaceId);`; NotebooksTab.tsx:34 `const isEmpty = notebooks.length === 0 && !isLoading;`; NotebooksTab.tsx:95-105 `{isEmpty ? (... 'Crie seu primeiro notebook' ...)}`. Outro lado — src/services/notebooksService.ts:124 `if (error) throw error;` e :140 `if (erroContagem) throw erroContagem;` (o erro existe, só não é lido pela tela).

**Correção.** Consumir `error`/`isError` do `useNotebooks` e renderizar `QueryErrorState` (já usado em outras telas) antes do ramo `isEmpty`.

**Refutador.** Confirmado nas linhas exatas: NotebooksTab.tsx:22 `const { data: notebooks = [], isLoading } = useNotebooks(workspaceId);` (sem error/isError), :34 `const isEmpty = notebooks.length === 0 && !isLoading;`, :95-105 renderiza 'Crie seu primeiro notebook' + atalhos de sugestão; notebooksService.ts:221-228 `useNotebooks` não tem onError nem placeholder, e listNotebooks lança (:124 `if (error) throw error;`, :140 `if (erroContagem) throw erroContagem;`). Nenhum ramo de erro no componente. É o único do lote com dado real para contradizer a tela: `collections` tem 2 linhas (medido via MCP), e o atalho de sugestão cria notebook duplicado, então o efeito é observável. Mantive alto.

### Busca de trechos falha SEMPRE no escopo padrao "Todos os notebooks" (uuid vazio)

`src/components/super-cerebro/SearchTab.tsx:105`

**Defeito.** SearchTab chama searchNotebookChunks(term, activeNotebookId ?? null); o service converte null em string vazia e manda para um parametro uuid da RPC. O Postgres rejeita com 22P02 em toda chamada. A RPC suporta null (ela propria faz `p_notebook_id IS NULL OR ...` para buscar em tudo), entao o bug e so a conversao no cliente.

**O que o usuário vê.** Tela /brain (SuperCerebroPage, aba Busca). Estado inicial da tela: nenhum notebook ativo, badge mostra "Buscando em: Todos os notebooks". O usuario digita qualquer consulta e clica em "Modo Chat": aparece "Nao foi possivel buscar trechos: invalid input syntax for type uuid". Justamente o caminho que o comentario da linha 119 chama de garantia de resultado quando o LLM falha e o que nunca funciona.

**Evidência.** SearchTab.tsx:105 `setChunkHits(await searchNotebookChunks(term, activeNotebookId ?? null));` | SearchTab.tsx:318-320 `{chunksError && (<p ...>Nao foi possivel buscar trechos: {chunksError}</p>)}` | src/services/notebookSearchService.ts:65 `p_notebook_id: notebookId ?? '',` | banco: `hybrid_search_notebook(p_query text, p_notebook_id uuid, ...)` e no corpo `AND (p_notebook_id IS NULL OR col.knowledge_base_id = p_notebook_id)` | execucao real no banco: `select public.hybrid_search_notebook('teste', ''::text::uuid)` -> `invalid input syntax for type uuid: ""`

**Correção.** Em notebookSearchService.ts:65 passar `p_notebook_id: notebookId ?? null` (a RPC ja trata null como "todos").

**Refutador.** Confirmei os tres lados. src/components/super-cerebro/SearchTab.tsx:105 `setChunkHits(await searchNotebookChunks(term, activeNotebookId ?? null));`; src/services/notebookSearchService.ts:65 `p_notebook_id: notebookId ?? '',`. O parametro e uuid: supabase/migrations/20261127170000_hybrid_search_notebook.sql:66 `p_notebook_id uuid` e types.ts:17533 `p_notebook_id: string` (obrigatorio). O corpo aceita null: migration linha 90 `AND (p_notebook_id IS NULL OR col.knowledge_base_id = p_notebook_id)`. Executei no banco oficial `select ''::uuid` -> `invalid input syntax for type uuid: ""`. Estado inicial e mesmo sem notebook: src/stores/cerebroStore.ts:57 `activeNotebookId: null` (persistido, linha 102). Consumidor real: src/pages/SuperCerebroPage.tsx:231 <SearchTab /> (rota em src/App.tsx:407). Baixei de critico para alto: handleSearch (SearchTab.tsx:114-157) roda a edge cerebro-query em paralelo, entao a resposta do chat ainda aparece; o que quebra sempre e o bloco "Trechos encontrados", que vira a linha vermelha de SearchTab.tsx:319.

### AiStudio lê `answer`, mas cerebro-query devolve `response` — asserção de tipo sobre dado não validado

`src/components/super-cerebro/notebook/AiStudio.tsx:36`

**Defeito.** `askCerebro` faz `return data as CerebroResult` com `CerebroResult = { answer, citations }`, mas o corpo da edge tem a chave `response` (nunca `answer`). O cast silencia o TypeScript; em runtime `summary.answer` é `undefined` e o `CitedMarkdown` recebe texto vazio. É um segundo defeito independente do 500: corrigir só a ordem dos argumentos do jsonResponse deixa o painel renderizando uma caixa vazia, sem erro nenhum.

**O que o usuário vê.** Super Cérebro › Studio › "Gerar": depois de o 500 ser corrigido, o spinner some e aparece a moldura cinza do resumo sem uma linha de texto — o usuário conclui que a IA não achou nada na nota.

**Evidência.** AiStudio.tsx:26-29 `interface CerebroResult { answer: string; citations: Citation[] }`; :36 `return data as CerebroResult;`; :82 `<CitedMarkdown text={summary.answer} citations={summary.citations} />`. Outro lado: supabase/functions/cerebro-query/index.ts:301-308 devolve `{ response: result.content || result.error, citations, facts_loaded, rag_reranked, tokens, cost_usd }`. Os demais consumidores leem a chave certa: src/components/super-cerebro/SearchTab.tsx:143 `data?.response || 'Sem resposta'`.

**Correção.** Renomear o campo para `response` na interface e no render (ou mapear `answer: data.response`), e validar o shape antes do cast.

**Refutador.** Conferido dos dois lados. AiStudio.tsx:26-29 `interface CerebroResult { answer: string; citations: Citation[] }`, :36 `return data as CerebroResult`, :82 e :100 `summary.answer` / `questions.answer`. A edge devolve `response` (cerebro-query/index.ts:302 `response: result.content || result.error`), nunca `answer`. Os outros consumidores leem a chave certa: SearchTab.tsx:142-143 `const data = body as { response?: string ... }; setSearchResults(data?.response || 'Sem resposta')` e BrainSandboxTab.tsx:51 `response: data?.response`. É defeito independente do 500, hoje mascarado por ele.

### BookmarksPanel apaga TODOS os favoritos enquanto as notas ainda carregam (ou se a leitura falha)

`src/components/super-cerebro/notebook/BookmarksPanel.tsx:36`

**Defeito.** `useNotes` devolve `undefined` enquanto carrega e quando a query estoura (listNotes faz `throw error`), e o componente faz `const { data: notes = [] }`. Na PRIMEIRA renderizacao o useMemo ja chama `pruneBookmarks(activeNotebookId, new Set([]))` com o conjunto vazio; pruneBookmarks filtra tudo e PERSISTE a lista vazia no localStorage. Nao e so leitura: e escrita destrutiva disparada por estado de loading.

**O que o usuário vê.** Tela Super Cerebro > Notebook > aba Favoritos (src/pages/SuperCerebroPage.tsx). O usuario tem 8 notas favoritadas, abre o painel: no primeiro frame (notas ainda nao chegaram) os 8 ids sao removidos do localStorage e gravados como `[]`; a tela mostra 'Nenhum favorito ainda' e os favoritos nao voltam nem depois que as notas carregam, nem apos recarregar a pagina. O mesmo acontece a cada troca de notebook e sempre que a leitura de notebook_notes falha por RLS/rede.

**Evidência.** BookmarksPanel.tsx:20 `const { data: notes = [] } = useNotes(activeNotebookId);` + :33-41 `const validIds = new Set(notes.map(n => n.id)); const ids = pruneBookmarks(activeNotebookId, validIds);` — do outro lado, src/services/bookmarksService.ts:56-60 `const filtered = current.filter(id => validIds.has(id)); if (filtered.length !== current.length) persist(notebookId, filtered);` e src/services/notesService.ts:368-375 (`useQuery` sem initialData) + :69 `if (error) throw error;`

**Correção.** So podar depois que a lista chegou de fato: usar `const { data: notes, isSuccess } = useNotes(...)` e executar pruneBookmarks apenas quando `isSuccess && notes` (exibindo os ids crus enquanto carrega). Tambem vale proteger pruneBookmarks contra `validIds.size === 0`.

**Refutador.** Conferi o codigo: BookmarksPanel.tsx:20 `const { data: notes = [] } = useNotes(activeNotebookId)`; :33-41 o useMemo chama `pruneBookmarks(activeNotebookId, new Set(notes.map(n=>n.id)))` em TODA renderizacao em que `notes` muda de identidade; bookmarksService.ts:56-60 `const filtered = current.filter(id => validIds.has(id)); if (filtered.length !== current.length) persist(...)` — escrita destrutiva no localStorage. useNotes (notesService.ts:368-375) nao tem initialData/placeholderData e listNotes faz `if (error) throw error` (:74), entao em erro `data` fica undefined -> notes=[] -> grava []. CORRIJO a parte do 'primeiro frame': o SuperCerebroPage abre na aba 'workspace' (SuperCerebroPage.tsx:49 `useState('workspace')`) e NotebookWorkspace.tsx:35 ja usa a MESMA queryKey ['notes', activeNotebookId], entao ao clicar em Favoritos o cache costuma estar quente e `data` vem definido. Os dois gatilhos que sobrevivem sao reais: (a) falha de RLS/rede na leitura; (b) troca de notebook pelo NotebookSelector, que fica FORA das Tabs (SuperCerebroPage.tsx:168) e esta visivel na aba Favoritos — queryKey nova, `data` undefined, prune apaga os favoritos do notebook recem-escolhido. Rebaixo de critico para alto: a perda e de localStorage (favoritos), nao de dado em banco, e docs/auditoria-estado-2026-08/05-ui-agentes.md:115 ja registra que os favoritos sao so localStorage (o apagamento em si nao esta documentado).

### Canvas perde edições feitas durante o autosave: a resposta do servidor sobrescreve o estado local

`src/components/super-cerebro/notebook/CanvasEditor.tsx:73`

**Defeito.** O efeito de hidratação depende de `[canvas]` e reescreve `nodes`, `edges`, `viewport` e `name` sem checar se há edição pendente. `useUpdateCanvas.onSuccess` faz `qc.setQueryData(['canvas', row.id], row)` com a linha salva (que muda sempre, nem que seja por `updated_at`), então o efeito roda depois de todo salvamento e troca o estado local pelo snapshot que foi enviado. Tudo que o usuário mexeu entre o disparo do `persist()` e a resposta é descartado, e `dirtyRef.current = false` impede que o autosave tente de novo.

**O que o usuário vê.** Super Cérebro → notebook → canvas: o usuário arrasta o nó A, espera 900 ms (autosave dispara), e enquanto a requisição está em voo arrasta o nó B. Quando a resposta chega, o nó B volta para a posição antiga e o indicador mostra "Salvo". A mesma perda acontece com texto digitado no nome do canvas durante o round-trip. Nenhum aviso.

**Evidência.** src/components/super-cerebro/notebook/CanvasEditor.tsx:73-96 `useEffect(() => { if (!canvas) return; setName(canvas.name); setNodes((canvas.nodes ?? []).map(...)); setEdges(...); setViewport(...); dirtyRef.current = false; }, [canvas]);` e :120-124 `await updateCanvas.mutateAsync({...}); dirtyRef.current = false;`; src/services/canvasesService.ts:153-156 `onSuccess: (row) => { qc.setQueryData(['canvas', row.id], row); ... }`.

**Correção.** Hidratar uma vez por `canvas.id` (guardar o id já hidratado em ref) e não re-hidratar enquanto `dirtyRef.current` for true; ou remover o `setQueryData` do onSuccess e deixar o estado local como fonte durante a edição.

**Refutador.** Li o fio inteiro e fecha. src/components/super-cerebro/notebook/CanvasEditor.tsx:73-96: efeito com deps [canvas] que faz setName/setNodes/setEdges/setViewport a partir da linha e `dirtyRef.current = false` em :95, sem checar edição pendente; :120-124 persist() chama updateCanvas.mutateAsync e zera dirtyRef. src/services/canvasesService.ts:153-156 `onSuccess: (row) => { qc.setQueryData(['canvas', row.id], row); ... }` com a linha retornada por .select('*').single() — updated_at muda a cada save, então o objeto nunca é profundamente igual ao anterior e a referência troca, o efeito roda de novo e repõe exatamente o snapshot enviado. Tudo que o usuário mexeu entre o disparo e a resposta é descartado e o indicador :252-257 mostra 'Salvo' (dirtyRef false), sem aviso. O autosave :133-138 não tenta de novo porque depende de dirtyRef. Não achei nada que trate isso noutro ponto (sem optimistic update, sem guarda por canvas.id) nem menção em docs/ ou ESTADO-ATUAL.md.

### Excluir canvas de outro membro mostra toast verde sem apagar nada

`src/components/super-cerebro/notebook/CanvasesPanel.tsx:36`

**Defeito.** O delete não checa quantas linhas foram afetadas. A policy de DELETE de `notebook_canvases` é só do criador (`created_by = auth.uid()`), mas a de SELECT é de qualquer membro do workspace. Quando a RLS barra, o PostgREST devolve 204 sem erro, `error` é null, a mutation resolve e o componente dá `toast.success('Canvas excluído')`.

**O que o usuário vê.** Tela: Super Cérebro > Notebook > coluna esquerda 'Canvases'. O membro B abre um notebook compartilhado, vê o canvas criado pelo membro A, clica na lixeira, confirma 'A ação é irreversível', recebe 'Canvas excluído' — e o canvas reaparece na lista no refetch seguinte. Ele acha que apagou e o dado continua lá.

**Evidência.** CanvasesPanel.tsx:34-36 `await deleteCanvas.mutateAsync({ id, notebookId }); ... toast.success("Canvas excluído")` · src/services/canvasesService.ts:164-168 `.from('notebook_canvases').delete().eq('id', input.id); if (error) throw error;` (só olha `error`, não pede `count`) · supabase/migrations/20260723104301_1b5a5372-2487-4507-a5b6-544025ae034c.sql:67-69 `CREATE POLICY "canvases_delete_owner" ... FOR DELETE USING (created_by = auth.uid())` vs :26-34 `canvases_select_members` (qualquer membro do workspace lê).

**Correção.** Pedir `{ count: 'exact' }` no delete (ou `.select('id')`) e tratar 0 linha como falha: lançar erro e mostrar 'você não é o criador deste canvas'.

**Refutador.** Confirmado, e pior do que o relatado — mas a policy citada está desatualizada. CanvasesPanel.tsx:34-36 `await deleteCanvas.mutateAsync(...); ... toast.success("Canvas excluído")`; canvasesService.ts:164-168 delete só olha `error`, sem `count`/`.select()`. A migration citada (20260723104301...sql:67-69, `canvases_delete_owner USING (created_by = auth.uid())`) NÃO é o que está em produção: `supabase_db_list_policies(notebook_canvases)` devolve `notebook_canvases_member_delete USING ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `notebook_canvases_member_select USING (workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid())`. Como canvasesService.ts:111-115 grava só `created_by: uid` e deixa `user_id` NULL (a coluna existe em prod, nullable), o DELETE não casa nem para o próprio criador se ele não for admin do workspace: PostgREST devolve 204, error null, toast verde, nada apagado. Atenua: `notebook_canvases` tem 0 linhas em produção (feature não usada ainda).

### Gerar mockup entrega o produto recortado (ou a foto original) rotulado como 'Mockup-final' — a composição com o fundo nunca acontece

`src/components/tools/mockup/MockupTab.tsx:37`

**Defeito.** A edge function `product-mockup` devolve DUAS imagens (`product_clean` + `background_generated`) e instrui explicitamente o front a compor as duas no canvas. O MockupTab lê só `data.product_clean` e o exibe como resultado final; o `background_generated` é descartado e o campo 'Prompt de background' não tem efeito nenhum na imagem mostrada. Além disso, quando a função roda sem `hfToken`, ela devolve `product_clean = product_image_base64` (a foto original, intocada) com `steps: []`, e o componente mesmo assim dispara toast de sucesso.

**O que o usuário vê.** Usuário sobe a foto de uma caneca, escreve 'studio lighting, white gradient' no prompt de background e clica 'Gerar mockup'. A lista de passos mostra 'background_generation · ok (FLUX.1-schnell)', aparece o toast verde 'Mockup gerado', e a imagem entregue é apenas a caneca recortada sobre fundo transparente — sem o fundo que ele pediu. Sem token HF configurado, ele recebe de volta exatamente a mesma foto que subiu, sem nenhum passo listado e com o mesmo toast de sucesso. Tela: aba de mockup em src/components/tools/mockup/MockupTab.tsx (ferramentas de produto).

**Evidência.** src/components/tools/mockup/MockupTab.tsx:37-39 `setResultUrl(base64ToDataUrl(data.product_clean)); setSteps(data.steps); toast.success("Mockup gerado");` e :79 `<ResultImage src={resultUrl} label="Mockup-final" />`. OUTRO LADO — supabase/functions/product-mockup/index.ts:147-155 `return jsonResponse({ product_clean: cleanProductBase64, background_generated: bgBase64, ... note: 'Composite product onto background in frontend using canvas API', ... })` (com o comentário em :150-151 'In production, composite product onto generated background / For now, return both images for frontend compositing'); :88 `let cleanProductBase64 = product_image_base64;` + :89 `if (hfToken) {` e :166-170 `return jsonResponse({ product_clean: cleanProductBase64, steps, cost_usd: 0 })` — sem token, devolve a original com steps vazio. O tipo em src/services/productMockupService.ts:38-42 `GenerateMockupResult` nem declara `background_generated`.

**Correção.** Compor `product_clean` sobre `background_generated` no canvas antes de exibir (ou mover a composição para a edge), e tratar `steps` vazio / ausência de `background_generation: ok` como falha em vez de toast de sucesso.

**Refutador.** Conferi os dois lados, linha a linha, e bate. Front: src/components/tools/mockup/MockupTab.tsx:37-39 `setResultUrl(base64ToDataUrl(data.product_clean)); setSteps(data.steps); toast.success("Mockup gerado");` e :79 `<ResultImage src={resultUrl} label="Mockup-final" />`; `background_generated` não aparece em nenhum ponto do arquivo (82 linhas, li inteiro) nem no tipo src/services/productMockupService.ts:38-42. Edge: supabase/functions/product-mockup/index.ts:147-155 devolve `product_clean` + `background_generated` + `note: 'Composite product onto background in frontend using canvas API'`, com o comentário :145-146 'For now, return both images for frontend compositing'; :88 `let cleanProductBase64 = product_image_base64;` + :89 `if (hfToken) {` e :166-170 `return jsonResponse({ product_clean: cleanProductBase64, steps, cost_usd: 0 })` — sem token HF volta a foto original com `steps: []`, e MockupTab:39 dispara `toast.success` igual. Tela alcançável: src/pages/ToolsPage.tsx:702 `<ProductMockupPanel />` → src/components/tools/ProductMockupPanel.tsx:41 `<MockupTab />`. Não depende de banco nem de dado, então acontece em toda chamada. Não achei isso em docs/ (docs/auditoria-funcionalidades-2026-11/02-inteligencia-modelos.md:107 só registra o pipeline como existente).

### Botão "Salvar" do canvas de workflow não grava nada; a aba salva o pipeline de exemplo no lugar do canvas do usuário

`src/components/workflows/WorkflowCanvas.tsx:392`

**Defeito.** handleSave apenas chama store.markClean(), que só faz `set({ isDirty: false })` — nenhuma escrita em banco. Pior: a aba que envolve o canvas mantém um segundo estado (canvasNodes/canvasEdges inicializado com um pipeline hardcoded) e é esse estado que vai para o banco; o <WorkflowCanvas /> é renderizado sem props e lê do zustand store, que ninguém sincroniza. Carregar um workflow salvo também não repinta o canvas (handleLoad só altera o estado da aba).

**O que o usuário vê.** Tela: Workflows → aba Canvas. O usuário arrasta blocos, liga saídas e entradas, vê "● Não salvo", clica em "💾 Salvar": o marcador some (parece salvo) e nada foi gravado — ao recarregar a página o canvas volta vazio. Se em vez disso usar o botão "Salvar/Atualizar" do topo da aba, o que é gravado em `workflows`/`workflow_steps` é o pipeline de demonstração (Planner → Researcher/Retriever → Critic → Executor), não os blocos que ele montou; o auto-save de 3s regrava esse mesmo pipeline de exemplo.

**Evidência.** src/components/workflows/WorkflowCanvas.tsx:392-394 `const handleSave = useCallback(async () => { store.markClean(); }, [store]);`. src/stores/workflowStore.ts:106 `markClean: () => set({ isDirty: false })` (nenhuma action do store escreve no banco). src/components/workflows/WorkflowCanvasTab.tsx:36-50 `const defaultCanvasNodes: CanvasNode[] = [{ id: 'n1', type: 'planner' ... }]`, :53-54 `useState<CanvasNode[]>(defaultCanvasNodes)`, :61-70 `saveCanvas(canvasName, canvasNodes, canvasEdges, ...)`, :218 `<WorkflowCanvas />` sem props.

**Correção.** Fazer o canvas e a aba usarem uma única fonte: ler `useWorkflowStore().nodes/edges` em WorkflowCanvasTab para montar o payload de saveCanvas, e no handleLoad chamar `store.setWorkflow(id, name, nodes, edges)`; o handleSave interno deve chamar a persistência e só então markClean.

**Refutador.** WorkflowCanvas.tsx:392-394 `const handleSave = useCallback(async () => { store.markClean(); }, [store])`, ligado ao botão "💾 Salvar" (linhas 254-257 via prop onSave em :434). workflowStore.ts:106 `markClean: () => set({ isDirty: false })` e nenhuma action do store escreve no banco. `export function WorkflowCanvas()` (:272) não aceita prop nenhuma e lê do zustand (:273); WorkflowCanvasTab.tsx:218 renderiza `<WorkflowCanvas />` sem props, enquanto seu próprio estado nasce do pipeline hardcoded (:36-50, :53-54) e é esse que vai para saveCanvas (:66) e para o auto-save (:86-91). handleLoad (:93-103) só mexe no estado da aba. O store não tem middleware persist (workflowStore.ts:56-65, nodes: []), então recarregar zera o canvas. Aba renderizada em WorkflowsPage.tsx:430.

### Metade das frequências do agendador de workflows viola CHECK do banco e falha em toda tentativa

`src/components/workflows/WorkflowSchedulerTab.tsx:56`

**Defeito.** O dropdown oferece as chaves `every-5m`, `hourly`, `daily`, `weekly` e a chave é enviada como frequência com um cast que silencia o compilador (`selCron as ScheduleFrequency`). `ScheduleFrequency` só aceita once|interval|cron|daily|weekly|monthly, e a tabela tem CHECK com exatamente esse conjunto. Logo, `every-5m` e `hourly` são rejeitados pelo Postgres (23514) em 100% das tentativas. Além disso, mesmo que passassem, `createSchedule` não calcula `next_run_at` para essas frequências — a linha nasceria com `next_run_at` nulo e o `cron-executor`, que seleciona por `.lte('next_run_at', now)`, nunca a pegaria.

**O que o usuário vê.** Aba "Agendamento" dos Workflows: o dono escolhe um workflow, escolhe "A cada 5 min" (ou "A cada hora"), clica em "Agendar" e recebe um toast de erro com texto de constraint do Postgres. Nenhum agendamento é criado. Só "Diariamente (9h)" e "Semanal (seg 9h)" funcionam — 2 das 4 opções do menu são mortas.

**Evidência.** src/components/workflows/WorkflowSchedulerTab.tsx:19-23 define a chave `'every-5m'` e :24 `hourly`; :56 `frequency: selCron as ScheduleFrequency`. src/services/types/cronSchedulerTypes.ts:5-11 `export type ScheduleFrequency = 'once' | 'interval' | 'cron' | 'daily' | 'weekly' | 'monthly';`. src/services/cronSchedulerService.ts:233-243 só preenche `next_run_at` para once/cron/interval/daily/weekly/monthly. Outro lado (MCP SUPABASE FATOR X V2): `select pg_get_constraintdef(oid) from pg_constraint where conrelid='public.cron_schedules'::regclass and contype='c'` -> `cron_schedules_frequency_check: CHECK ((frequency = ANY (ARRAY['once','interval','cron','daily','weekly','monthly'])))`.

**Correção.** Enviar `frequency: 'cron'` com o `cron_expression` que o próprio mapa já tem (`*/5 * * * *`, `0 * * * *`, ...) — o caminho 'cron' do `createSchedule` já calcula `next_run_at` a partir da expressão — e remover o cast.

**Refutador.** Conferi o arquivo todo e o banco. WorkflowSchedulerTab.tsx:19-36 define as chaves 'every-5m', 'hourly', 'daily', 'weekly'; :118-119 usa essas chaves como `value` do SelectItem; :56 envia `frequency: selCron as ScheduleFrequency`. O valor vai direto para a coluna: cronSchedulerService.ts:232-244 (`createSchedule`) faz `.insert({... frequency: input.frequency ...})` em `cron_schedules`, sem mapeamento. Banco (MCP FATOR X V2): `cron_schedules_frequency_check: CHECK (frequency = ANY (ARRAY['once','interval','cron','daily','weekly','monthly']))`. Logo 'every-5m' e 'hourly' são rejeitadas (23514) sempre; o `catch` em :66-68 mostra o toast de erro do Postgres. Confirma também o segundo braço: nenhum ramo de `createSchedule` (241-245) preenche next_run_at para essas chaves.

### Botão "Replay" do time-travel sempre falha em execução concluída e, quando funciona, retoma do checkpoint errado

`src/components/workflows/WorkflowTimeTravelPanel.tsx:267`

**Defeito.** `handleResume(checkpointId)` busca o checkpoint clicado mas chama `recoverExecution(executionId)`, que (a) lança `Cannot recover execution in status: <status>` para qualquer execução que não esteja `running` ou `paused` — ou seja, para toda execução `completed`/`failed`, que é o caso normal de quem abre o depurador; e (b) quando passa, retoma do ÚLTIMO checkpoint com status 'completed' (`getLastCheckpoint`), não do step que o usuário escolheu. O checkpoint clicado só é repassado ao callback opcional `onResumeFrom`, que o único consumidor nem informa.

**O que o usuário vê.** Workflows › histórico de execuções › "Ver timeline" (src/components/workflows/WorkflowRunsHistory.tsx:90, montado em src/pages/WorkflowsPage.tsx:444): o usuário seleciona o step #3 de uma run concluída e clica em Replay; aparece a faixa vermelha com a mensagem em inglês "Cannot recover execution in status: completed". Em run pausada, o replay começa do último step em vez do #3 escolhido.

**Evidência.** WorkflowTimeTravelPanel.tsx:267-275 `const cp = await getCheckpoint(checkpointId); await recoverExecution(executionId); onResumeFrom?.(cp);`. src/services/workflowCheckpointService.ts:377-389 `if (execution.status !== 'running' && execution.status !== 'paused') { throw new Error(`Cannot recover execution in status: ${execution.status}`); } const lastCheckpoint = await getLastCheckpoint(executionId);`. WorkflowRunsHistory.tsx:90-93 monta o painel só com `executionId` e `onForkCreated` — sem `onResumeFrom`.

**Correção.** Ou retomar de fato do checkpoint escolhido (passar checkpointId para o serviço) ou desabilitar o botão Replay quando `execution.status` não for running/paused, com rótulo explicando por quê.

**Refutador.** Confirmado nos três pontos. WorkflowTimeTravelPanel.tsx:267-274 `const cp = await getCheckpoint(checkpointId); await recoverExecution(executionId); onResumeFrom?.(cp);`. workflowCheckpointService.ts:377-391: `if (execution.status !== 'running' && execution.status !== 'paused') throw new Error(\`Cannot recover execution in status: ${execution.status}\`)` e depois `const lastCheckpoint = await getLastCheckpoint(executionId)` — o checkpointId escolhido não entra no serviço. Conferi a objeção de "cenário que a UI não permite": o botão Replay é renderizado para qualquer entry selecionada (:654 `{isSelected && (` ... :670-693), sem gate por status da execução. O erro aparece na faixa de :479-482 (em inglês, texto do `throw`). WorkflowRunsHistory.tsx:88-93 monta o painel só com `executionId` e `onForkCreated`, sem `onResumeFrom`, e é montado em WorkflowsPage.tsx:444-446 (aba runs).

### Cofre de credenciais: insert sem workspace_id/user_id — a RLS barra TODA criação

`src/services/credentialVaultService.ts:101`

**Defeito.** createCredential monta o insert em credential_vault sem workspace_id e sem user_id. No banco as duas colunas são nullable e NÃO têm default nem trigger (verificado por MCP: 0 triggers em credential_vault), e a policy de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Com workspace_id NULL o predicado é NULL → nunca verdadeiro → o insert é recusado em 100% das chamadas vindas do front (role authenticated). A tela de cofre nunca consegue armazenar credencial.

**O que o usuário vê.** Admin abre /automation (AutomationCenterPage) → aba do cofre → escolhe um template, preenche e clica "Armazenar no cofre" (CredentialVaultPanel.tsx:269 → salvar() em :79). Sempre volta o toast "Falha ao armazenar credencial" com erro de RLS; o segredo já foi gravado no Vault por encryptData (linha 94), então sobra um secret órfão no vault a cada tentativa.

**Evidência.** src/services/credentialVaultService.ts:101-121 → `.from('credential_vault').insert({ name, description, credential_type, service_name, encrypted_data, status, ..., created_by: userId })` — nenhum workspace_id/user_id. Banco (MCP, projeto qdlnzopxrlsoljcrcmzv): policy `credential_vault_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema.columns: workspace_id is_nullable=YES, column_default=null; user_id is_nullable=YES, column_default=null. Consumidor: src/components/automation/CredentialVaultPanel.tsx:70-90.

**Correção.** Preencher workspace_id (via getWorkspaceId(), como crmService faz) e user_id = auth.uid() no insert, e usar `.select().single()` para que 0 linha vire erro visível.

**Refutador.** Conferi os dois lados. src/services/credentialVaultService.ts:102-119 — `.from('credential_vault').insert({ name, description, credential_type, service_name, encrypted_data, status, expires_at, rotation_interval_days, last_rotated_at, next_rotation_at, allowed_agents, allowed_workflows, access_count, tags, created_by: userId })`: nenhum workspace_id, nenhum user_id (as duas colunas existem em types.ts:4982/4983 e no Insert em :5007/:5008, ambas opcionais). Banco (MCP qdlnzopxrlsoljcrcmzv): policy `credential_vault_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema: workspace_id e user_id is_nullable=YES e column_default=null; `pg_trigger` em credential_vault devolveu 0 linhas (sem trigger que preencha). Com workspace_id NULL o IN é NULL → insert recusado em toda chamada do front. Consumidor real: src/components/automation/CredentialVaultPanel.tsx:70-87 (salvar → createCredential) com o botão "Armazenar no cofre" em :269; a tabela está com 0 linhas em produção, coerente. Dois reparos na redação do achado, que não derrubam o defeito: (a) a "correção" pede acrescentar `.select().single()`, que já existe em :120-121; (b) o secret órfão no Vault é real — encryptData roda antes, em :94.

### "Replicar execução" falha sempre: insert em execution_history sem workspace_id/user_id que a RLS exige

`src/services/executionHistoryService.ts:53`

**Defeito.** `replayExecution` chama `startExecution`, que insere em `execution_history` preenchendo apenas `created_by`. A policy de INSERT em produção exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`. Como o insert não envia `workspace_id` nem `user_id`, ambos ficam NULL, `NULL IN (...)` não é verdadeiro e o PostgREST recusa com violação de RLS em toda chamada — o botão nunca funcionou.

**O que o usuário vê.** Tela Central de Automação → Histórico de execuções (`ExecutionHistoryPanel`), diálogo 'Timeline de execução'. O usuário clica em 'Replicar execução' e recebe o toast vermelho 'Erro ao replicar' com a mensagem de violação de RLS; nenhuma execução é criada. Vale para qualquer usuário, inclusive admin do workspace.

**Evidência.** src/services/executionHistoryService.ts:51-68 `.from('execution_history').insert({ execution_type, source_id, source_name, status: 'running', trigger, input_data, steps: [], tokens_used: 0, cost_brl: 0, parent_execution_id, tags, created_by })` — sem `workspace_id` e sem `user_id`. Banco (pg_policies): `execution_history_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`. information_schema.columns confirma que `execution_history` tem `workspace_id` e `user_id` (ambos nullable, sem default) além de `created_by`. Chamada: src/components/automation/ExecutionTimelineDialog.tsx:57 `await replayExecution(execution.id);`.

**Correção.** Em `startExecution`, resolver o workspace atual (mesmo resolvedor usado em `knowledgeService.resolveWorkspaceIdAtual`) e enviar `workspace_id` + `user_id: userData?.user?.id` no insert.

**Refutador.** Confirmado e mais forte do que o achado diz. src/services/executionHistoryService.ts:51-68 insere só `created_by: userData?.user?.id` (:65), sem `workspace_id` nem `user_id`. Banco: `execution_history_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; relrowsecurity=true; zero triggers de usuário na tabela, então nada preenche as colunas (ambas nullable, sem default). Com workspace_id NULL o primeiro conjunto é NULL → nunca verdadeiro, logo falha para QUALQUER usuário, admin inclusive — a ressalva do achado está certa. Chamador real: src/components/automation/ExecutionTimelineDialog.tsx:57 `await replayExecution(execution.id)`, renderizado por src/components/automation/ExecutionHistoryPanel.tsx:147. `execution_history` tem 0 linhas em produção, coerente com 'nunca funcionou'.

### FK de agent_installed_skills aponta para skill_registry_old (0 linhas) enquanto o catálogo usa skill_registry (72 linhas)

`src/services/skillsRegistryService.ts:145`

**Defeito.** listSkills lê o catálogo de `skill_registry`, mas a única FK de agent_installed_skills.skill_id referencia `skill_registry_old`, que está vazia. Mesmo com a RLS do insert resolvida, gravar qualquer skill do catálogo viola a FK (23503), porque nenhum id de skill_registry existe em skill_registry_old.

**O que o usuário vê.** Mesmo fluxo do painel 'Instalar em um agente': a instalação não tem como funcionar nem depois de corrigir workspace_id/user_id — o erro apenas troca de RLS para violação de chave estrangeira. O operador vê 'Falha ao instalar skills' sem entender o motivo.

**Evidência.** src/services/skillsRegistryService.ts:45-50 (`.from('skill_registry')`) vs :153-156 (`.from('agent_installed_skills').upsert(...)`). Banco: pg_get_constraintdef = 'FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE' (única FK da tabela); SELECT count(*) FROM skill_registry = 72, FROM skill_registry_old = 0, ids em ambas = 0.

**Correção.** Migrar a FK para skill_registry(id) (dropar e recriar apontando para a tabela nova) no mesmo movimento em que o catálogo passou a ser skill_registry.

**Refutador.** O contrato está quebrado como descrito, mas o efeito afirmado não é observável hoje. Conferi: skillsRegistryService.ts:45-46 lê `.from('skill_registry')`; pg_constraint (contype='f') devolve UMA única FK em agent_installed_skills: 'FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE'; count skill_registry = 72, skill_registry_old = 0. Logo nenhum id do catálogo satisfaz a FK. Correção ao achado: a gravação morre antes, na RLS (achado anterior, mesma linha 152-156), então o 23503 nunca chega à tela — é defeito latente atrás de outro, não uma segunda causa de falha visível. Baixei de crítico para alto por isso.

### Embed skill_registry(*) sem FK: a lista de skills instaladas nunca carrega (PGRST200) e o painel esconde o erro

`src/services/skillsRegistryService.ts:184`

**Defeito.** getInstalledSkills usa `.select('skill_id, skill_registry(*)')` em agent_installed_skills, mas não existe relação entre essa tabela e skill_registry (a FK vai para skill_registry_old). PostgREST responde PGRST200 e a consulta inteira falha. O painel só renderiza QueryErrorState para o erro do catálogo; o erro da consulta de instaladas é descartado (nenhum `error` é lido da segunda useQuery).

**O que o usuário vê.** Painel 'Instalar em um agente': a linha de rodapé mostra sempre '0 já instalada(s)', nenhuma skill aparece como instalada, o botão 'Remover' nunca é exibido e o checkbox nunca é desabilitado — o operador reinstala o que já está lá sem nenhum aviso de falha.

**Evidência.** src/services/skillsRegistryService.ts:182-189 → `.from('agent_installed_skills').select('skill_id, skill_registry(*)')`. Consumidor: src/components/skills/SkillLibraryInstallPanel.tsx:65-71 (`queryFn: () => getInstalledSkills(agentId)`, sem desestruturar `error`) e :205 `const isInstalled = installedIds.has(skill.id)`. Banco: a única FK de agent_installed_skills é para skill_registry_old; types.ts (gerado) confirma em Relationships: referencedRelation: "skill_registry_old".

**Correção.** Corrigir a FK para skill_registry (ver achado anterior) ou fazer a leitura em duas etapas (ids + getSkillsByIds) e, enquanto isso, surfacear o erro dessa query no painel.

**Refutador.** Metade do achado confirmada, a consequência narrada não. Confirmado: skillsRegistryService.ts:182-187 `.from('agent_installed_skills').select('skill_id, skill_registry(*)')`; abri o campo Relationships em src/integrations/supabase/types.ts:616-623 — a única entrada é { foreignKeyName: 'agent_installed_skills_skill_id_fkey', referencedRelation: 'skill_registry_old' }, batendo com pg_constraint; skill_registry é tabela (relkind 'r'), não view com dependência inferível, então PostgREST não tem como resolver o embed. Erro engolido também confirmado: SkillLibraryInstallPanel.tsx:65-69 não desestrutura `error`, :165 só renderiza QueryErrorState para o erro do catálogo, :282 imprime `${installedIds.size} já instalada(s)`; e App.tsx:169-188 não define throwOnError, então o erro fica na query e não sobe para o ErrorBoundary. Derrubo o cenário: com agent_installed_skills em 0 linhas e todo insert barrado pela RLS, '0 já instalada(s)' é também o valor verdadeiro — o operador não 'reinstala o que já está lá'. Sobra a consulta sempre quebrada e o erro invisível.

### Vínculo manual template↔skill é rejeitado pela RLS em toda chamada (insert sem workspace_id/user_id)

`src/services/templateSkillLinkService.ts:223`

**Defeito.** `addManualTemplateSkillLink` faz upsert em `template_skill_links` sem `workspace_id` nem `user_id`. A policy `template_skill_links_member_insert` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`; com `workspace_id` NULL o predicado `NULL IN (...)` nunca é verdadeiro, e não há default nem trigger que preencha essas duas colunas. A inserção falha para qualquer usuário autenticado, inclusive admin.

**O que o usuário vê.** Galeria de skills do template (ação 'vincular skill ao template'): o vínculo manual nunca é gravado — o usuário recebe o erro de RLS a cada tentativa. É também a causa de a tela 'Curadoria recente' (RecentCurationsPanel, deste lote) nunca ter conteúdo: a tabela está vazia em produção (0 linhas medidas agora via MCP), então o feed e o botão 'Restaurar todas' nunca aparecem.

**Evidência.** src/services/templateSkillLinkService.ts:223-238 `.from('template_skill_links').upsert({ template_id, skill_id, score: 1, reason, is_strong_match: true, department_match: false, matched_keywords: [], origin: 'manual', deleted_at: null, deleted_by: null }, { onConflict: 'template_id,skill_id' })` (sem workspace_id/user_id). Banco (MCP FATOR X V2): policy `template_skill_links_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; defaults de `workspace_id`/`user_id` = NULL; trigger `template_skill_links_set_actor` preenche só created_by/updated_by/deleted_by; `select count(*) from template_skill_links` = 0.

**Correção.** Enviar `workspace_id` (do workspace corrente) e `user_id` (auth.uid()) no payload do upsert, ou ajustar o trigger `template_skill_links_set_actor` para preenchê-los antes do check da RLS.

**Refutador.** Confirmado nos dois lados. Código: templateSkillLinkService.ts:223-238 `.from('template_skill_links').upsert({ template_id, skill_id, score, reason, is_strong_match, department_match, matched_keywords, origin: 'manual', deleted_at: null, deleted_by: null }, { onConflict: 'template_id,skill_id' })` — sem workspace_id e sem user_id. Banco (MCP FATOR X V2): `template_skill_links_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND (...))`; `workspace_id` e `user_id` com column_default NULL; trigger `trg_template_skill_links_actor` → `template_skill_links_set_actor()` só atribui created_by/updated_by/deleted_by; RLS ligada (relrowsecurity=true). Com workspace_id NULL o primeiro conjunto é NULL → nunca verdadeiro, então falha para QUALQUER usuário, admin inclusive. Há consumidor real: TemplateLinkedSkillsPanel.tsx:125 `addManualTemplateSkillLink(template.id, skillId)`, montado em src/pages/AgentTemplatesPage.tsx:490. Medição que fecha o caso: `select count(*) from template_skill_links` = 0 e `origin='manual'` = 0. Subi para alto: é a funcionalidade inteira morta e a causa raiz dos achados 1 e 2 deste lote.

### notification-sender reporta sucesso para push e sms sem enviar nada; composer conta como enviado

`supabase/functions/notification-sender/index.ts:124`

**Defeito.** O `switch` de canais só trata email, whatsapp, slack, in_app e webhook. O ramo `default` atribui `sendResult = { success: true }` com o comentário 'Log only for unsupported channels' e a função responde HTTP 200 com `success: true`. Como `sendNotificationViaEF` só lança quando `invoke` devolve `error` (não-2xx), push e sms voltam como sucesso para o front, que incrementa o contador de sucesso sem olhar o corpo da resposta.

**O que o usuário vê.** Tela Central de Automação → Notificações (`NotificationCenterPanel`), botão 'Composer Multi-Canal'. O usuário marca o canal 'sms' (ou 'push'), digita +5511999999999, clica em 'Enviar para 1 canal(is)' e recebe o toast 'Envio multi-canal concluído — 1 sucesso(s), 0 falha(s)'. Nenhuma mensagem foi despachada; a linha em `notifications` fica com status 'sent'. O usuário acredita que o aviso chegou.

**Evidência.** supabase/functions/notification-sender/index.ts:124-125 `default: sendResult = { success: true }; // Log only for unsupported channels` e :169-170 `status: sendResult.success ? 200 : 500`. Lado do front: src/components/automation/MultiChannelComposer.tsx:22 `const CHANNELS: NotificationChannel[] = ['email', 'whatsapp', 'slack', 'push', 'sms', 'in_app', 'webhook'];` e :90-98 `await sendNotificationViaEF({...}); results.push({ channel, ok: true });` — nenhum teste do payload retornado. src/services/notificationEngineService.ts:338-345 só lança em `error` de transporte e devolve `data` sem validar (e o tipo declara `ok: boolean` em src/services/types/notificationTypes.ts:111 enquanto a edge devolve `success`, então `.ok` seria sempre `undefined` de qualquer forma).

**Correção.** Na edge, trocar o `default` por `sendResult = { success: false, error: 'canal não suportado: ' + channel }`; no composer, checar o resultado antes de `results.push({ ok: true })` (ou remover push/sms de `CHANNELS` enquanto não houver provedor).

**Refutador.** Confirmado inteiro, sem depender de estado de banco. supabase/functions/notification-sender/index.ts:124-125 `default: sendResult = { success: true }; // Log only for unsupported channels`; :143 grava `status: 'sent'`; :164/:170 responde `success: true` com HTTP 200. Front: src/components/automation/MultiChannelComposer.tsx:22 inclui 'push' e 'sms' em CHANNELS e :90-98 faz `await sendNotificationViaEF(...)` seguido de `results.push({ channel, ok: true })` sem olhar o payload; src/services/notificationEngineService.ts:338-345 só lança em `error` de transporte. O descasamento de tipo também é real: src/services/types/notificationTypes.ts:110-111 declara `ok: boolean` e a edge devolve `success`. Consumidor existe: src/components/automation/NotificationCenterPanel.tsx:153.

## P2 — médio

### Metadados da resposta em streaming mostram modelo e latência do turno anterior

`src/components/agent-builder/AgentPlayground.tsx:104`

**Defeito.** O callback `onComplete` lê `streaming.model`, `streaming.provider` e `streaming.latencyMs` do objeto capturado no render em que `sendMessage` foi criado — não do estado final do stream. No primeiro envio esses campos valem null/0; do segundo em diante carregam os valores do turno ANTERIOR e são gravados como metadados da mensagem recém-criada.

**O que o usuário vê.** No Playground do Agent Builder o usuário manda a 2ª mensagem; o rodapé da resposta exibe o provider/modelo e o tempo em segundos da 1ª resposta (ex.: "1.2s" de um turno que levou 8s). Na 1ª mensagem o rodapé simplesmente não aparece, porque latency_ms = 0 é falsy.

**Evidência.** src/components/agent-builder/AgentPlayground.tsx:103-107 `metadata: { model: streaming.model || undefined, provider: streaming.provider || undefined, latency_ms: streaming.latencyMs }` dentro de `onComplete` (:95), enquanto `streaming` vem de `useStreamingResponse()` no corpo do componente (:38); :308-313 renderiza `msg.metadata.latency_ms` e o badge de provider.

**Correção.** Expor esses valores no próprio callback do hook (ou ler de uma ref) em vez do estado capturado — o hook já conhece provider/model/latência ao finalizar o stream.

**Refutador.** Conferido nos dois lados. src/hooks/useStreamingResponse.ts:402 devolve `{ ...state, stream, reset, cancel }` — um snapshot novo a cada render, sem ref exposta — e chama `options.onComplete(fullText)` em :346 ANTES do setState final de :347-352. Em src/components/agent-builder/AgentPlayground.tsx o objeto `streaming` vem de :38 no corpo do componente e o callback :95-107 grava `model: streaming.model`, `provider: streaming.provider`, `latency_ms: streaming.latencyMs` da closure do render em que o clique ocorreu, ou seja do estado deixado pelo turno anterior (o `reset()` de :99 do hook zera o estado, mas não a closure já capturada). O rodapé renderiza esses campos em :310 e :312, e `latency_ms: 0` é falsy, então na 1ª resposta o tempo some. Consumidor: src/components/agent-builder/AgentBuilderLayout.tsx:311.

### Falha ao ler custos do Supabase é apresentada como custo zero medido

`src/components/agent-builder/modules/BillingModule.tsx:52`

**Defeito.** `useBillingData` captura qualquer falha da consulta a `usage_records`, mantém os zeros iniciais e grava a mensagem em `error`. O módulo lê só `totalWeek`, `avgDaily`, `projectedMonth`, `dailyUsage` e `projection` — nunca `billing.error` nem `billing.loading`. Erro de rede/RLS fica indistinguível de 'não houve gasto'.

**O que o usuário vê.** Tela: Agent Builder, módulo 'Uso & Custos'. Com a consulta falhando, os cards exibem 'Custo Semanal $0.00', 'Média Diária $0.00', 'Projeção Mensal $0' e o gráfico de breakdown vazio, sem nenhum aviso. O dono conclui que o agente não gastou nada no período.

**Evidência.** src/components/agent-builder/modules/BillingModule.tsx:44 `const billing = useBillingData(agent.id);`; :52-55 usa apenas `billing.totalWeek/avgDaily/projectedMonth`; nenhuma referência a `billing.error` em todo o arquivo · src/hooks/useBillingData.ts:154-162 `} catch (err) { ... setData((prev) => ({ ...prev, loading: false, error: err instanceof Error ? err.message : 'Failed to load billing data' })); }` (comentário na linha 156: 'Fallback to zeros instead of crashing').

**Correção.** Renderizar um estado de erro quando `billing.error` estiver preenchido e esqueleto enquanto `billing.loading`, em vez de formatar os zeros como medição.

**Refutador.** Confirmado: src/hooks/useBillingData.ts:154-162 captura a falha, mantém os zeros (spread de prev, cujo dailyUsage inicial é [], :41-50) e grava a mensagem em `error`; o comentário 'Fallback to zeros instead of crashing' está em :156. No módulo, grep por `billing.` em BillingModule.tsx devolve só :52, :53, :54, :180, :213, :530 — nenhuma referência a `billing.error` nem a `billing.loading`, e os cards de :143-149 formatam os zeros como medição. Mesma tela do achado anterior, mesma origem.

### KPI 'Interações/dia' é a constante ~340 enquanto o valor real medido é descartado

`src/components/agent-builder/modules/BillingModule.tsx:150`

**Defeito.** O card de resumo exibe o literal `'~340'` ao lado de três KPIs vindos do banco. O hook já calcula `interactionsPerDay` a partir de `trace_events` e o expõe, mas o componente nunca lê esse campo.

**O que o usuário vê.** Tela: Agent Builder, módulo 'Uso & Custos' (`src/pages/AgentBuilder.tsx:134`). Qualquer agente, com qualquer volume (inclusive zero interações), mostra 'Interações/dia ~340' na mesma faixa de cards que 'Custo Semanal' e 'Projeção Mensal'. O dono lê um número inventado como medição e dimensiona custo em cima dele.

**Evidência.** src/components/agent-builder/modules/BillingModule.tsx:150 `{ label: 'Interações/dia', value: '~340', color: 'nexus-purple' },` · src/hooks/useBillingData.ts:111-116 `const { count: traceCount } = await supabaseExternal.from('trace_events').select('*', { count: 'exact', head: true }).gte('created_at', weekAgo.toISOString()); const interactionsPerDay = Math.round((traceCount || 0) / 7);` — campo devolvido em `BillingData` e nunca consumido pelo módulo.

**Correção.** Trocar o literal por `billing.interactionsPerDay` (e mostrar '—' enquanto `billing.loading`).

**Refutador.** Conferido linha a linha: src/components/agent-builder/modules/BillingModule.tsx:150 `{ label: 'Interações/dia', value: '~340', color: 'nexus-purple' }`, no mesmo array dos três cards vindos do banco (:143-149). O hook calcula e expõe o valor (src/hooks/useBillingData.ts:111-116 e :149) e o módulo nunca lê `billing.interactionsPerDay` (grep por `billing.` no arquivo: só totalWeek, avgDaily, projectedMonth, dailyUsage, projection). As constantes de slider :49-50 já estão em docs/auditoria-estado-2026-08/05-ui-agentes.md:279, mas o literal do CARD de KPI não. Ressalva na correção: interactionsPerDay conta trace_events sem filtro de agente (useBillingData.ts:111-114), já apontado em docs/auditoria-funcionalidades-2026-11/01-agentes-skills.md:49 — trocar o literal por ele sem filtrar por agente troca um número falso por outro.

### Breakdown por categoria mostra 'NaN% do total' quando não há consumo na semana

`src/components/agent-builder/modules/BillingModule.tsx:217`

**Defeito.** `pct = (total / totalWeek) * 100` com `totalWeek === 0` resulta em `NaN`, impresso direto como `{pct.toFixed(0)}% do total` e passado ao `ProgressBar` (que gera `width: NaN%`). Sem registros em `usage_records` nos últimos 7 dias — o caso normal hoje — os quatro cards exibem NaN.

**O que o usuário vê.** Tela: Agent Builder, módulo 'Uso & Custos', faixa de cards 'LLM Tokens / Embeddings / Tool Calls / Storage'. Agente novo ou semana sem uso: cada card mostra '$0.00' e logo abaixo 'NaN% do total'.

**Evidência.** src/components/agent-builder/modules/BillingModule.tsx:213-225 `const total = billing.dailyUsage.reduce(...); const pct = (total / totalWeek) * 100; ... <ProgressBar value={pct} max={100} .../> <p ...>{pct.toFixed(0)}% do total</p>` · src/hooks/useBillingData.ts:106 `const totalWeek = dailyUsage.reduce((s, d) => s + d.total, 0);` (zero quando não há registro) · src/components/agent-builder/ui/ProgressBar.tsx:13 `const pct = Math.min(Math.max((value / max) * 100, 0), 100);` — NaN atravessa e vira `width: NaN%`.

**Correção.** `const pct = totalWeek > 0 ? (total / totalWeek) * 100 : 0;`

**Refutador.** Confirmado e é o estado permanente hoje. src/components/agent-builder/modules/BillingModule.tsx:217 `const pct = (total / totalWeek) * 100;` sem guarda, impresso em :225 `{pct.toFixed(0)}% do total` e passado ao ProgressBar em :224. Com sucesso da consulta, dailyUsage sempre tem os 7 dias zerados (src/hooks/useBillingData.ts:80-84) e totalWeek = 0 (:106) → 0/0 = NaN. usage_records tem 0 linhas no banco, então os quatro cards mostram 'NaN% do total' sempre, não só em agente novo. Em src/components/agent-builder/ui/ProgressBar.tsx:13 `Math.min(Math.max(NaN,0),100)` continua NaN → `width: NaN%`.

### Canais Bitrix24 e HF Space da tela violam o CHECK de deploy_connections — gravação impossível

`src/components/agent-builder/modules/DeployModule.tsx:107`

**Defeito.** `DEFAULT_CHANNELS` oferece `bitrix24` e `huggingface_space`, mas `deploy_connections_channel_check` só aceita api, whatsapp, web_chat, slack, email, telegram e discord. Qualquer toggle nesses dois canais dispara 23514 (check constraint violation) no upsert — e como o erro é descartado (`void`), a tela segue mostrando o canal como ativo.

**O que o usuário vê.** No Agent Builder → Deploy, o usuário ativa "Bitrix24", preenche o webhook e segue adiante achando que o canal está configurado. Nenhuma linha é criada em `deploy_connections`: o canal nunca aparece na página de Deployments e nunca recebe tráfego.

**Evidência.** Front — DeployModule.tsx:107-120: `{ id: 'ch-bitrix', channel: 'bitrix24', ... }` e `{ id: 'ch-hfspace', channel: 'huggingface_space', ... }`, gravados em DeployModule.tsx:234-240 (`channel: ch.channel`). Banco — constraint de `public.deploy_connections`: `deploy_connections_channel_check CHECK ((channel = ANY (ARRAY['api','whatsapp','web_chat','slack','email','telegram','discord'])))`.

**Correção.** Ou estender o CHECK em migration para incluir `bitrix24` e `huggingface_space`, ou não gravar esses dois canais em `deploy_connections` e deixar a tela dizer que eles ainda não persistem.

**Refutador.** Confirmado nos dois lados. Front: DeployModule.tsx:107-120 define `channel: 'bitrix24'` e `channel: 'huggingface_space'` em DEFAULT_CHANNELS, os toggles são renderizados no laço :360-381 e gravam em :234-240 com `channel: ch.channel`. Banco (pg_constraint, produção): `deploy_connections_channel_check CHECK ((channel = ANY (ARRAY['api','whatsapp','web_chat','slack','email','telegram','discord'])))` — 23514 nos dois, e o erro morre no `void` de :234. Duas correções ao achado: (i) o bitrix24 é remoção deliberada e documentada — docs/SUBSTITUICAO-BITRIX24.md §1 ('Conexão de canal ... Último resquício', migration 20261223220000_deploy_connections_sem_bitrix24.sql, já aplicada) e §5 diz que o catálogo da tela ainda mostra o canal; o `huggingface_space` não achei documentado em lugar nenhum. (ii) a configuração do canal não se perde: updateChannel grava antes em `agent.deploy_channels` via updateAgent (:226-227); o que falha é só o espelho em deploy_connections e, com ele, a listagem da DeploymentsPage. Por isso baixei de alto para medio.

### Sync de canal de deploy: upsert sem onConflict, sem user_id e com erro descartado

`src/components/agent-builder/modules/DeployModule.tsx:234`

**Defeito.** Três defeitos no mesmo `upsert`: (1) sem `onConflict` e sem `id`, o PostgREST resolve conflito pela PK `id`, e como não há unique em (agent_id, channel) cada toggle INSERE uma linha nova — a tabela acumula duplicatas do mesmo canal; (2) o insert não manda `user_id`, e a policy de INSERT exige `user_id = auth.uid()` OU admin do workspace (a coluna é nullable e não tem default), então para membro não-admin o insert é barrado por RLS; (3) o retorno é descartado com `void`, então nem o erro de RLS nem o de constraint chega ao usuário — o toggle fica verde na tela de qualquer jeito.

**O que o usuário vê.** No Agent Builder → Deploy, o usuário liga/desliga "Slack" três vezes. A tela mostra o canal ativo. Na página de Deployments (que lê `deploy_connections` via `listDeployments`/`listDeployedAgents`) ou aparecem três linhas duplicadas do mesmo canal, ou — se o usuário não for admin do workspace — não aparece nada, sem nenhum aviso de erro.

**Evidência.** Front — DeployModule.tsx:232-245: `getWorkspaceId().then((wsId) => { void fromTable('deploy_connections').upsert({ agent_id: agent.id, workspace_id: wsId, channel: ch.channel, status: ..., config: ch.config }); }).catch(() => { /* deploy_connections sync is best-effort */ })` — sem `onConflict`, sem `user_id`, retorno em `void`. Banco — constraints de `deploy_connections`: só `deploy_connections_pkey PRIMARY KEY (id)` (nenhum UNIQUE em agent_id/channel); policy `deploy_connections_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `information_schema.columns`: `user_id` default NULL, nullable YES. Consumidor — src/services/deploymentsService.ts:24-32 (`listDeployments`) e 88-92 (`listDeployedAgents`).

**Correção.** Passar `user_id` do usuário autenticado, usar `.upsert(..., { onConflict: 'agent_id,channel' })` com um UNIQUE correspondente na tabela, e tratar `{ error }` do upsert com toast em vez de `void`.

**Refutador.** Confirmo 2 dos 3 defeitos; o de RLS cai. (a) DUPLICATA — confirmado: DeployModule.tsx:234-240 faz `upsert({agent_id, workspace_id, channel, status, config})` sem `onConflict` e sem `id`; no banco os índices de deploy_connections são só `deploy_connections_pkey UNIQUE (id)` (pg_indexes) e a única constraint de chave é `deploy_connections_pkey PRIMARY KEY (id)` (pg_constraint), com `id default gen_random_uuid()` — cada toggle insere linha nova. Consumidor real: deploymentsService.ts:93-96 (listDeployedAgents) lido por src/pages/DeploymentsPage.tsx:48. (b) ERRO DESCARTADO — confirmado: o retorno vai em `void` (:234) e o `.catch` (:242-244) só cobre o getWorkspaceId, não o `{error}` do upsert. (c) RLS — REFUTADO: a policy `deploy_connections_member_insert` exige `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`, e `is_workspace_admin(uid,ws)` devolve true para quem é `workspaces.owner_id` ou membro com role owner/admin; medido no banco, os 11 usuários reais de auth.users são donos do próprio workspace e têm role 'admin' (a única linha 'workspace_admin' sem owner aponta para um user_id que não existe em auth.users — fixture). Hoje nenhuma conta real é barrada.

### Criar dataset de avaliação falha para quem não é admin: insert sem user_id exigido pela RLS

`src/components/agent-builder/modules/EvalsModule.tsx:53`

**Defeito.** `useCreateEvalDataset` grava `created_by: user.id` mas não grava `user_id`. A policy de INSERT exige `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; a coluna `user_id` não tem default nem trigger BEFORE INSERT que a preencha, então vale NULL e o insert só passa pelo ramo de admin. Para membro comum (ou para o papel `workspace_admin`, que `is_workspace_admin` não reconhece — ela aceita só 'owner' e 'admin') o insert é recusado em toda tentativa.

**O que o usuário vê.** Tela AgentBuilder → aba Evals: o membro preenche nome e casos de teste, clica em Criar e recebe sempre o toast de erro da policy; nenhum dataset nasce. Hoje 11 dos 12 membros têm papel 'admin' e passam, mas o único com papel 'workspace_admin' e qualquer membro novo não.

**Evidência.** src/hooks/useAgentEvals.ts:110-117 `insert({ workspace_id, agent_id, name, description, items, created_by: user.id })` — sem `user_id`. Banco: with_check de `agent_eval_datasets_member_insert` = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `information_schema.columns` → `agent_eval_datasets.user_id` com `column_default` nulo; único trigger da tabela é `update_agent_eval_datasets_updated_at`; `is_workspace_admin(_user_id,_workspace_id)` exige `role IN ('owner','admin')` e `workspace_members` tem 1 linha com role 'workspace_admin'.

**Correção.** Incluir `user_id: user.id` no insert (mantendo `created_by`), ou criar trigger BEFORE INSERT que preencha `user_id` com `auth.uid()`.

**Refutador.** Conferi cada afirmação de banco do achado e todas batem: with_check de agent_eval_datasets_member_insert = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); agent_eval_datasets.user_id com column_default NULL e nullable; único trigger da tabela é update_agent_eval_datasets_updated_at (BEFORE UPDATE); is_workspace_admin(_user_id,_workspace_id) só aceita owner do workspace ou wm.role IN ('owner','admin'); workspace_members tem 11 'admin' e 1 'workspace_admin', e esse único membro não é owner de workspace nenhum (owns_any_ws = false), logo o ramo de admin é falso para ele. Front: src/hooks/useAgentEvals.ts:110-117 grava workspace_id e created_by: user.id, sem user_id; src/components/agent-builder/modules/EvalsModule.tsx:48-62 passa workspace_id de useWorkspaceId e :127 mostra o erro da policy. Mantenho médio: 11 de 12 passam pelo ramo de admin.

### Remover dataset de avaliação mostra toast verde mesmo quando a RLS barra o delete

`src/components/agent-builder/modules/EvalsModule.tsx:216`

**Defeito.** `useDeleteEvalDataset` executa `delete().eq('id', id)` e trata "sem error" como sucesso. Quando a RLS filtra a linha, o PostgREST responde 204 com 0 linhas afetadas e `error` nulo: a mutation resolve, o `onSuccess` dispara `toast.success('Dataset removido')` e invalida a query — o refetch traz o dataset de volta.

**O que o usuário vê.** Tela AgentBuilder → aba Evals de um agente. Um membro do workspace que não é owner/admin vê (policy de SELECT é por workspace) um dataset criado por outra pessoa, clica na lixeira, lê "Dataset removido" e o card continua na lista depois do refetch. Sem nenhuma mensagem de permissão.

**Evidência.** src/components/agent-builder/modules/EvalsModule.tsx:216 `onClick={() => deleteDs.mutate(ds.id)}`; src/hooks/useAgentEvals.ts:134-141 `const { error } = await ...delete().eq('id', id); if (error) throw error;` + `onSuccess: ... toast.success('Dataset removido')`. Banco: `agent_eval_datasets_member_select` USING `workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid()` contra `agent_eval_datasets_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** Pedir contagem no delete (`.select('id')` ou `{ count: 'exact' }`) e tratar 0 linhas como erro de permissão, com toast de falha.

**Refutador.** Mecanismo confirmado nos dois lados: src/components/agent-builder/modules/EvalsModule.tsx:216 `onClick={() => deleteDs.mutate(ds.id)}` (grep conferiu a linha exata); src/hooks/useAgentEvals.ts:135 `const { error } = await ...delete().eq('id', id); if (error) throw error;` e :140 `toast.success('Dataset removido')` — nada confere linhas afetadas. Banco: agent_eval_datasets_member_select USING workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid() (visível a todo o workspace) contra agent_eval_datasets_member_delete USING ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)); user_id fica NULL em tudo que a UI cria (:110-117 não grava user_id, sem default nem trigger BEFORE INSERT), então quem não é owner/admin do workspace apaga 0 linhas sem erro. Desço de alto para médio: agent_eval_datasets tem 0 linhas em produção e 11 dos 12 membros têm role 'admin' (passam no delete); a vítima real é o único membro com role 'workspace_admin', que is_workspace_admin não reconhece, e qualquer membro novo.

### Teste de Guardrails ML exibe "Latência 42ms" e "Segurança 98.0%" fixos; a edge nunca envia esses campos

`src/components/agent-builder/modules/GuardrailsModule.tsx:263`

**Defeito.** O card de resultado usa `mlResult.latency_ms || 42` e `(mlResult.score_average || 0.98)`, mas a edge `guardrails-ml` responde apenas `{allowed, direction, results, blocked_count, version}` — `latency_ms`, `score_average` e `request_id` nunca vêm. Logo os dois números rotulados "Latência" e "Segurança" são constantes do código, exibidos em toda execução, inclusive quando o texto foi BLOQUEADO (um prompt de ataque bloqueado aparece com "Segurança 98.0%"). O selo "LOCAL INFERENCE" ao lado reforça a leitura de medição.

**O que o usuário vê.** No Agent Builder › Guardrails, o dono carrega um prompt do Red-Teaming Simulator e clica "Testar Input". O painel mostra "Bloqueado (2)" e, logo abaixo, "Latência 42ms" e "Segurança 98.0%" — os mesmos valores que apareceriam se o texto fosse aprovado, se a edge estivesse lenta, ou em qualquer outro teste. O dono compara latências entre testes e todas dão 42 ms.

**Evidência.** GuardrailsModule.tsx:262-268 `<span ...>Latência</span><span ...>{mlResult.latency_ms || 42}ms</span>` e `<span ...>Segurança</span><span ...>{( (mlResult.score_average || 0.98) * 100).toFixed(1)}%</span>`; :270 `<Badge ...>LOCAL INFERENCE</Badge>`; :241 `ID: {mlResult.request_id?.slice(0, 8) || 'N/A'}`. Outro lado: supabase/functions/guardrails-ml/index.ts:185-191 `return jsonResponse(req, { allowed, direction, results, blocked_count, version: 'guardrails-ml-v1.0' });` — sem `latency_ms`, `score_average` ou `request_id`; src/services/guardrailsMLService.ts:22-23 declara os dois como opcionais (`latency_ms?`, `score_average?`), confirmando que nunca chegam.

**Correção.** Medir a latência no cliente (`performance.now()` em volta do invoke) e, enquanto a edge não devolver `score_average`, não mostrar o campo "Segurança" — ou calculá-lo a partir de `results[].score`, que vem de verdade.

**Refutador.** Abri as linhas: GuardrailsModule.tsx:262-268 `<span ...>Latência</span><span ...>{mlResult.latency_ms || 42}ms</span>` e `{( (mlResult.score_average || 0.98) * 100).toFixed(1)}%`, com `LOCAL INFERENCE` em :270 e `ID: {mlResult.request_id?.slice(0,8) || 'N/A'}` em :241. Outro lado conferido inteiro: guardrails-ml/index.ts:184-191 devolve só `{allowed, direction, results, blocked_count, version}`; fui além do achado e chequei os dois envelopes — `jsonResponse` (_shared/cors.ts:153-166) só serializa o objeto e `handlerComTelemetria` (_shared/edgeTelemetry.ts:49-70) devolve a própria Response, gravando latency_ms em `edge_invocations`, nunca no corpo. Logo os três campos jamais chegam e os números são constantes do código, inclusive em texto BLOQUEADO. Baixo a gravidade para médio: é um card de teste manual do Agent Builder, não métrica que alimenta decisão ou KPI de tela. Não achei este ponto em docs/ (lá só consta o subtítulo falso de GuardrailsModule.tsx:121, docs/qa/04-PLANO.md:15228 e auditoria-funcionalidades-2026-11/07-seguranca-compliance.md:50 — outro defeito).

### Retenção "indefinida" (-1) é exibida como "365 dias" e não há como voltar a indefinido

`src/components/agent-builder/modules/MemoryModule.tsx:36`

**Defeito.** O slider de retenção troca `-1` por `365` só para exibir, com `min={1}`: o valor real (-1 = indefinido) aparece como "365 dias" num campo de governança de dados, e qualquer ajuste grava um número entre 1 e 365 — não existe caminho de volta para -1. A descrição "-1 = indefinido" descreve um valor que a UI não mostra nem permite escolher.

**O que o usuário vê.** Tela: Agent Builder → módulo Memória → qualquer camada com painel de Governança (Episódica, Semântica, Procedural, Perfil, Compartilhada), seção "Governança" → "Retenção (dias)". Quatro das cinco configurações nascem com `retention_days: -1`; o usuário abre a semântica e lê "365 dias" como se houvesse expurgo anual configurado, quando o agente está configurado para reter indefinidamente.

**Evidência.** src/components/agent-builder/modules/MemoryModule.tsx:34-42 `<SliderField label="Retenção (dias)" value={config.retention_days === -1 ? 365 : config.retention_days} ... min={1} max={365} ... description="-1 = indefinido" />`. Do outro lado, os defaults: src/data/agentBuilderData.ts:61 (`memory_semantic_config.retention_days: -1`), :74 (`procedural`), :85 (`profile`), :101 (`shared`) — só `memory_episodic_config` tem 365 (:48).

**Correção.** Permitir o valor indefinido explicitamente (toggle "reter indefinidamente" que grava -1, ou `min={-1}` com rótulo próprio) e nunca substituir o valor armazenado por outro só para renderizar.

**Refutador.** MemoryModule.tsx:34-42 confirma: `value={config.retention_days === -1 ? 365 : config.retention_days}` com `min={1} max={365}` e `description="-1 = indefinido"` — valor que a UI nem mostra nem permite escolher. Defaults conferidos por grep em src/data/agentBuilderData.ts: retention_days = 365 (:48, episódica) e -1 em :61 (semântica), :74 (procedural), :88 (perfil) e :101 (compartilhada) — o achado citou :85 para o perfil, é :88. Quatro das cinco camadas nascem -1 e aparecem como "365 dias" num campo de governança de dados.

### Toggle "LGPD/GDPR Compliance Mode" global lê uma camada só e nasce ligado com quatro camadas desligadas

`src/components/agent-builder/modules/MemoryModule.tsx:756`

**Defeito.** O toggle global escreve `gdpr_compliance` nas cinco configurações de memória, mas lê o estado de uma só (`memory_profile_config`). Como os defaults divergem (perfil `true`, as outras quatro `false`), o controle aparece ligado enquanto a conformidade está desligada em quatro camadas. O mesmo painel tem "Audit Trail Global" prometendo registrar "todas as operações... em qualquer memória" enquanto grava apenas `logging_enabled`, sem tocar nos cinco `audit_trail` por camada.

**O que o usuário vê.** Tela: Agent Builder → módulo Memória → seção "Governança Global de Memória". Agente novo: o toggle LGPD/GDPR aparece ativado, mas se o usuário abrir a Governança da memória Semântica, Procedural ou Compartilhada verá "LGPD / GDPR Compliance" desativado. O usuário acha que ligou conformidade no agente inteiro e não ligou; para corrigir precisa desligar e religar o global.

**Evidência.** src/components/agent-builder/modules/MemoryModule.tsx:753-768 `<ToggleField label="LGPD/GDPR Compliance Mode" ... checked={agent.memory_profile_config.gdpr_compliance} onCheckedChange={(gdpr) => { updateAgent({ memory_episodic_config: {...}, memory_semantic_config: {...}, memory_procedural_config: {...}, memory_profile_config: {...}, memory_shared_config: {...} }) }} />` e :747-752 (`Audit Trail Global` → `checked={agent.logging_enabled}`). Defaults divergentes: src/data/agentBuilderData.ts:54 `gdpr_compliance: false` (episódica), :66 `false` (semântica), :78 `false` (procedural), :92 `true` (perfil), :107 `false` (compartilhada).

**Correção.** Derivar o `checked` do conjunto (`todas as cinco === true`) e expor estado indeterminado quando divergirem; fazer o Audit Trail Global escrever também os `audit_trail` por camada, ou renomear o campo para o que ele de fato controla.

**Refutador.** MemoryModule.tsx:753-768: `checked={agent.memory_profile_config.gdpr_compliance}` (:756) enquanto o `onCheckedChange` escreve as cinco configs (:757-767). Defaults divergentes conferidos por grep: gdpr_compliance = false em agentBuilderData.ts:54, :67, :80 e :107, e true em :94 (perfil) — o achado citou :66/:78/:92, os reais são :67/:80/:94. Logo o controle nasce ligado com quatro camadas desligadas. O "Audit Trail Global" (:747-751) de fato só escreve `logging_enabled` e não toca nos cinco `audit_trail` por camada, apesar do texto "em qualquer memória".

### Falha ao ler traces vira painel zerado apresentado como medição

`src/components/agent-builder/modules/ObservabilityModule.tsx:78`

**Defeito.** O hook captura qualquer erro (RLS, rede, PostgREST) e devolve `traces: []` com a mensagem em `state.error`. O módulo não lê `tracesData.loading` nem `tracesData.error`: renderiza os KPIs calculados sobre lista vazia. Importa `QueryErrorState` mas só usa no painel A/B.

**O que o usuário vê.** Usuário sem sessão/trace própria (a RLS de trace_events só libera traces de sessões do próprio user) abre Traces & Observabilidade: vê 'Execuções 0 · Taxa de Sucesso 0% · Latência Média 0ms · Custo Total $0.0000' e histórico vazio, sem nenhum aviso de erro — indistinguível de 'o agente nunca rodou'.

**Evidência.** useTracesData.ts:107-115 `catch (err) { setState(prev => ({ ...prev, loading: false, error: ... })) }` mantendo `traces: []`; ObservabilityModule.tsx:78-92 consome só `tracesData.traces` e `tracesData.avgLatency`, e :86-92 calcula `successRate` 0 quando a lista é vazia. Banco: trace_events_select USING `(session_trace_id IN (SELECT st.id FROM session_traces st JOIN sessions s ON ... WHERE s.user_id = auth.uid()))`.

**Correção.** Propagar `loading`/`error` do hook e renderizar `QueryErrorState` (já importado) em vez dos KPIs quando `error` existir.

**Refutador.** Confirmado: useTracesData.ts:107-115 captura qualquer erro, mantém traces: [] e só grava a mensagem em state.error; ObservabilityModule.tsx:78-92 lê apenas tracesData.traces e tracesData.avgLatency — nunca .loading nem .error — e :86-92 produz successRate 0 com lista vazia. Conferi que o tratamento alegado noutro ponto não cobre: QueryErrorState é importado em :27 mas só aparece em :514-515, dentro do AbTestPanel, e não há ErrorBoundary nesse caminho. Gravidade medio: trace_events está vazia hoje, então o painel zerado já é o estado normal; o defeito é não distinguir erro de 'nunca rodou'.

### KPI 'Execuções' e 'Custo Total' contam só a primeira página de 20 traces

`src/components/agent-builder/modules/ObservabilityModule.tsx:138`

**Defeito.** `useTracesData(agent.id)` é chamado sem options, então o hook usa `limit = 20` e faz `.range(0, 19)`. O módulo usa `traces.length` como 'Execuções' e soma `total_cost` dos mesmos 20 registros como 'Custo Total', ignorando `tracesData.total`, que o hook já traz com `{ count: 'exact' }`. Recorte paginado apresentado como total.

**O que o usuário vê.** Agent Builder → Traces & Observabilidade de um agente com 500 execuções: o card 'Execuções' mostra 20 e 'Custo Total' mostra o custo de 20 execuções (ex.: $0,04 em vez de $1,00). O dono usa esse número para decidir custo do agente.

**Evidência.** ObservabilityModule.tsx:78 `const tracesData = useTracesData(agent.id);`, :85 `const totalCost = traces.reduce((s, t) => s + t.total_cost, 0);`, :138 `value={String(traces.length)}` sob label 'Execuções', :153 `value={`$${totalCost.toFixed(4)}`}` sob 'Custo Total'. useTracesData.ts:51 `const { limit = 20, offset = 0 } = options;`, :71 `.range(offset, offset + limit - 1)`, :101 `total: count || traces.length` (campo nunca lido pelo módulo).

**Correção.** Usar `tracesData.total` em 'Execuções' e calcular custo total por agregação no banco (sum) em vez de somar a página.

**Refutador.** Confirmado nos dois arquivos: ObservabilityModule.tsx:78 chama useTracesData(agent.id) sem options; useTracesData.ts:51 `const { limit = 20, offset = 0 } = options;` e :71 `.range(offset, offset + limit - 1)`. O módulo usa :138 value={String(traces.length)} sob 'Execuções' e :85 `traces.reduce((s, t) => s + t.total_cost, 0)` exibido em :153 como 'Custo Total', enquanto o campo total que o hook calcula com { count: 'exact' } (:69, :101) nunca é lido. Recorte paginado apresentado como total. Baixei a gravidade para medio porque hoje é latente: select count(*) from trace_events = 0, então o erro só aparece quando passar de 20 execuções.

### "Salvar" do orquestrador mostra "Workflow salvo" mesmo quando a RLS bloqueia o update

`src/components/agent-builder/modules/OrchestratorModule.tsx:77`

**Defeito.** updateWorkflow faz `.update(patch).eq('id', id)` sem `.select()`: update que não casa nenhuma linha (RLS) volta sem erro. A política de UPDATE de agent_workflows exige `user_id = auth.uid() OR is_workspace_admin(...)`, e createWorkflow grava created_by mas nunca user_id — logo nenhuma linha criada pelo app casa pelo primeiro ramo.

**O que o usuário vê.** Agent Builder › Visual Orchestrator, usuário não-admin do workspace: arrasta nós, clica em Salvar, vê "Workflow salvo", recarrega a página e o grafo volta ao estado anterior — o trabalho de montagem some sem aviso.

**Evidência.** OrchestratorModule.tsx:75-78 `updateWorkflow.mutate({ id: active.id, nodes, edges })` · useAgentWorkflows.ts:103-113 `.update(patch as never).eq('id', id); if (error) throw error;` + `toast.success('Workflow salvo')` (sem select/count) e :73-81 insert sem user_id · banco: `agent_workflows_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; coluna user_id sem default e sem trigger de preenchimento.

**Correção.** Pedir `.select('id')` no update e lançar erro quando vier vazio; gravar user_id no insert de createWorkflow.

**Refutador.** useAgentWorkflows.ts:103-113: `.update(patch as never).eq('id', id)` sem `.select()`, e onSuccess dá `toast.success('Workflow salvo')`; o insert (:71-83) grava `created_by: u.user.id` e nunca `user_id`. No banco: `agent_workflows_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, RLS ligada, `user_id` nullable sem default, único trigger é `trg_agent_workflows_updated` (BEFORE UPDATE, só updated_at). Logo, para membro não-admin o update casa 0 linhas e volta sem erro; OrchestratorModule.tsx:75-78 é o botão Salvar. Ressalva ao cenário: o não-admin também não consegue CRIAR (o with_check de INSERT exige `user_id = auth.uid()` ou admin), então o caso real é ele editando workflow criado por um admin do mesmo workspace.

### Renomear workflow grava no banco a cada tecla, com corrida entre as gravações

`src/components/agent-builder/modules/OrchestratorModule.tsx:251`

**Defeito.** O Input do nome dispara `updateWorkflow.mutate({ id, name })` em cada onChange, sem debounce. São N requisições para N caracteres, cada uma invalidando a query e emitindo toast; respostas fora de ordem deixam persistido o nome de um estado intermediário, e o refetch pode reescrever o campo enquanto o usuário digita.

**O que o usuário vê.** Agent Builder › Visual Orchestrator: ao renomear "Fluxo A" para "Fluxo de triagem", o usuário recebe uma dezena de toasts "Workflow salvo" e o nome pode voltar atrás no campo (refetch com valor antigo) ou ficar gravado truncado se a última resposta chegar antes da penúltima.

**Evidência.** OrchestratorModule.tsx:249-253 `<Input value={active.name} onChange={(e) => updateWorkflow.mutate({ id: active.id, name: e.target.value })} />` · src/hooks/useAgentWorkflows.ts:110-113 `onSuccess: () => { qc.invalidateQueries(...); toast.success('Workflow salvo'); }`.

**Correção.** Manter o nome em estado local e gravar no blur ou com debounce, enviando uma única mutação.

**Refutador.** OrchestratorModule.tsx:249-253: `<Input value={active.name} onChange={(e) => updateWorkflow.mutate({ id: active.id, name: e.target.value })} />`, sem debounce nem estado local; useAgentWorkflows.ts:110-113 invalida a query e dá `toast.success('Workflow salvo')` em cada onSuccess. É pior do que o achado descreve: `active` vem de `workflows.data` (:40), então o campo é controlado pelo servidor e nem reflete a tecla digitada até o refetch — cada caractere vira um PATCH + um toast.

### Falha ao ler as API keys vira "Nao configurada" e trava o salvamento seguinte

`src/components/agent-builder/modules/SettingsModule.tsx:47`

**Defeito.** loadKeys so loga no catch e deixa `keys` vazio. A tela entao pinta as 5 integracoes como "Nao configurada" e Security Score 0%. Pior: como `existing?.saved` fica false, o botao vira "Adicionar" e saveKey chama saveWorkspaceSecret com isUpdate=false, que faz INSERT numa tabela com UNIQUE (workspace_id, key_name) - a gravacao falha para sempre com erro cru de chave duplicada.

**O que o usuário vê.** Modulo Configuracoes do Agent Builder. Falha de rede ou sessao expirada no carregamento: o usuario ve "Security Score: 0%", "0 de 5 Integracoes prontas" e todas as chaves marcadas como ausentes; ao tentar re-adicionar a chave Anthropic recebe "duplicate key value violates unique constraint workspace_secrets_workspace_id_key_name_key" e nao consegue mais atualizar a chave por essa tela.

**Evidência.** SettingsModule.tsx:47-51 `} catch (err) { logger.error("Operation failed:", err); // No workspace yet } finally { setLoading(false); }` | SettingsModule.tsx:129-133 `{stored?.saved ? (...Configurada) : (...Nao configurada)}` | SettingsModule.tsx:59 `await saveWorkspaceSecret(wsId, keyName, editValue, !!existing?.saved);` | src/services/llmGatewayService.ts:202-211 ramo else faz `.insert({...})` | banco: `workspace_secrets_workspace_id_key_name_key UNIQUE (workspace_id, key_name)`

**Correção.** Guardar o erro em estado e renderizar QueryErrorState/retry em vez de cair no vazio; nao deixar o botao "Adicionar" ativo enquanto a leitura nao tiver sucesso.

**Refutador.** Confirmado nos dois lados. SettingsModule.tsx:47-51 engole: `} catch (err) { logger.error("Operation failed:", err); // No workspace yet } finally { setLoading(false); }` — nenhum estado de erro; `keys` fica {} e SettingsModule.tsx:129-133 pinta "Nao configurada", com Security Score 0% (linha 88) e "0 de 5" (linha 106). O travamento do save tambem confere: SettingsModule.tsx:59 `await saveWorkspaceSecret(wsId, keyName, editValue, !!existing?.saved)` e src/services/llmGatewayService.ts:201-209 o ramo else faz `.insert({...})`; a constraint existe no banco (pg_constraint): `workspace_secrets_workspace_id_key_name_key UNIQUE (workspace_id, key_name)`. Encontrei um caminho ainda mais direto que o achado nao cita: get_masked_secrets (li a definicao no banco) exige `w.owner_id = auth.uid()`, entao qualquer membro nao-dono recebe lista vazia SEM erro e cai no mesmo estado. Nao ha QueryErrorState nem retry nessa tela.

### Security Score pode passar de 100%: numerador conta segredos fora da lista de 5

`src/components/agent-builder/modules/SettingsModule.tsx:72`

**Defeito.** O denominador e API_KEYS.length (5 fixo), mas configuredCount conta TODAS as linhas devolvidas por get_masked_secrets, que retorna todo segredo do workspace sem filtrar por key_name. Como a aba de API Keys deixa cadastrar nome livre, o percentual estoura 100 e o card "X de 5" passa a mostrar mais do que o total.

**O que o usuário vê.** Workspace com as 5 chaves da lista mais `whatsapp_phone_number` (a propria UI pede isso em WhatsAppWebhookPanel.tsx:145) e um webhook do Bitrix cadastrado em /settings: o card mostra "Security Score: 140%" e "7 de 5 Integracoes prontas para uso".

**Evidência.** SettingsModule.tsx:71-72 `const configuredCount = Object.values(keys).filter(k => k.saved).length; const securityHealth = (configuredCount / API_KEYS.length) * 100;` | SettingsModule.tsx:43-45 o map e preenchido com toda linha devolvida, sem filtrar por API_KEYS | SettingsModule.tsx:88 `Security Score: {securityHealth.toFixed(0)}%` e :106 `{configuredCount} de {API_KEYS.length}` | banco, get_masked_secrets: `SELECT ws.id, ws.key_name, '••••••••' ... FROM public.workspace_secrets ws JOIN ... WHERE ws.workspace_id = p_workspace_id AND w.owner_id = auth.uid()` (sem filtro de key_name) | src/services/settingsService.ts:60-63 insere `key_name: params.keyName` vindo de texto livre (ApiKeysTab.tsx:29-31)

**Correção.** Contar so as chaves da lista: `API_KEYS.filter(k => keys[k.key_name]?.saved).length`.

**Refutador.** Confirmado. SettingsModule.tsx:71-72 `const configuredCount = Object.values(keys).filter(k => k.saved).length; const securityHealth = (configuredCount / API_KEYS.length) * 100;` e o map e preenchido com toda linha devolvida (SettingsModule.tsx:43-45), sem cruzar com API_KEYS (lista de 5, linhas 13-19). Exibicao em SettingsModule.tsx:88 e :106. A RPC nao filtra: li get_masked_secrets no banco — `SELECT ws.id, ws.key_name, '••••••••' ... FROM public.workspace_secrets ws JOIN public.workspaces w ... WHERE ws.workspace_id = p_workspace_id AND w.owner_id = auth.uid()`, sem clausula de key_name. Nome livre entra mesmo: src/services/settingsService.ts:55-62 `createWorkspaceSecret` insere `key_name: params.keyName` e ApiKeysTab.tsx:28-31 passa `newKeyName.trim()` digitado pelo usuario (tela /settings, src/pages/SettingsPage.tsx:393). O exemplo do whatsapp_phone_number tambem e real: WhatsAppWebhookPanel.tsx:145 instrui a cadastrar `workspace_secrets.whatsapp_phone_number`.

### Suite de testes aprova execução que falhou no gateway e contradiz a própria lista

`src/components/agent-builder/modules/TestExecutionPanel.tsx:46`

**Defeito.** Dois veredictos diferentes na mesma tela. (a) O toast usa `data.pass_rate` do test-runner, que conta `status === 'success'`, e a edge marca 'success' sempre que o `fetch` para a llm-gateway não lançou — sem checar `resp.ok` — gravando `actual: data.content || ''`. Então um 429/erro de orçamento vira teste aprovado com saída vazia. (b) A lista usa um critério local (substring dos 100 primeiros caracteres do `expected`), que para `expected_behavior` em linguagem natural quase nunca casa.

**O que o usuário vê.** Agent Builder → módulo de testes → "Executar Testes". O toast anuncia "Testes concluídos: 100% aprovados (3/3)" enquanto logo abaixo a lista mostra "Resultados: 0/3 aprovados" com três X vermelhos e Output vazio; o operador não sabe qual acreditar e um agente quebrado passa como aprovado.

**Evidência.** src/components/agent-builder/modules/TestExecutionPanel.tsx:46 `passed: r.status === 'success' && (!r.expected || (r.actual ?? '').toLowerCase().includes(r.expected.toLowerCase().substring(0, 100)))` e :51-52 `const passRate = data?.pass_rate ?? ...; toast.success(\`Testes concluídos: ${passRate}% aprovados...\`)` vs :72 `Resultados: {results.filter((r) => r.passed).length}/{results.length} aprovados`. Outro lado — supabase/functions/test-runner/index.ts:105-131 (fetch sem `if (!resp.ok)`, `actual: data.content || ''`, `status: 'success'`) e :148 `const passed = results.filter((r) => r.status === 'success').length`.

**Correção.** Usar um único critério de aprovação (o do servidor, que precisa checar `resp.ok` e o corpo da llm-gateway) e exibir o mesmo número no toast e na lista.

**Refutador.** Conferi os dois lados e as duas metades procedem. Front: TestExecutionPanel.tsx:46 `passed: r.status === 'success' && (!r.expected || (r.actual ?? '').toLowerCase().includes(r.expected.toLowerCase().substring(0, 100)))`; :51-52 o toast usa `data?.pass_rate` e `data?.passed/data?.total` (números do servidor); :72 a lista mostra `results.filter((r) => r.passed).length/results.length` (critério local) — dois veredictos na mesma tela. Servidor: supabase/functions/test-runner/index.ts:116-133 faz `const resp = await fetch(...)`, `const data = await resp.json()` SEM `if (!resp.ok)` e empilha `actual: data.content || ''`, `status: 'success'` (:123,129,131); :148 `const passed = results.filter((r) => r.status === 'success').length` e :185 devolve `pass_rate: Math.round(passRate * 100)`. Logo um 429/erro de orçamento do llm-gateway entra como aprovado com Output vazio. Consumidor real: TestingModule.tsx:415 `<TestExecutionPanel testCases={agent.test_cases} />`. O que docs/ registra sobre este painel é outra coisa (resultados não persistidos, auditoria-estado-2026-08/05-ui-agentes.md:64; e a falha do CreateEvaluationDialog, auditoria-funcionalidades-2026-11/05:58) — este defeito não está lá.

### Veredito 'Pronto para deploy' com todos os testes pendentes

`src/components/agent-builder/modules/TestingModule.tsx:214`

**Defeito.** O cartão 'Ready for Production?' decide só por `statusCounts.failed > 0` e `test_cases.length < 5`. Teste pendente não é falha nem aprovação, então 5 casos todos em 'Pendente' caem no ramo '✅ Pronto para deploy.', contradizendo o cartão vizinho que mostra 'Health Score: 0%' calculado como `passed / total`.

**O que o usuário vê.** Tela: Agent Builder, aba Avaliação & Testes. O usuário cadastra 5 casos de teste e não executa nenhum; a tela exibe lado a lado 'Health Score: 0%' e '✅ Pronto para deploy.' — o selo verde é o que ele leva para a decisão de publicar o agente.

**Evidência.** TestingModule.tsx:212-217: `{statusCounts.failed > 0 ? '⛔ Bloqueado por falhas críticas.' : agent.test_cases.length < 5 ? '⚠️ Mínimo de 5 testes recomendado.' : '✅ Pronto para deploy.'}`; contador em :114-119 (`pending`, `passed`, `failed`, `skipped`) e Health Score em :203 `(statusCounts.passed / (agent.test_cases.length || 1) * 100).toFixed(0)`.

**Correção.** Exigir `passed === test_cases.length` (ou `pending === 0`) para o ramo verde e mostrar '⏳ N teste(s) ainda não executado(s)' enquanto houver pendente.

**Refutador.** Conferido com linhas exatas em src/components/agent-builder/modules/TestingModule.tsx: :214-216 `{statusCounts.failed > 0 ? '⛔ Bloqueado por falhas críticas.' : agent.test_cases.length < 5 ? '⚠️ Mínimo de 5 testes recomendado.' : '✅ Pronto para deploy.'}` — `pending` não entra na decisão; contador em :114-119 (pending/passed/failed/skipped) e Health Score em :203 `(statusCounts.passed / (agent.test_cases.length || 1) * 100)`. Cenário permitido pela UI: todo caso novo nasce `status: 'pending'` (:94), o status só muda por escolha manual no select (:299-301) e não existe runner no módulo (nenhum `runTest`/`handleRun`); o bloco é renderizado sempre que `agent.test_cases.length > 0` (:162), então 5 casos pendentes mostram, lado a lado, 'Health Score: 0%' (:203) e '✅ Pronto para deploy.' (:216). NÃO documentado como defeito: a única menção em docs/auditoria-design/AUDITORIA.md:706 é sobre traduzir o rótulo 'Ready for Production?' para PT-BR, não sobre a lógica.

### Falha de leitura do feed de curadoria é apresentada como 'Nenhuma curadoria manual registrada ainda'

`src/components/agents/RecentCurationsPanel.tsx:598`

**Defeito.** `fetchRecentCurationsPage` captura o erro do PostgREST e devolve `{ days: [], nextCursor: null }`. O painel não consome o erro do `useInfiniteQuery` (desestrutura só data/isLoading/fetchNextPage/hasNextPage/isFetchingNextPage); o `QueryErrorState` renderizado está ligado ao `error` de OUTRA query (a de `current_user_id`, via `supabase.auth.getUser()`), que não falha quando o banco nega a leitura do feed.

**O que o usuário vê.** Tela 'Curadoria recente'. Com RLS negando a leitura, rede caída ou timeout de 8s (`statement_timeout=8s` do role `authenticated`), a tela mostra o estado vazio 'Nenhuma curadoria manual registrada ainda. / Vincule skills a um template na galeria para que apareçam aqui.' — o curador conclui que não há histórico de curadoria, e o botão 'Restaurar todas' some porque `removocoesVisiveis` é 0.

**Evidência.** src/services/templateSkillLinkService.ts:1379-1382 `if (error) { logger.error('fetchRecentCurations failed', ...); return { days: [], nextCursor: null }; }`. RecentCurationsPanel.tsx:117-127 `const { data: currentUserId = null, error, refetch } = useQuery({ queryKey: ['current_user_id'], ... }); const erroConsulta = error;`; RecentCurationsPanel.tsx:293 `const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({...})` (sem `error`); RecentCurationsPanel.tsx:590-611 `{erroConsulta ? <QueryErrorState .../> : ... feed.length === 0 ? (...'Nenhuma curadoria manual registrada ainda.')}`.

**Correção.** Deixar `fetchRecentCurationsPage` propagar o erro (`throw new Error(error.message)`, como as demais funções do mesmo service) e passar `error` do `useInfiniteQuery` para o `QueryErrorState`, mantendo o estado vazio apenas para `data` sem linhas.

**Refutador.** Conferido linha a linha: templateSkillLinkService.ts:1380-1381 `logger.error('fetchRecentCurations failed', ...); return { days: [], nextCursor: null };`. RecentCurationsPanel.tsx:117-127 — o `error` que vira `erroConsulta` vem da query `['current_user_id']`, cujo queryFn é `const { data } = await supabase.auth.getUser()` (descarta o error, nunca rejeita); RecentCurationsPanel.tsx:293 desestrutura o useInfiniteQuery sem `error`; :590-611 mostra QueryErrorState só para `erroConsulta` e cai em 'Nenhuma curadoria manual registrada ainda.' no caso contrário. É exatamente o padrão que src/test/query-error-state-guard.test.ts:55-62 tenta barrar e não barra (basta o token `error` existir no arquivo). Baixei de alto para médio porque a tabela tem 0 linhas (medido via MCP), então hoje o estado vazio é verdadeiro de qualquer jeito.

### Simulação de alerta mostra no máximo '5 traces' por bucket como se fosse a contagem

`src/components/agents/alerts/AlertSimulationPanel.tsx:157`

**Defeito.** O badge exibe `b.trace_ids.length`, mas `trace_ids` é um recorte de amostra: `inBucket.slice(0, 5)`. Qualquer bucket com mais de 5 traces é exibido como '5 traces'.

**O que o usuário vê.** Página de alertas → seleciona regra → 'Rodar simulação': em uma hora de pico com 40 execuções disparando, a linha do bucket mostra '5 traces'. O dono lê isso como volume do disparo.

**Evidência.** AlertSimulationPanel.tsx:157 `<Badge variant="outline" className="text-[9px] h-4">{b.trace_ids.length} traces</Badge>`; alertRulesService.ts:290 `trace_ids: inBucket.slice(0, 5).map((t) => t.id),`.

**Correção.** Devolver também `trace_count: inBucket.length` em RuleSimulationBucket e exibir essa contagem (mantendo trace_ids como amostra).

**Refutador.** Confirmado nos dois arquivos: AlertSimulationPanel.tsx:157 renderiza `{b.trace_ids.length} traces` e alertRulesService.ts:290 preenche `trace_ids: inBucket.slice(0, 5).map((t) => t.id)`. RuleSimulationBucket (alertRulesService.ts:44-50) não tem nenhum outro campo de contagem, então não há tratamento noutro ponto: qualquer bucket com mais de 5 traces é exibido como '5 traces'. Amostra apresentada como volume.

### Distribuicao de traces soma mais de 100%: avisos sao contados como sucesso

`src/components/agents/detail/AgentRichMetrics.tsx:239`

**Defeito.** computeSLO define `success = total - errors`, sem descontar os warnings. As tres barras (Sucesso, Avisos, Erros) usam o mesmo denominador slo.totalTraces, entao o trace de nivel 'warning' entra duas vezes e os percentuais somam acima de 100%. A mesma conta alimenta a "Taxa de sucesso" do card de KPI.

**O que o usuário vê.** Tela /agents/:id, card "Distribuicao de traces". Em 100 traces com 10 warnings e 5 erros a tela mostra Sucesso 95 (95.0%), Avisos 10 (10.0%), Erros 5 (5.0%) = 110%, e o card superior anuncia "Taxa de sucesso 95.0%" tratando os 10 avisos como sucesso.

**Evidência.** AgentRichMetrics.tsx:239-241 `<StatusBar label="Sucesso" count={slo.successCount} total={slo.totalTraces} .../>` seguido de Avisos e Erros com o mesmo total | agentMetricsHelpers.ts:69-70 `const warnings = traces.filter((t) => t.level === 'warning' || t.level === 'warn').length; const success = total - errors;` | agentMetricsHelpers.ts:79 `successRate: total > 0 ? (success / total) * 100 : 100` | src/services/agentTracesService.ts:7 `export type TraceLevel = 'info' | 'warning' | 'error';` (warning e nivel real gravado em agent_traces)

**Correção.** Em agentMetricsHelpers.ts:70 usar `const success = total - errors - warnings;` (ou rotular a barra como "Sucesso (inclui avisos)").

**Refutador.** Confirmado. agentMetricsHelpers.ts:68-70: `errors` conta error|critical, `warnings` conta warning|warn e `const success = total - errors;` — warning nao e descontado. As tres barras usam o mesmo denominador: AgentRichMetrics.tsx:239-241 StatusBar Sucesso/Avisos/Erros, todas com `total={slo.totalTraces}`, e StatusBar calcula `pct = (count/total)*100` (AgentRichMetrics.tsx:322). A mesma conta alimenta o KPI: agentMetricsHelpers.ts:79 `successRate: (success/total)*100`, exibido em AgentRichMetrics.tsx:141-143. 'warning' e nivel real: agent_traces.level e text e o proprio codigo filtra por ele em src/services/agentsService.ts:169 `.in('level', ['error','critical','warning'])`. Ressalva: agent_traces tem 0 linhas hoje.

### Dois "tokens totais" diferentes na mesma tela (14 dias de uso vs ultimos 200 traces)

`src/components/agents/detail/AgentRichMetrics.tsx:250`

**Defeito.** O subtitulo do card de custo soma tokens da tabela agent_usage na janela de `days` (14), enquanto o card "Tokens totais" usa slo.totalTokens, que vem apenas dos ultimos 200 traces. O corte de 200 nao e sinalizado em lugar nenhum - so o corte do agent_usage tem aviso (linhas 93-97). O mesmo corte alimenta "Latencia p95", "Taxa de sucesso" e "Custo medio/req".

**O que o usuário vê.** Tela /agents/:id. Agente com 5.000 traces em 14 dias: o card "Custo total" diz "1.240.000 tokens" no subtitulo e, logo abaixo, "Tokens totais: 48.300" (so os 200 ultimos). Os dois sao apresentados como total e o usuario nao tem como saber qual vale.

**Evidência.** AgentRichMetrics.tsx:51 `queryFn: () => getAgentDetailTraces(agentId, 200),` | AgentRichMetrics.tsx:125 `subtitle={`${formatNumber(totals.totalTokens)} tokens`}` (soma de daily/agent_usage) | AgentRichMetrics.tsx:249-250 `<p className="text-muted-foreground">Tokens totais</p> ... {formatNumber(slo.totalTokens)}` | agentMetricsHelpers.ts:72 `const totalTokens = traces.reduce((s, t) => s + Number(t.tokens_used ?? 0), 0);` | AgentRichMetrics.tsx:93-97 o unico aviso de truncamento existente cobre so o agent_usage

**Correção.** Rotular o bloco de traces como "ultimos 200 traces" (ou expor o count exato de agent_traces e sinalizar o corte, como ja e feito para o uso).

**Refutador.** Confirmado linha a linha. AgentRichMetrics.tsx:51 `queryFn: () => getAgentDetailTraces(agentId, 200)`; o subtitulo do card de custo soma agent_usage da janela de `days` (default 14, linha 30): AgentRichMetrics.tsx:125 `subtitle={\`${formatNumber(totals.totalTokens)} tokens\`}` alimentado por totals.totalTokens = `daily.reduce((s,d) => s + d.tokens, 0)` (linha 65). O segundo numero vem so dos 200 traces: AgentRichMetrics.tsx:249-250 "Tokens totais" com `{formatNumber(slo.totalTokens)}`, e slo.totalTokens = `traces.reduce((s,t) => s + Number(t.tokens_used ?? 0), 0)` (agentMetricsHelpers.ts:72). O unico aviso de corte da tela cobre so o agent_usage: AgentRichMetrics.tsx:94-97 (`usoTruncado`, definido na linha 36). O mesmo recorte de 200 alimenta p95 (linha 136), taxa de sucesso (141) e custo medio/req (246), tambem sem sinalizacao.

### Drill-down do dia mostra dia zerado quando a consulta falha, e o estado de erro é código morto

`src/components/agents/detail/DayDrillDownDrawer.tsx:118`

**Defeito.** `getAgentDayDetails` engole o erro do PostgREST e o throw do catch-all, devolvendo agregações vazias e `totals` zerados. Como a função nunca rejeita, o `error` do useQuery nunca é preenchido e o `QueryErrorState` da linha 118 nunca renderiza: a falha vira 'sem custos / nenhuma chamada / sem traces neste dia'.

**O que o usuário vê.** Tela: detalhe do agente > Métricas > clicar numa linha da tabela diária. Com RLS negando `agent_traces` ou rede instável, o drawer abre com header de requests/custo vindos do pai (valores reais) e corpo dizendo 'Sem custos registrados neste dia' e 'Sem traces neste dia' — o usuário lê como 'o agente não gastou nada naquele dia'.

**Evidência.** DayDrillDownDrawer.tsx:118-119 `{erroConsulta ? (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)` · src/services/agentDayDetailsService.ts:85-88 `if (error) { logger.error(...); return { date, traces: [], byModel: [], byTool: [], totals: emptyTotals() }; }` · :150-153 mesmo retorno no `catch`

**Correção.** Deixar o serviço lançar (ou devolver um campo de erro) para que o useQuery sinalize falha e o drawer mostre o retry que já existe.

**Refutador.** Confirmado: agentDayDetailsService.ts:85-88 devolve `{ traces: [], byModel: [], byTool: [], totals: emptyTotals() }` quando `error`, e :150-153 faz o mesmo no catch — a função nunca rejeita, logo `error` do useQuery (DayDrillDownDrawer.tsx:60-65) nunca enche e o `QueryErrorState` de :118-119 é inalcançável. O contraste do header é real: :91-113 usa o prop `day` vindo de AgentRichMetrics.tsx:304-308, cuja fonte é `getAgentUsage` lendo a agregação diária `agent_usage` (agentsService.ts:109-117) — valores reais ao lado de um corpo zerado. Rebaixo para medio: `agent_traces` tem 0 linhas em produção, então o estado 'sem traces neste dia' é o normal hoje.

### Painel SLO rotula a janela escolhida mas exibe (e exporta) os números da janela cheia quando a janela está vazia

`src/components/agents/detail/InteractiveSLOPanel.tsx:147`

**Defeito.** `effectiveSlo = windowedTraces.length > 0 ? windowedSlo : slo` — quando a janela selecionada não tem nenhum trace, o painel não zera nem marca ausência de dado: cai no prop `slo`, calculado sobre todo o conjunto de traces recebido. Os quatro cards de latência/disponibilidade, o bloco de error budget e o PDF passam a mostrar a medição de 14/30 dias com o rótulo da janela escolhida.

**O que o usuário vê.** Tela de detalhe do agente (`AgentDetailPage` → `AgentRichMetrics` → painel 'Painel Operacional SLO'). O usuário clica na aba '1h' de um agente que não rodou na última hora: o cabeçalho diz 'janela: 1h', a timeline abaixo diz 'Sem traces na janela de 1h', e logo acima os cards mostram p95 = 4.200ms e disponibilidade = 97,30% como se fossem daquela hora. Exportando em 'Exportar → Baixar PDF', o relatório sai com `windowLabel: '1h'`, `windowTraces: 0` e esses mesmos números — um relatório que se contradiz.

**Evidência.** src/components/agents/detail/InteractiveSLOPanel.tsx:146-147 `// Use windowed SLO for cards/burn so everything reflects the same window.` / `const effectiveSlo = windowedTraces.length > 0 ? windowedSlo : slo;`; os cards leem `effectiveSlo.p50/p95/p99/successRate` em :168-209 e o cabeçalho imprime `{activeWindow.label}` em :279; o estado vazio da timeline ('Sem traces na janela de {windowLabel}') é renderizado em paralelo em :465-466 e :577-579. Exportação: :224-238 `generateSLOReportPdf({ windowLabel: activeWindow.label, windowTraces: windowedTraces.length, slo: effectiveSlo, ... })`.

**Correção.** Usar `windowedSlo` sempre e, com `windowedTraces.length === 0`, renderizar os cards e o bloco de burn em estado 'sem dado na janela' (e bloquear/anotar a exportação), em vez de cair no `slo` da janela cheia.

**Refutador.** Confirmado linha a linha. src/components/agents/detail/InteractiveSLOPanel.tsx:147 `const effectiveSlo = windowedTraces.length > 0 ? windowedSlo : slo;`; os 4 cards leem `effectiveSlo` (:168, :180, :192, :204); cabeçalho imprime `{activeWindow.label}` (:279); o vazio 'Sem traces na janela de {windowLabel}' é renderizado em paralelo (:465-466 e :577-579); exportação em :224-234 manda `windowLabel: activeWindow.label, windowTraces: windowedTraces.length, slo: effectiveSlo`. O prop `slo` é mesmo da janela cheia: src/components/agents/detail/AgentRichMetrics.tsx:61 `const slo = useMemo(() => computeSLO(traces), [traces])` passado em :228. Nenhum tratamento noutro ponto cobre isso.

### Filtro sem resultado faz o card inteiro de Histórico de Restaurações sumir, sem volta

`src/components/agents/detail/RestoreHistorySection.tsx:343`

**Defeito.** `entries` é calculado já com o filtro aplicado e o early return `if (entries.length === 0) return null` vem antes do cabeçalho. Com um filtro que não casa com nenhum rollback, o componente devolve null: somem o título, a contagem e os próprios botões de filtro, mas o estado `filter` continua no componente montado. O empty state com 'Limpar filtros' (linhas 380-397) é código morto — nunca é alcançado, porque a condição que o dispara também dispara o return null.

**O que o usuário vê.** Agente → página de detalhes (AgentDetailPage.tsx:760), bloco 'Histórico de Restaurações'. O usuário clica no chip 'Modelo' e nenhum rollback restaurou modelo: o bloco inteiro desaparece da página. Não há mais chip para voltar para 'Tudo' — só recarregando a página o histórico reaparece.

**Evidência.** RestoreHistorySection.tsx:195-217 — o `useMemo` aplica `if (filter === 'prompt' && !meta.options.copyPrompt) return;` (idem tools/model) antes de montar `result`, com dependências `[versions, filter]`; RestoreHistorySection.tsx:343 — `if (entries.length === 0) return null;`; RestoreHistorySection.tsx:380-397 — `{entries.length === 0 && (<li …>Nenhum rollback encontrado para este filtro.<Button onClick={() => setFilter('all')}>Limpar filtros</Button></li>)}`, inalcançável.

**Correção.** Mover o early return para antes de aplicar o filtro (ex.: calcular `todasEntradas` sem filtro e retornar null só quando essa lista for vazia), deixando o empty state com 'Limpar filtros' ser renderizado.

**Refutador.** Confirmado linha a linha. RestoreHistorySection.tsx:195-217: o useMemo descarta por filtro antes de montar `result` (`if (filter === 'prompt' && !meta.options.copyPrompt) return;` e idem tools/model), com deps [versions, filter]; :343 `if (entries.length === 0) return null;` vem antes do cabeçalho, dos chips de filtro (:357-375) e da lista; :380-397 tem o empty state 'Nenhum rollback encontrado para este filtro.' com botão 'Limpar filtros' (`onClick={() => setFilter('all')}`, só quando filter !== 'all') dentro de `{entries.length === 0 && ...}` — inalcançável, porque a mesma condição já retornou null. Sem contrato de banco envolvido, nada a conferir do outro lado; não achei registro disso em docs/.

### Zero traces vira "Disponibilidade 100,00%" saudável no painel de SLO e no PDF

`src/components/agents/detail/agentMetricsHelpers.ts:79`

**Defeito.** `computeSLO` devolve `successRate: 100` e `errorRate: 0` quando não há nenhum trace. Não existe estado "sem dados": o painel consome o número como medição e `sloHealth`/`availabilityStatus` classificam como saudável. Falha de RLS, erro de rede ou agente sem tráfego são indistinguíveis de 100% de disponibilidade real.

**O que o usuário vê.** Tela: detalhe do agente → aba de métricas (`InteractiveSLOPanel`, dentro de `AgentRichMetrics`). Hoje `agent_traces` tem 0 linhas no banco oficial (`qdlnzopxrlsoljcrcmzv`, medido por `select count(*) from agent_traces` = 0), então a tela já mostra "Disponibilidade 100,00%" em verde, p50/p95/p99 = 0ms também "healthy" (0 <= alvo), e o botão de exportar PDF (`generateSLOReportPdf`) grava esses mesmos números num relatório. Agrava: `InteractiveSLOPanel.tsx:147` faz `const effectiveSlo = windowedTraces.length > 0 ? windowedSlo : slo;` — se a janela escolhida (1h, 6h…) não tem trace nenhum, o painel continua rotulado com aquela janela (`InteractiveSLOPanel.tsx:279`) mas exibe o SLO do conjunto inteiro.

**Evidência.** src/components/agents/detail/agentMetricsHelpers.ts:79-80 `successRate: total > 0 ? (success / total) * 100 : 100,` / `errorRate: total > 0 ? (errors / total) * 100 : 0,`. Consumo: src/components/agents/detail/InteractiveSLOPanel.tsx:204 `value: effectiveSlo.successRate,` e :209 `status: availabilityStatus(effectiveSlo.successRate, targets.availability),`. Banco: `select count(*) from agent_traces` → 0.

**Correção.** Devolver `successRate`/`errorRate` como `null` (ou expor `totalTraces === 0` para o consumidor) quando `total === 0`, e os painéis renderizarem "sem dados na janela" em vez de número; remover o fallback silencioso de `effectiveSlo` para a janela inteira.

**Refutador.** Confirmei agentMetricsHelpers.ts:79-80 (`successRate: total > 0 ? ... : 100`), InteractiveSLOPanel.tsx:147 (`effectiveSlo = windowedTraces.length > 0 ? windowedSlo : slo`), :204 e :209 (card Disponibilidade + availabilityStatus) e que os cards são renderizados sem guarda (:356-391). Banco conferido por MCP: `agent_traces` = 0, logo hoje o card mostra mesmo 100,00% em verde. Tela roteada: AgentRichMetrics.tsx:222-231 → AgentDetailPage.tsx:276. Baixo alto para medio porque a MESMA tela declara a ausência de dados: InteractiveSLOPanel.tsx:466/577 ("Sem traces na janela de 14d"), AgentRichMetrics.tsx:148 ("0/0 traces") e o PDF imprime "Janela: 14d · 0 traces" (sloReportPdf.ts:76) — o número é enganoso, não isolado.

### "Latência média" na faixa de tendência mostra a SOMA de 7 médias diárias como se fosse ms

`src/components/agents/detail/agentMetricsHelpers.ts:178`

**Defeito.** `compareWindows` acumula o valor escolhido com `reduce(..., 0)` — correto para requisições, custo e tokens, que são somáveis. A chamada de latência passa `d.avgLatency`, que é uma média: o resultado é a soma de 7 médias diárias. Esse número vai para `current`/`previous` e a faixa de insights o imprime formatado em ms. Além do valor ser ~7x o real, dias sem tráfego entram como 0 e distorcem a comparação entre as duas janelas.

**O que o usuário vê.** Tela: detalhe do agente → faixa "Tendência: últimos 7 dias vs 7 dias anteriores" (primeiro bloco da aba de métricas). O item "Latência média" exibe algo como "(4200ms → 3900ms)" quando a latência média real do agente é ~600ms/~557ms. Se o agente ficou 3 dias parado numa das janelas, a soma cai sem que a latência tenha caído.

**Evidência.** src/components/agents/detail/agentMetricsHelpers.ts:178-179 `const current = last.reduce((s, d) => s + pick(d), 0);` / `const previous = prev.reduce((s, d) => s + pick(d), 0);`. Chamada: src/components/agents/detail/AgentRichMetrics.tsx:69-70 `// latency p95 proxy: média da janela de avgLatency` / `const latCmp = compareWindows(daily, (d) => d.avgLatency, { inverted: true });`. Exibição: src/components/agents/detail/TrendInsightsBanner.tsx:71 `({i.format(cmp.previous)} → {i.format(cmp.current)})` com `format: (v) => \`${Math.round(v)}ms\`` (AgentRichMetrics.tsx:100).

**Correção.** Dar a `compareWindows` um modo de agregação (`sum` | `mean`) e usar `mean` para latência, ignorando dias com `requests === 0` no denominador.

**Refutador.** agentMetricsHelpers.ts:178-179 soma com `reduce(..., 0)`; AgentRichMetrics.tsx:70 passa `d.avgLatency` (média diária) e a faixa imprime o par absoluto em TrendInsightsBanner.tsx:71 com `format: (v) => ${Math.round(v)}ms` (AgentRichMetrics.tsx:101, não :100). Soma de 7 médias rotulada em ms: confirmado. Alto para medio porque a faixa está inerte hoje — `agent_usage` = 0 no banco (MCP), `daily` sai todo zero, `previous === 0` → `hasPrev` false (helpers:180) e TrendInsightsBanner.tsx:18-19 devolve null. Nenhum teste fixa o comportamento atual como proposital (src/test/slo-*.test.ts não cobre compareWindows).

### Error budget burn divide por 14 dias fixos qualquer que seja a janela escolhida (1h a 30d)

`src/components/agents/detail/agentMetricsHelpers.ts:271`

**Defeito.** `computeBudgetBurn` recebe um SLO já recortado pela janela que o usuário escolheu no painel (1h, 6h, 24h, 7d, 14d, 30d) mas calcula o ritmo com `const burnRatePerDay = slo.errorRate / 14;` — denominador fixo, com o comentário 'assume janela observada = ~14 dias'. O `consumedPct` tem o mesmo problema: compara a taxa de erro da janela escolhida com um budget descrito como mensal. Resultado: a previsão 'Em ritmo de exaustão em ~N dias' é idêntica para 1 hora e para 30 dias de observação, e subestima o consumo em até 336x na janela de 1h.

**O que o usuário vê.** Detalhe do agente → 'Painel Operacional SLO' → bloco 'Error budget burn'. Com 0,5% de erro medido na última 1h e budget de 1%, o painel informa 'Em ritmo de exaustão em ~14 dias' e '50% do budget consumido'. O ritmo real dessa hora esgota o budget em menos de um dia. O dono olha o número, conclui que há folga e não age.

**Evidência.** src/components/agents/detail/agentMetricsHelpers.ts:269-273 `const consumedPct = Math.min(999, (slo.errorRate / errorBudgetPct) * 100);` / `// assume janela observada = ~14 dias; mês = 30 dias` / `const burnRatePerDay = slo.errorRate / 14;` / `const daysToExhaustion = burnRatePerDay > 0 ? Math.round(remainingBudget / burnRatePerDay) : null;`. Lado chamador: src/components/agents/detail/InteractiveSLOPanel.tsx:148-151 `computeBudgetBurn(effectiveSlo, targets.errorBudget)` onde `effectiveSlo` vem de `computeSLO(filterTracesByWindow(traces, activeWindow.ms))` (:129-133), com `activeWindow.ms` variando de 3.600.000 (1h) a 2.592.000.000 (30d) conforme :51-56. Exibição: :410 `{burn.consumedPct.toFixed(0)}%` e :425-429 `Em ritmo de exaustão em ~${burn.daysToExhaustion} dia(s)`; o slider do mesmo bloco é rotulado 'Error budget mensal permitido' (:443).

**Correção.** Passar `windowMs` (ou os dias equivalentes) para `computeBudgetBurn` e usar `slo.errorRate / (windowMs / 86400000)` como ritmo diário; para o `consumedPct` mensal, projetar o ritmo diário sobre 30 dias em vez de comparar direto com a taxa da janela.

**Refutador.** Confirmado. src/components/agents/detail/agentMetricsHelpers.ts:269-273: `consumedPct = Math.min(999, (slo.errorRate / errorBudgetPct) * 100)`, comentário '// assume janela observada = ~14 dias; mês = 30 dias' e `const burnRatePerDay = slo.errorRate / 14;`. O chamador passa SLO já recortado: InteractiveSLOPanel.tsx:148-151 `computeBudgetBurn(effectiveSlo, targets.errorBudget)` com `effectiveSlo` vindo de `computeSLO(filterTracesByWindow(traces, activeWindow.ms))` (:129-133) e janelas de 3.600.000 a 2.592.000.000 ms (:50-57). Exibição em :410 e :425-429, slider rotulado 'Error budget mensal permitido' em :443. O fator 336x (14 d / 1 h) confere. Único reparo: o `consumedPct` (taxa de erro da janela vs. budget) é uma medida defensável de consumo da janela; o defeito duro é o `daysToExhaustion` com denominador fixo.

### Latência média do painel de KPI é diluída pelos dias sem tráfego

`src/components/agents/detail/kpiInsights.ts:311`

**Defeito.** compareWindows soma `avgLatency` de cada dia da janela (dias sem requisição entram com 0) e o rótulo divide essa soma pelo número de dias do calendário, não pelo número de dias com tráfego. O valor exibido como "Latência média" é menor que qualquer latência medida.

**O que o usuário vê.** Detalhe do agente › painel "Insights detalhados por KPI" (src/components/agents/detail/KPIDeepInsightsPanel.tsx:285 e :321-322). Um agente que rodou em 2 dos 7 dias com 1200ms de média aparece com "343ms" como latência média do período — o dono conclui que a latência está dentro do SLO quando não está.

**Evidência.** kpiInsights.ts:311-312 `currentLabel: fmtMs(cmp.current / Math.max(1, splitDailyData.current.length))` / `previousLabel: fmtMs(cmp.previous / Math.max(1, splitDailyData.previous.length))` · src/components/agents/detail/agentMetricsHelpers.ts:178 `const current = last.reduce((s, d) => s + pick(d), 0);` com pick = `(d) => d.avgLatency` (KPIDeepInsightsPanel.tsx:79) · agentMetricsHelpers.ts:41-44 preenche dias sem uso com `avgLatency: 0`.

**Correção.** Dividir pelo número de dias com requests > 0 (ou ponderar pela quantidade de requisições de cada dia) ao montar currentLabel/previousLabel.

**Refutador.** agentMetricsHelpers.ts:33-46 preenche todo dia sem registro com `avgLatency: 0`; compareWindows (:166-180) soma `pick(d)` da janela; KPIDeepInsightsPanel.tsx:79 passa `pick = (d) => d.avgLatency`; kpiInsights.ts:307-312 rotula `label: 'Latência média'` com `currentLabel: fmtMs(cmp.current / Math.max(1, splitDailyData.current.length))` — divisor é o número de dias do calendário, não os dias com requisição. O valor aparece na UI em KPIDeepInsightsPanel.tsx:285 e :321-322. Consumidor: AgentRichMetrics.tsx:107.

### "Resumo" da comparação de execuções soma apenas o recorte filtrado/limitado e chama de total

`src/components/agents/traces/CompareTracesSheet.tsx:215`

**Defeito.** Os campos `total_ms`, `total_tokens`, `total_cost` e `counts` do `ExecutionGroup` são somados por `groupBySession` sobre as linhas que já vieram filtradas e paginadas (`limit: 500`, primeira página, ordenadas por `created_at desc`). O sheet apresenta essas somas como "Latência total", "Tokens", "Custo", "Steps", "Info/Warning/Erros" e calcula Δ entre A e B a partir delas. Com filtro de nível/evento/busca ativo, ou com sessão que atravessa a linha 500, os números não são da execução — são do recorte.

**O que o usuário vê.** Tela de traces (src/pages/AgentTracesPage.tsx): o dono filtra por nível "error" para achar a falha, seleciona duas execuções e abre "Comparar execuções". O resumo mostra "Info 0", "Warning 0" e uma "Latência total" que é só a soma das linhas de erro, com Δ colorido como se fosse ganho/perda real de latência entre as duas execuções.

**Evidência.** CompareTracesSheet.tsx:214-262 rótulos "Latência total"/"Tokens"/"Custo"/"Erros" alimentados por `summarize(g)` (:63-73, que só repassa `g.total_ms`, `g.total_tokens`, `g.total_cost`, `g.counts`). Outro lado: src/services/agentTracesService.ts:109-130 acumula sobre `list` recebida; :54-64 aplica `.range(offset, offset + limit - 1)` e os filtros `level`/`event`/`search`; src/pages/AgentTracesPage.tsx:224-234 chama com `level`, `event`, `search` e `limit: 500`.

**Correção.** Ou buscar os traces da sessão sem filtro (segunda query por `session_id`) antes de montar o resumo, ou rotular explicitamente o bloco como "no recorte filtrado (N de M traces)" usando o `total` que `listAgentTraces` já devolve.

**Refutador.** Confirmado lendo os três arquivos. agentTracesService.ts:54-61 aplica `.range(offset, offset+limit-1)` e os filtros `.eq('level')`/`.eq('event')`, e :79-88 filtra `search` em memória; `groupBySession` (:92-130) acumula total_ms/total_tokens/total_cost/counts apenas sobre a lista recebida. AgentTracesPage.tsx:222-234 chama `listAgentTraces` com `level`, `event`, `search` e `limit: 500`, e :239-240 agrupa o resultado. CompareTracesSheet.tsx:63-73 `summarize` só repassa `g.total_ms`/`g.total_tokens`/`g.total_cost`/`g.counts`, e :215-261 rotula "Latência total", "Tokens", "Custo", "Steps", "Info", "Warning", "Erros" com Δ colorido por `fmtDelta`. Nenhum rótulo diz que é recorte. Não documentado em docs/ (as menções a CompareTracesSheet tratam de outra coisa: diff de eventos e 'LangSmith-grade').

### Execucoes bloqueadas por prompt injection (level 'critical') aparecem como verdes/saudaveis na lista de traces

`src/components/agents/traces/ExecutionList.tsx:213`

**Defeito.** `dotColor` e os badges so conhecem error/warning/info. O banco recebe traces com `level: 'critical'` (llm-gateway grava assim ao bloquear injection) e `agent_traces.level` nao tem CHECK algum. Uma sessao cujos traces sao todos 'critical' tem counts.error = 0 e counts.warning = 0 → ponto verde esmeralda e nenhum indicador de falha. O tipo `TraceLevel = 'info'|'warning'|'error'` mente sobre o dado (o agrupador ainda faz `counts[t.level]++`, criando `counts.critical = NaN`, que ninguem le).

**O que o usuário vê.** Tela /agents/traces (src/pages/AgentTracesPage.tsx): uma tentativa de prompt injection bloqueada gera a execucao na lista com bolinha verde e linha '✓ 0', como se tivesse corrido bem; o operador de seguranca nao ve o incidente ate abrir a execucao.

**Evidência.** ExecutionList.tsx:213-215 `const dotColor = e.counts.error > 0 ? 'bg-destructive' : e.counts.warning > 0 ? 'bg-nexus-amber' : 'bg-nexus-emerald';` e :293-299 (badges so de info/warning/error) — do outro lado, supabase/functions/llm-gateway/index.ts:943 e :978 `level: 'critical',` gravados por `recordTrace` em index.ts:423 `await supabase.from('agent_traces').insert({ ... level: p.level, ... })`; src/services/agentTracesService.ts:7 `export type TraceLevel = 'info' | 'warning' | 'error';` e :110-115 `const counts = { info: 0, warning: 0, error: 0 }; ... counts[t.level]++;`; nenhum CHECK em agent_traces (pg_constraint só PK e FK, medido em 26/12/2026).

**Correção.** Incluir 'critical' no tipo, no contador e na cor (critical deve pintar destructive e somar ao badge de erro), ou normalizar 'critical'→'error' na leitura.

**Refutador.** Conferi os dois lados. Front: ExecutionList.tsx:213-215 `dotColor = e.counts.error > 0 ? ... : e.counts.warning > 0 ? ... : 'bg-nexus-emerald'` e :293 badge emerald fixo com `e.counts.info`; agentTracesService.ts:7 `TraceLevel = 'info'|'warning'|'error'` e :110-115 `const counts = { info: 0, warning: 0, error: 0 }; ... counts[t.level]++` (level 'critical' vira counts.critical = NaN, ninguem le). Banco: agent_traces.level e `text` sem CHECK (pg_constraint traz so agent_traces_pkey e agent_traces_agent_id_fkey) e as colunas user_id/workspace_id existem, logo o insert do llm-gateway/index.ts:423 passa; supabase/functions/llm-gateway/index.ts:943 e :978 gravam `level: 'critical'`. Rebaixo de alto para medio por um fato que o achado omite: agent_traces tem 0 linhas em producao (medido agora), entao isso e quebra de contrato latente — nunca foi observado na tela — e nao um incidente em curso.

### Custo, tokens e tempo da execução são somados só sobre o recorte/filtro atual e exibidos como "total"

`src/components/agents/traces/ExecutionTimeline.tsx:565`

**Defeito.** O resumo rotula `total_ms`, `total_tokens` e `total_cost` como "tempo total", "tokens" e "custo" da execução, mas esses números vêm de `groupBySession`, que soma apenas as linhas que a consulta paginada devolveu: janela de 24h por padrão, teto de 500 linhas e — pior — o filtro de nível aplicado no servidor. Com filtro de nível ativo, a soma cobre só os passos daquele nível e segue apresentada como total da execução.

**O que o usuário vê.** Página de Traces do agente: o dono filtra por nível "error" para investigar uma falha. A timeline mostra "2 / 2" passos e "custo $0.00042" — que é o custo apenas dos 2 passos de erro, não da execução inteira, que gastou muito mais. O mesmo acontece com execuções longas: a partir da linha 500 do recorte os passos somem e o custo exibido fica menor que o real, sem nenhum aviso de corte.

**Evidência.** src/components/agents/traces/ExecutionTimeline.tsx:565-571 `<SummaryStat icon={Clock} value={`${total_ms}ms`} label="tempo total" /> ... value={total_tokens.toLocaleString('pt-BR')} label="tokens" ... value={`$${total_cost.toFixed(5)}`} label="custo"`, com os valores vindos de :310 `const { counts, total_ms, total_tokens, total_cost, session_id, traces } = execution;`. Outro lado: src/services/agentTracesService.ts:112-127 soma `tokens_used/cost_usd/latency_ms` só das linhas recebidas; :56-70 `.range(offset, offset + limit - 1)` com `limit = 500`, `if (level && level !== 'all') q = q.eq('level', level)` e janela `gte('created_at', since)` de 24h; src/pages/AgentTracesPage.tsx:222-234 chama com `level` e `limit: 500`.

**Correção.** Buscar os totais da execução por `session_id` (agregação dedicada, sem filtro de nível e sem o teto da listagem) ou rotular os números como "neste recorte" quando houver filtro/corte.

**Refutador.** Conferi os dois lados no código. ExecutionTimeline.tsx:310 desestrutura `{ counts, total_ms, total_tokens, total_cost, ... } = execution` e :565-571 rotula `label="tempo total"`, `label="tokens"`, `label="custo"` sem qualquer ressalva de recorte. agentTracesService.ts:110-130 (`groupBySession`) soma `tokens_used/cost_usd/latency_ms` apenas das linhas recebidas, e a consulta que as traz (:55-72) aplica no servidor `.range(offset, offset+limit-1)` com limit = 500, `if (level && level !== 'all') q = q.eq('level', level)` (:63) e janela de 24h (:69-71). AgentTracesPage.tsx:222-234 passa `level` e `limit: 500`. Portanto, com filtro de nível ativo o rótulo "custo"/"tempo total" cobre só os passos daquele nível. Efeito observável confirmado; severidade medio porque o número não é falso por conta errada, é escopo mal rotulado.

### Diff da contradição troca as linhas quando o mínimo aparece depois do máximo

`src/components/agents/wizard/quickSteps/ContradictionWordDiff.tsx:99`

**Defeito.** O componente assume lineA < lineB. No conflito numérico min/max o detector grava `lineA: min.line, lineB: max.line` na ordem semântica, não na ordem do texto: se a regra de mínimo vem depois da de máximo, lineA > lineB. Aí o painel (a) monta o bloco 'Antes' na ordem invertida, produzindo um diff de palavras contra um texto que não existe no prompt, e (b) afirma o oposto da operação real — `spliceUnifiedRule` sempre substitui min(lineA,lineB) e remove max(lineA,lineB).

**O que o usuário vê.** Wizard de criação rápida de agente → passo do prompt com 'Resposta de no máximo 100 palavras' na linha 3 e 'no mínimo 500 palavras' na linha 7 → painel de autocorreção de contradição: o texto diz 'Linha 7 substituída pela regra unificada, linha 3 removida' enquanto a aplicação substitui a 3 e remove a 7; o cabeçalho lê 'Antes (linhas 7 e 3)' e os destaques de token removido/adicionado ficam errados.

**Evidência.** ContradictionWordDiff.tsx:28-33 `const a = lines[fix.conflict.lineA - 1] ?? ''; const b = lines[fix.conflict.lineB - 1] ?? ''; return { beforeText: `${a}\n${b}`, ... }` e :98-101 `Linha {fix.conflict.lineA} substituída pela regra unificada, linha {fix.conflict.lineB} removida.`; promptContradictions.ts:244-245 `lineA: min.line, lineB: max.line,`; contradictionSuggestions.ts:235-247 `const firstIdx = Math.min(lineA, lineB) - 1; const secondIdx = Math.max(lineA, lineB) - 1; ... out[firstIdx] = indent + unified; out.splice(secondIdx, 1);`.

**Correção.** Normalizar no componente: `const first = Math.min(lineA, lineB), second = Math.max(lineA, lineB)` e usar first/second no bloco 'Antes', no rótulo e na frase da operação.

**Refutador.** Confirmado nos três arquivos. promptContradictions.ts:244-245 grava `lineA: min.line, lineB: max.line` na ordem semântica (o bloco min/max das linhas 236-250), então lineA > lineB sempre que a regra de mínimo vier depois no texto — alcançável, porque extractNumericClaims varre o prompt em ordem. contradictionSuggestions.ts:235-247 normaliza (`firstIdx = Math.min(lineA,lineB)-1`, `out[firstIdx] = indent + unified; out.splice(secondIdx,1)`), mas ContradictionWordDiff.tsx:28-33 monta beforeText como `${lines[lineA-1]}\n${lines[lineB-1]}` sem normalizar, e :51 e :98-101 afirmam 'Antes (linhas lineA e lineB)' / 'Linha lineA substituída..., linha lineB removida' — o oposto da operação aplicada. O componente está em uso: PromptContradictionAutoFixPanel.tsx:231.

### Ligar/desligar, excluir e executar regra de automação falham em silêncio

`src/components/automation/AutomationRulesPanel.tsx:163`

**Defeito.** `toggleRule`, `deleteRule` e `runRule` lançam exceção em caso de erro (cada um faz `if (error) throw error`), mas o painel os chama direto no handler, sem `await`, `try/catch` nem `.catch()`. A rejeição vira unhandled promise rejection: nenhum toast, nenhum estado de erro, nenhuma pista na tela. Como o `refresh()` fica depois do `throw`, a lista nem é recarregada.

**O que o usuário vê.** Aba "Regras de automação" do Centro de Automação: o dono desliga o switch de uma regra; se a RLS barrar ou a rede cair, o switch volta sozinho para "Ativa" e nada mais acontece — ele conclui que "a tela está travada". Clicando na lixeira, a regra simplesmente continua lá, sem mensagem. Clicando em "Executar agora", nada acontece: nem o toast de execução, nem erro — o dono repete o clique achando que não registrou.

**Evidência.** src/components/automation/AutomationRulesPanel.tsx:163-165 `<Switch checked={r.is_active} onCheckedChange={(v) => toggleRule(r.id, v)} /> <Button ... onClick={() => runRule(r.id)} ...> <Button ... onClick={() => deleteRule(r.id)} ...>` — nenhum tratamento. Outro lado: src/hooks/useAutomationRules.ts:80 `if (error) throw error;`, :87 `if (error) throw error;`, :94 `if (error) throw error;` (o `createRule`, chamado pelo `submit` em :58, tem o mesmo problema: `submit` também não trata).

**Correção.** Envolver cada chamada em try/catch no painel (ou mover o toast de erro para dentro do hook, como o `refresh` já faz) e manter o switch otimista com rollback visível.

**Refutador.** Conferi painel e hook por inteiro. AutomationRulesPanel.tsx:163-165: `onCheckedChange={(v) => toggleRule(r.id, v)}`, `onClick={() => runRule(r.id)}`, `onClick={() => deleteRule(r.id)}` — sem await, try/catch ou .catch. useAutomationRules.ts:81, 87 e 94 fazem `if (error) throw error;` e o `refresh()` vem depois do throw, então nem a lista recarrega; `submit` (:56-69) tem o mesmo buraco com `createRule` (:74). Também conferi que não há rede de segurança: o único listener de `unhandledrejection` do app é src/lib/logger.ts:77-82, que apenas registra log — não mostra toast nem estado de erro. Correção de rumo no cenário: o Switch é controlado por `r.is_active` vindo do estado (não é otimista), então ele não "volta sozinho" — simplesmente nunca muda. O efeito final descrito (nada acontece, sem mensagem) está certo.

### Diálogo de timeline fica em "Carregando timeline…" para sempre quando a execução não vem

`src/components/automation/ExecutionTimelineDialog.tsx:97`

**Defeito.** `getExecution` usa `.maybeSingle()` e devolve `null` quando a linha não existe ou a RLS a esconde; o `.catch` do efeito só dispara um toast e deixa `execution` em `null`. A renderização condiciona tudo a `loading || !execution`, então com `loading = false` e `execution = null` o diálogo mostra o spinner 'Carregando timeline…' indefinidamente, sem estado de erro nem de vazio.

**O que o usuário vê.** Central de Automação → Histórico de execuções: o usuário clica numa execução de outro workspace (ou com a linha já apagada, ou com a rede caindo no meio). O diálogo abre, o cabeçalho fica em 'Carregando…' e o corpo gira o spinner para sempre; o toast de erro some em segundos e não resta nenhuma indicação do que houve. Só fechar e reabrir — com o mesmo resultado.

**Evidência.** src/components/automation/ExecutionTimelineDialog.tsx:97-101 `{loading || !execution ? (<div ...><Loader2 ... className="animate-spin" />Carregando timeline…</div>) : (` e :39-42 `getExecution(executionId).then((exec) => setExecution(exec)).catch(() => toast({ title: 'Erro ao carregar execução', variant: 'destructive' })).finally(() => setLoading(false));`. Outro lado: src/services/executionHistoryService.ts:182-189 `.eq('id', id).maybeSingle(); if (error) throw error; return data as unknown as ExecutionRecord | null;` — `null` é retorno normal, não erro. Policy de SELECT (pg_policies `execution_history_member_select`) filtra por workspace/user, então linha de outro workspace vira `null` silencioso.

**Correção.** Separar os três estados: manter `loading` para o spinner e, quando `loading === false && execution === null`, renderizar um bloco de erro/vazio ('Execução não encontrada ou sem permissão').

**Refutador.** Confirmado. src/components/automation/ExecutionTimelineDialog.tsx:39-42 `.catch(() => toast(...)).finally(() => setLoading(false))` sem estado de erro, e :97-101 `{loading || !execution ? (<Loader2 ... /> Carregando timeline…)` — com loading=false e execution=null o spinner fica permanente; cabeçalho :93 mostra 'Carregando…'. Outro lado: src/services/executionHistoryService.ts:182-189 usa `.maybeSingle()` e devolve `null` como retorno normal. Não há ErrorBoundary nem QueryErrorState neste caminho (não é useQuery). Ressalva ao cenário: 'execução de outro workspace' é improvável porque a lista já é filtrada pela RLS; o gatilho realista é erro de rede/linha apagada — o defeito permanece, por isso médio.

### Falha ao listar filas vira "Nenhuma fila criada."

`src/components/automation/QueueMonitorPanel.tsx:29`

**Defeito.** O `catch` do `loadQueues` só dispara um toast e deixa `queues` no `[]` inicial com `loading = false`. Como `listQueues` lança em qualquer erro de PostgREST (RLS, rede, projeto errado), toda falha de leitura é renderizada como o estado vazio legítimo 'Nenhuma fila criada.', com ícone e tudo.

**O que o usuário vê.** Central de Automação → aba de filas. Com a rede oscilando ou a RLS de `task_queues` negando, o painel mostra o cartão 'Nenhuma fila criada.' — o toast vermelho some em segundos e o usuário conclui que precisa criar filas que já existem. Não há botão de 'tentar de novo'.

**Evidência.** src/components/automation/QueueMonitorPanel.tsx:25-34 `try { const data = await listQueues(); setQueues(data); } catch { toast.error('Erro ao carregar filas'); } finally { setLoading(false); }` e :89-95 `queues.length === 0 ? (<Card ...><p>Nenhuma fila criada.</p></Card>)`. Outro lado: src/services/queueManagerService.ts:59-62 `const { data, error } = await supabaseExternal.from('task_queues').select('*').order('name'); if (error) throw error;` — a exceção chega crua no catch.

**Correção.** Guardar o erro em estado (`setError(e)`) e renderizar um bloco de falha com botão 'Tentar de novo' distinto do estado vazio, como já é feito em outros painéis com `QueryErrorState`.

**Refutador.** Confirmado. src/components/automation/QueueMonitorPanel.tsx:25-34 `try { setQueues(await listQueues()) } catch { toast.error('Erro ao carregar filas') } finally { setLoading(false) }` e :89-95 renderiza 'Nenhuma fila criada.' quando `queues.length === 0`; não é useQuery, então não há retry nem QueryErrorState cobrindo. Outro lado: src/services/queueManagerService.ts:59-62 `.from('task_queues').select('*').order('name'); if (error) throw error;` — qualquer erro de PostgREST vira exceção. Painel consumido por src/pages/AutomationCenterPage.tsx:126. `task_queues` tem 0 linhas hoje, o que torna o vazio legítimo indistinguível do erro na prática.

### Painel de otimização de custos engole o erro da consulta de agentes e cai na dica genérica

`src/components/billing/CostOptimizationPanel.tsx:53`

**Defeito.** A query de agentes descarta o `error` por desestruturação (`const { data } = await ...`) e devolve `[]`. Como as recomendações de downgrade de modelo e de agente ocioso dependem só dessa lista, elas somem silenciosamente e o código cai no ramo "se não há nada, mostre a dica de cache". Além disso usa o client de auth (`supabase`), contrariando o ADR 006 (todo `from()` deve usar `externalClient`), que é o único client com o token sincronizado para RLS fora do projeto de auth.

**O que o usuário vê.** Tela: Billing/Custos → bloco "Otimização de Custos". Com a leitura de `agents` falhando, o painel mostra apenas "Dica: Habilite cache de respostas" e nenhum badge de ação prioritária — o dono lê isso como "não há nada caro para corrigir", enquanto agentes em produção com gpt-5/claude-sonnet-4 continuam sem alerta.

**Evidência.** src/components/billing/CostOptimizationPanel.tsx:50-56 `queryFn: async () => { const { data } = await supabase.from('agents').select('id, name, model, status, updated_at'); return data ?? []; }` (sem `error`), :69-86 e :91-111 (recomendações derivadas só de `agents`), :140-149 `if (recs.length === 0) { recs.push({ id: 'tip-caching', ... }) }`. Client de auth: src/integrations/supabase/client.ts:15 e nota em src/integrations/supabase/externalClient.ts:7-8 ("The original supabase client is used ONLY for authentication").

**Correção.** Trocar para `supabaseExternal` e lançar o erro (`if (error) throw error`), exibindo-o no QueryErrorState que o painel já importa.

**Refutador.** A parte principal confere: CostOptimizationPanel.tsx:50-56 `const { data } = await supabase.from('agents').select(...); return data ?? []` sem ler `error`, as recomendações 1 e 2 derivam só de `agents` (:69-86, :91-111) e :140-149 empurra a dica de cache quando recs está vazio. Correção no achado: a segunda alegação (ADR 006 / "único client com o token sincronizado para RLS") não se sustenta — .env.example:10 e :19 apontam VITE_SUPABASE_URL e VITE_EXTERNAL_SUPABASE_URL para o mesmo projeto qdlnzopxrlsoljcrcmzv, e client.ts:15-21 cria o client de auth com persistSession/autoRefreshToken, logo ele carrega a sessão e a RLS funciona. Trocar para supabaseExternal é convenção, não efeito observável.

### Pizza some quando uma fatia tem 100%: arco com início e fim no mesmo ponto não é desenhado

`src/components/charts/LightPieChart.tsx:26`

**Defeito.** Com uma única categoria (ou uma só com valor > 0), `angle = 360` e `sectorPath` calcula `outerStart = polarToCartesian(..., 360)` e `outerEnd = polarToCartesian(..., 0)`, que são exatamente o mesmo ponto (cx, cy − r). Pela especificação SVG, um arco cujos extremos coincidem é omitido por inteiro; o mesmo acontece com o arco interno. O `path` vira só "move + linha + close" e nada aparece — gráfico em branco, sem rótulo (o `showLabels` passa, mas o texto fica solto sobre área vazia).

**O que o usuário vê.** Em Monitoramento, o card "Distribuição por nível" fica em branco sempre que todos os logs da janela são do mesmo nível (cenário comum: só `info`, ou só `error` durante um incidente). O operador vê uma área vazia e conclui que não há dados, quando na verdade 100% dos eventos estão numa categoria só.

**Evidência.** LightPieChart.tsx:25-38 `function sectorPath(... startAngle, endAngle) { const outerStart = polarToCartesian(cx, cy, outerR, endAngle); const outerEnd = polarToCartesian(cx, cy, outerR, startAngle); ... }` com :20-23 `const rad = (angle - 90) * (Math.PI / 180)` — para startAngle=0 e endAngle=360 os dois caem em (cx, cy−outerR); :57 `const angle = total > 0 ? (slice.value / total) * 360 : 0;`. Consumidor: src/pages/MonitoringPage.tsx:389-400 `<h3>Distribuição por nível</h3><LightPieChart data={pieData.map(...)} .../>`.

**Correção.** Tratar o caso de fatia única: quando `angle >= 359.99`, desenhar dois semicírculos (ou um `<circle>` com `stroke-width` = outerR − innerR) em vez de um arco de 360°.

**Refutador.** Refiz a conta sobre as linhas citadas. LightPieChart.tsx:20-23 `rad = (angle - 90) * π/180`; com startAngle=0 e endAngle=360, `outerStart = polarToCartesian(...,360)` → cos(270°)=0, sin(270°)=-1 → (cx, cy-outerR), e `outerEnd = polarToCartesian(...,0)` → (cx, cy-outerR): o mesmo ponto, e idem para o arco interno (:26-29). Arco elíptico com extremos coincidentes é omitido pelo renderizador, então o `d` fica em M + L + Z e não pinta área; não há tratamento de fatia única em lugar nenhum do arquivo (97 linhas, li inteiro). O cenário é alcançável: MonitoringPage.tsx:147-158 monta `levelCounts` por `reduce` sobre os traces filtrados e `pieData` só tem as chaves presentes — todos os traces no mesmo nível dão exatamente uma fatia; consumo em :392-400. O rótulo ainda imprime (`showLabels && angle > 15`, :84), confirmando "texto solto sobre área vazia". Não consta em docs/ (auditoria-estado-2026-08/07-componentes-b.md:39 marca o gráfico como IMPLEMENTADO_TOTAL).

### Remover passo de cadência mostra toast verde mesmo quando a RLS não apagou nada

`src/components/crm/CadenceStepsEditor.tsx:88`

**Defeito.** `deleteCadenceStep` faz `.delete().eq('id', id).eq('workspace_id', wsId)` e só checa `error`. Um DELETE que não casa com a política de RLS retorna 0 linhas sem erro, então a mutation resolve e o `onSuccess` dispara o toast "Passo removido". A política `crm_cadence_steps_member_delete` só permite `user_id = auth.uid() OR is_workspace_admin(...)` — e como o insert nunca grava `user_id` (achado anterior), as linhas existentes ficam com `user_id` NULL e só admin consegue apagar.

**O que o usuário vê.** CRM → editor de passos da cadência: o colaborador clica na lixeira de um passo, vê "Passo removido", e o passo reaparece assim que o `invalidateQueries` refaz a leitura. A cadência continua enviando aquele passo. O `removeStep` também não tem `onError` (linhas 88-94), então um erro real fica mudo.

**Evidência.** CadenceStepsEditor.tsx:88-94 `mutationFn: (id) => deleteCadenceStep(id), onSuccess: () => { invalidate(); toast({ title: 'Passo removido' }); }`; src/services/crmCadenceService.ts:176-187 `const { error } = await supabaseExternal.from('crm_cadence_steps').delete().eq('id', id).eq('workspace_id', wsId); if (error) {...}` — sem checar contagem. Outro lado: política `crm_cadence_steps_member_delete`, `qual = ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** No service, usar `.delete({ count: 'exact' })` (ou `.select('id')`) e lançar quando `count === 0`/retorno vazio; no componente, adicionar `onError` ao `removeStep`.

**Refutador.** Confirmado nos dois lados. CadenceStepsEditor.tsx:88-94: `mutationFn: (id) => deleteCadenceStep(id)`, `onSuccess` invalida e dispara `toast({ title: 'Passo removido' })`, e NÃO há `onError` (contraste com `addStep`, que tem onError em :80-85). crmCadenceService.ts:176-187: `.delete().eq('id', id).eq('workspace_id', wsId)` e só `if (error)` — nenhuma checagem de contagem ou de retorno, então um DELETE que a política não casa resolve sem erro. Banco: `crm_cadence_steps_member_delete` qual `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, e como o insert nunca grava `user_id` (achado anterior, confirmado), as linhas nascem com `user_id` NULL. Não documentado em docs/.

### Erro nas consultas de cadências vira "Nenhuma cadência criada ainda"

`src/components/crm/CadencesPanel.tsx:185`

**Defeito.** O painel não lê `isError` de nenhuma das duas queries. listCadences/listEnrollments lançam corretamente, mas o componente só olha isLoading e `data ?? []`, então falha de leitura cai no mesmo ramo do estado vazio.

**O que o usuário vê.** Tela: CRM → aba Cadências. Com a leitura barrada (RLS/sessão), a tela afirma "Nenhuma cadência criada ainda" — e o operador cria uma cadência duplicada da que já existe. Selecionada uma cadência, a mesma troca acontece em "Nenhuma inscrição nesta cadência", escondendo inscrições ativas que ele acha que pode recriar.

**Evidência.** src/components/crm/CadencesPanel.tsx:56-60 (queries sem tratamento de erro), :122 `const cadences = cadencesQuery.data ?? [];`, :185-190 `) : cadences.length === 0 ? (... Nenhuma cadência criada ainda.)`, :302-306 `{!enrollmentsQuery.isLoading && (enrollmentsQuery.data ?? []).length === 0 && (<p>Nenhuma inscrição nesta cadência.</p>)}`. Serviço lança de fato: src/services/crmCadenceService.ts:77-80 e :308-311 `if (error) { logger.error(...); throw error; }`.

**Correção.** Renderizar <QueryErrorState error={cadencesQuery.error} onRetry={cadencesQuery.refetch} /> (já usado em outros painéis) antes do ramo de lista vazia, idem para enrollmentsQuery.

**Refutador.** Li o arquivo inteiro: `isError`/`error` não aparecem em nenhuma das duas queries (CadencesPanel.tsx:56-60), o ramo é `cadencesQuery.isLoading ? Skeleton : cadences.length === 0 ? 'Nenhuma cadência criada ainda.'` (:183-190, com `cadences = cadencesQuery.data ?? []` em :122) e o mesmo em :302-306 para inscrições. Os serviços de fato lançam (crmCadenceService.ts:77-80 e :308-311). Não há tratamento noutro ponto: o QueryClient (App.tsx:169-188) não define throwOnError, só retry e um onError global de mutations, então nenhum ErrorBoundary captura — depois das 2 tentativas a tela afirma o estado vazio.

### Coluna Empresa da tabela de contatos zera ao buscar: o mapa vem de um recorte filtrado

`src/components/crm/ContactsTable.tsx:31`

**Defeito.** ContactsTable resolve o nome da empresa com um Map montado sobre a prop `companies`, mas a CrmPage alimenta essa prop com a lista de empresas filtrada pelo MESMO texto de busca (ilike sobre crm_companies.name) e limitada a 200. Quando o texto buscado é o nome de um contato, quase nenhuma empresa sobrevive ao filtro e o fallback `?? '—'` passa a mentir que o contato não tem empresa.

**O que o usuário vê.** Aba Contatos do CRM: usuário digita "Silva" para achar o contato. A lista de contatos filtra certo, mas a coluna Empresa vira "—" em todas as linhas (as empresas não se chamam "Silva"). Mesmo sem busca, contato ligado a empresa fora das 200 mais recentes aparece sem empresa.

**Evidência.** src/components/crm/ContactsTable.tsx:31 `const companyName = new Map(companies.map((c) => [c.id, c.name]));` e :90 `{contact.company_id ? (companyName.get(contact.company_id) ?? '—') : '—'}`. src/pages/CrmPage.tsx:89-93 `queryFn: () => listCompanies(debouncedSearch || undefined)` e :291 `companies={companiesQuery.data ?? []}`. src/services/crmService.ts:409-418 `listCompanies(search?, limit = 200)` com `.limit(limit)` e `if (search) query = query.ilike('name', '%'+search+'%')`.

**Correção.** Buscar os nomes das empresas dos contatos exibidos por id (`.in('id', ids)`) ou manter uma query de empresas sem o termo de busca para o mapa de rótulos.

**Refutador.** Os três lados batem. src/components/crm/ContactsTable.tsx:31 `const companyName = new Map(companies.map((c) => [c.id, c.name]));` e :90 `{contact.company_id ? (companyName.get(contact.company_id) ?? '—') : '—'}`. src/pages/CrmPage.tsx:89-93 `queryFn: () => listCompanies(debouncedSearch || undefined)` e :292 `companies={companiesQuery.data ?? []}` — mesmo `debouncedSearch` usado em :82 para os contatos. src/services/crmService.ts:411-420 `listCompanies(search?, limit = 200)` com `.limit(limit)` e `if (search) query = query.ilike('name', '%'+search+'%')`. Logo, buscar nome de contato filtra também as empresas do mapa e a coluna Empresa cai para "—"; e mesmo sem busca, empresa fora das 200 mais recentes some. Não é contrato de banco, é recorte reaproveitado como dicionário — efeito visível na aba Contatos.

### KPIs do CRM calculados sobre o recorte filtrado/limitado e exibidos como total do funil

`src/components/crm/CrmSummaryCards.tsx:35`

**Defeito.** `summarizeDeals` soma apenas os negocios ja carregados, e a consulta que os carrega aplica o filtro de status da tela e um teto de 200 linhas. Os cards apresentam esses numeros como "Negocios abertos", "Forecast ponderado", "Ganhos" e "Taxa de conversao" do pipeline inteiro.

**O que o usuário vê.** Tela CRM (src/pages/CrmPage.tsx): o seletor de status (linha 246) fica ABAIXO dos cards (linha 229). Escolher "Abertos" faz os cards mostrarem "Ganhos 0" e "Taxa de conversao 0,0%" — leitura apresentada como medicao, nao como recorte. Digitar na busca tem o mesmo efeito. Com mais de 200 negocios, "Custo/valor" e contagens ficam truncados mesmo sem filtro.

**Evidência.** CrmSummaryCards.tsx:14-39 (`summary.openCount`, `summary.weightedForecast`, `summary.winRate.toFixed(1)}%`) | CrmPage.tsx:75-79 `queryFn: () => listDeals({ status, search: debouncedSearch || undefined })` e :173 `summarizeDeals(deals, stages)` | crmService.ts:184 `.limit(filters.limit ?? 200)` | crmService.ts:618 `winRate: closed > 0 ? (wonCount / closed) * 100 : 0` (closed = wonCount + lostCount, ambos zero quando o filtro e 'open')

**Correção.** Calcular o resumo por agregacao no banco (count/sum por status, sem filtro de tela), ou rotular explicitamente os cards como "do recorte atual" e recarregar o resumo sem o filtro/limite.

**Refutador.** Linhas batem: CrmPage.tsx:229 `<CrmSummaryCards summary={summary}` vem ANTES de CrmPage.tsx:246 `<Select value={status}`; CrmPage.tsx:173 `summarizeDeals(deals, stages)` sobre CrmPage.tsx:75-78 `listDeals({ status, search })`; crmService.ts:~184 `.limit(filters.limit ?? 200)`; crmService.ts:~618 `winRate: closed > 0 ? ...` com closed = wonCount+lostCount. Rótulos sem ressalva em CrmSummaryCards.tsx:14-39. Rebaixei de alto para médio por duas razões que o achado omite: o filtro nasce em 'all' (CrmPage.tsx:57 `useState<DealStatus|'all'>('all')`), então a visão padrão está certa — o número só mente depois que o usuário filtra; e crm_deals tem 0 linhas em produção (contado via MCP), então hoje não há nem recorte nem truncamento de 200.

### Criar negócio no CRM grava sem user_id e a RLS rejeita todo insert de quem não é admin do workspace

`src/components/crm/DealDialog.tsx:174`

**Defeito.** O dialog chama createDeal, que insere em crm_deals apenas com workspace_id. A policy de INSERT exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)`. Como user_id vai NULL, a comparação dá NULL (não TRUE) e só passa quem é admin do workspace. Medido no banco: user_id não tem default e o único trigger da tabela é update_crm_deals_updated_at (BEFORE UPDATE), ou seja, ninguém preenche a coluna.

**O que o usuário vê.** Tela /crm (src/pages/CrmPage.tsx → DealDialog). Um membro comum do workspace preenche título, estágio e valor, clica em "Criar negócio" e recebe o toast vermelho "Falha ao criar negócio" com a mensagem crua da RLS — em toda tentativa, sempre. Mesmo para o admin (único caminho que funciona hoje) o registro nasce com user_id NULL, o que depois bloqueia update e delete pelas policies que usam a mesma coluna.

**Evidência.** Front: src/components/crm/DealDialog.tsx:174-179 `await createDeal({ ...base, currency: 'BRL', pipeline_id: pipelineId, stage_id: stageId })`; src/services/crmService.ts:215-219 `.from('crm_deals').insert(asJson({ ...input, workspace_id: wsId }))` — nenhum user_id. Banco (MCP SUPABASE FATOR X V2): policy `crm_deals_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; coluna `user_id` uuid, is_nullable YES, column_default null; triggers de crm_deals: só `update_crm_deals_updated_at` BEFORE UPDATE.

**Correção.** Em createDeal (src/services/crmService.ts:217) incluir `user_id: (await supabaseExternal.auth.getUser()).data.user?.id` — ou o id já disponível no contexto de auth — no objeto do insert, junto com workspace_id.

**Refutador.** Conferi os dois lados. Front: src/components/crm/DealDialog.tsx:174-179 chama createDeal; src/services/crmService.ts:215-218 `.from('crm_deals').insert(asJson({ ...input, workspace_id: wsId })).select('*')` — nenhum user_id. Banco (MCP FATOR X V2): coluna user_id uuid, is_nullable YES, column_default null; único trigger de crm_deals é update_crm_deals_updated_at BEFORE UPDATE; policy crm_deals_member_insert with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))). Com user_id NULL a comparação dá NULL, então só passa quem é admin. BAIXEI a gravidade de alto para medio: o cenário "membro comum" quase não existe hoje — dos 12 workspace_members, 11 têm role='admin' e são owner do workspace (is_workspace_admin dá TRUE, o insert passa). Falha garantida só para 1 linha real: role='workspace_admin' (que NÃO está no IN ('owner','admin') da função) num workspace com owner_id NULL. Some-se a isso crm_deals com 0 linhas — a tela nunca foi exercitada. O defeito de contrato é real e todo negócio criado nasce com user_id NULL.

### Salvar e excluir negócio mostram toast verde mesmo quando a RLS não alterou nenhuma linha

`src/components/crm/DealDialog.tsx:194`

**Defeito.** updateDeal e softDeleteDeal fazem `.update(...).eq('id', id)` sem `.select()` e sem checar contagem: quando a policy de UPDATE filtra a linha, o PostgREST devolve 204 sem erro e sem linhas. As duas funções retornam void com sucesso, então onSuccess do dialog dispara "Negócio atualizado" / "Negócio excluído", invalida as queries e fecha o diálogo — sem nada ter mudado no banco.

**O que o usuário vê.** Tela /crm. Um membro que não é admin do workspace (ou qualquer usuário sobre um negócio com user_id NULL, que é como todo negócio criado por este código nasce) edita o valor ou clica em "Excluir negócio": aparece o toast verde, o diálogo fecha, e o negócio reaparece no funil com os dados antigos assim que a lista recarrega.

**Evidência.** Front: src/components/crm/DealDialog.tsx:194-201 `onSuccess: () => { toast({ title: isEdit ? 'Negócio atualizado' : 'Negócio criado' ... }); invalidate(); onOpenChange(false); }` e :215-219 `toast({ title: 'Negócio excluído' ... })`. Service: src/services/crmService.ts:240-245 `const { error } = await supabaseExternal.from('crm_deals').update(asJson(patch)).eq('id', id); if (error) throw error;` e :305-313 (softDeleteDeal, idem). Banco: policy `crm_deals_member_update` using = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `crm_deals_member_delete` com o mesmo predicado.

**Correção.** Trocar por `.update(...).eq('id', id).select('id')` e tratar `data.length === 0` como falha (lançar erro de permissão), em updateDeal e softDeleteDeal; o dialog passa a cair no onError.

**Refutador.** Conferi. src/services/crmService.ts:241 `const { error } = await supabaseExternal.from('crm_deals').update(asJson(patch)).eq('id', id);` e :305-311 softDeleteDeal (`.update({ deleted_at: ... }).eq('id', id)`) — nenhum dos dois tem .select() nem checagem de linhas afetadas, só `if (error) throw`. Front: src/components/crm/DealDialog.tsx:194-201 dispara toast 'Negócio atualizado' e :215-219 'Negócio excluído' em onSuccess. Banco: crm_deals_member_update using = ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)) e crm_deals_member_delete com o mesmo predicado — linha filtrada pela policy volta 204 sem erro. Mesma ressalva da gravidade do achado 1: para 11 dos 12 membros is_workspace_admin dá TRUE e o update realmente aplica; o toast mentiroso só ocorre para quem não é admin, e a tabela está vazia.

### Widget de orçamento mostra "Não configurado" quando a consulta falha ou ainda está carregando

`src/components/dashboard/BudgetWidget.tsx:22`

**Defeito.** O componente destrutura só `data` do `useQuery` e decide tudo por `if (!status?.configured)`. Enquanto a RPC carrega, e também quando ela falha, `status` é `undefined` e o widget renderiza 'Orçamento — Não configurado'. A RPC `check_budget` levanta `RAISE EXCEPTION 'forbidden'` para quem não é membro do workspace, então um erro de permissão (ou de rede) é apresentado como ausência de configuração.

**O que o usuário vê.** Dashboard (`src/pages/DashboardPage.tsx:273`). O workspace tem limite mensal de US$ 500 configurado e já gastou US$ 480, mas se a RPC falhar o card diz 'Orçamento — Não configurado' e leva para /settings/budget como se nada estivesse definido. O usuário perde o sinal de que está perto do teto, exatamente quando ele mais importa.

**Evidência.** src/components/dashboard/BudgetWidget.tsx:15-20 `const { data: status } = useQuery({ queryKey: ["budget-status", workspaceId], queryFn: () => budgetService.checkBudget(workspaceId!), enabled: !!workspaceId, refetchInterval: 60_000 });` (sem `error`/`isLoading`) e :22-31 `if (!status?.configured) { ... <p className="text-meta text-muted-foreground">Não configurado</p>`. Outro lado: src/services/budgetService.ts:83-87 `rpc("check_budget", { p_workspace_id: workspaceId }); if (error) throw error;` e, em produção, `pg_get_functiondef('public.check_budget')` contém `IF auth.uid() IS NOT NULL AND p_workspace_id NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN RAISE EXCEPTION 'forbidden'; END IF;` — além do retorno legítimo `jsonb_build_object('allowed', true, 'configured', false)` quando não há linha em `workspace_budgets`.

**Correção.** Ler `isLoading` e `error` do `useQuery` e dar a cada um seu estado (skeleton e bloco de erro), reservando 'Não configurado' para `status?.configured === false`.

**Refutador.** Confirmado dos dois lados. src/components/dashboard/BudgetWidget.tsx:15-20 destrutura só `data` (sem `isLoading`/`error`) e :22-31 decide por `if (!status?.configured)` renderizando 'Não configurado' com link para /settings/budget. src/services/budgetService.ts:83-87 lança em erro da RPC, e `pg_get_functiondef('public.check_budget')` em produção contém `IF auth.uid() IS NOT NULL AND p_workspace_id NOT IN (SELECT public.get_user_workspace_ids(auth.uid())) THEN RAISE EXCEPTION 'forbidden'` além do retorno legítimo `jsonb_build_object('allowed', true, 'configured', false)` sem linha em workspace_budgets — ou seja, erro e 'não configurado' são indistinguíveis na tela. Consumidor: src/pages/DashboardPage.tsx:273. Ressalva: o caso 'forbidden' é improvável porque o workspaceId vem de useWorkspaceId (workspace do próprio usuário); o gatilho prático é rede/RPC falhando e o flash durante o carregamento.

### Contagem do banner de alertas mostra o limite da consulta como total

`src/components/dashboard/DashboardAlerts.tsx:40`

**Defeito.** A consulta pede no maximo 5 linhas e o titulo exibe alerts.length como se fosse o numero de alertas criticos abertos. Nao ha count exato nem indicacao de corte.

**O que o usuário vê.** Tela / (DashboardPage). Com 50 alertas nao resolvidos o titulo diz "Alertas Criticos (5)". O dono dimensiona a gravidade do incidente por esse numero. Soma-se a isso que o titulo chama todos de criticos enquanto a lista inclui severidades menores (a propria linha 60 trata `severity !== 'critical'`).

**Evidência.** DashboardAlerts.tsx:13 `queryFn: () => getUnresolvedAlerts(5),` | DashboardAlerts.tsx:40 `Alertas Criticos ({alerts.length})` | dashboardService.ts:93-96 `.select('id, title, severity, created_at, is_resolved').eq('is_resolved', false).order('created_at', {ascending:false}).limit(limit)` (sem `{ count: 'exact' }`)

**Correção.** Pedir `{ count: 'exact' }` na consulta e exibir o count real (ex.: "Alertas Criticos (5 de 50)"), como AgentRichMetrics.tsx:93-97 ja faz para o uso truncado.

**Refutador.** Confirmado nas tres linhas. DashboardAlerts.tsx:13 `queryFn: () => getUnresolvedAlerts(5)`; DashboardAlerts.tsx:40 `Alertas Criticos ({alerts.length})`; dashboardService.ts:91-94 faz `.select('id, title, severity, created_at, is_resolved').eq('is_resolved', false).order(...).limit(limit)` sem `{ count: 'exact' }` — nao ha como a tela saber o total. A mistura de severidades tambem confere: DashboardAlerts.tsx:60 trata `a.severity === 'critical' ? bg-destructive : bg-nexus-amber`, ou seja a lista aceita severidade menor sob o titulo "Criticos". Hoje a tabela alerts tem 0 nao resolvidos (contei), entao o erro so aparece quando houver mais de 5.

### Dashboard afirma 'operando sem erros' a partir de 5 traces (ou de uma consulta que falhou)

`src/components/dashboard/DashboardInsight.tsx:24`

**Defeito.** O insight de sucesso só exige `errorTraces.length === 0` sobre `recentTraces`, que a página busca com `getRecentDashboardTraces(5)` e cujo default em caso de falha é `[]`. Ou seja: 5 linhas de amostra — ou um erro de RLS/rede — viram a afirmação de que a produção inteira está sem erros. O mesmo recorte alimenta a contagem 'N erros detectados recentemente', que nunca passa de 5.

**O que o usuário vê.** Tela /dashboard, bloco 'Cognitive Insights': com agentes em produção e falhas acontecendo (basta que os 5 traces mais recentes não sejam de nível error/critical, ou que a leitura de traces falhe), o painel exibe em verde '2 agentes em produção operando sem erros. Tudo funcionando bem!'. O dono lê isso como medição e não vai ao Monitoramento.

**Evidência.** DashboardInsight.tsx:23-26 `const productionAgents = agents.filter(...); if (productionAgents.length > 0 && errorTraces.length === 0) { insights.push({ icon: '✅', text: `...operando sem erros. Tudo funcionando bem!` ... }) }` · :12 `const errorTraces = recentTraces.filter(t => t.level === 'error' || t.level === 'critical');` || outro lado: src/pages/DashboardPage.tsx:91-94 `const { data: recentTraces = [] } = useQuery({ queryKey: ['dashboard_traces'], queryFn: () => getRecentDashboardTraces(5) });`

**Correção.** Basear o insight numa contagem agregada do período (COUNT por nível na janela, via RPC/aggregate) e não na amostra da lista; e não emitir o insight verde quando a consulta de traces falhou (passar o estado de erro ao componente).

**Refutador.** Conferido: DashboardInsight.tsx:12 filtra `recentTraces` por level error/critical e :23-26 emite '✅ N agente(s) em produção operando sem erros. Tudo funcionando bem!' só com `errorTraces.length === 0`; DashboardPage.tsx:91-94 alimenta isso com `getRecentDashboardTraces(5)`; dashboardService.ts:118-135 devolve `[]` tanto no `if (error)` (:125-128) quanto no `catch` (:133-134). Logo, amostra de 5 linhas ou falha de leitura vira afirmação verde de ausência de erro, e o contador de :14 nunca passa de 5. Não encontrei este insight documentado: docs/auditoria-estado-2026-08/07-componentes-b.md:41 classifica DashboardInsight como IMPLEMENTADO_TOTAL 'sem número inventado'; docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:1274 só cita de passagem que getRecentDashboardTraces zera o feed de atividade.

### Edição em massa confirma sucesso mesmo com 0 registros atualizados

`src/components/datahub/BulkEditDialog.tsx:79`

**Defeito.** A edge `datahub-query` responde `{ success: true, updated_count: 0 }` quando o update casa 0 linhas (sem erro de Postgres). O diálogo não trata 0 como falha: dispara `toast.success`, fecha e chama `onSuccess()`.

**O que o usuário vê.** DataHub (src/pages/DataHubPage.tsx:171 → DataBrowser) → seleciona registros → Edição em massa → Confirmar: se nenhum id casar (filtro/permissão), aparece um toast verde '0 registros atualizados', o diálogo fecha e a grade recarrega igual.

**Evidência.** BulkEditDialog.tsx:79 `toast.success(`${result?.updated_count ?? selectedRecords.length} registros atualizados`);` (0 ?? n = 0, ou seja, verde com zero); supabase/functions/datahub-query/index.ts:947 `JSON.stringify({ success: true, updated_count: updated?.length ?? 0, records: updated })`.

**Correção.** Tratar `updated_count === 0` como erro (toast.error e manter o diálogo aberto) e só então fechar/recarregar.

**Refutador.** Confirmado nos dois lados. BulkEditDialog.tsx:79 `toast.success(\`${result?.updated_count ?? selectedRecords.length} registros atualizados\`)` — `??` só cobre null/undefined, então updated_count 0 passa como 0 e o toast fica verde, seguido de handleClose() e onSuccess() nas linhas 80-81. Edge: supabase/functions/datahub-query/index.ts:947 devolve `{ success: true, updated_count: updated?.length ?? 0, records: updated }` com status 200 quando o `.in(id_column, record_ids)` casa 0 linhas (sem erro do Postgres). Tem consumidor: DataBrowser.tsx:482.

### Erro na busca do DataHub mantém a página anterior e o total antigo na tela

`src/components/datahub/DataBrowser.tsx:128`

**Defeito.** O `catch` de `fetchData` só mostra um toast: não zera `data` nem `total`, e não marca estado de erro. Como os filtros, a busca e a paginação já estão aplicados no estado da UI, a tabela continua exibindo o resultado da consulta anterior sob os chips do filtro novo, e o badge '{total} registros' segue descrevendo a consulta velha.

**O que o usuário vê.** Tela: DataHub → Navegador de dados. O usuário adiciona um filtro que a edge recusa (ou perde a rede por um instante): o toast de erro some em segundos e sobra uma tabela com as linhas antigas, o chip do filtro novo aceso e '12.480 registros' no cabeçalho — o usuário lê isso como o resultado filtrado, inclusive ao exportar CSV/JSON a partir dessas linhas.

**Evidência.** src/components/datahub/DataBrowser.tsx:122-132 `const { data: result, error } = await supabaseExternal.functions.invoke('datahub-query', { body }); if (error) throw error; setData(result.data ?? []); setTotal(result.total ?? 0); } catch (e) { toast.error(`Erro ao buscar dados: ...`); } finally { setLoading(false); }` — nenhum `setData([])`, `setTotal(0)` ou flag de erro; e :293-295 `<Badge ...>{total.toLocaleString()} registros</Badge>` segue renderizando o total antigo, com os botões CSV/JSON (:354, :370) exportando o `data` obsoleto.

**Correção.** Guardar o erro em estado no catch e renderizar `QueryErrorState` (já usado em outras telas do repo) no lugar da tabela, limpando `data`/`total` para não misturar resultado velho com filtro novo.

**Refutador.** Confirmei na linha citada: DataBrowser.tsx:122-132 — `if (error) throw error; setData(result.data ?? []); setTotal(result.total ?? 0); } catch (e) { toast.error(...) } finally { setLoading(false) }`, sem setData([]), setTotal(0) nem flag de erro, e o componente não usa QueryErrorState (ao contrário de GuardrailPolicies.tsx:177 e KnowledgeGraphTab.tsx:65). O filtro já está no estado antes do fetch (addFilter :203-211) e o badge `{total.toLocaleString()} registros` (~:293) e os botões CSV/JSON (`disabled={!data.length}`, ~:355/:371, exportam o `data` em memória via handleExportCSV :220-223) continuam servindo o resultado velho. Alcançável por falha de rede ou 429 do checkRateLimit da edge, não só por filtro recusado.

### Prompt criado nunca recebe número de versão: todas as versões ficam v1

`src/components/dialogs/CreatePromptDialog.tsx:74`

**Defeito.** O diálogo calcula `nextVersion` a partir de `versions[0].version` mas usa o número só no texto do resumo; `createPromptVersion` insere apenas agent_id, user_id, content e change_summary. A coluna `prompt_versions.version` tem default 1 e não há trigger que a incremente, então toda versão gravada por esta tela nasce com version = 1.

**O que o usuário vê.** Usuário em /prompts cria a 2ª, 3ª, 4ª versão de um agente: cada card continua mostrando "v1" (PromptsPage.tsx:275) e o resumo automático é sempre "Versão 2" (porque versions[0].version é sempre 1). A ordenação do histórico por `order('version', desc)` fica indefinida entre linhas empatadas, então a lista de versões do agente sai em ordem arbitrária.

**Evidência.** Front: CreatePromptDialog.tsx:74-82 `const nextVersion = (versions[0]?.version || 0) + 1;` seguido de `createPromptVersion({ agent_id, user_id, content, change_summary })` — sem `version`. Serviço: src/services/knowledgeService.ts:339 `.from('prompt_versions').insert(pv)`. Banco (MCP): information_schema diz `version | integer | YES | default 1` e `pg_trigger` em public.prompt_versions não tem nenhum trigger.

**Correção.** Passar `version: nextVersion` no insert (ou calcular no banco com um default/trigger `max(version)+1` por agent_id); ler o `version` do retorno antes de dizer "Prompt criado".

**Refutador.** Conferi os dois lados. Front: CreatePromptDialog.tsx:74-82 calcula nextVersion e chama createPromptVersion({agent_id,user_id,content,change_summary}) sem 'version'; o service é o do knowledgeService (import em :21), e knowledgeService.ts:332-340 insere o objeto cru em prompt_versions. Banco (MCP qdlnzopxrlsoljcrcmzv): information_schema → prompt_versions.version integer, nullable, default '1'; pg_trigger não-interno na tabela = 0 linhas. Logo toda versão gravada por este diálogo nasce version=1 e PromptsPage.tsx:275 renderiza 'v{p.version}'. Ressalva que o achado não diz: o outro caminho (promptVersionService.ts:104-110) passa version corretamente, então o defeito é só do diálogo; e prompt_versions hoje tem 0 linhas, então o v1 errado aparece na primeira vez que alguém usar o diálogo, não há dado errado gravado ainda.

### Criação de dataset sem user_id barra membro não-admin do workspace

`src/components/evaluations/EvaluationDatasetsPanel.tsx:77`

**Defeito.** handleCreateDataset manda name/description/workspace_id, mas não user_id. A policy de INSERT exige `workspace_id ∈ get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`; sem user_id (NULL, sem default nem trigger), a segunda parte só passa para quem é admin do workspace. Membro comum recebe 42501 em toda tentativa.

**O que o usuário vê.** Tela Evaluations, aba Datasets: usuário que é membro (não admin/owner) do workspace clica 'Novo dataset', preenche o nome e confirma — sempre volta erro de permissão e nenhum dataset é criado. Para o owner funciona, o que faz o bug passar despercebido em teste.

**Evidência.** EvaluationDatasetsPanel.tsx:76-81 `const wsId = await getWorkspaceId(); await createEvaluationDataset({ name, description, workspace_id: wsId })`; src/services/evaluationsService.ts:125-129 insere exatamente esse objeto. Banco: policy `evaluation_datasets_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; evaluation_datasets.user_id sem default e sem trigger (pg_attrdef/pg_trigger vazios).

**Correção.** Enviar user_id = id do usuário da sessão no createEvaluationDataset (mesmo ponto onde já se busca o workspace).

**Refutador.** Confere: EvaluationDatasetsPanel.tsx:76-81 manda name/description/workspace_id e evaluationsService.ts:119-129 insere esse objeto; policy evaluation_datasets_member_insert WITH CHECK exige (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)); evaluation_datasets.user_id nullable, column_default NULL, zero triggers de usuário na tabela (medido). Li is_workspace_admin(uuid,uuid): retorna true para owner_id do workspace OU membro com role IN ('owner','admin'). Alcance real medido hoje: select role, count(*) filter (where w.owner_id = wm.user_id) em workspace_members = 11 'admin' todos owners (passam) + 1 'workspace_admin' não-owner (único barrado). Logo 'membro comum recebe 42501 em toda tentativa' é verdadeiro só para 1 de 12 associações — rebaixo de alto para médio.

### Excluir dataset ignora o erro do PostgREST e sempre mostra sucesso

`src/components/evaluations/EvaluationDatasetsPanel.tsx:136`

**Defeito.** handleDeleteDataset faz os dois deletes inline sem desestruturar/checar `error`. O supabase-js resolve a promise com {data, error} — não rejeita em erro de RLS/PostgREST — então o catch só pega falha de rede. Com a policy de DELETE exigindo `user_id = auth.uid() OR is_workspace_admin(...)`, um membro sem permissão vê 'Dataset removido' com o dataset intacto no banco.

**O que o usuário vê.** Tela Evaluations, aba Datasets: membro não-admin clica na lixeira do dataset, confirma 'Excluir', recebe toast verde e a lista é invalidada; o dataset reaparece no refetch (e os test cases continuam lá). O usuário acredita ter apagado dado que continua existindo.

**Evidência.** EvaluationDatasetsPanel.tsx:136-145 `await supabaseExternal.from('test_cases').delete().eq('dataset_id', id); await supabaseExternal.from('evaluation_datasets').delete().eq('id', id); ... toast.success('Dataset removido')`. Banco: pg_policies `evaluation_datasets_member_delete` qual `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; compare com src/services/evaluationsService.ts:154-155 (`deleteTestCase`), que faz `if (error) throw error`.

**Correção.** Usar os services (que checam error) ou desestruturar `{ error }` dos dois deletes e sinalizar falha antes do toast; o padrão correto já existe no mesmo service.

**Refutador.** Código confere: EvaluationDatasetsPanel.tsx:136-138 faz os dois deletes sem desestruturar error e :144 dá toast.success('Dataset removido') fora do try. MAS o mecanismo descrito está errado e a correção proposta não resolveria o caso central: delete barrado por RLS no PostgREST não devolve erro — devolve 204 com zero linhas (a policy evaluation_datasets_member_delete é USING, filtro de linha, não WITH CHECK), então `if (error)` não pegaria. O que falta de fato é checar linhas afetadas (count/select). Alcance medido: evaluation_datasets tem 0 linhas e, em workspace_members, 11 das 12 associações são do próprio owner do workspace (passam em is_workspace_admin, que testa owner_id OR role IN ('owner','admin')); só 1 linha 'workspace_admin' em workspace com owner_id nulo seria silenciosamente barrada. Por isso médio, não alto.

### Falha ao listar agentes no RAGAS vira lista vazia: o QueryErrorState já montado nunca aparece

`src/components/evaluations/RAGASMetricsPanel.tsx:83`

**Defeito.** A queryFn desestrutura só `data` e devolve `data ?? []`, jogando fora o `error` do PostgREST. Como a função nunca lança, o `error` do useQuery é sempre null — e o <QueryErrorState error={erroConsulta} onRetry={recarregar} /> renderizado logo acima é código morto. Qualquer falha (RLS, rede, 400) chega à tela como 'nenhum agente', indistinguível de conta sem agentes.

**O que o usuário vê.** Em Avaliações, se a leitura de agents falhar, o seletor 'Selecionar agente' fica vazio e sem mensagem; o usuário conclui que não tem agente cadastrado e vai criar outro, em vez de ver o erro e o botão 'Tentar de novo' que o painel já tem pronto.

**Evidência.** src/components/evaluations/RAGASMetricsPanel.tsx:82-85 `queryFn: async () => { const { data } = await supabase.from('agents').select('id, name').order('name'); return data ?? []; }` · :87-88 `const erroConsulta = error; const recarregar = refetch;` · :134-138 `{erroConsulta && (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)}`

**Correção.** `const { data, error } = await ...; if (error) throw error; return data ?? [];` — aí o QueryErrorState passa a funcionar.

**Refutador.** CONFIRMADO. src/components/evaluations/RAGASMetricsPanel.tsx:80-86: `const { data: agents = [], error, refetch} = useQuery({ queryKey: ['agents_for_ragas'], queryFn: async () => { const { data } = await supabase.from('agents').select('id, name').order('name'); return data ?? []; } })` — o `error` do PostgREST é desestruturado fora, a queryFn nunca lança, então o `error` do useQuery fica null para sempre e o retry do QueryClient também nunca dispara (promise resolvida). Logo :87-88 (`const erroConsulta = error`) e :134-138 (`{erroConsulta && (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)}`) são código morto, e falha de RLS/rede chega como Select vazio em :164-168. Não é 'não implementado de propósito': o QueryErrorState está montado no JSX justamente para esse caso. Consumidor real: src/pages/EvaluationsPage.tsx:69. A mesma queryFn de workspaces (:90-96) tem o mesmo padrão, mas lá o efeito já é o do achado anterior. Mantive medio: degrada diagnóstico, não corrompe dado.

### Lista de MCP servers esconde falha de leitura atrás de "Nenhum MCP server registrado"

`src/components/integrations/MCPServerManager.tsx:37`

**Defeito.** `loadServers` desestrutura só `data` e descarta `error`; em falha de RLS/rede `data` é null e `servers` fica `[]`. A tela então afirma que não há nada cadastrado. O catch com o comentário "table might not exist yet" também está desatualizado: `mcp_servers` existe no banco (32 colunas), e de todo modo o builder não lança — o erro viria em `{ error }`.

**O que o usuário vê.** Configurações › integrações ou Ferramentas: com a RLS negando `mcp_servers` (workspace não é do usuário) a tela mostra "Nenhum MCP server registrado. Adicione acima para conectar a ferramentas externas." e o badge "0 registrados", mesmo havendo servidores cadastrados.

**Evidência.** MCPServerManager.tsx:36-44 `const { data } = await fromTable('mcp_servers').select('*').order('created_at', { ascending: false }); setServers((data || []) as unknown as MCPServer[]); } catch { /* table might not exist yet */ }`; :120-123 o estado vazio. Banco: `information_schema.columns` lista 32 colunas de `public.mcp_servers`, logo a tabela existe. `removeServer` (:66-69) tem o mesmo problema na escrita: nenhum tratamento de erro nem de count.

**Correção.** Ler `{ data, error }`, exibir o estado de falha separado do vazio (há `EstadoObjetoBanco` para isso) e checar o resultado em `removeServer`.

**Refutador.** Confirmado. MCPServerManager.tsx:36-43 `const { data } = await fromTable('mcp_servers').select('*').order(...)` descarta `error` e faz `setServers((data || []) as unknown as MCPServer[])`, com catch vazio e comentário "table might not exist yet" (:41-43) que o banco desmente: information_schema.columns lista 32 colunas em public.mcp_servers. O estado vazio de :120-123 ("Nenhum MCP server registrado...") e o badge `{servers.length} registrados` (:89-91) aparecem igual em falha de RLS/rede. `removeServer` (:66-69) também não checa `{ error }` nem contagem. Montado em SettingsPage.tsx:404 e ToolsPage.tsx:698.

### Console do WhatsApp mostra "Nenhum evento capturado" quando a consulta falha

`src/components/integrations/WhatsAppLiveConsole.tsx:36`

**Defeito.** O `useQuery` descarta `isError`/`error` e usa `data = []` como default. `listRecentWhatsAppEvents` lança em erro de RLS/rede/workspace, então falha de leitura cai no mesmo estado visual de "ainda não chegou nada" — e o `refetchInterval: 5000` repete isso a cada 5 s indefinidamente, com o selo verde "Conexão Ativa" aceso.

**O que o usuário vê.** Ferramentas › aba WhatsApp (src/pages/ToolsPage.tsx:693): com a RLS negando `whatsapp_webhook_events` ou o workspace não resolvido, a tela diz "Nenhum evento capturado — Aguardando sinais do provedor WhatsApp...". O dono conclui que o webhook não está chegando e vai depurar o provedor, quando o problema é a leitura do banco.

**Evidência.** WhatsAppLiveConsole.tsx:36-44 `const { data: events = [], isLoading, refetch } = useQuery({ queryKey: ['whatsapp_live_events'], queryFn: () => listRecentWhatsAppEvents(50), refetchInterval: 5000 });` — sem isError. :147-158 renderiza o estado vazio sempre que `filteredEvents.length === 0`. src/services/whatsappWebhookService.ts:142-145 `if (error) { logger.error('listRecentWhatsAppEvents failed', ...); throw error; }`.

**Correção.** Ler `isError`/`error` do useQuery e renderizar o estado de falha separado do vazio — o repositório já tem `EstadoObjetoBanco` (src/components/shared/EstadoObjetoBanco.tsx) exatamente para distinguir carregando / objeto ausente / sem permissão / vazio.

**Refutador.** Confirmado. WhatsAppLiveConsole.tsx:36-44 desestrutura só `data = []`, `isLoading` e `refetch`, com `refetchInterval: 5000` e sem `isError`/`error`; :147-158 renderiza "Nenhum evento capturado / Aguardando sinais do provedor WhatsApp..." sempre que `filteredEvents.length === 0`. whatsappWebhookService.ts:134-146 lança em erro e `getWorkspaceId()` (agentService.ts:72-76) lança 'Workspace not found' quando não há workspace — os dois caminhos viram o mesmo estado visual, com o selo verde "Conexão Ativa" (:82-87) aceso. ErrorBoundary não cobre: nada é lançado no render. Montado em ToolsPage.tsx:693. Contexto medido: whatsapp_webhook_events tem 2.319 linhas, então o caminho normal funciona e a confusão só surge em falha de leitura.

### Criar collection falha sempre para membro nao-admin (insert sem user_id)

`src/components/knowledge/KnowledgeBaseDetail.tsx:97`

**Defeito.** `createCollectionForKB` insere `{ name, description, knowledge_base_id }`. O trigger `collections_fill_workspace` preenche apenas `workspace_id` (copiado do knowledge_base) e deixa `user_id` NULL; a policy de insert exige `user_id = auth.uid() OR is_workspace_admin(...)`. Sem user_id, a gravacao so passa para owner/admin do workspace.

**O que o usuário vê.** Tela Conhecimento: membro comum (role diferente de owner/admin em workspace_members) abre "Nova" collection, preenche o nome e clica "Criar" -> toast de erro de RLS em toda tentativa, enquanto para o admin funciona. Nada na tela indica que o recurso e restrito a admin.

**Evidência.** KnowledgeBaseDetail.tsx:97 `await createCollectionForKB(kbId, collName.trim(), collDesc.trim())` | knowledgeService.ts:377-381 `.from('collections').insert({ name, description, knowledge_base_id: kbId })` | banco: `collections_fill_workspace` prosrc = preenche so `NEW.workspace_id` a partir de knowledge_bases; collections_member_insert with_check = `... AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`

**Correção.** Enviar `user_id: auth.uid()` no insert (ou estender o trigger para preencher user_id quando NULL).

**Refutador.** Os dois lados batem: KnowledgeBaseDetail.tsx:97 → knowledgeService.ts:377-382 `.insert({ name, description, knowledge_base_id: kbId })`; `collections_fill_workspace` (pg_proc) só copia workspace_id de knowledge_bases e o trigger é BEFORE INSERT OR UPDATE FOR EACH ROW (pg_trigger.tgtype = 23); collections_member_insert exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` e collections.user_id não tem default. Rebaixei de alto para médio: (a) exige membro não-dono e com papel fora de ('owner','admin'), e hoje não existe nenhum (ver item do delete); (b) o resultado é um toast de ERRO em KnowledgeBaseDetail.tsx:101-103 — falha visível, não um sucesso mentiroso; (c) knowledge_bases está vazia, então nem há KB para abrir o diálogo. As 2 collections existentes têm user_id preenchido e workspace_id NULL: vieram de outro caminho (E2E), não desta função.

### Delete sem checar linha afetada: toast verde para remocao que a RLS barrou

`src/components/knowledge/KnowledgeBaseDetail.tsx:203`

**Defeito.** `deleteDocument`/`deleteCollection` so olham `error`. Um DELETE barrado por RLS nao retorna erro no PostgREST: ele simplesmente afeta 0 linhas. As funcoes devolvem ok e a tela mostra "Documento removido" / "Collection removida".

**O que o usuário vê.** Tela Conhecimento (KnowledgePage -> KnowledgeBaseDetail): membro nao-admin do workspace clica na lixeira de um documento criado por outra pessoa (linhas com user_id NULL, criadas por admin) -> toast verde de sucesso; o invalidateQueries recarrega e o item reaparece na lista. O usuario conclui que a tela esta com bug de atualizacao, nao que nao tem permissao.

**Evidência.** KnowledgeBaseDetail.tsx:200-209 `await deleteDocument(id); toast.success('Documento removido');` e :189-198 (mesma forma para collection) | knowledgeService.ts:383-391 `const { error } = await supabaseExternal.from('documents').delete().eq('id', docId); if (error) throw error;` (sem count/select) | banco: documents_member_delete qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`

**Correção.** Usar `.delete({ count: 'exact' })` ou `.delete().select('id')` e tratar 0 linhas como falha de permissao, com mensagem propria.

**Refutador.** Mecanismo confirmado: knowledgeService.ts:384-391 `const { error } = await supabaseExternal.from('documents').delete().eq('id', docId); if (error) throw error;` sem count/select, e KnowledgeBaseDetail.tsx:200-205 dá `toast.success('Documento removido')` logo depois; policy documents_member_delete qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`. Rebaixei de alto para médio porque o cenário escrito não se sustenta hoje: `is_workspace_admin(uid, ws)` (pg_proc) dá true para o dono do workspace OU para role in ('owner','admin'), e os 12 registros de workspace_members são 11 'admin' que são o próprio owner_id do workspace + 1 'workspace_admin' — ou seja, todo documento VISÍVEL para o usuário atual (policy de select exige workspace_id do usuário ou user_id = ele) também é deletável por ele. As 2 linhas que existem em `documents` são de E2E, com workspace_id e user_id NULL, logo invisíveis para qualquer sessão autenticada. O caminho só abre depois de convidar um membro não-dono com papel do catálogo (teamsService.ts:178-211 grava 'viewer'/'editor'/'operator' etc., nenhum deles em ('owner','admin')).

### KPI do indice vetorial zera em falha de leitura e o aviso de erro nunca aparece

`src/components/knowledge/RealtimeVectorCharts.tsx:49`

**Defeito.** `getChunkEmbeddingStats` e `getKBHealthStats` ignoram o campo `error` das consultas e aplicam `?? 0` no count. Os builders do supabase-js resolvem (nao rejeitam) quando ha erro de RLS ou rede, entao a queryFn nunca lanca: `isError` fica false, o banner de erro da linha 75 nao renderiza e a tela mostra 0% de cobertura e 0 documentos/chunks/colecoes como se fosse medicao.

**O que o usuário vê.** Tela: /knowledge -> painel RAG (src/pages/KnowledgePage.tsx:591 -> RagVersionControl.tsx:83). Usuario sem permissao de leitura em `chunks`/`documents`/`collections`, ou com a rede falhando, le "Cobertura de embedding 0%", "0 prontos / 0 na fila / 0 com erro" e "0 Documentos" — indistinguivel de uma base realmente vazia, sem nenhum aviso de que a leitura falhou.

**Evidência.** Service: src/services/knowledgeService.ts:161 `return { done: done.count ?? 0, pending: pending.count ?? 0, failed: failed.count ?? 0 };` (os tres `error` sao descartados) e :327-330 `docCount: docs.count ?? 0, chunkCount: chunks.count ?? 0, collCount: colls.count ?? 0`. Front: RealtimeVectorCharts.tsx:49-53 `const done = chunkStats?.done ?? 0; ... const coverage = total > 0 ? Math.round((done / total) * 100) : 0;` e :75 `{(chunksError || healthError || throughputError) && ...}` — condicao que nao dispara porque a queryFn resolveu.

**Correção.** Em knowledgeService.ts, lancar quando qualquer um dos counts vier com `error`, para que `isError` acenda o banner que ja existe em RealtimeVectorCharts.tsx:75.

**Refutador.** Conferi os dois services e o componente: knowledgeService.ts:161 `return { done: done.count ?? 0, pending: pending.count ?? 0, failed: failed.count ?? 0 }` (os tres `error` dos builders de :147-160 sao descartados) e :327-329 `docCount/chunkCount/collCount: ... ?? 0` (idem para :322-324); RealtimeVectorCharts.tsx:49-53 monta cobertura e :75 condiciona o aviso a `isError`, que nunca acende para essas duas queries porque a queryFn resolve. Consumo real confirmado: KnowledgePage.tsx:53 e :591 -> RagVersionControl.tsx:5 e :83. Nao achei em docs/ (grep por 'Cobertura de embedding' e por getKBHealthStats em 04-CAMADA-DE-DADOS.md = vazio; o item :1348 e outro defeito, de escopo por knowledge_bases). Duas correcoes ao achado: falha de RLS nao gera `error` — devolve count 0 sem erro, entao o tratamento proposto nao cobriria esse caso; o gatilho real e falha de rede/HTTP. E o banner de :75 nao e codigo morto: `throughputError` acende, porque getIngestionThroughput:535 faz `throw error`.

### Filtro de data do monitoramento compara data UTC com a data local escolhida — some com as últimas 3h de cada dia

`src/components/monitoring/AdvancedTraceFilters.tsx:213`

**Defeito.** `new Date(created_at).toISOString().split('T')[0]` devolve a data em UTC, e é comparada com o valor do `<input type="date">`, que o usuário preenche em horário local (UTC-3). Traces entre 21:00 e 23:59 BRT caem no dia seguinte em UTC e são excluídos do filtro. Além disso, `created_at` é declarado `string | null` e, com null ou data inválida, `toISOString()` lança RangeError dentro do `filter` e derruba a renderização da página inteira.

**O que o usuário vê.** Usuário em /monitoring põe 'Data fim = hoje' para ver os traces do dia; os eventos das últimas 3 horas (21h em diante) somem da lista, e ele conclui que o agente parou de rodar à noite. Tela que consome: MonitoringPage (src/pages/MonitoringPage.tsx:99 `applyTraceFilters<AgentTrace>(...)`).

**Evidência.** src/components/monitoring/AdvancedTraceFilters.tsx:212-219 `const traceDate = new Date(t.created_at ?? '').toISOString().split('T')[0]; if (traceDate < filters.dateFrom) return false;`; tipo em :200 `created_at: string | null`. Outro lado: banco (MCP FATOR X V2) `agent_traces.created_at timestamp with time zone`, `is_nullable = YES` (default now()), ou seja NULL é aceito e `new Date('')` → Invalid Date → RangeError.

**Correção.** Comparar em horário local (ex.: formatar com `toLocaleDateString('sv-SE')` ou montar a janela em ISO com offset) e sair do filtro sem exceção quando a data for inválida.

**Refutador.** Linhas conferidas uma a uma: src/components/monitoring/AdvancedTraceFilters.tsx:212-219 `const traceDate = new Date(t.created_at ?? '').toISOString().split('T')[0]` comparado com `filters.dateFrom`/`dateTo` (valores de `<input type="date">`, horário local), tipo em :200 `created_at: string | null`. Consumidor existe: src/pages/MonitoringPage.tsx:99 `applyTraceFilters<AgentTrace>`. Banco: agent_traces.created_at é timestamptz; a troca de fuso na borda do dia é real. DERRUBO a segunda metade do achado: o RangeError por created_at nulo é especulativo — a coluna tem default now() (confirmado no information_schema) e não achei produtor que grave created_at nulo; a tabela tem 0 linhas. Não consta em docs/ nem no ESTADO-ATUAL.md.

### Falha de RLS/rede na aba Tracing vira 'Nenhum trace registrado'

`src/components/monitoring/TracingPanel.tsx:59`

**Defeito.** `data: traceData = []` dá array vazio em caso de erro; o early-return do estado vazio está ANTES do bloco de erro, então `QueryErrorState` (linha 72) só pode renderizar quando `traceData.length > 0` — ou seja, nunca quando há erro. O serviço lança corretamente, mas o erro nunca chega à tela.

**O que o usuário vê.** Tela: Monitoramento > aba Tracing. Com a policy de `trace_events` negando a leitura, ou com a rede caindo, o usuário vê a tela de boas-vindas 'Nenhum trace registrado — Traces OpenTelemetry aparecerão quando agentes executarem' e conclui que a instrumentação não está ligada. Não há botão de tentar de novo.

**Evidência.** TracingPanel.tsx:48 `const { data: traceData = [], isLoading, error, refetch} = useQuery(...)` · :59-66 `if (traceData.length === 0) return (<... Nenhum trace registrado ...>)` · :72-76 `{erroConsulta && (<QueryErrorState .../>)}` (inalcançável) · src/services/monitoringService.ts:235-237 `if (error) { logger.error(...); throw error; }`

**Correção.** Mover o teste de `erroConsulta` para antes do early-return de lista vazia.

**Refutador.** Mecânica confirmada: TracingPanel.tsx:48 `data: traceData = []`, :59 early-return do estado vazio, :72-76 `{erroConsulta && <QueryErrorState .../>}` depois do return — inalcançável; monitoringService.ts:229-239 lança de fato; App.tsx:169-188 não usa throwOnError, então o erro fica no `error` e nunca vira boundary. Rebaixo de alto para medio por dois motivos verificados: o achado já está documentado como classe em docs/qa/04-PLANO.md etapa 235 (UI-STATE-01, `TracingPanel.tsx:47` citado explicitamente, listado como 'achado resolvido' — ou seja, o QueryErrorState foi acrescentado no lugar errado), e `trace_events` tem 0 linhas em produção, então a tela já mostra esse mesmo estado vazio legitimamente hoje.

### Web Vitals: CLS fixado em 0 ("good") sem nenhuma entrada medida e score "% saudável" dividido pelas métricas que por acaso existiram

`src/components/monitoring/WebVitalsPanel.tsx:93`

**Defeito.** Para CLS o código soma um array possivelmente vazio e grava a métrica de qualquer jeito (ao contrário de LCP, que confere `lcpEntries.length > 0`): sem entradas `layout-shift`, CLS vira 0 com rating 'good', apresentado como medição. O `overallScore` agrava: o denominador é `Object.values(metrics).length`, ou seja, só as métricas coletadas — uma métrica que não pôde ser medida simplesmente some da conta em vez de puxar o score para baixo — e inclui HEAP, que não é Web Vital, no índice rotulado "% saudável" do painel de Web Vitals.

**O que o usuário vê.** Monitoramento (src/pages/MonitoringPage.tsx:733), card Web Vitals: em navegador que não expõe layout-shift o usuário lê CLS 0 com o ícone verde de aprovado; e se só TTFB for coletado e estiver bom, o selo anuncia "100% saudável" com LCP, CLS e INP em branco ("—").

**Evidência.** WebVitalsPanel.tsx:92-96 `const clsEntries = performance.getEntriesByType('layout-shift') as unknown as LayoutShift[]; const clsValue = clsEntries.reduce((sum, e) => sum + (...), 0); collected.CLS = { ..., value: Math.round(clsValue*1000)/1000, rating: getRating('CLS', clsValue), ... }` — sem checar length, diferente de :85 `if (lcpEntries.length > 0)`. :113-115 `const overallScore = Object.values(metrics).length > 0 ? Object.values(metrics).filter(m => m.rating === 'good').length / Object.values(metrics).length : 0;` com HEAP incluído em `metrics` por :100-103. :128-130 renderiza `{Math.round(overallScore * 100)}% saudável`.

**Correção.** Só gravar CLS quando houver entradas; calcular o score sobre as cinco Web Vitals do VITAL_CONFIG (contando a não medida como desconhecida, não como ausente) e manter HEAP fora dele.

**Refutador.** Confirmado linha a linha. WebVitalsPanel.tsx:92-96 grava `collected.CLS` sem checar `clsEntries.length`, ao contrário de :85 `if (lcpEntries.length > 0)` e :78 `if (fcp)` — em navegador sem `layout-shift` o reduce de array vazio dá 0 e `getRating('CLS', 0)` devolve 'good' (:42), renderizado com o ícone verde (:144, RATING_ICONS). E :113-115 `Object.values(metrics).filter(m => m.rating === 'good').length / Object.values(metrics).length` usa como denominador só as métricas coletadas, com HEAP dentro (gravado em :100-103, e HEAP nem está no VITAL_CONFIG de :31-37), exibido como `{Math.round(overallScore * 100)}% saudável` em :129. Consumidor: MonitoringPage.

### Falha de leitura do Oracle vira "Sem Dados Operacionais"; o estado de erro da tela e codigo morto

`src/components/oracle/OracleAnalyticsPanel.tsx:68`

**Defeito.** `fetchOracleHistory` captura o erro do PostgREST, loga e devolve `[]`. Como a funcao nunca rejeita, `error` do useQuery e sempre undefined: o ramo `QueryErrorState` (linha 120-122) nunca executa e a tela cai no ramo de lista vazia.

**O que o usuário vê.** Tela Oracle (src/pages/OraclePage.tsx:145), aba de analytics: com RLS negando a leitura, sessao expirada ou rede fora, o painel exibe "Sem Dados Operacionais — As metricas surgirao apos a primeira sessao do conselho", sugerindo que nunca houve sessao. O usuario nao tem botao de tentar de novo nem indicacao de falha.

**Evidência.** OracleAnalyticsPanel.tsx:66-69 `queryFn: () => fetchOracleHistory({})` e :120-122 `erroConsulta ? <QueryErrorState .../>` | src/lib/oracleHistory.ts:85-90 `const { data, error } = await query; if (error) { logger.error('Failed to fetch oracle history', ...); return []; }`

**Correção.** Em `fetchOracleHistory`, lancar o erro (`throw error`) em vez de devolver `[]`; o painel ja tem o `QueryErrorState` pronto para recebe-lo.

**Refutador.** Confirmado no código: oracleHistory.ts:83-88 `const { data, error } = await query; if (error) { logger.error(...); return []; }` — a função resolve sempre, então OracleAnalyticsPanel.tsx:68 `queryFn: () => fetchOracleHistory({})` nunca produz `error`, e o ramo OracleAnalyticsPanel.tsx:120 `{erroConsulta ? <QueryErrorState error={erroConsulta} onRetry={recarregar} />` é inalcançável (também mata o retry do QueryClient: sem rejeição não há tentativa). Corrijo um ponto do cenário: RLS negando leitura NÃO gera erro no PostgREST, devolve 0 linhas — o gatilho real é rede fora ou 401 de sessão expirada. Médio e não alto porque oracle_history tem 0 linhas (MCP), então o texto "Sem Dados Operacionais" hoje é verdade de qualquer jeito; o estado parcial já está registrado em docs/auditoria-estado-2026-08/06-componentes-a.md:44, mas o erro engolido não.

### Benchmark do Oráculo mostra confiança 0%, consenso 0%, 0 tokens e elege um "melhor algoritmo" arbitrário

`src/components/oracle/OracleComparisonPanel.tsx:147`

**Defeito.** O painel lê confidence_score, consensus_degree e metrics.total_tokens do retorno de `oracle-council`, mas esses campos só existem no ramo SSE da edge. invokeTracedFunction usa functions.invoke (JSON), e a resposta JSON devolve apenas final_response, stage1_results, degraded e metrics {total_latency_ms, total_cost_usd, models_used, models_failed}. O vencedor é escolhido por confidence_score; com todos undefined, o reduce devolve o primeiro da lista.

**O que o usuário vê.** Oráculo › Modo Benchmarking: o usuário roda os 3 modos, vê "Conf. 0%" e "Cons. 0%" em todos os cards, "Volume Tokens 0" no resumo e um troféu de "Melhor Algoritmo" sempre no primeiro modo selecionado (council). A comparação que justifica a escolha de estratégia é decorativa, e o JSON exportado carrega os mesmos campos vazios.

**Evidência.** OracleComparisonPanel.tsx:147-152 `successfulRuns.reduce((best, r) => (r.result!.confidence_score ?? 0) > (best.result!.confidence_score ?? 0) ? r : best).mode`; :157 `tokens: acc.tokens + (r.result?.metrics?.total_tokens ?? 0)`; :408 `((run.result.confidence_score ?? 0) * 100).toFixed(0)}%`; :416 idem consensus_degree · supabase/functions/oracle-council/index.ts:450-462 resposta não-stream: `{ final_response, stage1_results, degraded, metrics: { total_latency_ms, total_cost_usd, models_used, models_failed } }` (confidence_score/consensus_degree/total_tokens só em :344-358, dentro do `sendUpdate('final')` do ramo SSE) · src/services/llmGatewayService.ts:57 `supabaseExternal.functions.invoke(functionName, { body, headers: { traceparent } })` — sem accept SSE.

**Correção.** Incluir confidence_score, consensus_degree e total_tokens também na resposta JSON de oracle-council, ou marcar na UI esses campos como indisponíveis ("—") em vez de 0% e não eleger vencedor sem a métrica.

**Refutador.** OracleComparisonPanel.tsx:94-110 chama `invokeTracedFunction('oracle-council', ...)`; llmGatewayService.ts:58-60 usa `functions.invoke` só com body + traceparent (sem accept SSE). Na edge, supabase/functions/oracle-council/index.ts:145 `const isStream = req.headers.get('accept') === 'text/event-stream'` e a resposta JSON (:450-463) devolve apenas `final_response, stage1_results, degraded, metrics{total_latency_ms, total_cost_usd, models_used, models_failed}` — `confidence_score`/`consensus_degree`/`total_tokens` só existem no ramo SSE (:344-358). A UI lê esses campos em :408 e :416 (`(… ?? 0) * 100`), soma tokens em :157 e exibe em :312-313, e elege o vencedor por `confidence_score` em :147-152 — com todos undefined o `reduce` mantém o primeiro (`>` falso), exibido como "Melhor Algoritmo" em :324-325. Consumidor: src/pages/OraclePage.tsx:144.

### Falha ao ler o histórico do Oráculo e exibida como 'Nenhuma consulta no histórico'

`src/components/oracle/OracleHistory.tsx:176`

**Defeito.** `fetchOracleHistory` engole o erro e devolve `[]`. O componente nao tem nenhum estado de erro: `entries.length === 0` cai direto no texto 'Nenhuma consulta no histórico' e o cabecalho mostra 'Histórico (0)'. Falha de rede/RLS vira ausencia de dado.

**O que o usuário vê.** Tela /oraculo: com a sessao expirada ou a tabela inacessivel, o usuario le que nunca consultou nada e pode refazer (e repagar) consultas que ja existem no banco.

**Evidência.** OracleHistory.tsx:40-45 `const data = await fetchOracleHistory(filters); setEntries(data);` e :176-179 `{entries.length === 0 ? (<div ...>Nenhuma consulta no histórico</div>)` — do outro lado, src/lib/oracleHistory.ts:86-89 `if (error) { logger.error('Failed to fetch oracle history', ...); return []; }`

**Correção.** Propagar o erro (ou devolver `{ data, error }`) e renderizar estado de erro com retry, separado do vazio — o repo ja tem `QueryErrorState` e `EstadoObjetoBanco` para isso.

**Refutador.** Confirmado linha a linha: oracleHistory.ts:86-89 `if (error) { logger.error(...); return []; }`; OracleHistory.tsx:40-45 `const data = await fetchOracleHistory(filters); setEntries(data); setLoading(false)` sem nenhum estado de erro; :108 `Histórico ({entries.length})` e :176-179 `Nenhuma consulta no histórico`. O componente nao usa react-query, entao nao ha QueryErrorState nem retry que o salve; consumidor real e OraclePage.tsx:137. Rebaixo de alto para medio: o efeito e informativo (histórico some), nao corrompe nem gasta dinheiro sozinho, e hoje oracle_history tem 0 linhas em producao (medido agora).

### Configuração do Deep Research avisa "sincronizada" mesmo quando o servidor recusou a gravação

`src/components/oracle/ResearchSettingsDialog.tsx:70`

**Defeito.** `handleSave` tem try/catch, mas `updateSaved` (o `update` de `useResearchConfig`) engole a falha do upsert em um catch vazio depois de já ter gravado no localStorage. O catch do diálogo nunca dispara: o toast de sucesso sai sempre, inclusive quando a RLS/rede recusou o upsert em `user_research_configs` e quando não há usuário logado (userId null → nem tenta gravar). O próprio diálogo promete, na descrição, que "as alterações são sincronizadas na sua conta e disponíveis em todos os dispositivos".

**O que o usuário vê.** Oráculo › Configurar (Deep Research): o usuário ajusta iterações/limites, clica Salvar, lê "Configuração sincronizada" e fecha. Em outro navegador os valores antigos continuam, porque nada foi para o banco.

**Evidência.** ResearchSettingsDialog.tsx:78-85 `try { await updateSaved(result.data as ResearchConfig); ...; toast.success(cfgLoading ? 'Configuração salva' : 'Configuração sincronizada'); setOpen(false); } catch { toast.error(...) }` e :111 ("sincronizadas na sua conta e disponíveis em todos os dispositivos"). src/lib/researchConfig.ts:202-208 `if (userId) { try { await upsertRemoteConfig(userId, next); } catch { // Erro já logado; localStorage garante persistência local } }` — rejeição absorvida, nada propagado.

**Correção.** Propagar a falha do upsert (re-lançar em `update`, ou devolver um resultado) e diferenciar na mensagem o que ficou só local do que foi sincronizado.

**Refutador.** Confirmado. researchConfig.ts:195-208: `update` grava localStorage, dispara o evento e então `if (userId) { try { await upsertRemoteConfig(userId, next); } catch { /* Erro já logado; localStorage garante persistência local */ } }` — a rejeição é absorvida (upsertRemoteConfig em :109-120 faz logger.warn e `throw error`, mas o throw morre nesse catch) e com `userId` null nem tenta gravar. ResearchSettingsDialog.tsx:70-85: o catch do diálogo nunca dispara, `toast.success(cfgLoading ? 'Configuração salva' : 'Configuração sincronizada')` sai sempre; a descrição em :110 promete "As alterações são sincronizadas na sua conta e disponíveis em todos os dispositivos".

### Apagar uma conexão no canvas de orquestração não grava: a aresta volta sozinha

`src/components/orchestration/GraphCanvas.tsx:166`

**Defeito.** onEdgesChange é passado cru do useEdgesState, mexendo só no estado local do React Flow; e handleNodesChange só propaga changes do tipo 'position' (descarta 'remove'). Nenhum caminho de remoção chama onChange, que é quem grava via agentGraphService.updateGraph. Pior: o useEffect de ressincronização reaplica as props, e o próximo onChange (arrastar um nó) reenvia `edges` vindo das props — ou seja, regrava no banco a aresta que o usuário acabou de apagar.

**O que o usuário vê.** Tela /orquestracao (src/pages/AgentOrchestrationPage.tsx:244). O usuário seleciona uma seta entre dois nós e aperta Backspace: a seta some da tela. Em seguida ele arrasta qualquer nó (ou recarrega a página) e a seta reaparece — e o grafo continua executando aquele caminho. Adicionar aresta grava (onConnect), apagar não: a assimetria é invisível até a execução seguir o caminho "removido".

**Evidência.** src/components/orchestration/GraphCanvas.tsx:166 `onEdgesChange={onEdgesChange}` (handler direto de :73 `useEdgesState`); :150 `if (c.type !== 'position' || c.dragging === true) continue;` descarta changes 'remove'; :82-90 onConnect é o único que chama `onChange(nodes, newEdges)`; :78-80 `useEffect(() => setReactEdges(rfEdges), ...)` reimpõe as props. Consumo: src/pages/AgentOrchestrationPage.tsx:118-122 `handleGraphChange` → `gravarGrafo(activeGraph.id, { nodes, edges })`; o grep de `edges` nessa página (linhas 118,120,134,141,143,216,246) mostra que só handleNodeDelete remove aresta, nunca o canvas.

**Correção.** Wire `onEdgesDelete`/`onNodesDelete` (ou filtrar changes de tipo 'remove' em handleNodesChange/onEdgesChange) para montar a lista nova e chamar `onChange(nodes, edgesRestantes)`.

**Refutador.** Li o arquivo inteiro. src/components/orchestration/GraphCanvas.tsx:166 `onEdgesChange={onEdgesChange}` é o handler cru de :73 useEdgesState (só estado local); :150 `if (c.type !== 'position' || c.dragging === true) continue;` em handleNodesChange descarta changes 'remove'; :82-90 onConnect é o único ponto que chama onChange com arestas; :78-80 `useEffect(() => setReactEdges(rfEdges))` reimpõe as props. reactflow ^11.11.4 (package.json:138) tem deleteKeyCode='Backspace' por padrão e elementsSelectable ligado, então apagar aresta pelo teclado é possível na UI. No consumidor src/pages/AgentOrchestrationPage.tsx:118-122 handleGraphChange grava via gravarGrafo, e :231-243 handleNodeDelete é o único lugar que filtra arestas — confirmei lendo as duas funções. Logo: arrastar um nó depois de apagar a aresta reenvia `edges` das props e regrava a aresta. Mantive medio (agent_graphs tem 0 linhas hoje).

### Falha ao carregar permissões esconde todos os botões como se o usuário não tivesse acesso

`src/components/rbac/AccessControl.tsx:41`

**Defeito.** AccessControl lê apenas `can` e `loading` do useRBAC e ignora `error`. Quando a leitura de RBAC falha (rede, RLS, roles/role_permissions/permissions indisponíveis), useRBAC termina com `loading: false`, `permissions: new Set()` e `error` preenchido — e o componente cai no `fallback` (default `null`). Cada botão/seção protegida some sem nenhuma mensagem. O serviço foi corrigido de propósito para lançar em vez de silenciar (comentário em rbacService.ts:167), e o componente volta a silenciar.

**O que o usuário vê.** Usuário autenticado com papel válido abre qualquer tela protegida durante uma falha transitória do Supabase: some "Criar Agente", somem as ações de edição/exclusão, e o app parece somente-leitura sem explicar por quê. Se ele clicar numa ação guardada por useAccessGuard, recebe o toast "Acesso Negado — Você não tem permissão", que é falso.

**Evidência.** src/components/rbac/AccessControl.tsx:41 `const { can, loading } = useRBAC();` e :54 `return <>{fallback}</>;` (sem olhar `error`); src/hooks/useRBAC.ts:77-85 `catch (err) { setState((prev) => ({ ...prev, loading: false, error: ... })) }` com `permissions` vazio; src/services/rbacService.ts:167-169 `// Sem o throw, um erro na consulta de roles ... virava roleId '' e o usuario ficava SEM nenhuma permissao, em silencio` + `if (roleResult.error) throw roleResult.error;`; src/components/rbac/AccessControl.tsx:80 `toast.error('Acesso Negado', ...)`.

**Correção.** Consumir `error` do useRBAC: quando houver erro, renderizar um estado de falha (ou manter o children desabilitado com aviso "não foi possível verificar permissões — tente novamente"), nunca o mesmo fallback de "sem acesso"; em useAccessGuard, bloquear a ação com mensagem de falha de verificação em vez de "Acesso Negado".

**Refutador.** Confirmado no código: src/components/rbac/AccessControl.tsx:41 lê só `{ can, loading }` e :54 cai no fallback (default null); src/hooks/useRBAC.ts:77-85 termina com loading:false, permissions vazio e error preenchido; ninguém renderiza esse `error` (grep: nenhum consumidor lê useRBAC().error). O gate está vivo hoje — conferi no banco FATOR X V2: permissions=39, roles=6, role_permissions=106, user_roles=9 (o doc de 2026-08 que dizia "permissions sempre vazio" está desatualizado), e <AccessControl> é usado em 16 arquivos. DERRUBO METADE: o toast falso "Acesso Negado" (:80) vem de useAccessGuard, que não tem nenhum consumidor (grep em src: só o re-export em src/components/rbac/index.ts:1) — esse cenário não existe na UI. Gravidade cai para médio: exige falha transitória e não é furo de autorização (docs/auditoria-funcionalidades-2026-11/07-seguranca-compliance.md:75 registra o gate como "UX, não autorização"; a autorização real é RLS).

### Feed de webhooks: erro da aba WhatsApp é descartado e vira 'Nenhum evento WhatsApp recebido'

`src/components/routing/RoutingEventsMonitor.tsx:34`

**Defeito.** A query de CRM tem o `error` ligado ao `QueryErrorState`; a de WhatsApp desestrutura só `data` e `isLoading`. `listRecentWhatsAppEvents` lança em caso de erro, mas ninguém lê esse estado: `whatsappEvents` fica no default `[]` e a aba mostra o vazio, com o badge 'Real-time' verde piscando no cabeçalho.

**O que o usuário vê.** Tela: Configuração de Roteamento (`src/pages/RoutingConfigPage.tsx:230`), card 'Live Webhook Feed', aba WhatsApp. Com a leitura de `whatsapp_webhook_events` falhando (RLS/workspace/rede), o operador lê 'Nenhum evento WhatsApp recebido.' a cada 10s e conclui que o webhook do WhatsApp parou de chegar, quando o problema é a própria consulta.

**Evidência.** src/components/routing/RoutingEventsMonitor.tsx:34-38 `const { data: whatsappEvents = [], isLoading: loadingWhatsApp } = useQuery({ queryKey: ['whatsapp_webhook_events_routing'], queryFn: () => listRecentWhatsAppEvents(20), refetchInterval: 10000 });`; :164-167 `: whatsappEvents.length === 0 ? (... 'Nenhum evento WhatsApp recebido.')`; compare com :31 `const erroConsulta = error;` (só do CRM) · src/services/whatsappWebhookService.ts:142-145 `if (error) { logger.error('listRecentWhatsAppEvents failed', ...); throw error; }`

**Correção.** Capturar também o `error` da segunda query e renderizar `QueryErrorState` dentro da aba WhatsApp.

**Refutador.** Confirmado e com dado real em risco: src/components/routing/RoutingEventsMonitor.tsx:34-38 desestrutura só `{ data: whatsappEvents = [], isLoading: loadingWhatsApp }` enquanto :21-32 liga `error`/`refetch` apenas à query de CRM; src/services/whatsappWebhookService.ts:142-145 faz `logger.error(...); throw error;`. Falha → :164-167 'Nenhum evento WhatsApp recebido.' a cada 10s. whatsapp_webhook_events tem 2319 linhas no banco, ou seja, aqui o vazio nunca é o estado verdadeiro — é sempre falha de leitura (RLS por workspace owner, `whatsapp_events_all`) ou rede.

### Busca visual mostra '0 resultado(s) encontrado(s)' quando a busca semântica falhou

`src/components/search/VisualSearchButton.tsx:52`

**Defeito.** A edge `visual-search` não checa o status da chamada interna a `semantic-search`: faz `searchData = await searchResp.json()` e devolve 200 com `results: searchData?.results ?? []`, `total: searchData?.total ?? 0`. O componente trata qualquer 200 como sucesso e anuncia o total em toast verde.

**O que o usuário vê.** Tela: qualquer tela que embute o botão 'Buscar por imagem' (Conhecimento/RAG). Se a busca semântica responder 401/500/orçamento esgotado, o usuário recebe um toast de SUCESSO dizendo '0 resultado(s) encontrado(s)' com a descrição da imagem — e conclui que a base não tem nada parecido, em vez de saber que a busca falhou.

**Evidência.** VisualSearchButton.tsx:52-54 `toast.success(`${response.total} resultado(s) encontrado(s)`, { description: response.description.slice(0, 120) })` · supabase/functions/visual-search/index.ts:205-212 `const searchData = await searchResp.json(); return new Response(JSON.stringify({ description, results: searchData?.results ?? [], total: searchData?.total ?? 0 }), ...)` (sem `if (!searchResp.ok)`)

**Correção.** Na edge, verificar `searchResp.ok` e propagar o erro; no componente, só usar `toast.success` quando o payload trouxer resultado válido.

**Refutador.** Confirmado nos dois lados. supabase/functions/visual-search/index.ts:191-214: `fetchWithTimeout(.../semantic-search)`, `const searchData = await searchResp.json()` e retorno 200 com `results: searchData?.results ?? []`, `total: searchData?.total ?? 0` — não há `if (!searchResp.ok)`. VisualSearchButton.tsx:52-54 `toast.success(\`${response.total} resultado(s) encontrado(s)\`)`; searchService.ts:57-71 só lança quando `functions.invoke` devolve erro, o que não ocorre num 200. Consumidor existe: src/pages/SearchPage.tsx:86 `<VisualSearchButton onResults={handleVisual} topK={15} />`. Vale para resposta de erro em JSON (401/500 com corpo JSON); corpo não-JSON cai no catch da edge e vira 500, aí o toast é de erro.

### Trilha de auditoria lê colunas que a view não tem: CSV de "prova" sai com "undefined" e "{}" em toda linha

`src/components/security/AuditLogSection.tsx:49`

**Defeito.** A tela consome `audit_log_safe`, que expõe apenas id, workspace_id, user_id, action, resource, resource_id, ip_address, created_at. O componente lê `entity_type`, `entity_id`, `metadata`, `description`, `details` e `user_email` — nenhuma existe. Como são acessos a campo em `Record<string, unknown>` (não embed), não há erro do PostgREST: tudo vira `undefined` silenciosamente. Os campos que existem de verdade (`resource`, `resource_id`, `user_id`, `ip_address`) não são exibidos nem exportados.

**O que o usuário vê.** Página de Segurança, bloco "Audit Trail": a lista mostra data, ação e, no lugar da descrição, o literal "{}" em todas as linhas, com a coluna de usuário em branco. Ao clicar em CSV (o próprio comentário do arquivo diz que "a trilha de auditoria é prova"), o arquivo sai com a coluna "Tipo" = `undefined` em todas as linhas, "Entity ID" vazia e "Metadata" = `{}` — uma prova de auditoria sem o recurso tocado, sem quem tocou e sem IP.

**Evidência.** src/components/security/AuditLogSection.tsx:49-55 `const linhas = rows.map((l) => [ new Date(l.created_at as string).toISOString(), l.action, l.entity_type, l.entity_id || '', JSON.stringify(l.metadata || {}) ]);` e :110 `{(log.description as string) || (log.details as string) || JSON.stringify(log.metadata || {}).substring(0, 100)}` e :111 `{(log.user_email as string) || ''}`. Fonte: src/services/securityService.ts:204-208 `supabaseExternal.from('audit_log_safe').select('*', { count: 'exact' })`. Outro lado (MCP SUPABASE FATOR X V2): `select column_name from information_schema.columns where table_name='audit_log_safe'` -> id, workspace_id, user_id, action, resource, resource_id, ip_address, created_at. Em :56 `String(c)` transforma o `undefined` no texto "undefined" dentro do CSV.

**Correção.** Mapear para as colunas reais da view: `resource` no lugar de `entity_type`, `resource_id` no lugar de `entity_id`, e trocar `metadata`/`description`/`user_email` por `resource`/`user_id`/`ip_address` (ou estender a view se metadata for mesmo necessária).

**Refutador.** Contrato conferido por mim nos dois lados. Front: src/components/security/AuditLogSection.tsx:48-54 monta o CSV com `l.entity_type`, `l.entity_id`, `l.metadata`, e :110-111 lê `log.description`/`log.details`/`log.metadata`/`log.user_email`; a fonte é securityService.ts:201-207 `from('audit_log_safe').select('*', { count: 'exact' })`. Banco (MCP FATOR X V2): information_schema.columns de audit_log_safe = id, workspace_id, user_id, action, resource, resource_id, ip_address, created_at — nenhum dos campos lidos existe. Como são acessos em Record<string, unknown>, não há PGRST; vira `undefined`/'{}' mesmo. Rebaixo de alto para medio porque medi `count(*) from audit_log_safe` = 0: hoje a seção renderiza "Nenhum evento registrado" e os botões CSV/JSON nem aparecem (condição `logs.length > 0`, linha 84) — o efeito só surge quando houver evento. (Uma imprecisão do achado: as linhas que cita como 49 e 110-111 batem no conteúdo, mas o cabeçalho real do CSV é ['Data','Ação','Tipo','Entity ID','Metadata'].)

### Criação de guardrail não grava user_id que a RLS exige — membro não-admin nunca consegue criar

`src/components/security/GuardrailPolicies.tsx:87`

**Defeito.** `createGuardrailPolicy` insere apenas `{ name, type, workspace_id }`. A policy de INSERT de `guardrail_policies` exige, além do workspace, `user_id = auth.uid() OR is_workspace_admin(...)`. A coluna `user_id` não tem default nem trigger BEFORE INSERT, então fica NULL e a primeira cláusula nunca é satisfeita: só passa quem é admin do workspace. Para qualquer outro membro o insert é recusado em toda tentativa.

**O que o usuário vê.** Tela: Segurança (src/pages/SecurityPage.tsx:374). Um membro do workspace que não é admin abre 'Novo guardrail', dá nome, escolhe o tipo, clica em Criar e recebe sempre 'new row violates row-level security policy for table guardrail_policies'. Efeito colateral: as linhas criadas por admins ficam com user_id NULL, o que depois quebra o toggle e o delete (achado seguinte).

**Evidência.** src/components/security/GuardrailPolicies.tsx:86-87 `const wsId = await getWorkspaceId(); await createGuardrailPolicy(grName.trim(), grType, wsId);`. src/services/securityService.ts:258-260 `.from('guardrail_policies').insert({ name, type, workspace_id: workspaceId })` — sem user_id. Do outro lado, banco qdlnzopxrlsoljcrcmzv: policy `guardrail_policies_member_insert` (INSERT, authenticated) with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; coluna `user_id uuid`, is_nullable YES, column_default NULL; único trigger da tabela é `trg_audit_guardrail_policies AFTER INSERT OR DELETE OR UPDATE` (não preenche nada).

**Correção.** Passar o id do usuário no insert (`user_id: (await supabase.auth.getUser()).data.user?.id`) em securityService.ts:258, ou criar trigger BEFORE INSERT com `NEW.user_id = auth.uid()`.

**Refutador.** Confirmei os dois lados. Front: GuardrailPolicies.tsx:86-87 chama createGuardrailPolicy(nome, tipo, wsId) e securityService.ts:258-260 insere só {name, type, workspace_id}. Banco (pg_policy, qdlnzopxrlsoljcrcmzv): guardrail_policies_member_insert with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); coluna user_id is_nullable YES, column_default NULL; único trigger é trg_audit_guardrail_policies AFTER INSERT OR DELETE OR UPDATE (não preenche nada). Cenário é alcançável: a rota é ProtectedRoute permission='security.read' (App.tsx:699) e essa permissão está em 6 roles no banco, incluindo viewer/editor/operator, enquanto is_workspace_admin(uid,ws) exige owner_id ou workspace_members.role in ('owner','admin'); existe 1 membro não-admin hoje. Não há gate de permissão no botão 'Novo guardrail' (GuardrailPolicies.tsx:126-135). Baixei de alto para medio porque guardrail_policies tem 0 linhas e só 1 usuário dos 12 cai no caso.

### Toggle e exclusão de guardrail dão sucesso sem checar se a RLS deixou passar

`src/components/security/GuardrailPolicies.tsx:111`

**Defeito.** `toggleGuardrailPolicy` e `deleteGuardrailPolicy` só olham `error`. Um UPDATE/DELETE que a RLS filtra não devolve erro no PostgREST: afeta 0 linhas e volta sem `error`. Como nenhuma das duas usa `.select()` nem conta linhas afetadas, a tela mostra 'Guardrail removido' (toast verde) e, no toggle, nem mensagem dá — o `invalidateQueries` recarrega e o Switch volta sozinho para a posição anterior, sem explicação.

**O que o usuário vê.** Tela: Segurança (src/pages/SecurityPage.tsx:374). Membro não-admin do workspace clica na lixeira de um guardrail criado por um admin (linha com user_id NULL), confirma no diálogo, vê o toast verde 'Guardrail removido' — e o guardrail continua na lista depois do refetch. No toggle, o Switch pisca e volta sem qualquer aviso.

**Evidência.** src/components/security/GuardrailPolicies.tsx:108-116 `await deleteGuardrailPolicy(id); toast.success('Guardrail removido');` e :99-106 `await toggleGuardrailPolicy(id, enabled)` sem verificação. src/services/securityService.ts:278-282 `const { error } = await supabaseExternal.from('guardrail_policies').delete().eq('id', id); if (error) { ... throw error; }` e :268-272 `const { error } = await ... .update({ is_enabled: enabled }).eq('id', id)` — nenhum `.select()`/count. Do outro lado, banco qdlnzopxrlsoljcrcmzv: policy `guardrail_policies_member_delete` using = `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))` e `guardrail_policies_member_update` using = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; com user_id NULL (ver achado anterior) o membro comum casa 0 linhas.

**Correção.** Em securityService.ts:267-283, encadear `.select('id')` no update e no delete e lançar erro quando o array voltar vazio ('sem permissão para alterar este guardrail'), para a tela só mostrar sucesso quando houve mudança real.

**Refutador.** Confirmei. securityService.ts:267-272 (update is_enabled) e :278-282 (delete) só olham `error`, sem .select() nem count; GuardrailPolicies.tsx:110-111 faz `await deleteGuardrailPolicy(id); toast.success('Guardrail removido')` e :100-101 o toggle sem verificação. Banco: guardrail_policies_member_delete using = ((user_id = (SELECT auth.uid())) OR is_workspace_admin(...)) e _member_update using = ((user_id = auth.uid()) OR is_workspace_admin(...)) — com user_id NULL (achado anterior, user_id sem default nem trigger BEFORE) o membro comum casa 0 linhas, e DELETE/UPDATE filtrado pela RLS no PostgREST não devolve erro. O Switch é controlado por g.is_enabled (:206-209) e o invalidateQueries de :115 o traz de volta sem aviso. Mesma correção de gravidade: 0 linhas na tabela hoje.

### Biblioteca de Guardrails marca "Instalado" com base em políticas de TODOS os workspaces do usuário

`src/components/security/GuardrailsLibrary.tsx:39`

**Defeito.** `listGuardrailPolicies` seleciona `guardrail_policies` sem filtro de `workspace_id`, e a política de SELECT libera toda linha cujo `workspace_id` esteja em `get_user_workspace_ids(auth.uid())`. O componente deriva `installedPresetIds` dessa lista crua, enquanto `handleInstall` grava sempre no workspace ativo (`getWorkspaceId()`). Para quem participa de mais de um workspace, o preset instalado no workspace A aparece como "Instalado" (botão desabilitado, linha 248) no workspace B — e ali a proteção não existe.

**O que o usuário vê.** Tela de Segurança (src/pages/SecurityPage.tsx). Usuário com dois workspaces instala "PII detection" no workspace A; ao trocar para o B, o card mostra o selo verde "Instalado" e o botão desabilitado, sem nenhuma política ativa naquele workspace. O contador do cabeçalho ("N instalados") também soma workspaces diferentes. É uma afirmação falsa de cobertura de segurança, sem caminho de correção pela própria tela.

**Evidência.** GuardrailsLibrary.tsx:39-46 monta `installedPresetIds` direto de `installed`; :174 `const isInstalled = installedPresetIds.has(preset.id);`; :248 `disabled={isInstalled || ...}`; :65-66 instala em `await getWorkspaceId()`. Outro lado: src/services/securityService.ts:241-245 `.from('guardrail_policies').select('*').order('created_at'...)` sem `.eq('workspace_id', ...)`; política `guardrail_policies_member_select` em qdlnzopxrlsoljcrcmzv: `qual = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`.

**Correção.** Filtrar por workspace: `listGuardrailPolicies(wsId)` com `.eq('workspace_id', wsId)`, e usar o mesmo wsId que `handleInstall` usa para gravar.

**Refutador.** Conferi os dois lados. src/services/securityService.ts:241-245 `.from('guardrail_policies').select('*').order('created_at',...)` sem `.eq('workspace_id',...)`; GuardrailsLibrary.tsx:39-46 monta `installedPresetIds` da lista crua, :174 `isInstalled`, :248 `disabled={isInstalled || ...}`, :65-66 instala em `await getWorkspaceId()`. No banco: política `guardrail_policies_member_select` com qual `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))` — libera linhas de qualquer workspace do usuário. Consumidor real: src/pages/SecurityPage.tsx:370, FORA de `AccessControl` (o único gate da página é :208-233, para api_keys). Troca de workspace existe de fato (src/components/shared/WorkspaceSwitcher.tsx:43-55, montado em AppLayout). Baixei de 'alto' para 'medio' porque hoje o cenário não se materializa: no banco nenhum usuário pertence a mais de 1 workspace (max 1 por usuário em workspace_members ∪ workspaces.owner_id) e `guardrail_policies` tem 0 linhas — o defeito é estrutural, não observável no estado atual.

### Painel de eventos de seguranca mostra eventos de outros workspaces (workspace_id NULL)

`src/components/security/OpenclawEventsPanel.tsx:39`

**Defeito.** A consulta faz `.select('*')` sem filtro de workspace, confiando na RLS que o proprio cabecalho do arquivo diz ser "workspace-scoped". A policy real libera `workspace_id IS NULL` para QUALQUER usuario autenticado, e todos os emissores gravam `workspace_id: ... ?? null`. Resultado: evento emitido sem workspace conhecido (o caso comum em runtimeAlerts e breakerEvents) fica visivel para todo mundo, com stack trace no payload.

**O que o usuário vê.** Tela /security (SecurityPage), card "OpenClaw - Eventos (ultimos 100)". Qualquer usuario autenticado de qualquer workspace ve os runtime.error de edge functions de outros clientes, incluindo `stack` (2000 chars) e `last_error` do circuit breaker, renderizados crus em JSON.stringify(ev.payload) na linha 126.

**Evidência.** OpenclawEventsPanel.tsx:3 `Fonte: tabela public.openclaw_events (workspace-scoped via RLS).` | OpenclawEventsPanel.tsx:39-43 `.from('openclaw_events').select('*').order('created_at', {ascending:false}).limit(100)` (sem .eq('workspace_id', ...)) | OpenclawEventsPanel.tsx:126 `{JSON.stringify(ev.payload)}` | banco, policy "Members read own workspace events": `((workspace_id IS NULL) OR (EXISTS (SELECT 1 FROM workspace_members wm WHERE ...)))` | emissores: supabase/functions/_shared/runtimeAlerts.ts:82-83 `workspace_id: ctx.workspaceId ?? null` com payload `{..., stack }`; _shared/breakerEvents.ts:46-47; openclaw-proxy/index.ts:47-48; whatsapp-router/index.ts:73-74; openclaw-webhook/index.ts:48-49

**Correção.** Remover o ramo `workspace_id IS NULL` da policy (evento sem workspace so para service_role) e filtrar explicitamente por workspace na consulta do painel.

**Refutador.** A policy e exatamente a descrita — li em pg_policies: tabela openclaw_events, unica policy SELECT "Members read own workspace events", qual = `((workspace_id IS NULL) OR (EXISTS (SELECT 1 FROM workspace_members wm WHERE wm.workspace_id = openclaw_events.workspace_id AND wm.user_id = auth.uid())))`. A consulta do painel nao filtra workspace: OpenclawEventsPanel.tsx:39-43 `.from('openclaw_events').select('*').order('created_at', {ascending:false}).limit(100)`; o cabecalho que promete escopo esta na linha 3; o payload cru sai em OpenclawEventsPanel.tsx:126 `{JSON.stringify(ev.payload)}`. Emissores gravam sem workspace: supabase/functions/_shared/runtimeAlerts.ts:83 `workspace_id: ctx.workspaceId ?? null` e o payload da mesma insert inclui `stack` truncado em 2000 chars (runtimeAlerts.ts:75 e 85); _shared/breakerEvents.ts:47 idem. Consumidor: src/pages/SecurityPage.tsx:405. Baixei para medio: contei 0 linhas em openclaw_events hoje, entao a exposicao e potencial; alem disso metade do fix (o ramo IS NULL) e DDL, fora de src/components.

### Falha ao ler a trilha de segurança vira 'nenhum evento registrado' para o admin

`src/components/security/SecurityEventsPanel.tsx:222`

**Defeito.** O painel foi escrito para distinguir 'sem eventos' de 'sem permissão' (comentário do cabeçalho) e tem branch de `QueryErrorState`, mas `getSecurityEvents` engole qualquer erro e devolve `[]`. Como a queryFn nunca rejeita, `error` nunca é preenchido: o branch de erro é código morto e toda falha (rede, PostgREST, schema cache) cai no estado vazio.

**O que o usuário vê.** Tela: Segurança (`src/pages/SecurityPage.tsx:396`), card 'Eventos de Segurança'. Com a consulta falhando, o admin do workspace lê 'Nenhum evento de segurança registrado para este workspace.' e o contador de críticos some. Ele conclui que não houve exclusão/exportação LGPD no período, quando na verdade a trilha não foi lida.

**Evidência.** src/components/security/SecurityEventsPanel.tsx:131-136 (comentário) 'lista vazia pode significar "sem eventos" ou "sem permissão" — o painel diz qual dos dois'; :216-227 `{erroConsulta ? <QueryErrorState .../> : ... events.length === 0 ? (isAdmin ? 'Nenhum evento de segurança registrado para este workspace.' : ...)}` · src/services/securityService.ts:137-143 `const { data, error } = await query; if (error) throw error; ... } catch (err) { logger.error('getSecurityEvents failed', ...); return []; }`

**Correção.** Deixar `getSecurityEvents` propagar o erro (remover o `catch` que devolve `[]`), que o branch `QueryErrorState` já existente passa a funcionar.

**Refutador.** Confere no mecanismo, com as linhas corrigidas: src/services/securityService.ts:127-143 — `if (error) throw error` dentro do try e `catch { logger.error(...); return []; }` em :140-143, então a queryFn nunca rejeita. Em src/components/security/SecurityEventsPanel.tsx:42-46 `error` é desestruturado e :87-88 renderiza QueryErrorState — branch inalcançável; toda falha cai em :93-98 'Nenhum evento de segurança registrado para este workspace.' (admin). Ressalva: as linhas citadas no achado não existem (o arquivo tem 151 linhas; o comentário está em :1-8 e o branch em :87-98, não :131-136/:216-227). security_events = 0 linhas hoje, então o estado vazio é verdadeiro no momento; o defeito é o mascaramento futuro.

### Aviso de códigos de recuperação acabando nunca é exibido

`src/components/security/TwoFactorChallenge.tsx:58`

**Defeito.** Ao usar um código de recuperação o componente faz setLowBackup(...) e, na mesma função, chama onVerified(). O gate implementa onVerified como window.location.replace('/'), que recarrega a aplicação e destrói o componente antes de qualquer render — o bloco de aviso (linhas 102-107) é inalcançável na prática.

**O que o usuário vê.** Login com 2FA usando código de recuperação: o usuário consome o penúltimo ou último código e é levado direto para a home sem nunca ver 'Restam poucos códigos de recuperação. Gere novos em Segurança.'. Quando acabam os códigos e ele perde o app autenticador, fica trancado fora da conta sem ter sido avisado.

**Evidência.** src/components/security/TwoFactorChallenge.tsx:58-62 → `if (row.used_backup) { setLowBackup(Number(row.remaining_backup ?? 0) <= 2); } setCode(''); onVerified();` e :102-107 (bloco `{lowBackup && ...}`). src/components/security/TwoFactorChallengeGate.tsx:21-23 → `onVerified={() => { window.location.replace('/'); }}`. A RPC devolve mesmo remaining_backup (pg_proc: verify_my_2fa_or_backup(_code text) → TABLE(ok boolean, used_backup boolean, remaining_backup integer)).

**Correção.** Quando used_backup e remaining_backup <= 2, segurar a navegação (mostrar o aviso com um botão 'Continuar') ou persistir o aviso para a próxima tela, em vez de perdê-lo no reload.

**Refutador.** Confirmado com uma ressalva de redação. src/components/security/TwoFactorChallenge.tsx:58-62: `if (row.used_backup) { setLowBackup(Number(row.remaining_backup ?? 0) <= 2); } setCode(''); onVerified();` — o aviso é ligado e a navegação disparada no mesmo tique; o bloco está em :102-107. src/components/security/TwoFactorChallengeGate.tsx:21-23: `onVerified={() => { window.location.replace('/'); }}`, e o gate está montado em src/App.tsx:240. Confirmei que não há outro chamador de TwoFactorChallenge (grep em src/: só o gate), então o estado lowBackup é UI morta nesse fluxo. Ressalva: `window.location.replace` é assíncrono, então o parágrafo pode chegar a pintar por uma fração de segundo antes do novo documento — 'inalcançável' é forte demais; o defeito correto é que o usuário é levado embora sem chance de ler ou agir, e o aviso se perde no reload. Consequência (ficar trancado fora da conta sem aviso) sustenta medio.

### Criar ambiente de deploy: insert sem user_id barrado pela RLS trava o botão "Criar" sem mensagem

`src/components/settings/EnvironmentsManager.tsx:28`

**Defeito.** `handleCreate` não tem try/catch: `await createEnvironment(wsId, newEnvName)` e só depois `setCreating(false)` + toast. `createEnvironment` grava apenas workspace_id e name, mas a policy `environments_member_insert` exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` e `user_id` é nullable sem default → para membro que não é admin do workspace o insert é recusado (42501), o service lança, a promise rejeita e `setCreating(false)` nunca roda. O botão fica desabilitado até recarregar a página e nenhum erro aparece.

**O que o usuário vê.** Configurações › Ambientes de Deploy (src/pages/SettingsPage.tsx:399): usuário membro digita "staging", clica em Criar, o botão apaga e fica morto; sem toast, sem linha nova, sem explicação. Só F5 devolve o botão.

**Evidência.** EnvironmentsManager.tsx:31-37 `setCreating(true); const wsId = await getWorkspaceId(); await createEnvironment(wsId, newEnvName); setNewEnvName(''); setCreating(false); ... toast.success('Ambiente criado');` — sem catch. src/services/settingsService.ts:150-156 `.from('environments').insert({ workspace_id: workspaceId, name: name.trim() })` ... `if (error) { ...; throw error; }`. Banco: policy `environments_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `information_schema.columns` em environments → `user_id | is_nullable=YES | column_default=null`.

**Correção.** Mandar `user_id` do usuário logado no insert e envolver handleCreate em try/catch/finally com toast.error e `setCreating(false)` no finally.

**Refutador.** Parcialmente derrubado. Confirmado: EnvironmentsManager.tsx:31-37 não tem try/catch/finally — qualquer rejeição (RLS, rede, `getWorkspaceId` lançando 'Workspace not found') deixa `creating` em true e não mostra erro nenhum; settingsService.ts:150-156 grava só workspace_id+name e lança no error; policy `environments_member_insert` with_check exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` e environments.user_id é nullable sem default (information_schema). DERRUBADO o "falha sempre": `is_workspace_admin(_user_id, _workspace_id)` (pg_get_functiondef) devolve true para o dono do workspace OU membro com `workspace_members.role IN ('owner','admin')` — hoje 11 das 12 linhas de workspace_members são role='admin' e também owner, então para elas o insert passa. Só a 1 linha com role='workspace_admin' (fora da lista e sem ser owner) cai no erro. DERRUBADO também "só F5 devolve o botão": SettingsPage.tsx:179-398 usa Tabs/TabsContent sem `forceMount`, logo trocar de aba e voltar remonta o componente e reabilita o botão. Ressalva: `select count(*) from environments` = 0.

### "Ambiente removido" com toast verde mesmo quando a RLS bloqueou a exclusão

`src/components/settings/EnvironmentsManager.tsx:40`

**Defeito.** `deleteEnvironment` só olha `error`; um DELETE que a RLS filtrou não é erro, afeta 0 linhas e volta limpo. `handleDelete` então invalida a query e dispara `toast.success('Ambiente removido')`. Como a policy de DELETE é `(user_id = auth.uid()) OR is_workspace_admin(...)` e os ambientes criados pela tela têm user_id NULL (ver achado anterior), isso acontece de verdade para quem não é admin.

**O que o usuário vê.** Configurações › Ambientes de Deploy: o usuário passa pelo diálogo de ação perigosa (escreve o motivo de 8+ caracteres), vê "Ambiente removido", e o ambiente reaparece na mesma lista no refetch seguinte.

**Evidência.** EnvironmentsManager.tsx:40-44 `const handleDelete = async (id: string) => { await deleteEnvironment(id); queryClient.invalidateQueries(...); toast.success('Ambiente removido'); };`. src/services/settingsService.ts:162-168 `.from('environments').delete().eq('id', id); if (error) { ...; throw error; }` — nenhum `count`. Banco: policy `environments_member_delete` qual = `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))`.

**Correção.** Usar `.delete({ count: 'exact' })` (ou `.select('id')`) e tratar `count === 0` como falha de permissão, com toast.error.

**Refutador.** Confirmado no código e no banco, mas latente. EnvironmentsManager.tsx:40-44 dispara `toast.success('Ambiente removido')` sem olhar quantas linhas saíram; settingsService.ts:162-168 só checa `error`, sem `count`. Policy `environments_member_delete` qual = `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))` e user_id é nullable sem default, então linha criada pela tela tem user_id NULL. Verifiquei a objeção óbvia (o botão é gated por `AccessControl permission="settings.write"`): não salva o achado — no banco só o role `workspace_admin` tem `settings.write` (roles×role_permissions×permissions) e as 9 linhas de user_roles são todas role_key='workspace_admin', mas o `is_workspace_admin(uid, ws)` das policies NÃO lê user_roles (lê workspaces.owner_id e workspace_members.role), então existe usuário que recebe o botão e é barrado pela RLS. Latência: environments tem 0 linhas hoje.

### Painel MCP conta tools na coluna errada: badge sempre 0

`src/components/settings/MCPServersPanel.tsx:75`

**Defeito.** O registro grava as tools descobertas na coluna `tools_discovered`, mas a listagem lê a linha crua e o painel usa `server.tools` — a coluna `tools` existe na tabela com default '[]' e nunca é escrita por esse fluxo. Resultado: o badge do topo ('{tools.length} tools', que vem de getAllMCPTools lendo o mesmo campo) e o badge por servidor ('{server.tools.length} tools') mostram 0 mesmo para servidor conectado com N tools.

**O que o usuário vê.** Settings → MCP Servers (depois que o insert de workspace_id for corrigido): o usuário conecta um servidor que expõe 12 tools, a linha aparece com status 'connected' e '0 tools', e nenhuma tool é oferecida aos agentes. Ele conclui que o servidor não expõe nada.

**Evidência.** Front: MCPServersPanel.tsx:75 `{tools.length} tools` e :125 `<Badge variant="outline" className="text-[9px]">{server.tools.length} tools</Badge>`. Escrita: src/lib/mcp/mcpRegistry.ts:59 `tools_discovered: asJson(tools as unknown as Record<string, unknown>[])`. Leitura: mcpRegistry.ts:19-25 `.from('mcp_servers').select('*')` devolvido como MCPServer (src/lib/mcp/mcpClient.ts:17 `tools: MCPTool[]`) e mcpRegistry.ts:164 `const tools = Array.isArray(server.tools) ? server.tools : []`. Banco: information_schema.columns lista tanto `tools` (jsonb NOT NULL default '[]'::jsonb) quanto `tools_discovered` (jsonb default '[]'::jsonb).

**Correção.** Unificar a coluna: gravar em `tools` no insert (ou ler `tools_discovered` no registry), para escrita e leitura falarem do mesmo campo.

**Refutador.** Confere: mcpRegistry.ts:59 grava tools_discovered; listMCPServers (mcpRegistry.ts:18-25) devolve a linha crua; MCPServersPanel.tsx:125 lê server.tools.length e :75 tools.length vem de getAllMCPTools (mcpRegistry.ts:164 `Array.isArray(server.tools)`). Banco: information_schema confirma as duas colunas independentes — tools jsonb NOT NULL default '[]' e tools_discovered jsonb default '[]' — e o único trigger não-interno é update_mcp_servers_updated_at (BEFORE UPDATE), nada copia. JÁ DOCUMENTADO para a outra tela, mesma causa raiz: docs/auditoria-front-2026-12/01-PAGINAS-RESTANTES.md:139-151 (o refutador de lá já apontou que getAllMCPTools também lê server.tools, alcançando este painel). Médio e não alto porque é latente atrás do achado 2: com 0 linhas e insert sempre recusado, nenhum servidor chega a ser listado.

### Remover MCP server manda URL onde a função espera id (uuid) e mostra toast verde

`src/components/settings/MCPServersPanel.tsx:131`

**Defeito.** O botão da lixeira chama handleRemove(server.url), que repassa a URL para removeMCPServer(serverId). Dentro dela a URL vai para `.eq('id', serverId)` numa coluna uuid → Postgres 22P02 (invalid input syntax for type uuid). Nenhum dos dois statements checa `error` (o select desestrutura só `data`; o delete nem isso), então a função resolve normalmente, o componente tira a linha do estado local e exibe 'Server removido'. O registro continua no banco e volta no próximo 'Atualizar'.

**O que o usuário vê.** Settings → MCP Servers: com um servidor listado, usuário clica na lixeira, vê 'Server removido' e o item sumir. Clica em atualizar e o servidor reaparece — a exclusão nunca aconteceu.

**Evidência.** Front: MCPServersPanel.tsx:131 `onClick={() => handleRemove(server.url)}` e :51-58 `await removeMCPServer(url); setServers(prev => prev.filter(...)); toast.success('Server removido')`. src/lib/mcp/mcpRegistry.ts:140-151 `export async function removeMCPServer(serverId: string)` → `.select('url').eq('id', serverId).single()` (sem checar error) e `await supabaseExternal.from('mcp_servers').delete().eq('id', serverId)` (retorno descartado). Banco: information_schema.columns → mcp_servers.id data_type uuid.

**Correção.** Passar server.id no handleRemove e checar o `error` do delete antes do toast de sucesso (ou verificar que o delete devolveu linha).

**Refutador.** Código confere: MCPServersPanel.tsx:131 onClick={() => handleRemove(server.url)}, :51-58 await removeMCPServer(url) + filtro do estado local + toast.success('Server removido'); mcpRegistry.ts:141-145 desestrutura só `data` do .select('url').eq('id', serverId).single() e :150 `await ...delete().eq('id', serverId)` sem ler error (contraste com reconnectMCPServer:125-134, que checa). Banco: mcp_servers.id é uuid NOT NULL default gen_random_uuid() → eq('id', <url>) é 22P02. DERRUBO parte do cenário: 'o registro continua no banco e volta no próximo Atualizar' é falso hoje — a policy de SELECT é a mesma expressão de workspace_id, e como nenhum insert grava workspace_id (achado 2) a tabela tem 0 linhas e nada é listado; o caminho só existe depois de corrigir o insert. JÁ DOCUMENTADO: docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:986-996 e 01-PAGINAS-RESTANTES.md:167-181 (lá já rebaixado para médio pelo mesmo motivo).

### CommandPalette engole erro das 4 consultas: falha de RLS/rede vira "Nenhum resultado encontrado"

`src/components/shared/CommandPalette.tsx:141`

**Defeito.** As quatro queryFn descartam o campo `error` do PostgREST (`const { data } = await ...; return data ?? []`), então o useQuery nunca entra em estado de erro. O bloco de erro da própria tela (QueryErrorState em :253-254) é código morto. A busca global (useGlobalSearch) até propaga erro, mas o componente nunca lê esse erro — só `error` da query de agentes.

**O que o usuário vê.** Usuário aperta Cmd/Ctrl+K com sessão expirada, RLS negando, ou rede caída: a paleta abre vazia dizendo "Nenhum resultado encontrado.", sem botão de recarregar, como se o workspace não tivesse agente, base, workflow nem ferramenta. Vale para qualquer tela, porque a paleta é montada no AppLayout (AppLayout.tsx:360).

**Evidência.** src/components/shared/CommandPalette.tsx:144-149 `const { data } = await supabaseExternal.from('agents').select('id, name, model, persona, avatar_emoji, status').order('updated_at', {ascending:false}).limit(10); return data ?? [];` — mesmo padrão em :159-165 (knowledge_bases), :173-179 (workflows), :187-193 (tool_integrations); o consumidor do erro está em :253 `{erroConsulta ? <QueryErrorState .../>`. Colunas conferidas em src/integrations/supabase/types.ts:1371 (agents), :8831 (knowledge_bases), :13543 (tool_integrations), :15792 (workflows) — contrato OK, o defeito é só o erro engolido.

**Correção.** Desestruturar `error` nas quatro queryFn e `throw error`, deixando o QueryErrorState já presente funcionar; e exibir também o erro de useGlobalSearch.

**Refutador.** Abri o arquivo inteiro. src/components/shared/CommandPalette.tsx:141-148 (agents), :155-164 (knowledge_bases), :169-178 (workflows), :183-192 (tool_integrations): todas fazem `const { data } = await ...; return data ?? [];` — o `error` do PostgREST é descartado, então a queryFn nunca lança e o `error` do useQuery (:141, exposto como `erroConsulta`) fica sempre null. O único tratamento é o QueryErrorState dentro de `<CommandEmpty>` em :252-254 → código morto por esta via; o erro do useGlobalSearch (:135-139) não é desestruturado nem exibido. A paleta é montada global: src/components/layout/AppLayout.tsx:360. Efeito confirmado: qualquer falha de rede/RLS pinta "Nenhum resultado encontrado." sem botão de recarregar.

### Resultado antigo de NLP continua na tela como se fosse a análise do texto novo

`src/components/shared/NLPAnalysisDialog.tsx:16`

**Defeito.** O dialog não lê o `error` do hook, e useNLPAnalysis não limpa `result` quando a chamada falha: o catch só grava a mensagem em `error` e devolve null. Depois de uma análise bem-sucedida, qualquer falha seguinte mantém o card de sentimento e as entidades da análise anterior na tela, sem nenhum aviso.

**O que o usuário vê.** Qualquer tela que embute o botão "Analisar NLP". O usuário analisa a mensagem A (sentimento NEGATIVE, 3 entidades), cola a mensagem B, clica em Analisar, a edge function nlp-pipeline falha: o spinner some e o painel continua mostrando NEGATIVE e as entidades de A. O usuário lê aquilo como o resultado de B e decide em cima disso.

**Evidência.** src/components/shared/NLPAnalysisDialog.tsx:16 `const { analyze, result, loading } = useNLPAnalysis();` (nenhum uso de `error`, nenhum ramo de falha em todo o JSX). src/hooks/useNLPAnalysis.ts:16-19 `catch (e) { const msg = ...; setError(msg); return null; }` — sem `setResult(null)`. src/services/nlpPipelineService.ts:49-52 lança em erro da invoke, e :53 devolve `data as NLPResult` sem validar a forma.

**Correção.** Chamar `setResult(null)` no início de `analyze` (ou no catch) em src/hooks/useNLPAnalysis.ts e exibir `error` no dialog.

**Refutador.** Conferi os três arquivos na íntegra. src/hooks/useNLPAnalysis.ts:16-19 `catch (e) { setError(msg); return null; }` — sem setResult(null), e o setResult só ocorre no sucesso (:14). src/components/shared/NLPAnalysisDialog.tsx:16 destrutura só `{ analyze, result, loading }` e não há nenhum ramo de erro em todo o JSX (:51-110 renderiza `result` enquanto existir). src/services/nlpPipelineService.ts:45-48 lança em erro do invoke. Correção ao achado: não é "qualquer tela" — o único consumidor é src/pages/DataHubPage.tsx:217. O efeito descrito (sentimento e entidades da análise anterior exibidos após falha, sem aviso) se sustenta.

### NotificationsDrawer descarta os erros das duas consultas: falha vira 'Nenhuma notificação'

`src/components/shared/NotificationsDrawer.tsx:56`

**Defeito.** As duas leituras dentro do `queryFn` desestruturam apenas `data` e ignoram `error` (`const { data: traces } = await ...`, `const { data: alerts } = await ...`). Com erro do PostgREST, `data` vem `null`, o `?? []` transforma em lista vazia e o `queryFn` resolve com sucesso — o `error` do React Query nunca é preenchido, então o `QueryErrorState` montado logo abaixo é código morto.

**O que o usuário vê.** Sino de notificações no topo de qualquer tela (NotificationsDrawer). Com RLS negando `agent_traces`/`alerts` ou a rede caída, o drawer abre e mostra 'Nenhuma notificação — Alertas de agentes e avaliações aparecerão aqui em tempo real', com o badge zerado: alertas de erro/críticos não resolvidos ficam invisíveis e o operador acha que está tudo certo.

**Evidência.** NotificationsDrawer.tsx:56-61 `const { data: traces } = await supabaseExternal.from('agent_traces').select('id, event, level, created_at, metadata')...`; NotificationsDrawer.tsx:71-76 `const { data: alerts } = await supabaseExternal.from('alerts').select('id, title, message, severity, is_resolved, created_at').eq('is_resolved', false)...`; NotificationsDrawer.tsx:86 `return [...alertNotifs, ...traceNotifs];`; NotificationsDrawer.tsx:317-321 `{erroConsulta && (<QueryErrorState ... />)}`. Colunas conferem em src/integrations/supabase/types.ts (agent_traces: event/level/created_at/metadata; alerts: title/message/severity/is_resolved/created_at), ou seja o defeito é só o erro engolido.

**Correção.** Desestruturar `error` nas duas chamadas e `throw error` dentro do `queryFn`, deixando o `QueryErrorState` existente assumir o estado de falha.

**Refutador.** Conferido: NotificationsDrawer.tsx:56 `const { data: traces } = await supabaseExternal.from('agent_traces')...` e :71 `const { data: alerts } = await ...` — nenhuma das duas lê `error`; :86 `return [...alertNotifs, ...traceNotifs]` sempre resolve; :317-321 o QueryErrorState depende de `error` do useQuery, que nunca é preenchido (postgrest-js devolve erro no objeto, não rejeita), logo é código morto para falha de RLS/rede. Colunas batem com types.ts, então o defeito é só o erro engolido, como o achado diz. Nota: o relatório de auditoria docs/auditoria-2026-12-14/detalhe/A3.md:125 classifica 'NotificationsDrawer ok' — classificação rasa, baseada no mesmo guard. Gravidade reduzida para médio: `alerts` e `agent_traces` têm 0 linhas hoje.

### "Enviar para revisao" corta o lote em 50 sem avisar

`src/components/skills/SkillReclassifyDialog.tsx:275`

**Defeito.** `enviarParaRevisao` passa a selecao inteira para `selectProposals`, que aplica `.slice(0, MAX_RECLASSIFY_BATCH)` silenciosamente. O botao "Aplicar" revela o corte ("Aplicar 50 de 80"), mas o de revisao nao: o curador seleciona 80, le "50 propostas enviadas para revisao" e o dialogo fecha, deixando 30 propostas fora da fila sem nenhum registro na tela.

**O que o usuário vê.** Tela: curadoria de skills (dialogo "Reclassificar departamento"). Com mais de 50 propostas marcadas, o curador clica em "Enviar para revisao", ve um toast de sucesso e o dialogo fechar, e so descobre depois — ou nunca — que parte do lote nao foi enfileirada.

**Evidência.** src/components/skills/SkillReclassifyDialog.tsx:275 `const lote = selectProposals(propostas, selecionados);` (sem informar o teto) e :548-559, botao "Enviar para revisao" sem contador, contra :565-566 `Aplicar {Math.min(selecionados.length, MAX_RECLASSIFY_BATCH)}{excedeLote ? ` de ${selecionados.length}` : ''}`. Corte: src/lib/skills/departmentReclassification.ts:288-294 `maxBatch: number = MAX_RECLASSIFY_BATCH ... return lista.filter(...).slice(0, teto);` com :54 `export const MAX_RECLASSIFY_BATCH = 50;`.

**Correção.** Mostrar o mesmo contador do botao Aplicar ("Enviar 50 de 80") e incluir o excedente no resumo do toast, como ja e feito com os `rejected` em SkillsModule.

**Refutador.** Conferi ponta a ponta. SkillReclassifyDialog.tsx:275 `const lote = selectProposals(propostas, selecionados)` sem passar nem informar teto; o corte esta em src/lib/skills/departmentReclassification.ts:288-294 (`maxBatch: number = MAX_RECLASSIFY_BATCH` ... `.slice(0, teto)`) com :54 `export const MAX_RECLASSIFY_BATCH = 50`. A assimetria e real: o botao 'Enviar para revisao' (:548-559) nao tem contador, enquanto 'Aplicar' (:565-566) mostra `Aplicar 50 de 80` via `excedeLote` (:335); o toast de :283-285 reporta `queued` (=50) como sucesso e :294 fecha o dialogo, sem nenhuma mencao as 30 que ficaram fora — e nenhum outro ponto do arquivo cita o teto (grep por MAX_RECLASSIFY_BATCH no arquivo devolve so :43, :335, :565). Consumidor real: SkillDemandPanel.tsx:64 e :492. Nao documentado (grep por SkillReclassifyDialog e 'Enviar para revis' em 04-CAMADA-DE-DADOS.md = vazio).

### Erro na lista de notificações Slack aparece como 'Nenhuma notificação'

`src/components/slack/SlackAgentNotificationsPanel.tsx:137`

**Defeito.** O hook `useSlackAgentNotifications` não expõe o erro da query de listagem (só `items`, `loading`, `upsert`, `remove`). Falha de RLS/rede devolve `items = []` com `loading = false`, e o painel renderiza o estado vazio. O `QueryErrorState` do painel (linha 118) cobre apenas a query de AGENTES, não a das notificações.

**O que o usuário vê.** Tela: Configurações/Integrações > Slack > card 'Notificações de agentes'. Se a leitura de `slack_agent_notifications` falhar, o usuário vê 'Nenhuma notificação. Clique em Nova.' e acredita que a configuração que ele salvou sumiu — vai recriar regra que já existe.

**Evidência.** SlackAgentNotificationsPanel.tsx:78 `const { items, loading, upsert, remove } = useSlackAgentNotifications();` · :137-140 `items.length === 0 ? (<... Nenhuma notificação ...>)` · src/hooks/useSlackConfig.ts:338 `return { items: list.data ?? [], loading: list.isLoading, upsert, remove };` (descarta `list.error`) · useSlackConfig.ts:288 `if (error) throw error;`

**Correção.** Devolver `erro: list.error` no hook e renderizar `QueryErrorState` também para essa query.

**Refutador.** Mecânica confirmada: useSlackConfig.ts:338 `return { items: list.data ?? [], loading: list.isLoading, upsert, remove }` descarta `list.error`, e a query lança em :288; SlackAgentNotificationsPanel.tsx:78 desestrutura só `items, loading, upsert, remove`, :137-140 renderiza 'Nenhuma notificação', e o QueryErrorState de :118-122 está preso ao `erroConsulta` de `useWorkspaceAgents` (:72). Rebaixo de alto para medio: a consequência narrada ('vai recriar regra que já existe') não se concretiza como linha duplicada, porque o upsert resolve por chave natural (useSlackConfig.ts:306-312, `acharIdPorChaveNatural('slack_agent_notifications', { workspace_id, agent_id, channel_id })`) e faz UPDATE; e a tabela tem 0 linhas em produção.

### DLQ do Slack: falha de leitura vira painel zerado apresentado como medição, com o botão de reprocessar travado

`src/components/slack/SlackDlqPanel.tsx:74`

**Defeito.** A query lança o erro (`if (error) throw error`), mas o componente nunca lê `statsQuery.error`/`isError`: os KPIs caem em `s?.pending ?? 0`, `s?.dead ?? 0`, `s?.resolved ?? 0`. Qualquer falha (rede, RLS na view, workspace sem linha) é exibida como 'nada na fila'. Pior: 'Reprocessar agora' é desabilitado por `!hasPending`, justamente quando a leitura falhou.

**O que o usuário vê.** Painel de Slack (Fila de retentativas Slack/DLQ): depois de uma falha de leitura o operador vê 'Pendentes 0 · Mortos 0 · Resolvidos 0' com o card sem borda de alerta, conclui que não há despacho preso, e nem consegue clicar em 'Reprocessar agora' porque o botão está desabilitado. Mensagens do Slack ficam paradas sem ninguém saber.

**Evidência.** src/components/slack/SlackDlqPanel.tsx:32-40 (`if (error) throw error`), :74-76 (`const s = statsQuery.data; const hasDead = (s?.dead ?? 0) > 0; const hasPending = (s?.pending ?? 0) > 0;`), :89-91 (Stat com `?? 0`) e :99-107 (`disabled={retryNow.isPending || !hasPending}`); em nenhuma linha do arquivo há leitura de `statsQuery.error`. A view existe (information_schema.tables: slack_dlq_stats = VIEW), então o zero não distingue 'fila vazia' de 'leitura falhou'.

**Correção.** Renderizar QueryErrorState (padrão já usado em SourcesPanel/SkillLibraryInstallPanel) quando `statsQuery.isError`, e não deduzir 'sem pendência' de dado ausente.

**Refutador.** Confirmado linha a linha, arquivo lido inteiro (144 linhas). src/components/slack/SlackDlqPanel.tsx:38 `if (error) throw error`; :74-76 `const s = statsQuery.data; const hasDead = (s?.dead ?? 0) > 0; const hasPending = (s?.pending ?? 0) > 0;`; :89-91 os três Stat com `?? 0`; :103 `disabled={retryNow.isPending || !hasPending}`. Não há nenhuma ocorrência de statsQuery.error ou isError no arquivo. Checei a escapatória que derrubaria o achado: App.tsx:169-188 configura o QueryClient só com staleTime/gcTime/retry/refetchOnWindowFocus — sem throwOnError —, então o erro NÃO sobe ao ErrorBoundary de SafePage e o componente renderiza mesmo. A view existe e é view (pg_class relkind 'v', relrowsecurity false), e o `.maybeSingle()` devolve null para workspace sem linha, então o zero realmente não distingue 'fila vazia' de 'leitura falhou'. Consumidor: src/pages/SlackSettingsPage.tsx:172.

### SlackHealthCard esconde erro e multi-workspace e mostra "Nenhum despacho registrado nas últimas 24h"

`src/components/slack/SlackHealthCard.tsx:27`

**Defeito.** A view `slack_dispatch_health` agrupa por `workspace_id` e devolve UMA LINHA POR WORKSPACE do usuário, mas a consulta usa `.maybeSingle()`. Com dois ou mais workspaces o PostgREST devolve o erro PGRST116 ('multiple rows returned'), que a linha 28 ignora de propósito (`if (error && error.code !== 'PGRST116') throw error`), retornando `null`. Além disso o componente só destrutura `data, isLoading` — qualquer outro erro (view ausente no projeto do client de auth, RLS, rede) também cai no mesmo caminho. Em todos esses casos `total === 0` e o card afirma que nada foi despachado. Agravante de contrato: a consulta usa o client `supabase` (auth-only, `VITE_SUPABASE_*`) em vez do `supabaseExternal`, contra o ADR 006, e mascara a tabela com `as never` porque a view não está nos tipos gerados.

**O que o usuário vê.** Tela Configurações do Slack (`src/pages/SlackSettingsPage.tsx:171`). Um usuário membro de dois workspaces com alertas despachados em ambos vê 'Nenhum despacho registrado nas últimas 24h.' num card chamado 'Saúde do Despacho Slack — 24h'. Silêncio aparentemente saudável quando na verdade houve despachos (ou quando a consulta nem rodou) — exatamente o oposto do que o card existe para medir.

**Evidência.** src/components/slack/SlackHealthCard.tsx:24-29 `.from("slack_dispatch_health" as never).select("*").maybeSingle(); if (error && error.code !== "PGRST116") throw error; return (data ?? null)`; :21 `const { data, isLoading } = useQuery(...)` (sem `error`); :34-37 `const total = data?.total_dispatches ?? 0;`; :54-57 `total === 0 ? (<div ...>Nenhum despacho registrado nas últimas 24h.</div>)`. Outro lado, `pg_get_viewdef('public.slack_dispatch_health')` em produção: `SELECT workspace_id, COALESCE(sum(...)) AS successes, ... FROM audit_events WHERE ... AND (workspace_id IN (SELECT wm.workspace_id FROM workspace_members wm WHERE wm.user_id = auth.uid())) GROUP BY workspace_id;` — ou seja, N linhas. `slack_dispatch_health` não aparece em src/integrations/supabase/types.ts (daí o `as never`).

**Correção.** Trocar `.maybeSingle()` por `.select('*')` e somar/listar as linhas (ou filtrar `.eq('workspace_id', workspaceId)`), ler `error` do `useQuery` e renderizar estado de falha distinto do estado vazio, e passar a consulta pelo `supabaseExternal`.

**Refutador.** Confirmado com o outro lado conferido. src/components/slack/SlackHealthCard.tsx:24-29 `.from("slack_dispatch_health" as never).select("*").maybeSingle(); if (error && error.code !== "PGRST116") throw error`, :21 `useQuery` sem `error`, :34 `total = data?.total_dispatches ?? 0`, :54-57 estado vazio. `pg_get_viewdef('public.slack_dispatch_health')` em produção termina em `GROUP BY workspace_id` (agrega audit_events por workspace do usuário) → N linhas para quem é membro de 2+ workspaces, e PGRST116 é engolido. Qualquer outro erro também cai no vazio porque o componente não lê `error` (useQuery v5: após esgotar retries, isLoading=false e data=undefined). A view realmente não está em src/integrations/supabase/types.ts (daí o `as never`) e a consulta usa o client de auth, não o `supabaseExternal` (ADR 006). Hoje há um único workspace com membros não-triviais, então o caso multi-workspace é latente.

### Modo "Context Tiers (L0/L1/L2)" do Brain Sandbox roda sem contexto nenhum

`src/components/super-cerebro/BrainSandboxTab.tsx:140`

**Defeito.** A UI oferece o modo `tiered`, mas a edge cerebro-brain só tem ramos para facts_only/full/rag_only/no_context. Com `tiered`, contextParts fica vazio e o systemPrompt vai sem contexto — igual a "sem contexto", porém rotulado como hierarquia de contexto, com context_size 0.

**O que o usuário vê.** Super Cérebro › Brain Sandbox (src/pages/SuperCerebroPage.tsx): em "Comparar Todos", os cards "📶 Context Tiers (L0/L1/L2)" e "🚫 Sem Contexto" mostram respostas equivalentes e 0 chars de contexto; quem compara conclui que a hierarquia de contexto não agrega valor — ela nem foi executada.

**Evidência.** BrainSandboxTab.tsx:140 `<SelectItem value="tiered">📶 Hierarquia de Contexto (L0/L1/L2)</SelectItem>` e :67-73 inclui 'tiered' no handleRunAll · supabase/functions/cerebro-brain/index.ts:471 `if (context_mode === 'facts_only' || context_mode === 'full')`, :483 `if (context_mode === 'rag_only' || context_mode === 'full')`, :499 `if (context_mode === 'no_context')` — nenhum ramo para 'tiered'; :527 `context_size: contextParts.join('').length` → 0.

**Correção.** Implementar o ramo `tiered` na edge (montando L0/L1/L2) ou remover a opção do Select até existir.

**Refutador.** BrainSandboxTab.tsx:140 oferece `value="tiered"` e :67-73 o inclui no handleRunAll. Na edge cerebro-brain/index.ts o bloco `brain_sandbox` (:465-535) só tem ramos para `facts_only`/`full` (:471), `rag_only`/`full` (:483) e `no_context` (:500) — nenhum para `tiered`; com ele `contextParts` fica `[]`, o systemPrompt (:504) vai sem contexto e `context_size` (:530) é 0. Consumidor: src/pages/SuperCerebroPage.tsx:243. Um detalhe do cenário está errado: `no_context` NÃO mostra 0 chars — :501 injeta a frase "Sem contexto adicional…", então quem compara vê 0 só no card `tiered`.

### Histórico de ingestões engole o erro e diz "Nenhum documento ingerido ainda"

`src/components/super-cerebro/DocumentUploadTab.tsx:53`

**Defeito.** `listIngestions(...).catch(() => [])` transforma qualquer falha (RLS, rede, edge/PostgREST 4xx) em lista vazia, sem toast e sem estado de erro. O serviço lança de propósito (`if (error) throw error`), e a tela anula isso. A UI então afirma um fato sobre o banco que não mediu.

**O que o usuário vê.** Usuário abre Super Cérebro → aba Documentos durante uma falha de leitura (ou sem membership no workspace do notebook). Lê "Nenhum documento ingerido ainda" e reenvia arquivos que já estão lá, ou conclui que a ingestão nunca funcionou. Não há nenhum sinal de erro na tela.

**Evidência.** src/components/super-cerebro/DocumentUploadTab.tsx:53 `const rows = await listIngestions(activeNotebookId ?? undefined).catch(() => []);` e :160-163 `{empty ? (... Nenhum documento ingerido ainda ...)`; outro lado: src/services/documentIngestionService.ts:53-55 `const { data, error } = await q; if (error) throw error;`.

**Correção.** Guardar o erro em estado (ou usar useQuery) e renderizar bloco de falha com a mensagem + botão "tentar de novo", reservando "Nenhum documento ingerido ainda" para `data.length === 0` com sucesso confirmado.

**Refutador.** Confirmado linha a linha: src/components/super-cerebro/DocumentUploadTab.tsx:53 `.catch(() => [])`, sem toast e sem estado de erro (único estado é `loading` do upload, :46); :105 `empty = ingestions.length === 0` e :160-163 renderiza "Nenhum documento ingerido ainda." O outro lado lança de propósito: src/services/documentIngestionService.ts:46-55 (`if (error) throw error`). Não há QueryErrorState nem useQuery nessa aba, e as demais ações do mesmo arquivo tratam erro com toast (:200, :213, :225) — ou seja, só a leitura inicial silencia. Não achei registro disso em docs/ nem ESTADO-ATUAL.md (o que existe, docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:192-198, é sobre o INSERT barrado por workspace_id, outro defeito). Baixo para médio porque exige falha de leitura; a tabela tem poucas linhas hoje.

### Entity Resolution: falha de leitura vira relatório zerado com dica errada para o usuário

`src/components/super-cerebro/EntityResolutionTab.tsx:29`

**Defeito.** A `queryFn` engole o erro do `invokeCerebroBrain` e `resolveMemoryEntities` engole o erro da consulta a `agent_memories`, devolvendo `{ total_scanned: 0, cluster_count: 0, duplicates_found: 0, clusters: [] }`. Como nada rejeita, `error` nunca é preenchido e o branch `QueryErrorState` (já cabeado na linha 138) é código morto.

**O que o usuário vê.** Tela: Super Cérebro, aba 'Entity Resolution'. Com a leitura de memórias falhando, o usuário vê 'Escaneadas 0 / Clusters 0 / Duplicatas 0' e a mensagem 'Nenhuma duplicata detectada com este limite — Tente reduzir o limite de similaridade'. Ele baixa o slider repetidamente achando que a base está limpa, sem nunca saber que a consulta falhou.

**Evidência.** src/components/super-cerebro/EntityResolutionTab.tsx:29-38 `queryFn: async () => { try { await invokeCerebroBrain({ action: 'entity_resolution' }); return resolveMemoryEntities(scanLimit, threshold); } catch { return resolveMemoryEntities(scanLimit, threshold); } }`; :125-133 cards com `report?.total_scanned ?? 0`; :144-150 mensagem 'Nenhuma duplicata detectada com este limite' · src/services/entityResolutionService.ts:155-158 `if (error) { logger.error('resolveMemoryEntities query failed', ...); return { total_scanned: 0, cluster_count: 0, duplicates_found: 0, clusters: [] }; }` e :173-178 mesmo retorno no `catch`.

**Correção.** Fazer `resolveMemoryEntities` propagar o erro (ou devolver um campo de falha) para que o `QueryErrorState` já presente apareça em vez do relatório zerado.

**Refutador.** Confirmado: src/components/super-cerebro/EntityResolutionTab.tsx:29-38 engole a falha do invokeCerebroBrain e chama de novo resolveMemoryEntities, que por sua vez devolve `{ total_scanned: 0, cluster_count: 0, duplicates_found: 0, clusters: [] }` tanto no erro da query (src/services/entityResolutionService.ts:155-158) quanto no catch (:173-178). Como nada rejeita, `error` (:27/:39) fica sempre undefined e o QueryErrorState de :138-139 é inalcançável; a tela mostra os cards zerados (:122-135) e a dica 'Tente reduzir o limite de similaridade' (:144-150). Consumidor existe: src/pages/SuperCerebroPage.tsx:238.

### Histórico de ingestão mostra 'Sem eventos registrados' quando a leitura falha

`src/components/super-cerebro/IngestionHistoryDialog.tsx:69`

**Defeito.** listIngestionEvents faz throw em caso de erro, mas o diálogo encadeia `.catch(() => { /* silent */ })` e deixa events como array vazio. Qualquer falha (RLS de document_ingestion_events, rede, sessão) vira a mensagem de lista vazia; não há estado de erro nem retry.

**O que o usuário vê.** Super Cérebro → upload de documentos (DocumentUploadTab) → abrir o histórico de um arquivo em processamento: se a consulta falhar, o diálogo diz 'Sem eventos registrados.' e o usuário conclui que o pipeline não rodou, quando na verdade a leitura é que não aconteceu.

**Evidência.** IngestionHistoryDialog.tsx:67-70 `listIngestionEvents(ingestionId).then(...).catch(() => { /* silent */ }).finally(...)` · IngestionHistoryDialog.tsx:107-110 `events.length === 0 ? <div ...>Sem eventos registrados.</div>` · src/services/documentIngestionService.ts:420-428 `if (error) throw error;` · banco: document_ingestion_events com relrowsecurity = true.

**Correção.** Guardar o erro em estado e renderizar QueryErrorState (já usado em outros painéis) com botão de recarregar, em vez de cair no vazio.

**Refutador.** IngestionHistoryDialog.tsx:67-70 `listIngestionEvents(ingestionId).then(rows => ...).catch(() => { /* silent */ }).finally(...)` — o catch é literalmente vazio e events fica []; :107-110 `events.length === 0 ? 'Sem eventos registrados.'`, sem ramo de erro nem botão de recarregar em todo o arquivo (153 linhas lidas). O service de fato lança: documentIngestionService.ts:421-427 `const { data, error } = ... ; if (error) throw error;`. Consumidor real: src/components/super-cerebro/DocumentUploadTab.tsx:21 e :306. Tabela viva: `select count(*) from document_ingestion_events` = 16, com RLS ligada — não é caminho morto.

### Seletor de notebook mostra 'Nenhum notebook' quando a leitura falha

`src/components/super-cerebro/NotebookSelector.tsx:15`

**Defeito.** O componente só desestrutura `data` com default `[]` e descarta o estado de erro da query. `listNotebooks` lança em erro de leitura (collections ou documents), então qualquer falha de RLS/rede vira lista vazia e a tela afirma que o usuário não tem notebook.

**O que o usuário vê.** Super Cérebro (SuperCerebroPage.tsx:165) e o seletor do workspace de notas (NotebookWorkspace.tsx:120, DocumentUploadTab.tsx:118): com a leitura falhando, o dropdown abre com 'Nenhum notebook. Crie um na aba "Notebooks"' e o gatilho fica em 'Todos os notebooks'. O usuário, que tem notebooks, é levado a criar duplicados.

**Evidência.** NotebookSelector.tsx:15 — `const { data: notebooks = [] } = useNotebooks(workspaceId);` (sem `error`/`isError`), e NotebookSelector.tsx:61-65 — `{visible.length === 0 && (<div …>Nenhum notebook. Crie um na aba "Notebooks".</div>)}`. src/services/notebooksService.ts:114-124 e 133-139 — `if (error) throw error;` / `if (erroContagem) throw erroContagem;`.

**Correção.** Ler `isError` do hook e distinguir 'falha ao carregar notebooks' de 'nenhum notebook', como o repo faz com EstadoObjetoBanco/QueryErrorState.

**Refutador.** Confere na linha citada e nos consumidores. NotebookSelector.tsx:15 `const { data: notebooks = [] } = useNotebooks(workspaceId);` (sem error/isError) e :61-65 renderiza 'Nenhum notebook. Crie um na aba "Notebooks".' quando visible.length === 0. O hook não trata nada: notebooksService.ts:221-228 é um useQuery cru; listNotebooks lança em collections (:114 `if (error) throw error`) e em documents (:134-139 `if (erroContagem) throw erroContagem`). Consumidores reais: SuperCerebroPage.tsx:165, NotebookWorkspace.tsx:120 e DocumentUploadTab.tsx:118 — e NotebookWorkspace.tsx:34 também só lê `data`, então não há tratamento noutro ponto. Não encontrei o componente em docs/ (a lista de telas que só leem o 1º erro, itens.csv:1591, não o inclui) e o guard de erro não o pega porque ele não chama useQuery direto.

### Exemplo 'Sem tags' (-tag:*) devolve todas as notas, inclusive as que têm tags

`src/components/super-cerebro/notebook/AdvancedSearchPanel.tsx:43`

**Defeito.** O chip de exemplo gera a consulta `-tag:*`, mas o avaliador da DSL trata o valor como substring literal: note.tags.some(t => fold(t).includes('*')). Nenhuma tag contém '*', logo o filtro é sempre falso e, por estar negado, passa para todas as notas. O resultado é o oposto do rótulo.

**O que o usuário vê.** Super Cérebro → Busca avançada → clique em 'Sem tags': a lista traz todas as notas do workspace, com tags e tudo, e o contador diz 'N resultado(s)'. O usuário conclui que nenhuma nota está classificada.

**Evidência.** AdvancedSearchPanel.tsx:43 `{ label: 'Sem tags', q: '-tag:*' }` · src/lib/searchDsl.ts:144 `case "tag": return note.tags.some((t) => foldForSearch(t).includes(v));` (sem tratamento de curinga) · searchDsl.ts:135 `if (f.negated ? ok : !ok) return false;` → ok=false + negated=true ⇒ a nota passa.

**Correção.** Tratar '*' como 'existe qualquer valor' em evalFilter (`if (v === '*') return note.tags.length > 0;`) ou trocar o exemplo por uma consulta que a DSL realmente suporte.

**Refutador.** Rastreei os três pontos. Parse: searchDsl.ts:41 TOKEN_RE casa `-tag:*` → :51-52 negated=true, key='tag'; :72 cmpMatch de '*' devolve group1 undefined e group2='*', logo value='*'. Avaliação: searchDsl.ts:143-144 `case "tag": return note.tags.some((t) => foldForSearch(t).includes(v))`; conferi normalize.ts:19-21 — `foldForSearch` é só stripDiacritics + toLowerCase + trim, NÃO remove '*', então v='*' e includes('*') é falso para toda tag real. searchDsl.ts:135 `if (f.negated ? ok : !ok) return false;` com ok=false e negated=true ⇒ a nota passa, inclusive com tags. Chip confirmado em AdvancedSearchPanel.tsx:43 `{ label: 'Sem tags', q: '-tag:*' }` e o resultado é `notes.filter((n) => matchNote(n, parsed))` (:91). Duas correções ao achado: a lista corta em 200 (`matched.slice(0, 200)`, :93), e isto já consta em docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:1062-1066.

### Falha de leitura das notas vira "Nenhuma linha corresponde aos filtros" no painel Bases

`src/components/super-cerebro/notebook/BasesPanel.tsx:66`

**Defeito.** O painel consome useBaseRows mas ignora o `error` que o hook expõe. listNotes lança em erro de PostgREST/RLS/rede; o useQuery guarda o erro, isLoading volta a false e `rows` fica []. Como não há ramo de erro, a tabela cai no vazio e afirma que a filtragem não encontrou nada.

**O que o usuário vê.** Super Cérebro → aba Bases. Com queda de rede ou RLS barrando notebook_notes, o usuário vê a tabela montada, o badge "0 linhas" e a frase "Nenhuma linha corresponde aos filtros." — conclui que o notebook está vazio ou que o filtro dele está errado, mexe nos filtros, e nenhum deles traz nada. Não há botão de tentar de novo.

**Evidência.** src/components/super-cerebro/notebook/BasesPanel.tsx:66 `const { rows, dynamicColumns, isLoading } = useBaseRows(activeNotebookId);` (sem `error`); :317-322 `{filteredRows.length === 0 && (... 'Nenhuma linha corresponde aos filtros.')}`. Hook: src/services/basesService.ts:231 `return { rows, dynamicColumns, isLoading: q.isLoading, error: q.error };`. Fonte: src/services/notesService.ts:69 `if (error) throw error;`.

**Correção.** Destructurar `error` e renderizar um estado de erro com retry (o repo já tem `@/components/shared/QueryErrorState`) antes do ramo de lista vazia.

**Refutador.** Conferi os três pontos. src/components/super-cerebro/notebook/BasesPanel.tsx:66 `const { rows, dynamicColumns, isLoading } = useBaseRows(activeNotebookId);` — não pega `error`, que o hook expõe em src/services/basesService.ts:231 (`error: q.error`); :160 só trata isLoading; :317-322 renderiza 'Nenhuma linha corresponde aos filtros.' quando filteredRows.length === 0. Fonte do throw: src/services/notesService.ts:69 `if (error) throw error;`. Checei as defesas que poderiam derrubar o achado e NÃO existem: src/App.tsx:169-188 configura o QueryClient sem throwOnError (retry 2x e para; nada sobe para o ErrorBoundary de App.tsx:193), e o componente não importa QueryErrorState. Consumidor real: src/pages/SuperCerebroPage.tsx:219.

### Erro ao listar canvases aparece como 'Nenhum canvas ainda'

`src/components/super-cerebro/notebook/CanvasesPanel.tsx:63`

**Defeito.** O componente desestrutura só `data` e `isLoading` do `useCanvases`, com default `[]`. `listCanvases` lança em erro, mas o painel ignora `isError`, então a falha cai no mesmo ramo da lista vazia.

**O que o usuário vê.** Tela: Super Cérebro > Notebook > coluna 'Canvases'. Se a leitura de `notebook_canvases` falhar (RLS, rede), o painel diz 'Nenhum canvas ainda. Crie o primeiro com o botão +' — o usuário cria um canvas novo e fica com dois conjuntos de trabalho.

**Evidência.** CanvasesPanel.tsx:18 `const { data: canvases = [], isLoading } = useCanvases(notebookId);` · :63-66 `canvases.length === 0 ? (<p ... Nenhum canvas ainda ...>)` · src/services/canvasesService.ts:69 `if (error) throw error;`

**Correção.** Consumir `isError`/`error` do hook e renderizar estado de erro com retry antes do estado vazio.

**Refutador.** Confirmado nas linhas citadas: CanvasesPanel.tsx:18 `const { data: canvases = [], isLoading } = useCanvases(notebookId)` (sem isError/error), :63-66 texto 'Nenhum canvas ainda'; canvasesService.ts:69 `if (error) throw error`. O pai também não trata: CanvasWorkspace.tsx:17 `const { data: canvases = [] } = useCanvases(notebookId)`. Nenhum ErrorBoundary alcança isso (App.tsx:169-188 sem throwOnError).

### Resoluções de conflito de sync não são zeradas em novo bundle: escolha e corpo mesclado antigos são gravados na nota

`src/components/super-cerebro/notebook/ConflictResolver.tsx:46`

**Defeito.** O estado `resolutions` é inicializado uma única vez pelo `useState(() => ...)` a partir da prop `conflicts`. Quando um segundo bundle é importado, o pai troca `plan`/`incoming` sem desmontar o componente (não há `key`, e `plan` nunca passa por `null`), então o inicializador não roda de novo: as escolhas e o `mergedBody` calculados sobre o bundle anterior sobrevivem. O pai zera o próprio mapa (`setResolutions(new Map())`), mas na primeira interação o filho sobrescreve com o mapa velho.

**O que o usuário vê.** Tela: Super Cérebro → notebook → painel de sync E2EE. O usuário importa o bundle A, escolhe "Mesclar" na nota X, não aplica, e importa o bundle B (mesmo notebook). Os contadores no topo ("Manter/Sobrescrever/Mesclar") continuam somando as escolhas do bundle A — inclusive notas que nem são conflito em B. Se X também é conflito em B, o rádio já aparece em "Mesclar" e, ao clicar "Aplicar reconciliação", `apply()` grava `body_md: r.mergedBody` — texto montado com o conteúdo do bundle A, não do B. Perda de conteúdo silenciosa, com toast verde.

**Evidência.** src/components/super-cerebro/notebook/ConflictResolver.tsx:46-50 `const [resolutions, setResolutions] = useState<Map<string, ResolvedConflict>>(() => { ... for (const c of conflicts) m.set(c.id, ...) ... });` e :59 `const next = new Map(resolutions);` (copia o mapa velho antes de emitir). :82 `const summary = countResolutions(resolutions);` conta entradas que não estão mais em `conflicts`. Do outro lado: src/components/super-cerebro/notebook/E2EESyncPanel.tsx:117-130 (`onFile` troca `setIncoming`/`setPlan` sem desmontar) e :150-156 `const r = resolutions.get(n.id); ... if (r.resolution === "merge" && r.mergedBody !== undefined) return { ...n, body_md: r.mergedBody, ... }`.

**Correção.** Dar `key` ao `ConflictResolver` derivada do bundle (ex.: hash/ids dos conflitos) ou sincronizar o estado com a prop (`useEffect` que reinicia o mapa quando `conflicts` muda), e recalcular `mergedBody` no momento de aplicar em vez de guardá-lo.

**Refutador.** ConflictResolver.tsx:46-50 inicializa o Map uma vez com `useState(() => ...)`, :59 copia o mapa velho antes de emitir e :82/:103 leem entradas que podem não estar mais em `conflicts`. Do outro lado: E2EESyncPanel.tsx:113-130 troca `incoming`/`plan` sem desmontar, o filho é montado sem `key` em :299-303 sob `plan.conflicts.length > 0` (:290), e :150-156 grava `body_md: r.mergedBody`. Uma ressalva que não derruba: `setOne` (:52-58) recalcula `mergedBody` a partir dos props atuais, então o corpo do bundle A só chega ao `apply()` quando o usuário NÃO reclica aquela nota (clica outra, e o mapa velho inteiro é reemitido em :59-62) — continua perda silenciosa com toast verde.

### Falha ao carregar links do grafo vira "Sem links ainda"

`src/components/super-cerebro/notebook/LocalGraphView.tsx:42`

**Defeito.** useBacklinks e useOutgoingLinks tem default [] e o componente nunca le isError/error dos dois hooks. Qualquer falha (RLS em knowledge_links, 414 na hidratacao de titulos, rede) cai no mesmo caminho de lista vazia e a tela afirma que a nota nao tem link.

**O que o usuário vê.** Painel do grafo local da nota ativa no Super Cerebro (/brain, notebook). Com a leitura de knowledge_links barrada, uma nota cheia de [[wikilinks]] mostra "Sem links ainda. Use [[Titulo]] na nota para conectar" - o usuario conclui que perdeu as conexoes e pode reescrever os links a toa.

**Evidência.** LocalGraphView.tsx:42-43 `const { data: backlinks = [] } = useBacklinks("note", noteId); const { data: outgoing = [] } = useOutgoingLinks(noteId);` (nem error nem isError sao lidos) | LocalGraphView.tsx:150-156 `if (allNodes.length <= 1) { return (... Sem links ainda. Use <code>[[Titulo]]</code> na nota para conectar.) }` | src/services/notesService.ts:289 e :331 `if (error) throw error;` - o erro existe e so some no default do hook

**Correção.** Ler o error dos dois hooks e mostrar estado de erro com retry, separando "nao ha links" de "nao foi possivel ler os links".

**Refutador.** Confirmado. LocalGraphView.tsx:41-43 le so `data` com default []: `const { data: backlinks = [] } = useBacklinks("note", noteId); const { data: outgoing = [] } = useOutgoingLinks(noteId);` — nem isError nem error aparecem em nenhum ponto do arquivo (253 linhas lidas). O estado vazio que mente esta em LocalGraphView.tsx:149-156 `if (allNodes.length <= 1) { ... Sem links ainda. Use [[Titulo]] na nota para conectar. }`. Os services de fato lancam: src/services/notesService.ts:289 (listBacklinks) e :331 (listOutgoingLinks), ambos `if (error) throw error;`, e listBacklinks ainda hidrata titulos em lote depois (notesService.ts:296-303), outro ponto que pode lancar. Consumidor real: src/components/super-cerebro/notebook/StudioPanel.tsx:101. Nao ha ErrorBoundary nem toast cobrindo esse painel; o teste existente (src/test/local-graph-view.test.tsx) so cobre render, vazio e clique, nao o erro.

### Trocar de nota em menos de 800 ms descarta a edição sem avisar

`src/components/super-cerebro/notebook/NoteEditor.tsx:107`

**Defeito.** O autosave é um setTimeout de 800 ms armado no efeito com deps [title, body, dirty]. Ao trocar de nota, o efeito de carga (deps [note?.id]) sobrescreve title/body e zera `dirty`; isso dispara o cleanup que faz clearTimeout e, na reexecução, o efeito retorna cedo em `if (!note || !dirty) return`. O save pendente da nota anterior nunca acontece e nada é dito ao usuário. O componente é reaproveitado entre notas (renderizado sem `key`), então o estado realmente é sobrescrito.

**O que o usuário vê.** Super Cérebro → Notebook: usuário digita um parágrafo na nota A e clica na nota B na lista antes de completar 800 ms (o rodapé ainda diz 'Alterações não salvas…'). A nota B abre normalmente; o parágrafo da nota A foi perdido, sem toast nem confirmação.

**Evidência.** NoteEditor.tsx:107-115 `useEffect(() => { if (!note || !dirty) return; if (timer.current) window.clearTimeout(timer.current); timer.current = window.setTimeout(() => doSave(note, false), 800); return () => { if (timer.current) window.clearTimeout(timer.current); }; }, [title, body, dirty])` e :66-71 `useEffect(() => { if (!note) return; setTitle(note.title); setBody(note.body_md); setDirty(false); }, [note?.id])`; render sem key em src/components/super-cerebro/notebook/NotebookWorkspace.tsx:126 `<NoteEditor noteId={activeNoteId} collectionId={activeNotebookId} />`.

**Correção.** Fazer flush do save pendente antes de trocar de nota (salvar no cleanup quando dirty, ou dar key={noteId} ao NoteEditor e salvar no unmount).

**Refutador.** Código confere linha a linha: NoteEditor.tsx:107-115 (timer de 800ms, deps [title,body,dirty], cleanup com clearTimeout), :66-71 (efeito de carga em [note?.id] faz setTitle/setBody/setDirty(false)), nenhum flush no unmount nem na troca (varri 140-327: só setDirty(true) nos onChange e doSave no botão :175), e NotebookWorkspace.tsx:126 renderiza <NoteEditor> sem key. ESTREITO O CENÁRIO: a perda só ocorre quando a nota B já está no cache do react-query — useNote (notesService.ts:378-384) não tem initialData/placeholderData, então numa primeira abertura `note` fica undefined, o efeito de carga retorna cedo, as deps do autosave não mudam e o timer pendente ainda salva a nota A pelo closure. Ou seja, 'clica na nota B' não perde sempre: perde ao voltar para nota já aberta na sessão. Mantenho médio.

### Deep-link de fontes do Super Cérebro descarta tudo quando a consulta falha e grava auditoria de "fonte estrangeira" falsa

`src/components/super-cerebro/notebook/NotebookWorkspace.tsx:57`

**Defeito.** A validação dos IDs vindos da URL ignora o erro da consulta: `const { data: docs } = await ...` descarta o campo `error`. Se a consulta falhar (RLS, rede, timeout da edge/PostgREST), `docs` vem null, `validIds` fica vazio e TODOS os IDs do link caem no ramo de "rejeitado" — tratados como tentativa de acessar fonte de outro notebook/workspace.

**O que o usuário vê.** Super Cérebro / Notebook Workspace: alguém abre um link compartilhado `?sources=uuid1,uuid2`. Com qualquer falha momentânea da consulta, o workspace abre sem nenhuma fonte selecionada e sem mensagem de erro — parece que as fontes foram apagadas ou que o link está errado. Além disso é gravado em `audit_events` um evento `cerebro.deep_link.foreign_source_rejected` acusando acesso indevido a fontes que na verdade são legítimas, poluindo a trilha de segurança com falso positivo.

**Evidência.** src/components/super-cerebro/notebook/NotebookWorkspace.tsx:57-61 `const { data: docs } = await supabaseExternal.from("document_ingestions").select("id").eq("collection_id", activeNotebookId); const validIds = new Set((docs ?? []).map((d) => d.id));` — sem `error`; :66-67 `if (validIds.has(id)) accepted.push(id); else rejected.push(id);`; :70-82 grava o evento de rejeição. A tabela e a coluna existem (src/integrations/supabase/types.ts:document_ingestions tem `collection_id`), então o problema é só o erro descartado.

**Correção.** Capturar o `error` e, se vier erro, não classificar nada como rejeitado: mostrar aviso de falha ao validar as fontes e manter a seleção pendente para nova tentativa.

**Refutador.** Confirmei em NotebookWorkspace.tsx:55-60: `const { data: docs } = await supabaseExternal.from("document_ingestions").select("id").eq("collection_id", activeNotebookId);` — o campo `error` é descartado; `validIds` vira Set vazio e o laço :62-68 joga todos os IDs em `rejected`, com o evento `cerebro.deep_link.foreign_source_rejected` em :70-82. Outro lado conferido no banco (MCP FATOR X V2): document_ingestions tem `id` e `collection_id`, então a consulta é válida e o defeito é mesmo o erro ignorado, não contrato. Ressalva que o achado não faz: o insert em audit_events é fire-and-forget (`.then(() => undefined, () => undefined)`, :82) — audit_events só exige id e event_type (is_nullable='NO' só nesses dois), então o evento falso pode de fato entrar, mas isso depende da policy de INSERT, que não verifiquei. A metade principal (todas as fontes do link silenciosamente rejeitadas, sem aviso) está confirmada.

### Cancelar/Excluir podcast não verifica se a linha foi afetada: RLS barra e a tela não diz nada

`src/components/super-cerebro/notebook/PodcastPanel.tsx:78`

**Defeito.** Os botões chamam cancel.mutate(p.id) e del.mutate(p) sem onError e sem toast, e as mutations do service fazem update/delete por id sem count nem verificação de linhas afetadas. As policies de UPDATE e DELETE de notebook_podcasts só liberam o dono da linha (user_id) ou admin do workspace, enquanto a de SELECT libera qualquer membro — então um membro vê o podcast de outro, manda cancelar/excluir, o PostgREST devolve 0 linhas sem erro e a mutation é considerada sucesso.

**O que o usuário vê.** Super Cérebro → StudioPanel → aba de podcast: usuário membro (não dono do item, não admin) clica em 'Cancelar' num podcast que está gerando — nenhum aviso aparece, a lista é recarregada e o item continua em 'generating'; o mesmo com 'Excluir', que some com o áudio do storage apenas se tiver permissão lá e deixa a linha no banco.

**Evidência.** PodcastPanel.tsx:78-79 `onCancel={() => cancel.mutate(p.id)} onDelete={() => del.mutate(p)}` (sem onError/toast) · src/services/notebookPodcastsService.ts:87-91 `.from("notebook_podcasts").update({ cancel_requested: true }).eq("id", podcastId); if (error) throw error;` e :104-108 delete equivalente (nenhum count/verificação) · banco: `notebook_podcasts_member_update` using `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `notebook_podcasts_member_select` using `((workspace_id IN (SELECT get_user_workspace_ids(...))) OR (user_id = ...))`.

**Correção.** Pedir contagem no update/delete (`.select('id')` ou `{ count: 'exact' }`) e lançar erro quando 0 linhas forem afetadas; acrescentar onError/onSuccess com toast nos dois botões.

**Refutador.** PodcastPanel.tsx:78-79 `onCancel={() => cancel.mutate(p.id)} onDelete={() => del.mutate(p)}`; notebookPodcastsService.ts:87-91 `.from('notebook_podcasts').update({ cancel_requested: true }).eq('id', podcastId); if (error) throw error;` e :104-108 o delete equivalente — nenhum `.select()`, nenhum `{ count: 'exact' }`, logo 0 linhas afetadas pela RLS não gera error e a mutation resolve como sucesso. Policies conferidas no banco: `notebook_podcasts_member_select` using `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))` vs `notebook_podcasts_member_update` using `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `..._member_delete` idem — membro vê o item do colega e não pode alterá-lo. O delete remove o áudio do storage antes (service :101-103, erro do `.remove` nem checado) e só depois tenta o DELETE, então o áudio some e a linha fica. DUAS correções ao achado: (a) 'sem onError e sem toast' está errado — App.tsx:181-186 define `mutations.onError` global que dispara `toast.error('Operação falhou')`; isso não salva o achado (no caso de 0 linhas não há erro para tostar), mas a evidência citada é imprecisa; (b) `select count(*) from notebook_podcasts` = 0, então o cenário exige workspace com mais de um membro e dados que hoje não existem.

### UnlinkedMentions converte a mencao no deslocamento errado quando usa o fallback sem acento

`src/components/super-cerebro/notebook/UnlinkedMentions.tsx:76`

**Defeito.** No fallback acento-insensivel os indices vem de `foldForSearch(body)`, que faz `.trim()` — a string dobrada perde o espaco em branco inicial do corpo. Esses indices sao usados crus para fatiar o `body_md` original em `convert` (`slice(0, hit.matchStart)` / `slice(hit.matchEnd)`), entao todo corpo que comece com espaco/linha em branco e cortado N caracteres antes do lugar certo: a conversao insere `[[Titulo]]` no meio de outra palavra e come/duplica texto.

**O que o usuário vê.** Super Cerebro > Notebook: nota ativa com titulo acentuado (ex.: 'Reuniao de Diretoria' escrito 'Reunião'), outra nota cujo corpo comeca com uma linha em branco e cita o titulo sem acento. O usuario clica 'Converter em [[wikilink]]' e o corpo da outra nota sai corrompido (texto deslocado), sem aviso — e o toast ainda diz 'Convertido em wikilink'.

**Evidência.** UnlinkedMentions.tsx:75-90 `const foldedBody = foldForSearch(body); let idx = foldedBody.indexOf(targetFolded); ... matchStart: idx, matchEnd: end` e :101-104 `const before = src.body_md.slice(0, hit.matchStart); const after = src.body_md.slice(hit.matchEnd);` — do outro lado, src/lib/normalize.ts:20-22 `return stripDiacritics(input).toLowerCase().trim();`

**Correção.** Dobrar sem `trim()` (ou dobrar caractere a caractere mantendo um mapa de indices) antes de usar o indice para fatiar o texto original.

**Refutador.** Confirmado nos dois arquivos: normalize.ts:19-21 `foldForSearch` = `stripDiacritics(input).toLowerCase().trim()` — o trim e real; UnlinkedMentions.tsx:75-90 tira `idx` de `foldedBody.indexOf(targetFolded)` e guarda em matchStart/matchEnd crus; :101-104 fatia o original `src.body_md.slice(0, hit.matchStart)` / `.slice(hit.matchEnd)`. Logo todo corpo que comece com espaco/linha em branco corta N caracteres antes do lugar certo e o toast de :110 diz 'Convertido' assim mesmo. Mantenho medio e nao alto porque o caminho e estreito: so no fallback, que exige titulo acentuado (`targetFolded !== target.toLowerCase()`, :74), zero acerto da regex direta e corpo com espaco inicial.

### Converter duas mencoes da mesma nota em sequencia sobrescreve a primeira conversao

`src/components/super-cerebro/notebook/UnlinkedMentions.tsx:96`

**Defeito.** `convert` monta o novo corpo a partir de `notes.find(...)`, isto e, do `body_md` carregado antes da primeira gravacao, e manda o corpo inteiro no patch. So o botao do hit em conversao fica desabilitado; os outros hits da mesma nota continuam clicaveis. Como a invalidacao do React Query e assincrona, o segundo clique grava por cima do estado antigo: a primeira conversao desaparece e o splice usa offsets ja invalidos (o `[[ ]]` acrescenta 4 caracteres).

**O que o usuário vê.** Super Cerebro > Notebook > painel de mencoes nao linkadas: a mesma nota aparece com 2 mencoes; o usuario clica em 'Converter' nas duas em seguida. Ao final so a segunda virou wikilink (ou o texto sai cortado no lugar errado) e nenhuma mensagem indica a perda.

**Evidência.** UnlinkedMentions.tsx:97-109 `const src = notes.find(n => n.id === hit.sourceId); ... const nextBody = before + replacement + after; await update.mutateAsync({ id: src.id, patch: { body_md: nextBody }, syncLinks: true });` e :159 `disabled={converting === `${h.sourceId}:${h.matchStart}`}` — do outro lado, src/services/notesService.ts:425-429 invalida `['notes', collectionId]` so no `onSuccess` (refetch posterior, staleTime 15s em :374).

**Correção.** Desabilitar todos os hits da mesma `sourceId` enquanto houver conversao em voo (ou reler a nota com `getNote(src.id)` dentro de `convert` e recalcular o offset antes do splice).

**Refutador.** Confirmado: UnlinkedMentions.tsx:97-109 monta `nextBody` a partir de `notes.find(...)` (dado do render corrente) e manda o corpo inteiro em `update.mutateAsync`; :159/:162 desabilitam apenas o hit em voo (`converting === hit.sourceId:matchStart`), os demais hits da mesma nota seguem clicaveis; notesService.ts:425-429 so invalida ['notes', collectionId] no onSuccess, com staleTime 15s em :374 — o refetch e posterior. Ressalva que o achado nao faz: a janela e curta; depois que o refetch chega, `hits` recalcula sobre o corpo novo e o primeiro `[[...]]` ja entra em linkRanges (:54,:63), entao o estrago so ocorre no segundo clique rapido. Mantenho medio.

### Hover de wikilink engole o erro da consulta e anuncia 'Nota ainda não existe. Clique para criar' — clique que não cria nada

`src/components/super-cerebro/notebook/WikilinkHoverCard.tsx:35`

**Defeito.** As duas consultas desestruturam apenas { data }, descartando error. Falha de RLS/rede cai no mesmo caminho de 'não encontrado': para nota, o card afirma que a nota não existe; para documento, 'Documento não encontrado.'. Pior, a mensagem promete criação, mas openNote só chama setActiveNote quando preview.id existe — com id null o clique não faz absolutamente nada.

**O que o usuário vê.** No preview markdown do NoteEditor (Super Cérebro), o usuário passa o mouse num [[link]] cuja nota existe mas cuja leitura falhou (sessão expirada, RLS, rede): lê 'Nota ainda não existe. Clique para criar.', clica e nada acontece — nem abre, nem cria, nem mostra erro.

**Evidência.** WikilinkHoverCard.tsx:35-41 `const { data } = await supabaseExternal.from("notebook_notes").select("id,title,body_md").eq("collection_id", activeNotebookId).ilike("title", label).limit(1).maybeSingle();` (error descartado) · :50 `setPreview({ id: null, title: label, snippet: "Nota ainda não existe. Clique para criar." });` · :53-58 mesma omissão em documents · :73-75 `const openNote = () => { if (preview?.id && targetType === "note") setActiveNote(preview.id); };` · contrato conferido: notebook_notes.collection_id e documents.title existem em types.ts e a FK notebook_notes_collection_id_fkey está no banco.

**Correção.** Capturar o error das duas queries e exibir estado de falha distinto de 'não existe'; e só mostrar 'Clique para criar' se houver de fato um fluxo de criação ligado ao clique.

**Refutador.** Li as 106 linhas. WikilinkHoverCard.tsx:35-41 desestrutura só `const { data } = await supabaseExternal.from('notebook_notes')...maybeSingle()` — error descartado; :49-51 o ramo else grava `{ id: null, ..., snippet: 'Nota ainda não existe. Clique para criar.' }`, ou seja, falha de leitura e inexistência caem no mesmo texto. Mesma omissão em documents (:53-58, 'Documento não encontrado.'). E :73-75 `const openNote = () => { if (preview?.id && targetType === 'note') setActiveNote(preview.id); }` — com id null o clique do botão (:82) não faz nada: a promessa 'Clique para criar' nunca cria, nem no caso normal de nota inexistente. Não há try/catch com toast nem ErrorBoundary no caminho (o try de :33 só tem finally, :67-70).

### Botão de recolher a sidebar não faz nada no desktop (estado controlado pela metade)

`src/components/ui/sidebar.tsx:69`

**Defeito.** `setOpen` só chama `_setOpen` quando NÃO existe `onOpenChange`; e `open = openProp ?? _open`. O AppLayout passa `onOpenChange` mas não passa `open`, então o clique grava o novo valor no localStorage, nunca atualiza `_open`, e `open` fica congelado no `defaultOpen` da montagem. O `state` (`expanded`/`collapsed`) que a AppSidebar consome nunca muda.

**O que o usuário vê.** Em qualquer página o usuário clica no botão de alternar sidebar do cabeçalho (ou Ctrl/Cmd+B): nada acontece no desktop — a sidebar não colapsa para o modo ícone. Só depois de recarregar a página ela aparece no estado gravado. No mobile funciona, porque aquele caminho usa `openMobile`.

**Evidência.** src/components/ui/sidebar.tsx:69-81 `const open = openProp ?? _open;` / `if (setOpenProp) { setOpenProp(openState); } else { _setOpen(openState); }` e :105 `const state = open ? 'expanded' : 'collapsed'`. Outro lado: src/components/layout/AppLayout.tsx:169-178 `<SidebarProvider defaultOpen={defaultOpen} onOpenChange={(open) => { localStorage.setItem(SIDEBAR_KEY, String(open)); }}>` — sem prop `open`; o consumidor depende do estado: src/components/layout/AppSidebar.tsx:267 `const { state, toggleSidebar } = useSidebar();` e :346 `collapsible="icon"`.

**Correção.** Ou passar `open={aberto}` com estado no AppLayout, ou fazer o `setOpen` da sidebar atualizar `_open` também quando houver `onOpenChange` (callback de notificação, não de controle).

**Refutador.** Conferido linha a linha. src/components/ui/sidebar.tsx:69 `const open = openProp ?? _open;` e :70-83 `if (setOpenProp) { setOpenProp(openState); } else { _setOpen(openState); }` (só grava cookie depois); :105 `const state = open ? 'expanded' : 'collapsed'`. src/components/layout/AppLayout.tsx:169-178 passa `defaultOpen` e `onOpenChange` (que só escreve no localStorage) e NÃO passa `open` — logo `openProp` é undefined, `_setOpen` nunca é chamado e `open` fica congelado no `defaultOpen` da montagem. Os dois acionadores existem e ficam mortos no desktop: SidebarTrigger em AppLayout.tsx:203 e o botão de AppSidebar.tsx:543 (`onClick={toggleSidebar}`), com o consumidor do estado em AppSidebar.tsx:267-268 e `collapsible="icon"` em :346. O atalho Ctrl/Cmd+B (sidebar.tsx:91-96) cai no mesmo caminho; o mobile funciona porque toggleSidebar usa `setOpenMobile` (:86-88).

### Histórico de execuções mostra o número do passo atual rotulado como "tokens"

`src/components/workflows/WorkflowRunsHistory.tsx:55`

**Defeito.** A linha de resumo imprime `run.current_step` com o rótulo "tokens". current_step é o ponteiro do passo em execução (0,1,2...), não consumo de tokens. A coluna correta, total_tokens, existe na tabela e vem no `select('*')`, mas não é usada em lugar nenhum da tela.

**O que o usuário vê.** Tela: Workflows → aba Histórico/Execuções. Toda execução aparece como "5 etapas • 0 tokens" (ou "• 3 tokens" para um run interrompido no passo 3), independentemente do consumo real. Quem usa o histórico para estimar custo lê um número que nunca corresponde ao gasto.

**Evidência.** src/components/workflows/WorkflowRunsHistory.tsx:55 `{String(run.total_steps)} etapas • {String(run.current_step || 0)} tokens`. src/services/workflowsService.ts:236-240 `.from('workflow_runs').select('*, workflows(name)')`. Banco (information_schema.columns, projeto qdlnzopxrlsoljcrcmzv): workflow_runs possui `current_step integer` E `total_tokens integer` (e `total_cost_usd`) — ou seja, o dado certo está disponível na mesma linha.

**Correção.** Trocar para `run.total_tokens ?? 0` no rótulo de tokens (e, se quiser o passo, rotulá-lo como "passo N de total_steps").

**Refutador.** WorkflowRunsHistory.tsx:55 é literalmente `{String(run.total_steps)} etapas • {String(run.current_step || 0)} tokens`. information_schema.columns de public.workflow_runs traz `current_step integer` E `total_tokens integer` (além de total_cost_usd), e workflowsService.ts usa `select('*, workflows(name)')`, então o dado certo chega na mesma linha e não é usado. total_tokens não aparece em nenhum ponto do arquivo (li os 101 linhas). Atenuante: workflow_runs tem 0 linhas hoje, então o rótulo errado ainda não enganou ninguém.

### toggle/remove de regra de alerta não checa linha afetada: toast verde com a regra intacta no banco

`src/services/alertRulesService.ts:177`

**Defeito.** `toggle` e `remove` fazem `.update(...).eq('id', id)` / `.delete().eq('id', id)` e só olham `error`. Quando a RLS não casa a linha, o PostgREST devolve 200 com 0 linhas e `error === null`: a função resolve normalmente. As policies de produção de `alert_rules` exigem, em UPDATE e DELETE, `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)` — e `toRow()` nunca grava `user_id` (a coluna existe, é nullable e não tem default), então toda regra criada por esta UI nasce com `user_id = NULL`. Para um membro que não é admin do workspace, pausar e remover regra falha sempre, em silêncio.

**O que o usuário vê.** Tela Alertas do agente (`src/pages/AgentAlertsPage.tsx`, lista renderizada por `AlertRulesList.tsx`). Membro não-admin clica na lixeira de uma regra: aparece o toast verde 'Regra removida' (AgentAlertsPage.tsx:127), o `list()` seguinte relê o banco e a regra reaparece na lista. No Switch 'Ativa/Pausada' (AlertRulesList.tsx:103-107) o botão volta sozinho para a posição anterior, sem nenhuma mensagem de erro.

**Evidência.** src/services/alertRulesService.ts:175-179 `.from(TABLE).update({ is_enabled: enabled }).eq('id', id); if (error) throw error;` — sem `.select()` nem checagem de contagem; idem em :164 `.delete().eq('id', id)`. src/services/alertRulesService.ts:91-95 `toRow()` devolve `{ id, agent_id, workspace_id, name, ... }` sem `user_id`. Banco (pg_policies, projeto qdlnzopxrlsoljcrcmzv): `alert_rules_member_update` qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `alert_rules_member_delete` qual idêntica. information_schema.columns: `alert_rules.user_id` is_nullable=YES, column_default=null. Consumidor: src/pages/AgentAlertsPage.tsx:123-140 (`handleDelete` com `toast.success('Regra removida')`, `handleToggle` sem toast de erro).

**Correção.** Usar `.select('id')` no update/delete e tratar `data.length === 0` como falha (lançar erro), e gravar `user_id: (await supabase.auth.getUser()).data.user?.id` em `toRow()` para que a policy de insert/update/delete case a linha.

**Refutador.** Mecanismo confirmado: src/services/alertRulesService.ts:164 `.delete().eq('id', id)` e :177 `.update({ is_enabled: enabled })` com `if (error) throw error` (:165, :179), sem `.select()` nem contagem; `toRow()` (:91-105) não grava `user_id`. Banco: policy `alert_rules_member_delete` qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, idem `alert_rules_member_update`; `alert_rules.user_id` is_nullable=YES sem default; único trigger da tabela é `alert_rules_set_updated_at` (set_updated_at), não preenche user_id. Toast verde em src/pages/AgentAlertsPage.tsx:127. DUAS CORREÇÕES ao achado: (a) a narrativa 'membro não-admin ... pausar e remover falha sempre' é parcialmente falsa — a policy de INSERT (`alert_rules_member_insert` with_check exige `workspace_id IN get_user_workspace_ids AND (user_id = auth.uid() OR is_workspace_admin(...))`) também barra esse membro, então ele nem consegue criar regra; o caso real é um não-admin mexendo em regra criada por admin (SELECT libera por workspace); (b) impacto hoje é teórico: `alert_rules` tem 0 linhas e, de 12 vínculos em workspace_members, 11 são role 'admin' (is_workspace_admin true via `role IN ('owner','admin')`) — só 1 vínculo ('workspace_admin', owner_id nulo) cairia no caminho silencioso. Por isso médio, não alto.

### Agendamento diário/semanal roda 12h fora do horário escolhido (cron exibido não é o cron usado, e o fuso é ignorado)

`src/services/cronSchedulerService.ts:241`

**Defeito.** A aba grava `cron_expression: '0 9 * * *'` e `timezone: 'America/Sao_Paulo'`, mas `createSchedule` ignora ambos para as frequências 'daily'/'weekly': calcula o primeiro `next_run_at` com `getNextCronRun('0 0 * * *')` / `getNextCronRun('0 0 * * 1')` e sem passar o fuso, ou seja, meia-noite UTC. A própria função aceita `timezone` como 3º parâmetro e não recebe nada.

**O que o usuário vê.** Aba "Agendamento" dos Workflows: o dono escolhe "Diariamente (9h)". O card passa a exibir `0 9 * * * • Próxima: 21:00` (meia-noite UTC = 21h de Brasília do dia anterior) — cron e horário na mesma linha se contradizendo — e a primeira execução real do workflow acontece às 21h, não às 9h. Só a partir da segunda execução o `cron-executor` passa a usar a expressão certa (cron-executor/index.ts:251), então o erro aparece uma vez por agendamento criado, sempre na primeira rodada.

**Evidência.** src/components/workflows/WorkflowSchedulerTab.tsx:28-31 `daily: { label: 'Diariamente (9h)', cron: '0 9 * * *' }` e :57-58 `cron_expression: cronInfo.cron, timezone: 'America/Sao_Paulo'`; o card exibe os dois em :146 `{String(s.cron_expression)} • Próxima: {nextRun}` com `nextRun` vindo de `s.next_run_at` (:139). Outro lado: src/services/cronSchedulerService.ts:241-242 `else if (input.frequency === 'daily') next_run_at = getNextCronRun('0 0 * * *').toISOString(); else if (input.frequency === 'weekly') next_run_at = getNextCronRun('0 0 * * 1').toISOString();` — assinatura em :84 `getNextCronRun(expr, after = new Date(), timezone?)`, chamada sem fuso.

**Correção.** Em `createSchedule`, quando houver `cron_expression`, calcular sempre `getNextCronRun(input.cron_expression, new Date(), input.timezone)` em vez de reinventar a expressão por frequência.

**Refutador.** Conferi as linhas citadas. cronSchedulerService.ts:241-243: `else if (input.frequency === 'daily') next_run_at = getNextCronRun('0 0 * * *').toISOString(); else if (... 'weekly') getNextCronRun('0 0 * * 1')...` — expressão reinventada e sem o 3º parâmetro, enquanto a assinatura em :84 é `getNextCronRun(expr, after = new Date(), timezone?)` e a função só aplica offset `if (timezone)` (:89). O insert grava `cron_expression: input.cron_expression` e `timezone: 'America/Sao_Paulo'` (:249-252), que a aba manda em WorkflowSchedulerTab.tsx:57-58 com cron '0 9 * * *' (definido em :29). O card exibe `{String(s.cron_expression)} • Próxima: {nextRun}` (:146) com nextRun de `s.next_run_at` (:139) — cron '0 9 * * *' ao lado de meia-noite UTC (21h BRT). Contradição e primeira execução fora de hora confirmadas; só não verifiquei o comportamento do cron-executor a partir da 2ª rodada, então o escopo que confirmo é a 1ª execução de cada agendamento.

### Feed de atividade mostra "Nenhuma atividade registrada" quando a trilha de auditoria falha

`src/services/securityService.ts:175`

**Defeito.** getAuditLog captura o erro do PostgREST e retorna [] (duas vezes: no if de erro e no catch). O ActivityFeed trata [] como "não há atividade", e o ramo de erro com QueryErrorState (ActivityFeed.tsx:48-52) nunca é alcançado por essa via. Ausência de registro de segurança é apresentada como medição.

**O que o usuário vê.** No Dashboard, se a view audit_log_safe negar acesso (RLS) ou a rede cair, o painel de atividade recente mostra "Nenhuma atividade registrada ainda." a cada 30s (refetchInterval), levando o dono a concluir que ninguém mexeu em agentes, secrets ou membros.

**Evidência.** src/services/securityService.ts:186-193 `if (error) { logger.warn('Audit log query failed in securityService', ...); return []; } ... } catch { return []; }`. Consumidor: src/components/dashboard/ActivityFeed.tsx:39-44 `queryFn: () => getAuditLog({ limit: 15 })` e :63-69 `if (logs.length === 0) return (... 'Nenhuma atividade registrada ainda.')`. A view existe no banco (MCP: audit_log_safe = VIEW), então o modo de falha é permissão/rede, não objeto ausente.

**Correção.** Propagar o erro (como getAuditLogPage já faz em securityService.ts:211) e deixar o ActivityFeed renderizar QueryErrorState.

**Refutador.** src/services/securityService.ts:186-189 `if (error) { logger.warn('Audit log query failed in securityService', ...); return []; }` e :191 `} catch { return []; }` — erro vira lista vazia. Consumidor: src/components/dashboard/ActivityFeed.tsx:54-58 `queryFn: () => getAuditLog({ limit: 15 })` com `refetchInterval: 30000`, ramo de erro em :49-51 (`return <QueryErrorState .../>`) inalcançável por esta via, e :63-70 renderiza "Nenhuma atividade registrada ainda." quando `logs.length === 0`. Montado no Dashboard: src/pages/DashboardPage.tsx:502. Conferi no banco (MCP): `audit_log_safe` é VIEW, então o modo de falha é mesmo permissão/rede, não objeto ausente. getAuditLogPage no mesmo arquivo (:213 `if (error) throw error;`) prova que o padrão correto já existe ao lado.

## P3 — baixo

### Audit Trail lê view de outra tabela e os KPIs de status são sempre zero

`src/components/admin/AuditTrailPanel.tsx:118`

**Defeito.** O painel conta `e.status === 'success' | 'failed' | 'denied'` e exibe `e.resource_type`/`e.reason`, mas a view consultada (`audit_log_safe`) não tem nenhuma dessas colunas: ela seleciona de `audit_events` e expõe apenas id, workspace_id, user_id, event_type AS action, resource_type AS resource, resource_id, ip_address, created_at. Resultado: os três KPIs ficam permanentemente em 0, o ícone de cada linha cai no ramo `e.status ?? 'success'` e pinta tudo de verde (CheckCircle2), e o tipo/motivo do recurso renderizam vazios. A asserção `(e.status ?? 'success') as AuditStatus` mascara isso no TypeScript.

**O que o usuário vê.** Admin → aba Audit Trail. Mesmo com registros, os cartões mostram Sucessos 0 / Falhas 0 / Negadas 0 e cada entrada aparece como sucesso verde — uma tentativa negada (permission_revoke, credential_access barrado) é apresentada ao dono como ação bem-sucedida.

**Evidência.** src/components/admin/AuditTrailPanel.tsx:116-121 `success: entries.filter((e) => e.status === 'success').length` ...; :213 `const statusStyle = STATUS_STYLES[(e.status ?? 'success') as AuditStatus];`; :238 `{e.resource_type}`. Outro lado — `pg_get_viewdef('public.audit_log_safe')` no projeto qdlnzopxrlsoljcrcmzv: `SELECT id, workspace_id, user_id, event_type AS action, resource_type AS resource, resource_id, ip_address, created_at FROM audit_events ...` (sem status, reason, resource_name); src/services/auditLogService.ts:121 `.from('audit_log_safe')`.

**Correção.** Alinhar o contrato: ou expor status/reason/resource_name na view, ou remover os KPIs e o ícone por status da tela até que a fonte os tenha.

**Refutador.** Contrato confere e não achei isto em docs/ (o que está documentado é só 'tela sempre vazia', itens.csv:1384 RLS-07). Conferi: AuditTrailPanel.tsx:118-120 filtra e.status === 'success'|'failed'|'denied', :213 `STATUS_STYLES[(e.status ?? 'success') as AuditStatus]`, :238 `{e.resource_type}`, :253 `{e.reason}` — e pg_get_viewdef('public.audit_log_safe') devolve apenas id, workspace_id, user_id, event_type AS action, resource_type AS resource, resource_id, ip_address, created_at (sem status, reason, resource_name; resource_type vira 'resource'). Duas correções ao achado: (1) a cor não é verde — :222-229 cai no último ramo e pinta o ícone CheckCircle2 de âmbar (`text-nexus-amber`), então a afirmação 'pinta tudo de verde' não está na linha citada; (2) é latente, não corrente: audit_events = 0 linhas (medido), e o bloco de linhas em :210-267 só renderiza com entries.length > 0, então hoje nenhuma linha e nenhum KPI diferente de zero chega à tela. Por isso rebaixei de alto para baixo.

### Salvar no Agent Forge pode não dar retorno nenhum quando a leitura de concorrência falha

`src/components/agent-builder/AgentBuilderLayout.tsx:88`

**Defeito.** `handleSave` faz `await saveAgent()` sem try/catch e o botão chama `void handleSave()`. O store lança (`throw readErr`) quando o SELECT de checagem de versão em `agents` falha — a promise rejeitada vira unhandled rejection, sem toast, sem log visível ao usuário.

**O que o usuário vê.** Agent Builder, agente já existente: se a leitura prévia de `agents` falhar (RLS, token expirado, rede), o usuário clica em 'Salvar', o indicador 'Sincronizando...' pisca e tudo volta ao estado anterior — nenhuma mensagem, nenhum 'Salvo HH:MM'. Ele conclui que salvou e segue editando com as alterações apenas na memória.

**Evidência.** AgentBuilderLayout.tsx:88-90 `const handleSave = useCallback(async () => { await saveAgent(); }, [saveAgent]);` · :173 `onClick={() => void handleSave()}` || outro lado: src/stores/agentBuilderStore.ts:200-207 `const { data: current, error: readErr } = await supabaseExternal.from('agents').select('*')...; if (readErr) { set({ isSaving: false }); throw readErr; }`

**Correção.** Envolver o `await saveAgent()` em try/catch no `handleSave` e mostrar toast de erro com a mensagem do Postgres, mantendo `isDirty` verdadeiro.

**Refutador.** Conferido: AgentBuilderLayout.tsx:88-90 `const handleSave = useCallback(async () => { await saveAgent(); }, [saveAgent])` sem try/catch e :173 `onClick={() => void handleSave()}`; agentBuilderStore.ts:200-207 faz `set({ isSaving: false }); throw readErr;` quando o SELECT prévio em `agents` falha. O único handler global é logger.ts:77-82, que só registra no log — nenhum toast. Rebaixo de medio para baixo em dois pontos: o `set` do store não é alcançado, então `isDirty` continua true e o botão Salvar permanece no estado destacado de 'não salvo' (:177-182), o que contradiz em parte o 'ele conclui que salvou'; e o gatilho exige falha do SELECT do próprio agente em edição.

### Snapshot de rascunho da IA é anunciado como salvo sem verificação

`src/components/agent-builder/ConversationalBuilder.tsx:141`

**Defeito.** Depois do tool-call, o componente chama saveDraftVersion e emite "✨ Atualizado e Rascunho Salvo" sem checar nada. saveDraftVersion grava via writeAll, que captura a exceção de localStorage e apenas loga — o retorno é o objeto DraftVersion mesmo quando nada foi persistido.

**O que o usuário vê.** Agent Builder → Builder Conversacional. A IA aplica um patch no agente, o usuário vê o toast dizendo que o rascunho foi salvo, mas ao abrir a lista de versões de rascunho o snapshot não está lá (localStorage sem espaço — são até 20 snapshots do agente inteiro por agente).

**Evidência.** src/components/agent-builder/ConversationalBuilder.tsx:141-148 `const { saveDraftVersion } = await import('@/services/agentDraftVersionsService'); saveDraftVersion({ ... }); ... toast.success(\`✨ Atualizado e Rascunho Salvo: ${fields}\`);`. src/services/agentDraftVersionsService.ts:35-41 `function writeAll(drafts) { try { localStorage.setItem(...) } catch (err) { logger.error('Failed to write draft versions', ...) } }` — a falha não chega a quem chamou.

**Correção.** Propagar a falha de writeAll (retorno booleano ou throw) e só emitir o toast de sucesso quando a gravação confirmar.

**Refutador.** Conferi. src/components/agent-builder/ConversationalBuilder.tsx:141-148 importa e chama saveDraftVersion sem checar nada e emite toast.success('✨ Atualizado e Rascunho Salvo'). src/services/agentDraftVersionsService.ts:35-41 `function writeAll(...) { try { localStorage.setItem(...) } catch (err) { logger.error(...) } }` — engole a exceção; saveDraftVersion devolve o objeto DraftVersion de qualquer jeito. Consumidor real: src/components/agent-builder/AgentBuilderLayout.tsx:318. Baixo: só se manifesta com localStorage cheio (até 20 snapshots do agente inteiro, MAX_DRAFTS_PER_AGENT em :10).

### "Rascunho salvo localmente" aparece mesmo quando a gravação no localStorage falhou

`src/components/agent-builder/DraftVersionsDialog.tsx:139`

**Defeito.** writeAll engole a exceção do localStorage (quota cheia, modo privado) e saveDraftVersion devolve o objeto do rascunho mesmo assim; o diálogo confirma o salvamento sem verificar se a escrita ocorreu.

**O que o usuário vê.** Agent Builder › Rascunhos de versão: com a cota do localStorage estourada (snapshots completos do agente, até 20 por agente), o usuário clica em Salvar rascunho, vê "Rascunho salvo localmente" e a lista logo abaixo continua sem o item — ele troca o prompt confiando num ponto de retorno que não existe.

**Evidência.** DraftVersionsDialog.tsx:131-144 `const draft = saveDraftVersion({ agent, label, note }); ... toast({ title: 'Rascunho salvo localmente', description: draft.label }); ... refresh();` · src/services/agentDraftVersionsService.ts:35-41 `try { localStorage.setItem(...) } catch (err) { logger.error(...) }` (sem rethrow) e :76 `return draft;`.

**Correção.** Fazer writeAll propagar a falha (ou devolver boolean) e o diálogo exibir erro quando a gravação não ocorreu.

**Refutador.** agentDraftVersionsService.ts:35-41 `writeAll` engole a exceção (`catch { logger.error }`, sem rethrow) e :75-76 devolve o draft mesmo assim; DraftVersionsDialog.tsx:131-144 dá `toast({ title: 'Rascunho salvo localmente' })` e chama `refresh()` sem checar. Consumidor: AgentBuilderLayout.tsx:319. Rebaixo para baixo: só aparece com cota estourada ou storage bloqueado (modo privado) — não é falha do caminho normal.

### Insert de policy de guardrails sem user_id — RLS barra todo membro não-admin

`src/components/agent-builder/GuardrailsPolicyEditor.tsx:98`

**Defeito.** O payload de insert grava workspace_id, name, type, config e is_enabled, mas não grava user_id. A policy de INSERT de guardrail_policies exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)`; a coluna user_id não tem default nem trigger que a preencha, então o insert vai com user_id NULL, o primeiro disjunto vira NULL e a gravação só passa para owner/admin do workspace.

**O que o usuário vê.** Agent Builder → aba Guardrails (GuardrailsModule.tsx:136). Um membro com role 'member'/'viewer' ajusta os rails e clica 'Salvar policy': a primeira gravação (sem policyId) estoura 42501 e ele vê 'Falha ao salvar'. A policy nunca passa de 'Não configurada', e o botão 'Testar' (que lê o que está gravado) nunca tem o que testar.

**Evidência.** GuardrailsPolicyEditor.tsx:98-111 — `const payload = { workspace_id: wsId, name: `agent:${agentId}`, type: POLICY_TYPE, config: {...}, is_enabled: isEnabled };` … `supabase.from('guardrail_policies').insert(payload).select('id').single()` (sem user_id). Banco (produção qdlnzopxrlsoljcrcmzv): policy `guardrail_policies_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema: guardrail_policies.user_id column_default = null, is_nullable = YES; único trigger da tabela é trg_audit_guardrail_policies (auditoria). is_workspace_admin(_user_id,_workspace_id) = owner da workspace ou workspace_members.role IN ('owner','admin').

**Correção.** Incluir `user_id` no payload (id do usuário autenticado, como o resto do repo faz em agentBuilderStore) antes do insert.

**Refutador.** Código confere: GuardrailsPolicyEditor.tsx:98-104 monta payload com workspace_id/name/type/config/is_enabled e :109 faz .insert(payload) sem user_id. Banco (medido agora): pg_policies guardrail_policies_member_insert with_check = ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))); information_schema.columns: guardrail_policies.user_id column_default=null, is_nullable=YES; único trigger = trg_audit_guardrail_policies (audit_trigger_fn, auditoria); relrowsecurity=true. is_workspace_admin(_user,_ws) = dono da workspace OU workspace_members.role IN ('owner','admin'). DERRUBO A GRAVIDADE 'alto': hoje nenhum usuário cai nesse ramo — workspace_members tem 11 linhas 'admin' (todas do próprio dono da workspace, w.owner_id = wm.user_id) e 1 'workspace_admin'; zero linhas 'member'/'viewer'/'editor', e guardrail_policies tem 0 linhas. O cenário é alcançável (teamsService.ts:83 inviteMember tem role default 'viewer' e workspace_members.role tem default 'editor', nenhum dos dois em ('owner','admin')), então é defeito latente, não falha observável hoje.

### Update da policy de guardrails não confere linha afetada — toast verde com zero gravação

`src/components/agent-builder/GuardrailsPolicyEditor.tsx:106`

**Defeito.** O update usa `.eq('id', policyId)` sem `.select()` e só testa `error`. Quando a policy de UPDATE barra a linha, o PostgREST devolve 204 sem erro e zero linhas: a função segue para `setDirty(false)` e `toast.success('Policy de guardrails salva')`.

**O que o usuário vê.** Agent Builder → aba Guardrails, agente cujo registro de policy foi criado por um admin (user_id NULL na linha). Um membro não-admin muda threshold/ação de um rail, clica 'Salvar policy', vê 'Policy de guardrails salva' e o aviso 'Alterações não salvas' sumir — mas o motor de guardrails continua rodando com a configuração antiga, e basta clicar 'Recarregar' para os valores antigos voltarem.

**Evidência.** GuardrailsPolicyEditor.tsx:105-114 — `if (policyId) { const { error } = await supabase.from('guardrail_policies').update(payload).eq('id', policyId); if (error) throw error; } … setDirty(false); toast.success('Policy de guardrails salva');`. Banco: policy `guardrail_policies_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` — linha com user_id NULL só é atualizável por owner/admin.

**Correção.** Encadear `.select('id')` no update e tratar resultado vazio como erro (mesmo padrão já usado em `archiveAgent`, src/services/agentsService.ts:453-460).

**Refutador.** Código confere: GuardrailsPolicyEditor.tsx:106 `const { error } = await supabase.from('guardrail_policies').update(payload).eq('id', policyId)` sem .select(), e :113-114 segue para setDirty(false) + toast.success('Policy de guardrails salva'). Banco: guardrail_policies_member_update USING ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)) — linha com user_id NULL só é atualizável por dono/admin. DERRUBO 'alto' por dois motivos medidos: guardrail_policies tem 0 linhas em produção, então policyId é sempre null e o ramo de update nem é exercido hoje; e não existe membro não-admin (ver achado 1). Defeito de padrão real, impacto hoje nulo.

### Lista de agentes destino do handoff some em silêncio quando a consulta falha

`src/components/agent-builder/HandoffPanel.tsx:45`

**Defeito.** A query de agentes descarta o `error` (`const { data } = ...`) e devolve `data ?? []`. Falha de RLS/rede vira uma lista vazia, sem estado de erro nem retry. (A consulta ainda usa o client de auth `supabase` para `from('agents')`, contrariando o ADR 006 — hoje sem efeito porque as duas URLs apontam para o mesmo projeto, mas quebra no dia em que `VITE_EXTERNAL_SUPABASE_URL` divergir.)

**O que o usuário vê.** Agent Builder → Orquestração: o select 'Agente destino' fica vazio com o placeholder, o botão 'Iniciar Handoff' permanece desabilitado e nada explica por quê — parece 'não há outros agentes' em vez de 'a leitura falhou'.

**Evidência.** HandoffPanel.tsx:42-48 `queryFn: async () => { const { data } = await supabase.from('agents').select('id, name, avatar_emoji').order('name'); return (data ?? []).filter(a => a.id !== agentId); }` || outro lado: src/integrations/supabase/externalClient.ts:5-8 (comentário do ADR 006: 'The original `supabase` client (client.ts) is used ONLY for authentication. All data operations ... go through this client.')

**Correção.** Trocar para `supabaseExternal`, propagar o erro (`if (error) throw error`) e renderizar `QueryErrorState` — o componente já importa esse estado para o histórico.

**Refutador.** Conferido em HandoffPanel.tsx:42-48: `const { data } = await supabase.from('agents').select('id, name, avatar_emoji').order('name'); return (data ?? []).filter(...)` — erro descartado, sem estado de erro, enquanto o histórico logo abaixo usa QueryErrorState (:15,128-129). O uso do client de auth em vez de supabaseExternal também confere (import :13) e hoje é inócuo, como o próprio achado diz. Mantenho baixo: o efeito é um select vazio com botão desabilitado, e o painel inteiro só aparece quando orchestration_pattern !== 'single' (OrchestrationModule.tsx:21,243).

### Economia da recomendação de modelo é 50% inventado, sem relação com o preço do modelo sugerido

`src/components/agent-builder/modules/BillingModule.tsx:469`

**Defeito.** O valor anunciado como economia é `trafficProjection[0].cost * 1.5 - trafficProjection[0].cost`, ou seja, exatamente metade do custo projetado do modelo ATUAL. O preço do modelo recomendado (`idealModel.costUsd`, que existe no mesmo escopo) não entra na conta. A frase seguinte ainda afirma latência abaixo de 2s sem nenhuma medição de latência.

**O que o usuário vê.** Tela: Agent Builder, módulo 'Uso & Custos', bloco 'Simulação de Crescimento' → card 'Recomendação: <modelo>'. O dono lê 'economizaria aprox. $X/mês mantendo a latência abaixo de 2s', onde X é sempre 50% do custo atual, mesmo que o modelo recomendado seja só 3% mais barato. Clica em 'Aplicar Modelo' esperando cortar metade do custo.

**Evidência.** src/components/agent-builder/modules/BillingModule.tsx:464-472 `Baseado no volume de {dailyInteractions.toLocaleString()} requisições diárias, este modelo economizaria aprox. ... ${(trafficProjection[0].cost * 1.5 - trafficProjection[0].cost).toFixed(0)}/mês ... mantendo a latência abaixo de 2s.`; o custo do candidato está em :120-125 `idealModel` (com `costUsd` calculado em :84 `costFromTokens(p, inputTokens, outputTokens)`) e não é usado.

**Correção.** Calcular a economia como `(custoPorInteraçãoAtual - idealModel.costUsd) * volumeMensal` e remover a afirmação de latência (não há medição).

**Refutador.** A conta é a descrita: src/components/agent-builder/modules/BillingModule.tsx:469 `${(trafficProjection[0].cost * 1.5 - trafficProjection[0].cost).toFixed(0)}/mês` = 50% do custo projetado do modelo ATUAL, e `idealModel.costUsd` (:120-125, custo em :84) não entra; :472 afirma latência <2s sem medição. Rebaixo para baixo porque hoje é inalcançável: model_pricing tem 0 linhas (query no banco), então listPricedModels devolve [] , currentModelPrice cai em getModelPrice → LLM_MODELS com input_per_million null (src/lib/llmPricing.ts:28-40), costFromTokens devolve NaN (:72-74) e trafficProjection fica [] (:103), caindo no aviso de :442-449 — o card de recomendação não renderiza.

### "Skills Registradas" no BrainModule lê um registro em memória que ninguém popula nessa rota — sempre 0

`src/components/agent-builder/modules/BrainModule.tsx:161`

**Defeito.** `getAllSkills()` devolve `Array.from(skillRegistry.values())` — um Map em memória do módulo. A única hidratação a partir do banco é `hydrateSkillsFromDB()`, chamada exclusivamente no mount de `ProgressiveSkillLoaderPanel`. No Agent Builder nada hidrata o registro, e a chamada está no corpo do render (não é estado nem query), então também não reage se a hidratação acontecer depois. O contador é apresentado como medição.

**O que o usuário vê.** Tela Agent Builder → módulo 'Cérebro' (`src/pages/AgentBuilder.tsx`), seção 'Progressive Skill Loading'. O badge ao lado de 'Skills Registradas' mostra 0 e a lista de badges de skills não aparece, mesmo com linhas em `agent_skills` no banco. Só mostra número diferente de zero se, na MESMA sessão do SPA, o usuário tiver passado antes pelo painel do Progressive Skill Loader. O texto ao lado afirma que 'o sistema carrega apenas as skills relevantes para cada tarefa' — com registro vazio, nada é carregado.

**Evidência.** src/components/agent-builder/modules/BrainModule.tsx:161 `const skills = getAllSkills();` (corpo do componente, sem `useQuery`/`useEffect`) e :424-426 `<Badge variant="secondary" className="text-meta">{skills.length}</Badge>`. Outro lado: src/services/progressiveSkillLoader.ts:64-66 `export function getAllSkills(): Skill[] { return Array.from(skillRegistry.values()); }` e :361 `export async function hydrateSkillsFromDB()`, cujo único chamador em todo o `src/` é src/components/skills/ProgressiveSkillLoaderPanel.tsx:47 `const count = await hydrateSkillsFromDB();` (verificado com busca por `hydrateSkillsFromDB` em src/, supabase/ e e2e/: nenhuma outra ocorrência fora de testes). A tabela `agent_skills` existe em produção (information_schema.columns: skill_name, pattern, description, confidence, success_count, failure_count).

**Correção.** Trocar a leitura direta por um `useQuery` que chame `hydrateSkillsFromDB()`/conte em `agent_skills`, ou hidratar o registro uma vez no bootstrap do app; enquanto não houver dado, mostrar estado de carregamento em vez de 0.

**Refutador.** Mecanismo confirmado: src/components/agent-builder/modules/BrainModule.tsx:161 `const skills = getAllSkills();` no corpo do render e :424-426 imprime `{skills.length}`; src/services/progressiveSkillLoader.ts:64-65 devolve `Array.from(skillRegistry.values())` de um Map de módulo (:38) e não há nenhum `registerSkills(...)` em nível de módulo — só :391, dentro de `hydrateSkillsFromDB` (:361), cujo único chamador fora de teste é src/components/skills/ProgressiveSkillLoaderPanel.tsx:47. BrainModule é carregado por src/pages/AgentBuilder.tsx:120. Rebaixo para baixo: `agent_skills` tem 0 linhas em produção, então o badge '0' é hoje verdadeiro, não uma medição falsa; e o badge é informativo, não alimenta decisão nem gravação. Defeito latente, sem efeito observável atual.

### Iniciar/Pausar/Concluir/Declarar vencedor/Remover dão toast verde mesmo quando a RLS barra

`src/components/agent-builder/modules/ExperimentsModule.tsx:186`

**Defeito.** Todas as ações do detalhe do experimento chamam updates/deletes que só checam `error`, nunca a quantidade de linhas afetadas. As policies de UPDATE e DELETE de `agent_experiments` exigem `user_id = auth.uid()` OU admin do workspace; como o front nunca grava `user_id` (achado anterior), toda linha criada pela UI tem `user_id` NULL e, para um membro não-admin, o UPDATE/DELETE casa 0 linhas — PostgREST devolve sucesso sem erro. O hook então dispara 'Status atualizado' / 'Vencedor declarado!' / 'Experimento removido' e invalida a query; a tela recarrega o estado antigo.

**O que o usuário vê.** Tela AgentBuilder, aba Experimentos A/B, com usuário não-admin do workspace. Ele clica 'Iniciar' → toast verde 'Status atualizado', mas o badge continua 'Rascunho'. Clica na lixeira, confirma → toast 'Experimento removido' e o experimento continua na lista após o refetch. Mesma coisa em 'Declarar vencedor'.

**Evidência.** ExperimentsModule.tsx:186 `onClick={() => updateStatus.mutate({ id, status: 'running', agent_id })}`, :216 `if (confirm('Remover este experimento?')) del.mutate({...})`, :250 `declareWinner.mutate({...})` · src/hooks/useAgentExperiments.ts:149-158 `.update(asJson(patch)).eq('id', id); if (error) throw error;` + `toast.success('Status atualizado')` (sem `.select()` nem contagem), idem :176-186 e :195-201 (delete) · outro lado (pg_policies): `agent_experiments_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `agent_experiments_member_delete` com a mesma condição

**Correção.** Fazer `.select('id')` no update/delete e tratar retorno vazio como falha ('sem permissão para alterar este experimento'), além de gravar `user_id` no insert.

**Refutador.** Mecanismo confere: useAgentExperiments.ts:149-158 (`.update(asJson(patch)).eq('id', id)`, só `if (error) throw`, depois `toast.success('Status atualizado')`), :176-186 (`declareWinner`) e :195-201 (`delete`) — nenhum usa `.select()` nem contagem, e PostgREST não dá erro em 0 linhas. Policies conferidas no banco: `agent_experiments_member_update` e `_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, com `user_id` sempre NULL nas linhas criadas pelo front. Rebaixo para baixo: depende de membro não-admin (o único humano da conta é admin), o fluxo está travado antes pelo achado do `workspace_id`, e a tabela tem 0 linhas no banco oficial.

### Métricas do experimento A/B são sempre zero: nenhum caminho do produto grava runs

`src/components/agent-builder/modules/ExperimentsModule.tsx:228`

**Defeito.** Todo o painel de comparação (distribuição de tráfego, runs, latência média, custo médio, score médio) é calculado a partir de `agent_experiment_runs`, e o único gravador — `useLogRun` — não tem nenhum chamador no repositório. Os números zerados são apresentados como medição, não como 'sem dados', e o botão 'Declarar vencedor' (que exige `stats.runs > 0`) nunca aparece, o que trava o fluxo até o fim.

**O que o usuário vê.** Tela AgentBuilder, aba Experimentos A/B. O usuário cria o experimento, clica 'Iniciar', usa o agente normalmente e volta ao painel: 'Distribuição de execuções — 0 runs totais', 'Latência 0ms', 'Custo méd. $0.0000' nos dois lados, barra 50/50. Ele conclui que as variantes empataram, quando na verdade nada foi medido.

**Evidência.** ExperimentsModule.tsx:167-170 `const statsA = computeVariantStats(runs, 'a'); ... const totalRuns = statsA.runs + statsB.runs;` · :228 `<span>{totalRuns} runs totais</span>` · :320-323 (cards Runs/Latência/Custo/Score) · :339 `{!experiment.winner && experiment.status !== 'draft' && stats.runs > 0 && (` · outro lado: src/hooks/useAgentExperiments.ts:207 `export function useLogRun()` sem nenhum chamador (`grep -rn "useLogRun" src/` só casa a própria definição); `select count(*) from public.agent_experiment_runs` não é alimentado por nenhum caminho do front

**Correção.** Ou ligar `useLogRun` ao executor do agente quando há experimento ativo, ou marcar o painel como 'sem execuções registradas' em vez de exibir zeros como média.

**Refutador.** Confirmei o fato central: `grep -rn 'useLogRun' src/` devolve só a definição (useAgentExperiments.ts:207) — zero chamadores; `agent_experiment_runs` só aparece na leitura (:71-79) e nesse insert órfão (:212). As linhas da tela conferem: ExperimentsModule.tsx:167-169 (statsA/statsB/totalRuns), :228 `{totalRuns} runs totais`, :320-323 (cards com `${stats.avgLatency}ms` e `$${stats.avgCost.toFixed(4)}`) e :339 `stats.runs > 0 &&` barrando 'Declarar vencedor'. `select count(*) from public.agent_experiment_runs` = 0. Rebaixo para baixo: é consequência de segunda ordem — o painel de detalhe só renderiza com `selected` (ExperimentsModule.tsx:140), ou seja, com um experimento existente, e criar experimento está travado pelo achado do `workspace_id`; a tabela `agent_experiments` tem 0 linhas.

### Insert de experimento sem user_id é barrado pela RLS para membro não-admin

`src/components/agent-builder/modules/ExperimentsModule.tsx:405`

**Defeito.** `useCreateExperiment` grava `created_by`, mas a policy de INSERT de `public.agent_experiments` exige `workspace_id` do usuário E (`user_id = auth.uid()` OU `is_workspace_admin(...)`). A coluna `user_id` não é preenchida pelo front, não tem default e não há trigger BEFORE INSERT que a preencha (o único trigger da tabela é `trg_agent_experiments_updated_at`, BEFORE UPDATE). Para quem não é admin do workspace o insert falha sempre, com erro de violação de RLS.

**O que o usuário vê.** Tela AgentBuilder, aba Experimentos A/B. Um membro comum do workspace (não-admin) clica 'Criar experimento' e recebe toast de erro de RLS; nenhum experimento é criado, em nenhuma tentativa. Como efeito colateral, todo experimento criado por admin nasce com `user_id` NULL — o que alimenta o próximo achado (updates/deletes silenciosamente barrados).

**Evidência.** ExperimentsModule.tsx:405-413 `await create.mutateAsync({ agent_id, workspace_id, name, description, traffic_split, variant_a_config, variant_b_config })` · src/hooks/useAgentExperiments.ts:118-122 `.insert({ ...input, created_by: userId, status: 'draft' })` (sem `user_id`) · outro lado (banco qdlnzopxrlsoljcrcmzv, pg_policies): `agent_experiments_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema.columns: `agent_experiments.user_id` default NULL, nullable YES; pg_trigger: só `trg_agent_experiments_updated_at` BEFORE UPDATE

**Correção.** Incluir `user_id: userId` no insert de `useCreateExperiment` (e no de `useLogRun`, que tem a mesma policy em `agent_experiment_runs`).

**Refutador.** Confirmei no banco oficial: pg_policies `agent_experiments_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; information_schema: `agent_experiments.user_id` nullable YES, default NULL; pg_trigger: o único trigger é `trg_agent_experiments_updated_at` BEFORE UPDATE (nenhum BEFORE INSERT). useAgentExperiments.ts:118-122 grava só `created_by`. Então, sim, para não-admin o insert falha sempre. Rebaixo para baixo por dois motivos que conferi: (a) o caminho é inalcançável antes do achado do `workspace_id` (ExperimentsModule.tsx:391 aborta antes de chegar ao insert em toda sessão que abre agente salvo); (b) `select count(*) from public.agent_experiments` = 0, e AGENTS.md registra que a conta tem um único humano, que é admin do workspace — para quem usa o produto hoje o insert passa.

### Filtros 'Bloqueado' e 'Timeout' do histórico de traces nunca retornam nada

`src/components/agent-builder/modules/ObservabilityModule.tsx:169`

**Defeito.** Os botões de filtro oferecem 'blocked' e 'timeout', mas o mapper que produz os traces só emite 'success', 'error', 'running' ou 'unknown'. Os dois filtros sempre devolvem lista vazia.

**O que o usuário vê.** Agent Builder → Traces & Observabilidade → clica em 'Bloqueado' ou 'Timeout': histórico fica vazio ('0 traces') em qualquer cenário, mesmo com execuções bloqueadas por guardrail.

**Evidência.** ObservabilityModule.tsx:169 `{['all', 'success', 'error', 'blocked', 'timeout'].map((s) => (` com filtro em :80-81 `traces.filter((t) => t.status === statusFilter)`; src/lib/tracing/traceEventMapper.ts:15 `export type MappedTraceStatus = 'success' | 'error' | 'running' | 'unknown';` e :64-75 `traduzirStatus` (default → 'unknown').

**Correção.** Deixar os filtros iguais aos status que o mapper produz (incluindo 'unknown'), ou mapear guardrail/timeout no traceEventMapper.

**Refutador.** Confirmado: ObservabilityModule.tsx:169 oferece ['all','success','error','blocked','timeout'] e o filtro em :80-81 compara t.status; traceEventMapper.ts:15 declara MappedTraceStatus = 'success' | 'error' | 'running' | 'unknown' e :64-75 traduzirStatus mapeia só 'ok'/'error'/'running', tudo o mais cai em 'unknown'. Logo 'blocked' e 'timeout' casam zero linhas em qualquer cenário (e 'running'/'unknown', que o mapper produz, não têm botão). Baixo e hoje latente: trace_events tem 0 linhas.

### Erro na consulta dos testes A/B é descartado e vira 'nenhum teste'

`src/components/agent-builder/modules/ObservabilityModule.tsx:398`

**Defeito.** O queryFn desestrutura só `data` e ignora `error`, então nunca lança: o `error` do useQuery fica sempre undefined e o `QueryErrorState` ligado logo abaixo é código morto. Falha de RLS/rede devolve `data = null` → `[]`.

**O que o usuário vê.** Agent Builder → Traces & Observabilidade com A/B ligado: se a leitura de prompt_ab_tests for recusada, o painel simplesmente não lista nada, como se não houvesse teste configurado — e o botão de recarregar não muda nada.

**Evidência.** ObservabilityModule.tsx:398-402 `const { data } = await fromTable('prompt_ab_tests').select('*').eq('agent_id', agentId).order(...); return data ?? [];` vs. :514-515 `{erroConsulta ? (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)`.

**Correção.** `const { data, error } = ...; if (error) throw error;` no queryFn.

**Refutador.** Código confere: ObservabilityModule.tsx:398-402 desestrutura só `data`, retorna `data ?? []` e nunca lança, então o `error` de useQuery (:394) fica sempre undefined e o ramo QueryErrorState de :514-515 é inalcançável. Baixei para baixo porque a causa citada está parcialmente errada: recusa de RLS no SELECT não gera erro no PostgREST, devolve lista vazia — só falha de rede ou 4xx/5xx acionaria o ramo morto. Efeito real restante: falha de rede aparece como 'nenhum teste configurado', sem botão de recarregar.

### Blueprint vindo do banco com category NULL derruba o modal de detalhe

`src/components/agents/CreateAgentWizard.tsx:570`

**Defeito.** `viewingTemplate?.category.toLowerCase()` tem optional chaining só no objeto. O tipo `AgentTemplate` declara `category: string` (não-nulo), mas `agent_templates.category` é `string | null` no banco e `enrichTemplate` só espalha a linha sem preencher default — asserção de tipo sobre dado não validado.

**O que o usuário vê.** Tela: Agentes > Criação de Agente > Blueprints. Basta uma linha pública de `agent_templates` sem categoria para que o clique no card abra o modal e quebre a árvore React (tela branca/ErrorBoundary) no bloco 'Recomendações de Uso'.

**Evidência.** CreateAgentWizard.tsx:570 `Ideal para fluxos de {viewingTemplate?.category.toLowerCase()} com alto volume.` · :110 `setAgentTemplates(data.map((row) => enrichTemplate(row as unknown as AgentTemplateRaw)))` · src/data/agentTemplates.ts:37-47 `enrichTemplate` não trata `category` · src/integrations/supabase/types.ts (agent_templates.Row) `category: string | null`

**Correção.** `viewingTemplate?.category?.toLowerCase() ?? 'uso geral'` e tipar `category` como opcional em `AgentTemplateRaw`.

**Refutador.** O descasamento de contrato é real: CreateAgentWizard.tsx:570 `Ideal para fluxos de {viewingTemplate?.category.toLowerCase()}` (optional chaining só no objeto), src/data/agentTemplates.ts:10-15 declara `category: string` e :37-47 `enrichTemplate` só espalha a linha, enquanto types.ts (agent_templates.Row) traz `category: string | null`. Mas o gatilho não existe hoje nem é alcançável pela UI: em produção `agent_templates` tem 32 linhas e `count(*) where is_public and category is null` = 0, e nenhum caminho do app insere em `agent_templates` (único uso é o SELECT de CreateAgentWizard.tsx:101-105) — só um INSERT manual criaria a linha. Por isso baixo, não medio.

### Restauração de vínculo mostra toast verde sem checar se a RLS gravou alguma linha

`src/components/agents/RecentCurationsPanel.tsx:254`

**Defeito.** `restoreTemplateSkillLink` e `bulkRestoreAllRemovals` fazem UPDATE sem `.select()` e sem contagem; o service devolve a quantidade de ids ENVIADOS como se fossem linhas restauradas. A policy de UPDATE de `template_skill_links` exige `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`; a coluna `user_id` não tem default nem trigger que a preencha (o trigger `template_skill_links_set_actor` só preenche created_by/updated_by), então a RLS filtra a linha, o PostgREST devolve 0 linhas SEM erro e a função retorna sucesso.

**O que o usuário vê.** Tela 'Curadoria recente' (RecentCurationsPanel, galeria de agentes/skills). O curador clica 'Desfazer' numa remoção ou 'Restaurar todas (N)': aparece 'Vínculo restaurado — A skill voltou a ser recomendada' / 'Remoções desfeitas — N vínculo(s) voltaram a ser recomendados', o feed é invalidado, recarrega e as mesmas linhas continuam riscadas como removidas. Nenhum erro é mostrado e o item não some da lista de remoções.

**Evidência.** RecentCurationsPanel.tsx:196-199 `onSuccess: () => { toast({ title: 'Vínculo restaurado', ... }) }`; RecentCurationsPanel.tsx:261-264 `toast({ title: 'Remoções desfeitas', description: `${restored} vínculo(s) voltaram a ser recomendados.` })`. Outro lado — src/services/templateSkillLinkService.ts:318-332: `const { error } = await supabaseExternal.from('template_skill_links').update({ deleted_at: null, deleted_by: null }).eq('template_id', templateId).in('skill_id', ids).not('deleted_at','is',null); if (error) {...throw...} return ids.length;` (nunca lê `count`/`data`); templateSkillLinkService.ts:559 `restored += await bulkRestoreTemplateSkillLinks(...)`. Banco (MCP FATOR X V2): policy `template_skill_links_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `information_schema.columns`: `template_skill_links.user_id` default NULL; `pg_get_functiondef(template_skill_links_set_actor)` só atribui created_by/updated_by/deleted_by.

**Correção.** No service, usar `.select('template_id, skill_id')` (ou `{ count: 'exact' }`) no UPDATE e devolver a quantidade real de linhas afetadas; a UI só emite toast de sucesso quando esse número for > 0, e trata 0 como falha de permissão (mesma classificação de `classifyRestoreFailure`).

**Refutador.** Código confere: templateSkillLinkService.ts:320 `.update({ deleted_at: null, deleted_by: null })` sem `.select()`/`count`, e :334 `return ids.length` (o próprio JSDoc :329 diz 'ids efetivamente ENVIADOS'); RecentCurationsPanel.tsx:261-264 traduz esse número para 'Remoções desfeitas — N vínculo(s) voltaram a ser recomendados'. Policy confirmada por mim no banco: `template_skill_links_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; `user_id` default NULL e `template_skill_links_set_actor` (pg_get_functiondef) só mexe em created_by/updated_by/deleted_by. MAS o mecanismo descrito está errado em parte: para a linha aparecer no feed ela precisa passar antes pelo SELECT (`workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid()`); se passa por `user_id = auth.uid()`, o UPDATE também passa. O zero-silencioso só acontece para quem vê a linha pelo workspace sem ser admin dele (1 membro não-admin de 12 em `workspace_members`) ou em corrida (já restaurada). Além disso `template_skill_links` tem 0 linhas hoje e insert manual é impossível (achado 8), então nada disso é observável em produção agora. Defeito real de 'sucesso sem conferir resultado', mas não crítico.

### Restaurar versão de agente: sucesso falso quando a RLS bloqueia o update

`src/components/agents/VersionDiffDialog.tsx:144`

**Defeito.** handleRestore faz `.from('agents').update({...}).eq('id', agentId)` sem `.select()`. A policy de UPDATE em agents só permite `user_id = auth.uid()`, mas a de SELECT deixa qualquer membro do workspace abrir agente marcado como template de outro dono. Nesse caso o update casa 0 linhas, não há erro, e o diálogo declara restauração concluída.

**O que o usuário vê.** Membro do workspace abre um agente template criado por outra pessoa, usa "Comparar versões" e clica "Restaurar v3". Toast verde "Restaurado para v3", diálogo fecha, as queries são invalidadas — e o agente recarrega com o modelo/persona/missão antigos, sem nenhuma mensagem de erro.

**Evidência.** src/components/agents/VersionDiffDialog.tsx:144-158 `const { error } = await supabaseExternal.from('agents').update({ model, persona, mission, config }).eq('id', agentId); if (error) throw error; toast.success(`Restaurado para v${version.version}`)`. Banco (MCP): policy "Users can update own agents" USING `(user_id = ( SELECT auth.uid()))`; policy "Authenticated users can view templates" USING `((user_id = auth.uid()) OR ((is_template = true) AND (workspace_id IN (SELECT wm.workspace_id FROM workspace_members wm WHERE wm.user_id = auth.uid()))))`.

**Correção.** Acrescentar `.select('id')` ao update e lançar erro quando o retorno vier vazio ("você não tem permissão para alterar este agente").

**Refutador.** Código e policies batem: src/components/agents/VersionDiffDialog.tsx:143-153 `.from('agents').update({ model, persona, mission, config }).eq('id', agentId); if (error) throw error;` seguido de `toast.success(...)` em :154 — sem `.select()`. MCP: policy "Users can update own agents" USING `(user_id = (SELECT auth.uid()))`; "Authenticated users can view templates" USING `((user_id = auth.uid()) OR ((is_template = true) AND (workspace_id IN (SELECT wm.workspace_id FROM workspace_members wm WHERE wm.user_id = auth.uid()))))`; `agent_versions_member_select` libera por workspace. Derrubo a gravidade: o cenário descrito (membro abre template de outro dono) não é alcançável hoje — `select count(*) from agents` devolveu 1 linha, 1 user_id distinto e 0 com is_template, e o repo é conta de um único humano (AGENTS.md). Achado colateral que o relator não viu, no mesmo trecho: o diálogo invalida `['agent-versions', agentId]` (:158) enquanto a página usa `['agent_versions', agentId]` (src/pages/AgentDetailPage.tsx:349) — a lista de versões não recarrega após restaurar.

### Teto de 500 traces somado e apresentado como o total do dia

`src/components/agents/detail/DayDrillDownDrawer.tsx:136`

**Defeito.** A consulta tem `.limit(500)` e todas as somas (`totalCost`, `errorCount`, `traceCount`) saem do recorte. A tela usa `data.totals.totalCost` como denominador do percentual por modelo e mostra `data.totals.errorCount` como 'N erros' do dia, sem indicar truncamento.

**O que o usuário vê.** Tela: detalhe do agente > Métricas > drawer do dia, num agente com mais de 500 execuções no dia. O header mostra o custo real do dia (vindo do pai) e os percentuais por modelo somam 100% de um subconjunto — números que não fecham entre si; e o selo 'N erros' subdeclara as falhas do dia.

**Evidência.** DayDrillDownDrawer.tsx:136-138 `const totalPct = data.totals.totalCost > 0 ? (m.costUsd / data.totals.totalCost) * 100 : 0;` · :210-213 `data.totals.errorCount > 0 ... {data.totals.errorCount} erro(s)` · src/services/agentDayDetailsService.ts:83 `.limit(500)` · :143 `traceCount: traces.length`

**Correção.** Devolver `truncated: data.length === 500` (ou um `count: 'exact'` em paralelo) e rotular as seções como 'amostra das últimas 500 execuções'.

**Refutador.** Trechos conferem: agentDayDetailsService.ts:83 `.limit(500)`, :143 `traceCount: traces.length` e totais acumulados só sobre o recorte; DayDrillDownDrawer.tsx:136-138 usa `data.totals.totalCost` como denominador e :210-212 mostra `{data.totals.errorCount} erro(s)` sem marca de truncamento, ao lado do header que vem da agregação `agent_usage`. Mas o cenário exige mais de 500 execuções do mesmo agente no mesmo dia e `agent_traces` tem 0 linhas em produção — defeito real, impacto hoje nulo; por isso baixo, não medio.

### Botão 'Fixar' da ordem dos destaques não fixa nada

`src/components/agents/detail/RestoreDiffPreview.tsx:406`

**Defeito.** O estado highlightPinned é persistido em localStorage e troca o rótulo para 'Fixado' com a promessa 'Ordem fixada', mas não entra no useMemo que ordena os marcadores (as dependências são filteredChanges, diff.toolsRemoved e highlightSort). Com o pin ativo, a ordem continua mudando ao alternar Impacto/Tipo ou ao mexer no filtro de risco.

**O que o usuário vê.** No diálogo de restauração de versão de agente, o usuário clica em 'Fixar' para travar a ordem dos chips de destaque e comparar várias versões na mesma sequência visual; ao mudar o filtro de risco os chips se reordenam assim mesmo, e o controle não faz diferença alguma.

**Evidência.** RestoreDiffPreview.tsx:235-244 `if (highlightSort === 'type') { return markers.sort(...) } return markers.sort((a, b) => b.impact - a.impact); }, [filteredChanges, diff.toolsRemoved, highlightSort]);` (highlightPinned ausente) · :406-421 botão com `aria-pressed={highlightPinned}` e title 'Ordem fixada — preferência salva entre sessões'.

**Correção.** Ou usar highlightPinned na ordenação (congelando a ordem calculada no momento do pin), ou remover o botão.

**Refutador.** Greppei todos os usos e li os trechos: RestoreDiffPreview.tsx:172 declara `highlightPinned`, :179-180 só persiste em localStorage, e :410/414/415/419 só trocam cor, aria-pressed e rótulo ('Fixado' / title 'Ordem fixada — preferência salva entre sessões'). O useMemo que ordena os marcadores (:232-244) ramifica apenas em `highlightSort` e tem deps `[filteredChanges, diff.toolsRemoved, highlightSort]` — `highlightPinned` não entra nem no corpo nem nas deps, e os botões Impacto/Tipo (:390-404) continuam clicáveis com o pin ligado. Logo o controle é inerte: com 'Fixado' ativo a ordem ainda muda ao trocar de modo ou ao mexer no filtro de risco. Ressalva de escopo: é controle de UI inerte, não defeito de camada de dados; por isso baixo.

### Resumo de rollback quebra a tabela markdown quando o valor de um campo contém `|`

`src/components/agents/detail/RestoreSummaryShare.tsx:114`

**Defeito.** `trunc()` normaliza espaços mas não escapa o pipe. Os valores de 'Antes'/'Depois' vêm de campos livres (system prompt, parâmetros, lista de tools) e são interpolados cru em `| ... | ... |`, então qualquer `|` no conteúdo cria colunas extras na linha.

**O que o usuário vê.** Prompt do agente contém um separador (ex.: 'Responda no formato: campo | valor'). O usuário clica 'Copiar resumo' e cola no Notion/GitHub antes de confirmar o rollback: a linha daquele campo aparece desalinhada, com o texto espalhado em colunas extras, e o par antes/depois fica ilegível justamente na mudança que ele precisava revisar. Tela: diálogo de restauração de versão do agente (src/components/agents/detail/, consumidor de RestoreSummaryShare).

**Evidência.** src/components/agents/detail/RestoreSummaryShare.tsx:106-116 `lines.push('| Campo | Antes | Depois |'); ... lines.push(\`| ${KIND_LABEL[c.kind]} **${c.label}** | ${trunc(c.before)} | ${trunc(c.after)} |\`)`; `trunc` em :41-46 só faz `s.replace(/\s+/g, ' ')` e corta em 80 chars — nenhum escape de `|`.

**Correção.** Escapar o pipe em `trunc` (`oneLine.replace(/\|/g, '\\|')`) antes de montar a linha da tabela.

**Refutador.** Código confere nas linhas citadas: src/components/agents/detail/RestoreSummaryShare.tsx:41-46 `trunc` só faz `s.replace(/\s+/g, ' ').trim()` e corta em 80 chars, sem escapar pipe; :106-107 empurram o cabeçalho `| Campo | Antes | Depois |` e :114 interpola cru `| ${KIND_LABEL[c.kind]} **${c.label}** | ${trunc(c.before)} | ${trunc(c.after)} |`. Consumidor existe e é alcançável: src/pages/AgentDetailPage.tsx:42,707 monta `<RestoreSummaryShare .../>`, e os valores de antes/depois vêm de campo livre (prompt/parâmetros). Mantenho em baixo e no limite do escopo: o efeito é só formatação do markdown copiado (colunas a mais numa linha) — nada de número errado, gravação falha ou dado perdido; o texto do par antes/depois continua legível no painel da própria tela.

### 'Corrigir tudo' do painel de rollback tambem aplica correcao de avisos e some quando ha 1 erro

`src/components/agents/detail/RestoreValidationPanel.tsx:83`

**Defeito.** O botao itera `issues` (erros + avisos) aplicando `quickFixes[0]` de cada um, embora exista para desbloquear os erros; e a condicao de exibicao e `errors.length > 1`, entao com exatamente 1 erro corrigivel o botao nao aparece.

**O que o usuário vê.** Tela de detalhe do agente (src/pages/AgentDetailPage.tsx), dialogo de rollback: o usuario clica 'Corrigir tudo' para destravar 2 erros e o clique tambem desmarca grupos que eram apenas aviso (ex.: 'uncheck-prompt'), reduzindo em silencio o escopo do rollback que ele mesmo tinha escolhido; com 1 unico erro, nao ha botao.

**Evidência.** RestoreValidationPanel.tsx:75 `{errors.length > 1 && issues.some(i => i.quickFixes && i.quickFixes.length > 0) && (` e :83-87 `issues.forEach(i => { if (i.quickFixes && i.quickFixes.length > 0) { onApplyFix?.(i.quickFixes[0]); } });`

**Correção.** Iterar so `errors` e trocar a condicao para `errors.length >= 1`.

**Refutador.** As duas afirmacoes batem com o arquivo: RestoreValidationPanel.tsx:75 `{errors.length > 1 && issues.some(...)}` (com exatamente 1 erro corrigivel o botao nao aparece) e :83-87 `issues.forEach(i => { if (i.quickFixes?.length) onApplyFix?.(i.quickFixes[0]) })` — itera issues, nao errors. E conferi que avisos realmente carregam quickFix de desmarcar grupo: restoreValidation.ts:286-292 ('prompt-too-short', severity warning, quickFix `uncheck-prompt`) e :471-479 ('cross-provider', warning, `uncheck-model`); AgentDetailPage.tsx:628-641 mapeia esses kinds para setCopyPrompt(false)/setCopyModel(false), ou seja, reduz mesmo o escopo escolhido. Mantenho baixo.

### Faixa de tendência ordena insights comparando pontos percentuais com variação relativa

`src/components/agents/detail/TrendInsightsBanner.tsx:24`

**Defeito.** A ordenação usa `Math.abs(cmp.deltaPct)` para escolher os 3 insights mais relevantes, mas `deltaPct` não tem unidade única: para taxa de sucesso é em pontos percentuais (`deltaUnit: 'pp'`, por decisão explícita de `compareSuccessRateWindows`) e para latência/custo/volume é variação relativa em %. Grandezas de escalas diferentes são comparadas como se fossem a mesma.

**O que o usuário vê.** Tela: detalhe do agente → faixa "Tendência: últimos 7 dias vs 7 dias anteriores". Uma queda de 4pp na taxa de sucesso (de 99% para 95%, incidente real) fica atrás de uma variação de 15% no volume de requisições e pode ser cortada pelo `.slice(0, 3)`, sumindo da faixa.

**Evidência.** src/components/agents/detail/TrendInsightsBanner.tsx:23-28 `.sort((a, b) => { const diff = Math.abs(b.cmp.deltaPct) - Math.abs(a.cmp.deltaPct); if (Math.abs(diff) > 0.5) return diff; return a.priority - b.priority; }).slice(0, 3)`. Unidades divergentes: src/components/agents/detail/agentMetricsHelpers.ts:229 `const deltaPct = hasPrev ? deltaAbs : 0; // mostramos pp, não % relativo` + :240 `deltaUnit: 'pp',` versus :182 `const deltaPct = hasPrev ? (deltaAbs / previous) * 100 : 0;`. Entradas misturadas: src/components/agents/detail/AgentRichMetrics.tsx:99-103.

**Correção.** Normalizar antes de ordenar (ex.: converter tudo para variação relativa, ou pontuar por severidade/priority em vez de magnitude crua).

**Refutador.** TrendInsightsBanner.tsx:23-28 ordena por `Math.abs(cmp.deltaPct)` e corta em `.slice(0, 3)`; as unidades divergem mesmo: agentMetricsHelpers.ts:229 + :240 (`deltaPct = deltaAbs` em pp, `deltaUnit: 'pp'`) contra :182 (`(deltaAbs / previous) * 100`, relativo). Entradas misturadas em AgentRichMetrics.tsx:99-103. Mantenho baixo e observo que está inerte hoje: `agent_usage` = 0 (MCP) → `hasPrev` false → a faixa nem renderiza (TrendInsightsBanner.tsx:18-19).

### Texto da tendência imprime sinal dobrado: "caiu -5.0%"

`src/components/agents/detail/TrendInsightsBanner.tsx:67`

**Defeito.** O verbo (`cresceu`/`caiu`) já carrega o sinal, e logo depois o valor é impresso com o sinal próprio — que é negativo justamente quando o verbo é "caiu". A frase sai com dupla negação e pode ser lida como o oposto do que aconteceu.

**O que o usuário vê.** Tela: detalhe do agente → faixa de tendência. Com o custo caindo 5%, a linha sai "↘ Custo caiu -5.0% ($1,20 → $1,14) — positivo". Quem lê "caiu -5%" entende redução de uma redução, ou seja, alta.

**Evidência.** src/components/agents/detail/TrendInsightsBanner.tsx:58 `const direction = cmp.trend === 'up' ? 'cresceu' : 'caiu';` e :67-68 `{arrow} {i.label} {direction} {cmp.deltaPct >= 0 ? '+' : ''}{cmp.deltaPct.toFixed(digits)}{unit}`.

**Correção.** Imprimir `Math.abs(cmp.deltaPct)` junto do verbo, deixando o sinal só para os lugares onde o verbo não aparece (como os `MetricCard`, que já usam `+`/`-` sem verbo).

**Refutador.** TrendInsightsBanner.tsx:58 (`direction = cmp.trend === 'up' ? 'cresceu' : 'caiu'`) e :67-68 (`{direction} {cmp.deltaPct >= 0 ? '+' : ''}{cmp.deltaPct.toFixed(digits)}{unit}`) confirmam a dupla negação; `trend` só é 'down' quando `deltaPct < 0` (helpers:184). Os MetricCard usam sinal sem verbo (AgentRichMetrics.tsx:117/128/140), então o problema é só da faixa. Baixo e inerte hoje pelo mesmo motivo do item anterior (`agent_usage` = 0, faixa não renderiza).

### Drill-down de violações rotula o p99 como "máx."

`src/components/agents/detail/ViolationDrillDownDialog.tsx:242`

**Defeito.** O terceiro Stat do resumo exibe `stats.p99` sob o rótulo "máx.". p99 não é o máximo: com 100+ traces no bucket o pico real fica acima do valor mostrado, e o painel já tem um p95 ao lado, então o usuário lê a trinca como p50/p95/máximo.

**O que o usuário vê.** Usuário abre o drill-down de um bucket com outliers no detalhe do agente: o cartão diz "máx. 4200ms" enquanto o gráfico logo abaixo (série "Máx.") desenha um pico de 11000ms — dois números contraditórios na mesma tela.

**Evidência.** ViolationDrillDownDialog.tsx:242 `<Stat label="máx." value={`${stats.p99}ms`} />`; o valor vem de :153 `p99: lats.length ? Math.round(percentile(lats, 99)) : 0`, enquanto o gráfico usa `max: Math.max(...lats)` em :133.

**Correção.** Trocar o rótulo para "p99" ou passar `Math.max(...lats)` calculado no `stats`.

**Refutador.** Confirmado na linha exata: ViolationDrillDownDialog.tsx:242 '<Stat label="máx." value={`${stats.p99}ms`} />', com stats.p99 vindo de :153 'p99: Math.round(percentile(lats,99))', enquanto a série 'Máx.' do gráfico logo abaixo usa Math.max(...lats) (:133). O rótulo afirma máximo sobre um percentil, ao lado de um p95 — quem lê a trinca p50/p95/máx. subestima o pico. Ressalva de alcance: agent_traces=0 hoje, então a trinca sai 0ms até haver trace; o defeito é de rótulo, certo e barato de corrigir, mas latente.

### ETA de exaustão do error budget usa divisor fixo de 14 dias qualquer que seja a janela escolhida

`src/components/agents/detail/agentMetricsHelpers.ts:271`

**Defeito.** `computeBudgetBurn` calcula `burnRatePerDay = slo.errorRate / 14` com 14 cravado no código, mas recebe um SLO calculado sobre a janela que o usuário selecionou (1h, 6h, 24h, 7d ou 30d). O denominador não acompanha a janela: a mesma taxa de erro medida em 1 hora é tratada como se tivesse acumulado em 14 dias, e o resultado é publicado como previsão ("Em ritmo de exaustão em ~N dias").

**O que o usuário vê.** Tela: detalhe do agente → painel de SLO → cartão de error budget. O usuário troca a janela de avaliação para "1h" (seletor em `InteractiveSLOPanel.tsx:289`); o SLO é recalculado só com os traces da última hora (`filterTracesByWindow`), mas a ETA continua dividindo por 14 dias. Com 10% de erro em 1h e budget de 1%, a tela anuncia prazo de dias quando o budget já foi estourado dentro da própria hora observada.

**Evidência.** src/components/agents/detail/agentMetricsHelpers.ts:270-273 `// assume janela observada = ~14 dias; mês = 30 dias` / `const burnRatePerDay = slo.errorRate / 14;` / `const daysToExhaustion = burnRatePerDay > 0 ? Math.round(remainingBudget / burnRatePerDay) : null;`. Chamada: src/components/agents/detail/InteractiveSLOPanel.tsx:148-150 `computeBudgetBurn(effectiveSlo, targets.errorBudget)` com `effectiveSlo` vindo de `windowedTraces`. Exibição: InteractiveSLOPanel.tsx:429 `` `Em ritmo de exaustão em ~${burn.daysToExhaustion} dia...` ``.

**Correção.** Receber a duração observada em parâmetro (`windowMs`) e usar `errorRate / (windowMs / 86400000)` como taxa diária; sem janela conhecida, devolver `daysToExhaustion: null`.

**Refutador.** agentMetricsHelpers.ts:270-273 tem mesmo `burnRatePerDay = slo.errorRate / 14` com o comentário "assume janela observada = ~14 dias", e InteractiveSLOPanel.tsx:148-150 passa `effectiveSlo` vindo de `filterTracesByWindow` (:129-133), com seletor em :289-307 e exibição em :429. Defeito matemático real. Alto para baixo por dupla contingência: (a) `computeBudgetBurn` sai cedo com `totalTraces === 0` (:266-268) e `agent_traces` = 0 no banco, então hoje a tela diz "Sem dados suficientes para previsão"; (b) a janela default é 14d (:116), exatamente a premissa do código — só erra depois que o usuário troca a janela.

### Checagem 'prompt menciona ferramenta ausente' só roda quando o grupo Modelo está marcado

`src/components/agents/detail/restoreValidation.ts:435`

**Defeito.** O bloco 'Consistência Prompt vs Ferramentas' está aninhado dentro de `if (options.copyModel)` (aberto na linha 298 e fechado na 481), e não dentro do `if (options.copyPrompt)` do início. Quem restaura só o Prompt (ou Prompt + Ferramentas) sem marcar 'Modelo & parâmetros' nunca recebe o aviso.

**O que o usuário vê.** Usuário faz rollback marcando apenas 'Prompt' no painel de versões do agente; o prompt restaurado cita ferramentas que não estão habilitadas, o RestoreValidationPanel não mostra aviso nenhum e ele confirma o restore achando que está tudo compatível — o agente passa a chamar tools inexistentes.

**Evidência.** src/components/agents/detail/restoreValidation.ts:298 `if (options.copyModel) {` … :435 `if (options.copyPrompt) {` (bloco 'Consistência Prompt vs Ferramentas', id `prompt-tools-mismatch`) … :481 `}` fechando o copyModel; o bloco equivalente que cobre o caso com Ferramentas marcadas está em :502-526, dentro de `if (options.copyTools)`.

**Correção.** Mover o bloco 435-460 para fora do `if (options.copyModel)`, condicionado só a `options.copyPrompt`.

**Refutador.** Aninhamento conferido no arquivo: src/components/agents/detail/restoreValidation.ts:298 `if (options.copyModel) {`, o bloco 'Consistência Prompt vs Ferramentas' em :434-460 (`if (options.copyPrompt)`, id `prompt-tools-mismatch`) e o `}` de fechamento do copyModel em :481; o bloco de Tools começa só em :484. CORRIJO o escopo do achado: o caso 'Prompt + Ferramentas' É coberto por :502-526 (`tools-prompt-mismatch`, usa o prompt mesclado quando copyPrompt está marcado), então o único cenário sem aviso é 'só Prompt marcado, sem Modelo e sem Ferramentas' — mais estreito do que o título sugere. Baixo por isso.

### Filtro de execução lê só 300 traces e apresenta o recorte como total, com janela e duração truncadas

`src/components/agents/versioning/RunFilter.tsx:79`

**Defeito.** `useAgentRuns` lê no máximo 300 traces do agente (ordenados por created_at desc) e agrega sessões no cliente. Com isso: (a) o grupo é rotulado 'Todas (N)' quando N é apenas o que coube na janela; (b) `start_at`/`end_at` de uma run cujos eventos ficaram parcialmente fora do corte são o primeiro/último evento LIDO, não da run — a duração sai menor e o range aplicado à timeline (`fromIso = run.start_at`) corta o começo da execução; (c) 'Top mais lentas' ordena por essa duração truncada. Nada na UI indica o corte.

**O que o usuário vê.** Tela de versões/timeline do agente (aba com o seletor 'Execução'): num agente com muitos traces, o usuário abre a lista, vê 'Todas (12)' como se fossem todas as execuções, escolhe uma run antiga e a timeline abre uma janela que começa no meio da execução — os primeiros eventos (o que ele quer para root cause) não aparecem, e a duração mostrada é menor do que a real.

**Evidência.** RunFilter.tsx:73-79 `.from('agent_traces').select('session_id, created_at, event, level').eq('agent_id', agentId).not('session_id','is',null).order('created_at', { ascending: false }).limit(300)` · :121 `duration_ms: new Date(r.end_at).getTime() - new Date(r.start_at).getTime(),` · :226-231 `onApply({ mode: 'time', fromIso: run.start_at, toIso: run.end_at, ... }, run.session_id)` · :402-406 `heading={<span ...>Todas ({runs.length})</span>}` || outro lado: colunas conferidas em src/integrations/supabase/types.ts:1028-1045 (`agent_traces` tem session_id, created_at, event, level, agent_id — todas nullable)

**Correção.** Pedir ao banco a agregação por sessão (RPC com MIN/MAX/COUNT por session_id) em vez de agregar 300 linhas no cliente; enquanto isso, rotular o grupo como 'Últimas N (janela de 300 traces)' e marcar as runs cujo primeiro evento pode estar fora da janela.

**Refutador.** Linhas conferem: RunFilter.tsx:73-79 (`.order('created_at', {ascending:false}).limit(300)`), :105-111 (start_at/end_at = primeiro/último evento LIDO), :121 (duration a partir desses), :226-231 (`fromIso: run.start_at` aplicado à timeline), :405 (`Todas ({runs.length})`); colunas existem em types.ts (agent_traces.Row tem session_id, created_at, event, level, agent_id). Consumidor real: src/pages/AgentVersioningPage.tsx:536. Rebaixo de medio para baixo: o corte só distorce a(s) run(s) na borda da janela de 300 (as demais têm todos os eventos), o limite é um trade-off declarado no próprio cabeçalho do arquivo (:63-66) e o rótulo 'Todas (N)' é cosmético — o grupo só aparece quando há mais runs que os 5 do bloco 'Mais recentes' (:399).

### Badge "N versões" da linha do tempo mostra o teto da consulta, não o total de versões

`src/components/agents/versioning/VersionTimeline.tsx:78`

**Defeito.** O badge imprime `versions.length`, e `versions` vem de `getAgentVersions(id, 50)`, que aplica `.limit(limit)` sem `count: 'exact'`. Um agente com mais de 50 versões exibe '50 versões' como se fosse o total — recorte apresentado como contagem.

**O que o usuário vê.** Tela de versionamento do agente (`src/pages/AgentVersioningPage.tsx:584`), cartão 'Linha do tempo'. Um agente com 300 versões mostra o badge '50 versões'. O usuário acredita que o histórico tem 50 entradas e que a mais antiga visível é a primeira — e no detalhe do agente, que usa limite 20, o mesmo componente diria '20 versões'.

**Evidência.** src/components/agents/versioning/VersionTimeline.tsx:78 `<Badge variant="outline" className="text-meta">{versions.length} versões</Badge>`. Outro lado: src/services/agentsService.ts:403-409 `export async function getAgentVersions(agentId: string, limit = 20) { ... .eq('agent_id', agentId).order('version', { ascending: false }).limit(limit); }` — sem `count`. Chamadas: src/pages/AgentVersioningPage.tsx:164 `queryFn: () => getAgentVersions(id!, 50)` e src/pages/AgentDetailPage.tsx:350 `getAgentVersions(agentId, 20)`.

**Correção.** Pedir `select('*', { count: 'exact' })` em `getAgentVersions`, devolver o `count` junto e exibi-lo no badge (ex.: '50 de 300 versões').

**Refutador.** Confirmado como relatado. src/components/agents/versioning/VersionTimeline.tsx:78 `<Badge ...>{versions.length} versões</Badge>`; src/services/agentsService.ts:404-409 `getAgentVersions(agentId, limit = 20)` faz `.order('version', { ascending: false }).limit(limit)` sem `count: 'exact'`; chamadores src/pages/AgentVersioningPage.tsx:164 (limite 50, renderiza o componente em :584) e src/pages/AgentDetailPage.tsx:350 (limite 20). Mantenho baixo e acrescento que `agent_versions` tem 0 linhas em produção — precisa de >50 versões num agente para enganar alguém.

### Wizard rápido reabilita 'Criar agente' antes de terminar, permitindo criar o agente duas vezes

`src/components/agents/wizard/QuickCreateWizard.tsx:958`

**Defeito.** saveAgent() chama setSaving(false) logo após o insert em agents, mas ainda executa um trecho assíncrono longo (getSkillsByIds + bulkInstallSkills) antes do navigate('/agents') final. Nessa janela o diálogo de confirmação já foi fechado e o botão 'Criar agente' está habilitado (disabled={saving || blocked}), sem nenhum guard de idempotência: um segundo clique revalida, reabre o diálogo e executa outro insert, criando um agente duplicado.

**O que o usuário vê.** Na criação rápida, o usuário seleciona skills no passo 4 e confirma. O diálogo fecha, nada navega por alguns segundos (instalação das skills) e o botão volta a ficar clicável; ele clica de novo achando que não pegou e acaba com dois agentes idênticos em /agents, cada um consumindo slot de skills.

**Evidência.** src/components/agents/wizard/QuickCreateWizard.tsx:931-957 insert em `.from('agents')` · :958 `setSaving(false);` · :968-1019 bloco `if (insertedId && selectedSkillIds.length > 0) { ... await getSkillsByIds(...) ... await bulkInstallSkills(insertedId, idsParaInstalar) ... }` · :1053 `navigate('/agents');` · :1428 `disabled={saving || blocked}`

**Correção.** Mover o setSaving(false) para depois da instalação de skills (ou para um finally que só libera antes do navigate), mantendo o botão travado durante toda a operação.

**Refutador.** CONFIRMADO NO MECANISMO, GRAVIDADE REBAIXADA. src/components/agents/wizard/QuickCreateWizard.tsx:931-957 faz o insert em `agents`, :958 `setSaving(false);` e só depois vêm os awaits longos :968-1019 (`getSkillsByIds` em :971 e `bulkInstallSkills` em :1002), com o `navigate('/agents')` apenas em :1053; o botão primário é :1426-1438 `disabled={saving || blocked}`, sem nenhuma guarda de idempotência (não há flag de 'já criado' nem checagem do insertedId). Então a janela existe de fato e um segundo insert é possível. Rebaixo para baixo porque o achado omite um passo da UI: `requestCreate` (:904 `setConfirmOpen(true)`) só abre o diálogo; o insert vem do botão de confirmação (:1501 `onClick={() => saveAgent()}`), ou seja o duplicado exige clicar de novo E confirmar de novo no diálogo de resumo — não é o clique impaciente único que o cenário descreve. Além disso a janela só é longa quando há skills selecionadas (:968 `selectedSkillIds.length > 0`); sem skills, o trecho restante até o navigate é praticamente síncrono (logAudit em :1024 é `void`, sem await).

### Teste rápido do wizard roda sem as skills selecionadas quando a leitura falha

`src/components/agents/wizard/quickSteps/QuickAgentTestPanel.tsx:104`

**Defeito.** `resolveSkills` captura qualquer erro de `getSkillsByIds` (que faz `throw error` no PostgREST) e devolve `[]`. O teste segue com `skills: []`, o gateway responde `skills_injected_count: 0` e o selo "N skills injetadas" simplesmente não é renderizado — não há aviso de que as skills escolhidas ficaram de fora.

**O que o usuário vê.** Wizard de criação rápida de agente → "Bateria de testes" → "Executar teste". Com RLS/rede falhando em skill_registry, o painel mostra resposta, custo e latência como se fosse o agente com as skills escolhidas; o operador valida um prompt que não contém nenhuma skill e aprova o agente com base nisso.

**Evidência.** src/components/agents/wizard/quickSteps/QuickAgentTestPanel.tsx:104-119 `try { const rows = await getSkillsByIds(skillIds); ... } catch { return []; }` e :167-170 `skills_injected: typeof payload.skills_injected_count === 'number' ? payload.skills_injected_count : resolvedSkills.length`. Outro lado — src/services/skillsRegistryService.ts:72-78 (`if (error) throw error`) e supabase/functions/quick-agent-test/index.ts:100-102,185 (`countInjectedSkills(skills)` → `skills_injected_count`).

**Correção.** Distinguir "sem skills" de "não consegui ler as skills": exibir um aviso no painel quando a resolução falhar, antes de rodar ou junto do resultado.

**Refutador.** Linhas conferidas: QuickAgentTestPanel.tsx:104-119 `try { const rows = await getSkillsByIds(skillIds); ... } catch { return []; }` (com o comentário :101-103 declarando a falha suave de propósito) e :167-170 `skills_injected: typeof payload.skills_injected_count === 'number' ? ... : resolvedSkills.length`; o selo só renderiza em :332-338 `{result.skills_injected > 0 && ...}`, então 0 some da tela sem aviso. Outro lado: skillsRegistryService.ts:72-78 faz `if (error) throw error`. Rebaixei de medio para baixo: o 'não bloquear o teste' é decisão explícita no comentário (o defeito real é só a ausência de aviso, e o painel já tem `setError`/bloco de erro para isso), e o cenário exige falha de leitura de skill_registry — a tabela tem 72 linhas públicas e a leitura funciona hoje, então é degradado, não corrente.

### KPIs de batch jobs mostram 0 e 0,0% de sucesso quando a consulta falha

`src/components/automation/BatchProcessorPanel.tsx:30`

**Defeito.** `.catch(() => toast.error('Erro'))` engole a falha de `listBatchJobs`/`getBatchStats`; `stats` fica `null` e os quatro cards usam `?? 0`, exibindo 0 jobs, 0 itens e "0.0%" de taxa de sucesso como se fossem medição. A lista ainda cai no estado "Nenhum batch job executado." (mesma leitura de "não existe nada").

**O que o usuário vê.** Falha de RLS ou de rede na aba de automação (src/pages/AutomationCenterPage.tsx:132): o usuário vê um toast "Erro" genérico de 4 segundos e, depois dele, um painel que afirma 0 jobs e 0,0% de sucesso — indistinguível de um ambiente sem nenhum batch.

**Evidência.** src/components/automation/BatchProcessorPanel.tsx:24-32 `Promise.all([listBatchJobs(undefined, 50), getBatchStats()]).then(...).catch(() => toast.error('Erro')).finally(...)` e :38-49 `value: stats?.total_jobs ?? 0` / `value: \`${(stats?.success_rate ?? 0).toFixed(1)}%\``; :64-68 estado vazio "Nenhum batch job executado."

**Correção.** Guardar o erro e renderizar estado de falha (QueryErrorState) em vez de zeros; os cards só podem aparecer quando `stats` veio do banco.

**Refutador.** Conferido em src/components/automation/BatchProcessorPanel.tsx:24-32 (`.catch(() => toast.error('Erro'))`, sem estado de erro) e :38-49 (`stats?.total_jobs ?? 0`, `${(stats?.success_rate ?? 0).toFixed(1)}%`), com estado vazio em :64-68. Consumidor existe (src/pages/AutomationCenterPage.tsx:132, lazy em :58-60). Rebaixado de medio para baixo: o próprio componente dispara toast.error na falha, então o usuário recebe sinal de erro; o resíduo é só o painel continuar exibindo zeros depois que o toast some — e os quatro cards já renderizam zeros durante o loading normal (ficam fora do ramo `loading`).

### Falha de consulta do histórico vira KPI zerado e 'Nenhuma execução registrada'

`src/components/automation/ExecutionHistoryPanel.tsx:48`

**Defeito.** O `.catch(() => toast.error('Erro'))` engole qualquer falha (RLS, rede, 400 do PostgREST) e deixa `executions` em `[]`, `total` em 0 e `stats` em `null`; os cards aplicam `?? 0`. A tela então afirma 'Nenhuma execução registrada', 'Total (24h) 0', 'Taxa Sucesso 0.0%' e 'Custo R$ 0,00' — zero de falha indistinguível de zero medido. Não há estado de erro nem botão de recarregar (o repo tem `QueryErrorState` para isso, usado p.ex. em RestorePresetMenu.tsx:233).

**O que o usuário vê.** Tela Centro de Automação, aba de histórico. Com a sessão expirada ou a consulta barrada, o usuário vê um toast 'Erro' de 4 segundos e depois um dashboard que diz que nada rodou nas últimas 24h e que o custo foi R$ 0,00.

**Evidência.** ExecutionHistoryPanel.tsx:41-49 `.catch(() => toast.error('Erro')).finally(() => setLoading(false))` · :56-67 `value: stats?.total ?? 0` / `${(stats?.success_rate ?? 0).toFixed(1)}%` / `R$ ${(stats?.total_cost_brl ?? 0).toFixed(2)}` · :96-101 `executions.length === 0 ? ... <p>Nenhuma execução registrada.</p>`

**Correção.** Guardar o erro em estado e renderizar `QueryErrorState` com retry, em vez de cair no estado vazio.

**Refutador.** Código confere na íntegra: ExecutionHistoryPanel.tsx:41-49 (`.catch(() => toast.error('Erro'))`, sem estado de erro), :56-67 (`stats?.total ?? 0`, `(stats?.success_rate ?? 0).toFixed(1)%`, `R$ ${(stats?.total_cost_brl ?? 0).toFixed(2)}`) e :96-101 ('Nenhuma execução registrada.'). A tela é consumida (src/pages/AutomationCenterPage.tsx:38-40,120). Rebaixo para baixo: (a) existe sinal de falha — o toast dispara; (b) `select count(*) from public.execution_history` = 0 e nada no produto grava na tabela (nenhum chamador de `startExecution`, nenhuma edge), então 'zero de falha' e 'zero medido' coincidem para todo usuário hoje, e o estado vazio permanente já está documentado em docs/auditoria-estado-2026-08/06-componentes-a.md:62.

### Agente em produção aparece como "offline" no chat: o status checado não existe no vocabulário

`src/components/chat/ChatHeader.tsx:33`

**Defeito.** `online` só é verdadeiro para status 'active' ou 'published', mas o ciclo de vida do agente neste repo é draft|configured|testing|staging|review|production|monitoring|deprecated|archived, e a promoção grava exatamente `status: 'production'`. Nenhum caminho do código grava 'active' ou 'published' em `agents.status`, então o ponto verde e o rótulo "● online" são inalcançáveis.

**O que o usuário vê.** Usuário promove o agente para produção (canário 100%) e abre o chat com ele: o cabeçalho mostra "offline" e sem o indicador verde, como se o agente estivesse fora do ar. A mesma regra duplicada na lista lateral (AgentListPane) faz todos os agentes aparecerem offline.

**Evidência.** src/components/chat/ChatHeader.tsx:33 `const online = (agent.status ?? '').toLowerCase() === 'active' || (agent.status ?? '').toLowerCase() === 'published';` (duplicado em src/components/chat/AgentListPane.tsx:129); vocabulário em src/types/agentTypes.ts:2-4 `export type AgentLifecycleStage = 'draft' | 'configured' | 'testing' | 'staging' | 'review' | 'production' | 'monitoring' | 'deprecated' | 'archived';`; escrita real em src/services/canaryService.ts:239-242 `.from('agents').update({ version, status: 'production', ... })`; banco (MCP FATOR X V2): `agents.status` sem CHECK, valor presente hoje = 'draft'.

**Correção.** Trocar a condição pelos estágios que significam no ar (`production`, e se for o caso `monitoring`/`staging`), em um helper único usado por ChatHeader e AgentListPane.

**Refutador.** Confirmado: src/components/chat/ChatHeader.tsx:33 e src/components/chat/AgentListPane.tsx:129 só aceitam 'active'/'published'; o vocabulário é src/types/agentTypes.ts:2-4 e a promoção grava 'production' (src/services/canaryService.ts:239-242). Nenhuma escrita em agents.status usa 'active'/'published' — grep em src/services e supabase/functions só devolve 'archived' (agentsService.ts:457), 'production' (canaryService.ts:242) e 'paused' (incident-orchestrator/index.ts:116); no banco, o único agente está com status 'draft'. Logo o ponto verde e o "● online" (ChatHeader.tsx:50,61) são inalcançáveis. Derrubo a gravidade de médio para baixo: é indicador decorativo ao lado do nome, não bloqueia ação nem apresenta métrica errada.

### Rodapé do baseline apresenta o teto de 200 linhas como total de janelas

`src/components/cost/CostBaselinePanel.tsx:142`

**Defeito.** A consulta pede `limit: 200` e a tela renderiza `rows.slice(0, 50)` informando 'Mostrando 50 de {rows.length} janelas' — `rows.length` é o recorte, não o total da tabela. Como o baseline tem uma janela por hora × dia-da-semana por escopo (168 por workspace + 168 por agente), 200 é estourado com poucos agentes, e o rodapé passa a mentir um número fixo ('50 de 200'). Pior: com escopo 'Todos', a ordenação é por `computed_at`, que é o mesmo `now()` para todas as linhas do lote, então as 200 escolhidas são um recorte arbitrário.

**O que o usuário vê.** Tela Anomalias de Custo (src/pages/CostAnomaliesPage.tsx), card 'Baseline do detector'. Depois de 'Recalcular', o usuário vê 'Mostrando 50 de 200 janelas' num workspace que tem milhares, e as 50 exibidas não são as mais relevantes nem as mais recentes — ele não tem como saber contra o que a anomalia dele foi comparada.

**Evidência.** CostBaselinePanel.tsx:45-48 `listBaselines({ scope: ..., limit: 200 })` · :126 `{rows.slice(0, 50).map((b) => (` · :140-143 `{rows.length > 50 && (<p ...>Mostrando 50 de {rows.length} janelas.</p>)}` · outro lado: src/services/costAnomalyService.ts:62-66 `.order("computed_at", { ascending: false }).limit(opts?.limit ?? 200)` (sem `count`); função `public.compute_cost_baselines()` grava `computed_at = now()` igual para todo o lote e uma linha por `(workspace_id, scope, scope_id, hour_of_day, day_of_week)`

**Correção.** Pedir `{ count: 'exact' }` na consulta e usar esse total no rodapé, ou paginar por escopo/janela em vez de cortar em memória.

**Refutador.** Confere linha a linha: CostBaselinePanel.tsx:45-48 `listBaselines({ scope: ..., limit: 200 })`, :126 `rows.slice(0, 50).map`, :140-143 `Mostrando 50 de {rows.length} janelas.` — `rows.length` é o recorte, nunca o total. Outro lado conferido: costAnomalyService.ts:62-70 `.order('computed_at', { ascending: false }).limit(opts?.limit ?? 200)`, sem `{ count: 'exact' }`; e pg_get_functiondef de `public.compute_cost_baselines()` confirma `computed_at = now()` igual para todo o lote e `ON CONFLICT (workspace_id, scope, scope_id, hour_of_day, day_of_week)`, ou seja uma linha por hora×dia-da-semana por escopo (168 por workspace + 168 por agente) — com 2 agentes já passa de 200, e a ordenação por `computed_at` não desempata. Mantenho baixo (já era): `select count(*) from public.cost_baselines` = 0, e a tela tem estado de erro e de vazio honestos (:102-110); o dano é só um rodapé impreciso quando houver mais de 200 janelas.

### "Elegíveis" na inscrição por faixa é um recorte de 2000 negócios apresentado como total

`src/components/crm/CadencesPanel.tsx:98`

**Defeito.** enrollDealsByTier lê no máximo 2000 negócios abertos (`.limit(2000)`) e filtra a faixa no cliente; o número devolvido em `eligible` (e os inscritos) refere-se só a esse recorte, mas é exibido como contagem da operação, sem aviso de truncamento.

**O que o usuário vê.** Tela: CRM → aba Cadências → "Inscrever negócios da faixa quente". Com mais de 2000 negócios abertos no workspace, o toast informa "X negócio(s) inscrito(s) · Elegíveis: Y" e o operador acredita que a faixa inteira entrou na cadência; os negócios fora das 2000 primeiras linhas nunca são inscritos e nada na tela indica isso.

**Evidência.** src/services/crmCadenceService.ts:209-215 `.from('crm_deals').select('id, contact_id, score_reason').eq('workspace_id', wsId).eq('status','open').is('deleted_at', null).limit(2000)` e :290-295 `return { enrolled: rows.length, ..., eligible: eligible.length }`. src/components/crm/CadencesPanel.tsx:94-100 `toast({ title: \`${result.enrolled} negócio(s) inscrito(s)\`, description: \`Elegíveis: ${result.eligible} · ...\` })`.

**Correção.** Pedir `{ count: 'exact' }` na consulta de negócios e devolver/avisar quando `count > data.length` (o CostOptimizationPanel já faz isso com `usoTruncado`), ou paginar até o fim.

**Refutador.** Confere linha a linha: crmCadenceService.ts:209-215 `.from('crm_deals').select('id, contact_id, score_reason').eq('workspace_id', wsId).eq('status','open').is('deleted_at', null).limit(2000)`, filtro de faixa no cliente em :237-240, e :290-295 devolve `eligible: eligible.length` — contagem do recorte. CadencesPanel.tsx:94-100 exibe isso como "Elegíveis: N" sem aviso de truncamento. Latente: crm_deals tem 0 linhas hoje, então o teto ainda não corta nada — gravidade baixo está correta.

### Contato editado/excluído mostra toast verde mesmo quando a RLS barra a gravação

`src/components/crm/ContactDialog.tsx:98`

**Defeito.** updateContact e softDeleteContact só checam `error`. No PostgREST um UPDATE que não casa nenhuma linha por RLS retorna sucesso sem erro, então a mutation resolve e o dialog declara sucesso. A RLS de crm_contacts é assimétrica: SELECT libera para todo membro do workspace, UPDATE só para o dono da linha ou admin do workspace.

**O que o usuário vê.** CRM (lista de contatos → ContactDialog): um membro não-admin vê na listagem um contato cadastrado por um colega (o SELECT libera), abre, muda o telefone ou marca 'Não contatar' e salva. Aparece 'Contato atualizado', o dialog fecha, a lista recarrega com o dado antigo e o opt-out nunca é gravado — as cadências continuam disparando para quem pediu para não ser contatado. Idêntico em 'Excluir contato'.

**Evidência.** src/components/crm/ContactDialog.tsx:92-105 (`await updateContact(contact.id, payload); ... onSuccess: toast({ title: 'Contato atualizado' })`) e :114-123 (softDelete + 'Contato excluído'). src/services/crmService.ts:456-461 `const { error } = await supabaseExternal.from('crm_contacts').update(asJson(patch)).eq('id', id); if (error) throw error;` (sem `.select()` nem checagem de linhas) e :470-478 (softDeleteContact igual). Banco: crm_contacts_member_select USING = (workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid()) vs crm_contacts_member_update USING = (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)); relrowsecurity = true.

**Correção.** Fazer `.update(...).eq('id', id).select('id')` e tratar retorno vazio como falha ('sem permissão para alterar este contato'), em vez de sucesso.

**Refutador.** Código e política confirmados, cenário derrubado nos dados atuais. Confirmado: src/components/crm/ContactDialog.tsx:92-105 (`await updateContact(contact.id, payload)` → onSuccess toast 'Contato atualizado') e :114-123 (softDelete → 'Contato excluído'); src/services/crmService.ts:457 `const { error } = await supabaseExternal.from('crm_contacts').update(asJson(patch)).eq('id', id)` sem `.select()` e :471-474 igual. Assimetria da RLS confirmada em pg_policies: crm_contacts_member_select USING = (workspace_id IN get_user_workspace_ids(...) OR user_id = auth.uid()) vs crm_contacts_member_update USING = (user_id = auth.uid() OR is_workspace_admin(...)). Derrubo o cenário: o 'membro não-admin que vê o contato de um colega' não existe — workspace_members tem 12 linhas, 12 usuários distintos e 12 workspaces, e a query `group by workspace_id having count(*)>1` devolve 0 linhas (nenhum workspace com 2 membros); crm_contacts tem 0 linhas. É defeito latente de verificação de escrita, não falha corrente, daí a queda de alto para baixo. Consumidor existe: src/pages/CrmPage.tsx:349.

### Card diz '(24h)' mas conta alertas de custo de qualquer data

`src/components/dashboard/CostAnomalyWidget.tsx:28`

**Defeito.** O rótulo promete janela de 24 horas, mas a consulta não filtra por tempo: conta todos os cost_alerts com acknowledged_at nulo, desde sempre. Não há rotina de expiração/limpeza da tabela, então o número cresce indefinidamente enquanto ninguém reconhece os alertas.

**O que o usuário vê.** Dashboard: o card mostra '7 alerta(s) ativo(s)' sob o título 'Anomalias de Custo (24h)' quando os 7 alertas foram disparados semanas atrás e só nunca foram reconhecidos. O dono lê como 'tive 7 anomalias nas últimas 24h' e vai atrás de um pico que não existe.

**Evidência.** CostAnomalyWidget.tsx:28-31 — `<p>Anomalias de Custo (24h)</p>` … `{count > 0 ? `${count} alerta(s) ativo(s)` : 'Sem anomalias'}`. src/services/costAnomalyService.ts:73-79 — `.from('cost_alerts').select('*', { count: 'exact', head: true }).is('acknowledged_at', null)` — nenhum `.gte` em triggered_at/created_at. Banco: cost_alerts tem `triggered_at` e `created_at` (timestamptz) disponíveis; nas migrations de cost_alerts não há job de retenção/expiração (só índices e policies).

**Correção.** Ou filtrar `triggered_at >= now() - interval '24 hours'` em countActiveAlerts, ou trocar o rótulo para 'Anomalias de Custo (não reconhecidas)'.

**Refutador.** Confere: CostAnomalyWidget.tsx:28 'Anomalias de Custo (24h)' e :30 `${count} alerta(s) ativo(s)`; costAnomalyService.ts:73-79 `.from('cost_alerts').select('*', { count: 'exact', head: true }).is('acknowledged_at', null)` — nenhum filtro temporal. Banco: cost_alerts.triggered_at (timestamptz, default now(), NOT NULL) e created_at existem; `select ... from cron.job where command ilike '%cost%'` devolve 0 linhas, ou seja não há job de retenção/expiração, como o achado afirma. Reduzo a gravidade de 'medio' para 'baixo': cost_alerts tem 0 linhas hoje, então ninguém lê número errado ainda — é rótulo errado no código, não medição errada na tela de hoje.

### Latência média do dashboard é média de médias, sem peso por requisição

`src/components/dashboard/UsageCharts.tsx:58`

**Defeito.** buildDailyMap soma `avg_latency_ms` por linha e divide pela CONTAGEM DE LINHAS (`latencyCount`), não pelo número de requisições. `public.agent_usage` tem `agent_id`, ou seja, uma linha por agente por dia: a métrica trata um agente com 1 requisição de 5.000 ms igual a outro com 1.000 requisições de 200 ms. O gráfico "Latência Média" sai distorcido para cima sempre que os agentes têm volumes diferentes.

**O que o usuário vê.** Dashboard (src/pages/DashboardPage.tsx:362), card "Latência Média / Cognitive Delay ms": o dono lê ~2.600 ms e abre investigação de performance, quando a latência ponderada real é ~205 ms. Hoje o efeito está latente — `public.agent_usage` tem 0 linhas (medido via MCP) — e aparece assim que a rotina de uso começar a gravar.

**Evidência.** src/components/dashboard/UsageCharts.tsx:58-61 `if (row.avg_latency_ms) { existing.latency += row.avg_latency_ms; existing.latencyCount += 1; }` e :90 `latency: entry?.latencyCount ? Math.round(entry.latency / entry.latencyCount) : 0`. Outro lado: src/integrations/supabase/types.ts (agent_usage.Row) tem `agent_id: string | null` junto de `date`, `requests` e `avg_latency_ms`; a consulta não agrega por dia (src/services/dashboardService.ts:55-58 `.from('agent_usage').select('*').gte('date', ...)`). Banco: `select count(*) from public.agent_usage` → 0.

**Correção.** Ponderar pela coluna `requests`: somar `avg_latency_ms * requests` e dividir pela soma de `requests` (mesma correção vale para `avgLatency` em src/pages/DashboardPage.tsx:81-83).

**Refutador.** Conferido em src/components/dashboard/UsageCharts.tsx:58-61 (`existing.latency += row.avg_latency_ms; existing.latencyCount += 1;`) e :90 (`Math.round(entry.latency / entry.latencyCount)`) — divide pela contagem de linhas, não pela soma de `requests`, que está disponível na mesma linha (:54). O outro lado sustenta a premissa de várias linhas por dia: src/integrations/supabase/types.ts:1143-1159 (agent_usage.Row tem `agent_id`, `date`, `requests`, `avg_latency_ms`) e src/services/dashboardService.ts:55-58 (`.from('agent_usage').select('*').gte('date', ...)`, sem agregação). O mesmo erro está em src/pages/DashboardPage.tsx:80-83 (`.../usageData.length`). Rebaixado para baixo: `select count(*) from public.agent_usage` → 0 (medido via MCP), e com 0 linhas UsageCharts.tsx:132-134 cai no estado "Sem dados neste período" — defeito determinístico, mas sem efeito observável até a rotina de uso gravar.

### Análise de sentimento paga é calculada pela edge e descartada pelo front

`src/components/datahub/DataBrowser.tsx:182`

**Defeito.** Ao abrir um registro, a edge `datahub-query` chama o modelo de sentimento do HuggingFace sobre até 10 mensagens e devolve o campo `sentiment` no payload. O `fetchRecord` só repassa `enriched` e `cross_db` para o estado; `sentiment` é jogado fora e nenhum componente do DataHub o consome. O custo e a latência da chamada externa acontecem a cada abertura de registro, sem nada aparecer na tela.

**O que o usuário vê.** Tela: DataHub → Navegador de dados de Conversa WhatsApp → clique em uma conversa. O painel de detalhe demora mais para abrir (ida ao HuggingFace) e não mostra nenhum sentimento — a feature existe no backend, é cobrada, e é invisível.

**Evidência.** src/components/datahub/DataBrowser.tsx:177-182 `const { data: result, error } = await ... invoke('datahub-query', { body: { action: 'query_entity', entity: entityId, record_id: recordId } }); ... setEnrichedData({ enriched: result.enriched, cross_db: result.cross_db });` — `result.sentiment` ignorado; o estado em :84-87 só tipa `{ enriched, cross_db }`. Do outro lado, supabase/functions/datahub-query/index.ts:721-728 `JSON.stringify({ record, enriched, cross_db: crossData, ...(sentiment ? { sentiment } : {}) })`, com o sentimento montado em :703-712 (`model: 'cardiffnlp/twitter-roberta-base-sentiment-latest'`). Busca por 'sentiment' em src/components/datahub/ e src/pages/DataHubPage.tsx não retorna nenhuma ocorrência.

**Correção.** Ou repassar `result.sentiment` ao `RecordDetail` e renderizá-lo, ou parar de pedir o cálculo (condicionar a um parâmetro `with_sentiment` que o front só manda quando for exibir).

**Refutador.** Confirmei os dois lados. DataBrowser.tsx:177-182 só repassa `{ enriched: result.enriched, cross_db: result.cross_db }` e o estado em :84-87 só tipa esses dois campos; `grep -rn sentiment src/` não devolve nenhuma ocorrência em src/components/datahub/ nem em DataHubPage.tsx (só NLPAnalysisDialog e hfTypes, outro fluxo). Na edge, datahub-query/index.ts:668-671 condiciona a `entity === 'conversa_whatsapp' && hfToken && enriched['messages']?.length > 0`, chama o modelo cardiffnlp em :678-688 e devolve `...(sentiment ? { sentiment } : {})` em :721-728. Baixei de medio para baixo: não há dado errado na tela nem medição falsa — o efeito é só latência extra ao abrir conversa de WhatsApp e custo de HF sem nada exibido.

### Painel de bancos hibernados ignora `reachable` e marca todo banco como ativo

`src/components/datahub/HibernatedDatabasesPanel.tsx:94`

**Defeito.** A edge `datahub-query` responde SEMPRE com HTTP 200 na action `health_check`, inclusive quando o banco está inacessível ou o ref é desconhecido (`{ reachable: false, error: ... }`, status 200). O front deriva o estado de `!error && !!data` — `error` do `functions.invoke` só é preenchido em resposta não-2xx, e `data` é um objeto truthy mesmo com `reachable:false`. O campo `data.reachable` nunca é lido. Resultado: todo banco monitorado é classificado como ativo (verde), o contador mostra `0 de N hibernado(s)` e o rodapé afirma `Todos os bancos conhecidos estão ativos`. O badge de tabelas também é ficção: a edge devolve `table_count: 1` fixo.

**O que o usuário vê.** Tela Data Hub (src/pages/DataHubPage.tsx), card 'Bancos Hibernados'. Com VITE_DATAHUB_MONITORED_REFS configurado, o usuário abre o painel enquanto um dos projetos está de fato hibernado (ou com ref fora do PROJECT_REF_MAP da edge): a linha aparece verde com CheckCircle, sem botão 'Reativar', e a tela declara que está tudo ativo. O painel existe justamente para detectar hibernação e nunca detecta nenhuma.

**Evidência.** HibernatedDatabasesPanel.tsx:94 `reachable_after_wake: !error && !!data,` · HibernatedDatabasesPanel.tsx:164-167 `{report.hibernated_count} de {report.total} hibernado(s)` · HibernatedDatabasesPanel.tsx:255 `Todos os bancos conhecidos estão ativos` · outro lado: supabase/functions/datahub-query/index.ts:1383-1387 `return new Response(JSON.stringify({ reachable: false, error: ... }), { status: 200, ... })` e :1406-1414 (mesmo 200 no catch) · :1403 `JSON.stringify({ reachable: true, table_count: 1, total_rows: count ?? 0 })`

**Correção.** Classificar por `(data as {reachable?: boolean})?.reachable === true` em vez de `!!data`, e exibir `data.error` quando vier; remover o badge de table_count ou passar a ler `total_rows`.

**Refutador.** A lógica é como descrita: HibernatedDatabasesPanel.tsx:94 `reachable_after_wake: !error && !!data` e supabase/functions/datahub-query/index.ts:1383-1386 (`{ reachable: false, error: 'Unknown project ref' }`, `status: 200`) e :1406-1414 (mesmo 200 no catch); :1403 `table_count: 1` fixo. MAS o efeito descrito não acontece em produção hoje: a lista vem de `VITE_DATAHUB_MONITORED_REFS` (:51) e essa variável NÃO existe no projeto da Vercel — medido e registrado em docs/auditoria-2026-12-14/detalhe/A2.md:107 e 00-RESUMO.md:185 ('em produção o painel fica sempre vazio'); .env.example:26 = `[]`. Com N=0 o painel cai no estado vazio (:189-192), o contador `{hibernated_count} de {total}` não renderiza linha nenhuma e o rodapé ':252' exige `report.total > 0`, logo 'Todos os bancos conhecidos estão ativos' nunca aparece. Defeito real e latente — morde no dia em que o dono configurar a variável (pendência registrada em docs/qa/05-PROGRESSO.md:516) — mas sem efeito observável hoje: gravidade rebaixada de alto para baixo.

### Painel MCP anuncia a tool get_schema, que o servidor não implementa, e mostra o erro como resultado

`src/components/datahub/MCPServerPanel.tsx:12`

**Defeito.** A lista fixa `mcpTools` declara 6 tools, mas o executeTool da edge datahub-mcp-server só tem case para search_entities, get_entity_detail, get_stats, run_query e cross_reference; get_schema cai no default e devolve `{ error: "Unknown tool: get_schema" }` com HTTP 200, dentro de result.content. Como não há erro de transporte, a UI renderiza o payload como se fosse resposta.

**O que o usuário vê.** DataHub › DataHub MCP Server (src/pages/DataHubPage.tsx): o usuário escolhe get_schema em "Testar MCP Tool", clica em Executar e recebe um bloco JSON sem toast de erro; e quem seguir a instrução de configuração para Claude Desktop vai contar com uma tool que o servidor nunca expõe (tools/list também não a inclui).

**Evidência.** MCPServerPanel.tsx:8-15 `const mcpTools = [...{ name: 'get_schema', desc: 'Schema de uma tabela' }...]` e :29-30 `const data = await invokeDatahubMCPTool(testTool, args); setMcpResult(data);` · supabase/functions/datahub-mcp-server/index.ts:149-252 switch sem case 'get_schema' e `default: return { error: \`Unknown tool: ${name}\` };`; as tool definitions em :63-118 listam só 5 tools.

**Correção.** Montar a lista do painel a partir de `tools/list` do próprio servidor (ou remover get_schema) e sinalizar na UI quando o payload trouxer `error`.

**Refutador.** MCPServerPanel.tsx:8-15 lista `get_schema` na constante local e :80-82/:95-99 usam a mesma lista no seletor de teste; datahub-mcp-server/index.ts tem `MCP_TOOLS` com 5 tools (:61-125) e o switch de `executeTool` (:151-243) sem case `get_schema`, caindo em `default: return { error: 'Unknown tool: ...' }` (:242); `tools/call` (:287-304) embrulha esse objeto em `result.content[0].text` com 200, e o painel renderiza `JSON.stringify(mcpResult)` (:106-110) sem sinalizar erro. Rebaixo a gravidade: o texto `"error": "Unknown tool: get_schema"` fica visível no JSON, então não é número falso — o dano real é a lista anunciada e o bloco de configuração do Claude Desktop (:61-76) prometendo uma tool que `tools/list` não expõe. Consumidor: src/pages/DataHubPage.tsx:567.

### "Empresas do mesmo grupo (N)" mostra no máximo 10 e some sem aviso quando a consulta falha

`src/components/datahub/RecordSubComponents.tsx:389`

**Defeito.** Dois problemas na mesma consulta. (a) `page_size: 10` limita o recorte, mas o número exibido entre parênteses é `members.length`, isto é, o tamanho do recorte apresentado como o tamanho do grupo econômico — um grupo com 40 empresas aparece como "(10)" e não há indicação de corte. (b) O `invoke` não checa o campo `error` da resposta (só lê `data?.data ?? []`) e o `catch` apenas registra no logger; nos dois casos `members` fica vazio e o componente devolve `null` (linha 408), fazendo a aba inteira sumir sem dizer que a leitura falhou.

**O que o usuário vê.** No DataHub, o usuário abre uma empresa e clica na aba "Grupo" (src/components/datahub/RecordDetail.tsx:116). Se o grupo tem mais de 10 empresas, lê "Empresas do mesmo grupo (10)" e trata 10 como o total. Se a edge devolve erro (RLS, timeout, conexão externa fora do ar), a aba abre completamente vazia, indistinguível de "esta empresa não tem outras empresas no grupo".

**Evidência.** RecordSubComponents.tsx:389-398 `const { data } = await supabaseExternal.functions.invoke('datahub-query', { body: { action: 'query_entity', ..., page_size: 10 } }); setMembers((data?.data ?? []).filter(...))` — o `error` do invoke sequer é desestruturado; :399-401 `} catch (err) { logger.error('Operation failed:', err); }`; :408 `if (!members.length) return null;`; :417-419 `Empresas do mesmo grupo ({members.length})`. Outro lado: supabase/functions/datahub-query/index.ts:578-589 aceita `page_size` e `exclude_id` (o limite é mesmo o que o front pediu, não um teto do servidor).

**Correção.** Desestruturar e checar `error`, renderizar um estado de falha em vez de `null`, e pedir o total (`count`) ou rotular o número como recorte ("10 de N") quando `page_size` cortar.

**Refutador.** Metade sobrevive. Real e verificado: RecordSubComponents.tsx:389-397 não desestrutura `error` do invoke, :398 lê `data?.data ?? []`, :399-401 só faz `logger.error`, :408 `if (!members.length) return null` — falha de edge/RLS fica indistinguível de "não há outras empresas no grupo", e o consumidor existe (RecordDetail.tsx:116, aba "group"). Derrubo a parte (a): o `page_size: 10` (:395) é recorte, mas o número em :418 é `members.length` e as mesmas N linhas são listadas logo abaixo (:422-429) — a tela não chama aquilo de total nem de tamanho do grupo; o usuário conta 10 itens e vê "(10)". É omissão de "10 de N", não número errado. Confirmei que o limite vem do front (datahub-query/index.ts:578-589: `page_size = 25` default, sem teto do servidor). Por isso baixo a gravidade.

### Escolha de Vector DB (Pinecone) no diálogo de nova base nunca é enviada ao banco

`src/components/dialogs/CreateKnowledgeBaseDialog.tsx:38`

**Defeito.** O diálogo coleta e valida `vectorDb` ('pgvector' | 'pinecone') mas a chamada a `createKnowledgeBaseWithWorkspace` passa somente `name`, `description` e `embedding_model` — a assinatura da função nem aceita `vector_db`. A coluna existe em `knowledge_bases` com default 'pgvector', então a base é criada em pgvector e o toast de sucesso é exibido mesmo assim.

**O que o usuário vê.** Tela Conhecimento (`src/pages/KnowledgePage.tsx:158`), botão 'Nova base'. O usuário escolhe 'Pinecone' em Vector DB, clica em 'Criar Base' e recebe 'Base de conhecimento criada!'. A base aparece na lista como pgvector; a escolha foi descartada sem aviso e o usuário só descobre quando o comportamento de busca não bate.

**Evidência.** src/components/dialogs/CreateKnowledgeBaseDialog.tsx:27 valida `{ name, description, vectorDb, embeddingModel }` e :38-42 `await createKnowledgeBaseWithWorkspace({ name: result.data.name, description: result.data.description ?? '', embedding_model: result.data.embeddingModel });` — `vectorDb` não entra; o `<Select>` está em :78-84. Outro lado: src/services/knowledgeService.ts:252-256 `createKnowledgeBaseWithWorkspace(kb: { name: string; description?: string; embedding_model?: string })` — sem `vector_db`. Banco (information_schema.columns): `knowledge_bases.vector_db` existe, is_nullable=YES, column_default=`'pgvector'::text`.

**Correção.** Acrescentar `vector_db?: string` à assinatura do serviço e passar `vector_db: result.data.vectorDb` no diálogo — ou remover o seletor enquanto só pgvector estiver implementado, em vez de oferecer uma opção que é descartada.

**Refutador.** Confirmado: src/components/dialogs/CreateKnowledgeBaseDialog.tsx:22 guarda `vectorDb`, :27 valida com ele e :38-42 chama `createKnowledgeBaseWithWorkspace({ name, description, embedding_model })` — sem `vector_db`; a assinatura do serviço (src/services/knowledgeService.ts:252-256) nem aceita o campo. Banco: `knowledge_bases.vector_db` existe, nullable, default `'pgvector'::text`. Toast de sucesso em :43. Rebaixo para baixo: não há backend Pinecone em lugar nenhum (grep por 'pinecone' só acha seletores de UI, types e testes), então o único efeito observável é o rótulo — a base aparece como pgvector em src/components/dialogs/EditKnowledgeBaseDialog.tsx:43, que aliás também descarta a edição de `vector_db` (:62-66, fora do escopo do achado). Mais perto de 'opção oferecida sem implementação' do que de perda de dado.

### Contagem de test cases mostra a página de 50 como se fosse o total

`src/components/evaluations/EvaluationDatasetsPanel.tsx:271`

**Defeito.** A query descarta o `total` do service (`.then((r) => r.data)`) e o badge imprime `testCases.length`, que é o recorte paginado de PAGE_DEFAULT = 50. Com mais de 50 casos, o card do dataset mostra o case_count real do banco e o badge ao lado mostra 50, sem qualquer indicação de 'mostrando 50 de N' — e a lista só exibe os 50 primeiros.

**O que o usuário vê.** Tela Evaluations, aba Datasets: dataset com 120 casos (case_count no card) exibe 'Test Cases 50'. Quem usa a tela conclui que perdeu casos, ou monta avaliação achando que o dataset tem 50.

**Evidência.** EvaluationDatasetsPanel.tsx:60-67 `queryFn: () => selectedDatasetId ? listTestCases(selectedDatasetId).then((r) => r.data) : ...` e :270-272 `<Badge variant="outline" className="text-meta ml-1">{testCases.length}</Badge>`; src/services/evaluationsService.ts:23 `export const PAGE_DEFAULT = 50` e :66-80 (retorna `{data, total}`, com `.range(offset, offset + limit - 1)`); card do dataset usa o valor do banco em :224 `{ds.case_count ?? 0} cases`.

**Correção.** Guardar o `total` devolvido por listTestCases e usá-lo no badge (ou exibir 'N de total' com paginação), em vez de contar o array da página.

**Refutador.** Confere: EvaluationDatasetsPanel.tsx:60-67 descarta o total (`.then((r) => r.data)`), :270-272 imprime {testCases.length} e :224 mostra {ds.case_count ?? 0} do banco; evaluationsService.ts:23 PAGE_DEFAULT = 50 e :66-80 devolve {data,total} com .range(offset, offset+limit-1). Divergência real a partir de 51 casos. Rebaixo para baixo: hoje test_cases tem 0 linhas e nenhum caso pode ser criado pela UI (achado 1), então o número 50 é inalcançável enquanto aquele insert não for corrigido.

### A2APanel engole resposta não-2xx: painel sem Agent Card e sem erro

`src/components/integrations/A2APanel.tsx:42`

**Defeito.** `loadCard` só usa a resposta quando `resp.ok`; qualquer 401/404/500 do `a2a-server` é descartado sem estado de erro (o catch só chama logger.error). Não há `error` no componente, então o render termina sem o bloco do card e sem aviso.

**O que o usuário vê.** Integrações → painel "A2A — Agent-to-Agent Protocol". Com JWT expirado, function não publicada ou rate limit (a edge responde 429 via createRateLimitResponse), o usuário vê só a caixa "Testar Comunicação A2A" e conclui que nenhum Agent Card está publicado, quando na verdade a leitura falhou. O botão Atualizar repete o silêncio.

**Evidência.** src/components/integrations/A2APanel.tsx:36-47 `const resp = await fetch(...); if (resp.ok) setCard(await resp.json() as AgentCard); } catch (err) { logger.error('Failed to load Agent Card:', err); } finally { setLoading(false); }` — nenhum `setError`/estado de falha; render :86 `{card && (...)}`. Outro lado — supabase/functions/a2a-server/index.ts:236-237 (429 por rate limit) e :296 (404 "Not found. Available: GET /agent.json, POST /tasks/send").

**Correção.** Guardar o status/motivo da falha em estado e renderizar erro com ação de recarregar, em vez de cair no card ausente.

**Refutador.** Confere no código: A2APanel.tsx:36-47 `if (resp.ok) setCard(...)` e `catch { logger.error(...) }` — nenhum setError, nenhum estado de falha; o render só tem `{card && (...)}` em :86, e o botão Atualizar (:83) repete o mesmo caminho. A edge realmente responde não-2xx em casos reais (a2a-server/index.ts:238 `createRateLimitResponse` e :296 404 'Not found. Available: ...'). Duas ressalvas que rebaixam: (a) a tela é Deployments (src/pages/DeploymentsPage.tsx:33,232), não 'Integrações' como diz o cenário — A2APanelPage não monta este componente; (b) o caminho feliz hoje devolve 200, então o silêncio só aparece sob falha (token expirado, rate limit, function fora do ar), sem perda de dado e com o restante do painel funcional. Por isso medio → baixo.

### "N agent(s) publicado(s)" no A2APanel é um recorte de 20 apresentado como total

`src/components/integrations/A2APanel.tsx:104`

**Defeito.** `card.skills` vem da edge com `.limit(20)` sobre agentes em produção. O painel imprime `card.skills.length` como contagem de agentes publicados e ainda calcula "+N mais" a partir desse mesmo recorte, então acima de 20 agentes o número congela em 20 e o "+15 mais" mente.

**O que o usuário vê.** Integrações → A2A. Quando a plataforma passar de 20 agentes em produção (hoje há 0 em produção de 1 agente no banco, então o defeito está latente), o painel seguirá dizendo "20 agent(s) publicado(s)" — o dono decide divulgação/integração com base num teto de consulta.

**Evidência.** src/components/integrations/A2APanel.tsx:102-105 `{card.skills.length} agent(s) publicado(s)` e :120-122 `{card.skills.length > 5 && (<p ...>+{card.skills.length - 5} mais</p>)}`. Outro lado — supabase/functions/a2a-server/index.ts:109-113 `.from('agents').select('id, name, mission, tags').eq('status','production').limit(20)`; banco: production_agents = 0, total_agents = 1.

**Correção.** Devolver o total (`count: 'exact'`) junto do recorte na edge e rotular a lista como amostra no painel.

**Refutador.** Confere nos dois lados: A2APanel.tsx:102-105 imprime `{card.skills.length} agent(s) publicado(s)` e :120-122 calcula `+{card.skills.length - 5} mais`; supabase/functions/a2a-server/index.ts:110-114 `.from('agents').select('id, name, mission, tags').eq('status', 'production').limit(20)`. Medido no banco: agents=1 no total, 0 em production, então o card hoje chega com skills=[] e a tela diz '0 agent(s) publicado(s)' — defeito latente, como o próprio achado admite. Uma correção: o '+N mais' é coerente com a lista exibida (length-5 sobre o mesmo recorte); o que mente é só o rótulo de total acima de 20 agentes em produção. Mantida a gravidade baixa.

### Falha da edge vira "CRM legado Disconnected" e esconde o botão de importar

`src/components/integrations/MigracaoCrmLegado.tsx:35`

**Defeito.** `checkStatus` guarda só `connected`/`domain` e engole o resto (`catch { /* ignore */ }`); o probe, por sua vez, devolve `{ connected: false }` para QUALQUER erro — inclusive 503 "BITRIX24_DOMAIN não configurado", 403 "Sem acesso a este workspace" e queda de rede — e o campo `error` que ele devolve é descartado pelo componente. Resultado: um workspace com token válido do Bitrix24, mas com a edge quebrada ou mal configurada, é apresentado como "Disconnected", e os botões "Testar API" e "Importar dados" (`{connected && …}`) somem — a migração fica impossível sem nenhuma explicação na tela.

**O que o usuário vê.** Configurações → integrações (src/pages/SettingsPage.tsx:495) e Ferramentas (src/pages/ToolsPage.tsx:684). Secret `BITRIX24_DOMAIN` ausente no projeto → a edge responde 503 com "BITRIX24_DOMAIN não configurado", o regex `/conectado|configurado/i` casa, o probe retorna `connected:false` e o dono vê "CRM legado · Disconnected" + "Como importar", concluindo que nunca conectou — quando o problema é um segredo faltando no serviço.

**Evidência.** src/components/integrations/MigracaoCrmLegado.tsx:32-38 `const data = await syncFromBitrix24Probe(); setConnected(!!data.connected); setDomain(data.domain ?? null); } catch { /* ignore */ }` (o `data.error` nunca é lido) e :112 `{connected ? '● Active' : 'Disconnected'}`, :120/:136 `{connected && (<Button … Importar dados`) · src/services/crmService.ts:691-692 `if (/conectado|configurado/i.test(message)) return { connected: false, domain, error: message };` e :696-701 (mesmo retorno no catch geral) · supabase/functions/crm-bitrix-sync/index.ts:140 `if (!domain) return errorResponse(req, 'BITRIX24_DOMAIN não configurado', 503);`

**Correção.** Guardar o `error` do probe em estado e distinguir três situações na UI: conectado, não conectado e "não foi possível verificar" (mostrando a mensagem da edge), em vez de colapsar erro em "Disconnected".

**Refutador.** Conferido ponta a ponta: src/components/integrations/MigracaoCrmLegado.tsx:32-36 descarta o erro (`catch { /* ignore */ }`) e nunca lê `data.error`; :112 mostra 'Disconnected' e :120/:136 escondem 'Testar API' e 'Importar dados' atrás de `connected &&`, então o único ponto que exibiria a mensagem (toast em :52) é inalcançável no estado de falha. src/services/crmService.ts:696-701 — o catch geral devolve `{connected:false, domain, error}` para QUALQUER erro, inclusive 403 'Sem acesso a este workspace' (supabase/functions/crm-bitrix-sync/index.ts:138) e rede. Logo três estados viram dois, sem nenhum diagnóstico na tela. Baixei a gravidade: o 503 de BITRIX24_DOMAIN (index.ts:140-141) é tratado de propósito como 'ainda não migrou' (comentário em crmService.ts:692) e, quando a edge está quebrada, o botão escondido não torna a migração impossível — ela falharia de qualquer jeito, porque é a mesma edge. O prejuízo real é só a atribuição da causa, não dado falso.

### 'Resolver' item da DLQ do Slack reporta sucesso mesmo quando a RLS não deixa atualizar

`src/components/integrations/SlackDlqItemsPanel.tsx:52`

**Defeito.** `resolverItemDlq` faz update sem `.select()` e sem checar linhas afetadas; o painel trata ausência de erro como sucesso. As linhas da DLQ são gravadas pelo worker (service_role) sem user_id, e a policy de UPDATE exige `user_id = auth.uid() OR is_workspace_admin(...)` — logo, para membro não-admin o update atinge 0 linhas e volta sem erro.

**O que o usuário vê.** Configurações → Slack (SlackSettingsPage.tsx:176), bloco 'Fila de falhas de envio'. Operador membro (não admin) clica 'Resolver' num alerta que não deve voltar: aparece 'Item retirado da fila', mas o `invalidateQueries` logo em seguida traz o mesmo item ainda pendente, e o worker vai reenviar na próxima `next_retry_at`.

**Evidência.** SlackDlqItemsPanel.tsx:49-60 — `await resolverItemDlq(id); toast.success('Item retirado da fila');`. src/services/deliveryFailuresService.ts:79-85 — `const { error } = await supabaseExternal.from('slack_dispatch_dlq').update({ resolved_at: ... }).eq('id', id); if (error) throw error;` (sem select/contagem). Quem grava a fila: supabase/functions/slack-alert-dispatcher/index.ts:179-186 — `.insert({ workspace_id, alert_id, payload, error })`, sem user_id. Banco: policy `slack_dispatch_dlq_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; grants: authenticated tem UPDATE (então é a RLS que barra, em silêncio); slack_dispatch_dlq.user_id sem default.

**Correção.** Em `resolverItemDlq`, usar `.select('id')` e lançar erro quando vier vazio; o painel então mostra falha real em vez de sucesso.

**Refutador.** Confere nas três pontas. Front: deliveryFailuresService.ts:79-85 `const { error } = await supabaseExternal.from('slack_dispatch_dlq').update({ resolved_at: ... }).eq('id', id); if (error) throw error;` sem select/contagem; SlackDlqItemsPanel.tsx:49-60 faz `await resolverItemDlq(id); toast.success('Item retirado da fila')`. Worker: supabase/functions/slack-alert-dispatcher/index.ts:179-186 insere { workspace_id, alert_id, payload, error } sem user_id. Banco: slack_dispatch_dlq_member_update USING ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)); user_id sem default; SELECT é liberado a qualquer membro pela policy 'workspace members read dlq', então o viewer vê e não resolve — em silêncio. DERRUBO 'alto': slack_dispatch_dlq tem 0 linhas e não existe membro não-admin em produção (11 'admin' donos + 1 'workspace_admin'); falha só aparece quando alguém for convidado (default 'viewer').

### 'Mensagens recebidas (N)' no painel WhatsApp é o teto do recorte (20), não o total recebido

`src/components/integrations/WhatsAppWebhookPanel.tsx:249`

**Defeito.** O cabeçalho imprime `events.length`, e `events` vem de `listRecentWhatsAppEvents(20)`, que aplica `.limit(20)`. O número satura em 20 e é exibido sem qualquer marca de recorte ('últimas', 'mais recentes').

**O que o usuário vê.** Operador configura o webhook, recebe 300 mensagens no dia e abre Integrações → Webhooks WhatsApp para conferir o volume: lê 'Mensagens recebidas (20)' e conclui que o provedor está entregando pouco, ou que há perda de eventos. Tela: src/components/integrations/WhatsAppWebhookPanel.tsx.

**Evidência.** src/components/integrations/WhatsAppWebhookPanel.tsx:51-55 `queryFn: () => listRecentWhatsAppEvents(20)` e :248-250 `Mensagens recebidas ({events.length})`. OUTRO LADO — src/services/whatsappWebhookService.ts:134-141 `listRecentWhatsAppEvents(limit = 50)` ... `.order('received_at', { ascending: false }).limit(limit)`. (As colunas lidas existem: `whatsapp_webhook_events` tem from_phone, body_preview, routing_status, provider, received_at — conferido no banco.)

**Correção.** Trocar o rótulo para 'Últimas 20 mensagens' ou buscar o total com `select('*', { count: 'exact', head: true })` e exibir 'N de TOTAL'.

**Refutador.** Linhas exatas conferidas: src/components/integrations/WhatsAppWebhookPanel.tsx:51-55 `queryFn: () => listRecentWhatsAppEvents(20)` e :249 `Mensagens recebidas ({events.length})`, sem marca de recorte; src/services/whatsappWebhookService.ts:134-142 aplica `.order('received_at', {ascending:false}).limit(limit)`. Corrijo o cenário: hoje o número nunca chega a 20. O service filtra `.eq('workspace_id', wsId)` (whatsappWebhookService.ts:138) e medi no banco que as 2.319 linhas de `whatsapp_webhook_events` têm `workspace_id = NULL` (group by devolveu uma única faixa, null/2319) — o painel mostra 0 e o texto 'Nenhuma mensagem recebida ainda' (:245-247). O defeito de rótulo é real e aparece no primeiro evento gravado com workspace, mas o 'operador lê 20 e conclui perda de evento' não é observável agora; fica em baixo.

### Dois itens de menu diferentes apontam para a mesma rota /tools

`src/components/layout/AppSidebar.tsx:248`

**Defeito.** "Ferramentas" (seção Desenvolvimento) e "Ferramentas Internas" (seção Administração) têm a mesma `url: '/tools'`. São a mesma página com dois nomes, e como o item ativo é calculado por `pathname.startsWith(item.url)`, os dois ficam destacados ao mesmo tempo.

**O que o usuário vê.** Usuário clica em "Ferramentas Internas" esperando outra tela e cai na mesma página de /tools; com a rota aberta, os dois itens aparecem marcados como atual.

**Evidência.** AppSidebar.tsx:131 `{ title: 'Ferramentas', url: '/tools', icon: Puzzle }` e :248 `{ title: 'Ferramentas Internas', url: '/tools', icon: Wrench }`; destaque em :400-403 `location.pathname.startsWith(item.url)`.

**Correção.** Apontar "Ferramentas Internas" para a rota correta ou remover o item duplicado.

**Refutador.** Conferido: AppSidebar.tsx:131 "{ title: 'Ferramentas', url: '/tools', icon: Puzzle }" (seção Desenvolvimento) e :248 "{ title: 'Ferramentas Internas', url: '/tools', icon: Wrench }" (Administração); o destaque é por location.pathname.startsWith(item.url) em :403 (e :289), então com /tools aberta os dois itens ficam marcados como atuais. Não é filtrado por RBAC de forma diferente: filtrarMenuVisivel (src/lib/navegacao/permissoesMenu.ts:93) decide por podeVerRota(i.url), que é a mesma string para os dois — ou aparecem ambos, ou nenhum. Independe de dado no banco, logo é o único achado do lote visível hoje além do v1. Impacto pequeno: navegação confusa, nenhuma informação errada.

### Histórico de exclusões LGPD: recorte de 50 exibido como total e 'em aberto' subcontado

`src/components/lgpd/DataDeletionRequestsPanel.tsx:42`

**Defeito.** listarSolicitacoesExclusao aplica `.limit(50)` sem `count: 'exact'`, e o painel usa `linhas.length` como total no badge e filtra `emAberto` sobre essas mesmas 50 linhas. Acima de 50 pedidos o número exibido é o tamanho da página, não o total, e pedidos em aberto mais antigos (a ordenação é created_at desc) ficam fora da contagem.

**O que o usuário vê.** Tela /lgpd, bloco 'Histórico de exclusões': com 180 pedidos o badge mostra '50' e '3 em aberto' quando há, por exemplo, 20 em aberto — e os pedidos antigos atrasados (os que importam no prazo do Art. 19) são exatamente os que não aparecem. Não há aviso de janela (o padrão JanelaAviso usado em SourcesPanel não foi aplicado aqui).

**Evidência.** src/services/dataDeletionRequestsService.ts:14 `export const PAGINA = 50;` e :38-45 `.select('id, scope, ...').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(PAGINA)` (sem count). src/components/lgpd/DataDeletionRequestsPanel.tsx:42-44 (`const linhas = data?.linhas ?? []; ... const emAberto = linhas.filter(...).length`) e :53-60 (badge `{linhas.length}` e `{emAberto} em aberto`).

**Correção.** Pedir `{ count: 'exact' }` no select, devolver o total no LeituraSolicitacoes e mostrar 'X de Y' + JanelaAviso; ou filtrar 'em aberto' no servidor.

**Refutador.** Código confirmado, impacto menor do que o declarado. Confirmado: src/services/dataDeletionRequestsService.ts:14 `export const PAGINA = 50;` e :38-45 select sem `{ count: 'exact' }` com `.order('created_at', { ascending: false }).limit(PAGINA)`; src/components/lgpd/DataDeletionRequestsPanel.tsx:42-44 (`const linhas = data?.linhas ?? []` + `emAberto` filtrado sobre essas linhas) e :53-60 (badge `{linhas.length}` e `{emAberto} em aberto`). A parte sobre JanelaAviso também confere (SourcesPanel.tsx:125 usa o padrão; este painel não). Rebaixo de medio para baixo: o efeito só aparece acima de 50 pedidos e `select count(*) from data_deletion_requests` = 0; além disso o badge é um número cru ao lado do título, não rotulado 'total', e o erro de leitura é tratado (:79-87 passa `erro={error}` para EstadoObjetoBanco), então não é KPI zerado apresentado como medição.

### Filtro de latência/custo não exclui linhas sem valor

`src/components/monitoring/AdvancedTraceFilters.tsx:220`

**Defeito.** As quatro faixas numéricas só avaliam a condição quando o campo não é nulo (`t.latency_ms != null && ...`), então traces com `latency_ms`/`cost_usd` nulos passam por qualquer faixa. `agent_traces.latency_ms` é nulo por padrão (coluna nullable, sem default).

**O que o usuário vê.** Usuário filtra 'Latência mín 1000 ms' para achar as execuções lentas e a lista continua trazendo traces sem latência medida misturados com os lentos, inflando o que ele lê como 'chamadas lentas'.

**Evidência.** src/components/monitoring/AdvancedTraceFilters.tsx:220-227 `if (filters.minLatency && t.latency_ms != null && t.latency_ms < Number(filters.minLatency)) return false;` (mesmo padrão para maxLatency, minCost, maxCost). Outro lado: banco (MCP FATOR X V2) `agent_traces.latency_ms`, `is_nullable = YES`, `column_default = null`.

**Correção.** Tratar nulo como fora da faixa quando o filtro estiver preenchido (`if (filters.minLatency && (t.latency_ms == null || t.latency_ms < Number(...))) return false;`).

**Refutador.** src/components/monitoring/AdvancedTraceFilters.tsx:220-227 confere literalmente: as quatro faixas têm a guarda `t.latency_ms != null` / `t.cost_usd != null` antes da comparação, então nulo passa por qualquer faixa. Banco: agent_traces.latency_ms is_nullable=YES, column_default=null (cost_usd tem default 0). Consumidor: src/pages/MonitoringPage.tsx:99. Efeito pequeno (lista com traces sem medição junto dos lentos), daí baixo.

### "Regra removida" sem conferir se o DELETE pegou alguma linha

`src/components/monitoring/AlertRulesPanel.tsx:68`

**Defeito.** handleDeleteRule/handleToggleRule chamam o serviço e mostram toast de sucesso sem checar linhas afetadas; o serviço faz `.delete().eq('id', id)` / `.update(...).eq('id', id)` sem filtro de workspace e só propaga `error`. Quando a policy por workspace não deixa a linha ser apagada, PostgREST responde 204 sem erro: aparece "Regra removida" e, logo depois, o `invalidateQueries` traz a regra de volta à lista.

**O que o usuário vê.** Em Monitoramento (src/pages/MonitoringPage.tsx:726) o usuário clica na lixeira de uma regra de alerta: vê "Regra removida", mas a linha reaparece na própria tela quando a lista recarrega. O mesmo vale para o checkbox de habilitar/desabilitar, que nem toast tem — o checkbox volta sozinho ao estado antigo.

**Evidência.** src/components/monitoring/AlertRulesPanel.tsx:68-72 `const handleDeleteRule = async (id) => { await deleteAlertRule(id); queryClient.invalidateQueries(...); toast.success('Regra removida'); }`. Outro lado: src/services/monitoringService.ts:177-180 `const { error } = await supabaseExternal.from('alert_rules').delete().eq('id', id); if (error) throw error;` (sem `.select()`, sem `workspace_id`), contra a policy FOR ALL por workspace criada em supabase/migrations/20260401200000_implement_all_features.sql (tabela alert_rules, :178) e mantida em 20261129012000_alert_rules_banco.sql:11 ("alert_rules_all" já cobre FOR ALL por workspace).

**Correção.** Pedir `.select('id')` no delete/update e tratar retorno vazio como falha, mostrando erro em vez de sucesso.

**Refutador.** Código confere: src/components/monitoring/AlertRulesPanel.tsx:68-72 (`await deleteAlertRule(id); invalidateQueries; toast.success('Regra removida')`, sem try/catch e sem checar linhas) e src/services/monitoringService.ts:178-179 / :183-187 (delete e update por `id`, sem `.select()`). A evidência de policy do achado está ERRADA: não existe `alert_rules_all` no banco; pg_policy traz `alert_rules_member_delete` qual = `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)` — mais restritiva que a citada, o que mantém a conclusão (a listagem filtra por `workspace_id` em monitoringService.ts:145-148, então há linhas visíveis que o DELETE não alcança: membro não-admin de regra cujo user_id não é o dele; o botão de lixeira em AlertRulesPanel.tsx:208-215 não tem gate de permissão). Rebaixado para baixo: `select count(*) from public.alert_rules` → 0 (medido), então hoje nenhuma regra é listada e o clique não existe. Consumidor: src/pages/MonitoringPage.tsx:726.

### Sem workspace resolvido, a tela diz "Nenhuma regra criada" em vez de erro

`src/components/monitoring/AlertRulesPanel.tsx:172`

**Defeito.** `listAlertRules` devolve `{data: [], total: 0}` quando o resolvedor de workspace não acha workspace do usuário — sem erro. O painel só olha `rules.length === 0` e renderiza a mensagem de lista vazia, então o bloqueio de permissão/filiação é apresentado como "você ainda não tem regras".

**O que o usuário vê.** Usuário recém-convidado (ou sem linha em workspace_members) abre Monitoramento: lê "Nenhuma regra criada" e cria uma regra; a criação falha com "Workspace não identificado" e ele não entende por quê — a tela tinha acabado de afirmar que a lista estava simplesmente vazia.

**Evidência.** src/services/monitoringService.ts:142-143 `const workspaceId = await resolveWorkspaceIdAtual(); if (!workspaceId) return { data: [] as Array<Record<string, unknown>>, total: 0 };` contra src/components/monitoring/AlertRulesPanel.tsx:172-175 `rules.length === 0 ? <p>Nenhuma regra criada. Alertas de budget são automáticos via trigger.</p>` (o `QueryErrorState` de :81 nunca dispara, porque não houve erro).

**Correção.** Distinguir "sem workspace" de "sem regras" — o serviço deve sinalizar o caso (erro ou flag) e a tela mostrar a mensagem correta.

**Refutador.** Conferido em src/services/monitoringService.ts:142-143 (`const workspaceId = await resolveWorkspaceIdAtual(); if (!workspaceId) return { data: [], total: 0 };` — sem erro) contra src/components/monitoring/AlertRulesPanel.tsx:172-175 ("Nenhuma regra criada") e :81, onde o QueryErrorState só dispara com `error` da query, que nunca vem nesse caminho. O cenário é real: resolveWorkspaceIdAtual (src/hooks/useCurrentWorkspace.ts:47-53 → resolveWorkspaceId :27-38) só devolve null quando o usuário não tem linha em workspace_members, e o banco tem 1 de 12 usuários nessa situação (medido via MCP: users 12, workspace_members 12, sem_workspace 1). Gravidade baixo: é mensagem enganosa, e ao criar a regra o usuário recebe o erro correto ("Workspace não identificado", monitoringService.ts:164-165, com toast em AlertRulesPanel.tsx:61-62).

### Custo estimado exibido como "US$ NaN"

`src/components/monitoring/GenAIProtocolPanel.tsx:268`

**Defeito.** `estimateCost` devolve `Number.NaN` quando a edge falha e o modelo nao esta na tabela local. O painel so testa `cost !== null`, entao `cost.toFixed(6)` imprime "NaN" dentro do rotulo "Custo estimado".

**O que o usuário vê.** Tela Monitoramento (src/pages/MonitoringPage.tsx:742), bloco GenAI: o campo "Modelo" e texto livre; com um id que a tabela local nao cobre e a edge `cost-calculator` indisponivel (429 do rate limit "heavy", 401 de sessao expirada ou rede fora), clicar "Estimar custo" mostra "Custo estimado: US$ NaN (2000 tokens)" sem nenhum aviso de erro.

**Evidência.** GenAIProtocolPanel.tsx:265-272 `{cost !== null && (... <strong>US$ {cost.toFixed(6)}</strong> ...)}` | src/lib/otel-genai.ts:127-130 `logger.warn('estimateCost: modelo sem preco na fonte unica e edge cost-calculator indisponivel', { model }); return Number.NaN;`

**Correção.** Tratar `Number.isNaN(value)` no `handleEstimateCost`: nao setar o estado e avisar "preco desconhecido para este modelo".

**Refutador.** Confirmado nos dois arquivos: otel-genai.ts:127-130 `logger.warn('estimateCost: modelo sem preco na fonte unica e edge cost-calculator indisponivel'...); return Number.NaN;` e GenAIProtocolPanel.tsx:265-271 renderiza sob `cost !== null` com `cost.toFixed(6)` — NaN passa pela guarda. O campo Modelo é mesmo texto livre (GenAIProtocolPanel.tsx:172-175 `<Input ... onChange={(e) => setModel(e.target.value)}`), e o `catch` de handleEstimateCost (:108-117) não ajuda porque a função resolve em vez de rejeitar. Gravidade baixo está certa: precisa de modelo fora da tabela E da edge fora do ar, num painel de demonstração de protocolo (MonitoringPage.tsx:741).

### Waterfall de spans abre recolhido ao trocar de trace, apesar de defaultExpanded

`src/components/monitoring/SpanTreeView.tsx:220`

**Defeito.** `expanded` é inicializado uma única vez com `allExpandedIds` calculado no primeiro render. Quando a prop `spans` muda sem o componente desmontar, os novos `span_id` não estão no conjunto e a árvore inteira renderiza recolhida, ignorando `defaultExpanded = true`. Não há efeito que ressincronize o estado com `allExpandedIds`.

**O que o usuário vê.** Tela: `/traces` (TracesTimelinePage) → painel direito, aba "Waterfall". O usuário clica no trace A e vê a árvore expandida; clica no trace B na mesma lista e o waterfall mostra só os spans raiz, com os filhos escondidos — precisa reexpandir nó a nó. Como a seleção troca `selected.spans` sem desmontar o `SpanTreeView` (`TracesTimelinePage.tsx:507-511`, sem `key`), o estado do trace A permanece.

**Evidência.** src/components/monitoring/SpanTreeView.tsx:208-222 `const allExpandedIds = useMemo(... , [tree]);` seguido de `const [expanded, setExpanded] = useState<Set<string>>(defaultExpanded ? allExpandedIds : new Set());` — o `useMemo` recalcula, o `useState` não. Consumo: src/pages/TracesTimelinePage.tsx:507-511 `<SpanTreeView spans={selected.spans} traceStartTime={selected.start_time} traceDurationMs={selected.duration_ms} />`.

**Correção.** Passar `key={selected.trace_id}` no consumidor, ou sincronizar com `useEffect(() => { if (defaultExpanded) setExpanded(allExpandedIds); }, [allExpandedIds, defaultExpanded])`.

**Refutador.** SpanTreeView.tsx:207-217 recalcula `allExpandedIds` por `useMemo([tree])` e :220-222 inicializa `useState` uma única vez com esse Set; não há efeito de ressincronização e `toggle` (:224-231) só muta a partir do estado anterior. Consumidor sem `key`: TracesTimelinePage.tsx:507-511 passa `spans={selected.spans}` dentro da mesma aba, então trocar de trace mantém o Set do trace anterior e nenhum `span_id` novo bate → árvore recolhida. Medio para baixo: é atrito de navegação, não número errado nem dado perdido.

### Painel anuncia INP entre as métricas, mas INP nunca é coletado

`src/components/monitoring/WebVitalsPanel.tsx:125`

**Defeito.** O subtítulo e o `VITAL_CONFIG` prometem INP (Interaction to Next Paint), e o grid sempre renderiza um card INP, mas `collectMetrics` não coleta nada para ele — não há observer de `event`/`first-input` nem qualquer escrita em `collected.INP`. O card fica com "—" permanente em todo navegador.

**O que o usuário vê.** Monitoramento › Web Vitals: o card INP nunca sai de "—", mesmo depois de o usuário interagir com a página e clicar no botão de recarregar as métricas.

**Evidência.** WebVitalsPanel.tsx:125 `Performance real do navegador — CLS, INP, LCP, FCP, TTFB`; :33 `INP: { label: 'Interaction to Next Paint', unit: 'ms', good: 200, poor: 500, ... }`; :63-107 em `collectMetrics` só existem atribuições para `collected.TTFB`, `.FCP`, `.LCP`, `.CLS` e `.HEAP` — nenhuma para `collected.INP`.

**Correção.** Coletar INP com PerformanceObserver sobre entradas `event` (ou usar a lib web-vitals, que o projeto já pode importar) — ou tirar INP do subtítulo e do VITAL_CONFIG enquanto não for medido.

**Refutador.** Confirmado. WebVitalsPanel.tsx:125 diz "Performance real do navegador — CLS, INP, LCP, FCP, TTFB", :33 declara INP no VITAL_CONFIG e o grid de :137-160 percorre todo o VITAL_CONFIG, sempre renderizando o card INP. Em `collectMetrics` (:63-107) as únicas atribuições são `collected.TTFB` (:72), `.FCP` (:79), `.LCP` (:87), `.CLS` (:95) e `.HEAP` (:102) — não há PerformanceObserver de `event`/`first-input` nem qualquer escrita em `collected.INP`, então o card fica em "—" para sempre. Peso baixo: o "—" não mente sobre o valor; o que mente é o subtítulo que promete a métrica.

### Erro de consulta do OpenClaw é renderizado dentro do Badge do header

`src/components/openclaw/OpenclawStatusBadge.tsx:54`

**Defeito.** Quando a consulta de health falha, um `QueryErrorState` (card em bloco, com `role="alert"` e botão 'Tentar de novo') é renderizado dentro do `<Badge>`, junto com o texto 'OpenClaw Offline' — o badge do cabeçalho estoura de tamanho e vira um cartão de erro embutido.

**O que o usuário vê.** A edge `openclaw-proxy` fica fora do ar; em vez de um badge vermelho 'OpenClaw Offline', o usuário vê o cabeçalho deformado com um card de erro e um botão dentro da pílula de status.

**Evidência.** src/components/openclaw/OpenclawStatusBadge.tsx:40-66 — `<Badge variant="outline" ...>` envolvendo :54-55 `{erroConsulta ? (<QueryErrorState error={erroConsulta} onRetry={recarregar} />) : ...}`; o QueryErrorState em `variant='block'` (padrão) é um `div` com padding e `<Button>` (src/components/shared/QueryErrorState.tsx:84-100).

**Correção.** No erro, manter o badge (ícone XCircle + 'OpenClaw Offline') e mover o QueryErrorState para fora do Badge, ou usar `variant="inline"` fora da pílula.

**Refutador.** Conferido: src/components/openclaw/OpenclawStatusBadge.tsx:40-66 — o `<Badge variant="outline">` envolve :54-55 `{erroConsulta ? (<QueryErrorState error={erroConsulta} onRetry={recarregar} />) : ...}` e ainda imprime o rótulo em :65; o QueryErrorState sem `variant` cai no bloco padrão (src/components/shared/QueryErrorState.tsx:84-100: div com padding, role=alert e `<Button>`), e `retry:false` (:21) garante que o estado de erro aparece no primeiro fracasso. É defeito de apresentação (pílula do cabeçalho virando cartão), não de camada de dados — por isso baixo. Não está documentado nos achados de 2026-12.

### Totais do Oracle somados sobre as ultimas 50 sessoes e rotulados como acumulado

`src/components/oracle/OracleAnalyticsPanel.tsx:140`

**Defeito.** A consulta traz no maximo 50 linhas (`.limit(50)` em fetchOracleHistory) e o painel soma esse recorte em "Custo Total", "Sessoes", "Confianca" e "Latencia", com subtitulo "Metricas consolidadas ... e custo acumulado do conselho". Passando de 50 sessoes, o custo exibido e menor que o real e "Sessoes" congela em 50.

**O que o usuário vê.** Tela Oracle (OraclePage:145): apos 50+ consultas ao conselho, o card "Custo Total" para de crescer e a decisao de orcamento e tomada sobre um valor truncado apresentado como total.

**Evidência.** OracleAnalyticsPanel.tsx:83-89 (`totalQueries = history.length`, `totalCost = history.reduce(...)`), :113-115 ("custo acumulado do conselho de especialistas"), :139-142 (cards) | src/lib/oracleHistory.ts:74-78 `.from('oracle_history').select('*').order('created_at', { ascending: false }).limit(50)`

**Correção.** Agregar no banco (sum/count sobre oracle_history) para os cards de topo e manter o limite de 50 apenas para a tabela por modo.

**Refutador.** Código confere: oracleHistory.ts:78 `.limit(50)` e OracleAnalyticsPanel.tsx:83-89 somando `history` inteiro, com o subtítulo "custo acumulado do conselho de especialistas" em :113 e os cards em :139-142 ('Sessões', 'Custo Total'). Mas é latente duas vezes: oracle_history tem 0 linhas (MCP), então o efeito só começa na 51ª sessão do conselho; e `totalTokens` já busca agregado fora (`serviceStats`), o que mostra que o truncamento é do recorte, não da intenção. Baixo, não médio.

### Filtro de data do histórico do Oráculo compara data local como se fosse UTC

`src/components/oracle/OracleHistory.tsx:169`

**Defeito.** O `<Input type="date">` entrega 'AAAA-MM-DD' (data local do usuario) e o valor vai cru para `.gte('created_at', dateFrom)`; o Postgres converte para meia-noite UTC. Em UTC-3 a janela comeca as 21h do dia anterior.

**O que o usuário vê.** Tela /oraculo > Filtros: o usuario filtra 'a partir de 10/12' e aparecem consultas feitas em 09/12 a noite (21h-23h59 locais), bagunçando conferencia de custo por dia.

**Evidência.** OracleHistory.tsx:165-170 `<Input type="date" value={filters.dateFrom || ''} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value || undefined }))} />` — do outro lado, src/lib/oracleHistory.ts:82 `if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);` contra `oracle_history.created_at timestamptz`.

**Correção.** Converter a data escolhida para o instante local correspondente antes de enviar (`new Date(`${dateFrom}T00:00`).toISOString()`).

**Refutador.** Confirmado nos dois lados: OracleHistory.tsx:165-170 manda o valor cru do `<Input type="date">` para filters.dateFrom e oracleHistory.ts:82 `query.gte('created_at', filters.dateFrom)` contra oracle_history.created_at timestamptz. No banco, `current_setting('TimeZone')` = UTC e `'2026-12-10'::timestamptz` = 2026-12-10T00:00:00+00 — em UTC-3 a janela comeca as 21h do dia anterior, como o achado diz. Mantenho baixo.

### Bloco de status 'em execução' duplicado no input do Oracle

`src/components/oracle/OracleInputArea.tsx:247`

**Defeito.** O mesmo bloco condicional `store.isRunning && (...)` com spinner, `stageLabel` e 'Pressione ESC para cancelar' aparece duas vezes, com o mesmo comentário, separado apenas pelo bloco de erro.

**O que o usuário vê.** Tela: Oracle (`src/pages/OraclePage.tsx`), card de entrada. Ao convocar o conselho, o usuário vê duas linhas idênticas de status empilhadas (estágio + 'Pressione ESC para cancelar') enquanto a consulta roda.

**Evidência.** src/components/oracle/OracleInputArea.tsx:214-227 e :246-259 — blocos idênticos, ambos precedidos pelo comentário `{/* Progress and status alerts */}`, com `{store.stageLabel}` e 'Pressione ESC para cancelar'.

**Correção.** Remover o segundo bloco (linhas 246-259).

**Refutador.** Confirmado por leitura direta: src/components/oracle/OracleInputArea.tsx:214-227 e :246-259 são blocos idênticos `{store.isRunning && (...)}`, ambos precedidos do mesmo comentário `{/* Progress and status alerts */}`, com `{store.stageLabel}` e 'Pressione ESC para cancelar', separados só pelo bloco de erro de :229-244. Enquanto a consulta roda a tela empilha duas linhas de status iguais. Não é camada de dados, mas é duplicação visível, não estilo.

### Erro ao carregar a lista de agentes do experimento é renderizado fora do modal e fica inacessível

`src/components/prompts/CreateExperimentDialog.tsx:94`

**Defeito.** `QueryErrorState` está como filho direto de `<Dialog>` (Radix `Dialog.Root`, que não cria DOM e renderiza o filho no lugar da árvore), enquanto o conteúdo do modal vai para o portal via `DialogContent`. O banner de erro e o botão "Tentar novamente" aparecem na página de fundo, cobertos pelo overlay do modal — sem clique possível enquanto o dialog estiver aberto.

**O que o usuário vê.** Prompts → "Novo experimento A/B": se a consulta de agentes falhar (RLS, rede), dentro do modal o usuário vê apenas o select "Selecione…" vazio, sem explicação, e não consegue nem ler nem clicar no retry que ficou atrás do overlay. Conclui que não há agentes cadastrados.

**Evidência.** CreateExperimentDialog.tsx:91-99 `<Dialog ...>` → `{erroConsulta && (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)}` antes de `<DialogContent ...>`; src/components/ui/dialog.tsx:7 `const Dialog = DialogPrimitive.Root;` e :11 `const DialogPortal = DialogPrimitive.Portal;` (DialogContent é portalizado).

**Correção.** Mover o `{erroConsulta && <QueryErrorState .../>}` para dentro de `<DialogContent>`, acima do formulário.

**Refutador.** Confirmado. CreateExperimentDialog.tsx:91-99: `<Dialog open={open} ...>` tem `{erroConsulta && (<QueryErrorState error={erroConsulta} onRetry={recarregar} />)}` (:94-98) como irmão de `<DialogContent>` (:99). src/components/ui/dialog.tsx:7 `const Dialog = DialogPrimitive.Root` (provider, não cria DOM nem portal) e :33-50 mostram que `DialogContent` é envolvido por `DialogPortal` + `DialogOverlay` com `z-50`, logo o banner fica no fluxo da página de fundo, sob o overlay. A query é `enabled: open` (:46), então o erro só existe com o dialog aberto — exatamente o momento em que o retry fica inalcançável. Gravidade 'baixo' está correta.

### Falha de leitura dos forks vira "Nenhum fork ainda"

`src/components/replay/ForkHistoryPanel.tsx:42`

**Defeito.** `replayForkService.list()` captura qualquer erro (RLS, rede, 5xx) e devolve `[]`. O painel não distingue lista vazia de consulta que falhou e renderiza a mensagem de estado vazio com instrução de uso.

**O que o usuário vê.** Tela Replay & Fork: com sessão expirada, RLS negando ou rede caída, o usuário que já tem forks lê "Nenhum fork ainda. Selecione um step e clique em Fork." — conclui que perdeu os forks e refaz o trabalho, em vez de ver um erro para reautenticar/recarregar.

**Evidência.** src/components/replay/ForkHistoryPanel.tsx:42-46 `{!loading && forks.length === 0 && (<div ...>Nenhum fork ainda...`; src/services/replayForkService.ts:52-56 `if (error) { logger.error("[replayForkService.list]", error); return []; }`.

**Correção.** Propagar o erro (ou devolver `{data, error}`) e dar ao painel um estado de falha distinto do vazio.

**Refutador.** O código é o que o achado diz: src/components/replay/ForkHistoryPanel.tsx:42-46 renderiza 'Nenhum fork ainda. Selecione um step e clique em Fork.' só com `!loading && forks.length === 0`, e src/services/replayForkService.ts:52-56 engole qualquer erro e devolve []; o consumidor (src/pages/ReplayForkPage.tsx:111-116 loadForks) não tem como distinguir — não há QueryErrorState nem toast nesse caminho. Baixo o peso de alto para baixo: o cenário do achado ('o usuário que já tem forks') é hoje impossível, porque o insert nunca passa (achado 2) e replay_forks tem 0 linhas — com ou sem erro de leitura a tela mostra a mesma coisa. É dívida de padrão, sem diferença observável hoje.

### Contagem de adicoes/remocoes do diff de estado e errada quando uma chave entra ou sai

`src/components/replay/StateDiff.tsx:20`

**Defeito.** O diff compara as duas serializacoes LINHA A LINHA pelo indice. Inserir ou remover uma chave desloca todas as linhas seguintes, que passam a ser contadas como removidas e adicionadas. Os numeros no cabecalho sao apresentados como medicao da mudanca.

**O que o usuário vê.** Tela de Replay/Fork (src/pages/ReplayForkPage.tsx:457): um passo que apenas acrescentou um campo no inicio do estado (objeto de 40 linhas) aparece como "~39 adicoes / ~39 remocoes" e praticamente todo o JSON pintado como alterado — quem investiga uma execucao nao consegue ver o que de fato mudou.

**Evidência.** StateDiff.tsx:16-29 `const max = Math.max(beforeLines.length, afterLines.length); for (let i = 0; i < max; i++) { const b = beforeLines[i]; const a = afterLines[i]; if (b === a ...) }` e :35-38 `added: lines.filter(l => l.type === "add").length` | ReplayForkPage.tsx:457 `<StateDiff before={current.state_before} after={current.state_after} />`

**Correção.** Usar diff por LCS (ou comparar por caminho de chave no objeto) em vez de alinhamento posicional.

**Refutador.** Código confere linha a linha: StateDiff.tsx:19-29 alinha `beforeLines[i]` com `afterLines[i]` por índice, sem LCS, e StateDiff.tsx:36-37 conta os rótulos 'adições'/'remoções' a partir desse alinhamento; ReplayForkPage.tsx:457 consome. Rebaixei de médio para baixo: `forensic_snapshots`, a tabela que alimenta `current` (ReplayForkPage.tsx:82-84), tem 0 linhas em produção, então nenhum usuário vê esse diff hoje; e as abas 'Before'/'After' da mesma tela (ReplayForkPage.tsx:467-470) mostram o estado real, então o dado não é corrompido — o que degrada é a leitura do diff.

### Qualquer falha nos bloqueios de login e mostrada como 'Sem permissão: requer administrador'

`src/components/security/AccountLockoutsPanel.tsx:75`

**Defeito.** O componente trata todo `error` da query como 42501. Timeout, queda de rede, RPC ausente (o repo tem historico de RPC declarada e nao aplicada) ou qualquer outro codigo viram a mesma frase de permissao — exatamente o que `classificarErro` existe para evitar, e que este painel nao usa (ao contrario de RateLimitInsightsPanel, que usa `EstadoObjetoBanco`).

**O que o usuário vê.** Tela /security: o admin do workspace ve 'Sem permissão para ver os bloqueios: requer administrador do workspace' quando na verdade a chamada caiu por rede/indisponibilidade; ele conclui que perdeu acesso e nao investiga a causa real, e contas bloqueadas ficam presas.

**Evidência.** AccountLockoutsPanel.tsx:75-78 `) : error ? (<p ...>Sem permissão para ver os bloqueios: requer administrador do workspace.</p>` — do outro lado, src/lib/postgrestAvailability.ts:42-53 `classificarErro` distingue 'ausente' (42P01/42883/PGRST202…), 'sem_permissao' (42501) e `null` (erro de verdade), e src/services/accountLockoutService.ts:25-28 repassa o erro cru.

**Correção.** Usar `classificarErro`/`EstadoObjetoBanco` como os demais paineis de /security e so falar em permissao quando o codigo for 42501.

**Refutador.** O codigo e esse mesmo: AccountLockoutsPanel.tsx:75-78 `) : error ? (<p ...>Sem permissão para ver os bloqueios: requer administrador do workspace.</p>` cobre qualquer erro, com `retry: false` em :31 e accountLockoutService.ts:25-28 repassando o erro cru; classificarErro existe em src/lib/postgrestAvailability.ts e o painel vizinho (RateLimitInsightsPanel.tsx:116-126) usa EstadoObjetoBanco. Rebaixo de medio para baixo: a leitura falha nos dois casos e o que muda e so o texto da mensagem — nenhum dado errado e apresentado como medicao e nenhuma acao destrutiva depende disso.

### Cobertura LGPD conta guardrail e trilha de auditoria duas vezes, inflando o percentual

`src/components/security/ComplianceFrameworks.tsx:44`

**Defeito.** `extrasLgpd` soma +1 ao numerador e ao denominador para "guardrail ativo" e "tem log de auditoria", mas esses mesmos dois controles já estão dentro de `getSecurityPosture()` (checks `guardrails` e `audit`) e portanto já entram em `checksPassados`/`checksTotal`. O mesmo controle é contado duas vezes, e como o extra entra sempre como acerto, o resultado é uma média puxada para cima: o percentual LGPD fica sistematicamente maior que a base medida, nunca menor.

**O que o usuário vê.** O dono abre Segurança › aba Compliance. Com 4 de 6 controles de postura aprovados (67% reais, o que a barra GDPR mostra), o card LGPD exibe 75% — porque guardrail e audit log foram contados de novo. O rodapé logo abaixo diz "Base medida: 4 de 6 controles de postura verificados", que não fecha com os 75% do card ao lado.

**Evidência.** ComplianceFrameworks.tsx:39-48 `const checksPassados = itensPostura.filter((c) => c.status === 'pass').length; ... const extrasLgpd = [hasGuardrails, hasLogs].filter(Boolean).length; const lgpd = checksTotal + extrasLgpd > 0 ? Math.round(((checksPassados + extrasLgpd) / (checksTotal + extrasLgpd)) * 100) : 0;` — onde `hasGuardrails` vem de :27-28 e `hasLogs` de :33-34. Outro lado (mesmos controles já na postura): src/services/securityService.ts:444-452 `const guardrails = await listGuardrailPolicies(); const enabled = guardrails.filter((g) => g.is_enabled === true).length; checks.push({ id: 'guardrails', ..., status: enabled > 0 ? 'pass' : 'warn' })` e :501-508 `const logs = await getAuditLog({ limit: 1 }); checks.push({ id: 'audit', ..., status: logs.length > 0 ? 'pass' : 'warn' })`.

**Correção.** Usar só `checksPassados/checksTotal` para LGPD também, ou somar como extra apenas um controle que não esteja na postura — e não somar ao denominador um item que entra garantido como acerto.

**Refutador.** Conferi a aritmética e os dois lados. ComplianceFrameworks.tsx:39-48: `checksPassados`/`checksTotal` vêm de getSecurityPosture() e `extrasLgpd = [hasGuardrails, hasLogs].filter(Boolean).length` entra em numerador E denominador. hasGuardrails (:27-28) e hasLogs (:33-34) são os mesmos sinais dos checks de postura: securityService.ts:443-452 (`id:'guardrails'`, pass se `enabled > 0`) e :502-508 (`id:'audit'`, pass se `logs.length > 0`). Somar k a p e a t com p<t sempre puxa o percentual para cima, nunca para baixo, e o rodapé :106-111 imprime a base real ao lado (não fecha com o card). Derrubo a gravidade para baixo: a métrica inteira é heurística auto-declarada, sem mapeamento controle→evidência, e docs/auditoria-funcionalidades-2026-11/07-seguranca-compliance.md:58 e auditoria-estado-2026-08/06-componentes-a.md:72 já registram "percentuais inventados por fórmula" — a fórmula citada lá (`postureScore + 10`) é a antiga, então a contagem dupla em si é nova, mas o defeito de fundo já está documentado.

### Paineis de rate limit mostram o recorte de 50 linhas como se fosse a contagem do periodo

`src/components/security/RateLimitInsightsPanel.tsx:98`

**Defeito.** As tres listas pedem `.limit(PAGINA)` (50) e o cabecalho exibe `contagem={linhas.length}` num badge, sem nenhuma marca de truncamento nem total do servidor (as queries nem pedem `count`). Com mais de 50 registros o painel sempre diz 50.

**O que o usuário vê.** Tela /security: num ataque com 400 IPs bloqueados ou 2.000 tentativas de login falhas, o badge mostra '50' e a lista acaba ali; quem decide se ha incidente le um numero que nao e o volume real.

**Evidência.** RateLimitInsightsPanel.tsx:98 `contagem={temDado ? linhas.length : undefined}` (idem :171 e :233) — do outro lado, src/services/rateLimitInsightsService.ts:26 `export const PAGINA = 50;` e :90 / :106 / :124 `.limit(PAGINA)` sem `{ count: 'exact' }`.

**Correção.** Pedir `select(..., { count: 'exact' })`, devolver o total em `Leitura` e exibir '50 de N' (ou '50+') no badge.

**Refutador.** Conferi: RateLimitInsightsPanel.tsx:98, :171 e :233 passam `contagem={temDado ? linhas.length : undefined}`; rateLimitInsightsService.ts:26 `PAGINA = 50` e :90/:106/:124 `.limit(PAGINA)` com select sem `{ count: 'exact' }`. Entao com mais de 50 registros o badge trava em 50 e nada marca truncamento. Rebaixo de medio para baixo porque o badge fica colado na lista e conta o que esta listado — nenhum rotulo diz 'total do periodo'; o defeito real e a ausencia de marca de corte, nao um total inventado.

### Falha de rede/RLS no carregamento de alertas vira "Sistema Íntegro"

`src/components/security/SecurityMonitoringPanel.tsx:82`

**Defeito.** O catch de loadAlerts só chama `logger.error` e o `finally` desliga o loading. O estado `alerts` continua `[]`, e o render não distingue erro de ausência de alerta: desenha o mesmo escudo verde de sistema saudável.

**O que o usuário vê.** Queda de rede, token expirado ou erro 500 do PostgREST enquanto o painel carrega: o usuário vê "Sistema Íntegro / Nenhum alerta detectado" em vez de "falha ao carregar". Não há botão de nova tentativa que informe o erro (o ícone de Filter só repete a mesma consulta muda). Tela: src/pages/SecurityPage.tsx:363.

**Evidência.** src/components/security/SecurityMonitoringPanel.tsx:82-87 `} catch (err) { logger.error('Failed to load alerts', err); } finally { setLoading(false); }` — nenhum `setError`; :164-172 renderiza o estado "Sistema Íntegro" só por `alerts.length === 0`.

**Correção.** Guardar o erro em estado e renderizar `QueryErrorState` (já usado em src/components/monitoring/AlertRulesPanel.tsx:81) quando a carga falhar.

**Refutador.** Conferido em SecurityMonitoringPanel.tsx:82-86 (`catch (err) { logger.error('Failed to load alerts', err); } finally { setLoading(false); }` — sem setError, sem toast) contra o render :164-172, que desenha ShieldCheck/"Sistema Íntegro"/"Nenhum alerta detectado." apenas por `alerts.length === 0`. Não há QueryErrorState nem ErrorBoundary no caminho (o componente não usa react-query; está montado direto em src/pages/SecurityPage.tsx:363, dentro da coluna do TabsContent "overview"), e o botão de Filter (:150) só repete a mesma consulta. Rebaixado para baixo: a tela já exibe esse mesmo estado verde em operação normal (nenhuma linha é visível), então o erro não muda o que o usuário vê — o que fica é o silêncio do catch.

### Banner de Chaos Engineering some em qualquer falha de leitura

`src/components/shared/ChaosBanner.tsx:23`

**Defeito.** O `catch` do polling zera o contador (`setActiveCount(0)`), e `activeCount === 0` faz o componente renderizar `null`. Qualquer falha — `getWorkspaceId()` rejeitando, rede, RLS — apaga o aviso em vez de sinalizar que o estado é desconhecido. É um aviso de segurança operacional: o silêncio é lido como 'nenhum experimento ativo'.

**O que o usuário vê.** Qualquer tela do app (o banner é montado global em src/App.tsx:206). Há experimentos de chaos injetando falha/latência em produção, a leitura de `chaos_experiments` falha num ciclo de 30s e o banner desaparece: o usuário passa a atribuir as falhas injetadas ao sistema, sem saber que há chaos ligado nem o atalho 'Gerenciar'.

**Evidência.** ChaosBanner.tsx:18-26 `try { const wsId = await getWorkspaceId(); const list = await listActiveChaosExperiments(wsId); if (!cancelled) setActiveCount(list.length); } catch { if (!cancelled) setActiveCount(0); }` · :36 `if (activeCount === 0) return null;` · outro lado: src/services/chaosService.ts:56-67 `listActiveChaosExperiments` lança em `error` (`if (error) throw error`), então o catch cobre falha real de consulta

**Correção.** Manter o último valor conhecido e exibir um estado 'não foi possível verificar o chaos' em vez de zerar.

**Refutador.** Conferi o arquivo inteiro: ChaosBanner.tsx:23-25 `catch { if (!cancelled) setActiveCount(0); }` e :36 `if (activeCount === 0) return null;` — exatamente o que o achado afirma; montado global em src/App.tsx:206. O outro lado também: chaosService.ts:56-67 `listActiveChaosExperiments` faz `if (error) throw error`, então o catch cobre falha real de consulta (e também `getWorkspaceId()`). Cenário é alcançável: há criação pela UI (src/pages/ChaosLabPage.tsx:75 `createChaosExperiment`). Rebaixo para baixo: exige a conjunção de chaos ativo + falha de leitura no ciclo de 30s, e `select count(*) from public.chaos_experiments` = 0 no banco oficial — com 0 experimentos o banner não apareceria de qualquer forma; a próxima iteração do polling (30s) restaura o valor correto.

### Widget de agente sem campo obrigatório derruba a tela de chat

`src/components/shared/GenerativeUI.tsx:117`

**Defeito.** Os widgets recebem `widget.data` (JSON emitido pelo agente) com asserção de tipo e sem validação. ProgressWidget faz `const { steps, current } = widget.data as { steps: string[]; current: number }` e chama `steps.map(...)` na linha seguinte: se o agente emitir `{"type":"progress","data":{}}` (ou com outra chave), é TypeError 'Cannot read properties of undefined (reading map)' durante o render. Mesmo padrão em TableWidget quando `rows` vem como objeto em vez de array (`rows.map` não é função). O parser a montante só confere que `type` é string e `data` é objeto — não valida campo nenhum — e StreamingChat renderiza GenerativeUI sem error boundary.

**O que o usuário vê.** Tela de chat de agente (src/pages/SmolagentPage.tsx via src/components/shared/StreamingChat.tsx:26): o agente responde com um bloco ```a2ui contendo um widget progress sem 'steps'; em vez de ignorar o widget, a mensagem quebra o render e o usuário perde a tela/conversa (React desmonta a árvore).

**Evidência.** GenerativeUI.tsx:117-121 `const { steps, current } = widget.data as { steps: string[]; current: number }; ... {steps.map((step, i) => (`; TableWidget em GenerativeUI.tsx:20 `const rows = (widget.data.rows || []) as Array<Record<string,string>>`; validação a montante em src/lib/a2ui.ts:24-30 `if (obj && typeof obj.type === 'string' && typeof obj.data === 'object' && obj.data !== null) widgets.push(obj as UIWidget)`; consumo em src/components/shared/StreamingChat.tsx:20-26 (`parseWidgets(content)` → `<GenerativeUI widgets={widgets} .../>`, sem boundary).

**Correção.** Validar a forma de cada widget em parseWidgets (descartar widget malformado, como já se faz com linha JSON inválida) ou usar defaults defensivos (`const steps = Array.isArray(data.steps) ? data.steps : []`) nos widgets.

**Refutador.** O código é como descrito: GenerativeUI.tsx:117 `const { steps, current } = widget.data as {...}` e :121 steps.map sem guarda (o dispatch 'progress' existe no switch, GenerativeUI.tsx:322); TableWidget.tsx (mesmo arquivo):20 `(widget.data.rows || [])` quebra se rows vier objeto; a2ui.ts:24-30 valida só type/data. MAS duas afirmações caem: (a) 'sem error boundary' é falso — App.tsx:190-196 SafePage envolve TODA página lazy em <ErrorBoundary>, que renderiza 'Algo deu errado' com retry (ErrorBoundary.tsx:59-76); o usuário perde a conversa, não o app; (b) o cenário depende de um agente emitir bloco ```a2ui malformado, e nada no sistema pede isso: `grep -rl a2ui supabase/functions` = 0 e docs/auditoria-2026-12-14/detalhe/L80203.md:96 registra 'nenhum agente é instruído a emitir bloco a2ui; sem uso medido'. Por isso baixo.

### Marcar notificação como lida devolve sucesso sem verificar se a linha mudou

`src/components/shared/NotificationBell.tsx:77`

**Defeito.** `markRead` faz UPDATE sem `.select()`/count: se a RLS barrar, o PostgREST devolve 0 linhas e nenhum erro, a função resolve como sucesso e o hook já abate o badge localmente. A policy de UPDATE exige `user_id = auth.uid()` (ou admin do workspace), enquanto a leitura é por `recipient_id` — linhas com `user_id` nulo aparecem no sino mas não podem ser atualizadas. `markAllRead`, no mesmo arquivo, faz o certo (`.select('id')`).

**O que o usuário vê.** Usuário clica na notificação, o ponto azul some e o contador cai; 30 segundos depois o poll refaz a consulta e a notificação volta como não lida — para sempre. Tela que consome: NotificationBell (header global).

**Evidência.** src/components/shared/NotificationBell.tsx:77 `onClick={() => isUnread && markOneRead(n.id)}`; src/hooks/useNotifications.ts:46-52 `await markRead(id); ... setUnreadCount((c) => Math.max(0, c - 1));`. Serviço: src/services/notificationEngineService.ts:142-148 `.update({ status: 'read', read_at: ... }).eq('id', id); if (error) throw error;` — sem `.select()`. Contraste: :212-221 `markAllRead` usa `.select('id')` e devolve a contagem. Banco (MCP FATOR X V2), policy `notifications_member_update`: USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, enquanto a leitura filtra `recipient_id`.

**Correção.** Fechar `markRead` com `.select('id')` e tratar 0 linhas como falha (toast + não abater o badge), igual ao `markAllRead`.

**Refutador.** Código confere: src/services/notificationEngineService.ts:142-148 `markRead` faz `.update({status:'read',...}).eq('id',id)` sem `.select()` nem count, contra :212-222 `markAllRead` com `.select('id')` devolvendo a contagem; o hook abate o badge sem conferir (src/hooks/useNotifications.ts:46-52); clique em NotificationBell.tsx:77. Policy conferida no banco: `notifications_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` enquanto a leitura filtra recipient_id. BAIXEI a gravidade: hoje o caminho é inalcançável — notifications tem 0 linhas e, pelo achado 1, o sino nunca lista nada, então o toast/badge falso só aparece depois que o achado 1 for corrigido. Não está documentado (o item de 04-CAMADA-DE-DADOS.md:900-912 cobre markAllRead/catch, não markRead).

### 'Marcar como lidas' não zera o badge dos alertas vindos do banco

`src/components/shared/NotificationsDrawer.tsx:268`

**Defeito.** Os alertas vindos de `alerts`/`agent_traces` são mapeados com `read: false` fixo e entram na contagem `uniqueUnread`, mas `markAllRead` só altera `realtimeNotifs` (estado local) e a store Zustand. Não existe escrita de 'lido' para essas linhas, e o cache do React Query mantém os dados depois de fechar o drawer.

**O que o usuário vê.** Sino de notificações. Com alertas não resolvidos de severidade error/critical, o usuário abre o drawer, clica em 'Marcar como lidas' (ou fecha o drawer, que chama a mesma função) e o badge vermelho continua com o mesmo número indefinidamente, a cada navegação — a ação não produz nenhum efeito observável para esses itens.

**Evidência.** NotificationsDrawer.tsx:77-85 `const alertNotifs: Notification[] = (alerts ?? []).map((a) => ({ ... read: false }))`; NotificationsDrawer.tsx:258-266 `const uniqueUnread = new Set([...notifications.filter((n) => !n.read && (n.level === 'error' || n.level === 'critical' || n.type === 'evaluation')).map((n) => n.id), ...])`; NotificationsDrawer.tsx:268-271 `const markAllRead = () => { setRealtimeNotifs((prev) => prev.map((n) => ({ ...n, read: true }))); markStoreRead(); };`.

**Correção.** Persistir o 'lido' (marcar `alerts.is_resolved`/`read_at` ou guardar os ids lidos localmente) e incluir esses ids no cálculo de `uniqueUnread`, para que a ação tenha efeito visível.

**Refutador.** Linhas conferidas: NotificationsDrawer.tsx:77-85 mapeia os alertas do banco com `read: false` fixo; :258-266 `uniqueUnread` conta `notifications` (que inclui `dbAlerts`, mesclados em :249-251) filtrando `!n.read` para error/critical/evaluation; :268-271 `markAllRead` só faz `setRealtimeNotifs(...read: true)` + `markStoreRead()`, e :278 chama a mesma função ao fechar — nenhuma escrita de 'lido' para essas linhas e nenhum id local guardado. Efeito descrito (badge não baixa) é real. Mantida gravidade baixa: `alerts` e `agent_traces` têm 0 linhas hoje, e a query só roda com o drawer aberto (`enabled: open`, :88).

### Barra de status afirma criptografia, região e saúde do sistema sem medir nada

`src/components/shared/SystemStatusIndicator.tsx:42`

**Defeito.** "Sistema Operacional" depende apenas de navigator.onLine (useNetworkStatus), que só diz que a placa de rede tem link. "Encriptação Ativa / TLS 1.3 / AES-256 GCM", "GCP-SA-1" e "v1.10.4-stable" são literais no código. A latência exibida é um HEAD em /favicon.ico — arquivo estático servido pelo CDN do front, não pela API/Supabase — apresentada ao lado do indicador de saúde como se fosse latência da plataforma.

**O que o usuário vê.** Com o Supabase fora do ar ou a sessão expirada (todas as telas de dados vazias e com erro), o rodapé continua verde dizendo "Sistema Operacional", "Encriptação Ativa" e "28ms". A mesma página pode exibir o SystemHealthBanner em "Sistema: Fora do ar" logo acima — dois indicadores contraditórios, e o que o usuário vê o tempo todo é o que não mede nada.

**Evidência.** src/components/shared/SystemStatusIndicator.tsx:12 `const isOnline = useNetworkStatus();`, :41-43 `{isOnline ? 'Sistema Operacional' : 'Offline'}`, :51-55 `<ShieldCheck /> <span>Encriptação Ativa</span> ... <TooltipContent>TLS 1.3 / AES-256 GCM</TooltipContent>`, :61-62 `<span>GCP-SA-1</span>`, :83 `<span>v1.10.4-stable</span>`, :20-21 `fetch('/favicon.ico', { method: 'HEAD', cache: 'no-store' }).then(() => setLatency(...))`. Contraste com a medição real em src/services/healthService.ts:40-53 (invoke da edge `health-check`), consumida por src/components/shared/SystemHealthBanner.tsx:34-39.

**Correção.** Alimentar o indicador com getSystemHealth (mesma query key 'system-health' do banner) e remover ou marcar como estáticos os selos de criptografia/região/versão.

**Refutador.** Todas as linhas conferem: SystemStatusIndicator.tsx:12 `useNetworkStatus()`, :41-43 'Sistema Operacional'/'Offline', :51-55 'Encriptação Ativa' + tooltip 'TLS 1.3 / AES-256 GCM', :61-62 'GCP-SA-1', :83 'v1.10.4-stable', :20-21 HEAD em /favicon.ico. É renderizado em toda tela (AppLayout.tsx:355) e a contradição com o banner é possível (MonitoringPage.tsx:248 renderiza SystemHealthBanner sob o mesmo layout). Baixei a gravidade porque não é camada de dados: os selos de criptografia/região/versão são decoração estática, e docs/auditoria-estado-2026-08/06-componentes-a.md:104 já classifica o par banner+indicador como IMPLEMENTADO_PARCIAL citando este arquivo. O que de fato engana é 'Sistema Operacional' vindo só de navigator.onLine.

### 'Hidratar do DB' mostra toast de sucesso com 0 skills quando a leitura falha

`src/components/skills/ProgressiveSkillLoaderPanel.tsx:47`

**Defeito.** `hydrateSkillsFromDB` trata qualquer erro de leitura de `agent_skills` como 0 (loga um warn e retorna 0, inclusive dentro de um try/catch externo que também devolve 0). O painel assume que o retorno é uma contagem válida e emite `toast.success`; o `catch` com `toast.error` nunca é alcançado.

**O que o usuário vê.** Painel 'Progressive Skill Loader' (aba de Skills). Com RLS negando `agent_skills` ou rede fora, o botão 'Hidratar do DB' devolve um toast VERDE '0 skill(s) hidratada(s) do banco', o badge continua '0 registrada(s)' e o simulador avisa 'Nenhuma skill registrada — hidrate do banco primeiro' num loop, sem nunca dizer que a consulta falhou.

**Evidência.** ProgressiveSkillLoaderPanel.tsx:46-53 `const count = await hydrateSkillsFromDB(); toast.success(`${count} skill(s) hidratada(s) do banco`); ... catch (e) { toast.error(...) }`. Outro lado — src/services/progressiveSkillLoader.ts:368-373 `if (error) { logger.warn('Failed to hydrate skills from DB — running in-memory only', { error: error.message }); return 0; }` e :395-398 `catch (e) { logger.warn(...); return 0; }`.

**Correção.** Fazer `hydrateSkillsFromDB` propagar o erro (ou devolver `{ count, error }`) e o painel só mostrar `toast.success` quando não houver erro; com `count === 0` sem erro, usar toast neutro.

**Refutador.** Confere: ProgressiveSkillLoaderPanel.tsx:47-48 `const count = await hydrateSkillsFromDB(); toast.success(...)`; progressiveSkillLoader.ts:369-373 (erro do PostgREST → `logger.warn` + `return 0`) e :396-398 (catch externo → `return 0`), então o `catch` com toast.error (painel :50-51) nunca é alcançado por falha de leitura. Reduzi para baixo: é painel de diagnóstico interno, `agent_skills` tem 0 linhas (medido via MCP) e o próprio ESTADO-ATUAL/auditoria já registra a feature como parcial e inoperante por falta de dado (docs/auditoria-estado-2026-08/06-componentes-a.md:22 — 'hydrateSkillsFromDB() traz 0 skills'), embora o toast verde em si não esteja documentado.

### Erro em useAgents/listSkills aparece como "Nenhum agente disponível" e ausência de sugestões

`src/components/skills/SkillAutoRecommendationsPanel.tsx:52`

**Defeito.** As três queries do painel (`useAgents`, `skills_all_for_auto_recs`, `installed_skills`) são desestruturadas só por `data`. Como `useAgents` e `listSkills` lançam em caso de erro, a falha fica invisível: o Select cai no texto "Nenhum agente disponível" e `recommendations` vira `[]` (porque `registry?.skills` é undefined), sem nenhum estado de erro ou retry.

**O que o usuário vê.** Skills Marketplace → "Auto-recomendações por agente". Com RLS/rede falhando, o operador lê "Nenhum agente disponível" — uma afirmação sobre o estado da conta — quando o que houve foi erro de consulta.

**Evidência.** src/components/skills/SkillAutoRecommendationsPanel.tsx:52 `const { data: agents } = useAgents();`, :55-59 `const { data: registry } = useQuery({ queryFn: () => listSkills({ limit: 100 }) })`, :70-71 `if (!registry?.skills || !activeAgent) return [];` e :220-224 `{(!agents || agents.length === 0) && (<div ...>Nenhum agente disponível</div>)}`. Outro lado — src/hooks/use-data.ts:9-14 (`if (error) throw error`) e src/services/skillsRegistryService.ts:55-56 (`if (error) throw error`).

**Correção.** Ler `error`/`isError` das queries e renderizar QueryErrorState (já usado em SkillsMarketplacePage) em vez do texto de lista vazia.

**Refutador.** Confere nas linhas citadas: SkillAutoRecommendationsPanel.tsx:52 `const { data: agents } = useAgents();`, :55-59 e :61-66 (as três queries desestruturam só `data`), :71 `if (!registry?.skills || !activeAgent) return [];` e :220-224 o texto 'Nenhum agente disponível'. Os serviços lançam: src/hooks/use-data.ts:13 `if (error) throw error` e skillsRegistryService.ts:56 idem. Verifiquei que não há tratamento em outro ponto: o QueryClient de src/App.tsx:169-187 só tem `onError` em mutations, não em queries, e a página que monta o painel (SkillsMarketplacePage.tsx:112) também não usa QueryErrorState — ou seja, a correção proposta cita errado ('já usado em SkillsMarketplacePage'; o componente aparece em SkillLibraryInstallPanel.tsx:165 e SkillsPickerPanel.tsx:108, não na página). Rebaixei para baixo: o caso exige falha de rede/RLS nas leituras de `agents`/`skill_registry`, que funcionam hoje, e a parte do painel que de fato está quebrada o tempo todo (installed_skills) é a do achado 2, já documentado.

### Falha ao carregar a demanda de skills é exibida como 'catálogo vazio'

`src/components/skills/SkillDemandPanel.tsx:148`

**Defeito.** O catch registra o log e dispara um toast transitório, mas deixa `rows` em `[]`; o corpo do painel então renderiza 'Nenhuma skill no catálogo ainda.' Depois que o toast some, a tela afirma um fato de negócio errado (catálogo vazio) onde houve falha de leitura, sem botão de nova tentativa no corpo.

**O que o usuário vê.** Tela de Skills → painel 'Demanda de skills': se a leitura de `skill_registry`/`template_skill_links` falhar (RLS, token, rede), o usuário vê por 3s um toast e depois um painel que diz que não existe nenhuma skill cadastrada — com os botões CSV/Reclassificar desabilitados, reforçando a leitura de 'não tem nada'.

**Evidência.** SkillDemandPanel.tsx:148-153 `} catch (error) { logger.error('fetchSkillDemand failed', ...); toast.error('Não foi possível carregar a demanda das skills.'); }` · :432-437 `) : visiveis.length === 0 ? (<p ...>{rows.length === 0 ? 'Nenhuma skill no catálogo ainda.' : 'Nenhuma skill nesse recorte...'}</p>)` || outro lado: src/services/skillDemandService.ts:53-60 (o service propaga o erro corretamente: `throw new Error(skillsResult.error.message)`)

**Correção.** Guardar o erro em estado e renderizar um estado de erro com retry (como o `QueryErrorState` usado em outros painéis) em vez do texto de catálogo vazio.

**Refutador.** Conferido: SkillDemandPanel.tsx:141-153 — no catch há `logger.error('fetchSkillDemand failed', ...)` e `toast.error('Não foi possível carregar a demanda das skills.')`, e `rows` permanece `[]`; o corpo em :431-437 então renderiza `rows.length === 0 ? 'Nenhuma skill no catálogo ainda.'`, sem retry. O service de fato propaga o erro (skillDemandService.ts), logo o problema é mesmo do painel. Consumidor real: src/pages/SkillHarvestPage.tsx:775. Não achei registro desse painel em docs/.

### "N instalações" no pipeline da biblioteca é soma de um recorte de 1000 linhas devolvida como total

`src/components/skills/SkillPipelineFlow.tsx:68`

**Defeito.** O card "Marketplace" exibe `overview.installs` como total de instalações do catálogo, mas o serviço soma `install_count` sobre no máximo 1000 linhas (`.limit(1000)`), enquanto todos os outros números do mesmo painel vêm de `count: 'exact'`. Passando de 1000 skills com instalação, o painel passa a subnotificar sem nenhum sinal — e o painel é explicitamente tratado como "mapa operacional, não ilustração" (comentário no topo do arquivo).

**O que o usuário vê.** Tela: `/skills` (`SkillLibraryPage.tsx:102`), card "Marketplace" do bloco "Pipeline da biblioteca". Hoje o defeito é latente: `select count(*) from skill_registry where is_public=true` → 72, e `... and install_count>0` → 0, então o número exibido é 0 e está correto. Passa a mentir assim que o catálogo cruzar 1000 skills públicas com instalação, e o card continuará dizendo "instalações" com a mesma cara de total exato dos demais (que usam contagem exata).

**Evidência.** src/components/skills/SkillPipelineFlow.tsx:68 `metric: \`${n(o?.installs)} instalações\`,`. Do outro lado: src/services/skillLibraryService.ts:102-114 `supabaseExternal.from('skill_registry').select('install_count').eq('is_public', true).gt('install_count', 0).limit(1000)` seguido de `reduce` — contra o comentário da própria interface em :34-35 ("Soma de instalações reportadas pelo catálogo") e contra `countSkills` (:48-54), que usa `count: 'exact', head: true`.

**Correção.** Somar no banco (RPC/`sum(install_count)` via view) ou paginar até o fim; enquanto isso, marcar o número como parcial quando a página volta cheia (1000 linhas).

**Refutador.** SkillPipelineFlow.tsx:68 (`${n(o?.installs)} instalações`) e skillLibraryService.ts:102-107 (`.select('install_count').eq('is_public', true).gt('install_count', 0).limit(1000)`) + reduce em :111-114, contra `countSkills` com `count: 'exact', head: true` em :51-61 — contraste real dentro do mesmo painel. Medio para baixo: latente, como o próprio achado admite — MCP mediu `skill_registry` público = 72 e com install_count>0 = 0, o corte está a ~930 skills de distância. Não é duplicata do item de marketplaceService já documentado (04-CAMADA-DE-DADOS.md:1394-1402): outro serviço, outra tela.

### Remover fonte RAG do Slack mostra sucesso mesmo quando a RLS nao removeu nada

`src/components/slack/SlackRagSourcesPanel.tsx:105`

**Defeito.** A mutation `remove` so trata `error`; DELETE barrado por RLS devolve 0 linhas sem erro, entao `onSuccess` dispara "Fonte removida". Alem disso a mutation nao tem `onError`: quando ha erro de verdade, nada aparece na tela. As linhas sao criadas sem `user_id` (payload da mutation `upsert` so acrescenta workspace_id), logo a policy so autoriza o delete para owner/admin.

**O que o usuário vê.** Tela Configuracoes do Slack (src/pages/SlackSettingsPage.tsx:269): membro nao-admin clica na lixeira de um canal indexado -> toast verde "Fonte removida", a lista recarrega e o canal continua la.

**Evidência.** SlackRagSourcesPanel.tsx:105-107 `onClick={() => remove.mutate(s.id)}` | src/hooks/useSlackConfig.ts:408-417 `const { error } = await supabaseExternal.from('slack_rag_sources').delete().eq('id', id); ... onSuccess: () => { qc.invalidateQueries(...); toast.success('Fonte removida'); }` (sem onError) e :388-396 `const payload = { ...camposDaFonte, workspace_id: workspaceId }` (sem user_id) | banco: slack_rag_sources_member_delete qual = `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`; coluna user_id sem default

**Correção.** Pedir `count: 'exact'` no delete e tratar 0 linhas como falha, adicionar `onError` com toast e gravar `user_id` no insert.

**Refutador.** Parcialmente de pé. O que confirmei de verdade e sem condição: useSlackConfig.ts:408-416 a mutation `remove` não tem `onError` — num erro real (rede, 4xx) o `onSuccess` não roda, nenhum toast aparece e o único sinal é o botão sair de `disabled`; é falha silenciosa. O resto cai: o delete sem count (useSlackConfig.ts:409-410) e o upsert sem user_id (:386-388, payload = campos + workspace_id) só produzem o 'toast verde mentiroso' para membro não-dono e fora de ('owner','admin') — inexistente hoje (12 membros, 11 donos 'admin' + 1 'workspace_admin') — e slack_rag_sources tem 0 linhas em produção, ou seja, não há nem fonte para clicar na lixeira em SlackRagSourcesPanel.tsx:105. Médio vira baixo.

### Totais da janela de SLO somam um recorte de 168 linhas e o contador diz "horas" contando linhas

`src/components/slo/SloHourlySeriesPanel.tsx:110`

**Defeito.** A view agrupa por (bucket_hour, user_id, agent_id), então uma hora rende tantas linhas quanto pares usuário×agente com tráfego. O service corta em `.limit(MAX_BUCKETS)` = 168 LINHAS, não 168 horas. Na janela de 7 dias com mais de um par, o corte engole a maior parte do período, e `totaisDaJanela` soma só o que sobrou e apresenta como total da janela ("N traces", "N erro(s)", "US$ X"), enquanto o badge "{linhas.length} horas" conta linhas. A chave da lista (`bucket_hour:agent_id`) também colide entre user_id diferentes.

**O que o usuário vê.** Observabilidade › SLO › Série horária, opção "últimos 7 dias": o badge anuncia "168 horas" e os totais apresentam custo e contagem de traces de uma fração do período como se fossem do intervalo inteiro — o dono compara com o card de SLO da janela cheia e os números não batem.

**Evidência.** src/services/sloHourlyService.ts:13 `export const MAX_BUCKETS = 168;` e :45-52 `.select('bucket_hour, agent_id, total_traces, ...').gte('bucket_hour', desde).order('bucket_hour', { ascending: false }).limit(MAX_BUCKETS)`. Outro lado: `pg_get_viewdef('public.slo_metrics_hourly')` → `GROUP BY (date_trunc('hour', created_at)), user_id, agent_id`. SloHourlySeriesPanel.tsx:62-66 `{linhas.length} hora{linhas.length === 1 ? '' : 's'}`; :109-114 os totais; :125 `key={`${l.bucket_hour}:${l.agent_id ?? 'todos'}`}`.

**Correção.** Agregar por hora (somar as linhas do mesmo bucket_hour) antes de exibir, ou buscar com limite proporcional ao grão e sinalizar na tela quando o recorte foi truncado.

**Refutador.** Confirmado em parte, com efeito hoje nulo. Verdadeiro: `pg_get_viewdef('public.slo_metrics_hourly')` termina em `GROUP BY (date_trunc('hour', created_at)), user_id, agent_id`, então uma hora rende N linhas; sloHourlyService.ts:13 e :45-52 cortam em `.limit(MAX_BUCKETS)` = 168 LINHAS (e sempre 168, mesmo na janela de 24 h, porque `limite` só entra no `gte`); SloHourlySeriesPanel.tsx:62-66 escreve `{linhas.length} hora(s)` contando linhas e :109-114 soma só as linhas que vieram; :125 usa key `bucket_hour:agent_id`, que colide entre user_id diferentes. Derrubado o peso: o truncamento só engole período quando há mais de 168 linhas na janela, e `select count(*) from agent_traces` = 0 — a view não devolve nada hoje, e com um único user_id não há colisão de key. Defeito real porém latente e de efeito menor que o descrito.

### "Comparação completa em todos os modos" é exibida mesmo com os cinco modos em erro

`src/components/super-cerebro/BrainSandboxTab.tsx:101`

**Defeito.** handleRunAll empurra as falhas para a lista de resultados como texto `[ERRO] ...` e, no fim, emite toast de sucesso sem olhar quantos modos realmente responderam — diferente do painel equivalente do Oráculo, que conta os sucessos.

**O que o usuário vê.** Super Cérebro › Brain Sandbox: com o LLM gateway fora, o usuário vê um toast verde "Comparação completa em todos os modos" sobre cinco cards de erro, cada um reportando custo $0.000000 e 0 chars como se fossem medições.

**Evidência.** BrainSandboxTab.tsx:90-98 `catch (e) { collected.push({ mode, response: \`[ERRO] ...\`, context_size: 0, cost: 0 }); }` · :100-101 `setIsRunningAll(false); toast.success('Comparação completa em todos os modos');`.

**Correção.** Contar os modos bem-sucedidos e usar toast.warning/error quando houver falha, como em OracleComparisonPanel.tsx:137-142.

**Refutador.** BrainSandboxTab.tsx:90-98 empurra a falha como `[ERRO] …` com `context_size: 0, cost: 0` e :100-101 faz `setIsRunningAll(false); toast.success('Comparação completa em todos os modos')` sem contar sucessos. O contraste citado também confere: OracleComparisonPanel.tsx:137-142 conta `successCount` e usa `toast.warning` quando falta algum.

### Telemetria de citação sempre grava opened_document = false por cima do true

`src/components/super-cerebro/CitationDialog.tsx:67`

**Defeito.** O cleanup do efeito chama `logCitationClose(handle, { openedDocument })`, mas o efeito só depende de `[citation?.chunk_id, citation?.n]` (exhaustive-deps desligado na linha 70). A closure do cleanup guarda o `openedDocument` da render em que o efeito rodou — sempre `false`. O `logCitationClose` então faz `update({ opened_document: false })` e sobrescreve o `true` que `markCitationDocumentOpened` gravou quando o usuário abriu o documento.

**O que o usuário vê.** Tela: Super Cérebro > resposta com citações > clicar na fonte [n] > 'Visualizar aqui' > fechar o diálogo. A linha de `citation_telemetry` termina com `opened_document = false` em 100% dos casos; qualquer leitura de 'quantas citações levaram a abrir a fonte' dará zero. Hoje nenhuma tela consome essa coluna (grep em src/: só o próprio serviço), então o efeito é dado errado gravado em produção, não número visível ainda.

**Evidência.** CitationDialog.tsx:63-71 `return () => { ... void logCitationClose(handle, { openedDocument }); }; // eslint-disable-next-line react-hooks/exhaustive-deps }, [citation?.chunk_id, citation?.n]);` · :101-103 `setOpenedDocument(true); ... void markCitationDocumentOpened(telemetryRef.current);` · src/services/citationTelemetryService.ts:68 `opened_document: opts.openedDocument ?? false` · :86 `.update({ opened_document: true })`

**Correção.** Guardar o flag num `useRef` (lido no cleanup) ou não escrever `opened_document` no close — deixar que só o `markCitationDocumentOpened` defina a coluna.

**Refutador.** Closure obsoleta confirmada: CitationDialog.tsx:47-71, cleanup em :63-68 chama `logCitationClose(handle, { openedDocument })` com deps `[citation?.chunk_id, citation?.n]` (:71, exhaustive-deps desligado em :70), e :101-103 `setOpenedDocument(true)` + `markCitationDocumentOpened` não re-executa o efeito; citationTelemetryService.ts:68 grava `opened_document: opts.openedDocument ?? false` e :86 grava `true`, nessa ordem de tempo (clique antes, fechamento depois). Confirmo baixo, não medio: `grep opened_document src/` só acha `src/integrations/supabase/types.ts` — nenhuma tela ou serviço lê a coluna — e `citation_telemetry` tem 0 linhas em produção. Sem efeito observável para quem usa o produto.

### Realtime injeta no histórico ingestões de outros notebooks

`src/components/super-cerebro/DocumentUploadTab.tsx:60`

**Defeito.** A lista inicial é filtrada por `collection_id` (notebook ativo), mas a assinatura realtime filtra por `user_id` e qualquer linha que chegue é inserida na lista (`return [row, ...prev]`) sem checar se pertence ao notebook aberto.

**O que o usuário vê.** Usuário tem o Super Cérebro aberto no notebook A e um upload termina no notebook B (outra aba, outro dispositivo ou job em andamento): o documento de B aparece no "Histórico de ingestões" de A e some ao trocar de notebook/recarregar.

**Evidência.** src/components/super-cerebro/DocumentUploadTab.tsx:53 `listIngestions(activeNotebookId ?? undefined)` vs :60-67 `subscribeIngestions(userId, (row) => { ... if (idx === -1) return [row, ...prev];`; filtro da assinatura em src/services/documentIngestionService.ts:67 `filter: \`user_id=eq.${userId}\``.

**Correção.** No callback, ignorar a linha quando `row.collection_id !== activeNotebookId` (ou assinar com filtro por collection_id).

**Refutador.** Confirmado nos dois lados: a lista inicial filtra por notebook (DocumentUploadTab.tsx:53 → documentIngestionService.ts:46-52 `if (collectionId) q = q.eq('collection_id', collectionId)`), enquanto a assinatura filtra só por usuário (documentIngestionService.ts:67 `filter: user_id=eq.${userId}`) e o callback insere a linha sem conferir collection_id (DocumentUploadTab.tsx:60-67 `if (idx === -1) return [row, ...prev]`). O cenário é alcançável até numa aba só: o efeito da assinatura tem deps [userId] (:70), então ele sobrevive à troca de notebook e um job ainda rodando no notebook anterior empurra a linha para a lista do novo. Impacto é cosmético e some no reload, como o próprio achado diz.

### Nos de entidade de dominio somem do desenho do Knowledge Graph

`src/components/super-cerebro/KnowledgeGraphSvg.tsx:52`

**Defeito.** O posicionamento so percorre quatro tipos (agent, knowledge_base, tool, workflow). Qualquer no com outro `type` nao entra em `positioned`, nao e desenhado e derruba junto as arestas que o tocam (o `positionMap.get` devolve undefined e a linha e descartada). O proprio componente tem cor de fallback para tipo desconhecido, o que mostra que a intencao era desenha-los.

**O que o usuário vê.** Tela Knowledge Graph (src/pages/KnowledgeGraphPage.tsx:176): a edge `cerebro-brain` action=knowledge_graph devolve nos de `knowledge_entities` com `type = entity_type` (pessoa, organizacao, conceito — a propria pagina tem TYPE_LABELS para eles). Os contadores por tipo mostram essas entidades, mas o desenho nao, e as relacoes de `knowledge_relations` entre elas tambem desaparecem. Hoje o efeito esta latente: `knowledge_entities` esta vazia em producao (0 linhas, medido via MCP).

**Evidência.** KnowledgeGraphSvg.tsx:52-57 `const ringConfig = [{ type: 'agent' ...}, { type: 'knowledge_base' ...}, { type: 'tool' ...}, { type: 'workflow' ...}]` e :61-64 `const ringNodes = nodes.filter((n) => n.type === ring.type); if (count === 0) continue;` | supabase/functions/cerebro-brain/index.ts:172-173 `nodes.push({ id: e.id, type: e.entity_type, label: e.name, metadata: e.metadata })` | KnowledgeGraphPage.tsx:28-35 TYPE_LABELS inclui person/organization/concept

**Correção.** Colocar os tipos fora do ringConfig num anel extra (ou num anel 'outros') em vez de descarta-los.

**Refutador.** Tudo que o achado afirma eu reproduzi: KnowledgeGraphSvg.tsx:52-57 tem só os 4 tipos no ringConfig, :61-64 descarta quem não casa, as arestas caem em :128-129 (`positionMap.get` → null) e a cor de fallback existe em :146 `TYPE_COLORS[n.type] ?? 'hsl(var(--nexus-purple))'` — hoje inalcançável; cerebro-brain/index.ts:172-173 empurra mesmo `type: e.entity_type` e KnowledgeGraphPage.tsx:28-35 tem person/organization/concept em TYPE_LABELS. Mantenho em baixo porque o próprio achado reconhece o efeito como latente e eu confirmei o motivo: knowledge_entities e knowledge_relations têm 0 linhas em produção (MCP).

### Health Score do Super Cérebro mostra 0 / "Crítico" quando a leitura falha, sem indicar erro

`src/components/super-cerebro/OverviewTab.tsx:81`

**Defeito.** getHealthScore ignora o campo `error` dos três counts e usa `count || 0`. Falha de RLS/rede devolve count null → 0 docs/chunks/coleções → score 0. Como a função não lança, `healthError` fica nulo e o QueryErrorState nunca aparece: o zero é apresentado como medição.

**O que o usuário vê.** Tela: Super Cérebro → aba Visão Geral. O círculo mostra "0" em vermelho com o rótulo "Crítico" e a linha "0 coleções · 0 docs · 0 chunks", enquanto o badge ao lado continua dizendo "Cérebro online". O dono conclui que a base de conhecimento foi perdida, quando o que houve foi falha de permissão/leitura.

**Evidência.** src/services/cerebroService.ts:17-25 `const [docsResult, chunksResult, collectionsResult] = await Promise.all([...]); const docs = docsResult.count || 0; const chunks = chunksResult.count || 0; const collections = collectionsResult.count || 0;` — nenhum `if (error) throw`. src/components/super-cerebro/OverviewTab.tsx:61-64 `queryFn: getHealthScore`, :81 `const healthScore = health?.score ?? 0;`, :87-91 rótulo 'Crítico', :133 `{health?.collections ?? 0} coleções · {health?.docs ?? 0} docs`.

**Correção.** Em getHealthScore, lançar quando qualquer um dos três resultados vier com `error` (o OverviewTab já sabe renderizar QueryErrorState via `healthError`).

**Refutador.** Código confere: cerebroService.ts:17-25 usa `docsResult.count || 0` etc. sem `if (error) throw`, e OverviewTab.tsx:61-64 (queryFn: getHealthScore), :81, :87-91 ('Crítico'), :133 ('0 coleções · 0 docs') e :138-140 ('Cérebro online'). Mas a janela é estreita e a gravidade "medio" é alta demais: o painel só chega a renderizar se statsError for nulo (:65 `erroConsulta = statsError ?? healthError`, :95 QueryErrorState), e a query de stats usa invokeCerebroBrain, que lança (cerebroService.ts:77-81) pelo mesmo supabaseExternal. Sessão expirada, 401 ou queda de rede derrubam as duas e a tela mostra QueryErrorState. Além disso falha de RLS em SELECT não gera erro no PostgREST, só zero linha. Sobra o caso de erro específico das três contagens (timeout de `count: exact`, schema cache) com a edge function de pé — as três tabelas existem em information_schema (documents, chunks, collections).

### KPI "Tokens Saved" e estimativa de constantes fixas apresentada como medicao

`src/components/super-cerebro/SearchTab.tsx:371`

**Defeito.** tokensSaved nao mede nada: usa 500 tokens por chunk como fallback na baseline, 200 tokens fixos por item de L1 e 10 fixos por item de L0. Nenhum desses numeros vem do banco nem de contagem real de tokens, e a baseline (mandar todos os candidatos L0 inteiros ao LLM) nunca acontece de fato.

**O que o usuário vê.** Tela /brain, bloco "Context Tiers L0/L1/L2". Base com token_count zerado/nulo nos chunks: baseline 20*500 = 10000, "com tiers" 0 + 10*200 + 20*10 = 2200, e o tile verde anuncia "7800 Tokens Saved" mais o toast "Busca hierarquica concluida! Economia: 7800 tokens" - numero inteiramente sintetico ao lado da promessa de "ate 80% de tokens" da linha 254.

**Evidência.** SearchTab.tsx:371 `<p className="text-xl font-black text-nexus-emerald">{tieredResults.tokensSaved}</p>` com rotulo "Tokens Saved" | SearchTab.tsx:209 `toast.success(`Busca hierarquica concluida! Economia: ${result.tokensSaved} tokens`)` | src/services/contextTiersService.ts:112-115 `const totalTokensWithoutTiers = l0.reduce((sum, c) => sum + (c.token_count || 500), 0); const totalTokensWithTiers = l2.reduce((sum, c) => sum + c.token_count, 0) + l1.length * 200 + l0.length * 10;`

**Correção.** Ou rotular como "Economia estimada" com a formula visivel, ou calcular a partir do token_count real dos chunks (chunks.token_count existe no banco) e omitir o tile quando os chunks nao tiverem contagem.

**Refutador.** As constantes existem, com a linha corrigida: src/services/contextTiersService.ts:111-113 `const totalTokensWithoutTiers = l0.reduce((sum, c) => sum + (c.token_count || 500), 0);` e `const totalTokensWithTiers = l2.reduce(...) + l1.length * 200 + l0.length * 10;` (o achado cita 112-115). A exibicao confere: SearchTab.tsx:371 `{tieredResults.tokensSaved}` sob o rotulo "Tokens Saved" e SearchTab.tsx:209 `toast.success(\`Busca hierarquica concluida! Economia: ${result.tokensSaved} tokens\`)`; a promessa de 80% esta em SearchTab.tsx:254. Baixei de medio para baixo: nao ha conta errada sobre dado real nem consulta quebrada — e heuristica deliberada (o proprio comentario de contextTiersService.ts:98 diz "saves ~80% tokens") mal rotulada. O defeito observavel se resume ao rotulo prometer medicao.

### Timeline temporal exibe 100% de relevância inventado para todo evento

`src/components/super-cerebro/TemporalGraphTab.tsx:116`

**Defeito.** Ao mapear o timeline vindo da edge function, o código fixa `relevance_score: 1.0` para todos os eventos. O render transforma isso em "100%" ao lado de cada item, apresentando como medição um valor que a origem não forneceu.

**O que o usuário vê.** Em Super Cérebro → aba Temporal (src/pages/SuperCerebroPage.tsx:237), todos os eventos recentes aparecem com "100%" em destaque âmbar; o usuário interpreta como relevância calculada da memória. O conteúdo ainda sai como JSON cru (`${e.type}: ${JSON.stringify(e.info)}`).

**Evidência.** src/components/super-cerebro/TemporalGraphTab.tsx:109-117 `return enhanced.timeline.map((e) => ({ ..., content: \`${e.type}: ${JSON.stringify(e.info)}\`, relevance_score: 1.0 }))` e :275-279 `{relevance != null && (<span ...>{(relevance * 100).toFixed(0)}%</span>)}`.

**Correção.** Não preencher `relevance_score` quando a edge function não devolve o campo — deixar undefined para o badge sumir.

**Refutador.** Conferido em src/components/super-cerebro/TemporalGraphTab.tsx:116 (`relevance_score: 1.0` fixo no map do timeline vindo de invokeCerebroBrain, :107-118, incluindo o `content` como `${e.type}: ${JSON.stringify(e.info)}` em :112) e no render :275-278 (`{relevance != null && <span ...>{(relevance * 100).toFixed(0)}%</span>}`). Consumidor real: src/pages/SuperCerebroPage.tsx:237. Mantido em baixo: é valor fabricado exibido como medição, sem rótulo, num badge secundário; o caminho de fallback (listRecentMemoryEvents, :120/:122) traz o score real.

### Busca avançada corta 2000 notas sem ORDER BY e anuncia o recorte como 'as mais recentes'

`src/components/super-cerebro/notebook/AdvancedSearchPanel.tsx:78`

**Defeito.** A query aplica .limit(noteLimit) sem nenhum .order(...). Sem ORDER BY o PostgREST/Postgres devolve as linhas em ordem indefinida (ordem física da heap), então o recorte de 2000 notas é arbitrário — e o aviso de janela afirma ao usuário que a varredura cobre 'as N notas mais recentes', o que o código não garante. Toda a filtragem da DSL roda no cliente, apenas sobre esse recorte.

**O que o usuário vê.** Workspace com mais de 2000 notas no Super Cérebro (aba de busca avançada, src/pages/SuperCerebroPage.tsx): o usuário busca por uma nota que existe e recebe 'Nenhuma nota bate com esta consulta.', porque a nota não entrou no recorte; o aviso amarelo ainda garante que as notas não varridas são 'as mais antigas', afirmação que não se sustenta.

**Evidência.** AdvancedSearchPanel.tsx:72-78 `.from('notebook_notes').select('id,title,body_md,tags,created_at,updated_at,is_archived,collection_id', { count: 'exact' }).eq('workspace_id', workspaceId as string).limit(noteLimit)` (nenhum .order) · AdvancedSearchPanel.tsx:202-203 `A busca varre as {notes.length} notas mais recentes de {noteTotal}; as mais antigas não entram no resultado.` · colunas conferidas em src/integrations/supabase/types.ts (notebook_notes: id, title, body_md, tags, created_at, updated_at, is_archived, collection_id, workspace_id — todas existem).

**Correção.** Acrescentar `.order('updated_at', { ascending: false })` (ou created_at) à query, para que o recorte de fato corresponda ao texto do aviso.

**Refutador.** Query conferida em AdvancedSearchPanel.tsx:72-78: `.from('notebook_notes').select('id,title,body_md,tags,created_at,updated_at,is_archived,collection_id',{count:'exact'}).eq('workspace_id', workspaceId).limit(noteLimit)` — não há `.order(...)` em nenhum ponto do arquivo (li as 317 linhas). O texto em :202-203 de fato diz 'varre as {notes.length} notas mais recentes de {noteTotal}; as mais antigas não entram no resultado', afirmação que o SQL não garante. Rebaixo de alto para baixo por duas razões que o achado ignora: (a) `select count(*) from notebook_notes` = 0 no banco oficial qdlnzopxrlsoljcrcmzv — o cenário exige >2000 notas num workspace e hoje não há nenhuma; (b) :195-204 o JanelaAviso expõe `onMais` que amplia o limite em passos de 2000 até noteTotal, então o usuário não fica preso ao primeiro recorte. O defeito de contrato (recorte arbitrário + aviso que mente) é real, o impacto hoje é nulo.

### "Views salvas" é exibido mesmo quando a gravação no localStorage falha

`src/components/super-cerebro/notebook/BasesPanel.tsx:105`

**Defeito.** persist() chama saveViews e emite toast.success incondicionalmente; saveViews engole a exceção de quota/modo restrito num catch vazio e não devolve nada. O usuário recebe confirmação de persistência que não ocorreu.

**O que o usuário vê.** Super Cérebro → Bases, em navegador com localStorage cheio ou bloqueado (janela anônima com storage restrito). O usuário monta colunas e filtros, clica em "Salvar", vê "Views salvas", recarrega a página e volta à "Nova view" padrão — todo o trabalho de montagem perdido sem aviso.

**Evidência.** src/components/super-cerebro/notebook/BasesPanel.tsx:105-109 `function persist() { if (!activeNotebookId) return; saveViews(activeNotebookId, views); toast.success("Views salvas"); }`. src/services/basesService.ts:249-255 `export function saveViews(...): void { try { localStorage.setItem(...) } catch { /* quota exceeded — ignora silenciosamente */ } }`.

**Correção.** Fazer saveViews devolver boolean (ou relançar) e condicionar o toast ao resultado, com toast.error no caso contrário.

**Refutador.** Conferi as duas pontas. src/components/super-cerebro/notebook/BasesPanel.tsx:105-109 `saveViews(activeNotebookId, views); toast.success("Views salvas");` — incondicional. src/services/basesService.ts:249-255 `catch { /* quota exceeded — ignora silenciosamente */ }` e assinatura `: void`, ou seja, a falha não chega ao chamador. O padrão é real; mantive baixo porque o gatilho é estreito (views são JSON pequeno; só quota estourada ou storage bloqueado).

### Falha ao gerar a URL assinada do áudio aparece como 'preparando áudio…' permanente

`src/components/super-cerebro/notebook/PodcastPanel.tsx:145`

**Defeito.** resolvePodcastAudioUrl devolve null quando createSignedUrl falha (após 3 tentativas) e o componente não guarda esse resultado nem sinaliza erro; o efeito só grava a URL quando ela existe, então o item fica eternamente no ramo 'preparando áudio…'. O podcast está 'ready' no banco, mas nunca toca.

**O que o usuário vê.** Super Cérebro → podcast concluído cujo objeto no bucket knowledge-uploads sumiu ou cuja policy de storage barra o usuário: a linha mostra 'preparando áudio…' para sempre, sem player e sem mensagem de erro.

**Evidência.** PodcastPanel.tsx:33-37 `const url = await resolvePodcastAudioUrl(p); if (url) setAudioUrls(...)` · PodcastPanel.tsx:145-149 `{podcast.status === "ready" && !audioUrl && (<div ...><Play /> preparando áudio…</div>)}` · src/services/notebookPodcastsService.ts:115-118 `return getCachedSignedUrl("knowledge-uploads", podcast.audio_path);` · src/lib/signedUrlCache.ts:149-170 (retorna null depois dos retries).

**Correção.** Guardar também o resultado nulo (ex.: marcar o id como falho) e exibir 'não foi possível carregar o áudio' com ação de tentar de novo.

**Refutador.** PodcastPanel.tsx:33-37 `const url = await resolvePodcastAudioUrl(p); if (url) setAudioUrls(...)` — o null não é guardado nem sinalizado; :145-149 `{podcast.status === 'ready' && !audioUrl && (... 'preparando áudio…')}`, sem estado de erro nem ação de retry no arquivo todo. notebookPodcastsService.ts:115-118 devolve `getCachedSignedUrl('knowledge-uploads', podcast.audio_path)` e signedUrlCache.ts:149-182 de fato faz 3 tentativas (delays [0,250,750]) e termina em `logger.error('signed_url_cache.fetch_failed', ...); return null;`. Confirmado, mas baixo: depende de objeto sumido/policy de storage e a tabela está vazia (0 podcasts).

### Filtro de fontes quebra a coluna quando um documento está sem título (asserção de tipo sobre coluna nullable)

`src/components/super-cerebro/notebook/SourcesPanel.tsx:76`

**Defeito.** A query declara `DocRow { title: string }` e faz `(data ?? []) as DocRow[]`, mas documents.title é nullable no banco. O filtro chama `d.title.toLowerCase()` sem guarda, então um único documento com title NULL derruba o painel com TypeError assim que o usuário digita no campo de filtro.

**O que o usuário vê.** Super Cérebro → Notebook, coluna 'Fontes': com um documento ingerido sem filename (doc-parse grava `title: body.filename`), digitar qualquer letra em 'Filtrar…' quebra a coluna inteira (tela em branco/boundary) e o usuário perde notas e documentos de uma vez. Hoje não há linha com title nulo no banco (2 documentos, 0 sem título), então é falha latente, não corrente.

**Evidência.** src/components/super-cerebro/notebook/SourcesPanel.tsx:26-29 (`interface DocRow { id: string; title: string }`), :47-53 (`.select('id,title', { count: 'exact' })` + `return { rows: (data ?? []) as DocRow[], total: count ?? 0 }`) e :75-78 (`docs.filter((d) => !q || d.title.toLowerCase().includes(q.toLowerCase()))`). types.ts (gerado), tabela documents: `title: string | null`; supabase/functions/doc-parse/index.ts:596-598 insere `title: body.filename`.

**Correção.** Tipar `title: string | null` e usar `(d.title ?? '').toLowerCase()` com um rótulo de fallback ('Sem título') na listagem.

**Refutador.** Confirmado, latente como o próprio achado admite. src/components/super-cerebro/notebook/SourcesPanel.tsx:26-29 `interface DocRow { id: string; title: string }`; :47-53 `.select('id,title', { count: 'exact' })` + `return { rows: (data ?? []) as DocRow[], total: count ?? 0 }`; :75-78 `docs.filter((d) => !q || d.title.toLowerCase().includes(q.toLowerCase()))` — o `!q ||` faz curto-circuito, então só quebra ao digitar, como descrito. Outro lado conferido: src/integrations/supabase/types.ts, tabela documents, `title: string | null` (Row) e `title?: string | null` (Insert/Update); supabase/functions/doc-parse/index.ts:596-598 insere `title: body.filename`. Hoje `select count(*) from documents where title is null` = 0 (2 documentos ao todo). Pequena correção ao cenário: o TypeError não derruba só a coluna — a página inteira cai no ErrorBoundary de SafePage (App.tsx:190-196), o que é pior, não melhor.

### Erro ao carregar notas é mostrado como 'Nenhuma tag ainda'

`src/components/super-cerebro/notebook/TagsGlobalPanel.tsx:57`

**Defeito.** O painel desestrutura só `data` e `isLoading` de `useNotes`; `error` é ignorado. Quando `listNotes` lança (RLS, rede, 400), `notes` cai no default `[]`, `tagCounts.size` é 0 e a tela instrui o usuário a criar tags — afirmando ausência de dados onde houve falha de leitura.

**O que o usuário vê.** Super Cérebro → notebook, painel de Tags (montado via StudioPanel/NotebookWorkspace). Com a consulta de notas falhando, quem tem dezenas de notas com tags vê 'Nenhuma tag ainda. Adicione #minha-tag em qualquer nota.' e conclui que perdeu as tags.

**Evidência.** TagsGlobalPanel.tsx:20 `const { data: notes = [], isLoading } = useNotes(collectionId);` · :57-63 `if (tagCounts.size === 0) { return (... 'Nenhuma tag ainda. Adicione <code>#minha-tag</code> em qualquer nota.' ...) }` · outro lado: src/services/notesService.ts:65-69 `if (error) throw error;` em `listNotes`, e :368-376 `useNotes` sem `retry`/tratamento — o erro fica só no estado da query

**Correção.** Ler `error` da query e renderizar `QueryErrorState` (padrão já usado no repo) antes do estado vazio.

**Refutador.** Confere: TagsGlobalPanel.tsx:20 `const { data: notes = [], isLoading } = useNotes(collectionId);` (sem `error`) e :57-63 o estado vazio com 'Nenhuma tag ainda. Adicione #minha-tag em qualquer nota.'. Outro lado: notesService.ts:65-69 `if (error) throw error` em `listNotes`. Conferi também o chamador — src/components/super-cerebro/notebook/StudioPanel.tsx:46 e :106 renderizam `<TagsGlobalPanel collectionId={notebookId} />` direto, sem QueryErrorState nem ErrorBoundary em volta, então o tratamento alegado noutro ponto não existe aqui. Rebaixo para baixo: é um painel lateral de apoio; a mesma falha de `listNotes` derruba a lista principal de notas na mesma tela, de modo visível, então o usuário não fica sem sinal de erro.

### "Criar template a partir da nota ativa" é recusado pela RLS por não enviar user_id

`src/components/super-cerebro/notebook/TemplatesPanel.tsx:49`

**Defeito.** O payload do create não tem `user_id` (o tipo do service é `Omit<NoteTemplate, 'id'|'created_at'|'updated_at'|'is_builtin'|'created_by'>`, e `NoteTemplate` nem declara user_id — declara `created_by`, que é outra coluna). A policy `notebook_note_templates_member_insert` exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)`, e user_id é nullable sem default → para membro não-admin o insert falha sempre com 42501.

**O que o usuário vê.** Super Cérebro › nota aberta › Studio › aba Templates (src/components/super-cerebro/notebook/StudioPanel.tsx:130): o usuário clica em "Criar template a partir da nota ativa", digita o nome no prompt e recebe o toast de erro cru do Postgres ("new row violates row-level security policy...") em toda tentativa.

**Evidência.** TemplatesPanel.tsx:49-58 `await create.mutateAsync({ workspace_id, collection_id, name, description: null, title_pattern: '{{title}}', body_md, tags, scope: 'notebook' })` — sem user_id. src/services/noteTemplatesService.ts:12-26 (interface sem user_id) e :53-56 `.from('notebook_note_templates').insert({ ...input, is_builtin: false })`. Banco: policy `notebook_note_templates_member_insert` with_check = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; coluna `user_id | uuid | is_nullable=YES | column_default=null`.

**Correção.** Incluir `user_id` do usuário autenticado no insert de `createTemplate` (e no tipo), igual ao que a policy espera.

**Refutador.** Em grande parte derrubado. Confirmado o contrato: TemplatesPanel.tsx:49-58 não manda user_id; noteTemplatesService.ts:50-60 `insert({ ...input, is_builtin: false })` e a interface :12-26 declara `created_by`, não `user_id`; policy `notebook_note_templates_member_insert` with_check exige `(user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)` e notebook_note_templates.user_id é nullable sem default. DERRUBADO "falha sempre com 42501": como no achado dos ambientes, `is_workspace_admin(uid, ws)` é true para o dono do workspace e para membro 'owner'/'admin' — 11 das 12 linhas de workspace_members se qualificam; o insert só é recusado para o 1 membro fora dessa lista. DERRUBADO também o "erro cru sem tratamento": TemplatesPanel.tsx:60-62 tem catch com `toast.error(e.message)`, ou seja o usuário é avisado (mensagem feia, não silêncio). Montagem confirmada em StudioPanel.tsx:131 (aba templates).

### Excluir template de nota devolve toast verde mesmo quando a RLS não apagou nada

`src/components/super-cerebro/notebook/TemplatesPanel.tsx:84`

**Defeito.** `deleteTemplate` só verifica `error`; um DELETE filtrado pela RLS afeta 0 linhas sem erro. O handler então mostra "Template excluído" e invalida a query, que traz o template de volta. A policy de DELETE é `(user_id = auth.uid()) OR is_workspace_admin(...)`, então um membro que tenta apagar template de outra pessoa cai exatamente nesse caminho.

**O que o usuário vê.** Super Cérebro › Studio › Templates: o usuário confirma o `confirm()` de exclusão, vê "Template excluído", e o template reaparece na lista logo depois do refetch.

**Evidência.** TemplatesPanel.tsx:87-92 `await del.mutateAsync(tpl.id); toast.success("Template excluído");`. src/services/noteTemplatesService.ts:81-84 `const { error } = await supabaseExternal.from('notebook_note_templates').delete().eq('id', id); if (error) throw error;` — sem count. Banco: policy `notebook_note_templates_member_delete` qual = `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))`.

**Correção.** `.delete({ count: 'exact' })` e tratar `count === 0` como "sem permissão para excluir", com toast.error.

**Refutador.** Confirmado no código e no banco, latente na prática. TemplatesPanel.tsx:84-93 chama `del.mutateAsync(tpl.id)` e mostra "Template excluído"; noteTemplatesService.ts:81-84 `delete().eq('id', id)` só checa `error`, sem `count`, e um DELETE filtrado pela RLS volta sem erro afetando 0 linhas. Policy `notebook_note_templates_member_delete` qual = `((user_id = (SELECT auth.uid())) OR is_workspace_admin((SELECT auth.uid()), workspace_id))`, e como `createTemplate` nunca manda user_id (nem o tipo tem o campo), todo template criado pela tela nasce com user_id NULL. Peso reduzido: a cena depende do mesmo usuário não-admin do achado anterior (1 de 12 linhas de workspace_members) e `select count(*) from notebook_note_templates` = 0 hoje.

### Histórico de versões da nota: consulta recusada vira 'Nenhuma versão histórica ainda'

`src/components/super-cerebro/notebook/VersionHistoryPanel.tsx:31`

**Defeito.** `listVersions` propaga o erro corretamente (`if (error) throw error`), mas o componente não desestrutura `error` do `useVersions`: só `data` (com default `[]`) e `isLoading`. Qualquer falha cai no estado vazio, que ainda afirma que snapshots são criados automaticamente a cada edição.

**O que o usuário vê.** Tela: Super Cérebro → Notebook → StudioPanel (`src/components/super-cerebro/notebook/StudioPanel.tsx:125`), aba de histórico da nota. Se a leitura de `notebook_note_versions` falhar, o usuário lê 'Nenhuma versão histórica ainda. Snapshots são criados automaticamente a cada edição.' e desiste de restaurar — mesmo havendo versões (o trigger `trg_note_snapshot` existe e grava).

**Evidência.** src/components/super-cerebro/notebook/VersionHistoryPanel.tsx:31 `const { data: versions = [], isLoading } = useVersions(noteId);`; :69-76 `if (versions.length === 0) { ... 'Nenhuma versão histórica ainda. Snapshots são criados automaticamente a cada edição.' }` · src/services/noteVersionsService.ts:24-33 `const { data, error } = await supabaseExternal.from('notebook_note_versions')...; if (error) throw error;` · banco: `to_regclass('public.notebook_note_versions')` = notebook_note_versions e trigger `trg_note_snapshot` presente em `notebook_notes` — ou seja, vazio aqui é quase sempre falha de leitura, não ausência de snapshot.

**Correção.** Desestruturar `error` do `useVersions` e renderizar erro com retry antes do branch de lista vazia.

**Refutador.** Confirmado no código: src/services/noteVersionsService.ts:24-33 propaga (`if (error) throw error`), useVersions (:132-138) não trata, e src/components/super-cerebro/notebook/VersionHistoryPanel.tsx:31 desestrutura apenas `{ data: versions = [], isLoading }` — não há `error` em todo o arquivo —, caindo em :69-76 'Nenhuma versão histórica ainda. Snapshots são criados automaticamente a cada edição.'. Rebaixo para baixo: notebook_note_versions tem 0 linhas no banco, então hoje o vazio é verdadeiro; o defeito é o mascaramento de falha de leitura, não um dado perdido agora.

### Segmentação de imagem anuncia "undefined segmentos detectados" quando o modelo devolve corpo fora do formato

`src/components/tools/mockup/SegmentTab.tsx:22`

**Defeito.** O componente confia que `data.segments` é array e lê `.length` direto. A edge `product-mockup` repassa o corpo bruto do HuggingFace quando ele não é array (`segments: Array.isArray(segments) ? segments.map(...) : segments`), então um 200 com objeto (ex.: aviso de modelo carregando) chega ao front como `segments` não-array e `data.segments.length` é `undefined`.

**O que o usuário vê.** Ferramentas / Mockup de produto, aba Segmentar: o dono sobe a foto, clica em "Segmentar" e recebe um toast verde escrito "undefined segmentos detectados (facebook/detr-resnet-50-panoptic)", sem lista de objetos abaixo. Ele lê como sucesso de uma análise que não aconteceu.

**Evidência.** src/components/tools/mockup/SegmentTab.tsx:22-23 `setSegments(data.segments); toast.success(`${data.segments.length} segmentos detectados (${data.model})`);`. Outro lado: supabase/functions/product-mockup/index.ts:274-281 `return jsonResponse({ segments: Array.isArray(segments) ? segments.map(...) : segments, model: 'facebook/detr-resnet-50-panoptic', ... })` — o ramo `: segments` devolve o objeto cru com HTTP 200; src/services/productMockupService.ts:133-141 faz `return data as SegmentResult` sem validar.

**Correção.** Validar no serviço (`Array.isArray(data?.segments) ? data.segments : []`) e, se não vier array, tratar como erro com mensagem do corpo em vez de toast de sucesso.

**Refutador.** Dois lados conferidos. SegmentTab.tsx:22-23 `setSegments(data.segments); toast.success(`${data.segments.length} segmentos detectados (${data.model})`)` — sem validar. productMockupService.ts:133-141 faz `return data as SegmentResult` sem checar. supabase/functions/product-mockup/index.ts:272-284: com `segResp.ok`, devolve `segments: Array.isArray(segments) ? segments.map(...) : segments` — o ramo `: segments` repassa corpo não-array com HTTP 200, e aí `.length` é undefined, virando o texto "undefined segmentos detectados". Note que não quebra a tela: `segments.length > 0` (:38) é falso com undefined, então não há crash, só o toast verde enganoso. Mantenho baixo e registro que o gatilho (HF devolver 200 com objeto) eu não reproduzi — é possível pelo código, não medido.

### Áreas de Conhecimento sempre zeradas: filtra domínio por `knowledge_bases.name` e consulta coluna `documents.knowledge_base_id` que não existe

`src/services/cerebroService.ts:155`

**Defeito.** getKnowledgeAreaStats resolve o domínio com `.eq('name', domain)` — exige que uma base se chame literalmente 'rh'/'processos'/'juridico'. Pior: quando algum id é encontrado, as duas consultas seguintes filtram `documents` por `knowledge_base_id`, coluna que NÃO existe na tabela (o vínculo é documents.collection_id -> collections.knowledge_base_id). PostgREST devolve 400/42703. Os destructurings só pegam `count`/`data` e descartam `error`, e o `catch` devolve o objeto `empty`, então a falha vira zero silencioso.

**O que o usuário vê.** Usuário com bases e documentos cadastrados abre Super Cérebro → aba 'Áreas de Conhecimento'. A barra superior mostra Bases: 0 · Documentos: 0 · Chunks: 0 e os 8 cards mostram 0/0/0 com 'Vazio — adicione bases marcadas com este domínio' e 'sem dados'. Nenhum erro aparece na tela (KnowledgeAreasTab.tsx:94 nunca entra no QueryErrorState porque o service nunca lança). Tela consumidora: src/components/super-cerebro/KnowledgeAreasTab.tsx (aba dentro de src/pages/SuperCerebroPage.tsx).

**Evidência.** src/services/cerebroService.ts:152-155 `.from('knowledge_bases').select('*', { count: 'exact', head: true }).eq('name', domain)`; :170-174 `.from('documents').select('*', { count: 'exact', head: true }).in('knowledge_base_id', kbIds)`; :182-188 `.from('documents').select('updated_at').in('knowledge_base_id', kbIds)`; :199-201 `catch { result[domain] = empty; }`. OUTRO LADO — banco: `select column_name from information_schema.columns where table_name='documents'` devolve 21 colunas, com `collection_id`, SEM `knowledge_base_id`; e `collections` tem `knowledge_base_id`. Mesma coisa em src/integrations/supabase/types.ts, bloco `documents: { Row: { ... collection_id: string | null ... } }` — não há `knowledge_base_id`. `knowledge_bases` não tem coluna `domain` (19 colunas verificadas). Consumo: src/components/super-cerebro/KnowledgeAreasTab.tsx:42 `queryFn: getKnowledgeAreaStats`, :103 `const s = stats?.[area.domain]`, :143-147 texto 'Vazio'.

**Correção.** Contar documentos via `collections` (`documents.collection_id in (select id from collections where knowledge_base_id in kbIds)`) e trocar o filtro de domínio por um campo real (ex.: `metadata->>'domain'`), além de propagar `error` em vez de devolver `empty`.

**Refutador.** Contrato confere, mas o cenário descrito não acontece hoje e parte do mecanismo está errada. Conferi as linhas: src/services/cerebroService.ts:152-155 `.from('knowledge_bases').select('*',{count:'exact',head:true}).eq('name', domain)`; :170-173 e :182-185 filtram `documents` por `.in('knowledge_base_id', kbIds)`. Outro lado: src/integrations/supabase/types.ts, bloco `documents: { Row: {...} }` tem `collection_id` e NÃO tem `knowledge_base_id` (único Relationship: `documents_collection_id_fkey` → collections.id); `knowledge_bases.Row` não tem `domain`. Medi no banco: `select count(*) from information_schema.columns where table_name='documents' and column_name='knowledge_base_id'` = 0. MAS: as três consultas a `documents`/`chunks` estão dentro de `if (kbIds.length > 0)` (:169) e `select count(*) from public.knowledge_bases` = 0 — kbIds é sempre vazio, logo o 400/42703 nunca é disparado em produção e os zeros de hoje são honestos (não há base alguma). Derrubo também a explicação do silêncio: não é o `catch` (:199-201) que produz o zero no caso do erro de coluna — os destructurings descartam `error` e o `?? 0` (:174,:180) já devolve 0 sem exceção. E o efeito final (8 áreas sempre 0) já está documentado em docs/auditoria-funcionalidades-2026-11/03-memoria-conhecimento.md:46 (lá ainda citando o filtro antigo `.domain`, hoje trocado por `.eq('name', domain)`). Consumo confere: src/components/super-cerebro/KnowledgeAreasTab.tsx:42, :103, :143-147.

### Revogar credencial mostra toast verde mesmo quando a RLS não alterou nada

`src/services/credentialVaultService.ts:292`

**Defeito.** revokeCredential faz `.update({status:'revoked'}).eq('id', id)` sem `.select()` e sem checar contagem. Quando a policy de UPDATE (`USING user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`) não casa — linha criada por service_role/seed com user_id NULL, ou workspace em que o usuário não é admin no banco —, o PostgREST devolve 204 sem erro e a função resolve com sucesso. A tela anuncia revogação que não aconteceu.

**O que o usuário vê.** Usuário com isAdmin do app (useRBAC) mas sem papel owner/admin no workspace daquela linha clica no botão Revogar (CredentialVaultPanel.tsx:326-335). Aparece "Credencial revogada"; logo depois o recarregar() repinta a mesma linha com o badge "active" — a credencial continua utilizável por agentes e workflows.

**Evidência.** src/services/credentialVaultService.ts:292-300 `const { error } = await supabaseExternal.from('credential_vault').update({ status: 'revoked', ... }).eq('id', id); if (error) throw error;` (sem select/count). src/components/automation/CredentialVaultPanel.tsx:96 `toast.success('Credencial revogada', ...)`. Policy no banco (MCP): `credential_vault_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** Usar `.update(...).eq('id', id).select('id')` e tratar array vazio como falha ("sem permissão para revogar"), como rotateCredential já faz com .select().single().

**Refutador.** O trecho citado existe: src/services/credentialVaultService.ts:294-298 `const { error } = await supabaseExternal.from('credential_vault').update({ status: 'revoked', updated_at: ... }).eq('id', id); if (error) throw error;` — sem `.select()` e sem contagem; o toast verde está em src/components/automation/CredentialVaultPanel.tsx:96. Policy conferida por MCP: `credential_vault_member_update` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`. Até aqui o achado é literal. Derrubo a gravidade: o cenário exige uma linha com user_id NULL num workspace onde o usuário não é admin, e `credential_vault` tem 0 linhas em produção (MCP) e o próprio front não consegue inserir nenhuma (achado 1 barra 100% dos inserts); só sobra linha criada por service_role/seed. Além disso o botão Revogar é gated por `!isAdmin` (CredentialVaultPanel.tsx:333). Defeito de padrão real, sem efeito observável hoje.

### Merge Wizard anuncia 'N duplicata(s) removida(s)' sem checar quantas linhas o banco realmente apagou

`src/services/entityResolutionService.ts:247`

**Defeito.** mergeEntitiesManually devolve `deleted = duplicateIds.length` e `updated = true` apenas por não ter vindo `error`. O delete não pede `count` nem `select()`, então um DELETE que afetou 0 linhas (linha já apagada por outra sessão/agente, id fora do escopo visível) é indistinguível de sucesso. O MergeWizardDialog imprime esse número direto no toast.

**O que o usuário vê.** Dois operadores (ou um agente de curadoria) trabalham o mesmo cluster. O segundo conclui o wizard e vê 'Merge concluído — 3 duplicata(s) removida(s) • canônica atualizada', mesmo que nenhuma das 3 linhas existisse mais e a canônica não tenha sido alterada. Ele fecha a tarefa acreditando que a deduplicação foi aplicada. Tela: src/components/super-cerebro/MergeWizardDialog.tsx, aberto por src/components/super-cerebro/EntityResolutionTab.tsx:252 (aba 'Resolução de Entidades' do Super Cérebro).

**Evidência.** src/services/entityResolutionService.ts:238-248 `const { error: delErr } = await supabaseExternal.from('agent_memories').delete().in('id', duplicateIds); ... deleted = duplicateIds.length;` e :224-234 `updated = true` logo após o update sem conferir retorno. Consumo: src/components/super-cerebro/MergeWizardDialog.tsx:91-99 `const { updated, deleted } = await mergeEntitiesManually({...}); toast.success(\`Merge concluído — ${deleted} duplicata(s) removida(s)${updated ? " • canônica atualizada" : ""}\`)`. Mesmo padrão em src/services/knowledgeDecayService.ts:141-154 (`return itemIds.length`) consumido por src/components/super-cerebro/DecayDetectionTab.tsx:62-63 `toast.success(\`${count} memória(s) arquivada(s)\`)`.

**Correção.** Usar `.delete({ count: 'exact' })` / `.select('id')` e `.update(...).select('id')`, devolver a contagem real e sinalizar divergência (0 linhas) como aviso em vez de sucesso.

**Refutador.** O código é o citado, mas o mecanismo de falha que o achado usa não existe nesta tabela. Conferi: src/services/entityResolutionService.ts:239-247 `const { error: delErr } = await supabaseExternal.from('agent_memories').delete().in('id', duplicateIds); ... deleted = duplicateIds.length;` (sem `count` e sem `select()`) e :226-234 `updated = true` logo após o update; consumo em src/components/super-cerebro/MergeWizardDialog.tsx:91-98 `const { updated, deleted } = await mergeEntitiesManually({...}); toast.success(...)`. DERRUBO o caminho de RLS: `pg_policies` para `agent_memories` tem UMA política, `ws_agent_memories_all`, cmd=ALL, qual `((user_id = auth.uid()) OR (workspace_id IN (select w.id from workspaces w where w.owner_id = auth.uid())))` — a mesma condição vale para SELECT e DELETE, então toda linha que o usuário enxerga no wizard ele também apaga; não há o 'id fora do escopo visível'. Sobra só a corrida entre duas sessões apagando o mesmo cluster. E é latente: `select count(*) from public.agent_memories` = 0, logo não há cluster para o wizard montar hoje. Por isso baixo, não médio.

### Criar notebook falha sempre para membro não-admin: insert em collections sem user_id

`src/services/notebooksService.ts:153`

**Defeito.** `createNotebook` insere em `public.collections` com workspace_id/knowledge_base_id/name/description/icon/color, mas sem `user_id`. A policy `collections_member_insert` exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))`. `collections.user_id` não tem default e o único trigger (`collections_fill_workspace_trg`) só preenche `workspace_id` a partir da knowledge base — logo o segundo termo só é verdadeiro para dono/admin do workspace.

**O que o usuário vê.** Super Cérebro → Notebooks, consumido por NotebooksTab (botão 'Novo notebook' e os atalhos de sugestão Comercial/Jurídico/...). Um membro do workspace com role diferente de owner/admin clica em criar e recebe sempre 'new row violates row-level security policy for table \"collections\"' no toast de falha; nenhum notebook é criado, em nenhuma tentativa.

**Evidência.** src/services/notebooksService.ts:153-164 `.from('collections').insert({ workspace_id: workspaceId, knowledge_base_id: kbId, name: ..., description: ..., icon: ..., color: ... })` (sem user_id); consumo em NotebooksTab.tsx:42-44 e :110 `onClick={() => seedSuggestion(s)}`. Banco (MCP FATOR X V2): policy `collections_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `collections.user_id` column_default NULL; `pg_get_functiondef(collections_fill_workspace)` só preenche workspace_id; `is_workspace_admin(uuid,uuid)` exige owner do workspace ou `workspace_members.role IN ('owner','admin')`.

**Correção.** Incluir `user_id: (await supabaseExternal.auth.getUser()).data.user?.id` no payload do insert (como já faz o padrão das demais escritas escopadas por RLS neste repo).

**Refutador.** Premissas verificadas por mim no banco: policy `collections_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `collections.user_id` default NULL; `collections_fill_workspace()` (pg_get_functiondef) só preenche workspace_id; `is_workspace_admin(uuid,uuid)` exige owner do workspace ou `workspace_members.role IN ('owner','admin')`. Código confere: notebooksService.ts:153-164 insere sem `user_id`. Rebaixei para baixo porque o alcance é mínimo e o usuário NÃO é enganado: `workspace_members` tem 12 linhas e apenas 1 com role fora de owner/admin (medido via MCP), e NotebooksTab.tsx:49 / :69 mostra `toast.error` com a mensagem da RLS — é feature bloqueada para 1 perfil, não medição falsa nem sucesso mentiroso.

### Painel de observabilidade de skills soma 200 linhas recortadas e apresenta como o backlog total

`src/services/skillObservabilityService.ts:76`

**Defeito.** `fetchReviewQueue` lê `skill_reclassification_reviews` com `.order('created_at', { ascending: false }).limit(200)` — as 200 MAIS NOVAS. `summarizeQueue` então calcula `pending`, `stalePending` e `oldestPendingDays` apenas sobre esse recorte, e a UI mostra esses números como se fossem a fila inteira. O comentário do próprio código diz que não há filtro de data porque 'pendentes antigos são exatamente o que o painel precisa enxergar — recortar por janela esconderia o backlog esquecido', mas o `order` DESC + `limit` esconde precisamente os antigos. `fetchHarvestRuns` tem o mesmo teto de 200 para 'Execuções' e 'Candidatos aceitos'.

**O que o usuário vê.** Tela Biblioteca de Skills (`src/pages/SkillLibraryPage.tsx:104`), bloco 'Fila de classificação'. Com 500 revisões pendentes, o card 'Pendentes' mostra no máximo 200, 'Mais antigo' mostra a idade do mais antigo entre as 200 mais novas (ex.: '3 d') em vez do real (ex.: 180 d) e 'parado(s) > N d' sai zerado. O curador conclui que a fila está em dia e deixa o backlog antigo parado — que é o cenário que o painel foi feito para detectar.

**Evidência.** src/services/skillObservabilityService.ts:70-76 comentário 'Sem filtro de data: pendentes antigos são exatamente o que o painel precisa enxergar' seguido de `.order('created_at', { ascending: false }).limit(ROW_LIMIT)`, com `const ROW_LIMIT = 200;` em :37. src/lib/skills/observability.ts:208-263 `summarizeQueue` só itera `rows` e deriva `pending`, `stalePending` e `oldestPendingDays` (`oldestPendingMs === null ? 0 : Math.floor((agora - oldestPendingMs)/DIA_MS)`) desse recorte. Consumo: src/components/skills/SkillObservabilityPanel.tsx:119-130 ('Pendentes' = `String(queue?.pending ?? 0)`, 'Mais antigo' = `${queue?.oldestPendingDays ?? 0} d`).

**Correção.** Trocar as contagens por agregação no banco (`select('*', { count: 'exact', head: true })` por status, e `min(created_at)` dos pendentes via RPC/view), ou, para o campo 'Mais antigo', ordenar ascendente — não somar um recorte de 200 linhas e rotulá-lo de total.

**Refutador.** Contradição real e verificada: src/services/skillObservabilityService.ts:70-76 tem o comentário 'Sem filtro de data: pendentes antigos são exatamente o que o painel precisa enxergar' seguido de `.order('created_at', { ascending: false }).limit(ROW_LIMIT)` com `ROW_LIMIT = 200` (:37) — DESC + limit esconde justamente os antigos; src/lib/skills/observability.ts:215-263 deriva `pending`, `stalePending` e `oldestPendingDays` só das linhas recebidas; exibição em src/components/skills/SkillObservabilityPanel.tsx:119-130 ('Pendentes', 'Mais antigo', 'parado(s) > N d'). Rebaixo para baixo: `skill_reclassification_reviews` tem 0 linhas em produção, então o engano só aparece acima de 200 revisões — nenhum efeito observável hoje.

