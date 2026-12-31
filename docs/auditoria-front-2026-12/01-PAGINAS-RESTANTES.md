# Auditoria front-end — frente 5: leitura integral das páginas não cobertas

Complemento de `00-RELATORIO.md`. Cada página deste lote foi lida na íntegra por um agente
e cada achado passou por um refutador independente, instruído a derrubar na dúvida.
**Só os achados CONFIRMADOS pelo refutador estão aqui.**

## O que foi medido

- **79 arquivos lidos na íntegra**, dos quais **42 páginas** de `src/pages/`.
- **67 achados brutos → 51 confirmados** pelo refutador (16 derrubados: pré-existentes já documentados, cenário que a UI não permite, ou evidência fraca).
- 20 agentes, 579 chamadas de ferramenta, 0 erros.

### Erro na lista de entrada (registrado de propósito)

A lista de páginas a ler tinha 99 nomes, mas **59 deles não existem no repositório**:
foi montada a partir de nomes de rota e de memória, não de `ls src/pages/`. Os agentes conferiram
cada ausência antes de pular (ex.: `FinOpsPage.tsx` não existe; o tema FinOps está em `BillingPage.tsx`).

Consequência: esta frente cobriu 42 das 141 páginas de `src/pages/`. **102 páginas**
seguem sem leitura integral nesta frente; a lista sai de `ls src/pages/*.tsx` menos as
listadas como lidas acima.

## P0 — quebrado agora

### Arena nunca funciona: a página lê `text`/`usage` e a edge devolve `content`/`tokens` — toda batalha termina em TypeError

`src/pages/AgentArenaPage.tsx:79`

**Defeito.** A página tipa e lê a resposta do `llm-gateway` como `{ text, usage: { total_tokens, cost } }` (`:67`, `:83-99`), mas a edge responde `{ content, model, provider, tokens: {...}, cost_usd, latency_ms, ... }` (`supabase/functions/llm-gateway/index.ts:1764-1771`). Logo `resA.text`/`resB.text` são `undefined` e, no juiz, `judgement.text` também é `undefined` — `judgement.text.replace(/```json|```/g, '')` na linha 79 estoura `TypeError: Cannot read properties of undefined (reading 'replace')`. O `catch` (`:103-105`) converte isso em toast de erro. Comparação: o `AgentPlayground.tsx:124` lê `res.content`, o nome certo.

**O que o usuário vê.** Usuário escolhe Competidor A e B, escreve o desafio e clica em "Iniciar Batalha": as 3 chamadas de LLM são feitas e pagas (2 agentes + 1 juiz), e no fim aparece só "Erro na arena: Cannot read properties of undefined (reading 'replace')". Nenhum resultado é exibido, em nenhuma tentativa — a tela inteira é inútil hoje e custa dinheiro a cada clique.

**Evidência.** AgentArenaPage.tsx:79 `const evalData = JSON.parse(judgement.text.replace(/```json|```/g, ''));` · AgentArenaPage.tsx:67 `)) as Array<{ text: string; usage?: { total_tokens: number; cost: number } }>;` · llm-gateway/index.ts:1764-1765 `JSON.stringify({ content: result.content, model: usedModel, ...` (não existe campo `text` nem `usage` na resposta)

**Correção.** Ler os campos reais em AgentArenaPage: `resA.content` (fallback `?? ''`), `resA.tokens?.total`, `resA.cost_usd`, e `judgement.content` na linha 79 (com guarda `typeof === 'string'` antes do `.replace`). Tipar a resposta a partir do contrato da edge em vez de um cast local, para o typecheck pegar o próximo rename.

**Refutador.** Reproduzi lendo os dois lados. `src/pages/AgentArenaPage.tsx:67` tipa a resposta como `{ text; usage? }` e `:79` faz `JSON.parse(judgement.text.replace(...))`; a edge responde `content`/`tokens`/`cost_usd` em `supabase/functions/llm-gateway/index.ts:1763-1771` (não há campo `text` nem `usage` no corpo). Não existe normalização no caminho: `src/services/llmGatewayService.ts:93-146` (`invokeLLMGateway`) só repassa o body e `tracedInvoke` devolve `return data as T` (`llmGatewayService.ts:79`) — nada renomeia `content` para `text`. O irmão correto confirma o contrato: `src/components/agent-builder/AgentPlayground.tsx:124` lê `res.content`. Logo `judgement.text` é `undefined` e o `.replace` estoura; o `catch` de `AgentArenaPage.tsx:102-105` vira toast. Nenhum caminho alternativo derruba isto.

## P1 — alto

### Builder abre agente que não carregou e pode salvar por cima do agente anterior

`src/pages/AgentBuilder.tsx:164`

**Defeito.** A página chama `loadAgentFromDB(id)` sem tratar falha, e a store, quando a consulta erra ou não acha a linha, apenas desliga o loading mantendo o `agent` que já estava em memória. Não há toast, estado de erro nem redirecionamento — o builder renderiza normalmente.

**O que o usuário vê.** Usuário está em /builder/<A>, clica num link para /builder/<B> (agente apagado por outro usuário, id errado, ou leitura barrada por RLS). A tela continua mostrando os dados do agente A sob a URL do B; ele edita o prompt achando que mexe em B e salva — `saveAgent` usa `get().agent.id`, que ainda é A, e sobrescreve o agente A. Em carga direta da URL (store zerada) o efeito é outro: formulário vazio como se fosse um agente novo, e salvar cria um agente extra em vez de editar.

**Evidência.** AgentBuilder.tsx:163-170 `useEffect(() => { if (id) { loadAgentFromDB(id); } else { resetAgent(); } }, [id]);` — sem leitura de erro. src/stores/agentBuilderStore.ts:141-146 `if (!error && data) { ...set({ agent, ... }) } else { set({ isLoading: false }); }`. src/stores/agentBuilderStore.ts:193 `if (agent.id) { ... .eq('id', agent.id as string)` — o save usa o id que está na store, não o da URL.

**Correção.** Na store, guardar o resultado (`loadError`/`notFound`) e, no erro, limpar o agente em memória (`resetAgent()`) para não deixar dado de outro registro na tela. Em AgentBuilder.tsx, renderizar `QueryErrorState` (com retry) quando a carga falhar e um "agente não encontrado" com link para /agents quando `maybeSingle` voltar vazio, antes de montar o `AgentBuilderLayout`.

**Refutador.** Reproduzido. `src/pages/AgentBuilder.tsx:163-170` chama `loadAgentFromDB(id)` sem ler nada de volta, e só trata `isLoading` (:185-191). `src/stores/agentBuilderStore.ts:132-146`: `maybeSingle()` → `if (!error && data) { set({agent, ...}) } else { set({ isLoading: false }) }` — erro de RLS/rede e linha inexistente (data=null, error=null) caem no mesmo else, que mantém o agente anterior em memória; não há toast, nem `loadError`, nem redirect, e nenhum `resetAgent()` na saída da rota (os únicos chamadores são AgentBuilder.tsx:167, AgentBuilderLayout.tsx:231 e SettingsModule.tsx:211, todos por ação do usuário). O save confirma o pior caso: `src/stores/agentBuilderStore.ts:193-203` usa `get().agent.id` (ainda o agente A) e o travamento otimista compara `current.version !== agent.version` contra a linha de A — versões iguais, nenhum conflito, sobrescreve A. Agrava: o autosave de `:110-119` dispara `saveAgent()` sozinho após 5s com `agendadoPara = get().agent.id` = A. O segundo ramo também confere: `DEFAULT_AGENT` (src/data/agentBuilderData.ts:25-157) não tem `id`, logo `if (agent.id)` é falso e o save insere um agente novo.

### Painel "Detalhes da execução" fica em spinner eterno para toda run recém-disparada

`src/pages/AgentEvalsPage.tsx:305`

**Defeito.** O painel usa `results.length === 0` como se fosse "carregando" (305-306) e nunca lê `isLoading`/`isError` de `useEvalResults` (linha 53). Uma run existe com 0 resultados em dois casos reais: (a) enquanto ela está rodando — a edge insere a run com `status: 'running'` e só depois grava cada item (`agent-eval-runner/index.ts:227-231` e `:267`); (b) quando a query de `agent_eval_results` falha. Nos dois, o array vem vazio com `isLoading: false` e a UI mostra spinner para sempre. Como já está registrado que não há polling (docs/qa/01-INVENTARIO.md:2258), nada o encerra sozinho.

**O que o usuário vê.** Usuário clica "Executar" num dataset, recebe o toast "Avaliação iniciada", vai na aba Execuções e clica na run que aparece como "Executando". O painel da direita gira indefinidamente — não diz "em andamento", não diz quantos itens faltam, e nem quando a run termina ele se resolve sem o usuário trocar de aba/janela (refetch on focus) ou recarregar a página.

**Evidência.** src/pages/AgentEvalsPage.tsx:303-307 `{!selectedRunId ? (...) : results.length === 0 ? (<Loader2 ... animate-spin />) : (`; :53 `const { data: results = [] } = useEvalResults(selectedRunId);` (sem `isLoading`/`isError`). Edge grava a run antes dos resultados: supabase/functions/agent-eval-runner/index.ts:231 `status: 'running'`, inserts de resultado só em :267 e :281.

**Correção.** Trocar o ternário por `isLoading` real (`const { data: results = [], isLoading: loadingResults, isError } = useEvalResults(selectedRunId)`): spinner só em `loadingResults`; com run em `queued`/`running` e 0 itens, mostrar "execução em andamento, aguardando o primeiro item julgado"; com `isError`, mostrar erro.

**Refutador.** Reproduzido lendo o código, e é pior do que o achado diz. src/pages/AgentEvalsPage.tsx:303-307 usa `results.length === 0` como se fosse carregando; :53 `const { data: results = [] } = useEvalResults(selectedRunId)` não lê `isLoading` nem `isError`. A run nasce com 0 resultados: supabase/functions/agent-eval-runner/index.ts:224-236 insere com `status: 'running'` e os `agent_eval_results` só entram no laço assíncrono (:265-278 e :280-291), depois da resposta HTTP. Correção ao achado: o escape "refetch on focus" que ele cita NÃO existe — src/App.tsx:179 define `refetchOnWindowFocus: false` no QueryClient, e com `staleTime: 5min`/`gcTime: 10min` (App.tsx:172-173) nem trocar de aba resolve; só recarregar a página. A ausência de polling já está registrada (docs/qa/01-INVENTARIO.md:2258, D16), mas o spinner eterno desta página não.

### Skills do template anterior vão para o agente errado ao usar a recomendação automática

`src/pages/AgentTemplatesPage.tsx:81`

**Defeito.** `linkedSkillIds` é estado da página e só é escrito pelo `TemplateLinkedSkillsPanel`, que vive dentro do Dialog. Fechar o Dialog (linha 358 `onOpenChange` só faz `setSelectedTemplateForDetail(null)`; linha 501 "Cancelar" idem) desmonta o painel sem limpar `linkedSkillIds`. O caminho do `TemplateRecommenderCard` (linha 190, `onUseTemplate={(t) => forkMutation.mutate(t)}`) cria o agente sem abrir o Dialog, então a mutation lê (linha 123-125) as skills que ficaram do template aberto antes e as instala no agente novo. Não é um estado só visual: `bulkInstallSkills` dá upsert em `agent_installed_skills` e ainda incrementa `increment_skill_installs` das skills erradas (src/services/skillsRegistryService.ts:152-168), e o toast de sucesso informa "N skill(s) instalada(s)" (linha 140) como se fossem as do template escolhido.

**O que o usuário vê.** Usuário abre "Ver Detalhes" do blueprint A (o painel pré-seleciona as skills de match forte), clica em Cancelar, rola até o card de recomendação automática e clica em "Usar este blueprint" no blueprint B. O agente B nasce com as skills do blueprint A instaladas, o contador público de instalação dessas skills sobe, e a tela diz que a criação deu certo.

**Evidência.** L81 `const [linkedSkillIds, setLinkedSkillIds] = useState<string[]>([]);` · L123-125 `if (saved.id && linkedSkillIds.length > 0) { const result = await bulkInstallSkills(saved.id, linkedSkillIds);` · L190 `onUseTemplate={(t) => forkMutation.mutate(t)}` · L358 `onOpenChange={(open) => !open && setSelectedTemplateForDetail(null)}` (nenhum `setLinkedSkillIds([])`)

**Correção.** Limpar `setLinkedSkillIds([])` ao fechar o Dialog (linhas 358 e 501) e passar as skills explicitamente para a mutation (`forkMutation.mutate({ template, skillIds })`), com o caminho do recomendador mandando lista vazia, em vez de a mutation ler estado global da página.

**Refutador.** Reproduzido na leitura. `linkedSkillIds` é estado da página (src/pages/AgentTemplatesPage.tsx:81) e o único escritor é o painel do Dialog via `onChange={setLinkedSkillIds}` (AgentTemplatesPage.tsx:493). O painel pré-seleciona os match fortes num efeito (src/components/agents/TemplateLinkedSkillsPanel.tsx:110-114 `useEffect(() => { onChange(strongIds.length > 0 ? strongIds : []); }, [template.id, strongIds.join('|')])`), ou seja, abrir "Ver Detalhes" já grava ids no estado da página. Fechar não limpa: AgentTemplatesPage.tsx:358 `onOpenChange={(open) => !open && setSelectedTemplateForDetail(null)}` e :501 `onClick={() => setSelectedTemplateForDetail(null)}` — nenhum `setLinkedSkillIds([])`. O caminho do recomendador não remonta o painel: AgentTemplatesPage.tsx:190 `onUseTemplate={(t) => forkMutation.mutate(t)}` e TemplateRecommenderCard.tsx:128 `onClick={() => onUseTemplate(rec.template)}` chamam a mutation direto, que lê o estado pendurado em :123-125 `if (saved.id && linkedSkillIds.length > 0) { const result = await bulkInstallSkills(saved.id, linkedSkillIds)`. O efeito não é visual: skillsRegistryService.ts:154-158 faz `upsert` em `agent_installed_skills` e :166-168 dispara `increment_skill_installs` por skill instalada (contador sem caminho de decremento), enquanto o toast de :140 informa "N skill(s) instalada(s)" como se fossem as do blueprint escolhido. Nada em docs/ cobre isto (grep por AgentTemplatesPage em docs/ só devolve rota/catálogo divergente, toast de sucesso com workspace NULL e itens de design).

### Orçamento diário/semanal nunca registra consumo: o trigger só soma em `period = 'monthly'`

`src/pages/BudgetsPage.tsx:274`

**Defeito.** `current_usd` só é incrementado pelo trigger `trg_usage_update_budget` (AFTER INSERT em `usage_records`), cuja função filtra `AND period = 'monthly'`. Orçamentos criados como Diário ou Semanal ficam com `current_usd = 0` para sempre: a página mostra "$0.00 de $X", barra zerada, nunca entra em `overThreshold` (`:186-188`) e nunca gera `budget_events` nem alerta.

**O que o usuário vê.** Usuário cria "Campanha — limite diário US$ 20", os agentes gastam US$ 60 no dia; a tela continua mostrando US$ 0.00 consumido, sem alerta de threshold, e o alerta global do topo nunca aparece. O orçamento diário não protege nada e ainda dá a impressão de que o gasto está sob controle.

**Evidência.** BudgetsPage.tsx:274-276 (`daily`/`weekly`/`monthly` no Select) · produção, `pg_get_functiondef('public.update_budget_on_usage')` (26/12): `UPDATE public.budgets SET current_usd = current_usd + NEW.cost_usd ... WHERE workspace_id = NEW.workspace_id AND is_active = true AND period = 'monthly';` · trigger ativo: `trg_usage_update_budget AFTER INSERT ON usage_records`

**Correção.** Ou fazer a função somar em todo orçamento ativo do workspace (com a janela de competência de cada período, incluindo reset no virar do período), ou deixar na tela só o período que o motor honra (mensal) enquanto o resto não existir — hoje a UI promete um controle que o banco não executa.

**Refutador.** Li a função em produção: `pg_get_functiondef('public.update_budget_on_usage')` = `UPDATE public.budgets SET current_usd = current_usd + NEW.cost_usd ... AND period = 'monthly'` (mesmo texto das migrations `20260401200000_implement_all_features.sql:220-236`, que também cria `trg_usage_update_budget AFTER INSERT ON usage_records`). Grep em `supabase/migrations/*.sql` mostra que esse é o único lugar que soma `current_usd` — não há outro caminho que alimente orçamento diário/semanal. E o caminho está vivo: `usage_records` é escrito por `llm-gateway`, `_shared/ai-provider.ts`, `voice-synthesize`, entre outras. Resultado: Diário/Semanal ficam em `current_usd = 0`, nunca entram em `overThreshold` (`BudgetsPage.tsx:188-190`) e nunca alertam. Silencioso e promete proteção que não existe: alto se sustenta.

### No celular, voltar para a lista de agentes no chat nao funciona: a tela cai de volta na conversa

`src/pages/ChatWithAgentPage.tsx:153`

**Defeito.** O efeito de auto-selecao roda sempre que activeId fica nulo e, sem nenhum guarda de 'so na primeira montagem', reseleciona o primeiro agente e navega de volta para /chat/<id>. As duas unicas formas de sair da conversa (botao Voltar do ChatHeader, linha 580, e o atalho Esc, linha 533) fazem exatamente setActiveId(null) + navigate('/chat') — ou seja, disparam o efeito que desfaz a acao.

**O que o usuário vê.** No celular (o botao Voltar do ChatHeader e md:hidden, so existe abaixo de 768px) o usuario esta conversando com o agente B e toca na seta Voltar para escolher outro agente. A lista pisca por um frame e a tela volta sozinha para a conversa do primeiro agente da lista. O mesmo acontece ao apertar Esc. Nao ha outro caminho para a lista: o painel lateral so aparece a partir de md (linha 565, 'hidden md:flex'), entao no celular o usuario fica preso em uma conversa que nem escolheu.

**Evidência.** linhas 153-159: useEffect(() => { if (!activeId && agents.length > 0) { const first = agents[0].id; setActiveId(first); navigate(`/chat/${first}`, { replace: true }); } }, [activeId, agents, navigate]);  — contra linha 580-583: onBack={() => { setActiveId(null); navigate('/chat'); }}  e linha 533-536: if (e.key === 'Escape' && activeAgent && window.matchMedia('(max-width: 767px)').matches) { setActiveId(null); navigate('/chat'); }

**Correção.** Condicionar a auto-selecao a uma primeira vez so (ex.: um useRef autoSelectedRef setado no primeiro disparo, ou so auto-selecionar quando routeAgentId tambem for undefined E a navegacao nao tiver partido do Voltar). O mais direto: trocar a dependencia por `agents` e exigir `!routeAgentId && !autoSelectedRef.current` antes de selecionar.

**Refutador.** Reproduzido lendo o codigo. src/pages/ChatWithAgentPage.tsx:153-159 — o efeito tem deps [activeId, agents, navigate] e nenhum guarda de primeira montagem; src/pages/ChatWithAgentPage.tsx:580-583 (onBack) e :533-536 (Esc) fazem setActiveId(null) + navigate('/chat'), o que zera activeId e redispara o efeito, que chama setActiveId(agents[0].id) + navigate('/chat/<id>', {replace:true}). O segundo efeito (:162-166, 'Sincroniza URL <-> activeId') nao impede: so age quando routeAgentId existe. Sem outra saida no celular: o painel da lista esta em :565 com activeAgent ? 'hidden md:flex' e o botao Voltar do ChatHeader e md:hidden (src/components/chat/ChatHeader.tsx:40 'className="md:hidden"'). Nao achei registro em docs/: grep ChatWithAgentPage em docs/ e ESTADO-ATUAL.md so devolve itens de prompt/streaming/skills (docs/auditoria-2026-12-14/detalhe/L801.md:98, docs/auditoria-funcionalidades-2026-11/00-RESUMO.md:63) e rota x navegacao (docs/qa/01-INVENTARIO.md:470). Gravidade mantida: trava a escolha de agente em toda a faixa <768px; deep link /chat/<id> ainda funciona, mas pela UI nao ha volta.

### Falha de leitura vira "você ainda não tem agentes" no Dashboard

`src/pages/DashboardPage.tsx:65`

**Defeito.** A página só lê `data` e `isLoading` do useQuery; o service engole o erro e devolve `[]`. Com `agents.length === 0` a tela renderiza o empty state "Inicie sua Frota Neural / Criar Primeiro Agente" (:156-164), ou seja: erro de rede/RLS é apresentado como "o workspace não tem nenhum agente". O guard que existe exatamente contra isso (src/test/query-error-state-guard.test.ts) varre só `src/components`, então nenhuma página é coberta.

**O que o usuário vê.** Usuário com 12 agentes abre o Dashboard com o Supabase fora do ar (ou sem permissão de RLS). Vê a tela de boas-vindas convidando a criar o primeiro agente, sem nenhum aviso de erro, e os KPIs em 0 requests / $0,00 (:136, :194-205). Clica em "Criar Primeiro Agente" achando que perdeu a frota.

**Evidência.** DashboardPage.tsx:65 `const { data: agents = [], isLoading } = useQuery({ queryKey: ['agents'], queryFn: listAgentsForDashboard, retry: 2 });` — sem `isError`. dashboardService.ts:38-46 `if (error) { logger.error(...); return []; }` e `catch { ... return []; }`. query-error-state-guard.test.ts:19 `const COMPONENTS_DIR = join(process.cwd(), 'src', 'components');` — universo do guard não inclui `src/pages`.

**Correção.** Ler `isError`/`error` nas três consultas e renderizar `src/components/shared/QueryErrorState.tsx` (variant block, onRetry=refetch) ANTES do empty state; parar de converter erro em `[]` em dashboardService (propagar como os services de evaluations fazem com `wrapErr`). Mesmo defeito, mesma correção, em EvaluationsPage.tsx:19-26 e MemoryPage.tsx:39-50. Estender o guard para `src/pages` fecha a porta para a próxima.

**Refutador.** Reproduzido linha a linha. `src/pages/DashboardPage.tsx:65-69` desestrutura só `data`/`isLoading` (`useQuery({queryKey:['agents'], queryFn: listAgentsForDashboard, retry: 2})`), sem `isError`. `src/services/dashboardService.ts:36-44` engole tudo: `if (error) { logger.error(...); return []; }` e `catch { return []; }`. O ternário de `src/pages/DashboardPage.tsx:156` (`agents.length === 0 ?`) envolve TODO o conteúdo abaixo do header, então com erro o usuário vê só o `SharedEmptyState` "Inicie sua Frota Neural / Criar Primeiro Agente" (:157-164) e o header com `{usageStats?.totalRequests || 0} Requests` (:136). O guard realmente não alcança páginas: `src/test/query-error-state-guard.test.ts:19` fixa `COMPONENTS_DIR = join(process.cwd(),'src','components')` e `grep 'src/pages'` no arquivo = 0 ocorrências. Nos docs só há o caso vizinho (BudgetWidget/CostAnomalyWidget isentos como órfãos, docs/auditoria-2026-12-14/detalhe/A3.md:125) e a correção de outra página (PublicHelpCenterPage, etapa 238) — a própria DashboardPage não está registrada. Gravidade mantida: o repo classificou essa mesma classe como Alta nas etapas 224-237.

### FineTuningPage: "Dataset preparado" com toast de sucesso mesmo quando a edge responde que o fine-tuning não é viável

`src/pages/FineTuningPage.tsx:261`

**Defeito.** `prepare_dataset` devolve `status: 'ready' | 'warning'` e um array `issues` com os bloqueios ("Dataset muito pequeno", "CRÍTICO: Menos de 10 amostras. Fine-tuning não é viável."). A página descarta os dois: lê só `result.samples_count` e dispara `toast.success('Dataset preparado a partir das traces do agente')` em qualquer caso. Nem o tipo `PrepareDatasetResult` (fineTuningService.ts:41-45) declara `status`/`issues`, então o aviso não chega à UI em nenhuma forma.

**O que o usuário vê.** Agente com 4 traces de `llm_call`. O usuário clica "Preparar dataset", recebe o toast verde "Dataset preparado a partir das traces do agente" e segue para "Iniciar fine-tuning" — enquanto a resposta que acabou de chegar dizia textualmente que o treino não é viável com menos de 10 amostras.

**Evidência.** src/pages/FineTuningPage.tsx:261-267 `const result = await prepareDataset(id, {...}); setSamplesCount(result.samples_count ?? 0); toast.success('Dataset preparado a partir das traces do agente');` vs supabase/functions/hf-autotrain/index.ts:108-110 `if (dataset.length < 10) issues.push('CRÍTICO: Menos de 10 amostras. Fine-tuning não é viável.'); return hfJsonResponse(req, { status: issues.length === 0 ? 'ready' : 'warning', ..., issues, ... })`

**Correção.** Incluir `status` e `issues: string[]` em `PrepareDatasetResult` e, no handler, trocar o `toast.success` por `toast.warning`/Alert listando `issues` quando `status !== 'ready'` (e bloquear ou avisar no botão "Iniciar fine-tuning").

**Refutador.** Reproduzido linha a linha: supabase/functions/hf-autotrain/index.ts:107-109 monta `issues` ('Dataset muito pequeno: N amostras' e 'CRÍTICO: Menos de 10 amostras. Fine-tuning não é viável.') e devolve `status: issues.length === 0 ? 'ready' : 'warning'`; src/services/fineTuningService.ts:41-45 (`PrepareDatasetResult`) não declara status nem issues e :75-84 `prepareDataset` só repassa o JSON cru; src/pages/FineTuningPage.tsx:258-266 lê apenas `result.samples_count ?? 0` e chama `toast.success('Dataset preparado a partir das traces do agente')` em qualquer caso. Agrava: a edge nunca devolve `samples_count` (devolve `dataset_size`, index.ts:109), então a linha de resumo :435-437 mostra sempre "0 exemplos prontos a partir das traces" — o único sinal que sobra é um 0 ambíguo ao lado de um toast verde. Gravidade alto mantida.

### MCPServersPage le `tools`, mas o registro grava em `tools_discovered`: KPI de tools sempre 0

`src/pages/MCPServersPage.tsx:73`

**Defeito.** registerMCPServer insere as tools descobertas na coluna `tools_discovered` (mcpRegistry.ts:59), enquanto a pagina soma e lista `srv.tools` (MCPServersPage.tsx:73 e :154) e o proprio toast de sucesso usa `srv.tools?.length` (:53). As duas colunas existem e sao independentes: `tools JSONB NOT NULL DEFAULT '[]'` e `tools_discovered JSONB NOT NULL DEFAULT '[]'` (migration 20261126234500_objetos_raiz_tipos_e_colunas.sql:1914-1915), e nao ha trigger copiando uma para a outra (pg_trigger em mcp_servers = so update_mcp_servers_updated_at). Logo `srv.tools` e sempre [] para qualquer servidor registrado por esta tela.

**O que o usuário vê.** Dono registra um servidor MCP que responde com 12 tools. O toast diz "Conectado: 0 tools descobertas", o card "Tools" do topo fica 0 e o bloco "Tools descobertas" nunca aparece — mesmo com o status "Conectado" e as 12 tools gravadas em tools_discovered. Parece que a descoberta falhou quando ela funcionou.

**Evidência.** mcpRegistry.ts:59 `tools_discovered: asJson(tools ...)`; MCPServersPage.tsx:53 `srv.tools?.length ?? 0`, :73 `Array.isArray(sv.tools) ? sv.tools.length : 0`, :154 `(Array.isArray(srv.tools) ? srv.tools : [])`; migration 20261126234500:1914-1915; `select jsonb_array_length(tools), jsonb_array_length(tools_discovered) from mcp_servers` (tabela hoje com 0 linhas, nenhuma copia automatica)

**Correção.** Mapear no listMCPServers/registerMCPServer `tools: row.tools_discovered` (e `resources: row.resources_discovered`) antes de devolver MCPServer, ou gravar nas duas colunas. Uma unica coluna como fonte da verdade e o ideal — hoje o front le a que ninguem escreve.

**Refutador.** Confirmado ponta a ponta: mcpRegistry.ts:59 grava `tools_discovered`, listMCPServers (mcpRegistry.ts:18-25) devolve a linha crua e MCPServersPage.tsx:53/73/154 le `srv.tools`. Medi o banco de producao (qdlnzopxrlsoljcrcmzv): `mcp_servers` tem as duas colunas independentes (tools jsonb NOT NULL default '[]' na posicao 26, tools_discovered jsonb default '[]' na 27) e o unico trigger e `update_mcp_servers_updated_at` (BEFORE UPDATE) — nada copia. Pior que o relatado: mcpRegistry.ts:164 `getAllMCPTools` tambem le `server.tools`, entao as tools descobertas nunca chegam a MCPServersPanel.tsx:26 nem a nenhum consumidor. Gravidade alto se sustenta.

## P2 — médio

### Exclusão de dataset bloqueada pela RLS mostra "Dataset removido" e a linha continua na tabela

`src/hooks/useAgentEvals.ts:138`

**Defeito.** `useDeleteEvalDataset` só trata o caminho feliz: `onSuccess` dispara `toast.success('Dataset removido')` e não existe `onError`. O DELETE no PostgREST com RLS restritiva não retorna erro — filtra as linhas e devolve 0 afetadas. A policy é `created_by = auth.uid() OR is_workspace_admin(...)` (supabase/migrations/20260416235801_b353d2e2-3173-4569-acaa-f4bbc31b6812.sql:73-75), e a página mostra o botão de lixeira em toda linha, inclusive nas de datasets criados por outro membro. O hook também não checa a contagem de linhas afetadas, então o sucesso é presumido sempre.

**O que o usuário vê.** Membro comum (não admin) clica na lixeira de um dataset criado por um colega: aparece o toast verde "Dataset removido", a lista é invalidada, refaz a consulta — e a linha reaparece, intacta. O usuário acha que apagou. No caso simétrico (erro real de rede), não há `onError`: nenhum toast, nenhuma pista, o usuário só vê a linha continuar lá.

**Evidência.** src/hooks/useAgentEvals.ts:131-143 — `mutationFn` faz `.delete().eq('id', id)` e só checa `error`; `onSuccess: () => { qc.invalidateQueries(...); toast.success('Dataset removido'); }`, sem `onError`. Chamado sem tratamento em src/pages/AgentEvalsPage.tsx:240 `onClick={() => deleteDataset.mutate(d.id)}`.

**Correção.** No `mutationFn`, usar `.delete({ count: 'exact' }).eq('id', id)` e lançar quando `count === 0` ("você não tem permissão para excluir este dataset"); adicionar `onError: (e) => toast.error(e.message)`. Opcionalmente esconder/desabilitar a lixeira quando `d.created_by !== user.id` e o usuário não for admin do workspace.

**Refutador.** Metade confirmada, metade derrubada. Confirmado: src/hooks/useAgentEvals.ts:134-142 faz `.delete().eq('id', id)` sem checar linhas afetadas e `onSuccess` dispara `toast.success('Dataset removido')`; a policy de DELETE é `created_by = auth.uid() OR is_workspace_admin(...)` (migrations/20260416235801_...sql:74-76) e DELETE sob RLS filtra as linhas sem devolver erro; a lixeira aparece em toda linha (AgentEvalsPage.tsx:240), inclusive de dataset de colega. DERRUBADO o segundo cenário ("erro real de rede: nenhum toast, nenhuma pista"): src/App.tsx:181-186 define `defaultOptions.mutations.onError` com `toast.error('Operação falhou', { description: msg })`; como `useDeleteEvalDataset` não declara `onError` próprio, o default do QueryClient vale e o erro de rede aparece na tela. Resta só o falso sucesso por 0 linhas afetadas.

### Remover servidor MCP ignora o erro do delete e sempre mostra "Servidor removido"

`src/lib/mcp/mcpRegistry.ts:150`

**Defeito.** removeMCPServer faz `await supabaseExternal.from('mcp_servers').delete().eq('id', serverId)` sem desestruturar nem checar `error`. A funcao resolve com sucesso mesmo quando o Postgres recusa (RLS 42501, FK), entao a mutation de MCPServersPage.tsx:63-70 cai em onSuccess e dispara toast.success('Servidor removido'). O invalidateQueries logo em seguida traz o servidor de volta para a lista.

**O que o usuário vê.** Usuario sem permissao de escrita (ou com policy de delete ausente em mcp_servers) clica em "Remover": ve o toast verde "Servidor removido", a lista pisca e o servidor reaparece. Nenhuma mensagem de erro em lugar nenhum — ele conclui que e bug de tela e repete a acao.

**Evidência.** mcpRegistry.ts:140-151 — `await supabaseExternal.from('mcp_servers').delete().eq('id', serverId);` (sem `const { error } =` e sem `if (error) throw error`), diferente de reconnectMCPServer:125-134 que checa; MCPServersPage.tsx:63-70 `onSuccess: () => toast.success("Servidor removido")`

**Correção.** `const { error } = await supabaseExternal.from('mcp_servers').delete().eq('id', serverId); if (error) throw error;` — mesmo padrao das outras funcoes do arquivo. O onError da mutation ja existe e passa a mostrar a mensagem real.

**Refutador.** Confirmado o codigo: src/lib/mcp/mcpRegistry.ts:150 `await supabaseExternal.from('mcp_servers').delete().eq('id', serverId);` sem desestruturar error, contra reconnectMCPServer que faz `const { error } = ...; if (error) throw error;` em mcpRegistry.ts:125-134; MCPServersPage.tsx:65-67 toast.success('Servidor removido'). Corrijo a gravidade de alto para medio porque o cenario principal descrito esta errado: delete barrado por RLS no PostgREST nao devolve 42501, devolve 204 com zero linhas afetadas — checar `error` nao pegaria esse caso. O que a falta do check realmente engole e erro de FK/constraint/rede.

### Arena ignora os agentes escolhidos: modelo fixo `gpt-4o` para os dois e `agentId` descartado pelo contrato da edge

`src/pages/AgentArenaPage.tsx:58`

**Defeito.** As duas chamadas mandam `model: 'gpt-4o'` fixo e só as mensagens do prompt — nenhum system prompt, temperatura, max_tokens ou modelo do agente selecionado entra na chamada. Além disso a página manda `agentId` (camelCase); o contrato zod da edge declara `agent_id` (`supabase/functions/_shared/contracts.ts:90`) e `parseBody` usa `safeParse` (zod remove chave desconhecida), então a edge destrutura `agent_id` como `undefined` (`llm-gateway/index.ts:860`). Consequência: `checkGuardrails` retorna liberado sem checar nada (`:219`), o budget por agente não é consultado (`:1216`) e o consumo é gravado no UUID `00000000-0000-0000-0000-000000000000` (`:424`, `:449`).

**O que o usuário vê.** Depois de corrigido o achado crítico acima, o usuário coloca "Agente Jurídico" contra "Agente Comercial" e recebe dois textos produzidos pela mesma configuração (gpt-4o, sem persona), com placar e "VENCEDOR" decididos por ruído do juiz — a tela afirma comparar agentes e compara nada. Em paralelo, o custo da batalha não é atribuído a nenhum agente e os guardrails do agente não rodam.

**Evidência.** AgentArenaPage.tsx:57-66 `invokeLLMGateway({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }], agentId: agentA })` · contracts.ts:90 `agent_id: z.string().uuid().optional(),` · llm-gateway/index.ts:860 `const { model, messages, temperature, max_tokens, stream, workspace_id, agent_id, session_id } = body;`

**Correção.** Carregar os agentes com modelo/prompt (a página hoje só traz `listAgentSummaries`) e montar cada chamada com o `model` e o system prompt do respectivo agente; trocar `agentId:` por `agent_id:` no corpo (ou normalizar em `invokeLLMGateway`, que é o único ponto que ainda usa camelCase) para que guardrail, budget e usage voltem a ser atribuídos ao agente.

**Refutador.** Os fatos conferem: `AgentArenaPage.tsx:56-66` manda `model: 'gpt-4o'` fixo, sem system prompt/temperature/max_tokens, e usa a chave `agentId`; o contrato é `agent_id` (`supabase/functions/_shared/contracts.ts:90`) e `parseBody` valida com `safeParse` de schema zod não-strict (`supabase/functions/_shared/validation.ts:78-135`), que descarta chave desconhecida — a edge destrutura `agent_id` undefined (`llm-gateway/index.ts:859-860`). Daí `checkGuardrails` retorna `{passed:true}` sem ler nada (`llm-gateway/index.ts:219`), o budget por agente não vê agente (`:1216`) e a telemetria grava no UUID zero (`:424`). Corrijo a gravidade: o efeito visível para o usuário (comparar duas configurações idênticas) está hoje 100% mascarado pelo achado crítico acima — a tela nunca chega a exibir resultado — e o volume é de 3 chamadas por clique manual; sobra a má atribuição de custo e o guardrail de agente que não roda. Isso é médio, não alto.

### Botão "Pausar" do Agent Debugger não pausa nada

`src/pages/AgentDebuggerPage.tsx:81`

**Defeito.** O handler é `paused ? resume() : setPaused(false)`. No estado em que o botão exibe o rótulo "Pausar" (`paused === false`), o clique chama `setPaused(false)` — escreve o valor que já está lá. O botão nunca volta para "Continuar": a condição está invertida, deveria ser `setPaused(true)`.

**O que o usuário vê.** Usuário clica em "Continuar", o botão troca para "Pausar" e clicar nele não muda nada — nem rótulo, nem ícone, nem estado; só um novo "Continuar" (inalcançável) voltaria.

**Evidência.** linha 81: `onClick={() => (paused ? resume() : setPaused(false))}`
linhas 84-94: rótulo/ícone alternam por `paused` (`Play`/"Continuar" vs `Pause`/"Pausar")

**Correção.** Trocar por `onClick={() => (paused ? resume() : setPaused(true))}`.

**Refutador.** Bug real: `src/pages/AgentDebuggerPage.tsx:81` é `onClick={() => (paused ? resume() : setPaused(false))}` e o rótulo alterna por `paused` (`:84-94`), logo no estado "Pausar" (`paused === false`) o clique grava o valor que já está lá — no-op. Estado alcançável: inicia `paused = true` (`:29`) e `resume()` faz `setPaused(false)` (`:52`). Duas correções no achado: o botão NÃO fica travado — qualquer Step chama `advance()`, que faz `setPaused(true)` (`:40`), devolvendo o rótulo "Continuar"; e a página inteira é mock já registrado (`STEPS` fixos `:18-26`, sessão fixa `:126`; `docs/auditoria-funcionalidades-2026-11/01-agentes-skills.md:83` e `02-inteligencia-modelos.md:70` "não pausa execução alguma"), então o efeito é cosmético — o doc só está desatualizado ao dizer "botões Step sem handler" (hoje há handlers em `:99-118`). Fica no piso medio.

### Falha de consulta vira "nenhum dataset/execução" e KPIs zerados apresentados como medição

`src/pages/AgentEvalsPage.tsx:207`

**Defeito.** A página consome só `data` e `isLoading` dos três hooks (linhas 51-53); `isError` nunca é lido. Quando a query de `agent_eval_datasets` ou `agent_eval_runs` falha (RLS, rede, workspace sem membership), o hook lança, o react-query guarda o erro, `data` volta `undefined` e o default `= []` entra. Resultado: a tabela cai no ramo `datasets.length === 0` → "Nenhum dataset criado ainda" (207-208) e `runs.length === 0` → "Sem execuções ainda" (263-264). Pior, os 4 cartões de KPI (176-193) são calculados do mesmo array vazio e exibem "Execuções 0", "Taxa de aprovação 0.0%", "Latência média 0ms", "Custo médio $0.0000" — números inventados a partir de uma consulta que falhou, não de medição.

**O que o usuário vê.** Usuário de workspace sem permissão (ou com a API fora do ar) abre /agent-evals: a tela afirma que ele não tem nenhum dataset e que a taxa de aprovação das avaliações é 0,0%. Ele conclui que o eval nunca rodou ou que os agentes reprovam tudo, quando na verdade a leitura foi recusada. Nenhum toast, nenhum aviso de erro.

**Evidência.** src/pages/AgentEvalsPage.tsx:51 `const { data: datasets = [], isLoading: loadingDatasets } = useEvalDatasets(...)`; :98-100 `const passRate = completed.length ? ... : 0;`; :183 `{(summary.passRate * 100).toFixed(1)}%`; :207 `: datasets.length === 0 ? (<p>Nenhum dataset criado ainda.</p>)`. O hook lança o erro (src/hooks/useAgentEvals.ts:66 `if (error) throw error;`), mas nada na página consome `isError`.

**Correção.** Desestruturar `isError`/`error` nos três hooks e renderizar um estado de erro distinto do vazio (mensagem + botão "tentar de novo" via `refetch`); nos cartões de KPI, exibir "—" em vez de 0/0,0% quando `isError` for verdadeiro ou não houver nenhuma run concluída.

**Refutador.** Parcialmente verdadeiro, com cenário e gravidade errados. Verdadeiro: src/pages/AgentEvalsPage.tsx:51-53 desestrutura só `data`/`isLoading` dos três hooks; não há `isError` em nenhum lugar do arquivo, e os ramos de vazio estão em :207-208 e :263-264. FALSO o cenário principal: "workspace sem permissão" NÃO gera erro — useAgentEvals.ts:63-67 não filtra workspace nenhum, quem filtra é a policy `members read eval datasets` (migrations/20260416235801_...sql:60-62, `workspace_id IN get_user_workspace_ids`), e SELECT sob RLS devolve 0 linhas com `error = null`. Logo o não-membro vê vazio legítimo, não erro engolido; só rede/5xx cai em `isError` (e App.tsx:174-178 ainda faz 2 retries antes). Além disso o defeito é de classe JÁ REGISTRADA: UI-STATE-01 (docs/qa/01-INVENTARIO.md:1102-1118, 59 componentes; docs/qa/06-REVALIDACAO.md:189, 70 de 89) com bloco de remediação 215-237 em docs/qa/04-PLANO.md — src/pages/ foi deliberadamente deixado de fora (04-PLANO.md etapa 237, "Não estenda a varredura a src/pages/ nesta etapa"), então esta página é instância não coberta de achado conhecido, não achado novo. O KPI verde fixo em 0,0% também já está registrado para esta página (docs/auditoria-design/AUDITORIA.md:1128).

### Troca do filtro de agente não limpa a execução selecionada: painel mostra detalhes de uma run fora da lista

`src/pages/AgentEvalsPage.tsx:118`

**Defeito.** `selectedRunId` só é escrito ao clicar numa linha (281) e nunca é resetado. O `onValueChange` do seletor de agente (118) muda apenas `selectedAgent`, o que troca a `queryKey` de `useEvalRuns` e refaz a lista, mas o painel da direita continua consultando `agent_eval_results` do run antigo (`enabled: !!runId`) e exibindo seus itens julgados.

**O que o usuário vê.** Usuário filtra pelo agente A, clica numa execução e lê os itens. Troca o filtro para o agente B: a lista da esquerda passa a mostrar só runs de B, nenhuma linha fica destacada, mas o painel "Detalhes da execução" segue exibindo os itens da run do agente A — sem nenhuma indicação de a qual agente/execução aqueles números pertencem. Ele atribui o resultado ao agente errado.

**Evidência.** src/pages/AgentEvalsPage.tsx:118 `onValueChange={(v) => setSelectedAgent(v === "all" ? "" : v)}` (não mexe em `selectedRunId`); :49 `const [selectedRunId, setSelectedRunId] = useState<string | null>(null);` escrito só em :281 `onClick={() => setSelectedRunId(r.id)}`; :53 a query de resultados segue ativa com o id antigo.

**Correção.** Chamar `setSelectedRunId(null)` dentro do `onValueChange` do seletor de agente (ou derivar: limpar quando `runs.every(r => r.id !== selectedRunId)` após o refetch), e mostrar no cabeçalho do painel qual run/agente está aberto.

**Refutador.** Reproduzido. src/pages/AgentEvalsPage.tsx:49 declara `selectedRunId` e o único escritor é :281 `onClick={() => setSelectedRunId(r.id)}`; :118 `onValueChange={(v) => setSelectedAgent(v === "all" ? "" : v)}` não o toca. A query de resultados (useAgentEvals.ts:85-99) tem `queryKey: ['eval-results', runId]` e `enabled: !!runId` — com o id antigo inalterado ela nem refaz a consulta: devolve o cache (App.tsx:172-173, `staleTime` 5min/`gcTime` 10min) e o painel :310-334 segue mostrando os itens da run do agente anterior, enquanto a lista da esquerda já é de outro agente. O cabeçalho do painel (:300) é texto fixo "Detalhes da execução", sem id de run nem nome de agente, então nada denuncia a troca.

### KPIs de metricas mostram zeros como se fossem medicao quando a consulta falha

`src/pages/AgentMetricsPage.tsx:175`

**Defeito.** O bloco de 5 KPIs fica fora do condicional de `isLoading` / `isError` / lista vazia (que so comeca em `:183`). Como `useAgentDailyMetrics` devolve `[]` por padrao, em erro de consulta `totals` e calculado sobre lista vazia e a faixa superior exibe numeros de aparencia valida.

**O que o usuário vê.** A query de `agent_daily_metrics` falha (RLS, rede, RPC fora do ar). A tela mostra 'Execucoes 0 · Tokens 0 · Custo total $0.0000 · p95 max. 0ms · Taxa de erros 0.00%' e, abaixo, o aviso de falha. Quem olhar so a faixa de KPIs — que e o resumo da tela — conclui que o periodo nao teve custo nem erro, em vez de que a medicao nao existe.

**Evidência.** src/pages/AgentMetricsPage.tsx:175  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
src/pages/AgentMetricsPage.tsx:180    <KpiCard label="Taxa de erros" value={`${(totals.errorRate * 100).toFixed(2)}%`} />
src/pages/AgentMetricsPage.tsx:185  ) : isError ? (

**Correção.** Mover a grade de KPIs para dentro do ramo de sucesso, ou passar `isLoading`/`isError` ao `KpiCard` para renderizar skeleton e '—' em vez de valor numerico.

**Refutador.** Linhas batem exatamente: src/pages/AgentMetricsPage.tsx:82 `const { data: rows = [], isLoading, isError, refetch }`, grade de 5 KpiCard em :175-181 e so em :183 comeca `{isLoading ? ... : isError ? ... : rows.length === 0 ? ...}`. `totals` (:124-133) e calculado sobre `rows` vazio, com `errorRate: execs > 0 ? errs/execs : 0`, entao em erro e durante o loading a faixa superior mostra 'Execucoes 0 / Custo $0.0000 / Taxa de erros 0.00%' sem skeleton nem travessao. Confirmado; medio esta correto (nao e dado errado inventado, e ausencia de estado — e agent_daily_metrics=0 hoje, entao a faixa zerada tambem e o estado legitimo atual).

### Selo "Verificado" fixo nos 41 blueprints, sem nenhum campo de verificação

`src/pages/AgentTemplatesPage.tsx:272`

**Defeito.** Todo card imprime um selo verde "✓ Verificado" como literal JSX. `AgentTemplate` (src/data/agentTemplates.ts:10-32) não tem campo de verificação, aprovação ou curadoria, e nada no arquivo é consultado para decidir o selo — é texto fixo apresentado como atestado de qualidade.

**O que o usuário vê.** O dono (não-dev) abre /agents/templates para escolher um blueprint e lê que todos os 41 são "Verificados". Não existe verificação nenhuma por trás: o selo apareceria igual em um template recém-adicionado e nunca testado.

**Evidência.** L272-274 `<span className="text-nexus-emerald flex items-center gap-0.5"><Check className="h-2.5 w-2.5" /> Verificado</span>` — sem leitura de template, query ou flag. Grep por `verif` em src/data/agentTemplates.ts só devolve texto de system_prompt (linhas 243, 776, 780). Não há registro deste item em docs/ (grep por "Verificado" em docs/ só devolve docs/qa/05-PROGRESSO.md:643, sobre outra etapa).

**Correção.** Remover o selo, ou derivá-lo de um campo real (ex.: `verified_at`/curadoria em `template_skill_links`) e só exibir quando houver valor.

**Refutador.** Literal JSX confirmado em src/pages/AgentTemplatesPage.tsx:272-274 (`<span className="text-nexus-emerald ..."><Check .../> Verificado</span>`), dentro do `filtered.map` de todos os cards, sem ler nada do template. `AgentTemplateRaw`/`AgentTemplate` (src/data/agentTemplates.ts:10-32 e :28-35) não têm campo de verificação/curadoria — só id, name, description, icon, category, tags, config e os derivados do `enrichTemplate`. Não está registrado para esta tela: docs/auditoria-design/AUDITORIA.md §10.1 tem a linha irmã de outra página (DashboardPage.tsx:475, selo 'Verified' fixo em todo trace) e, para `/agents/templates`, só a linha de AgentTemplatesPage.tsx:456 (+45%/-60%). Gravidade media mantida: é rótulo de confiança falso, mas não escreve dado nem bloqueia fluxo.

### Classe do modelo no "Impacto Esperado" é decidida por `model.includes('4')` — ramo "Small" morto e haiku rotulado como Large

`src/pages/AgentTemplatesPage.tsx:481`

**Defeito.** O rótulo de custo-benefício testa se a string do modelo contém o caractere '4'. Os únicos modelos usados nos 41 templates são `claude-sonnet-4-6` (36) e `claude-haiku-4-5-20251001` (5) — ambos contêm '4', então a condição é sempre verdadeira: o ramo `'Small'` nunca executa e os 5 templates de haiku são apresentados como "Excelente em modelos Large".

**O que o usuário vê.** No diálogo de detalhe de qualquer blueprint de haiku, o dono lê "Custo-Benefício: Excelente em modelos Large" e decide o custo com base numa classificação que não tem relação com o modelo — a conta de custo de haiku e sonnet é muito diferente.

**Evidência.** L481-484 `{selectedTemplateForDetail.config.model.includes('4') ? 'Large' : 'Small'}` · `grep -o "model: '[^']*'" src/data/agentTemplates.ts | sort | uniq -c` → 36 `claude-sonnet-4-6`, 5 `claude-haiku-4-5-20251001`. Nota: docs/auditoria-design/AUDITORIA.md:2882 já registra os literais '+45%' e '-60%' deste mesmo bloco, mas não esta linha do rótulo de modelo.

**Correção.** Tirar o heurístico de string: derivar a classe (e o custo) da tabela de preços já existente em `src/lib/llmPricing.ts` pelo id do modelo, ou remover o cartão junto com os percentuais fixos já apontados na auditoria de design.

**Refutador.** Confirmado em src/pages/AgentTemplatesPage.tsx:481-484 (`selectedTemplateForDetail.config.model.includes('4') ? 'Large' : 'Small'`). Os únicos modelos do catálogo estático contêm '4': `grep -o "model: '[^']*'" src/data/agentTemplates.ts | sort | uniq -c` → 36 `claude-sonnet-4-6` e 5 `claude-haiku-4-5-20251001`; a tela lê só esse arquivo (AgentTemplatesPage.tsx:37/103), confirmado em docs/auditoria-2026-12-14/detalhe/L801.md:90 ("/agents/templates lê só os 41 estáticos"). Logo o ramo 'Small' é morto e os 5 blueprints de haiku aparecem como "Excelente em modelos Large". Ressalva que reduz o valor marginal: o mesmo cartão já está registrado como número inventado em docs/auditoria-design/AUDITORIA.md:2884 (`/agents/templates` ... AgentTemplatesPage.tsx:456) — a correção lá (remover o cartão) mata este rótulo junto; o que é novo é só o ramo morto. Gravidade media mantida como piso, sem inflar.

### KPIs de traces somam no máximo 500 linhas e são rotulados como total, sem aviso de corte

`src/pages/AgentTracesPage.tsx:308`

**Defeito.** A query pede `limit: 500` (:233) e o service devolve `{ traces, total }` com `count: 'exact'` (`src/services/agentTracesService.ts:58,87`). A página descarta `total`: `totals` usa só as linhas carregadas e os cards exibem "Traces", "Erros" e "Custo total" (:542-545) como se fossem o período inteiro. Não há o aviso de janela que o resto do repo usa nesse caso (`BillingPage.tsx:191-194`, `CostOptimizerPage.tsx:234-241`, `JanelaAviso`).

**O que o usuário vê.** Agente com 2.000 traces nas últimas 24h. A tela diz "Traces 500", "Erros 12" e "Custo total $0,4312" — o custo real do período pode ser 4x maior e os erros fora das 500 linhas mais recentes somem. O dono usa esse número para decidir orçamento e não tem como saber que está vendo um recorte.

**Evidência.** AgentTracesPage.tsx:308-313 `const rows = Array.isArray(traces) ? traces : traces.traces; ... return { execs: executions.length, traces: rows.length, errors, cost };` — `traces.total` nunca é lido; KPI "Custo total" em :545.

**Correção.** Ler o `total` que já vem do service e, quando `total > rows.length`, renderizar o aviso de recorte (padrão `JanelaAviso`/"Mostrando X de Y") ao lado dos KPIs, com botão de ampliar a janela ou aumentar o limite.

**Refutador.** Verificado: AgentTracesPage.tsx:233 `limit: 500`; agentTracesService.ts:58 `{ count: 'exact' }` e :87 `return { traces: rows, total: count ?? 0 }`; AgentTracesPage.tsx:306-312 usa só `rows.length`/`rows.reduce` e nunca lê `traces.total`; KPIs "Traces"/"Erros"/"Custo total" em :542-545 sem nenhuma faixa de corte (grep por `Mostrando`/`JanelaAviso`/`total` no arquivo: nada além de `agentSummaryData.total` em :137). Dois reparos ao achado: (a) `total` vem do `count` ANTES do filtro de busca aplicado no cliente (agentTracesService.ts:78-86), então o "Mostrando X de Y" proposto ficaria errado com busca ativa; (b) a ausência de estado de erro nesta página já está registrada como parcial em docs/auditoria-2026-12-14/detalhe/D1.md:127 (D1-C05) — o corte silencioso dos KPIs, não.

### Inventario de ativos trava em "Carregando..." para sempre quando nao resolve o workspace

`src/pages/AssetInventoryPage.tsx:157`

**Defeito.** O efeito de boot sai com `return` antes de qualquer setLoading(false) quando nao consegue um workspaceId, e as tres chamadas de rede dele (getWorkspaceInfo, getWorkspaceIdForUser, isWorkspaceOwner) estao fora de try/catch — o try/finally existe so dentro de load(). Qualquer uma falhando vira unhandled rejection e o estado `loading`, que comeca em true (linha 100), nunca volta para false.

**O que o usuário vê.** Usuario sem linha em workspace_members (ou com a consulta barrada por RLS, ou simplesmente offline no momento do boot) abre /security/assets: a tabela fica em "Carregando..." indefinidamente, sem mensagem de erro, sem estado vazio e sem nada no toast. A propria IRPlaybooksPage, no mesmo grupo de telas GRC, trata isso certo (try/catch com finally { setLoading(false) }, IRPlaybooksPage.tsx:129-148), o que mostra que aqui e omissao e nao decisao.

**Evidência.** src/pages/AssetInventoryPage.tsx:150-162 — useEffect(() => { (async () => { if (!userId) return; const info = await getWorkspaceInfo(); const wsId = (info as {workspaceId?: string} | null)?.workspaceId ?? (await getWorkspaceIdForUser(userId)); if (!wsId) return; ... })(); }, [userId]);  — nenhum setLoading(false) nesse caminho; linha 561: {loading ? (<p>Carregando...</p>) : ...}. getWorkspaceInfo retorna null quando nao ha user ou workspace (src/lib/agentService.ts:259,264).

**Correção.** Envolver o corpo do efeito em try/catch/finally com setLoading(false) no finally (igual a IRPlaybooksPage.tsx:141-147) e mostrar um estado de erro quando nao houver workspace, em vez de ficar em "Carregando...".

**Refutador.** Confirmado. src/pages/AssetInventoryPage.tsx:100 loading=useState(true); :150-162 o efeito sai com `return` em :152 (!userId) e :157 (!wsId) sem setLoading(false), e as tres chamadas (:153 getWorkspaceInfo, :156 getWorkspaceIdForUser, :159 isWorkspaceOwner) estao fora de try/catch — o try/finally so existe em load() (:135-148). Pior que o achado diz: getWorkspaceInfo nao retorna workspaceId (src/lib/agentService.ts:283-293 devolve name/plan/maxAgents/agentCount/role/email/userName), entao o caminho real e sempre getWorkspaceIdForUser, que relanca erro via wrapErr (src/services/workspaceContextService.ts:17-21,24-37) — RLS ou rede caida vira unhandled rejection e a tabela fica em :561 'Carregando...' para sempre. O contraste com IRPlaybooksPage confere (src/pages/IRPlaybooksPage.tsx:133-152: `if (!wid) return` dentro do try, com finally { setLoading(false) } em :149-151). Nada em docs/ sobre isso (grep AssetInventoryPage so devolve inventario de rota e de service).

### Erro ao carregar BCP vira painel zerado e 'Nenhum sistema cadastrado'

`src/pages/BCPPage.tsx:434`

**Defeito.** `refresh()` captura a falha num toast e deixa `systems`/`summary` como estavam (vazio/null) em `:152-156`. Os 5 StatCards usam `summary?.x ?? 0`, entao em erro exibem '0' com o mesmo visual de um numero medido, e a tabela cai no texto 'Nenhum sistema cadastrado. Comece registrando seus servicos criticos' (`:530`). Nao sobra nenhum estado de erro persistente na tela — o toast some em segundos.

**O que o usuário vê.** A RPC `get_bcp_summary` falha (ou o usuario perde a conexao ao abrir /security/bcp). Depois que o toast desaparece, a tela de continuidade de negocios afirma 'Total ativos 0, Tier 1 0, Testes vencidos 0, Breaches RTO 0' e que nada foi cadastrado — o inverso do risco real, numa pagina usada como evidencia de ISO 22301 / SOC2.

**Evidência.** src/pages/BCPPage.tsx:152    } catch (e) {
src/pages/BCPPage.tsx:153      toast.error('Falha ao carregar sistemas', { description: (e as Error).message });
src/pages/BCPPage.tsx:437      value={summary?.total ?? 0}

**Correção.** Guardar o erro em estado (`const [loadError, setLoadError] = useState<string|null>(null)`) e, quando houver, trocar StatCards e tabela por um bloco de falha com botao 'Tentar de novo', em vez de 0 e estado vazio.

**Refutador.** Reproduzido: src/pages/BCPPage.tsx:142-156 — `refresh()` so faz `toast.error('Falha ao carregar sistemas')` no catch (:152-154) e deixa `systems: []` / `summary: null` (:94-95), com `setLoading(false)` no finally; os StatCards usam `summary?.total ?? 0` etc. (:434-460, com `loading={loading}` ja false) e a tabela cai no vazio de :527-535 ('Nenhum sistema cadastrado'). Nao sobra estado de erro persistente. Confirmado em medio. Observacao de impacto: `business_systems` = 0 e `bcp_test_runs` = 0 em producao, entao hoje o 'inverso do risco real' nao se materializa — a tela esta vazia de verdade.

### Sistema critico de BCP so pode ser criado: nao ha editar nem excluir

`src/pages/BCPPage.tsx:536`

**Defeito.** A pagina cadastra sistema (`registerBusinessSystem`) e altera status (`updateSystemStatus`), mas nao ha nenhuma acao de edicao ou exclusao — nem na tabela, nem na gaveta de detalhe. O `bcpService` tambem nao expoe nada para isso: entre as suas funcoes nao existe update/delete de `business_systems`.

**O que o usuário vê.** O dono cadastra 'Auth Service' com RTO de 240min por engano (o slider abre nesse valor) e salva. Nao ha como corrigir o RTO, o RPO, as dependencias nem a estrategia de recuperacao pela tela — e nem como remover um sistema desativado: ele continua contando em 'Total ativos' e 'Tier 1 (criticos)'. A unica saida e marcar 'retired' no status.

**Evidência.** src/services/bcpService.ts — exports: listBusinessSystems, listSystemTests, getBcpSummary, registerBusinessSystem, recordBcpTest, updateSystemStatus (nenhum update/delete de sistema)
src/pages/BCPPage.tsx:536  <Table>  ... sem coluna de acoes (TableHead ate :544: Sistema, Tier, Categoria, RTO/RPO, Status, Proximo teste)

**Correção.** Adicionar `updateBusinessSystem` e `deleteBusinessSystem` no service (RPC ou update direto com RLS) e expor na gaveta de detalhe: reaproveitar o mesmo formulario do dialogo de cadastro em modo edicao e um botao de exclusao com confirmacao.

**Refutador.** Confirmado: `src/services/bcpService.ts` exporta apenas listBusinessSystems (:65), listSystemTests (:76), getBcpSummary (:86), registerBusinessSystem (:94), recordBcpTest (:124), updateSystemStatus (:150) — nenhum update/delete de `business_systems`. Na pagina, o unico mutador de registro existente e `updateSystemStatus` (BCPPage.tsx:280); o cabecalho da tabela (:538-545) tem 6 colunas e nenhuma de acoes, e grep por Pencil/Edit/Trash/Excluir em BCPPage.tsx nao devolve nada. O detalhe do erro de RTO tambem procede: `rto_minutes: 240` e o default do formulario (:110, resetado em :216). E gap de funcionalidade (CRUD incompleto), nao bug de exibicao; medio se sustenta, com a ressalva de que ha 0 sistemas cadastrados em producao.

### Campo `notes` do teste de BCP existe no estado e e enviado, mas nao tem input na tela

`src/pages/BCPPage.tsx:253`

**Defeito.** `testForm.notes` e inicializado em `:131`, enviado em `:253` e resetado em `:264`, mas o formulario 'Registrar novo teste' (`:694-793`) so tem campos para tipo, sucesso, cenario, RTO real, RPO real, gaps e action items. Nao ha nenhum `onChange` que escreva em `notes`, entao o valor enviado e sempre `null`.

**O que o usuário vê.** O dono registra um teste de failover e quer anexar a observacao de contexto ('executado com metade do time, janela de 2h'). Nao ha onde escrever: a coluna `notes` de `bcp_test_runs` nunca recebe nada por esta tela, e o historico de testes tambem nao exibe o campo.

**Evidência.** src/pages/BCPPage.tsx:253        notes: testForm.notes.trim() || null,
(grep 'notes' em BCPPage.tsx devolve so :131, :253, :264 — nenhum Textarea/Input)

**Correção.** Acrescentar um `Textarea` de observacoes no formulario, ligado a `testForm.notes`, e exibir `t.notes` no card do historico ao lado de `t.action_items` (`:869`).

**Refutador.** Confirmado literalmente: grep 'notes' em src/pages/BCPPage.tsx devolve so :131 (init), :253 (`notes: testForm.notes.trim() || null`) e :264 (reset). O formulario 'Registrar novo teste' (:690-793) tem Tipo, Sucesso, Cenario, RTO real, RPO real, Gaps e Action items — nenhum onChange escreve em `notes`, entao a coluna recebe sempre null. Impacto real baixo: campo opcional, nenhum dado errado exibido e `bcp_test_runs` = 0 em producao; e estado morto, mais perto de nit do que de medio (a escala desta auditoria nao tem nivel abaixo de medio).

### Gráfico "Custo diário" mostra uma barra por agente, não o custo do dia

`src/pages/BillingPage.tsx:93`

**Defeito.** `agent_usage` tem uma linha por (agent_id, date) — há índice único `agent_usage_agent_date_unique` em `supabase/migrations/20260421000002_fix_agent_usage_columns.sql:16` e a query seleciona `agent_id, date, total_cost_usd` sem agregação (`src/services/billingService.ts:114,124-129`). O `chartData` mapeia 1:1 sem agrupar por data, e o `LightBarChart` desenha uma barra por item do array. Com 2+ agentes, cada dia vira N barras com o mesmo rótulo, cada uma com o custo de um agente só.

**O que o usuário vê.** Workspace com 3 agentes ativos. O card "Custo total (30d)" soma tudo e mostra, por exemplo, $90. O gráfico logo abaixo, intitulado "Custo diário (últimos 30 dias)", mostra três barras de $1 para o mesmo dia em vez de uma de $3 — o dono lê o pico diário errado (até 1/N do real) e vê o gráfico contradizer o card.

**Evidência.** BillingPage.tsx:93-96 `const chartData = usage.map((u) => ({ date: new Date(u.date).toLocaleDateString(...), cost: Number(u.total_cost_usd || 0) }));` — sem reduce/groupBy por `date`; título em :216 "Custo diário (últimos 30 dias)".

**Correção.** Agrupar antes de plotar: reduzir `usage` num Map por `u.date` somando `total_cost_usd`, ordenar por data e só então mapear para `chartData` (mesma linha de 3 linhas, sem tocar no resto da página).

**Refutador.** Li e reproduzi: BillingPage.tsx:93-96 mapeia `usage` 1:1 sem reduce/groupBy por `date`; LightBarChart.tsx:88 `const barGroupWidth = inner.width / data.length` desenha uma barra por item do array, sem agregar por valor de x; billingService.ts:116-131 seleciona `agent_id, date, total_cost_usd` sem agregação e o índice único `agent_usage_agent_date_unique` em 20260421000002_fix_agent_usage_columns.sql:16-17 confirma 1 linha por (agent_id, date). Título "Custo diário (últimos 30 dias)" em BillingPage.tsx:215. Defeito real. Gravidade rebaixada: só aparece com 2+ agentes com uso no mesmo dia e, pela própria auditoria do repo, `agent_usage=0` em produção (docs/auditoria-2026-12-14/itens.csv:1047 "usage_records=0, agent_usage=0"); além disso o eixo x só mostra ~7 rótulos (LightBarChart.tsx:97), o que esconde parte da duplicação.

### Alerta de orçamento nunca dispara quando alert_threshold é nulo (fallback com unidade errada)

`src/pages/BillingPage.tsx:308`

**Defeito.** `alert_threshold` é FRAÇÃO de 0 a 1 (`src/services/billingService.ts:198` `DEFAULT_ALERT_THRESHOLD = 0.8`; `BudgetsPage.tsx:330` exibe `* 100`). A página duplica a regra em vez de chamar `budgetStatusFor` e usa fallback `?? 80` sobre a fração: `(80) * 100 = 8000`. Com a coluna nula (o tipo é `number | null`, `billingService.ts:43`, e o `createBudget` desta mesma tela não grava o campo, `billingService.ts:179-186`), o limiar vira 8000% e o aviso jamais aparece — nem com o orçamento 100% estourado.

**O que o usuário vê.** Orçamento cujo `alert_threshold` está nulo (banco sem o DEFAULT aplicado, ou linha criada antes da coluna existir — migration registrada ≠ aplicada, ESTADO-ATUAL.md §3). O consumo chega a 100% do limite: a barra fica vermelha, mas a faixa "Alerta: X% do limite" nunca é renderizada, enquanto `/budgets`, que usa `budgetStatusFor`, marca o mesmo orçamento como em alerta. A mesma pergunta tem duas respostas no produto.

**Evidência.** BillingPage.tsx:308 `const overThreshold = pct >= (b.alert_threshold ?? 80) * 100;` vs billingService.ts:208 `const threshold = (alertThreshold ?? DEFAULT_ALERT_THRESHOLD) * 100;`

**Correção.** Trocar o cálculo local por `budgetStatusFor(b.current_usd ?? 0, b.limit_usd, b.alert_threshold)` (já exportado) e usar `status !== 'ok'` para a faixa de alerta e `percentage` para a barra — elimina a duplicação e o erro de unidade.

**Refutador.** BillingPage.tsx:308 `const overThreshold = pct >= (b.alert_threshold ?? 80) * 100;` — com valor salvo (fração) funciona (0.8*100=80), com NULL vira 8000 e a faixa de :358-361 nunca renderiza. A unidade é fração mesmo: billingService.ts:197 `DEFAULT_ALERT_THRESHOLD = 0.8` e :208 `(alertThreshold ?? DEFAULT_ALERT_THRESHOLD) * 100`; o próprio plano prescreveu `?? 0.8` (docs/qa/04-PLANO.md:17041) e o código entregou `?? 80`. `createBudget` (billingService.ts:180-187) não grava o campo. Atenuante que o achado não cita: a coluna tem `DEFAULT 0.8` (20260421103519_...sql:195; 20261126220000_align_prod_objetos_ausentes.sql:647), então o NULL só ocorre em linha legada ou em ambiente onde a migration não foi aplicada — cenário possível neste repo (ESTADO-ATUAL §3), mas não o caso comum. Medio se sustenta.

### Orçamento "Trimestral" sempre falha: o CHECK do banco só aceita daily/weekly/monthly

`src/pages/BudgetsPage.tsx:277`

**Defeito.** O Select de período oferece `quarterly`, mas a tabela `budgets` em produção tem `budgets_period_check CHECK (period = ANY (ARRAY['daily','weekly','monthly']))`. O insert (`:125-133`) vai direto com o valor do Select, estoura 23514 e o `onError` (`:141`) joga a mensagem crua do Postgres no toast.

**O que o usuário vê.** Usuário preenche nome e limite, escolhe "Trimestral" e clica em "Criar orçamento": aparece um toast com `new row for relation "budgets" violates check constraint "budgets_period_check"` e nada é criado. Como as outras opções funcionam, ele conclui que o sistema está instável, não que aquela opção não existe.

**Evidência.** BudgetsPage.tsx:277 `<SelectItem value="quarterly">Trimestral</SelectItem>` · produção (SELECT pg_get_constraintdef em public.budgets, 26/12): `CHECK ((period = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text])))`

**Correção.** Remover o item "Trimestral" do Select (menor diff, alinha a UI ao banco) ou, se o trimestre for requisito de negócio, estender o CHECK por migration e ensinar `update_budget_on_usage` a somar nesse período — as duas pontas, nunca só a UI.

**Refutador.** Confirmado nas duas pontas: `src/pages/BudgetsPage.tsx:277` oferece `quarterly` e o insert manda o valor cru do Select (`BudgetsPage.tsx:125-133`); em produção `budgets_period_check` é `CHECK ((period = ANY (ARRAY['daily','weekly','monthly'])))` (consulta a pg_constraint em qdlnzopxrlsoljcrcmzv, 26/12), igual ao que a migration declara (`supabase/migrations/20261126220000_align_prod_objetos_ausentes.sql:652`). Gravidade inflada: o erro é visível (toast via `onError`, `BudgetsPage.tsx:141`), não corrompe dado, não é silencioso e afeta uma opção do Select — médio, não alto.

### Limite global do workspace: campos não-controlados mostram 0/0/80 quando a consulta falha, e o blur grava esse zero

`src/pages/BudgetsPage.tsx:372`

**Defeito.** A aba "Limite Global" alimenta os inputs com `defaultValue={ws?.monthly_limit_usd ?? 0}` (não-controlado) e grava no `onBlur`. `wsBudgetQ` não tem nenhum tratamento de erro na página (nada lê `isError`), então falha de rede/RLS deixa `ws` indefinido e a tela exibe limite mensal 0, diário 0, threshold 80 e hard-stop desligado — ou seja, "nenhum limite configurado" — sem avisar que a leitura falhou. Como qualquer blur dispara `upsertWsMut` com o valor exibido, um simples Tab pelo campo grava `monthly_limit_usd: 0` por cima do limite real.

**O que o usuário vê.** A consulta de `workspace_budgets` falha (ou ainda não respondeu quando o usuário entra na aba). Ele vê "Limite mensal (USD): 0", desconfia, clica no campo e sai com Tab sem digitar: o upsert grava 0 e o toast diz "Limite global atualizado". O teto de gasto do workspace foi zerado por uma leitura que nunca chegou.

**Evidência.** BudgetsPage.tsx:369-374 `<Input type="number" min={0} defaultValue={ws?.monthly_limit_usd ?? 0} onBlur={(e) => upsertWsMut.mutate({ monthly_limit_usd: Number(e.target.value) })} />` · BudgetsPage.tsx:92-104 (`wsBudgetQ`; nenhum `isError` lido na página) · BudgetsPage.tsx:190 `const ws = wsBudgetQ.data;`

**Correção.** Tornar os campos controlados por estado inicializado a partir de `ws` (com `useEffect` quando o dado chega) e só gravar quando o valor mudou; renderizar `QueryErrorState` (já usado no repo) quando `wsBudgetQ.isError`, e bloquear a edição enquanto `isLoading` — nunca apresentar ausência de dado como limite zero.

**Refutador.** Confirmado: `src/pages/BudgetsPage.tsx:369-394` usa `defaultValue={ws?.monthly_limit_usd ?? 0}` / `?? 0` / `?? 80` com gravação no `onBlur` (`upsertWsMut.mutate(...)`), e `grep isError` na página não acha nada — `wsBudgetQ` (`:92-104`) só alimenta `const ws = wsBudgetQ.data` (`:190`), sem estado de erro nem de carregamento nessa aba. Como `defaultValue` é lido só na montagem, o campo também não se corrige quando o dado chega depois. O efeito que o achado descreve é real no motor: `check_budget` em produção trata `monthly_limit_usd = 0` com `hard_stop = true` como "gasto >= limite" → bloqueia tudo, e com `hard_stop = false` → zero enforcement. Médio está correto: exige falha de leitura ou blur antes do dado chegar.

### Falha ao resolver workspace deixa a tela de Mudanças (CAB) presa em skeleton para sempre

`src/pages/ChangeManagementPage.tsx:130`

**Defeito.** `getWorkspaceId()` é consumido com `.then()` sem `.catch()`. A função lança (`agentService.ts:76` → `throw new Error('Workspace not found')`, ou erro de rede em `listUserWorkspaces`). Quando lança, `workspaceId` nunca é setado, o efeito da linha 154 nunca chama `refresh()` e `loading`, iniciado em `true` (linha 100), nunca vira `false`. Resultado: skeletons permanentes, sem mensagem, sem retry, e uma unhandled promise rejection no console. As outras páginas que usam o mesmo helper tratam o erro (`SyntheticMonitoringPage.tsx:149` tem `.catch`, `TeamPage.tsx:51` usa try/catch).

**O que o usuário vê.** Usuário sem workspace, ou com uma falha momentânea de rede no primeiro fetch, abre /security/changes: os 4 cards de estatística e a tabela ficam em skeleton indefinidamente. Nada indica erro; recarregar a página repete o mesmo estado.

**Evidência.** linha 100: `const [loading, setLoading] = useState(true);`
linhas 128-133: `useEffect(() => { if (!userId) return; getWorkspaceId().then((id) => { if (id) setWorkspaceId(id); }); }, [userId]);`
linhas 135-136: `const refresh = async () => { if (!workspaceId) return;` (nunca chega a `setLoading(false)`)

**Correção.** Encadear `.catch` no `getWorkspaceId()` setando `loading=false` e um estado de erro visível (toast + bloco de erro com botão "Tentar de novo"), como em `SyntheticMonitoringPage.tsx:149`.

**Refutador.** Mecânica confirmada: `src/pages/ChangeManagementPage.tsx:100` (`useState(true)`), `:128-133` (`getWorkspaceId().then((id) => { if (id) setWorkspaceId(id); })` sem `.catch`), `:135-136` (`refresh` sai cedo sem `workspaceId`) e `:148-150` (único `setLoading(false)`, no `finally` do `refresh`). `src/lib/agentService.ts:72-76` de fato lança `Workspace not found`. Mas a gravidade está inflada e metade do cenário cai: (a) a rota é `<ProtectedRoute permission="security.write">` (`src/App.tsx:1370-1377`) e o RBAC resolve o workspace antes (`src/hooks/useRBAC.ts:54-60`: sem workspace → permissões vazias → tela "Acesso Restrito"), então "usuário sem workspace" NUNCA monta esta página; (b) `WorkspaceSwitcher` no layout já chama `getWorkspaceId` por react-query (`src/components/shared/WorkspaceSwitcher.tsx:35`, montado em `src/components/layout/AppLayout.tsx:255`), populando o cache de módulo (`agentService.ts:73`), então o throw exige uma falha de rede exatamente na primeira resolução da sessão. Também é falso que as outras tratem o erro: `SyntheticMonitoringPage.tsx:149` é `.catch(() => {})`, engole igual. Fica medio (skeleton eterno só em janela estreita de falha).

### Erro no carregamento do CAB vira "0 pendentes" e "Nenhuma mudança registrada"

`src/pages/ChangeManagementPage.tsx:147`

**Defeito.** `refresh()` roda as três chamadas em `Promise.all`; qualquer falha (inclusive o `RAISE EXCEPTION 'Acesso negado'` de `get_change_summary`, migration 20260418143754:…) cai no `catch`, que só dispara um toast. Os estados ficam como estavam (vazios) e `loading` vira `false`, então a tela passa a exibir `0` em "Pendentes aprovação", `0` em "Freezes ativos", `0%` em "Taxa de sucesso (30d)" e o EmptyState "Nenhuma mudança registrada". O toast some em segundos e sobra uma tela que afirma, numa página de controle SOC2/ITIL, que não há mudança pendente nem janela de freeze.

**O que o usuário vê.** RLS nega a RPC (usuário sem vínculo no workspace) ou a query falha: segundos depois o operador vê "Pendentes aprovação: 0", "Freezes ativos: 0" e lista vazia, e conclui que o CAB está limpo enquanto existem mudanças aguardando aprovação.

**Evidência.** linhas 147-151: `} catch (e) { toast.error('Erro ao carregar mudanças', { description: (e as Error).message }); } finally { setLoading(false); }`
linhas 480-499: `value={summary?.pending ?? 0}` … `value={`${summary?.success_rate_30d ?? 0}%`}`
linhas 552-556: `filtered.length === 0 ? (<div …><p>Nenhuma mudança registrada</p>`

**Correção.** Guardar o erro em estado (`const [loadError, setLoadError] = useState<string|null>(null)`) e, quando houver, renderizar um bloco de erro com retry no lugar dos cards e da tabela, em vez de zeros e do EmptyState.

**Refutador.** Reproduzido lendo o código: `src/pages/ChangeManagementPage.tsx:139-151` (`Promise.all` das três chamadas; `catch` só com `toast.error`; `finally { setLoading(false) }`), `:478-499` (`value={summary?.pending ?? 0}`, `summary?.in_freeze ?? 0`, `` `${summary?.success_rate_30d ?? 0}%` ``) e `:546-556` (`loading ? Skeleton : filtered.length === 0 ? "Nenhuma mudança registrada"`). Os services lançam de verdade em erro (`src/services/changeManagementService.ts:93,103,168` — `if (error) throw error`), então o caminho é real. Correção do cenário citado: o `RAISE EXCEPTION 'Acesso negado'` existe (`supabase/migrations/20260418143754_…:312-314`) mas é praticamente inalcançável aqui, porque o `workspaceId` vem de `getWorkspaceId()`, que só devolve workspace do próprio usuário (`src/lib/agentService.ts:74-80`), e o RBAC já validou o vínculo. O gatilho prático é falha de rede/consulta — ainda assim a tela mente (zeros + EmptyState numa página de controle SOC2). Gravidade medio mantida.

### Erro ao listar aprovações é engolido e mostra as aprovações da mudança anterior

`src/pages/ChangeManagementPage.tsx:162`

**Defeito.** `refreshApprovals` tem `catch { /* noop */ }` e só chama `setApprovals` no caminho de sucesso. O estado `approvals` nunca é limpo ao trocar de mudança (linhas 576-579 setam `selected` e disparam o fetch sem resetar). Se a consulta falhar, o painel da mudança B exibe a lista — e o contador da aba `Aprovações (N)` — da mudança A, sem nenhum sinal de erro; se não falhar, exibe a lista errada até a promise resolver.

**O que o usuário vê.** Operador clica na mudança A (2 aprovações), fecha, clica na mudança B e a query de `change_approvals` falha por RLS: a aba mostra "Aprovações (2)" e as duas decisões de A como se fossem de B.

**Evidência.** linhas 159-165: `const refreshApprovals = async (c: ChangeRequest) => { try { setApprovals(await listApprovals(c.id)); } catch { /* noop */ } };`
linhas 576-579: `onClick={() => { setSelected(c); refreshApprovals(c); }}`
linha 720: `Aprovações ({approvals.length})`

**Correção.** Limpar o estado antes do fetch (`setApprovals([])`) e, no `catch`, registrar erro visível (toast + aviso na aba) em vez de `noop`.

**Refutador.** Confirmado linha a linha: `src/pages/ChangeManagementPage.tsx:159-165` (`try { setApprovals(await listApprovals(c.id)) } catch { /* noop */ }`), `:576-579` (`onClick={() => { setSelected(c); refreshApprovals(c); }}`), `:720` (`Aprovações ({approvals.length})`) e `:798-804` (lista renderizada do mesmo estado). Grep em `setApprovals` só devolve `:106` e `:161`: não há reset em nenhum ponto — nem ao fechar o Sheet (`:697` só faz `setSelected(null)`) nem antes do fetch. `listApprovals` lança em erro (`src/services/changeManagementService.ts:97-104`), então o caminho da lista parada existe de fato. Nenhuma guarda ou handler em componente filho: o Sheet é inline na própria página. Gravidade medio correta.

### Falha ao carregar métricas por agente vira "Sem execuções registradas"

`src/pages/CostOptimizerPage.tsx:142`

**Defeito.** `hasError` cobre spend, budget e alerts mas omite `agentsQuery`, e o service engole o erro devolvendo `[]` (`src/services/agentDailyMetricsService.ts:46-49` no erro do PostgREST e `:73-76` no catch). Como o `QueryClient` não tem `onError` global para queries (`src/App.tsx:169-188` só trata mutations), uma consulta bloqueada por RLS, timeout ou rede é indistinguível de período sem dados.

**O que o usuário vê.** A política de RLS de `agent_daily_metrics` nega a leitura ao membro (ou a consulta estoura o timeout). Os dois painéis de custo por agente exibem "Sem execuções registradas nos últimos 30 dias." e "Sem dados de execução no período.", sem faixa de erro e sem nada no console do usuário — o dono conclui que os agentes não rodaram quando na verdade a tela não conseguiu ler.

**Evidência.** CostOptimizerPage.tsx:142 `const hasError = spendQuery.isError || budgetQuery.isError || alertsQuery.isError;` (sem `agentsQuery.isError`); agentDailyMetricsService.ts:47-48 `logger.error('fetchAgentDailyMetrics failed', ...); return [];`

**Correção.** Fazer o service propagar o erro (`throw error`) ou devolver um discriminador `{ rows, failed }`, incluir `agentsQuery.isError` em `hasError` e trocar o texto de vazio por um estado de erro com botão "Tentar de novo" nos dois painéis.

**Refutador.** Confirmado no código: CostOptimizerPage.tsx:142 `const hasError = spendQuery.isError || budgetQuery.isError || alertsQuery.isError;` sem `agentsQuery.isError`, e agentDailyMetricsService.ts:43-45 (`logger.error(...); return []`) e :73-76 (catch idem) engolem o erro — então `agentsQuery.isError` nem chega a ficar true e os painéis caem em :293 "Sem execuções registradas nos últimos 30 dias." e :361 "Sem dados de execução no período.". App.tsx:169-187 confirma `onError` só em `mutations`. Uma afirmação do achado é falsa: há sim sinal fora da UI — `logger.error` escreve `console.error` (src/lib/logger.ts:49) e encaminha para o Sentry (:55-57). O defeito de produto (erro indistinguível de vazio) permanece.

### Lista de custo por agente usa o nome como chave do React

`src/pages/CostOptimizerPage.tsx:297`

**Defeito.** A agregação é feita num Map por `agent_id` (:127-131), mas os valores não carregam o id e a renderização usa `key={a.name}`. O service substitui todo nome não resolvido por uma constante única — `agent_name: nameMap.get(r.agent_id) ?? 'Agente desconhecido'` (`src/services/agentDailyMetricsService.ts:71`) — então basta a tabela `agents` não ser legível para que todas as linhas colidam na mesma chave. Mesmo problema no painel "Distribuição" (:363).

**O que o usuário vê.** RLS permite ler `agent_daily_metrics` mas não `agents` (ou os agentes foram excluídos). As 10 linhas viram todas "Agente desconhecido": o React recebe 10 chaves iguais, emite o aviso de chave duplicada e, no próximo refetch, reaproveita nós errados — barras de progresso e valores de execuções/erros aparecem trocados entre linhas. Dois agentes com o mesmo nome bastam para o mesmo efeito.

**Evidência.** CostOptimizerPage.tsx:297 `<div key={a.name} className="p-6 space-y-2">` e :363 `<div key={a.name} className="space-y-2">`; o Map é indexado por id em :127 `map.get(row.agent_id)`.

**Correção.** Guardar o `agent_id` no objeto agregado (`map.set(row.agent_id, { id: row.agent_id, ... })`) e usar `key={a.id}` nos dois painéis.

**Refutador.** O código é o que o achado diz: CostOptimizerPage.tsx:297 `<div key={a.name} ...>` e :363 idem, enquanto o Map é indexado por `row.agent_id` (:124-130) e os valores não guardam o id; agentDailyMetricsService.ts:71 `agent_name: nameMap.get(r.agent_id) ?? 'Agente desconhecido'` colapsa todo nome não resolvido numa constante. Mas a consequência descrita está inflada: as linhas são totalmente derivadas das props (texto + `<Progress value=...>`, sem estado interno), então o efeito reproduzível é o aviso de chave duplicada do React, não "valores trocados entre linhas" — não consegui derivar troca de valores lendo o render de :297-310 e :363-371. Gravidade real é de nit (mantenho em medio por ser o piso do enum).

### Excecao de cota por pessoa pode ser criada e alterada, mas nunca removida

`src/pages/CreditosIAAdminPage.tsx:158`

**Defeito.** salvarExcecao so aceita `tokens > 0` e sempre faz spread do mapa atual (`{ ...excecoes, [id]: tokens }`). Nao existe nenhum caminho na tela que apague uma chave de `excecoes` — nem botao de lixeira na coluna "Excecao", nem aceitacao de valor vazio/0. Como a RPC grava o objeto inteiro (`COALESCE(p_regra->'excecoes','{}')` em 20261215234500_ia_creditos_carteira.sql:810), a unica forma de tirar a excecao de alguem seria editar o jsonb direto no banco.

**O que o usuário vê.** Coordenador de TI define excecao de 500.000 tokens para um colaborador durante um projeto. Terminado o projeto, ele abre a tela para tirar a excecao, clica em "Excecao: 500.000", apaga o campo e salva: recebe "Informe uma cota em tokens maior que zero". A pessoa continua com a cota especial para sempre, acima da cota do cargo.

**Evidência.** CreditosIAAdminPage.tsx:158-163 `if (!(tokens > 0)) { toast.error('Informe uma cota em tokens maior que zero.'); return; }`; :164-166 `excecoes: { ...excecoes, [dpColaboradorId]: Math.trunc(tokens) }`; coluna "Excecao" (:443-492) so tem "Definir"/salvar/cancelar; migration 20261215234500:810 grava o jsonb inteiro

**Correção.** Aceitar campo vazio como remocao: montar o payload com `const { [id]: _, ...resto } = excecoes` e enviar `excecoes: resto`, ou acrescentar um botao "Remover excecao" ao lado de "Excecao: N" com o mesmo payload.

**Refutador.** Confirmado: CreditosIAAdminPage.tsx:158-161 `if (!(tokens > 0)) { toast.error('Informe uma cota em tokens maior que zero.'); return; }`, :164-166 `excecoes: { ...excecoes, [dpColaboradorId]: Math.trunc(tokens) }`, e montarRegra (:136-155) sempre reenvia `excecoes` intacto no save do card. A celula de excecao (:448-493) so tem Input/salvar/cancelar e o botao "Exceção: N" — nenhuma lixeira. A RPC substitui o jsonb inteiro (20261215234500_ia_creditos_carteira.sql:810 `COALESCE(p_regra->'excecoes','{}'::jsonb)` dentro de um INSERT de nova linha de regra), entao a correcao proposta funciona e hoje nao ha caminho de remocao pela tela.

### Salvar excecao exige um "motivo" que esta em outro card, e so avisa por toast generico

`src/pages/CreditosIAAdminPage.tsx:164`

**Defeito.** A linha de excecao (dentro da tabela "Colaboradores") submete via montarRegra, que aborta se `motivo.trim().length < 3`. O campo "Motivo da mudanca" fica no card "Regra vigente", bem acima, sem nenhuma relacao visual com a tabela. O editor inline nao tem campo de motivo, nao destaca nem rola ate o textarea, e o toast de erro nao diz onde fica o campo.

**O que o usuário vê.** Coordenador abre a tela so para dar excecao a uma pessoa: clica em "Definir", digita 200000, clica no check e recebe "Descreva o motivo da mudanca (vai para o historico)". Nao ha nada em foco nem destacado; ele repete o clique algumas vezes antes de descobrir que precisa preencher um textarea de outro bloco da pagina.

**Evidência.** CreditosIAAdminPage.tsx:137-140 `if (motivo.trim().length < 3) { toast.error('Descreva o motivo da mudanca (vai para o historico).'); return null; }`; :164 salvarExcecao chama montarRegra; o textarea `id="motivo"` esta em :364-372, dentro do card "Regra vigente"

**Correção.** Colocar um campo de motivo dentro do proprio editor inline de excecao (passando-o como `extra.motivo`), ou, no minimo, dar foco/scroll no textarea `#motivo` e citar o nome do campo no toast.

**Refutador.** Confirmado: salvarExcecao (:163) chama montarRegra, que aborta em :137-139 com `toast.error('Descreva o motivo da mudança (vai para o histórico).')`; o unico campo de motivo e o Textarea `id="motivo"` em :367-372, dentro do card "Regra vigente", enquanto o editor inline fica na tabela de colaboradores (:448-493) sem campo de motivo, sem foco e sem scroll. Gravidade medio mantida (atrito de uso que bloqueia a tarefa ate a pessoa descobrir sozinha, nao perda de dado).

### Pedido de crédito extra sem leitura: nada na tela mostra o pedido pendente e cada clique cria outro

`src/pages/CreditosIAMeusPage.tsx:265`

**Defeito.** O botão "Enviar pedido" chama `ia_creditos_pedir_extra`, que insere em `ia_credito_pedido_extra` sem nenhuma checagem de pedido pendente do mesmo colaborador. O painel do colaborador (`ia_creditos_meus`) não devolve pedidos — só saldo, cota, gasto, `por_sistema` e `extrato` de lançamentos — e a página não consulta mais nada. Resultado: o fluxo cria mas não lê; o solicitante não tem como saber se já pediu, se está pendente ou se foi negado.

**O que o usuário vê.** Colaborador pede 50.000 tokens, vê o toast "Pedido enviado ao Coordenador de TI", volta no dia seguinte e não encontra nenhum rastro do pedido (o extrato continua igual, porque só vira lançamento se for aprovado). Ele pede de novo — e de novo — e o Coordenador recebe 3 pedidos idênticos na fila de aprovação, sem saber qual é o válido.

**Evidência.** CreditosIAMeusPage.tsx:265-279 (único uso de `pedidoMutation`; não há query de pedidos) · creditosIAService.ts:119-122 (`meuPainel` → `ia_creditos_meus`) · produção, `pg_get_functiondef('public.ia_creditos_pedir_extra')` (26/12): insere direto em `ia_credito_pedido_extra`, sem checar pendente · `ia_creditos_meus` retorna apenas vinculado/carteira_ativa/cargo/saldo/cota/gasto/competencia/renovacao/provedor/modelo/por_sistema/extrato

**Correção.** Incluir os pedidos do próprio colaborador no retorno de `ia_creditos_meus` (situação, tokens, motivo, data) e mostrar na tela um bloco "Seu pedido" com o estado; enquanto houver pendente, desabilitar o botão com a razão visível. No banco, índice único parcial em (dp_colaborador_id) where situacao = 'pendente' para o caminho concorrente.

**Refutador.** Confirmado nas três pontas. Em produção, `pg_get_functiondef('public.ia_creditos_pedir_extra')` insere direto em `ia_credito_pedido_extra` após checar só sessão, tokens>0, motivo e vínculo DP — nenhuma verificação de pedido pendente; e `ia_creditos_meus` monta o jsonb com vinculado/carteira_ativa/dp_colaborador_id/cargo/email/saldo/cota/gasto_mes/competencia/renovacao_em/provedor/modelo/por_sistema/extrato — nenhum pedido. Na tela, `src/pages/CreditosIAMeusPage.tsx:61-78` tem exatamente uma query (`meuPainel`) e uma mutation (`pedirExtra`), e o botão em `:266-271` só desabilita por `isPending`/validação de campo. O extrato é `ia_credito_lancamento` (lançamento só existe se aprovado), então o solicitante não vê rastro algum. Médio está correto: cria fila duplicada para o coordenador, sem perda de dado.

### Dialogo de inspecao nunca mostra o nome do canal: le `c.channel`, campo que o service nao devolve

`src/pages/DeploymentsPage.tsx:393`

**Defeito.** `deploymentsService.ts:124` monta cada canal como `{ name, status, messages, lastMsg, error }` — nao existe a propriedade `channel`. O `DeploymentInspectorDialog` tipa o parametro como `Array<{ channel?: string; status?: string }>` (`:329`) e renderiza `c.channel ?? 'canal'`, entao o fallback e sempre usado. O tipo so compila porque o campo foi declarado opcional; o TypeScript nao acusa. O card da frota, na mesma pagina (`:177`), le o campo certo (`c.name`).

**O que o usuário vê.** Agente com WhatsApp e Slack conectados. O card mostra 'WhatsApp' e 'Slack'; ao clicar no icone de terminal, o bloco 'Canais conectados' lista 'canal · active' e 'canal · inactive' — o dono nao consegue saber qual canal esta fora do ar pelo dialogo de inspecao.

**Evidência.** src/pages/DeploymentsPage.tsx:393  {c.channel ?? 'canal'} · {c.status ?? '—'}
src/services/deploymentsService.ts:124    name: c.name || c.channel,

**Correção.** Trocar o tipo do prop para o shape real (`{ name: string; status: string; error?: string }`) e renderizar `{c.name}`; aproveitar para exibir `c.error` quando o status nao for 'active'.

**Refutador.** Confirmado nos dois lados: src/services/deploymentsService.ts:120-128 monta cada canal como `{ name: c.name || c.channel, status, messages, lastMsg, error }` — nao existe propriedade `channel` no objeto devolvido; src/pages/DeploymentsPage.tsx:329 tipa `channels?: Array<{ channel?: string; status?: string }>` e :393 renderiza `{c.channel ?? 'canal'}`, logo o fallback 'canal' e sempre usado, enquanto o card da frota le o campo certo (`{c.name}`, :177). `c.error` tambem nunca e exibido. Ressalva de impacto: hoje `agents` com status production/staging/monitoring = 0 em producao, entao nenhum card/dialogo e renderizado — o bug e real mas so aparece quando houver o primeiro agente implantado. Mantido em medio.

### FineTuningPage: escolher um modelo do Hub como base zera o resumo "Modelo enviado" e o seletor de modelo base

`src/pages/FineTuningPage.tsx:486`

**Defeito.** Clicar num card de "Modelos do Hub" faz `setBaseModel(m.id)` com o repo id completo (ex.: `usuario/meu-bot-v1`), que não é chave de `BASE_MODELS`. O envio usa `BASE_MODELS[baseModel] ?? baseModel` e funciona, mas o painel de confirmação renderiza `BASE_MODELS[baseModel]` sem fallback: fica em branco. O `<Select value={baseModel}>` também não casa com nenhum `SelectItem` e volta a exibir vazio.

**O que o usuário vê.** Usuário clica "Modelos do Hub", escolhe um modelo publicado (toast "Modelo base: meu-bot-v1"), e então o campo "Modelo base" aparece vazio e a linha "Modelo enviado" do resumo fica sem valor — a tela sugere que nenhum modelo base está selecionado, embora o treino vá usar o do Hub.

**Evidência.** src/pages/FineTuningPage.tsx:486 `<span className="font-mono truncate">{BASE_MODELS[baseModel]}</span>` (sem `?? baseModel`), contra :275 `const currentBaseModel = BASE_MODELS[baseModel] ?? baseModel;` e :211 `base_model: BASE_MODELS[baseModel] ?? baseModel`; a origem do valor é :702 `setBaseModel(m.id)` com `id: m.id` do Hub (supabase/functions/hf-autotrain/index.ts:159).

**Correção.** Trocar `{BASE_MODELS[baseModel]}` por `{currentBaseModel}` na linha 486 e dar ao Select um item/placeholder para o modelo do Hub selecionado (ou guardar o modelo do Hub em estado separado do preset).

**Refutador.** Confere: src/pages/FineTuningPage.tsx:486 `<span className="font-mono truncate">{BASE_MODELS[baseModel]}</span>` sem fallback, contra :275 `const currentBaseModel = BASE_MODELS[baseModel] ?? baseModel` e :211 `base_model: BASE_MODELS[baseModel] ?? baseModel`; a origem é :702 `setBaseModel(m.id)` com o repo id do Hub, e o `<Select value={baseModel}>` em :396 só tem os SelectItem 'llama'|'mistral'|'qwen'|'gemma' (:401-404), então o trigger fica vazio. Atenuante que o achado não citou: o card do Hub permanece destacado (`currentBaseModel === m.id` → border-primary, :706), então existe algum sinal visual de seleção — mas a linha de confirmação "Modelo enviado", lida logo antes de disparar um treino pago, fica em branco. Medio mantido.

### Desligar país permitido morre em silêncio quando há linha duplicada (maybeSingle com erro descartado)

`src/pages/GovernancePage.tsx:197`

**Defeito.** Para desativar um país a página reconsulta o id por `workspace_id + country_code` com `.maybeSingle()` e destrutura só `{ data: existing }` — o `error` é jogado fora. `geo_allowed_countries` não tem índice único em (workspace_id, country_code) e `addAllowedCountry` é INSERT puro (`accessControlService.ts:95-105`), então duplicar um país é trivial pelo formulário "país personalizado" (que não olha `enabledCodes`). Com duas linhas, `maybeSingle()` devolve erro, `existing` fica indefinido, nenhum delete acontece e a mutation vai para `onSuccess` — sem toast de erro. Pior: os chips de "Países permitidos" já têm `c.id` em mãos (`:669-675`) e mesmo assim passam pelo caminho por código.

**O que o usuário vê.** Admin adiciona BR pelo grid, depois usa "Descobrir país" com um endereço de São Paulo e clica em "Adicionar" (vira a 2ª linha BR). A partir daí, clicar em BR no grid ou no chip de "Países permitidos" não faz nada: o selo "Ativo" permanece e nenhuma mensagem aparece. Como whitelist geográfica com país sobrando restringe acesso, o admin não consegue reverter pela tela.

**Evidência.** GovernancePage.tsx:197-203 `const { data: existing } = await supabase.from('geo_allowed_countries').select('id')...maybeSingle(); if (existing) await deleteAllowedCountry(existing.id);` · produção: único índice de `geo_allowed_countries` é `geo_allowed_countries_pkey (id)` (26/12) · accessControlService.ts:95-105 (insert sem upsert)

**Correção.** Nos dois pontos de desligar, usar o id que a própria lista já tem (`deleteAllowedCountry(c.id)` no chip; casar por `country_code` dentro de `countries` no grid) e deletar por `country_code` quando não houver id; checar o `error` do select em vez de descartá-lo. Complemento no banco: índice único em (workspace_id, country_code) e `upsert` com `onConflict` para impedir a duplicata.

**Refutador.** Tudo reproduzido. `src/pages/GovernancePage.tsx:197-203`: o ramo de desligar reconsulta por `workspace_id + country_code` com `.maybeSingle()` destruturando só `{ data: existing }` e, sem `existing`, a mutation segue para `onSuccess` sem toast. A duplicata é alcançável: `addCustomCountry` (`GovernancePage.tsx:256-272`) só valida o formato ISO e chama `addAllowedCountry`, que é INSERT puro sem upsert (`src/services/accessControlService.ts:90-105`), e não consulta `enabledCodes` (usado só no grid, `:279` e `:544`); em produção o único índice de `geo_allowed_countries` é `geo_allowed_countries_pkey (id)` (pg_indexes, 26/12) — nada impede duas linhas do mesmo país. E o chip já tem `c.id` em mãos (`:659-676`) e mesmo assim passa pelo caminho por código. Médio está correto: depende de o admin criar a duplicata.

### step_order repetido depois de excluir um step do playbook de IR

`src/pages/IRPlaybooksPage.tsx:245`

**Defeito.** O novo step recebe step_order = drillSteps.length (contagem atual), nao max(step_order)+1. Como handleDeleteStep remove a linha sem renumerar as demais, depois de qualquer exclusao a contagem volta a bater com um step_order ja usado e a listagem passa a ter chaves de ordenacao duplicadas.

**O que o usuário vê.** O usuario cria 4 steps (orders 0,1,2,3), exclui o segundo (order 1) e adiciona um novo. O novo nasce com step_order = 3, igual ao que ja existia. listSteps ordena por step_order sem criterio de desempate (irPlaybookService.ts:163), entao a ordem entre esses dois steps na fase NIST passa a ser arbitraria e pode mudar a cada carregamento da tela — num playbook de resposta a incidente, a ordem dos passos e justamente o conteudo.

**Evidência.** src/pages/IRPlaybooksPage.tsx:245 — step_order: drillSteps.length, dentro de handleAddStep; src/pages/IRPlaybooksPage.tsx:266-273 — handleDeleteStep chama deleteStep(id) e refresh(), sem renumerar; src/services/irPlaybookService.ts:163 — .order('step_order').limit(GRC_PAGE_SIZE), sem segundo criterio.

**Correção.** Calcular o proximo order a partir do maior existente: step_order: drillSteps.reduce((m, s) => Math.max(m, s.step_order), -1) + 1 — ou acrescentar created_at como criterio de desempate em listSteps.

**Refutador.** Confirmado. src/pages/IRPlaybooksPage.tsx:245 `step_order: drillSteps.length` em handleAddStep; :268-275 handleDeleteStep chama deleteStep(id) + refresh() sem renumerar; src/services/irPlaybookService.ts:162-166 listSteps ordena com .order('step_order').limit(GRC_PAGE_SIZE), sem segundo criterio. Checado tambem o banco: nao ha unique em (playbook_id, step_order) — supabase/migrations/20260418144313_34245c62-9cfd-42b3-ad13-f8a1aa177335.sql:29-41 cria so PK em id e CREATE INDEX idx_ir_playbook_steps_playbook(playbook_id, step_order), e nenhuma migration adiciona unique (grep ir_playbook_steps | grep -i unique = vazio). Logo o insert duplicado passa mesmo, e o empate fica com ordem indefinida no sort. O botao de excluir existe e esta ligado (:780 onClick={() => handleDeleteStep(s.id)}). Correcoes ao achado: a chave do React e s.id (:749), entao nao ha colisao de key; o impacto fica so na ordem exibida dentro da fase.

### Painel de RAG em dois estágios é inalcançável: TabsContent "rerank" sem TabsTrigger

`src/pages/KnowledgePage.tsx:579`

**Defeito.** O `RagDoisEstagiosPanel` é montado apenas dentro de `<TabsContent value="rerank">`, e a `TabsList` da página (`:170-199`) só tem gatilhos para `bases`, `tuning`, `search`, `analytics` e `versions`. Como o Radix só renderiza o conteúdo da aba selecionada, não existe nenhum caminho de UI que ative o valor `rerank` — e esse é o único lugar do app que monta o componente (grep `RagDoisEstagiosPanel` = só esta página).

**O que o usuário vê.** Usuário entra em Conhecimento & RAG para ajustar/testar a recuperação em dois estágios e não encontra a aba em lugar nenhum: o painel existe no bundle, é importado e nunca pode ser aberto por clique nem por URL.

**Evidência.** KnowledgePage.tsx:579-581 `<TabsContent value="rerank" ...><RagDoisEstagiosPanel /></TabsContent>` · KnowledgePage.tsx:170-199 (TabsTriggers: bases, tuning, search, analytics, versions — nenhum `rerank`) · `grep -rn RagDoisEstagiosPanel src/` = só KnowledgePage.tsx:33,580

**Correção.** Acrescentar o `TabsTrigger value="rerank"` na TabsList (junto de "Neural Search", que é o tema), ou remover o TabsContent e o import se o painel foi substituído pelo `RagRerankTestDialog` do cabeçalho.

**Refutador.** O fato é verdadeiro: `src/pages/KnowledgePage.tsx:579-581` monta `<TabsContent value="rerank">` e a TabsList (`:169-200`) só tem gatilhos `bases`, `tuning`, `search`, `analytics`, `versions`; `<Tabs defaultValue="bases">` (`:167`) é não-controlado, então não há como ativar `rerank` nem por código. Mas a gravidade está inflada por dois motivos que o achado não viu: (a) o tema já tem substituto alcançável na mesma tela — `<RagRerankTestDialog />` no cabeçalho (`KnowledgePage.tsx:161`), registrado em `docs/auditoria-funcionalidades-2026-11/03-memoria-conhecimento.md:63` como o consumidor do `rag-rerank-v2`; (b) o painel é montado sem prop, e `RagDoisEstagiosPanel` aborta com "Escolha uma base de conhecimento específica" quando `knowledgeBaseId` é undefined (`src/components/knowledge/RagDoisEstagiosPanel.tsx:31,41-46`) — ou seja, mesmo com o gatilho o painel não buscaria nada. É código morto a remover ou religar, não funcionalidade perdida: médio.

### Status do servidor MCP congela em "Conectado" e "Atualizar" nao reconecta

`src/pages/MCPServersPage.tsx:83`

**Defeito.** O StatusPill vem da coluna `status` gravada uma unica vez, no registro. A pagina so importa listMCPServers/registerMCPServer/removeMCPServer: o botao "Atualizar" chama `refetch()` da query, que apenas rele a mesma linha do banco. A funcao `reconnectMCPServer` (mcpRegistry.ts:96), criada justamente para refazer connect+discover+persistir, nao e usada aqui — so em src/components/integrations/MCPServerManager.tsx:74, que nao e renderizado por esta pagina.

**O que o usuário vê.** Servidor MCP registrado ha duas semanas saiu do ar. Em /mcp-servers ele continua com o selo verde "Conectado" e aparece nos KPIs "Conectados". O dono clica em "Atualizar" (icone de refresh, que ate gira) e nada muda, porque nada reconsulta o servidor. Uma invocacao de tool so falha depois.

**Evidência.** MCPServersPage.tsx:16 (import sem reconnectMCPServer), :83-85 `onClick={() => refetch()}`, :21-34 StatusPill lendo `srv.status`; mcpRegistry.ts:18-26 listMCPServers = select puro; mcpRegistry.ts:96-135 reconnectMCPServer existe; `grep -rn reconnectMCPServer src/` → so MCPServerManager.tsx:74

**Correção.** Ligar `reconnectMCPServer(srv.id)` a um botao por servidor ("Reconectar") e/ou fazer o "Atualizar" do header rodar o reconnect de todos antes do refetch, com invalidate da query ['mcp_servers'].

**Refutador.** Confirmado o que a pagina faz: MCPServersPage.tsx:16 importa so listMCPServers/registerMCPServer/removeMCPServer, :83-85 `onClick={() => refetch()}`, :21-32 StatusPill le `srv.status`; listMCPServers (mcpRegistry.ts:18-25) e select puro; `grep -rn MCPServerManager src/` mostra que o componente com o botao de reconectar e montado em SettingsPage.tsx:404 e ToolsPage.tsx:698, nunca nesta pagina (docs/qa/01-INVENTARIO.md:5774 afirma o contrario — esta desatualizado). Ressalvas que reduzem o alcance: o status inicial nao nasce errado (registerMCPServer conecta e grava status real, mcpRegistry.ts:40-60) e existe caminho de reconexao no app, em /settings (aba MCP Servers) e /tools, sobre a mesma tabela — logo "congela em Conectado para sempre" e exagero; o defeito real e esta tela nao oferecer reconexao. Gravidade medio mantida. A etapa 274 do docs/qa/04-PLANO.md:24150 cobre o MCPServerManager, nao esta pagina.

### Busca de memória que falha devolve a lista inteira como se fosse resultado da busca

`src/pages/MemoryPage.tsx:42`

**Defeito.** Quando `searchMemory` lança (edge `memory-tools` fora, 401, 422, rate limit), o `catch` só loga e a função cai no `return listMemories(activeType, 100)`. A tela continua com o termo digitado no campo e exibe a lista completa do tipo, sem qualquer sinal de que a busca não aconteceu.

**O que o usuário vê.** Dono digita "preço Sicoob" na busca; a edge responde 429 (rate limit `heavy`). Ele vê 100 memórias na tela e conclui que todas aquelas entradas casam com "preço Sicoob" — ou, pior, que a busca semântica "funciona e traz tudo". Nenhum toast, nenhum log visível, nenhuma diferença de layout.

**Evidência.** MemoryPage.tsx:42-49 `if (search.trim()) { try { const results = await searchMemory(...); return {...}; } catch (err) { logger.error("Search fallback:", err); } } return listMemories(activeType, 100);`. memoryService.ts:39-46 `searchMemory` → `invokeMemoryTool`, que relança (`:24-25 if (error) throw new Error(...); if (data?.error) throw new Error(data.error);`).

**Correção.** Deixar o erro subir (ou devolver um marcador tipo `{ memories: [], total: 0, searchFailed: true }`) e renderizar `QueryErrorState` com retry no lugar da lista quando a busca falhar — nunca substituir resultado de busca por listagem não filtrada.

**Refutador.** Reproduzido em `src/pages/MemoryPage.tsx:41-49`: dentro do `queryFn`, `if (search.trim()) { try { const results = await searchMemory(search.trim(), activeType, 50); return {memories: results, total: results.length}; } catch (err) { logger.error("Search fallback:", err); } }` e, fora do try, `return listMemories(activeType, 100);` — o catch não relança, não marca estado e não emite toast, então a falha cai na listagem de 100 itens não filtrados. O `useQuery` de `:39` nem expõe `isError` (só `data` e `isLoading`), e o campo de busca segue com o termo (`:122`), igual ao caso de sucesso; o rótulo da UI continua prometendo busca semântica ("Buscar memórias (semântica via memory-tools)", :122). `searchMemory` de fato lança (src/services/memoryService.ts). Não achei registro deste fallback em docs/ nem no ESTADO-ATUAL.md (grep por MemoryPage devolve N3/N9/N13/N14/P20, outros defeitos). Gravidade média mantida.

### Filtro de tier vazio diz "nenhuma memória deste tipo ainda"

`src/pages/MemoryPage.tsx:156`

**Defeito.** O estado vazio só considera `search`; o filtro de tier (`tierFilter`) é aplicado em memória depois da consulta (:52-57) e, quando nada casa, a tela afirma que não existe memória daquele tipo e manda adicionar — mesmo havendo dezenas de entradas na aba.

**O que o usuário vê.** Aba "Semântica" com 40 memórias; o dono seleciona o tier "core" no filtro (que, pela forma como o tier é calculado no client, praticamente nunca casa). A tela responde "Nenhuma memória deste tipo ainda. Adicione acima para começar." Ele adiciona conteúdo duplicado achando que a aba está vazia.

**Evidência.** MemoryPage.tsx:52-57 `const memories = memoryData.memories.filter(... tier === tierFilter)` · :156 `memories.length === 0 ? (...)` · :161 `{search ? 'Nenhuma memória encontrada para essa busca' : 'Nenhuma memória deste tipo ainda. Adicione acima para começar.'}` — `tierFilter` não entra na mensagem.

**Correção.** Incluir o filtro na decisão: se `memoryData.memories.length > 0 && memories.length === 0`, mostrar "Nenhuma memória no tier <X>" com botão "Limpar filtro" (voltar `tierFilter` para 'all'), reservando a mensagem atual para a lista realmente vazia.

**Refutador.** O defeito da mensagem reproduz: `src/pages/MemoryPage.tsx:51-57` filtra por tier em memória depois da consulta e `:156-161` decide o estado vazio por `memories.length === 0`, com o texto escolhido só por `search` (`{search ? 'Nenhuma memória encontrada para essa busca' : 'Nenhuma memória deste tipo ainda. Adicione acima para começar.'}`) — `tierFilter` não entra. Mas a premissa central do cenário já está registrada: docs/auditoria-funcionalidades-2026-11/03-memoria-conhecimento.md (item P20) diz que a MemoryPage lê `agent_memories` v1 sem `memory_tier` e calcula o tier no client sobre `relevance_score` 0..1, "então core/active nunca aparecem" — confirmei em `src/lib/memory/tiers.ts:9-17` (`core` exige relevance >= 3.0 ou `pinned`). Sobra como novidade apenas o texto errado, e o filtro é escolha explícita do próprio usuário no mesmo cartão (:124-135): é nit, não média — mantenho confirmado no piso da escala disponível.

### Botao "Full Jaeger UI Breakdown" aponta para um host inventado que nao existe

`src/pages/ObservabilityOTelPage.tsx:272`

**Defeito.** O link do rodape do Trace Stream aponta para https://jaeger.nexus.local, um hostname placeholder que nao aparece em nenhum outro lugar do repositorio — nao ha env var, config, deploy nem documentacao que resolva esse nome.

**O que o usuário vê.** O usuario clica no botao de largura total "Full Jaeger UI Breakdown" no fim da lista de traces; abre uma aba nova que cai em erro de DNS do navegador (ERR_NAME_NOT_RESOLVED). Nao ha fallback, aviso ou disabled — o botao se apresenta como a saida para a analise completa de spans.

**Evidência.** src/pages/ObservabilityOTelPage.tsx:272 — <a href="https://jaeger.nexus.local" target="_blank" rel="noreferrer">Full Jaeger UI Breakdown ...</a>. `grep -rn "nexus.local" src/ docs/` so devolve essa linha e um STORAGE_KEY nao relacionado em src/i18n/I18nProvider.tsx:39. O achado D1-O01 (docs/auditoria-2026-12-14/detalhe/D1.md:88) cobre os numeros fixos e o toast do Collector desta pagina, mas nao este link.

**Correção.** Apontar para a rota interna que ja existe (/traces, como o proprio botao "Explorar Arquivos" da linha 352 faz) ou ler a URL do Jaeger de uma env var e esconder o botao quando ela nao estiver definida.

**Refutador.** Link confirmado em src/pages/ObservabilityOTelPage.tsx:272 (<a href="https://jaeger.nexus.local" target="_blank">), dentro de um Button w-full asChild (:267-275). grep -rn 'nexus.local' src/ docs/ so devolve essa linha (o hit em src/i18n/I18nProvider.tsx:39 e 'nexus-locale', casou pelo ponto do regex) — nenhuma env, config ou doc resolve o nome. O registro existente nao cobre este link: D1-O01 cita ObservabilityOTelPage.tsx:104,119-128,291-297 (numeros fixos, coletores fixos, toast do Collector) em docs/auditoria-2026-12-14/detalhe/D1.md:88 e itens.csv:1133; D1-AN09 cita :119-128. Ressalva de gravidade: a pagina inteira ja esta rotulada FALHO em docs, entao este e mais um sintoma do mesmo painel-vitrine, nao um defeito novo de outra natureza; mantenho medio so porque e um botao de largura total que se apresenta como a saida real e nao tem fallback nem disabled.

### PentestPage: falha de consulta vira tela de "nada aqui" numa página de segurança

`src/pages/PentestPage.tsx:119`

**Defeito.** As duas queries (`pentest_engagements` e `pentest_findings`) só desestruturam `data` (e `isLoading` na primeira). Nenhuma lê `isError`/`error`. Quando a consulta falha (RLS do workspace, tabela sem permissão, rede), `data` fica `undefined` e a tela cai no mesmo caminho do "vazio legítimo": o Alert "Nenhum engagement" (:307-316) e o texto "Nenhum achado registrado neste engagement" (:388-392). O usuário não tem como distinguir "não há vulnerabilidade registrada" de "não consegui ler o banco".

**O que o usuário vê.** RLS nega leitura de `pentest_findings` (ou a tabela está indisponível). O usuário abre /security/pentests, clica num engagement que tem 12 achados e lê "Nenhum achado registrado neste engagement" — conclui que o pentest não encontrou nada. Idem no nível de cima: erro em `pentest_engagements` mostra o convite "Registre o primeiro engagement" mesmo com engagements gravados.

**Evidência.** src/pages/PentestPage.tsx:119-131 `const { data: findings } = useQuery({...queryFn: async () => { ...; if (error) throw error; }})` — o `throw` só alimenta o estado de erro do react-query, que a página nunca lê; :106 `const { data: engagements, isLoading } = useQuery(...)`; :388 `{(findings?.length ?? 0) === 0 && (<p ...>Nenhum achado registrado neste engagement.</p>)}`

**Correção.** Pegar `isError`/`error` das duas queries e renderizar um Alert destrutivo com a mensagem (como FineTuningPage.tsx:526-531 já faz com `loadError`), antes de cair no empty state.

**Refutador.** Código confere: src/pages/PentestPage.tsx:106 `const { data: engagements, isLoading } = useQuery(...)` e :119 `const { data: findings } = useQuery(...)` — nenhuma lê isError/error; os empty states em :306-316 (Alert "Nenhum engagement") e :385-389 ("Nenhum achado registrado neste engagement.") são o único caminho quando data é undefined. Não há onError global de queries: src/App.tsx:169-187 só define onError em `mutations`. MAS o cenário citado está errado e a gravidade estava inflada: RLS de SELECT não gera erro — as policies `Members view findings`/`pentest_findings_member_select` (supabase/migrations/20260418132552_...sql:67 e 20261114093000_rls_policies_17_tabelas.sql:133) são permissivas e FILTRAM linhas, devolvendo lista vazia sem `error`. Ou seja, o estado de erro só aparece em rede/tabela ausente (PGRST205) — e nesses casos a query de engagements costuma cair junto. Defeito real de silent failure, mas médio, não alto.

### PentestPage: contador `total_findings` é atualizado sem checar erro e a partir do cache, então o KPI "Total de achados" silenciosamente diverge

`src/pages/PentestPage.tsx:216`

**Defeito.** Depois de inserir o achado, o incremento do contador do engagement é um read-modify-write em cima do valor do cache do react-query e o resultado do `update` não é verificado — `supabase.from(...).update(...)` devolve `{ error }` em vez de lançar, e aqui o retorno é ignorado. Se o update falhar (RLS de update, engagement de outro workspace) o usuário ainda vê "Achado registrado" e o card "Total de achados" (que soma `total_findings`, não conta linhas de `pentest_findings`) fica permanentemente abaixo do real.

**O que o usuário vê.** Usuário registra 3 achados num engagement enquanto o update de `pentest_engagements` é negado (ou duas abas registram ao mesmo tempo): a lista de achados mostra 3 itens, a coluna "Achados" da tabela e o KPI "Total de achados" continuam em 0/1. Nenhum erro aparece.

**Evidência.** src/pages/PentestPage.tsx:216-222 `const current = engagements?.find((e) => e.id === selectedId); if (current) { await supabase.from('pentest_engagements').update({ total_findings: (current.total_findings ?? 0) + 1 }).eq('id', selectedId); }` — sem `const { error } =`; e :139 `findings: items.reduce((s, e) => s + (e.total_findings ?? 0), 0)`

**Correção.** Checar o `error` do update (e propagá-lo no `mutationFn`), ou derivar o contador do banco — `select('*, pentest_findings(count)')` / RPC de incremento atômico — em vez de somar `total_findings` mantido pelo cliente.

**Refutador.** Confirmado em src/pages/PentestPage.tsx:217-222 (`const current = engagements?.find(...)` → `.update({ total_findings: (current.total_findings ?? 0) + 1 }).eq('id', selectedId)` sem `const { error } =`) e :139 `findings: items.reduce((s, e) => s + (e.total_findings ?? 0), 0)`. A divergência é ainda mais provável do que o achado diz, e por outro motivo: UPDATE em pentest_engagements é só de admin (`Admins update engagements`, supabase/migrations/20260418132552_...sql:62), enquanto INSERT em pentest_findings é liberado para membro (`pentest_findings_member_insert`, 20261114093000_rls_policies_17_tabelas.sql:136) — um membro não-admin grava o achado e o UPDATE atinge 0 linhas SEM devolver `error`. Portanto a correção proposta ("checar o error") não resolveria; só derivar do banco (count/RPC atômica) resolve. Gravidade medio correta.

### Excluir experimento falha em silencio: mutation sem onError

`src/pages/PromptExperimentsPage.tsx:68`

**Defeito.** A mutation `remove` nao define onError (a vizinha `setStatus`, :57-65, define). promptExperimentService.remove lanca em erro de banco (`if (error) throw error`, promptExperimentService.ts:131), entao numa negativa de RLS a promise rejeita, nenhum toast e exibido e a lista nao muda: o clique simplesmente nao produz efeito nem mensagem.

**O que o usuário vê.** Usuario clica na lixeira do experimento, confirma no `confirm('Remover experimento?')` e nada acontece — sem erro, sem sumir da lista. Ele confirma de novo, mesma coisa, e nao tem como saber que e falta de permissao.

**Evidência.** PromptExperimentsPage.tsx:68-73 (`remove = useMutation({ mutationFn, onSuccess })`, sem onError) vs :57-65 (`setStatus` com `onError: (e: Error) => toast.error(e.message)`); promptExperimentService.ts:129-132

**Correção.** Acrescentar `onError: (e: Error) => toast.error(e.message)` na mutation `remove`, igual a `setStatus`.

**Refutador.** Confirmado: PromptExperimentsPage.tsx:68-73 `const remove = useMutation({ mutationFn, onSuccess })` sem onError, contra setStatus em :58-65 que tem `onError: (e: Error) => toast.error(e.message)`; promptExperimentService.ts:129-132 `remove` faz `if (error) throw error`. Nada em docs/ cobre este item (grep por onError + experiment em docs/ = 0).

### Biblioteca vazia por causa da busca é anunciada como "não existe nenhum prompt"

`src/pages/PromptsPage.tsx:231`

**Defeito.** O estado vazio depende só de `filteredPrompts.length === 0` e não distingue três situações: não há prompt nenhum, a busca/filtro não casou, ou a consulta falhou (não há tratamento de `isError` e o `QueryClient` não tem `onError` para queries — `src/App.tsx:169-188`). A mesma página, no bloco de filtros, já sabe distinguir (`:197-200` "Nenhum agente com prompt registrado"), e a `AgentTracesPage:633-654` faz a distinção certa com `hasActiveFilters`.

**O que o usuário vê.** Workspace com 40 prompts versionados; o usuário digita "cobrança" na busca e nenhum sumário casa. A tela responde "Engenharia de Prompts Vazia — Comece a estruturar o conhecimento dos seus agentes criando o primeiro prompt versionado" com o botão de criar. O usuário conclui que perdeu a biblioteca inteira; o mesmo texto aparece se a consulta a `prompt_versions` tiver falhado.

**Evidência.** PromptsPage.tsx:231-244 `) : filteredPrompts.length === 0 ? ( ... <h2>Engenharia de Prompts Vazia</h2> ... <CreatePromptDialog ... />`, sem referência a `searchTerm`/`filterAgentId` nem a `isError`.

**Correção.** Separar os casos: quando `searchTerm || filterAgentId` e `prompts.length > 0`, mostrar "Nenhum prompt para esses filtros" com botão de limpar busca/filtro; expor `isError` da query com faixa de erro e "Tentar de novo"; manter o texto atual só quando `prompts.length === 0`.

**Refutador.** Reproduzido: PromptsPage.tsx:231 `) : filteredPrompts.length === 0 ? (` → bloco :232-244 com "Engenharia de Prompts Vazia" (:237) e `CreatePromptDialog`, sem nenhuma referência a `searchTerm`/`filterAgentId` (declarados em :177-179 e usados só no filtro de :214-223) nem a `isError` (a query em :188-194 desestrutura só `data/isLoading/refetch`). Ressalva: a metade "isError" já está registrada — docs/auditoria-2026-12-14/detalhe/D1.md:127 (D1-C05) lista "Prompts" entre as páginas "ainda sem ler erro". O inédito é a confusão entre "filtro não casou" e "biblioteca vazia".

### "Este artigo foi útil?" agradece sem gravar: UPDATE barrado pela RLS não retorna erro, e a página ainda ignora a exceção

`src/pages/PublicHelpCenterPage.tsx:313`

**Defeito.** `rateArticle` faz `update({ helpful_count: current + 1 }).eq('id', id)` e só confere `error`. Em produção as policies de `kb_articles` permitem UPDATE apenas para `user_id = auth.uid()` ou `is_workspace_admin(...)` — para qualquer outro leitor a linha é filtrada pelo USING, o PostgREST responde 204 com zero linhas e `error` vem nulo. O handler então marca `rated` e dispara `toast.success('Obrigado!')`. Além disso o `onClick` é `async` sem `try/catch`: quando o service de fato lança (rede fora, 42501), vira unhandled rejection — sem toast, sem estado, botão continua ativo.

**O que o usuário vê.** Um membro do workspace abre o artigo de um colega no Help Center, clica em "Sim": a tela agradece, o botão trava como votado e `helpful_count` continua igual — o próximo F5 mostra a mesma contagem. Quem usa a métrica para decidir qual artigo melhorar está lendo um número que só conta os votos do próprio autor e dos admins.

**Evidência.** PublicHelpCenterPage.tsx:313-317 `onClick={async () => { await rateArticle(article.id, true); setRated('yes'); toast.success('Obrigado!'); }}` · knowledgeManagementService.ts:206-210 (`update(...).eq('id', id)`; só checa `error`) · policies de produção em `public.kb_articles` (26/12): `kb_articles_member_update USING ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`, sem policy para `anon`

**Correção.** Trocar o update direto por uma RPC `SECURITY DEFINER` (como já se faz na carteira de créditos) que incrementa de forma atômica (`SET helpful_count = helpful_count + 1`, evitando também o read-then-write que perde voto concorrente) e devolve a contagem nova; na página, envolver o clique em `try/catch` e só mostrar "Obrigado!" com a confirmação da RPC.

**Refutador.** Confirmado no código e no banco. `src/services/knowledgeManagementService.ts:199-211` faz read-then-write (`update({[field]: current+1}).eq('id', id)`) e só checa `error`; `src/pages/PublicHelpCenterPage.tsx:309-317` chama no `onClick` async sem try/catch e dá `toast.success('Obrigado!')` incondicionalmente. Em produção (pg_policy de `public.kb_articles`, 26/12) o UPDATE é `kb_articles_member_update`, role `authenticated`, USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` — um membro votando no artigo de outro tem a linha filtrada, PostgREST devolve 0 linhas sem erro, e a tela agradece. (O repo ainda tem a policy antiga mais permissiva em `supabase/migrations/20260416201454_*.sql:52` — drift; vale a produção.) Corrijo a gravidade para médio: o dano é um contador de utilidade errado mais um toast mentiroso, sem perda de dado do usuário nem bloqueio de fluxo. Observação fora do escopo deste achado, medida na mesma consulta: `kb_articles` não tem nenhuma policy para `anon` em produção (só as quatro `kb_articles_member_*` para `authenticated`), ou seja a rota pública `/help/:slug/:articleSlug` não lê artigo nenhum sem sessão.

### Detalhe do SBOM abre com os componentes do snapshot anterior quando a consulta falha

`src/pages/SBOMPage.tsx:101`

**Defeito.** `openDetail` chama `setDetail(snap)` antes de buscar os dados e nao tem try/catch nem flag de carregamento. O painel abre na hora com o nome do SBOM novo, mas `components` e `detailVulns` continuam com o conteudo do SBOM aberto anteriormente ate as promises resolverem; se qualquer uma rejeitar (erro de RLS, rede, timeout) a rejeicao fica sem tratamento e a tela permanece, indefinidamente, mostrando o inventario de outro snapshot sob o titulo errado. Compare com `BCPPage.tsx:164` (`refreshTests`), que tem try/catch + `testsLoading`.

**O que o usuário vê.** Usuario abre o SBOM 'Production v1.2.3', fecha, clica em 'Staging v1.3.0'. A gaveta abre com o titulo 'Staging v1.3.0' e as abas 'Componentes (412) / Vulnerabilidades (7)' do v1.2.3. Se a segunda consulta falhar, nao aparece erro nenhum e ele le o inventario de dependencias e os CVEs do snapshot errado como se fossem do Staging — numa tela de supply chain.

**Evidência.** const openDetail = async (snap: SBOMSnapshot) => {
  setDetail(snap);
  const [c, v] = await Promise.all([getSnapshotComponents(snap.id), getSnapshotVulnerabilities(snap.id)]);
  setComponents(c); setDetailVulns(v);
};

**Correção.** Limpar o estado antes (`setComponents([]); setDetailVulns([])`), envolver em try/catch com `toast.error` e adicionar um `detailLoading` que mostre skeleton nas duas abas enquanto carrega.

**Refutador.** Reproduzido: src/pages/SBOMPage.tsx:99-103 `openDetail` faz `setDetail(snap)` e so depois `await Promise.all([...])`, sem try/catch, sem limpar `components`/`detailVulns` (declarados em :118-120) e sem flag de loading; o fechamento (:201 `onOpenChange={(o) => !o && setDetail(null)}`) tambem nao limpa, e o painel renderiza `Componentes ({components.length})` / `Vulnerabilidades ({detailVulns.length})` em :207-208. Entao a gaveta realmente abre com o inventario do snapshot anterior sob o titulo novo. Gravidade rebaixada de alto para medio: a janela so persiste se uma das duas consultas rejeitar — no caminho normal dura o tempo do round-trip — e `refresh()` (:121-136) ja tem try/catch, entao a falha de RLS/rede aparece em toast ao carregar a pagina. sbom_snapshots=10 em producao, entao a pagina tem dado real (unica do lote que tem).

### Falha de RLS/rede ao listar regras de alerta vira "0 regras" sem nenhum aviso

`src/services/alertRulesService.ts:141`

**Defeito.** alertRulesService.list captura o erro do select e devolve o cache do localStorage em vez de propagar. Como nunca lanca, o `.catch` de AgentAlertsPage.tsx:71-73 (que mostraria "Nao foi possivel carregar as regras") e inalcancavel nesse caminho. Em navegador/dispositivo novo o cache esta vazio, entao a pagina pinta "0 regras / 0 ativas" e lista vazia como se o agente nao tivesse alerta nenhum.

**O que o usuário vê.** A policy de alert_rules nega leitura para o perfil (ou a sessao perde a rede). O dono abre /agents/<id>/alerts noutro computador, ve "0 regras", "0 ativas", "Disparariam agora: 0 warning / 0 critical" e conclui que o agente esta sem alertas — quando na verdade as regras existem e a leitura foi recusada.

**Evidência.** alertRulesService.ts:141-144 `if (error) { // Sem rede ou RLS negando: serve o cache ... return readCache(workspaceId, agentId); }`; AgentAlertsPage.tsx:68-73 `.catch((err) => toast.error('Nao foi possivel carregar as regras'))` nunca executa para erro de banco; summary em AgentAlertsPage.tsx:99-110 conta sobre a lista vazia

**Correção.** Devolver tambem o motivo (ex.: `{ rules, staleFromCache: boolean, error }`) e a pagina exibir um aviso quando a leitura falhou — o padrao de 'nao engolir erro' ja usado em src/test/servicos-nao-engolem-erro.test.ts para o monitoringService.

**Refutador.** Confirmado: alertRulesService.ts:135-144 — `if (error) { return readCache(workspaceId, agentId); }`, nunca lanca; AgentAlertsPage.tsx:64-72 so mostra o toast no `.catch`, inalcancavel nesse caminho, e o summary (:99-110) conta sobre a lista vazia. Checagem extra: o test src/test/servicos-nao-engolem-erro.test.ts:69-78 cobre `deleteAlertRule`/`toggleAlertRule` do monitoringService, nao o `list` deste service — o achado nao e duplicata do que ja esta coberto por teste. docs/auditoria-estado-2026-08/02-services.md:142 descreve este service como localStorage puro, o que hoje esta desatualizado (ele le a tabela), entao nao conta como registro deste defeito.

