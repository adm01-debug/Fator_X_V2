# Auditoria front-end — frente 6: segunda leva de páginas lidas na íntegra

Complemento de `00-RELATORIO.md` e `01-PAGINAS-RESTANTES.md`. Cada página foi lida na
íntegra por um agente e cada achado passou por um refutador independente, instruído a
derrubar na dúvida. **Só os achados CONFIRMADOS estão aqui.**

## O que foi medido

- **107 achados brutos → 79 confirmados** (28 derrubados).
- 25 agentes, 475 chamadas de ferramenta, 0 erros.

### Erro na lista de entrada (registrado de propósito, de novo)

Pela segunda vez a lista de páginas foi digitada à mão dentro do script do workflow, em vez
de ser injetada da saída de `ls src/pages/*.tsx`. Os achados abaixo são válidos — os
refutadores abriram cada arquivo na linha citada —, mas o conjunto auditado não foi o que
se pretendia auditar. Contando a união das frentes 5 e 6 pelos caminhos que os próprios
agentes declararam ter aberto: **54 das 141 páginas**. A frente seguinte recebe a lista
por `args`, calculada em disco.

## P0 — quebrado agora

### Ação em lote (arquivar/excluir agentes) avisa sucesso mesmo quando o RLS não deixou tocar em nenhuma linha

`src/pages/AgentsPage.tsx:188`

**Defeito.** `bulkUpdateStatus` e `bulkDelete` (src/lib/agentBulkActions.ts:6-20) fazem `update`/`delete` com `.in('id', ids)` sem `.select()`. No PostgREST, um UPDATE/DELETE que o RLS filtra para zero linhas retorna `error === null`. A página (src/pages/AgentsPage.tsx:191-192 e 205-206) só checa exceção e emite o toast de sucesso com `selectedIds.size`, número que nunca passou pelo servidor.

**O que o usuário vê.** Um membro sem permissão de escrita (ou dono de outro workspace) seleciona 5 agentes e clica em Arquivar. Nenhuma linha muda no banco, mas a tela mostra "5 agente(s) arquivado(s)", limpa a seleção e invalida a query — os 5 agentes reaparecem com o status antigo e o usuário conclui que a lista está desatualizada, não que a ação falhou. O mesmo vale para Excluir, depois de passar pelo diálogo com senha e justificativa.

**Evidência.** src/lib/agentBulkActions.ts:6-12 `const { error } = await supabaseExternal.from('agents').update({ status }).in('id', ids); if (error) throw error;` (sem `.select()`); src/pages/AgentsPage.tsx:191 `await bulkUpdateStatus(Array.from(selectedIds), 'archived');` :192 `toast.success(\`${selectedIds.size} agente(s) arquivado(s)\`);` e :205-206 idem para `bulkDelete`.

**Correção.** Acrescentar `.select('id')` nas duas funções de `agentBulkActions.ts`, devolver `data.length` e, na página, usar esse número no toast — emitindo erro quando for 0.

**Refutador.** src/lib/agentBulkActions.ts:7-11 e 15-19 confirmados: `update({status}).in('id', ids)` e `.delete().in('id', ids)` sem `.select()`, só `if (error) throw error`. AgentsPage.tsx:191-192 e 205-206 emitem o toast com `selectedIds.size`. Fui além do achado e confirmei que o cenário é alcançável pela UI, não hipotético: a política de SELECT permite ver agente de terceiro — supabase/migrations/20260712110823_...sql:7-16 `USING (user_id = auth.uid() OR (is_template = true AND workspace_id IN (SELECT get_user_workspace_ids(...))))` — enquanto UPDATE exige dono: 20260331234304_...sql:17-20 `ON public.agents FOR UPDATE ... USING (user_id = auth.uid())`. Como listAgents (src/lib/agentService.ts:90-97) faz `select('*')` sem filtrar `is_template`, templates de colegas entram na lista, podem ser marcados e arquivados/excluídos com zero linha afetada e toast verde. Nenhum tratamento compensatório: o QueryClient só tem `onError` para mutations (App.tsx:181-186) e isto não é mutation.

### Loop infinito URL⇄estado ao abrir /observability/slo sem query string (quando há preferência salva)

`src/pages/SLODashboard.tsx:465`

**Defeito.** Os dois efeitos de sincronismo brigam entre si. O efeito escritor (SLODashboard.tsx:408-460) joga o estado na URL; o efeito leitor (SLODashboard.tsx:464-501) relê a URL usando DEFAULT como fallback quando o parâmetro NÃO existe — `parseWindowParam(searchParams.get(QP_WINDOW), DEFAULT_WINDOW_HOURS)` (linha 465), `cmpRaw === null ? 0` (linhas 467-473) e `sanitizeWindowName(searchParams.get(QP_NAME))` → '' (linha 495). Como o estado inicial vem do localStorage (linhas 270-274, 283-289, 306-309), na montagem o leitor zera o que o inicializador restaurou e o escritor reescreve na URL, em ciclo: R1 (estado=6, URL vazia) → escritor põe ?w=6 e leitor põe estado=24; R2 (estado=24, URL ?w=6) → escritor apaga w e leitor põe estado=6; R3 == R1. Repare que para `autoRefreshMs` o fallback é o próprio estado (linha 466) — exatamente o que falta nos outros três campos.

**O que o usuário vê.** Usuário abre /observability/slo, troca para "Últimas 6h" (ou liga comparação, ou digita um nome de janela) — isso grava em localStorage (linhas 519-539, 505-513). Depois ele volta à tela pelo menu lateral, sem query string: a página entra em re-render perpétuo. O timer do fetch é limpo a cada ciclo (linhas 654/663-666), então os dados nunca chegam — fica no skeleton — e o React acusa "Maximum update depth exceeded". De quebra, o nome da janela salvo é apagado do localStorage (linha 509 → removeItem) depois que o leitor o zera.

**Evidência.** src/pages/SLODashboard.tsx:270-274 `useState<number>(() => parseWindowParam(searchParams.get(QP_WINDOW), readStoredWindowHours()))` (estado vem do storage) · :410-411 `if (windowHours === DEFAULT_WINDOW_HOURS) next.delete(QP_WINDOW); else next.set(QP_WINDOW, String(windowHours));` · :446-448 `if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });` · :465 `const wFromUrl = parseWindowParam(searchParams.get(QP_WINDOW), DEFAULT_WINDOW_HOURS);` · :474 `if (wFromUrl !== windowHours) setWindowHours(wFromUrl);` · :495-496 `const nameFromUrl = sanitizeWindowName(searchParams.get(QP_NAME)); if (nameFromUrl !== sanitizeWindowName(windowName)) setWindowName(nameFromUrl);` · :505-513 efeito que faz `localStorage.removeItem(WINDOW_NAME_STORAGE_KEY)` quando o nome fica vazio.

**Correção.** No efeito leitor, usar o estado atual como fallback (igual já é feito para `auto` na linha 466), em vez de o default: linha 465 → `parseWindowParam(searchParams.get(QP_WINDOW), windowHours)`; linhas 467-473 → `cmpRaw === null ? compareHours : ...`; linha 495 → só sobrescrever o nome quando `searchParams.has(QP_NAME)`.

**Refutador.** Conferi os dois efeitos na íntegra e tracei o ciclo. SLODashboard.tsx:65 `const DEFAULT_WINDOW_HOURS = 24`; :72-81 `readStoredWindowHours()` devolve o valor salvo; :270-274 o estado inicial é `parseWindowParam(searchParams.get(QP_WINDOW), readStoredWindowHours())`. Escritor :410-411 `if (windowHours === DEFAULT_WINDOW_HOURS) next.delete(QP_WINDOW); else next.set(...)` + :446-448 `setSearchParams(next, { replace: true })`. Leitor :465 `parseWindowParam(searchParams.get(QP_WINDOW), DEFAULT_WINDOW_HOURS)` + :474 `setWindowHours(wFromUrl)`. Com storage=6 e URL vazia: R1 (estado 6, URL '') → escritor grava w=6, leitor lê null→24 e seta 24; R2 (estado 24, URL w=6) → escritor apaga w, leitor lê 6 e seta 6; R3 == R1. Ciclo fechado, sem convergência. Mesmo padrão em compareHours (:283-289 inicializa do storage vs :467-473 `cmpRaw === null ? 0`) e em windowName (:306-309 vs :495-496). O contraste com `auto` na :466 (`parseAutoParam(..., autoRefreshMs)`, fallback = estado atual) confirma que os outros três estão errados, não que seja intencional. O efeito de fetch (:646-665) depende de `load`, cuja identidade muda a cada ciclo (deps :629 `[windowHours, compareHours]`), então o `setTimeout` é limpo antes de disparar — os dados não chegam. Não há guard de convergência nem `useRef` de primeira montagem em lugar nenhum do arquivo. Não documentado: grep por 'Maximum update depth'/'loop infinito' em docs/ e ESTADO-ATUAL.md não traz este caso.

### Varredura que falhou em todos os lotes é anunciada como concluída e ainda apaga o ponto de retomada

`src/pages/SkillHarvestPage.tsx:266`

**Defeito.** Em `runHarvestAllBatches` (src/services/skillHarvestService.ts:561-562), quando todas as tentativas de um lote falham o laço faz `if (!batch) break;` e devolve array vazio. Na página, `src/pages/SkillHarvestPage.tsx:266-267` calcula `const last = batches[batches.length - 1]` (undefined) e `const incomplete = Boolean(last?.truncated) || aborted` → `false`. Com isso a linha 271 executa `await clearHarvestCheckpoint(parsedRepos)`, apagando o checkpoint local E o remoto, e a linha 280 dispara `toast.success`.

**O que o usuário vê.** O curador cola `sales-skills/sales`, já tem uma varredura parcial salva no arquivo 4.800 e clica em Executar varredura. A Edge Function responde 502 nas 3 tentativas. A tela mostra o toast verde "Varredura concluída em 0 lote(s) — 0 candidatos encontrados, 0 novos" (um toast amarelo de erro aparece em paralelo), e o progresso salvo é apagado: a próxima execução recomeça do arquivo 0 e queima de novo a cota da API do GitHub pelos 4.800 arquivos já lidos.

**Evidência.** src/pages/SkillHarvestPage.tsx:266 `const last = batches[batches.length - 1];` / :267 `const incomplete = Boolean(last?.truncated) || controller.signal.aborted;` / :271 `if (!incomplete) await clearHarvestCheckpoint(parsedRepos);` / :280 `toast.success(\`Varredura concluída em ${batches.length} lote(s)\``. Outro lado: src/services/skillHarvestService.ts:561 `// Esgotadas as tentativas: preserva o que já foi coletado e para aqui.` :562 `if (!batch) break;` — devolve `[]` sem sinalizar falha.

**Correção.** Tratar `batches.length === 0` como falha antes das linhas 271/280: se não houve nenhum lote bem-sucedido, não chamar `clearHarvestCheckpoint` e trocar o `toast.success` por `toast.error` com `allErrors[0]`.

**Refutador.** Conferi os dois lados. src/services/skillHarvestService.ts:562-563 `// Esgotadas as tentativas: preserva o que já foi coletado e para aqui.` / `if (!batch) break;` — o laço não relança, devolve `[]` (as falhas só viram callback `onBatchError`, linhas 540-556), então o try/catch da página em SkillHarvestPage.tsx:293 nunca dispara. Na página: :266 `const last = batches[batches.length - 1];` (undefined), :267 `const incomplete = Boolean(last?.truncated) || controller.signal.aborted;` → false, :271 `if (!incomplete) await clearHarvestCheckpoint(parsedRepos);` e :280 `toast.success(`Varredura concluída em ${batches.length} lote(s)`)`. clearHarvestCheckpoint (service:387-401) apaga local (`dropLocalCheckpoint`) E remoto (`.delete().eq('repo_key', ...)`). Única imprecisão: o achado cita service:561-562, o real é 562-563. Não documentado em docs/ nem em ESTADO-ATUAL.md (grep por SkillHarvest nos dois: só menção de existência em docs/auditoria-funcionalidades-2026-11/01-agentes-skills.md:158).

### Aba "Instaladas", timeline e impacto quebram por embed sem FK — e a tela mostra "sem dados"

`src/services/skillbookAuditService.ts:96`

**Defeito.** fetchInstalledSkills (skillbookAuditService.ts:96) pede os embeds `agents(name)` e `skill_registry(name, category, version, is_verified)` em `agent_installed_skills`. No banco oficial (qdlnzopxrlsoljcrcmzv) essa tabela tem UMA única FK e ela aponta para a tabela errada: `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id)`; não existe FK alguma de `agent_id` para `agents`. `skill_registry` e `skill_registry_old` são duas tabelas reais e distintas (relkind='r', 33 e 21 colunas). Sem FK o PostgREST não resolve o relacionamento e devolve 400/PGRST200 antes de ler qualquer linha — independe de a tabela estar vazia. Como fetchSkillbookImpact (linha 128-131) e fetchSkillbookTimeline (linha 205) fazem `await fetchInstalledSkills(...)`, as três consultas morrem juntas.

**O que o usuário vê.** O dono abre /skillbook-audit: KPI "Instaladas" = 0, KPI "Custo total (USD)" = $0.00, aba "Linha do tempo" diz "Nenhum evento no período", aba "Instaladas" diz "Sem instalações no período — Nenhum agente instalou skills do marketplace" e aba "Impacto por agente" diz "Sem dados de impacto". Nada disso é medição: são três requests com HTTP 400. Só a aba "Aprendidas" funciona (agent_skills TEM `agent_skills_agent_id_fkey → agents(id)`).

**Evidência.** src/services/skillbookAuditService.ts:96 `.select('id, agent_id, skill_id, installed_at, version, agents(name), skill_registry(name, category, version, is_verified)')` | lado do banco (pg_constraint, hoje): agent_installed_skills → apenas `FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE`; agent_skills → `FOREIGN KEY (agent_id) REFERENCES agents(id)` | DDL de origem supabase/migrations/20260405200001_agent_evolution_and_skills.sql:47-53 declara `agent_id UUID NOT NULL` sem REFERENCES

**Correção.** Sem DDL: trocar os dois embeds por consultas separadas — `select('id, agent_id, skill_id, installed_at, version')`, depois `agents.select('id,name').in('id', agentIds)` e `skill_registry.select('id,name,category,version,is_verified').in('id', skillIds)`, casando no cliente. Com DDL (precisa do dono): repontar a FK de skill_id para `skill_registry` e criar a FK `agent_id → agents(id)`.

**Refutador.** Conferi os dois lados. Tela/service: skillbookAuditService.ts:96 pede `.select('... agents(name), skill_registry(name, category, version, is_verified)')` em `agent_installed_skills`; :128-131 fetchSkillbookImpact e :205 fetchSkillbookTimeline dependem de fetchInstalledSkills, e :100 `if (error) throw error`. Banco (consulta própria a pg_constraint, contype='f'): agent_installed_skills tem UMA única FK, `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE` — nenhuma de agent_id→agents e nenhuma para skill_registry; agent_skills tem `agent_skills_agent_id_fkey → agents(id)` (por isso só a aba Aprendidas funciona). pg_class confirma skill_registry (relkind r, 33 col) e skill_registry_old (relkind r, 21 col) como tabelas distintas. Sem FK o PostgREST não resolve o embed (PGRST200/400), independentemente de a tabela estar vazia. Os docs registram que as tabelas estão vazias (docs/auditoria-funcionalidades-2026-11/01-agentes-skills.md:94 'lê tabela que nada popula'), mas NÃO registram o embed quebrado — é achado novo.

## P1 — alto

### Editar base: "Vector DB" e "Status" sao descartados, mas a tela diz "Base atualizada!"

`src/components/dialogs/EditKnowledgeBaseDialog.tsx:62`

**Defeito.** O dialogo aberto pelo botao "Configurar" do card (src/pages/KnowledgePage.tsx:426) carrega e exibe os selects "Vector DB" (EditKnowledgeBaseDialog.tsx:91-100) e "Status" (113-122), mas o payload enviado em handleSave leva apenas name, description e embedding_model (EditKnowledgeBaseDialog.tsx:62-66). O proprio service so aceita esses tres campos: `updates: { name?: string; description?: string; embedding_model?: string }` (src/services/knowledgeService.ts:276). vector_db e status nunca chegam ao banco e mesmo assim cai o toast de sucesso na linha 67.

**O que o usuário vê.** Dono abre uma base, troca Status de "Ativo" para "Inativo" (ou Vector DB de pgvector para Pinecone), clica "Salvar Alteracoes", ve "Base atualizada!", o dialogo fecha e o onUpdated dispara refetch (KnowledgePage.tsx:601). O card volta com o StatusBadge antigo. Ele conclui que a tela nao atualizou e tenta de novo; a base nunca e desativada.

**Evidência.** src/components/dialogs/EditKnowledgeBaseDialog.tsx:62-67 — `await updateKnowledgeBase(kb.id, { name: result.data.name, description: result.data.description ?? '', embedding_model: result.data.embeddingModel, }); toast.success('Base atualizada!');` | src/services/knowledgeService.ts:274-280 — `export async function updateKnowledgeBase(id: string, updates: { name?: string; description?: string; embedding_model?: string },) { const { error } = await supabaseExternal.from('knowledge_bases').update(updates).eq('id', id); ... }`

**Correção.** Incluir `vector_db?: string; status?: string` no tipo de `updates` em knowledgeService.ts:276 e passar `vector_db: vectorDb, status` no objeto de EditKnowledgeBaseDialog.tsx:62-66 (o schema ja valida `status`, usado em editKnowledgeBaseSchema na linha 50).

**Refutador.** Conferi os dois lados. EditKnowledgeBaseDialog.tsx:62-66 envia so `name`, `description`, `embedding_model`; :67 `toast.success('Base atualizada!')` logo depois. Os dois selects existem e estao ligados a estado: Vector DB em :95-102 (`<Select value={vectorDb} onValueChange={setVectorDb}>`) e Status em :117-124. knowledgeService.ts:274-279 — a assinatura e literalmente `updates: { name?: string; description?: string; embedding_model?: string }`, entao nao ha nem como passar os outros dois sem mudar o tipo. dialogSchemas.ts:22-27 valida `status: z.enum(['active','inactive','indexing'])`, ou seja o campo e coletado, validado e jogado fora. O caminho da UI existe: KnowledgePage.tsx:426 `onClick={() => setEditKb(kb)}` no botao "Configurar". Unica correcao ao achado: as linhas citadas dos selects (91-100 e 113-122) estao deslocadas em ~2-4 linhas; o fato nao muda.

### Falha ao carregar o agente vira "Agente não encontrado" e o spinner não cobre essa consulta

`src/pages/AgentVersioningPage.tsx:156`

**Defeito.** A query do agente (linhas 156-160) não expõe `isError` nem `isPending`; o gate de carregamento da página (linha 397) usa só o `isLoading` da query de versões (linha 162). `getAgentById` lança em erro (src/services/agentsService.ts:76-79), então `agent` fica `undefined` e a linha 405 renderiza o estado "não encontrado".

**O que o usuário vê.** Com queda de rede ou negativa de RLS na tabela `agents`, o usuário abre /agents/:id/versions e lê "Agente não encontrado." com um botão Voltar — mesmo o agente existindo. E, no caminho feliz, se a consulta de versões responder antes da do agente, a mesma tela de "não encontrado" pisca antes do conteúdo, porque o spinner não espera pela segunda consulta.

**Evidência.** src/pages/AgentVersioningPage.tsx:156 `const { data: agent } = useQuery({ queryKey: ['agent', id], queryFn: () => getAgentById(id!), enabled: !!id });` (sem `isError`/`isPending`); :397 `if (isLoading) {` — `isLoading` vem só de :162 `const { data: versions = [], isLoading } = useQuery({ queryKey: ['agent-versions', id] ...})`; :405-408 `if (!agent) { ... Agente não encontrado.`; src/services/agentsService.ts:76 `logger.error('Failed to fetch agent', ...); throw error;`

**Correção.** Capturar `isLoading: agentLoading, isError: agentError` na query do agente, somar `agentLoading` ao gate da linha 397 e renderizar um estado de erro distinto (com botão de tentar de novo) quando `agentError` for verdadeiro.

**Refutador.** AgentVersioningPage.tsx:156-160 é exatamente `const { data: agent } = useQuery({ queryKey: ['agent', id], queryFn: () => getAgentById(id!), enabled: !!id });` — sem isError/isPending. O gate :397 `if (isLoading)` usa o isLoading que vem só de :162 (query de versões), e :404-412 renderiza "Agente não encontrado." + botão Voltar. Outro lado: src/services/agentsService.ts:74-77 `if (error) { logger.error('Failed to fetch agent', ...); throw error; }` (o achado citou 76-79; off-by-2, conteúdo confere). Procurei o tratamento que poderia derrubar o achado e não existe: App.tsx:169-188 define retry e `mutations.onError`, nenhum `throwOnError`/`queryCache.onError`, então o ErrorBoundary do SafePage (App.tsx:191-194) não é acionado e não há QueryErrorState nesta página.

### Falha ao listar versões é apresentada como "Nenhuma versão registrada"

`src/pages/AgentVersioningPage.tsx:162`

**Defeito.** A query de versões também não lê `isError`; o default `= []` faz a página cair no estado vazio da linha 503. `getAgentVersions` lança em erro (src/services/agentsService.ts:412-415), então qualquer falha de rede/RLS some atrás de um texto que afirma que o histórico está vazio.

**O que o usuário vê.** O usuário abre o versionamento de um agente com 30 versões durante uma falha de leitura em `agent_versions` e lê "Nenhuma versão registrada — Crie a primeira versão para começar o histórico." Pior: a página fica sem qualquer caminho de recuperação (não há botão nesse estado vazio), e quem seguir a instrução cria uma versão nova sobre um histórico que parecia inexistente.

**Evidência.** src/pages/AgentVersioningPage.tsx:162 `const { data: versions = [], isLoading } = useQuery({ ... queryFn: () => getAgentVersions(id!, 50) ...})`; :503-508 `{versions.length === 0 ? ( ... Nenhuma versão registrada`; src/services/agentsService.ts:412 `logger.error('Failed to fetch agent versions', ...); throw error;`

**Correção.** Capturar `isError`/`error` nessa query e, quando houver erro, renderizar um bloco de falha com o motivo e um botão de recarregar, em vez do empty state.

**Refutador.** AgentVersioningPage.tsx:162 `const { data: versions = [], isLoading } = useQuery({...queryFn: () => getAgentVersions(id!, 50)...})` sem isError; com erro o isLoading cai para false e :503-512 renderiza "Nenhuma versão registrada / Crie a primeira versão para começar o histórico." — confirmei que esse bloco não tem nenhum botão (só GitBranch + dois textos). Outro lado: src/services/agentsService.ts:404-416, `if (error) { logger.error('Failed to fetch agent versions', ...); throw error; }` — a linha 412 citada é o logger.error, bate. Mesma ausência de tratamento global do item anterior (App.tsx:169-188).

### Falha ao listar agentes é mostrada como "Sua frota está vazia"

`src/pages/AgentsPage.tsx:89`

**Defeito.** A query da lista não lê `isError`; `agents = []` leva direto ao `SharedEmptyState` da linha 483. `listAgents` lança em erro (src/lib/agentService.ts:96).

**O que o usuário vê.** Com erro de RLS ou de rede na tabela `agents`, o usuário logado vê "Sua frota está vazia — Comece sua jornada criando seu primeiro agente autônomo" e o botão "Criar Primeiro Agente", mesmo tendo dezenas de agentes salvos. Nada na tela indica falha.

**Evidência.** src/pages/AgentsPage.tsx:89 `const { data: agents = [], isLoading } = useQuery({ queryKey: ['agents', statusFilter], queryFn: () => listAgents(statusFilter), enabled: !!user });`; :483 `) : sorted.length === 0 ? (` → :487 `'Sua frota está vazia'`; src/lib/agentService.ts:95-96 `const { data, error } = await query; if (error) throw error;`

**Correção.** Capturar `isError` na query e renderizar um estado de erro com o motivo e botão de tentar de novo antes do teste `sorted.length === 0`.

**Refutador.** AgentsPage.tsx:89-93 sem isError; a cadeia de render :461-507 é `isLoading ? Skeleton : !user ? login : sorted.length === 0 ? SharedEmptyState`, e com statusFilter 'all' e busca vazia o título é :487 'Sua frota está vazia' com actionLabel 'Criar Primeiro Agente' (:494). listAgents lança: src/lib/agentService.ts:95-96 `const { data, error } = await query; if (error) throw error;`. Checei as duas saídas de escape possíveis e nenhuma salva a tela: o `useAgents()` chamado em :87 também não trata erro (src/hooks/use-data.ts:5-17, `if (error) throw error`, sem toast) e o QueryClient não tem handler global de erro de query (App.tsx:169-188).

### Seleção em lote sobrevive à troca de filtro e age sobre agentes que saíram da tela

`src/pages/AgentsPage.tsx:172`

**Defeito.** `selectedIds` (linha 80) só é limpo pelos handlers de ação e pelo X (linha 186). Nada reseta a seleção quando `statusFilter` (linha 443) ou `search` (linha 439) mudam, e as ações em lote operam sobre `Array.from(selectedIds)` (linhas 191 e 205), não sobre o que está visível.

**O que o usuário vê.** O usuário filtra por "Arquivado", seleciona 3 agentes antigos, muda o filtro para "Produção" para conferir outra coisa. A barra continua dizendo "3 selecionado(s)" com nenhum card marcado na tela, e um clique em Excluir apaga permanentemente os 3 agentes arquivados — que ele não está vendo e não tem como conferir no diálogo (o texto só mostra a contagem).

**Evidência.** src/pages/AgentsPage.tsx:80 `const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());`; :84 `const selectionMode = selectedIds.size > 0;`; :205 `await bulkDelete(Array.from(selectedIds));`; :410 `resourceName={\`${selectedIds.size} agente(s)\`}` — nenhum `useEffect`/handler limpa a seleção ao alterar `statusFilter` (:443) ou `search` (:439).

**Correção.** Limpar a seleção quando os filtros mudarem — `setSelectedIds(new Set())` dentro do `onValueChange` do Select de status e do `onChange` da busca (ou um `useEffect` com deps `[statusFilter, search]`).

**Refutador.** Li o arquivo inteiro: `selectedIds` (AgentsPage.tsx:80) só é limpo em clearSelection (:186), handleBulkArchive (:193) e handleBulkDelete (:207); o Select de status (:443 `onValueChange={setStatusFilter}`) e a busca (:439 `onChange={(e) => setSearch(e.target.value)}`) não resetam nada e não há useEffect com essas deps no arquivo. As ações usam `Array.from(selectedIds)` (:191, :205), não `filtered`/`sorted`, e o diálogo só mostra contagem (:401 `Excluir ${selectedIds.size} agente(s)`, :410 resourceName). A barra continua visível porque `selectionMode = selectedIds.size > 0` (:84) independe do que está filtrado (:361).

### Qualquer falha de carga vira "Nenhum playbook ainda" e deixa os botões mortos

`src/pages/IncidentPlaybooksPage.tsx:97`

**Defeito.** O efeito de carga engole todo erro em `logger.error` e segue para `finally { setLoading(false) }` (src/pages/IncidentPlaybooksPage.tsx:97-101). Não existe estado de erro na tela: com RLS negado, rede caída ou usuário sem workspace, `playbooks` fica `[]` e o render mostra o texto de vazio (331-336). Pior: `getWorkspaceId()` é tipado `Promise<string>` e **lança** quando não há workspace (src/lib/agentService.ts:72-76), então o `if (!wid) return;` da linha 92 é código morto e `workspaceId` permanece `null` — e aí `handleCreate` (113) e `installTemplate` (146) retornam sem nenhum toast.

**O que o usuário vê.** O usuário abre /observability/playbooks durante uma falha de rede ou sem pertencer a workspace. A tela diz "Nenhum playbook ainda. Crie um do zero ou instale um template." Ele clica em "Novo playbook", preenche o nome, clica em "Criar": o diálogo não fecha, nada acontece, nenhum erro. Clica em "Usar template": nada. Ele conclui que seus playbooks sumiram do banco.

**Evidência.** src/pages/IncidentPlaybooksPage.tsx:97-101 → `} catch (e) { logger.error('load playbooks failed', e); } finally { setLoading(false); }`; 331-336 → `: playbooks.length === 0 ? (<Card>...Nenhum playbook ainda...`; 113 → `if (!workspaceId || !user) return;`. Outro lado: src/lib/agentService.ts:72-76 → `export async function getWorkspaceId(): Promise<string> { ... if (workspaces.length === 0) throw new Error('Workspace not found');`.

**Correção.** Guardar o erro em estado (`const [loadError, setLoadError] = useState<string|null>(null)`), setar no catch, e renderizar uma faixa de erro com botão "Tentar de novo" em vez do estado vazio quando `loadError` existir; em `handleCreate`/`installTemplate`, trocar o `return` mudo por `toast.error('Workspace não carregado — recarregue a página')`.

**Refutador.** Confirmei as quatro peças. (a) src/pages/IncidentPlaybooksPage.tsx:97-101 `catch (e) { logger.error('load playbooks failed', e); } finally { setLoading(false); }` — erro só vai para log; não há nenhum estado de erro na página (grep de 'error' no arquivo só acha logger.error e toast.error dos handlers), e o ErrorBoundary do SafePage (src/App.tsx:193) não vê nada porque o erro foi capturado. (b) O render cai no vazio: :331-336 `playbooks.length === 0 ? (<Card>...Nenhum playbook ainda. Crie um do zero ou instale um template.`. (c) `if (!wid) return;` (:92) é código morto mesmo: src/lib/agentService.ts:72-84 — `getWorkspaceId(): Promise<string>` ou devolve `cachedWorkspaceId`, ou lança `new Error('Workspace not found')` na :76, ou devolve `active.id`; nunca falsy. (d) Com `workspaceId` em null, handleCreate (:112-113) e installTemplate (:145-146) saem em `return` mudo — e no handleCreate o `if (!workspaceId || !user) return` vem ANTES da validação de nome (:114), então nem o toast 'Nome obrigatório' aparece. O cenário descrito é reprodutível pela UI.

### Disparo com todas as ações falhas mostra toast verde "Playbook executado: failed"

`src/pages/IncidentPlaybooksPage.tsx:170`

**Defeito.** A edge function devolve HTTP 200 com `{ status: 'succeeded' | 'partial' | 'failed' }` (supabase/functions/incident-orchestrator/index.ts:163,172), então `supabaseExternal.functions.invoke` não popula `error` e `triggerPlaybookManually` não lança (src/services/incidentService.ts:111-117). A página só testa `res?.skipped` e cai no ramo de sucesso para qualquer status (src/pages/IncidentPlaybooksPage.tsx:169-170).

**O que o usuário vê.** O usuário clica em "Disparar" num playbook cujas ações todas estouram (ex.: `disable_chaos` com erro de permissão). Aparece um toast VERDE escrito "Playbook executado: failed". O histórico registra o run como `failed`, mas a tela já comunicou sucesso e ele não investiga.

**Evidência.** Tela: src/pages/IncidentPlaybooksPage.tsx:168-171 → `const res = await triggerPlaybookManually(id); if (res?.skipped) toast.info(...); else toast.success(\`Playbook executado: ${res?.status}\`);`. Edge: supabase/functions/incident-orchestrator/index.ts:163 → `if (results.length > 0 && results.every((r) => !r.ok)) overallStatus = 'failed';` e :172 → `return new Response(JSON.stringify({ run_id: runId, status: overallStatus, results }), { headers: ... })` (status HTTP 200).

**Correção.** Ramificar pelo status: `if (res?.status === 'failed') toast.error('Playbook falhou', ...); else if (res?.status === 'partial') toast.warning('Playbook parcial', ...); else toast.success('Playbook executado');`.

**Refutador.** Contrato conferido nos dois lados. Edge: supabase/functions/incident-orchestrator/index.ts:163 `if (results.length > 0 && results.every((r) => !r.ok)) overallStatus = 'failed';` e :172 `return new Response(JSON.stringify({ run_id: runId, status: overallStatus, results }), { headers: ... })` — sem `status:`, portanto HTTP 200, logo `functions.invoke` não popula `error` e src/services/incidentService.ts:112-116 não lança. Tela: src/pages/IncidentPlaybooksPage.tsx:168-170 testa só `res?.skipped` e cai em `toast.success(\`Playbook executado: ${res?.status}\`)` para 'failed' e 'partial'. O badge do histórico até pinta 'failed' como destructive (:403-413), mas isso é outra aba — o toast do disparo é verde. Confirmado.

### Seleção sobrevive à troca de filtro e de limite — apaga item que não está na tela

`src/pages/KnowledgeDecayPage.tsx:174`

**Defeito.** `selected` só é limpo no `onSuccess` da mutation (:82). Mudar `levelFilter` (:174) ou `limit` (:186) não limpa a seleção, e `selectAllArchivable` (:111-113) seleciona sobre `items` (lista completa), não sobre `filtered`. O botão Arquivar envia `[...selected]` inteiro (:219), inclusive ids que não aparecem na lista visível.

**O que o usuário vê.** Usuário clica "Selecionar arquiváveis" (37 itens nível Arquivar) e depois troca o filtro para "Fresco" para conferir outra coisa. A lista mostra apenas itens frescos, todos com checkbox desmarcado, mas o botão continua "Arquivar (37)". Ele clica achando que vai apagar o que está vendo (nada) e apaga 37 memórias que não estão na tela. Mesmo efeito ao reduzir o limite de 1000 para 100.

**Evidência.** src/pages/KnowledgeDecayPage.tsx:111-113: `setSelected(new Set(items.filter((i) => i.level === "archive").map((i) => i.id)))` — sobre `items`, não `filtered`; :174 `onValueChange={(v) => setLevelFilter(v as DecayLevel | "all")}` e :186 `onValueChange={(v) => setLimit(Number(v))}` sem `setSelected(new Set())`; :219 `archiveMutation.mutate([...selected])`.

**Correção.** Limpar a seleção nos dois `onValueChange` (`setSelected(new Set())`) e enviar apenas o que está visível: `mutate([...selected].filter((id) => filtered.some((i) => i.id === id)))`.

**Refutador.** Confirmado nas linhas citadas. KnowledgeDecayPage.tsx:111-113 `setSelected(new Set(items.filter((i) => i.level === "archive").map((i) => i.id)))` seleciona sobre `items` (lista completa, :91), não sobre `filtered` (:92). :174 `onValueChange={(v) => setLevelFilter(...)}` e :186 `onValueChange={(v) => setLimit(Number(v))}` não tocam em `selected`; o único reset é :82 no onSuccess da mutation. :219 envia `[...selected]` inteiro e :223 rotula o botão com `selected.size`. A UI permite o cenário: os dois Selects (:174-196) e o botão "Selecionar arquiváveis" (:208-215) coexistem no mesmo CardHeader. Resultado: botão diz "Arquivar (37)" com a lista filtrada mostrando checkbox vazio, e o DELETE (service :144-147) atinge ids fora da tela.

### Quem não é DONO do workspace vê a tela inteira vazia — com a afirmação "a busca está com todos os trechos indexados"

`src/pages/KnowledgeManagementPage.tsx:63`

**Defeito.** A página resolve o workspace por `getCurrentUserWorkspace()`, que consulta `workspaces` filtrando por `owner_id = user.id` (src/services/workspaceContextService.ts:74-78). Membro do workspace que não é o dono recebe `null` → `workspace?.id` undefined → os queries de help centers (linha 76), saúde de embeddings (linha 99) e dead-letter (linha 106) ficam `enabled: false`. Query desabilitada não é loading nem erro: `embHealthLoading` é false, então os cards imprimem 0 (linhas 476, 483, 490) e `deadLetter` fica [] (linha 103), caindo no texto da linha 499.

**O que o usuário vê.** Um operador que é membro (não dono) abre Gestão de Conhecimento: aba Help Centers diz "Nenhum Help Center criado", aba Embeddings mostra "Na fila 0 / Falharam 0 / Travados 0" e a frase "Nenhum chunk travado. A busca está com todos os trechos indexados." — uma afirmação positiva sobre a saúde do índice para quem simplesmente não teve workspace resolvido. Nenhum spinner, nenhum erro, nenhum aviso. O mesmo acontece se o usuário for dono de dois workspaces: o `.maybeSingle()` da linha 78 erra com múltiplas linhas.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:63-66 `queryFn: getCurrentUserWorkspace` · :99 `enabled: !!workspaceId` · :476 `{embHealthLoading ? '?' : (embHealth?.pending ?? 0)}` · :497-500 `{deadLetter.length === 0 ? (<p ...>Nenhum chunk travado. A busca está com todos os trechos indexados.</p>` | outro lado: src/services/workspaceContextService.ts:74-78 `.from('workspaces').select('id, name').eq('owner_id', user.id).maybeSingle()`

**Correção.** Quando `workspace` for null/undefined após o fetch, renderizar um estado explícito ("Nenhum workspace onde você seja dono — peça acesso") em vez de 0 e da frase de tudo-indexado; e resolver o workspace por filiação (`workspace_members`), não por `owner_id`.

**Refutador.** Conferi os dois lados. workspaceContextService.ts:74-78 `.from('workspaces').select('id, name').eq('owner_id', user.id).maybeSingle()` — resolve só por propriedade, e com dois workspaces do mesmo dono o maybeSingle devolve erro. KnowledgeManagementPage.tsx:63-66 usa essa função sem ler error; :77, :99 e :106 ficam `enabled: !!workspace?.id` → query desabilitada, que não é loading nem erro, então :476/:483/:490 imprimem 0 (`embHealthLoading ? '?' : (embHealth?.pending ?? 0)`), :103 deixa deadLetter = [] e :497-500 imprime 'Nenhum chunk travado. A busca está com todos os trechos indexados.'; :239-243 imprime 'Nenhum Help Center criado.'. Checei se a UI permite o cenário: a rota /knowledge-management (App.tsx:436-443) está só dentro de SafePage, sem guarda de papel — qualquer autenticado abre.

### Falha ao ler as bases vira "Vacuo de Informacao Detectado" (nao ha isError)

`src/pages/KnowledgePage.tsx:79`

**Defeito.** O useQuery de `knowledge_bases` desestrutura so `data`, `isLoading` e `refetch` (linhas 79-86); `isError` nunca e lido. Como `listKnowledgeBases` faz `if (error) throw error` (src/services/knowledgeService.ts:127), qualquer falha de RLS ou de rede deixa `kbsResult` undefined, `knowledgeBases = []` (linha 87) e a tela cai no ramo `filtered.length === 0`, que afirma que a infraestrutura nao tem bases. Nao ha onError global de queries no QueryClient (src/App.tsx:169-187 so trata `mutations.onError`), entao nem toast aparece.

**O que o usuário vê.** Com policy de RLS bloqueando `knowledge_bases` (ou a API fora do ar), o dono ve "Vacuo de Informacao Detectado / Sua infraestrutura RAG ainda nao possui bases de dados ativas" e o botao de criar. Ele acha que perdeu as bases ou que nunca criou nenhuma, e pode criar uma duplicada, em vez de ver "falha ao carregar".

**Evidência.** src/pages/KnowledgePage.tsx:79-87 — `const { data: kbsResult, isLoading, refetch } = useQuery({ queryKey: ['knowledge_bases'], queryFn: () => listKnowledgeBases() }); const knowledgeBases = kbsResult?.data ?? [];` | src/pages/KnowledgePage.tsx:340-351 — `: filtered.length === 0 ? (... "Vacuo de Informacao Detectado" ... "Sua infraestrutura RAG ainda nao possui bases de dados ativas.")` | src/services/knowledgeService.ts:127 — `if (error) throw error;` | src/App.tsx:181-186 — onError existe so para mutations.

**Correção.** Pegar `isError`/`error` no useQuery da linha 79 e, antes do ramo de vazio (linha 340), renderizar um estado de erro com a mensagem e um botao que chame `refetch()`.

**Refutador.** KnowledgePage.tsx:79-86 desestrutura apenas `data: kbsResult, isLoading, refetch` — `isError` nao aparece em nenhum lugar do arquivo; :87 `const knowledgeBases = kbsResult?.data ?? []`. Diferente de getChunkEmbeddingStats, aqui o service REALMENTE lanca: knowledgeService.ts:127 `if (error) throw error;` dentro de listKnowledgeBases, entao RLS/rede => isError => data undefined => [] => ramo :340 `filtered.length === 0` com o texto "Vacuo de Informacao Detectado / Sua infraestrutura RAG ainda nao possui bases de dados ativas" (:346-351). App.tsx:170-188: o QueryClient so tem `mutations.onError` (:181-186); nao ha onError de queries, logo nem toast. Nenhum QueryErrorState nem guard noutro ponto do arquivo (grep no arquivo inteiro). Nao achei registro deste item em docs/ (grep por "Vacuo de Informa" em docs/ e ESTADO-ATUAL.md = vazio).

### Salvar o DPO na Governanca LGPD apaga nome e e-mail ja gravados

`src/pages/LGPDGovernancePage.tsx:207`

**Defeito.** src/pages/LGPDGovernancePage.tsx:203 cria `dpo` sempre vazio e nenhum efeito o preenche com `settings.data`; os valores gravados aparecem apenas como placeholder (linhas 575, 584, 593). O mutation (linhas 205-218) manda os tres campos sempre, convertendo vazio em null (`dpo_name: dpo.name.trim() || null`), e ainda forca `notify_anpd_on_breach: true`. O servico grava exatamente isso (src/services/lgpdGovernanceService.ts:302-310, upsert com onConflict workspace_id).

**O que o usuário vê.** Workspace ja tem DPO cadastrado (nome, e-mail, telefone). O admin abre a aba Configuracoes, ve os dados em cinza de placeholder, digita so o telefone novo e clica em Salvar: o banco passa a ter dpo_name = null e dpo_email = null, e `notify_anpd_on_breach` vira true mesmo se estava false. A tela responde 'Configuracoes de LGPD salvas'. O contato do encarregado — obrigatorio no Art. 41 — some sem aviso.

**Evidência.** src/pages/LGPDGovernancePage.tsx:203 `const [dpo, setDpo] = useState({ name: '', email: '', phone: '' });` · :207-212 `saveLgpdSettings(workspaceId as string, { dpo_name: dpo.name.trim() || null, dpo_email: dpo.email.trim() || null, dpo_phone: dpo.phone.trim() || null, notify_anpd_on_breach: true })` · :575 `placeholder={settings.data?.dpo_name ?? 'Nome do DPO'}` · src/services/lgpdGovernanceService.ts:306-308 `.from('lgpd_settings').upsert({ workspace_id: workspaceId, ...patch }, { onConflict: 'workspace_id' })`

**Correção.** Hidratar `dpo` a partir de `settings.data` quando ela chega (useEffect com dependencia em settings.data) e montar o patch so com os campos realmente preenchidos/alterados; remover o `notify_anpd_on_breach: true` fixo do payload.

**Refutador.** Conferi os dois lados. src/pages/LGPDGovernancePage.tsx:203 `const [dpo, setDpo] = useState({ name: '', email: '', phone: '' })` e `grep -n useEffect` no arquivo = 0 ocorrencias, logo nada hidrata o estado. Os tres Inputs sao controlados por esse estado (:573, :582, :591) e o valor gravado aparece so como placeholder (:575, :584, :593). O mutation :207-212 manda sempre os tres campos com `|| null` mais `notify_anpd_on_breach: true` fixo, e saveLgpdSettings faz `.upsert({ workspace_id, ...patch }, { onConflict: 'workspace_id' })` (src/services/lgpdGovernanceService.ts:306-308) — upsert por conflito atualiza as colunas enviadas, entao null sobrescreve. Confirmei no banco real (qdlnzopxrlsoljcrcmzv) que as colunas dpo_name/dpo_email/dpo_phone e notify_anpd_on_breach existem em lgpd_settings e sao nullable, ou seja o UPDATE passa sem erro e o toast de sucesso (:214) e verdadeiro para a gravacao e falso para o efeito. Nao achei isso documentado (grep DPO em docs/auditoria-design, docs/auditoria-2026-12-14 e ESTADO-ATUAL.md so devolve 'dataset DPO' de HuggingFace, outro assunto).

### Revogação de API Key que falha é registrada como sucesso na auditoria

`src/pages/SecurityPage.tsx:90`

**Defeito.** `handleRevoke` (SecurityPage.tsx:90-98) captura o erro de `revokeApiKey` e só mostra um toast; a promise resolve normalmente. O `DangerousActionDialog` chamador (passado em SecurityPage.tsx:229-231) interpreta resolve como sucesso: grava `logAudit({... status: 'success'})` e mostra `toast.success('Anular Acesso da Chave concluída')` (DangerousActionDialog.tsx:148-164). A chave continua com `is_active = true` e a trilha de auditoria afirma que foi revogada.

**O que o usuário vê.** Admin revoga uma chave vazada, digita o motivo e a senha. O UPDATE em `api_keys` falha (RLS, rede, timeout). A tela mostra 'Falha ao revogar' E 'Anular Acesso da Chave concluída' ao mesmo tempo; o Audit Trail registra a revogação como concluída. A chave segue autenticando chamadas.

**Evidência.** SecurityPage.tsx:90-98 `try { await revokeApiKey(id); ... } catch { toast.error('Falha ao revogar'); }` (engole e resolve) · SecurityPage.tsx:229-231 `onConfirm={async () => { await handleRevoke(k.id); }}` · DangerousActionDialog.tsx:148-164 `await onConfirm(...); await logAudit({..., status: 'success'}); toast.success(`${title} concluída`)` · securityService.ts:84-90 `revokeApiKey` dá `throw error` em falha.

**Correção.** Em `handleRevoke`, re-lançar o erro depois do toast (`catch (e) { toast.error('Falha ao revogar'); throw e; }`) — ou remover o try/catch e deixar o `DangerousActionDialog` tratar, que já faz toast de erro e `status: 'failed'`.

**Refutador.** Conferi os dois lados. src/pages/SecurityPage.tsx:90-98 `try { await revokeApiKey(id); await loadKeys(); toast.success(...) } catch { toast.error('Falha ao revogar'); }` — sem rethrow, a promise resolve. src/pages/SecurityPage.tsx:229-231 `onConfirm={async () => { await handleRevoke(k.id); }}`. src/components/rbac/DangerousActionDialog.tsx:150-164: `await onConfirm(...)` e, no caminho feliz, `logAudit({..., status: 'success'})` + `toast.success(`${title} concluída`)`; o `status: 'failed'` do catch (:168-179) nunca é alcançado. src/services/securityService.ts:84-90 `revokeApiKey` faz `throw error`. Rebaixei de critico para alto por um motivo medido, não de código: `select ... from public.api_keys` devolve 0 linhas hoje, então o botão de revogar não existe em nenhuma tela agora — o caminho é alcançável (criar chave pela própria tela e revogar), mas o registro falso de auditoria é latente, não corrente.

### Nome da organização é salvo como preferência do próprio usuário, nunca no workspace

`src/pages/SettingsPage.tsx:113`

**Defeito.** O bloco se chama 'Identidade do Workspace' e `handleSaveGeneral` (SettingsPage.tsx:113-123) grava `{orgName, locale, timezone}` em `user_filter_preferences`, escopo `workspace_general`, filtrado por `user_id` (userFilterPreferencesService.ts:41-56). A tabela `workspaces` nunca é escrita — não existe `updateWorkspace` em `settingsService.ts` (só `getWorkspace`, linha 115). E `workspace_general` não tem nenhum outro leitor no código: `locale` e `timezone` não são aplicados em lugar nenhum.

**O que o usuário vê.** O dono renomeia a organização para 'Promo Brindes', clica em 'Aplicar Configurações' e recebe 'Configuracoes aplicadas'. Qualquer outro membro — e toda tela que lê `workspaces.name` — continua vendo o nome antigo. Trocar 'Idioma Regional' para English (US) ou o fuso para New York não muda nada em nenhuma tela.

**Evidência.** SettingsPage.tsx:116 `const ok = await saveUserFilters('workspace_general', { orgName, locale, timezone });` + :117 `toast.success('Configuracoes aplicadas')` · userFilterPreferencesService.ts:41-56 upsert com `user_id` e `scope` · `grep -rn "workspace_general" src/` devolve só a definição do tipo e as duas linhas de SettingsPage (98 e 116) — nenhum consumidor · settingsService.ts: funções exportadas vão de `listMaskedSecrets` a `deleteEnvironment`, sem nenhuma que escreva em `workspaces`.

**Correção.** Criar `updateWorkspace(workspaceId, { name })` em `settingsService.ts` e chamá-la em `handleSaveGeneral`, mantendo locale/timezone na preferência do usuário apenas se houver quem os leia; caso contrário, remover os dois seletores ou ligá-los ao formatador de datas/números.

**Refutador.** Confirmado nos três pontos. src/pages/SettingsPage.tsx:113-123 grava com `saveUserFilters('workspace_general', { orgName, locale, timezone })` (:116) e avisa `toast.success('Configuracoes aplicadas')` (:117), sob o título «Identidade do Workspace» (:218-220). src/services/userFilterPreferencesService.ts:44-50 é um upsert em `user_filter_preferences` com `{ user_id: userId, scope, filters }` e `onConflict: 'user_id,scope'` — escopo do usuário, não do workspace. Nenhuma escrita em `workspaces`: os exports de src/services/settingsService.ts são listMaskedSecrets (:40), createWorkspaceSecret (:55), deleteWorkspaceSecret (:80), rotateWorkspaceSecret (:98), getWorkspace (:115), listEnvironments (:133), createEnvironment (:149), deleteEnvironment (:162) — só leitura em workspaces (:117). E `grep -rn workspace_general src/` devolve apenas a definição do tipo (userFilterPreferencesService.ts:15) e as duas linhas de SettingsPage (:98 e :116): nenhum consumidor de locale/timezone.

### As 4 consultas da auditoria ignoram isError: falha de rede/RLS/400 vira "você ainda não tem skills"

`src/pages/SkillbookAuditPage.tsx:135`

**Defeito.** Os quatro useQuery (linhas 73-85) só têm isLoading lido (linha 135, 404, 445, 525, 591). Nenhum `isError` em lugar nenhum da página. Todas as funções do service fazem `if (error) throw error` (skillbookAuditService.ts:67, 100, 146), então qualquer falha deixa `data` undefined, os `?? []` (linhas 87-89, 120, 578) viram lista vazia e a tela renderiza EmptyState afirmativo. É o que esconde o achado 1 e transformaria qualquer queda de RLS em "não há nada aqui".

**O que o usuário vê.** RLS de agent_skills nega leitura (ou a rede cai): a tela diz "Sem skills aprendidas no período — Amplie o filtro ou aguarde os agentes gerarem padrões", "Confiança média 0%", "Execuções acumuladas 0" e "Custo total $0.00". O dono conclui que os agentes não aprenderam nada; na verdade a leitura falhou e ninguém avisou.

**Evidência.** src/pages/SkillbookAuditPage.tsx:135 `const isLoading = learnedQuery.isLoading || installedQuery.isLoading || impactQuery.isLoading;` (nenhum isError) · :447-452 `) : learned.length === 0 ? (<EmptyState title="Sem skills aprendidas no período" ...` · src/services/skillbookAuditService.ts:67 `if (error) throw error;`

**Correção.** Ler `isError`/`error` dos 4 queries e, quando houver erro, renderizar bloco de erro com a mensagem (como KnowledgeManagementPage.tsx:461-470 já faz para embHealthError) em vez do EmptyState, e trocar o valor dos KPIs por "—".

**Refutador.** Li SkillbookAuditPage.tsx inteira: os 4 useQuery estão em :73-85 e a única leitura de estado é isLoading (:135, :404, :445, :525, :591); `isError`/`error` não aparecem em nenhuma linha do arquivo. Os `?? []` em :87-89, :120 e :578 transformam data undefined em lista vazia, caindo nos EmptyState afirmativos de :407-411, :448-452 e :594-598. Service lança: skillbookAuditService.ts:67, :100, :146. Checei também os tratamentos 'noutro ponto' que poderiam derrubar o achado: o QueryClient (App.tsx:169-188) só define staleTime/retry/refetchOnWindowFocus e um onError para MUTATIONS — não há throwOnError nem handler global de query; a rota /skills/audit não tem QueryErrorState. Nada captura o erro.

### Falha ao listar membros vira 'Nenhum membro — convide membros'

`src/pages/TeamPage.tsx:44`

**Defeito.** O `useQuery` de `workspace_members` (TeamPage.tsx:44-54) só desestrutura `data`, `isLoading` e `refetch`; `isError` é ignorado. Tanto `getWorkspaceId` (agentService: `if (workspaces.length === 0) throw new Error('Workspace not found')`) quanto `listMembers` (teamsService.ts:35 `if (error) throw error`) lançam. Com a query em erro, `members = []` e `isLoading = false` → cai no estado vazio.

**O que o usuário vê.** A RLS de `workspace_members_safe` nega a leitura, ou o usuário ainda não tem workspace resolvido. A tela de Equipe diz 'Nenhum membro / Convide membros para colaborar no workspace' — com 12 membros existentes no banco hoje. O dono conclui que o workspace está vazio.

**Evidência.** TeamPage.tsx:44-54 `const { data: members = [], isLoading, refetch } = useQuery({ queryKey: ['workspace_members'], queryFn: async () => { const wsId = await getWorkspaceId(); return listMembersForTeam(wsId); } })` — sem `isError` · TeamPage.tsx:152-159 estado vazio · teamsService.ts:30-37 `if (error) throw error` · Consulta ao banco oficial: `select count(*) from public.workspace_members` = 12.

**Correção.** Pegar `isError`/`error` do `useQuery` e, quando houver erro, renderizar um bloco de falha com botão de recarregar antes do teste `members.length === 0`.

**Refutador.** Conferido ponta a ponta. src/pages/TeamPage.tsx:44-54 desestrutura só `data`, `isLoading`, `refetch` — `isError` não aparece em nenhum ponto do arquivo (284 linhas lidas na íntegra). Ambos os lados lançam: src/lib/agentService.ts:76 `if (workspaces.length === 0) throw new Error('Workspace not found')` e src/services/teamsService.ts:30-37 `if (error) throw error`. Em erro o TanStack deixa `data` indefinido (default `[]`) e `isLoading` falso, caindo em src/pages/TeamPage.tsx:152-159 «Nenhum membro / Convide membros para colaborar no workspace». Não há rede de proteção: src/App.tsx:169-187 só define `onError` para mutations, nada para queries, e o `retry` (:174-178) apenas adia o mesmo desfecho. Dado real confirmado: `select count(*) from public.workspace_members` = 12.

### Nota de risco do assessment ignora o score Operacional

`src/pages/VendorsPage.tsx:864`

**Defeito.** A tela coleta tres notas (Seguranca, Compliance, Operacional - VendorsPage.tsx:819-821) e exibe 'Risco {a.risk_score}' ao lado das tres (:864, :867-877). risk_score e coluna GERADA que usa apenas duas delas. O valor de Operacional e gravado (vendorRiskService.ts:167-174) e mostrado, mas nao entra em conta nenhuma.

**O que o usuário vê.** Admin avalia um fornecedor com Seguranca 5, Compliance 5 e Operacional 1 (pior nota). O card mostra 'Operacional: 1/5' e, ao lado, badge verde 'Risco 1'. Arrastar Operacional de 1 para 5 nao muda o numero de risco em caso algum: a decisao de TPRM sai de uma nota que ignora um terco do que foi preenchido.

**Evidência.** src/pages/VendorsPage.tsx:821 `<ScoreInput label="Operacional" value={op} onChange={setOp} />`; :864 `Risco {a.risk_score}`; :875 `Operacional: <strong>{a.operational_score}/5</strong>`. supabase/migrations/20260418140149_8c99b7b5-9e49-4a90-ac85-77c1f5136dbb.sql:45-47 `risk_score INTEGER GENERATED ALWAYS AS ((6 - security_score) * (6 - compliance_score)) STORED`.

**Correção.** Fechar o contrato de um lado so: ou a coluna gerada passa a multiplicar tambem (6 - operational_score) (migration + rever as faixas do badge em VendorsPage.tsx:857-861), ou a tela deixa de apresentar Operacional junto do risco e o rotula como nota informativa.

**Refutador.** Conferi os dois lados. src/pages/VendorsPage.tsx:821 `<ScoreInput label="Operacional" value={op} onChange={setOp} />`, :864 `Risco {a.risk_score}`, :875 `Operacional: <strong>{a.operational_score}/5</strong>` — os tres no mesmo card. Coluna gerada em supabase/migrations/20260418140149_8c99b7b5-9e49-4a90-ac85-77c1f5136dbb.sql:45-47 `risk_score INTEGER GENERATED ALWAYS AS ((6 - security_score) * (6 - compliance_score)) STORED`, e as duas migrations de alinhamento repetem a mesma formula (20261126220000:1760 e 20261126234500:2800). Medi em producao: `pg_get_expr` da attrdef de vendor_assessments.risk_score devolve `((6 - security_score) * (6 - compliance_score))`, attgenerated='s'. Operacional tambem nao entra no intervalo de review: handle_vendor_assessment usa vendors.criticality (migration :154-159). Logo Seg 5 / Comp 5 / Op 1 => risk_score 1 => badge verde pelo limiar de :857-861. Correcao de forma: sao botoes, nao slider ('arrastar' nao se aplica); o efeito e o mesmo.

### Falha de RLS ou rede na lista de fornecedores vira 'Sem fornecedores'

`src/pages/VendorsPage.tsx:134`

**Defeito.** O useQuery de vendors desestrutura so data e isLoading (:134-138); isError nao e lido. Nao ha onError global de query no QueryClient (src/App.tsx:169-188 tem onError apenas em mutations). Com erro, data cai no default [] e o render vai direto ao EmptyState.

**O que o usuário vê.** Usuario que nao e membro do workspace, token expirado ou queda de rede abre /security/vendors e le 'Sem fornecedores - Cadastre seu primeiro fornecedor para comecar.' O inventario de terceiros existe e esta cheio; a tela afirma que esta vazio e convida a recadastrar.

**Evidência.** src/pages/VendorsPage.tsx:134 `const { data: vendors = [], isLoading } = useQuery({`; :258-263 `) : filtered.length === 0 ? (<EmptyState icon={Building2} title="Sem fornecedores" description="Cadastre seu primeiro fornecedor para comecar." />`. src/App.tsx:181-186 (onError so em mutations).

**Correção.** Ler isError/error no useQuery e, quando verdadeiro, renderizar estado de erro com a mensagem e botao de retry em vez do EmptyState.

**Refutador.** Confirmado nos tres pontos. src/pages/VendorsPage.tsx:134 `const { data: vendors = [], isLoading } = useQuery({` — isError nunca e lido no arquivo inteiro (li as 1088 linhas). listVendors da throw no erro (vendorRiskService.ts:89 `if (error) throw error;`), entao data fica no default []. src/App.tsx:169-188: o QueryClient tem retry e staleTime em `queries`, mas onError existe so em `mutations` (:181-186) — nao ha handler global de erro de query, e throwOnError nao esta ligado, entao o ErrorBoundary de SafePage (:191-197) nao captura. Render: :256 `{isLoading ? (` -> :258-263 EmptyState 'Sem fornecedores / Cadastre seu primeiro fornecedor para comecar.' Nao existe QueryErrorState nesta pagina.

### Excluir playbook mostra "Excluído" mesmo quando o RLS bloqueia e o item continua na lista

`src/services/incidentService.ts:96`

**Defeito.** `deletePlaybook` (src/services/incidentService.ts:95-98) faz `.delete().eq('id', id)` sem `.select()`. A policy só permite DELETE para admin (supabase/migrations/20260418112552_1cc3f43e-2045-4bcb-ab32-aeb8665f2e89.sql:40-42 "Admins delete playbooks"), e a rota /observability/playbooks não tem guard de papel (src/App.tsx:1257-1264, só `SafePage`). Para um membro não-admin o DELETE casa 0 linhas: PostgREST devolve 204 e `error` nulo, então `if (error) throw error` não dispara e a página executa `toast.success('Excluído')` (src/pages/IncidentPlaybooksPage.tsx:181).

**O que o usuário vê.** Membro (não-admin) do workspace abre /observability/playbooks, clica na lixeira de um playbook, confirma. Aparece o toast verde "Excluído". O refresh recarrega e o playbook continua exatamente lá. Ele repete, confirma de novo, mesmo resultado — sem nenhuma mensagem dizendo que falta permissão.

**Evidência.** src/services/incidentService.ts:95-98 → `const { error } = await supabaseExternal.from('incident_playbooks').delete().eq('id', id); if (error) throw error;` (sem `.select()`, nenhuma checagem de linhas afetadas). Lado do banco: supabase/migrations/20260418112552_...sql:40-42 → `CREATE POLICY "Admins delete playbooks" ON public.incident_playbooks FOR DELETE USING (public.is_workspace_admin(auth.uid(), workspace_id));`. Tela: src/pages/IncidentPlaybooksPage.tsx:177-186 → `await deletePlaybook(id); toast.success('Excluído');`.

**Correção.** Em `deletePlaybook`, trocar por `.delete().eq('id', id).select('id')` e lançar erro quando `data?.length` for 0 (ex.: `throw new Error('Sem permissão para excluir este playbook')`), para o catch da página exibir o toast de falha.

**Refutador.** Conferi os dois lados. src/services/incidentService.ts:95-98 é exatamente `const { error } = await supabaseExternal.from('incident_playbooks').delete().eq('id', id); if (error) throw error;` — sem `.select()` e sem checar linhas afetadas. A policy citada existe na linha certa: supabase/migrations/20260418112552_1cc3f43e-2045-4bcb-ab32-aeb8665f2e89.sql:40-42 `CREATE POLICY "Admins delete playbooks" ... FOR DELETE USING (public.is_workspace_admin(auth.uid(), workspace_id))`, e SELECT é liberado a qualquer membro (:28-30), então o não-admin VÊ o playbook e o botão. O papel existe de fato: is_workspace_admin exige owner_id ou role IN ('owner','admin') (20260905120000_rls_complete_reconciliation.sql:54-61), logo há membro comum. A rota não tem guard de papel: src/App.tsx:1257-1263 só `<SafePage>`, que é ErrorBoundary+Suspense (src/App.tsx:191-197) e não filtra papel. O botão de lixeira é renderizado sem condição (src/pages/IncidentPlaybooksPage.tsx:373-375) e a página faz `await deletePlaybook(id); toast.success('Excluído');` (:180-181). RLS aplica como o usuário logado: syncExternalAuth injeta o JWT no cliente (src/integrations/supabase/externalClient.ts:52-60). Corrijo só a gravidade: é toast falso de sucesso com o item intacto, não perda nem corrupção de dado — alto, não crítico.

### Toggle de playbook falha em silêncio para membro não-admin: o Switch volta sozinho sem mensagem

`src/services/incidentService.ts:91`

**Defeito.** `togglePlaybook` (src/services/incidentService.ts:90-93) faz `.update({ enabled }).eq('id', id)` sem `.select()`. A policy de UPDATE é só para admin (migration ...112552:36-38). Para não-admin o update casa 0 linhas, `error` vem nulo, nenhum toast é mostrado, e o `refresh()` seguinte (src/pages/IncidentPlaybooksPage.tsx:160) repinta o Switch no estado antigo.

**O que o usuário vê.** Membro não-admin desliga o Switch de um playbook que está disparando ação indevida. O Switch anda, pisca e volta para "ligado" alguns instantes depois, sem nenhum aviso. Ele conclui que desligou e o playbook continua armado.

**Evidência.** src/services/incidentService.ts:90-93 → `const { error } = await supabaseExternal.from('incident_playbooks').update({ enabled }).eq('id', id); if (error) throw error;`. Banco: supabase/migrations/20260418112552_...sql:36-38 → `CREATE POLICY "Admins update playbooks" ... FOR UPDATE USING (public.is_workspace_admin(auth.uid(), workspace_id));`. Tela: src/pages/IncidentPlaybooksPage.tsx:157-164 (`handleToggle` sem toast de sucesso e sem verificação de efeito) e 365-368 (`<Switch checked={pb.enabled} onCheckedChange={...} />`).

**Correção.** `.update({ enabled }).eq('id', id).select('id')` e lançar erro quando nenhuma linha voltar; a página já tem catch com `toast.error('Falha', ...)`.

**Refutador.** src/services/incidentService.ts:90-93 é `update({ enabled }).eq('id', id)` sem `.select()`; policy de UPDATE restrita a admin em supabase/migrations/20260418112552_...sql:36-38. Com 0 linhas casadas o PostgREST responde 204 sem `error`, então o `if (error) throw error` não dispara. A página confirma o resto: handleToggle (src/pages/IncidentPlaybooksPage.tsx:157-164) não emite toast de sucesso nem verifica efeito, só chama `refresh()`; o Switch é controlado por `checked={pb.enabled}` (:365-368) e `refresh` (:105-110) refaz `listPlaybooks`, repintando o estado antigo. Nada no arquivo trata esse caso (sem QueryErrorState; não há useQuery aqui — estado é useState/useEffect).

### Falha de leitura vira "não há memórias" e saúde 0% apresentada como medição

`src/services/knowledgeDecayService.ts:92`

**Defeito.** `detectKnowledgeDecay` devolve o objeto `empty` (zeros) tanto no erro do Supabase (knowledgeDecayService.ts:92-95) quanto no catch (:129-134). A página não tem nenhum tratamento de `isError` — só `isLoading` (KnowledgeDecayPage.tsx:228) — então erro de RLS, rede ou tabela inexistente chega indistinguível de "zero memórias".

**O que o usuário vê.** Usuário sem policy de SELECT em `agent_memories` (ou com a rede caindo) abre /knowledge-decay. Os 4 KPIs mostram 0, o card "Saúde geral do conhecimento" exibe "0 item(s) escaneados • 0% saudável" com a barra zerada, e a lista mostra o alerta "Ainda não há memórias registradas para análise de decaimento". Ele conclui que não há conhecimento cadastrado, quando na verdade a consulta falhou. Nada na tela indica erro.

**Evidência.** Service — src/services/knowledgeDecayService.ts:92-95: `if (memErr) { logger.error('detectKnowledgeDecay memories failed', { error: memErr.message }); return empty; }`. Página — src/pages/KnowledgeDecayPage.tsx:72-76: `useQuery({ queryKey: ["knowledge-decay", limit], queryFn: () => detectKnowledgeDecay(limit), staleTime: 60_000 })` (nenhum uso de `decayQuery.isError` em todo o arquivo); :239-241: `{total === 0 ? "Ainda não há memórias registradas para análise de decaimento." : ...}`.

**Correção.** Em `detectKnowledgeDecay`, trocar os dois `return empty` por `throw new Error(memErr.message)` / rethrow, e na página ramificar `decayQuery.isError` antes do ramo de vazio, exibindo um Alert destrutivo com `decayQuery.error.message` e botão de tentar de novo.

**Refutador.** Confirmei lendo os dois lados inteiros. knowledgeDecayService.ts:92-95 `if (memErr) { logger.error(...); return empty; }` e :129-134 `catch { ... return empty; }` — o erro nunca sobe. KnowledgeDecayPage.tsx:72-76 usa useQuery sem `isError`/`error`; varri o arquivo todo (308 linhas): as únicas flags usadas são `isLoading` (:228) e `isFetching` (:201,:204). Como o service engole o erro, nem ErrorBoundary nem retry do QueryClient chegam a ver falha: a query resolve com sucesso e `report.total_scanned=0`, então :239-241 mostra "Ainda não há memórias registradas..." e :162 "0 item(s) escaneados • 0% saudável" com Progress zerado (:166). Rota existe e é navegável: App.tsx:566-569 e AppSidebar.tsx:182. Não achei isso documentado em docs/ (as pendências registradas do decay são outras: edge descartada e DELETE). Rebaixo de crítico para alto: é medição falsa, não perda de dado.

### Recorte dos 200 mais antigos rotulado como "do total" e "Saúde geral do conhecimento"

`src/services/knowledgeDecayService.ts:89`

**Defeito.** A consulta ordena por `created_at` ascendente e aplica `.limit(limit)` (knowledgeDecayService.ts:89-90), ou seja, lê só as N memórias MAIS ANTIGAS. `total_scanned` é o tamanho desse recorte (:122) e a página o apresenta como denominador de porcentagem "do total" (:147) e como base do indicador "Saúde geral do conhecimento" (:157-166), sem nenhum aviso de que é amostra enviesada.

**O que o usuário vê.** Base com 5.000 memórias, a maioria criada nas últimas semanas. A tela lê as 200 mais antigas, quase todas em nível Arquivar/Atualizar, e anuncia "200 item(s) escaneados • 12% saudável" num card chamado "Saúde geral do conhecimento", além de "68,0% do total" no KPI Arquivar. O dono decide limpar a base inteira a partir de um número que mede só o pior recorte.

**Evidência.** Service — src/services/knowledgeDecayService.ts:88-90: `.select('id, content, source, created_at, relevance_score, memory_type').order('created_at', { ascending: true }).limit(limit)`; :122 `total_scanned: items.length`. Página — src/pages/KnowledgeDecayPage.tsx:121-122: `const total = report?.total_scanned ?? 0; const healthy = total === 0 ? 0 : Math.round(((totals.fresh + totals.review) / total) * 100);`; :147 `${((value / total) * 100).toFixed(1)}% do total`; :157 `<CardTitle>Saúde geral do conhecimento</CardTitle>`.

**Correção.** Trazer o total real com `count: 'exact', head: true` numa segunda consulta, expor `total_in_db` no DecayReport e, na página, rotular o card como "amostra: N mais antigos de M" em vez de "do total"/"Saúde geral".

**Refutador.** Confirmado nos dois lados. knowledgeDecayService.ts:86-90 `.select(...).order('created_at', { ascending: true }).limit(limit)` — lê só as N mais antigas; :122 `total_scanned: items.length` é o tamanho do recorte, não do banco (nenhum `count: 'exact'` no arquivo). Na página, :121-122 derivam `total`/`healthy` desse número, :147 imprime `${((value / total) * 100).toFixed(1)}% do total` e :157 o card se chama "Saúde geral do conhecimento" com Progress em :166. O Select de limite (:186-196) rotula "200 itens", o que indica recorte, mas em nenhum ponto a tela diz que são os MAIS ANTIGOS nem que o denominador é amostra — "do total" e "Saúde geral" seguem falsos.

### Taxa de erro por agente sai pela metade: 20% real é exibido como 10,0% e o badge "erros altos" nunca dispara

`src/services/skillbookAuditService.ts:188`

**Defeito.** No laço de agregação, `target.totalExecutions += requests` (linha 178) acontece ANTES do cálculo da média móvel, e o cálculo (linha 188) usa `target.totalExecutions` já atualizado como se fosse o total anterior, e ainda soma `+ requests` de novo no denominador: `(errorRate * totalExecutions + errors) / (totalExecutions + requests)`. O peso antigo e o denominador ficam inflados — o resultado é sempre menor que a taxa real.

**O que o usuário vê.** Agente com uma linha em agent_usage (requests=100, error_count=20, taxa real 20%): a tela mostra "Taxa de erro 10,0%" no CSV e, como o badge é `row.errorRate > 0.1` (SkillbookAuditPage.tsx:607), o alerta "erros altos" NÃO aparece — exatamente no limiar. Com duas linhas de 50/100 a tela mostra 33,3% onde o real é 50%. O dono lê metade do problema e não recebe o alerta.

**Evidência.** src/services/skillbookAuditService.ts:178 `target.totalExecutions += requests;` e :188 `target.errorRate = (target.errorRate * target.totalExecutions + errors) / (target.totalExecutions + requests);` | consumo em src/pages/SkillbookAuditPage.tsx:607 `{row.errorRate > 0.1 && (<Badge variant="destructive">... erros altos` e :202 `taxa_erro_pct: Math.round(row.errorRate * 100)` | reproduzido: 1 linha 100 req/20 err → 10.0%; 2 linhas 100/50 → 33.3% vs 50% real

**Correção.** Acumular `totalErrors` junto com `totalExecutions` no laço e calcular `errorRate = totalErrors / totalExecutions` uma vez no fim (mesmo padrão já usado para latencyAccum nas linhas 194-197).

**Refutador.** skillbookAuditService.ts:178 `target.totalExecutions += requests;` vem antes de :188 `target.errorRate = (target.errorRate * target.totalExecutions + errors) / (target.totalExecutions + requests);` — o total já atualizado é usado como peso antigo E o denominador soma requests de novo. Rodei o laço isolado em node com o mesmo código: 1 linha (100 req / 20 err) → 10.0% contra 20% real; 2 linhas (50/25 cada) → 33.3% contra 50% real. Consumo confirmado em SkillbookAuditPage.tsx:607 `{row.errorRate > 0.1 && (<Badge variant="destructive">` (10.0% não passa do limiar: 0.1 > 0.1 é falso) e :202 `taxa_erro_pct: Math.round(row.errorRate * 100)` no CSV. O padrão correto já existe no mesmo arquivo para latência (:171-197).

## P2 — médio

### Painel "Relações semânticas" fica em "Carregando…" para sempre quando o workspace não resolve

`src/components/knowledge/SemanticRelationsPanel.tsx:97`

**Defeito.** O painel usa `carregando={!workspaceId || relacoes.isLoading}` (`SemanticRelationsPanel.tsx:97`) e só passa o erro da query de relações (`erro={error}`, :98), que por sua vez está desabilitada enquanto não houver workspace (`enabled: Boolean(workspaceId)`, :33). `useWorkspaceId` chama `getWorkspaceId()`, que **lança** quando o usuário não tem workspace (`src/lib/agentService.ts:76 throw new Error('Workspace not found')`); nesse caso `data` fica `undefined` definitivamente e `!workspaceId` nunca vira false. O erro de `useWorkspaceId` não é lido em lugar nenhum do painel.

**O que o usuário vê.** Usuário recém-criado sem workspace, ou falha de rede/RLS na leitura de `workspaces`: o bloco "Relações semânticas" no topo de /knowledge-graph mostra o spinner "Carregando…" indefinidamente (depois das retentativas padrão do React Query), sem nunca dizer o que houve, enquanto o resto da página carrega normalmente pela edge function.

**Evidência.** src/components/knowledge/SemanticRelationsPanel.tsx:27 `const { data: workspaceId } = useWorkspaceId();`, :33 `enabled: Boolean(workspaceId),`, :97 `carregando={!workspaceId || relacoes.isLoading}`, :98 `erro={error}` (apenas de `relacoes`). Outro lado: src/lib/agentService.ts:72-76 `export async function getWorkspaceId(): Promise<string> { ... if (workspaces.length === 0) throw new Error('Workspace not found');` e src/hooks/use-data.ts:42-48 (`useQuery` sem tratamento de erro). Efeito: src/components/shared/EstadoObjetoBanco.tsx:42-48 `if (carregando) { return (<div ...><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>); }` — o ramo de erro (:50) só é alcançado se `carregando` for false.

**Correção.** Em SemanticRelationsPanel.tsx trocar `const { data: workspaceId } = useWorkspaceId();` por `const ws = useWorkspaceId();` e usar `carregando={ws.isLoading || relacoes.isLoading}` e `erro={ws.error ?? error}` (mantendo `workspaceId = ws.data`).

**Refutador.** Conferi a cadeia inteira. SemanticRelationsPanel.tsx:27 `const { data: workspaceId } = useWorkspaceId();` descarta isLoading/error; :97 `carregando={!workspaceId || relacoes.isLoading}`; :98 `erro={error}` vem só de `relacoes` (:54), que está desabilitada sem workspace (:33 `enabled: Boolean(workspaceId)`). EstadoObjetoBanco.tsx:42-48 retorna o spinner "Carregando…" e só chega no ramo de erro (:50) se `carregando` for false — logo, com `data` indefinido para sempre o spinner nunca sai. O lado de lá: src/hooks/use-data.ts useWorkspaceId é `useQuery({ queryKey: ['workspace_id'], queryFn: () => getWorkspaceId(), staleTime: Infinity })` sem tratamento de erro, e agentService.ts:76 `if (workspaces.length === 0) throw new Error('Workspace not found')`, além de :54 `if (error) throw error` em listUserWorkspaces (falha de rede/RLS ao ler workspace_members cai no mesmo caminho). Verifiquei que não há rede de segurança: App.tsx:169-188 define `retry` (2 tentativas) e onError APENAS para mutations — queries não têm onError global nem useErrorBoundary, então nenhum toast e nenhum ErrorBoundary pega isso, e /knowledge-graph (App.tsx:1171) não tem guarda que exija workspace antes de renderizar.

### Erro de login nao e anunciado: o <p> tem id, mas nenhum campo aponta para ele

`src/pages/AuthPage.tsx:245`

**Defeito.** src/pages/AuthPage.tsx:244-248 — a mensagem de erro de e-mail e renderizada com `id="email-error"`, mas o Input (linhas 230-242) nao tem `aria-describedby` nem `aria-invalid`; o id fica orfao. O erro de senha (linhas 281-283) nem id tem. O form e `noValidate` (linha 221), entao nao existe nem a validacao nativa do navegador para anunciar a falha.

**O que o usuário vê.** Usuario de leitor de tela preenche o formulario, envia com e-mail invalido: o foco continua no botao, nada e falado e o unico sinal e a borda vermelha e o texto em vermelho na tela. Ele conclui que o botao nao funcionou e repete o envio.

**Evidência.** src/pages/AuthPage.tsx:230-242 `<Input id="auth-email" type="email" ... className={`pl-10 h-12 bg-secondary/30 ${errors.email ? 'border-destructive' : ''}`} required autoComplete="email" />` (sem aria-describedby/aria-invalid) · :244-248 `{errors.email && (<p id="email-error" className="text-meta text-destructive">{errors.email}</p>)}` · :281-283 `{errors.password && (<p className="text-meta text-destructive">{errors.password}</p>)}`

**Correção.** Adicionar `aria-invalid={!!errors.email}` e `aria-describedby={errors.email ? 'email-error' : undefined}` ao Input de e-mail, dar `id="password-error"` ao <p> da senha e ligar igual no Input de senha.

**Refutador.** src/pages/AuthPage.tsx:230-242: o Input de e-mail tem id/type/value/placeholder/className/required/autoComplete e nenhum aria-describedby ou aria-invalid; :244-248 renderiza `<p id="email-error">` orfao; :281-283 o erro de senha nao tem id nem role; o form tem `noValidate` (:221). Verifiquei tambem que nao ha compensacao por toast: `validate()` so chama setErrors (:50-62) e handleSubmit faz `if (!validate()) return;` (:91) sem toast — os toasts do arquivo (:75,:108,:115,:126,:137) sao todos de erro de rede/servidor, nunca da validacao local. Nenhuma regiao aria-live cobre o bloco. Nao esta documentado (grep AuthPage em docs/auditoria-design/AUDITORIA.md so traz contagem de <button> e largura de tela).

### Ação "Pausar agente" criada pelo diálogo pausa TODOS os agentes ativos do workspace

`src/pages/IncidentPlaybooksPage.tsx:195`

**Defeito.** O diálogo só escolhe o `type` da ação e zera o `config` (`updateAction`, src/pages/IncidentPlaybooksPage.tsx:192-196 → `{ type, config: {} }`); não há nenhum campo na tela para `config.agent_id`. Do outro lado, a edge function sem `agent_id` troca o filtro por `.eq('status','active')` e pausa todos os agentes do workspace (supabase/functions/incident-orchestrator/index.ts:112-123).

**O que o usuário vê.** O usuário cria um playbook, escolhe a ação "Pausar agente" (não há campo para dizer qual agente) e dispara. Todos os agentes ativos do workspace vão para `status: 'paused'` de uma vez, parando a operação inteira. A tela não avisou em momento algum que a ação é "pausar todos".

**Evidência.** Tela: src/pages/IncidentPlaybooksPage.tsx:192-196 → `actions: f.actions.map((a, idx) => (idx === i ? { type, config: {} } : a))` e 275-298 (a linha de ação renderiza só o `<Select>` de tipo, nenhum input de config). Edge: supabase/functions/incident-orchestrator/index.ts:113-120 → `const agentId = action.config?.agent_id as string | undefined; ... const { data, error } = agentId ? await query.eq('id', agentId).select('id') : await query.eq('status', 'active').select('id');`.

**Correção.** Acrescentar na linha da ação um `<Select>` de agente quando `a.type === 'pause_agent'`, gravando em `config.agent_id`; enquanto não houver, rotular a opção como "Pausar TODOS os agentes ativos" em `ACTION_LABELS` (src/pages/IncidentPlaybooksPage.tsx:62) para a tela não prometer menos do que executa.

**Refutador.** Mecanismo confirmado nos dois lados: src/pages/IncidentPlaybooksPage.tsx:192-196 `updateAction` grava `{ type, config: {} }`, e a linha de ação (:275-298) renderiza só o `<Select>` de tipo mais o botão de remover — nenhum campo de config em todo o diálogo (:220-301). Edge: supabase/functions/incident-orchestrator/index.ts:112-123 — sem `action.config?.agent_id`, o filtro vira `.eq('status','active').select('id')` sobre `.eq('workspace_id', pb.workspace_id)`, pausando todos. Dois templates também entregam `pause_agent` com config vazio (src/services/incidentService.ts:186). Duas correções ao achado, que baixam a gravidade: (1) o raio de ação já está documentado como conhecido — docs/auditoria-2026-12-14/detalhe/E04.md:122, item IO-2 ('Qualquer membro, sem checar papel, executa playbook que pausa todos os agentes ativos e desliga experimentos de caos', status PARCIAL), repetido em docs/auditoria-2026-12-14/itens.csv:1472, e o próprio código comenta isso em incident-orchestrator/index.ts:30-31; (2) na prática o INSERT de playbook é admin-only (migration ...112552:32-34), então quem cria a ação é admin do workspace, não um membro qualquer.

### Criação bem-sucedida pode terminar com toast "Falha ao criar" e levar a playbook duplicado

`src/pages/IncidentPlaybooksPage.tsx:139`

**Defeito.** `await refresh()` está dentro do mesmo `try` do `createPlaybook` (src/pages/IncidentPlaybooksPage.tsx:139), e `refresh` não trata erro próprio (105-110). Se o re-fetch falhar (rede, RLS momentâneo), o catch dispara `toast.error('Falha ao criar')` — depois de o playbook já ter sido inserido e de o toast de sucesso já ter aparecido (130).

**O que o usuário vê.** O usuário cria um playbook. Vê "Playbook criado" e logo em seguida "Falha ao criar". O diálogo fechou e o formulário foi limpo, a lista não mostra o item novo. Ele cria de novo e fica com dois playbooks iguais armados no mesmo trigger.

**Evidência.** src/pages/IncidentPlaybooksPage.tsx:130-142 → `toast.success('Playbook criado'); setDialogOpen(false); setForm({...}); await refresh(); } catch (e) { toast.error('Falha ao criar', { description: String(e) }); }`; `refresh` em 105-110 não tem try/catch.

**Correção.** Tirar o `await refresh()` de dentro do try (`await refresh().catch((e) => logger.error('refresh failed', e))`), ou mover o `toast.success` para depois do refresh.

**Refutador.** src/pages/IncidentPlaybooksPage.tsx:118-142: `createPlaybook` → `toast.success('Playbook criado')` (:130) → `setDialogOpen(false)` → `setForm({...})` → `await refresh()` (:139), tudo no mesmo try, com `catch` em :140-142 disparando `toast.error('Falha ao criar')`. `refresh` (:105-110) não tem try/catch e `listPlaybooks` relança qualquer erro (src/services/incidentService.ts:68), então uma falha no re-fetch produz os dois toasts contraditórios com o playbook já inserido. Não há retry do QueryClient aqui: a página não usa react-query, é useState/useEffect.

### "Playbook em cooldown" é mostrado também quando o motivo real é playbook desabilitado

`src/pages/IncidentPlaybooksPage.tsx:169`

**Defeito.** A edge function devolve `{ skipped: true, reason: 'cooldown_or_disabled' }` (supabase/functions/incident-orchestrator/index.ts:82) e a página ignora `reason`, afirmando cooldown em qualquer caso (src/pages/IncidentPlaybooksPage.tsx:169). O tipo de retorno do service nem declara `reason` (src/services/incidentService.ts:111).

**O que o usuário vê.** O usuário desliga o Switch de um playbook e depois clica em "Disparar" para testá-lo. A tela diz "Playbook em cooldown" e ele fica esperando o cooldown passar, quando o que falta é religar o playbook.

**Evidência.** Tela: src/pages/IncidentPlaybooksPage.tsx:169 → `if (res?.skipped) toast.info('Playbook em cooldown');`. Edge: supabase/functions/incident-orchestrator/index.ts:81-85 → `if (!runId) { return new Response(JSON.stringify({ skipped: true, reason: 'cooldown_or_disabled' }), ...`. Contrato do service: src/services/incidentService.ts:111 → `Promise<{ run_id?: string; status?: string; skipped?: boolean }>` (sem `reason`).

**Correção.** Incluir `reason?: string` no retorno de `triggerPlaybookManually` e, na página, usar a informação local: `if (res?.skipped) toast.info(pb?.enabled ? 'Playbook em cooldown' : 'Playbook desabilitado — ligue o switch antes de disparar')`.

**Refutador.** Fui até o terceiro lado para checar. Edge: supabase/functions/incident-orchestrator/index.ts:81-85 devolve `{ skipped: true, reason: 'cooldown_or_disabled' }`. Banco: a RPC `create_incident_run` devolve NULL tanto por desabilitado quanto por cooldown — supabase/migrations/20260418112552_...sql:130-131 `IF NOT FOUND OR NOT v_pb.enabled THEN RETURN NULL;` e :135-137 o teste de cooldown (idem na migration de recuperação 20261126230000_recuperar_funcoes_e_triggers.sql:990-997). Tela: src/pages/IncidentPlaybooksPage.tsx:169 `if (res?.skipped) toast.info('Playbook em cooldown');` ignora `reason`, e o tipo do service nem o declara (src/services/incidentService.ts:111). Mensagem errada em cenário que a UI permite (desligar o Switch e clicar em Disparar).

### Aba Histórico diz "Nenhuma execução ainda." enquanto ainda está carregando

`src/pages/IncidentPlaybooksPage.tsx:385`

**Defeito.** A aba "playbooks" guarda o render com `loading ? ... :` (src/pages/IncidentPlaybooksPage.tsx:329), mas a aba "runs" usa só `runs.length === 0` como condição (384-390), isto é, trata comprimento zero como "vazio" durante o carregamento.

**O que o usuário vê.** O usuário entra na página e clica em "Histórico" nos primeiros segundos. Lê "Nenhuma execução ainda." e sai com a conclusão de que nenhum playbook nunca rodou. Segundos depois a lista aparece, mas ele já saiu da aba.

**Evidência.** src/pages/IncidentPlaybooksPage.tsx:384-390 → `<TabsContent value="runs" ...>{runs.length === 0 ? (<Card><CardContent ...>Nenhuma execução ainda.` — compare com 329 → `{loading ? (<p ...>Carregando…</p>) : playbooks.length === 0 ? (`.

**Correção.** Aplicar o mesmo guard na aba runs: `{loading ? <p>Carregando…</p> : runs.length === 0 ? (...) : ...}`.

**Refutador.** src/pages/IncidentPlaybooksPage.tsx:384-389: `<TabsContent value="runs" ...>{runs.length === 0 ? (<Card>...Nenhuma execução ainda.` — sem guard de `loading`, enquanto a aba playbooks usa `{loading ? (<p>Carregando…</p>) : ...}` em :329-330. O TabsTrigger 'runs' existe (:318-321) e o usuário pode clicar antes do Promise.all da :94 resolver. `loading` começa true (:75) e só vira false no finally (:100), então a janela é real.

### Campos do diálogo e controles de cada playbook sem nome acessível

`src/pages/IncidentPlaybooksPage.tsx:222`

**Defeito.** Nenhum `<Label>` do diálogo tem `htmlFor` e nenhum `<Input>`/`<Textarea>` tem `id` (src/pages/IncidentPlaybooksPage.tsx:222-264); o `Label` é o Radix puro, que não associa nada sozinho (src/components/ui/label.tsx:9-14). Na lista, o `<Switch>` (365-368) e os botões só-ícone de lixeira (289-296, 373-375) não têm `aria-label` nem texto `sr-only`, e o `Switch` do projeto não injeta rótulo (src/components/ui/switch.tsx:9-25).

**O que o usuário vê.** Usuário de leitor de tela percorre o diálogo "Criar playbook": ouve "edit text" sem saber se é Nome, Descrição ou Cooldown. Na lista, ouve "switch" e "button" repetidos em cada cartão, sem saber de qual playbook é o switch nem qual botão exclui. Clicar no texto "Nome" também não move o foco para o campo.

**Evidência.** src/pages/IncidentPlaybooksPage.tsx:222-227 → `<Label>Nome</Label><Input value={form.name} onChange={...} placeholder="Ex: Provider down → switch" />` (sem `htmlFor`/`id`); :365-368 → `<Switch checked={pb.enabled} onCheckedChange={(v) => handleToggle(pb.id, v)} />`; :373-375 → `<Button size="icon" variant="ghost" onClick={() => handleDelete(pb.id)}><Trash2 className="h-4 w-4" /></Button>`. Primitivos: src/components/ui/label.tsx:12-13 (repassa só `...props`), src/components/ui/switch.tsx:10-17 (idem).

**Correção.** Pôr `id` nos campos e `htmlFor` correspondente nos labels; e `aria-label={`${pb.enabled ? 'Desativar' : 'Ativar'} ${pb.name}`}` no Switch e `aria-label={`Excluir ${pb.name}`}` no botão de lixeira (e `aria-label="Remover ação"` no da linha 289).

**Refutador.** Verifiquei os primitivos, que é onde o achado poderia cair. src/components/ui/label.tsx:12-13 renderiza `<LabelPrimitive.Root ... {...props} />` sem `htmlFor` implícito, e os Labels do diálogo não passam `htmlFor` nem os campos têm `id`: src/pages/IncidentPlaybooksPage.tsx:222-227 (Nome), :230-234 (Descrição), :239 e :257-263 (Trigger e Cooldown). Como o Label é irmão do Input, não há associação nem por aninhamento — clicar no texto não foca o campo. src/components/ui/switch.tsx:9-25 só repassa `...props`, e o uso em :365-368 não tem `aria-label`; os botões só-ícone em :289-296 (remover ação) e :373-375 (excluir playbook) têm apenas `<Trash2 />`, sem `aria-label` nem `sr-only`. Efeito observável para leitor de tela, com ação destrutiva sem nome (:373) — fica, embora não seja o achado de maior impacto do lote.

### "N ocorrências" da lacuna é sempre 1: nada no sistema incrementa occurrences

`src/pages/KnowledgeManagementPage.tsx:373`

**Defeito.** A tela apresenta `{g.occurrences} ocorrências` como medida de quantas vezes a pergunta foi feita, e o service ordena a lista por `occurrences DESC` (knowledgeManagementService.ts:266) prometendo "lacunas mais frequentes primeiro". A coluna tem `DEFAULT 1` e nenhum código do repositório a incrementa: o upsert da edge grava só query, query_normalized, best_match_score e last_seen_at — a mesma pergunta repetida atualiza a linha e deixa occurrences em 1. Não há trigger (busca por `occurrences` em supabase/ e src/ devolve apenas a DDL, o índice e o `.order`).

**O que o usuário vê.** A mesma dúvida aparece 40 vezes no oracle_history; o dono abre a aba Lacunas e lê "1 ocorrências" em todas as linhas, sem conseguir distinguir a pergunta recorrente da pergunta única — e a ordenação por frequência não ordena nada.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:372-374 `<p ...>{g.occurrences} ocorrências</p>` | src/services/knowledgeManagementService.ts:266 `.order('occurrences', { ascending: false })` | supabase/functions/kb-analyze-gaps/index.ts:90-100 upsert sem occurrences | supabase/migrations/20260416201454_...sql:101 `occurrences integer NOT NULL DEFAULT 1` (nenhum UPDATE/trigger em todo o repo)

**Correção.** Na edge kb-analyze-gaps, trocar o upsert por um RPC/UPDATE que faça `occurrences = kb_query_gaps.occurrences + 1` no conflito (ON CONFLICT DO UPDATE SET occurrences = kb_query_gaps.occurrences + 1, ...); enquanto isso não existir, não exibir o número como contagem.

**Refutador.** Grep por `occurrences` em src/, supabase/ e scripts/: as únicas referências a kb_query_gaps são a DDL (supabase/migrations/20260416201454_...sql:101 `occurrences integer NOT NULL DEFAULT 1`, mais os dois ADD COLUMN de alinhamento em 20261126220000 e 20261126234500), o índice (:170) e o `.order('occurrences', { ascending: false })` de knowledgeManagementService.ts:266 — nenhum UPDATE, RPC ou trigger. Li a edge inteira: kb-analyze-gaps/index.ts:92-101 faz upsert com knowledge_base_id, query, query_normalized, best_match_score e last_seen_at, `onConflict: 'knowledge_base_id,query_normalized', ignoreDuplicates: false` — o UPDATE do conflito não toca occurrences. Exibição em KnowledgeManagementPage.tsx:372-374 `{g.occurrences} ocorrências`. Rebaixo para médio: o número é sempre 1 e a ordenação não ordena, mas é um rótulo inútil, não um KPI de saúde apresentado como medição.

### Com a leitura de saúde falhando, a tela mostra o erro E afirma que todos os trechos estão indexados

`src/pages/KnowledgeManagementPage.tsx:497`

**Defeito.** O bloco de erro de embHealthError (linhas 461-470) substitui só os três cards. O bloco do dead-letter (linhas 497-534) está fora do ternário e, como o query de dead-letter depende de `(embHealth?.dead_letter ?? 0) > 0` (linha 106), com embHealth indefinido ele nem roda: `deadLetter` = [] → cai no texto afirmativo. O mesmo vale quando `dead_letter > 0` mas `listDeadLetterChunks` falha (esse query também não tem isError).

**O que o usuário vê.** getEmbeddingHealth falha (RLS, ou `.in('document_id', …)` grande demais): a tela exibe ao mesmo tempo o card vermelho "Não foi possível ler a saúde dos embeddings" e, logo abaixo, "Nenhum chunk travado. A busca está com todos os trechos indexados." O dono tem duas respostas contraditórias e a positiva é a última que ele lê.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:461 `{embHealthError ? (` … :495 `)}` (fecha antes) · :497-500 `{deadLetter.length === 0 ? (<p ...>Nenhum chunk travado. A busca está com todos os trechos indexados.</p>` · :103-107 `enabled: !!workspaceId && (embHealth?.dead_letter ?? 0) > 0`

**Correção.** Mover o bloco do dead-letter para dentro do mesmo ternário de embHealthError (ou guardar com `!embHealthError && !embHealthLoading`), e ler isError do query de dead-letter.

**Refutador.** KnowledgeManagementPage.tsx:461 abre `{embHealthError ? (` e o `)}` da linha 495 fecha o ternário; o bloco do dead-letter começa em :497 como expressão JSX independente. Como :103-107 tem `enabled: !!workspaceId && (embHealth?.dead_letter ?? 0) > 0`, com embHealth indefinido (erro) a query nem roda → deadLetter = [] → :498-500 imprime 'Nenhum chunk travado...' logo abaixo do card vermelho de :462-470. Confirmei também que a query de dead-letter não tem leitura de error (:103-107 desestrutura só `data`).

### Publicar/Despublicar, excluir artigo e "Criar artigo" falham em silêncio

`src/pages/KnowledgeManagementPage.tsx:228`

**Defeito.** Três ações de escrita não têm catch: o toggle de publicação (`await updateHelpCenter(...)` seguido de toast.success, linhas 228-232), a exclusão de artigo (`deleteArticle(a.id).then(...)` sem .catch, linhas 313-317) e o "Criar artigo" da lacuna (createArticle + updateGapStatus + navigate, linhas 401-417). Todos os três services fazem `if (error) throw error` (knowledgeManagementService.ts:78, 196, 179), então a rejeição fica sem tratamento: nenhum toast de erro, nenhuma mudança visível.

**O que o usuário vê.** O operador clica em "Publicar" num Help Center e a RLS nega o update: o badge continua "Rascunho", nenhuma mensagem aparece e ele clica de novo achando que o botão não pegou. Mesma coisa ao confirmar "Excluir artigo?": o artigo some da tela por um instante pela invalidação e volta, sem explicação. No "Criar artigo" da lacuna, a falha deixa o usuário na mesma tela sem navegação e sem erro.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:228-232 `onClick={async () => { await updateHelpCenter(hc.id, { is_published: !hc.is_published }); qc.invalidateQueries(...); toast.success(...) }}` (sem try/catch) · :313-317 `deleteArticle(a.id).then(() => { ... toast.success('Excluído'); })` (sem .catch) · :401-417 (sem try/catch) | outro lado: src/services/knowledgeManagementService.ts:78 `if (error) throw error;`

**Correção.** Envolver os três handlers em try/catch com `toast.error(e instanceof Error ? e.message : 'Falhou')`, como já é feito nos diálogos de criação (linhas 637-639 e 744-746).

**Refutador.** KnowledgeManagementPage.tsx:228-232 `onClick={async () => { await updateHelpCenter(...); qc.invalidateQueries(...); toast.success(...) }}` sem try/catch; :313-317 `deleteArticle(a.id).then(() => { ...; toast.success('Excluído'); })` sem .catch; :401-417 createArticle + updateGapStatus + navigate sem try/catch. Services lançam: knowledgeManagementService.ts:78 (updateHelpCenter), :196 (deleteArticle), :179 (createArticle), :287 (updateGapStatus). Verifiquei o tratamento que poderia derrubar o achado: o onError global do QueryClient (App.tsx:181-186) vale só para `mutations`, e estes três handlers são async puros, não useMutation — não passam por lá. Os diálogos do mesmo arquivo fazem certo (:637-639, :744-746), o que mostra que o silêncio aqui não é deliberado.

### Link "Traces" da nota de fidelidade cai em rota inexistente (/agents/traces)

`src/pages/SLODashboard.tsx:2376`

**Defeito.** O `<Link to="/agents/traces">` aponta para um caminho que não existe no roteador. As rotas declaradas são `/agents/:id` (src/App.tsx:338), `/agents/:id/traces` (src/App.tsx:364) e `/traces` (src/App.tsx:925) — não há `/agents/traces`. O React Router casa `/agents/traces` com `/agents/:id`, tratando a string "traces" como id de agente. O próprio deep link de bucket desta mesma página usa o caminho certo (`/traces?from=...&to=...`, linha 1145).

**O que o usuário vê.** Na seção "Limitações de fidelidade dos filtros", o usuário clica em "Traces" para investigar trace a trace e, em vez da lista de traces, abre a tela de detalhe de um agente cujo id é "traces" — que não existe no banco.

**Evidência.** src/pages/SLODashboard.tsx:2375-2381 `<Link to="/agents/traces" className="text-primary hover:underline font-medium">Traces</Link>` · src/App.tsx:338 `path="/agents/:id"` · src/App.tsx:364 `path="/agents/:id/traces"` · src/App.tsx:925 `path="/traces"` (nenhuma rota estática `/agents/traces`).

**Correção.** Trocar `to="/agents/traces"` por `to="/traces"` (mesma rota usada por `bucketHref`, linha 1145).

**Refutador.** Conferi os dois lados. SLODashboard.tsx:2376-2381 `<Link to="/agents/traces" ...>Traces</Link>`. Em src/App.tsx as únicas rotas sob /agents são :314 `/agents`, :322 `/agents/new`, :330 `/agents/templates`, :338 `/agents/:id`, :346, :356, :364 `/agents/:id/traces`, :372, :967 `/agents/swarm`, :1420, :1428 — nenhuma estática `/agents/traces`; a lista de traces é :925 `path="/traces"` (TracesTimelinePage). Logo `/agents/traces` casa com `/agents/:id` (:337-343, AgentDetailPage dentro de SafePage) com id='traces'. O próprio bucketHref da página usa `/traces`. Baixei a gravidade de 'alto' para 'medio': é um link morto dentro de um `<details>` explicativo, não quebra o painel nem perde dado.

### Regressão a partir de zero aparece como "sem variação" (Δ 0,0%) em todas as tabelas de comparação

`src/pages/SLODashboard.tsx:203`

**Defeito.** `formatDelta` devolve `{ pct: 0, arrow: '→', className: 'text-muted-foreground' }` quando `prev === 0`, sem sinalizar que a base é zero. Esse retorno é usado cru na coluna Δ da tabela "Comparação" (linhas 1977 e 1990-1994), nos MetricCards (linha 231 → 252-254) e na tabela "Violações por tipo" (linha 2044).

**O que o usuário vê.** Janela anterior com 0 erros e janela atual com 50: a linha "Erros" mostra 50 vs 0 e, na coluna Δ, "→ 0.0%" em cinza — a mesma apresentação de "nada mudou". O mesmo vale para "Violações por tipo" (0 → N buckets violados) e para o card de Error Budget.

**Evidência.** src/pages/SLODashboard.tsx:203-205 `if (prev === 0) { return { pct: 0, isImprovement: true, arrow: '→', className: 'text-muted-foreground' }; }` · :1977 `const d = formatDelta(row.curr, row.prev, row.lowerBetter);` · :1993 `{d.arrow} {Math.abs(d.pct).toFixed(1)}%` · :2044 `const d = formatDelta(curr, prev, true);`

**Correção.** Em `formatDelta`, distinguir `prev === 0 && curr > 0` (ex.: retornar `arrow: '↑'`, `isImprovement: !lowerIsBetter` e um flag `fromZero`) e, no render, exibir "novo" / "—" em vez de "0,0%" quando a base for zero.

**Refutador.** SLODashboard.tsx:203-205 `if (prev === 0) { return { pct: 0, isImprovement: true, arrow: '→', className: 'text-muted-foreground' }; }` — nenhum flag distingue base zero. Conferi os três consumidores: :1975 `const d = formatDelta(row.curr, row.prev, row.lowerBetter)` e :1991-1993 renderizam `{d.arrow} {Math.abs(d.pct).toFixed(1)}%` com `d.className` na coluna Δ (linhas 'Erros', 'Violações', 'Total de traces' incluídas); :2044 `formatDelta(curr, prev, true)` na tabela 'Violações por tipo'; :231/:252-254 no MetricCard. Em todos, 0→N sai como '→ 0.0%' em cinza, idêntico a 'nada mudou'. Não há tratamento alternativo em outro ponto do arquivo.

### Comparação pode ficar apontada para a própria janela atual (ex.: 6h vs 6h), com o select em branco

`src/pages/SLODashboard.tsx:898`

**Defeito.** As opções do select de comparação excluem a janela atual (`[1, 6, 24, 168].filter((h) => h !== windowHours)`, linhas 898-905), mas trocar a janela principal não corrige `compareHours`. Quando os dois coincidem, o `<select value={compareHours}>` fica sem opção correspondente (renderiza em branco) enquanto o estado continua valendo e alimenta todo o bloco de comparação.

**O que o usuário vê.** Usuário está em 24h, escolhe "Comparar: 6h" e depois troca a janela principal para "Últimas 6h". O select de comparação aparece vazio, o card passa a dizer "Comparação: 6h vs 6h", todas as linhas Δ ficam "→ 0.0%" e o drill-down anuncia "Top 3 contribuintes para cada KPI vs. baseline de 6h" comparando a janela com ela mesma. Ainda faz uma segunda chamada idêntica da RPC a cada refresh (linhas 585-588).

**Evidência.** src/pages/SLODashboard.tsx:881-905 `<select value={compareHours} ...>` + `{[1, 6, 24, 168].filter((h) => h !== windowHours).map(...)}` · :866-869 `onChange={(e) => { setWindowHours(Number(e.target.value)); lockFiltersBriefly(); }}` (não toca em `compareHours`) · :1875 `Comparação: {windowLabel(windowHours)} vs {windowLabel(compareHours)}`

**Correção.** No `onChange` da janela principal, zerar a comparação quando ela colidir: `const w = Number(e.target.value); setWindowHours(w); if (compareHours === w) setCompareHours(0);`.

**Refutador.** Grep de `setCompareHours` no arquivo inteiro retorna só 3 pontos: :283 (init), :476 (leitura da URL) e :884 (o próprio select de comparação) — o `onChange` da janela principal (:865-869) de fato não toca em compareHours, e :476 só atua se a URL divergir (com cmp=6 na URL e compareHours=6, não há correção). O select de comparação (:881-905) monta `<option>` a partir de `[1, 6, 24, 168].filter((h) => h !== windowHours)`, então com compareHours === windowHours o `value` controlado não tem opção correspondente e o controle renderiza vazio, enquanto o estado segue valendo: :1875 `Comparação: {windowLabel(windowHours)} vs {windowLabel(compareHours)}` e :584-586 `compareHours > 0 ? fetchSLOSummary(compareHours) : ...` dispara a segunda RPC idêntica a cada refresh. Cenário alcançável só com mouse/teclado normais.

### Falha de leitura das API Keys vira 'nenhuma chave ativa'

`src/pages/SecurityPage.tsx:66`

**Defeito.** `loadKeys` (SecurityPage.tsx:66-73) tem `catch { /* table might not exist */ }` vazio e sempre faz `setLoading(false)`. `listApiKeys` dá `throw error` em qualquer falha (securityService.ts:17-18). Erro de RLS, rede ou permissão cai no mesmo estado de 'zero chaves', apresentado como medição.

**O que o usuário vê.** A policy de `api_keys` nega a leitura (ou a rede cai). A aba Acesso & Chaves mostra 'Nenhuma chave de integração ativa no momento.' e o badge '0 Ativas'. O admin conclui que não há chave viva e cria mais uma, em vez de ver que a leitura falhou.

**Evidência.** SecurityPage.tsx:66-73 `try { setKeys((await listApiKeys()) as ApiKey[]); } catch { /* table might not exist */ } setLoading(false);` · SecurityPage.tsx:174-180 `: keys.length === 0 ? ( ... 'Nenhuma chave de integração ativa no momento.' )` · securityService.ts:14-19 `if (error) throw error;`

**Correção.** Guardar o erro em estado (`const [erro, setErro] = useState<string|null>(null)`) e renderizar um bloco de falha com opção de recarregar, distinto do estado vazio.

**Refutador.** Código confere exatamente. src/pages/SecurityPage.tsx:66-73 `try { setKeys((await listApiKeys()) as ApiKey[]); } catch { /* table might not exist */ } setLoading(false);` — catch vazio e `setLoading(false)` fora do try. src/services/securityService.ts:14-19 `if (error) throw error`, sem retorno de fallback. src/pages/SecurityPage.tsx:174-180 renderiza «Nenhuma chave de integração ativa no momento.» no mesmo estado. Rebaixei de alto para medio: `public.api_keys` tem 0 linhas hoje, então o estado vazio hoje é verdadeiro por acaso; a confusão só aparece depois que existir chave.

### Matriz de notificações: 3 dos 5 interruptores não controlam nada

`src/pages/SettingsPage.tsx:420`

**Defeito.** Os interruptores são gravados e lidos corretamente, mas o único consumidor da matriz é `useAvisoNotificacao` (hook usado só por `AgentDetailPage`), que apenas decide se mostra um `toast` local. Os eventos realmente emitidos são dois: `agent.status` e `agent.error` (AgentDetailPage.tsx:115 e :123), mapeados para as chaves `webhooks` e `errors`. As chaves `email`, `slack` e `billing` não têm emissor nenhum.

**O que o usuário vê.** O usuário liga 'Slack Webhook Stream' e 'Quota & Budget Guardrails', salva, recebe 'Preferencias de notificacao salvas' — e nenhum alerta chega ao Slack nem por e-mail, porque nada no produto consulta essas chaves. Pior: desligar 'External Service Callbacks' (descrito como 'Aciona URLs externas') só silencia o toast de 'Simulação concluída' na tela de detalhe do agente.

**Evidência.** SettingsPage.tsx:420-463 os 5 itens (`errors`, `email`, `slack`, `billing`, `webhooks`) · preferencias.ts:28-38 `EVENTO_PARA_CHAVE` · useAvisoNotificacao.ts:19-21 `if (!avisoPermitido(evento, valores)) return; toast[tipo](...)` — o efeito é só um toast · `grep -rn "useAvisoNotificacao" src/` → só `src/pages/AgentDetailPage.tsx:62` · AgentDetailPage.tsx:115 `aviso('agent.status', ...)` e :123 `aviso('agent.error', ...)` são os únicos eventos emitidos.

**Correção.** Marcar na própria tela quais canais ainda não estão ligados (badge 'em breve' nos itens sem emissor) ou remover os três interruptores sem consumidor; e passar os eventos de e-mail/Slack/billing por `useAvisoNotificacao` quando esses disparos existirem.

**Refutador.** Confirmado no conteúdo, com as linhas corrigidas. Os 5 itens estão em src/pages/SettingsPage.tsx:420-463 (chaves errors, email, slack, billing, webhooks — note que `weekly`, que existe em PADRAO_NOTIFICACOES, nem aparece). O mapa está em src/lib/notifications/preferencias.ts:25-35, não em 28-38 como o achado diz, e o hook em src/hooks/useAvisoNotificacao.ts:18-20, não 19-21. O resto bate: `grep -rn` por useAvisoNotificacao/avisoPermitido/observarNotificacoes fora do próprio módulo devolve só src/hooks/useAvisoNotificacao.ts, os testes em src/test/notificacoes-preferencias.test.ts e src/pages/AgentDetailPage.tsx:62,66; os únicos eventos emitidos são `aviso('agent.status', ...)` (AgentDetailPage.tsx:115-119) e `aviso('agent.error', ...)` (:123), que o mapa liga a `webhooks` e `errors`. `email`, `slack` e `billing` não têm emissor, e o efeito máximo de qualquer chave é um `toast` local (useAvisoNotificacao.ts:20). Rebaixei de alto para medio: nada é prometido por escrito como entregue, o dano é o interruptor que mente.

### KPI "Bloqueados por política" é sempre 0 na visão padrão da fila

`src/pages/SkillHarvestPage.tsx:484`

**Defeito.** `stats.blocked` (linha 379) conta `c.status === 'auto_rejected'` dentro de `candidates`, mas `candidates` já vem filtrado no servidor por status: `listCandidates` aplica `.eq('status', filters.status)` (src/services/skillHarvestService.ts:587) e o filtro padrão da página é `'pending'` (linha 113). Logo, na visão que abre por padrão, nenhum candidato auto-rejeitado está no array.

**O que o usuário vê.** O admin abre /skills/harvest, vê "Bloqueados por política: 0" ao lado de "Candidatos listados: 42" e conclui que a varredura não barrou nada — mesmo que dezenas de skills tenham sido rejeitadas por licença, segredo embutido ou prompt-injection. O número só deixa de ser zero se ele trocar o filtro para "Todos os status" ou "Rejeitado automaticamente".

**Evidência.** src/pages/SkillHarvestPage.tsx:113 `const [statusFilter, setStatusFilter] = useState<CandidateStatus | 'all'>('pending');`; :379 `blocked: candidates.filter((c) => c.status === 'auto_rejected').length,`; :484 `<StatCard label="Bloqueados por política" value={stats.blocked} />`. Outro lado: src/services/skillHarvestService.ts:587 `if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);`

**Correção.** Buscar a contagem de `auto_rejected` independentemente do filtro (consulta própria com `count: 'exact'` e `.eq('status','auto_rejected')`) ou rotular o card como "Bloqueados nesta visão".

**Refutador.** SkillHarvestPage.tsx:113 `useState<CandidateStatus | 'all'>('pending')`; :379 `blocked: candidates.filter((c) => c.status === 'auto_rejected').length`; :484 `<StatCard label="Bloqueados por política" value={stats.blocked} />`. Outro lado: src/services/skillHarvestService.ts:589 `if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);` (o achado citou 587, que é o `.limit`; off-by-2). A página chama listCandidates com `status: statusFilter` (:150), logo na visão padrão o array nunca contém auto_rejected e o card é 0 estrutural. Mantenho medio e não alto: é número enganoso, não perda de dado nem ação errada.

### KPI "Custo total (USD)" ignora o filtro de período que está logo acima dele

`src/pages/SkillbookAuditPage.tsx:277`

**Defeito.** `stats.totalCost` soma `impactQuery.data`, e `fetchSkillbookImpact()` não recebe período nenhum: lê agent_usage inteiro (até USAGE_ROWS_CAP=25000 linhas, sem filtro de data — skillbookAuditService.ts:138-145). O card fica na mesma faixa dos KPIs que respondem ao ToggleGroup (linhas 233-243) e é rotulado "Custo total (USD)" sem recorte. `stats.totalUses` tem o mesmo defeito ao contrário: filtra as skills pelo período mas soma o contador vitalício de cada uma (success+failure de toda a vida).

**O que o usuário vê.** O dono escolhe "7 dias": "Aprendidas", "Instaladas" e "Confiança média" mudam, "Custo total (USD)" não muda nunca. Ele lê o custo dos últimos 7 dias e está vendo o custo acumulado de todo o histórico.

**Evidência.** src/pages/SkillbookAuditPage.tsx:125 `const totalCost = impact.reduce((s, x) => s + x.totalCostUsd, 0);` e :277-284 `<KpiCard icon={DollarSign} label="Custo total (USD)" value={`$${stats.totalCost.toFixed(2)}`}` | outro lado: src/services/skillbookAuditService.ts:127 `export async function fetchSkillbookImpact(): Promise<SkillbookImpact[]>` (sem parâmetro) e :138-145 select de agent_usage sem filtro de `date`

**Correção.** Passar o período para fetchSkillbookImpact e filtrar `date >= periodStartISO(period)` (a função já existe, linha 229), incluindo o período na queryKey; ou rotular o card como "Custo acumulado (todo o histórico)".

**Refutador.** Dois lados conferidos. Tela: SkillbookAuditPage.tsx:125 `const totalCost = impact.reduce((s, x) => s + x.totalCostUsd, 0);` e :277-284 o KpiCard 'Custo total (USD)' na mesma faixa dos KPIs que reagem ao ToggleGroup de :233-243. Service: skillbookAuditService.ts:127 `export async function fetchSkillbookImpact(): Promise<SkillbookImpact[]>` sem parâmetro, e :138-145 lê agent_usage com `.in('agent_id', agentIds).order('date').limit(USAGE_ROWS_CAP)` — nenhum filtro de date. A queryKey :81 também não tem period. O segundo defeito citado procede: :124 `totalUses` soma s.totalUses, que é success_count+failure_count vitalício (service :87-88), sobre skills filtradas por período.

### Remoção de membro que falha é registrada como sucesso

`src/pages/TeamPage.tsx:103`

**Defeito.** `handleRemoveMember` (TeamPage.tsx:103-113) engole o erro de `removeMember` e resolve; o `DangerousActionDialog` (TeamPage.tsx:269-271) grava `status: 'success'` com `action: 'permission_revoke'` e mostra 'Remover membro do workspace concluída'. Agrava: `removeMember` apaga em duas tabelas e lança entre elas (teamsService.ts:108-118) — se a segunda deleção (`user_roles`) falhar, o membro sai da lista e MANTÉM o privilégio que o `useRBAC` lê, com a auditoria dizendo que o acesso foi revogado.

**O que o usuário vê.** Admin remove um membro com acesso indevido. O DELETE em `user_roles` falha. A tela mostra o erro e, logo depois, 'Remover membro do workspace concluída'; a auditoria registra `permission_revoke` com sucesso. A pessoa some da lista de Equipe mas continua passando pelo `ProtectedRoute`.

**Evidência.** TeamPage.tsx:103-113 `try { ... if (member?.user_id) await removeMember(wsId, member.user_id); toast.success('Membro removido'); refetch(); } catch (e) { toast.error(...); }` · TeamPage.tsx:269-271 `onConfirm={async () => { if (m.id) await handleRemoveMember(m.id); }}` · teamsService.ts:99-119 (`workspace_members` e depois `user_roles`, com `throw` entre as duas) · DangerousActionDialog.tsx:148-164.

**Correção.** Re-lançar o erro no catch de `handleRemoveMember` para a auditoria registrar `failed` e o diálogo permanecer aberto.

**Refutador.** Confirmado, inclusive a parte agravante. src/pages/TeamPage.tsx:103-113 engole o erro (`catch (e) { toast.error(...) }`, sem rethrow) e :269-271 `onConfirm={async () => { if (m.id) await handleRemoveMember(m.id); }}` alimenta o DangerousActionDialog com `action="permission_revoke"` (:262), que grava `status: 'success'` em src/components/rbac/DangerousActionDialog.tsx:151-163. src/services/teamsService.ts:99-119 realmente apaga em duas tabelas com `throw` entre elas: `workspace_members` (:100-105, `if (error) throw error`) e depois `user_roles` (:112-117, `if (roleError) throw roleError`) — e é `user_roles` que o RBAC lê (src/services/rbacService.ts:145 `.from('user_roles')`), como o próprio comentário do serviço registra (achado RBAC-08). Mantive medio, a gravidade original. Nota: um defeito vizinho já está documentado em docs/auditoria-design/AUDITORIA.md:174 («diz 'Membro removido' mesmo quando nada foi removido, no caso de convite não aceito»), mas é outro — aquele é o `if (member?.user_id)` de TeamPage.tsx:107, não o engolimento do erro.

### Falha ao listar integrações esconde as ferramentas do cliente e deixa só os 6 cards fixos

`src/pages/ToolsPage.tsx:151`

**Defeito.** O `useQuery` de `tool_integrations` (ToolsPage.tsx:151-154) ignora `isError`. `listToolIntegrations` lança em qualquer falha (toolsService.ts:24-27). Em erro, `toolIntegrations = []` e `allItems` (linha 202-216) fica só com o array hardcoded `builtInTools`, renderizado com badge 'Core' e status 'Stable'.

**O que o usuário vê.** A leitura de `tool_integrations` falha por RLS ou rede. A página mostra 6 ferramentas aparentemente saudáveis e nenhuma das integrações customizadas do workspace; o usuário acha que as integrações foram apagadas e recria o que já existe (gerando duplicata quando a leitura voltar).

**Evidência.** ToolsPage.tsx:151-154 `const { data: toolIntegrations = [], isLoading } = useQuery({ queryKey: ['tool_integrations'], queryFn: listToolIntegrations })` · ToolsPage.tsx:202-216 `const allItems = [...builtInTools.map(...), ...toolIntegrations.map(...)]` · toolsService.ts:19-28 `if (error) { logger.error(...); throw error; }`

**Correção.** Pegar `isError` e exibir um bloco de erro acima da grade (ou no lugar dela), em vez de renderizar só os built-ins como se a lista estivesse completa.

**Refutador.** Mecanismo confirmado: src/pages/ToolsPage.tsx:151-154 `const { data: toolIntegrations = [], isLoading } = useQuery({ queryKey: ['tool_integrations'], queryFn: listToolIntegrations })` — sem `isError` em nenhum lugar do arquivo; src/services/toolsService.ts:19-28 `if (error) { logger.error(...); throw error; }`; em erro `allItems` (:202-216) fica só com `builtInTools`, renderizados com badge 'Core' (:431-433) e 'Stable' (:467-469). Rebaixei de alto para medio: `select count(*) from public.tool_integrations` = 0, então hoje a tela em erro é idêntica à tela em sucesso e o cenário de «recriar o que já existe» não é alcançável até alguém cadastrar a primeira integração.

### Exclusão de integração que falha é registrada como sucesso

`src/pages/ToolsPage.tsx:192`

**Defeito.** Mesmo padrão do revoke de chave: `handleDeleteTool` (ToolsPage.tsx:192-200) captura o erro de `deleteToolIntegration` e resolve mesmo assim; o `DangerousActionDialog` (ToolsPage.tsx:495 `onConfirm={async () => await handleDeleteTool(tool.id)}`) então grava auditoria com `status: 'success'` e mostra 'Desvincular Integração concluída'.

**O que o usuário vê.** O usuário remove uma integração, escreve o motivo e confirma. O DELETE falha. Aparecem os dois toasts ao mesmo tempo ('Erro ao remover integração' e 'Desvincular Integração concluída'), a ferramenta continua na lista após o invalidate, e o Audit Trail registra uma remoção que não aconteceu.

**Evidência.** ToolsPage.tsx:192-200 `try { await deleteToolIntegration(id); ... } catch { toast.error('Erro ao remover integração'); }` · ToolsPage.tsx:495 `onConfirm={async () => await handleDeleteTool(tool.id)}` · DangerousActionDialog.tsx:148-164 (logAudit `status: 'success'` + `toast.success`) · toolsService.ts:59-66 `if (error) { ...; throw error; }`

**Correção.** Re-lançar o erro no catch de `handleDeleteTool` (ou remover o try/catch e deixar o diálogo tratar).

**Refutador.** Mesmo padrão do item 1 e confere: src/pages/ToolsPage.tsx:192-200 `try { await deleteToolIntegration(id); ... } catch { toast.error('Erro ao remover integração'); }` sem rethrow; :495 `onConfirm={async () => await handleDeleteTool(tool.id)}` sobre um DangerousActionDialog com `resourceType="tool_integration"` (:490); src/components/rbac/DangerousActionDialog.tsx:150-164 grava `status: 'success'` e mostra «Desvincular Integração concluída»; src/services/toolsService.ts:59-66 `if (error) { logger.error(...); throw error; }`. Ressalva medida: com `tool_integrations` em 0 linhas, o bloco do botão (`{!tool.built_in && ...}`, :474) não é renderizado hoje — o caminho só abre depois de criar uma integração pela própria tela.

### Fornecedor nao pode ser editado: renovacao de DPA ou certificado nunca entra no sistema

`src/pages/VendorsPage.tsx:303`

**Defeito.** A tela mede vencimento de DPA, SOC2 e ISO (VendorsPage.tsx:303-361) e alimenta os KPIs com essas datas (:186-190), mas nao existe caminho de UPDATE em vendors. O service expoe apenas listVendors, getVendor, registerVendor, assessVendor, offboard/suspend/reactivate (vendorRiskService.ts:82-201) - nenhum update. Confirmado em todo o src: grep por updateVendor/update_vendor/from('vendors') so retorna os dois SELECT do proprio service. O banco permite (policy vendors_update_admins).

**O que o usuário vê.** O DPA da OpenAI vence, a tela pinta 'Expirado' piscando e o KPI 'DPAs/Certs expirados' sobe. A empresa renova o DPA por mais um ano. Nao ha botao, dialog ou campo em lugar nenhum para gravar a nova validade: o unico modo de tirar o alerta e encerrar o fornecedor e cadastrar de novo, perdendo assessments e documentos (FK ON DELETE CASCADE). A tela de compliance fica permanentemente errada.

**Evidência.** src/pages/VendorsPage.tsx:308-314 badge 'Expirado' com animate-pulse; :186-190 MetricCard 'DPAs/Certs expirados'; :751-758 as unicas acoes do drawer sao Suspender e Encerrar. src/services/vendorRiskService.ts:82-201 (sem update). supabase/migrations/20260418140149_8c99b7b5-9e49-4a90-ac85-77c1f5136dbb.sql:89-91 `CREATE POLICY "vendors_update_admins" ON public.vendors FOR UPDATE USING (public.is_workspace_admin(auth.uid(), workspace_id))`.

**Correção.** Adicionar updateVendor no service (UPDATE em vendors pelos campos de validade/criticidade/contato, a policy ja cobre admin) e um botao Editar no DetailsTab reusando o formulario do CreateVendorDialog.

**Refutador.** Caminho de UPDATE inexistente, confirmado: src/services/vendorRiskService.ts tem listVendors(:82), getVendor(:93), listAssessments(:103), listDocuments(:113), registerVendor(:139), assessVendor(:159), offboardVendor(:179), suspendVendor(:187), reactivateVendor(:195), uploadVendorDocument(:203), getVendorSummary(:232) — nenhum update. grep em src/ por updateVendor/update_vendor/from('vendors') so devolve vendorRiskService.ts:84 e :95 (os dois SELECT). Em producao os unicos triggers dessas tabelas sao trg_vendor_assessment e trg_vendors_updated_at — nenhum sincroniza vendor_documents.valid_until para vendors, entao registrar um documento novo nao renova a data. Policy vendors_update_admins existe (migration :89-91). DERRUBO PARTE DO CENARIO: 'perdendo assessments e documentos (FK ON DELETE CASCADE)' e falso — offboard so grava status/offboarded_at (o proprio confirm em VendorsPage.tsx:741-743 diz 'mantem historico'), a UI nunca faz DELETE, e get_vendor_summary filtra `status != 'offboarded'` (20260905140000:119-120), entao encerrar tira o alerta do KPI. O custo real e um cadastro duplicado, nao perda de historico — por isso baixei para medio. Tambem ha uma terceira acao no drawer alem das duas citadas: Reativar, em :745.

### Falha ao resolver o workspace deixa a pagina em beco sem saida silencioso

`src/pages/VendorsPage.tsx:127`

**Defeito.** getWorkspaceId() lanca quando listUserWorkspaces falha ou devolve vazio (src/lib/agentService.ts:72-84). O catch so loga (:131). workspaceId fica null, as duas queries ficam enabled:false - no react-query v5 (package.json:90, ^5.107.1) isLoading = isPending && isFetching, logo isLoading e false - e o render cai no EmptyState. O botao 'Novo fornecedor' fica disabled (:175).

**O que o usuário vê.** Usuario sem workspace ou com a consulta de workspaces barrada ve 'Sem fornecedores - Cadastre seu primeiro fornecedor' com o botao de cadastrar cinza e desabilitado: a tela manda cadastrar e impede cadastrar, sem dizer o motivo. O mesmo EmptyState pisca em toda carga normal, antes de getWorkspaceId resolver, no lugar de um estado de carregamento.

**Evidência.** src/pages/VendorsPage.tsx:127-132 `getWorkspaceId().then(setWorkspaceId).catch((e) => logger.error('ws', e));`; :138 `enabled: !!workspaceId`; :175 `<Button onClick={() => setCreateOpen(true)} disabled={!workspaceId}>`; :256 `{isLoading ? (`. src/lib/agentService.ts:76 `if (workspaces.length === 0) throw new Error('Workspace not found');`.

**Correção.** Guardar o erro em estado (setWsError) e tratar workspaceId === null como carregando/erro antes do bloco de lista: exibir 'Nao foi possivel identificar seu workspace' com retry, em vez do EmptyState.

**Refutador.** Mecanismo confere: src/lib/agentService.ts:76 `if (workspaces.length === 0) throw new Error('Workspace not found');`; VendorsPage.tsx:127-132 `getWorkspaceId().then(setWorkspaceId).catch((e) => logger.error('ws', e));` so loga; :138 `enabled: !!workspaceId`; :175 `disabled={!workspaceId}`; :256 usa isLoading. Em react-query v5 (package.json:90 `^5.107.1`, node_modules 5.108.7) query com enabled:false fica status pending e fetchStatus idle, logo isLoading=false — cai no EmptyState de :258-263, com o botao de cadastro cinza. O flash do EmptyState em toda carga normal tambem procede. Baixei de alto para medio: o sintoma visivel e o mesmo do achado 3 (mesma raiz, mesmo EmptyState); o que este acrescenta e so o botao desabilitado e o flash transitorio.

### KPIs de fornecedor mostram 0 como medicao quando a RPC de resumo falha

`src/pages/VendorsPage.tsx:139`

**Defeito.** O useQuery de summary ignora isError (:139-143) e os cinco MetricCard usam `summary?.x ?? 0` (:183-196). get_vendor_summary RAISE EXCEPTION 42501 quando o workspace nao pertence ao caller, e erro de query nao tem handler global.

**O que o usuário vê.** Com a RPC falhando (42501, search_path, rede), o topo da tela exibe Ativos 0, Criticos 0, DPAs vencendo 0, DPAs/Certs expirados 0 e Reviews atrasados 0 - lidos como 'esta tudo em dia' numa tela de compliance, enquanto a tabela abaixo pode ate listar fornecedores criticos.

**Evidência.** src/pages/VendorsPage.tsx:139-143 `const { data: summary } = useQuery({ queryKey: ['vendor-summary', workspaceId], ... })`; :184 `value={summary?.critical ?? 0}`. supabase/migrations/20260905140000_security_hotfix_validation.sql:109-112 `RAISE EXCEPTION 'Acesso negado: workspace nao pertence ao usuario' USING ERRCODE = '42501';`.

**Correção.** Ler isError do summary e trocar o numero por '--' com tooltip de erro (ou um aviso acima do grid), em vez de renderizar 0.

**Refutador.** VendorsPage.tsx:139-143 desestrutura so `data: summary` — sem isError. Os cinco cards usam `summary?.x ?? 0` (:182-196). getVendorSummary da throw (vendorRiskService.ts:236). A guarda da RPC esta onde o achado diz: supabase/migrations/20260905140000_security_hotfix_validation.sql:108-113, `RAISE EXCEPTION 'Acesso negado: workspace nao pertence ao usuario' USING ERRCODE = '42501';`. Sem handler global de erro de query (App.tsx:181-186), os cinco KPIs ficam em 0. Observacao: o card 'Reviews atrasados' (:188-193) ainda mostra o subtitle `${overdueCount} na lista atual`, que pode ficar >0 com o KPI em 0 — incoerencia visivel, nao atenuante.

### Abas Assessments e Documentos: carregando e erro aparecem como 'sem registros'

`src/pages/VendorsPage.tsx:775`

**Defeito.** Os dois useQuery do drawer leem so data e refetch (:775-778, :935-938), sem isLoading nem isError, e o render usa length === 0 como unico estado vazio (:843-844, :1028-1029).

**O que o usuário vê.** Ao abrir a gaveta de um fornecedor com 10 assessments, a aba mostra 'Historico (0) / Sem avaliacoes ainda.' durante a busca; se listAssessments falhar por RLS (policy vendor_assessments_select_members) ou rede, a mensagem fica para sempre. O auditor conclui que o fornecedor nunca foi avaliado e registra um assessment duplicado.

**Evidência.** src/pages/VendorsPage.tsx:775 `const { data: list = [], refetch } = useQuery({`; :842-844 `Historico ({list.length})` + `Sem avaliacoes ainda.`; :935 `const { data: docs = [], refetch } = useQuery({`; :1028-1029 `Sem documentos.`

**Correção.** Ler isLoading/isError nos dois e separar os tres estados: skeleton enquanto carrega, mensagem de erro com retry no erro, vazio so quando a consulta voltou OK com zero linhas.

**Refutador.** VendorsPage.tsx:775-778 `const { data: list = [], refetch } = useQuery({ queryKey: ['vendor-assessments', vendor.id], queryFn: () => listAssessments(vendor.id) })` e :935-938 o equivalente para docs — nenhum le isLoading ou isError, e as duas queries nao tem `enabled`, entao rodam no mount. Render: :842-844 `Historico ({list.length})` + 'Sem avaliacoes ainda.' e :1028-1029 'Sem documentos.', com `length === 0` como unico ramo. listAssessments/listDocuments dao throw (vendorRiskService.ts:109, :119) e nao ha onError global de query, entao a mensagem de vazio fica permanente no erro. Policy citada confere: vendor_assessments_select_members na migration :98-102.

### Ativar/pausar workflow nao da retorno nenhum e nao trata erro

`src/pages/WorkflowsPage.tsx:176`

**Defeito.** src/pages/WorkflowsPage.tsx:176-184 — `handleToggleStatus` nao tem try/catch nem toast. Para id sem hifen (template) o corpo inteiro e pulado e nada acontece; para id real, se `toggleWorkflowStatus` lancar (RLS, rede), a promise rejeita sem tratamento e a tela nao muda nem avisa.

**O que o usuário vê.** O usuario clica no botao de alternar status de um workflow: o badge continua 'Rascunho', nenhum toast aparece, nenhuma mensagem de erro. Ele clica de novo algumas vezes achando que o clique nao pegou. O mesmo clique em um dos templates falsos nunca faz nada.

**Evidência.** src/pages/WorkflowsPage.tsx:176-184 `const handleToggleStatus = async (id: string) => { if (id.includes('-')) { const wf = workflows.find((w) => w.id === id); if (wf) { await toggleWorkflowStatus(id, wf.status); queryClient.invalidateQueries({ queryKey: ['workflows_list'] }); } } };` · src/services/workflowsService.ts:215-221 `toggleWorkflowStatus` faz `if (error) throw error;`

**Correção.** Envolver em try/catch com `toast.error` no catch e `toast.success` apos o await (ex.: 'Workflow ativado' / 'Workflow em rascunho'); para template, avisar que e exemplo.

**Refutador.** src/pages/WorkflowsPage.tsx:176-184 e exatamente o trecho citado: sem try/catch, sem toast, e todo o corpo dentro de `if (id.includes('-'))`. O botao e src/components/workflows/WorkflowListTab.tsx:80 `onClick={() => onToggleStatus(wf.id)}` — a promise rejeitada nao e tratada em lugar nenhum (nao ha mutation nem hook com toast no caminho). src/services/workflowsService.ts:215-221 confirma `if (error) throw error`. Com a tabela vazia a lista cai nos templates t1..t4 (sem hifen), entao o clique nao faz nada e nao avisa nada — reproduzivel sem depender de falha de RLS. A auditoria de design so registra o icone sem nome (docs/auditoria-design/AUDITORIA.md:165, P3), nao a ausencia de tratamento/retorno.

### Badge de lacunas e as listas mostram no máximo 50 linhas como se fosse o total

`src/services/knowledgeManagementService.ts:267`

**Defeito.** listQueryGaps, listArticles e listHelpCenters cortam em KB_PAGE_SIZE=50 (linhas 267, 99, 40) e a tela não pagina nem mostra o total. O badge da aba Lacunas conta as linhas carregadas (`gaps.filter(g => g.status === 'open').length`, KnowledgeManagementPage.tsx:161), então ele satura em 50 e é apresentado como o número de lacunas abertas.

**O que o usuário vê.** Uma base com 120 lacunas abertas mostra "Lacunas 50" e lista 50; artigo nº 51 de uma base não existe para a tela — não há "mostrando 50 de 120", nem botão de próxima página, nem busca que alcance o resto.

**Evidência.** src/services/knowledgeManagementService.ts:267 `.limit(KB_PAGE_SIZE)` (e :99, :40) com :10 `export const KB_PAGE_SIZE = 50;` | consumo em src/pages/KnowledgeManagementPage.tsx:160-162 `<Badge variant="secondary">{gaps.filter((g: DbRow) => g.status === 'open').length}</Badge>`

**Correção.** Pedir `{ count: 'exact' }` nessas três listagens, devolver `{ data, total }` (padrão que listKnowledgeBases já usa, knowledgeService.ts:122-128) e exibir "50 de N" + paginação, ou ao menos usar o count no badge.

**Refutador.** knowledgeManagementService.ts:10 `export const KB_PAGE_SIZE = 50;` e os três `.limit(KB_PAGE_SIZE)` em :40 (listHelpCenters), :99 (listArticles) e :267 (listQueryGaps); nenhuma dessas três usa o helper `lerTudo` (:17-31) nem devolve count. Badge em KnowledgeManagementPage.tsx:160-162 `{gaps.filter((g: DbRow) => g.status === 'open').length}` — conta só as linhas carregadas, e não há botão de página nem 'N de M' em lugar nenhum do arquivo. Não é 'não implementado de propósito': o comentário do próprio service (:12-16) diz que paginar em tela é errado justamente quando a contagem é exibida ('N respostas viraria o tamanho da página') — e o badge de lacunas é exatamente esse caso, feito com limit.

### Inventario corta em 50 linhas sem aviso, enquanto o KPI conta todos

`src/services/vendorRiskService.ts:88`

**Defeito.** listVendors aplica .limit(GRC_PAGE_SIZE) = 50 (vendorRiskService.ts:10, :88) e a pagina renderiza a tabela sem paginacao nem rodape de contagem (VendorsPage.tsx:265-385). Ja os MetricCard vem de get_vendor_summary, que conta a tabela inteira.

**O que o usuário vê.** Workspace com 80 fornecedores: o card diz 'Ativos 80' e a tabela lista 50, sem nenhuma indicacao de corte. Os 30 que faltam nao aparecem em filtro nenhum (os filtros rodam em memoria sobre o array ja truncado, :145-155), inclusive o filtro 'Reviews atrasados', cujo contador entre parenteses conta apenas os 50 carregados.

**Evidência.** src/services/vendorRiskService.ts:88 `.order('name', { ascending: true }).limit(GRC_PAGE_SIZE);`; src/pages/VendorsPage.tsx:157 `const overdueCount = useMemo(() => vendors.filter(isReviewOverdue).length, [vendors]);`; :250 `Reviews atrasados{overdueCount > 0 ? ` (${overdueCount})` : ''}`.

**Correção.** Devolver o count total do Supabase (select('*', { count: 'exact' })) e mostrar 'mostrando 50 de N' com paginacao, ou no minimo um aviso quando vendors.length === GRC_PAGE_SIZE.

**Refutador.** vendorRiskService.ts:10 `const GRC_PAGE_SIZE = 50;` e :88 `.order('name', { ascending: true }).limit(GRC_PAGE_SIZE);`. A pagina nao tem paginacao nem contagem total: li :256-386, a tabela renderiza `filtered.map` e acaba. Filtros sao em memoria sobre o array truncado (:140-155) e `overdueCount` tambem (:157). O resumo conta a tabela inteira: 20260905140000:115-120 usa COUNT(*) sem limite. CORRIJO UM PONTO DA EVIDENCIA: a linha :250 citada e o botao de filtro, que mostra `(${overdueCount})` sem qualificar; ja o MetricCard de :188-193 qualifica com 'na lista atual'. O defeito (50 silencioso vs KPI total) continua de pe.

### Falha de RLS/permissão nas consultas do cerebro-brain vira "grafo vazio" com HTTP 200

`supabase/functions/cerebro-brain/index.ts:132`

**Defeito.** Na action `knowledge_graph` as seis leituras desestruturam só `data` e jogam `error` fora (`index.ts:132, 145, 150, 163, 169, 177, 191`), e logo abaixo cada laço usa `|| []`. Qualquer negativa de RLS, grant ausente ou tabela não aplicada devolve `data = null` sem lançar, e a função responde `200 {nodes: [], edges: []}` (`index.ts:205-207`). Na página isso é indistinguível de banco vazio: `isError` nunca fica true, os KPIs mostram 0 e o card Mapa cai no texto de estado vazio.

**O que o usuário vê.** A policy de `knowledge_entities`/`knowledge_relations` (migration 20260724000005_rls_knowledge_graph.sql) não casa com o papel do usuário, ou a migration não foi aplicada no banco apontado — cenário medido como real neste repo (ESTADO-ATUAL.md §2.2: 210 de 215 tabelas vazias). A tela não mostra erro nenhum: exibe "Entidades 0 · Relações 0" e "Nenhuma entidade no grafo deste workspace ainda. Agentes, bases e ferramentas aparecem aqui assim que forem criados." — ou seja, apresenta falta de permissão como medição de que o workspace está vazio, e o dono conclui que é só cadastrar.

**Evidência.** supabase/functions/cerebro-brain/index.ts:132-135 `const { data: agents } = await supabase.from('agents').select('id, name, avatar_emoji, status'); for (const a of agents || []) {` (mesmo padrão em :145-146, :150-153, :163-165, :169-172, :177-180, :191-194) e :205 `return new Response(JSON.stringify({ nodes, edges }), {` sem status de erro. Lado da tela: src/pages/KnowledgeGraphPage.tsx:49-56 (`useQuery` só erra se `invokeCerebroBrain` lançar) + :169-173 `) : nodes.length === 0 ? (<p ...>Nenhuma entidade no grafo deste workspace ainda...` + :134 `{nodes.length}`. O service só lança em erro HTTP: src/services/cerebroService.ts `const { data, error } = await supabaseExternal.functions.invoke('cerebro-brain', { body }); if (error) throw error;`.

**Correção.** Na action `knowledge_graph`, capturar o erro de cada select e devolver junto: trocar `const { data: agents } = ...` por `const { data: agents, error: eAgents } = ...` e acumular `if (eAgents) falhas.push('agents')`, respondendo `{ nodes, edges, falhas }`; na página, quando `data.falhas?.length`, renderizar o mesmo Card de `isError` (KnowledgeGraphPage.tsx:116-128) dizendo quais objetos não puderam ser lidos, em vez do texto de vazio.

**Refutador.** Conferi os dois lados. Edge: cerebro-brain/index.ts:132, :145, :150, :163, :169-171, :177-179 e :191-193 desestruturam só `data` (ex.: `const { data: agents } = await supabase.from('agents').select('id, name, avatar_emoji, status');`), cada laço usa `|| []`, e :205 responde `JSON.stringify({ nodes, edges })` sem status de erro. Tela: KnowledgeGraphPage.tsx:49-56 só vira isError se `invokeCerebroBrain` lançar, e cerebroService.ts:77-81 `const { data, error } = await supabaseExternal.functions.invoke('cerebro-brain', { body }); if (error) throw error;` — erro só de HTTP. Resultado: tabela não aplicada ou grant ausente em agents/knowledge_bases/tool_integrations/workflows produz 200 com nodes vazio, e a tela mostra KPI "Entidades 0" (:134) e o texto "Nenhuma entidade no grafo deste workspace ainda" (:169-173) — falha apresentada como medição. Corrijo a gravidade de alto para médio por um motivo que o achado erra: negativa de RLS por policy que não casa NÃO gera error no PostgREST, ela filtra linhas e devolve [] — ou seja, repassar o erro resolve só o caso de objeto ausente/grant negado, não o caso de RLS que o achado cita como principal. Não encontrei esse ponto documentado em docs/ (P3 documenta só o escopo de workspace ignorado).

## P3 — baixo

### Banner "Contexto restaurado do link" aparece em qualquer visita normal

`src/pages/AgentVersioningPage.tsx:442`

**Defeito.** A condição do banner inclui `selectedId`, mas o efeito de seeding da linha 233-240 grava `sel=<versão mais recente>` na URL em toda primeira carga em que nenhuma seleção existe. Resultado: `selectedId` está sempre preenchido e o banner sempre renderiza.

**O que o usuário vê.** O usuário navega pelo menu até o versionamento de um agente (sem nenhum link compartilhado) e lê "Contexto restaurado do link · seleção: 3f9a1c2b…" com um botão "Limpar contexto", sugerindo que chegou ali por um link de outra pessoa.

**Evidência.** src/pages/AgentVersioningPage.tsx:233-239 `if (!selectedId) { updateParams((p) => { p.set('sel', versions[0].id); }, { replace: true }); }`; :442 `{(runId || focusId || highlightId || selectedId) && (` → :450 `Contexto restaurado do link`.

**Correção.** Condicionar o banner apenas a contexto que veio mesmo da URL de entrada (`runId || focusId || highlightId`, ou um `sel` capturado antes do seeding), em vez de `selectedId`.

**Refutador.** AgentVersioningPage.tsx:442 `{(runId || focusId || highlightId || selectedId) && (` → :450 "Contexto restaurado do link". Li o efeito inteiro (:207-240): guarda só `if (versions.length === 0) return;` (:208) e, sem focus, cai em :233-239 `if (!selectedId) { updateParams((p) => { p.set('sel', versions[0].id); }, { replace: true }); }`. Ou seja, em qualquer agente com ao menos uma versão o `sel` é semeado na primeira carga e o banner passa a renderizar sempre, inclusive com o botão "Limpar contexto" (:495-499). Texto mentiroso, sem perda de dado — baixo confere.

### Histórico corta em 30 execuções sem aviso nem paginação, e o número vira o rótulo da aba

`src/pages/IncidentPlaybooksPage.tsx:94`

**Defeito.** A página pede `listRuns(wid, 30)` (src/pages/IncidentPlaybooksPage.tsx:94 e 107) e o service aplica `.limit(limit)` (src/services/incidentService.ts:100-108). O rótulo da aba imprime esse recorte como se fosse a contagem: `Histórico ({runs.length})` (320). Não há paginação, "carregar mais" nem indicação de corte. O mesmo vale para `listPlaybooks`, com `.limit(GRC_PAGE_SIZE)` = 50 (incidentService.ts:67) e o rótulo `Playbooks ({playbooks.length})` (316).

**O que o usuário vê.** Workspace com 120 execuções registradas. A aba diz "Histórico (30)" e lista 30 cartões; as outras 90 são inalcançáveis pela tela. Numa análise pós-incidente o usuário conclui que o playbook rodou 30 vezes, enquanto o cartão do playbook mostra `run_count` bem maior (350) — dois números conflitantes na mesma tela.

**Evidência.** src/pages/IncidentPlaybooksPage.tsx:94 → `const [pb, rn] = await Promise.all([listPlaybooks(wid), listRuns(wid, 30)]);`; :320 → `Histórico ({runs.length})`; :350 → `{pb.run_count} execuções`. Service: src/services/incidentService.ts:100-107 → `.order('started_at', { ascending: false }).limit(limit)` e :67 → `.order('created_at', { ascending: false }).limit(GRC_PAGE_SIZE)` com `GRC_PAGE_SIZE = 50` (:11).

**Correção.** Rotular o recorte (`Histórico (últimas {runs.length})`) e adicionar um botão "Carregar mais" que chame `listRuns(workspaceId, runs.length + 30)`.

**Refutador.** Os números batem: src/pages/IncidentPlaybooksPage.tsx:94 e :107 chamam `listRuns(wid, 30)`; src/services/incidentService.ts:100-106 aplica `.order('started_at', { ascending: false }).limit(limit)`; `listPlaybooks` usa `.limit(GRC_PAGE_SIZE)` com GRC_PAGE_SIZE=50 (:11, :67). Os rótulos são `Playbooks ({playbooks.length})` (:316) e `Histórico ({runs.length})` (:320), e o cartão mostra `{pb.run_count} execuções` (:350) — os dois números podem divergir na mesma tela, e não há paginação nem 'carregar mais'. Duas ressalvas que derrubam a gravidade: a tela em momento algum escreve 'total', o rótulo é a contagem do que está carregado; e o teto é decisão deliberada e documentada (comentário em incidentService.ts:6-10 e etapa 261 em docs/auditoria-2026-12-14/itens.csv:2129, 'GRC e resiliência: ~40 listagens em 18 services', incluindo incidentService). O defeito que resta é só a ausência de rótulo de recorte — baixo.

### Checkboxes sem nome acessível numa grade que apaga dados

`src/pages/KnowledgeDecayPage.tsx:264`

**Defeito.** Os checkboxes de linha (:264-268) e o de "selecionar todos" (:247-250) não têm `aria-label`, `id`+`<label>` nem texto interno; o componente base é um `CheckboxPrimitive.Root` sem rótulo padrão (src/components/ui/checkbox.tsx:11-22). O texto ao lado (:251-253) e o nome do item (:271-273) não estão associados ao controle.

**O que o usuário vê.** Quem usa leitor de tela navega pela lista e ouve só "checkbox, não marcado" repetido dezenas de vezes, sem saber qual memória está marcando, e em seguida aciona um botão "Arquivar (N)" que apaga em definitivo. Não há como auditar a seleção pelo áudio.

**Evidência.** src/pages/KnowledgeDecayPage.tsx:264-268: `<Checkbox checked={selected.has(item.id)} onCheckedChange={() => toggle(item.id)} className="mt-1" />` (sem aria-label); :247-250: `<Checkbox checked={...} onCheckedChange={toggleAll} />` seguido de um `<span>` solto em :251. Componente — src/components/ui/checkbox.tsx:11-22: `<CheckboxPrimitive.Root ref={ref} className={cn(...)} {...props}>` com apenas um `Indicator` com ícone.

**Correção.** Passar `aria-label={\`Selecionar ${item.name || 'item sem título'}\`}` no checkbox de linha e `aria-label="Selecionar todos os itens visíveis"` no do cabeçalho (ou usar `id` + `htmlFor` no span existente).

**Refutador.** Confirmado. KnowledgeDecayPage.tsx:264-268 `<Checkbox checked={selected.has(item.id)} onCheckedChange={() => toggle(item.id)} className="mt-1" />` sem aria-label/id, e :247-250 o de cabeçalho idem, com o texto solto num `<span>` em :251-253 (sem htmlFor). O componente base não supre rótulo: src/components/ui/checkbox.tsx:11-22 é `CheckboxPrimitive.Root` com apenas um `Indicator` + ícone `Check`, nenhum aria-label padrão. O nome do item fica em `<span>` irmão (:271-273), fora do controle. Efeito real: role=checkbox sem accessible name numa lista cujo botão (:216-224) dispara DELETE.

### Botão de excluir artigo sem nome acessível, dentro de linha que também é botão

`src/pages/KnowledgeManagementPage.tsx:307`

**Defeito.** O botão que exclui o artigo tem como conteúdo apenas o caractere `×` e nenhum aria-label/sr-only (linhas 307-321). Ele é o último foco dentro de uma linha que é `role="button" tabIndex={0}` (linhas 279-285), então a ação destrutiva está na ordem de tabulação anunciada só como "×, botão".

**O que o usuário vê.** Quem navega por teclado/leitor de tela tabula pela lista de artigos e ouve "×, botão" sem saber que aquilo exclui o artigo; pressionando Enter cai no `confirm('Excluir artigo?')` — o único aviso. O mesmo controle também não diz de qual artigo é.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:307-321 `<Button size="sm" variant="ghost" onClick={...}>×</Button>` (sem aria-label) · :277-285 `<div ... role="button" tabIndex={0} onClick={...} onKeyDown={onActivateKey(...)}>`

**Correção.** Adicionar `aria-label={`Excluir artigo ${a.title ?? ''}`}` no Button (e trocar `×` por um ícone com `aria-hidden`).

**Refutador.** KnowledgeManagementPage.tsx:307-321: `<Button size="sm" variant="ghost" onClick={...}>×</Button>` — conteúdo só o caractere × e nenhum aria-label/sr-only/title; a linha que o contém é :277-285 `<div ... role="button" tabIndex={0} onClick=... onKeyDown={onActivateKey(...)}>`, então o controle destrutivo entra na ordem de tabulação anunciado apenas como '×, botão', sem dizer de qual artigo. Rebaixo para baixo: existe o `confirm('Excluir artigo?')` de :312 antes da exclusão, que limita o dano ao ativar por engano.

### "Visitar" em Help Center de rascunho abre uma página "não encontrado"

`src/pages/KnowledgeManagementPage.tsx:216`

**Defeito.** O botão "Visitar" abre `/help/${hc.slug}` em nova aba para qualquer card, inclusive os marcados "Rascunho". A rota pública resolve o slug por getHelpCenterBySlug, que filtra `.eq('is_published', true)` (knowledgeManagementService.ts:45-53), então o destino de um rascunho é sempre o texto "Help Center não encontrado."

**O que o usuário vê.** O operador cria o Help Center, clica em "Visitar" antes de publicar e recebe "Help Center não encontrado." numa aba nova — conclui que a criação falhou, quando só faltava clicar em "Publicar" ao lado.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:216-224 `onClick={() => window.open(`/help/${hc.slug}`, '_blank')}` (sem checar hc.is_published) | outro lado: src/services/knowledgeManagementService.ts:48-51 `.eq('slug', slug).eq('is_published', true).maybeSingle()` e src/pages/PublicHelpCenterPage.tsx:60 `Help Center não encontrado.`

**Correção.** `disabled={!hc.is_published}` no botão Visitar, com title explicando que é preciso publicar primeiro.

**Refutador.** KnowledgeManagementPage.tsx:216-224 `onClick={() => window.open(`/help/${hc.slug}`, '_blank')}` — renderizado para todo card, inclusive os com badge 'Rascunho' (:206-208), sem checar hc.is_published. Outro lado: knowledgeManagementService.ts:48-51 `.eq('slug', slug).eq('is_published', true).maybeSingle()` devolve null (não erro) para rascunho, e PublicHelpCenterPage.tsx:57-62 renderiza 'Help Center não encontrado.' nesse caso — o QueryErrorState de :53 só cobre erro, não null. A rota /help/:slug existe (App.tsx:272-275), então o cenário é alcançável.

### Edge kb-analyze-gaps tem um retorno com outro formato: o toast vira "undefined lacunas encontradas"

`src/pages/KnowledgeManagementPage.tsx:339`

**Defeito.** A tela lê `res.gaps_recorded` e `res.suggestions_generated`. O retorno normal da edge devolve esses nomes (kb-analyze-gaps/index.ts:167-171), mas há um early return com outro contrato: `{ inserted: 0, open_gaps: 0 }` (linha 74-77), alcançado quando a leitura de workspace_members não traz linhas — e essa leitura ignora o erro (`const { data: members } = await supabase...`, sem checar error, linhas 68-72).

**O que o usuário vê.** Se a leitura de membros falhar, a edge responde 200 com o formato antigo e a tela mostra um toast de SUCESSO: "undefined lacunas encontradas, undefined sugestões geradas". O dono lê como se a análise tivesse rodado.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:339-341 `toast.success(`${res.gaps_recorded} lacunas encontradas, ${res.suggestions_generated} sugestões geradas`)` | outro lado: supabase/functions/kb-analyze-gaps/index.ts:74-77 `return new Response(JSON.stringify({ inserted: 0, open_gaps: 0 })...` vs :167-171 `{ analyzed, gaps_recorded, suggestions_generated }`

**Correção.** Na edge, padronizar o early return para `{ analyzed: 0, gaps_recorded: 0, suggestions_generated: 0 }` e propagar o erro do select de workspace_members; na tela, tratar valor ausente (`res?.gaps_recorded ?? 0`).

**Refutador.** Li a edge inteira. kb-analyze-gaps/index.ts:66-69 `const { data: members } = await supabase.from('workspace_members').select('user_id').eq('workspace_id', baseWorkspaceId);` sem checar error; :71-75 `if (memberIds.length === 0) return new Response(JSON.stringify({ inserted: 0, open_gaps: 0 }), ...)` com status 200, contra o contrato de :178-187 `{ analyzed, gaps_recorded, suggestions_generated }`. Tela: KnowledgeManagementPage.tsx:338-341 chama analyzeQueryGaps e imprime `${res.gaps_recorded} lacunas encontradas, ${res.suggestions_generated} sugestões geradas` dentro de toast.success. knowledgeManagementService.ts:275-279 só lança quando `functions.invoke` devolve error — um 200 passa. O try/catch de :343-345 não ajuda: não há exceção. Baixo porque o caminho exige erro na leitura de membros (a edge usa service_role, sem RLS, e o chamador já passou por validateWorkspaceMembership em :54-62, logo há pelo menos uma linha em condições normais).

### Chunks com embedding "failed" sao contados pelo service e nunca mostrados na tela

`src/pages/KnowledgePage.tsx:637`

**Defeito.** `getChunkEmbeddingStats` devolve `{ done, pending, failed }` (src/services/knowledgeService.ts:161), mas o painel so renderiza `chunkStats.done` ("Sincronizados", linha 641-644) e `chunkStats.pending` ("Na Fila", linha 652-655). O campo `failed` e lido do banco e descartado, enquanto o cabecalho do card promete "Estatisticas em tempo real do processamento de embeddings" (linha 631).

**O que o usuário vê.** Toda a fila de embeddings falha. A tela mostra "Na Fila: 0" e "Sincronizados: 0" com o selo verde "Nominal" nos indices (linha 684) — o dono le isso como "nada pendente, tudo certo" e so descobre que a ingestao quebrou quando um agente responder sem contexto.

**Evidência.** src/services/knowledgeService.ts:161 — `return { done: done.count ?? 0, pending: pending.count ?? 0, failed: failed.count ?? 0 };` | src/pages/KnowledgePage.tsx:637-661 — apenas dois blocos, `{chunkStats.done.toLocaleString()}` e `{chunkStats.pending.toLocaleString()}`; nenhuma referencia a `chunkStats.failed` no arquivo.

**Correção.** Acrescentar no grid da linha 638 um terceiro bloco com `chunkStats.failed` em destaque destrutivo quando `> 0`.

**Refutador.** knowledgeService.ts:161 devolve os tres campos (`failed` inclusive) e KnowledgePage.tsx so le dois: grep de `chunkStats` no arquivo da 614, 637, 642 (`done`) e 653 (`pending`) — nenhuma ocorrencia de `.failed`. O selo "Nominal" de :682-687 e hardcoded por indice, confirmado. Baixei de medio para baixo por duas razoes que conferi: hoje a producao tem 0 chunks com `embedding_status='failed'` (contagem direta no banco oficial qdlnzopxrlsoljcrcmzv: chunks=2, failed=0, knowledge_bases=0, vector_indexes=0), e o painel nao rotula nada como total — e omissao de informacao, nao numero falso.

### Listagem de bases limitada a 50 sem aviso: busca e contagem cobrem so a primeira pagina

`src/pages/KnowledgePage.tsx:85`

**Defeito.** A pagina chama `listKnowledgeBases()` sem argumentos (linha 85), e o service aplica `.range(offset, offset + limit - 1)` com `PAGE_DEFAULT = 50` (src/services/knowledgeService.ts:12,121-126). O `total` devolvido pelo service (linha 128) e ignorado — a pagina so usa `kbsResult?.data` (linha 87) — e nao ha paginacao nem aviso de recorte na UI. A busca da linha 95 filtra apenas o array ja carregado.

**O que o usuário vê.** Com 60 bases cadastradas, o dono ve 50 e nada indica que faltam 10. Pesquisando pelo nome de uma das 10 restantes, a tela responde "Vacuo de Informacao Detectado / Sua infraestrutura RAG ainda nao possui bases de dados ativas" (linhas 345-350), como se a base nao existisse.

**Evidência.** src/pages/KnowledgePage.tsx:85 — `queryFn: () => listKnowledgeBases(),` | src/pages/KnowledgePage.tsx:87 — `const knowledgeBases = kbsResult?.data ?? [];` (o `total` nao e usado em lugar nenhum do arquivo) | src/services/knowledgeService.ts:121-128 — `.range(offset, offset + limit - 1); ... return { data: data ?? [], total: count ?? (data ?? []).length };` com `PAGE_DEFAULT = 50` (linha 12).

**Correção.** Usar `kbsResult?.total` para exibir "mostrando N de TOTAL" e paginar (ou subir o limite) quando `total > data.length`; e distinguir o vazio por busca do vazio real no ramo da linha 340.

**Refutador.** O codigo e o que o achado diz: KnowledgePage.tsx:85 `listKnowledgeBases()` sem argumentos; knowledgeService.ts:12 `PAGE_DEFAULT = 50` e :126 `.range(offset, offset + limit - 1)`; :128 devolve `total`, e a pagina usa so `kbsResult?.data` (:87) — `total` nao aparece em nenhum ponto do arquivo. A busca de :95 filtra o array ja carregado. Mas a gravidade esta inflada: nao ha nenhum rotulo de "total" na tela (o criterio 7 nao se aplica), e a producao tem 0 bases cadastradas (contagem no banco oficial), entao o cenario de 60 bases e latente, nao observado. Vale notar que o limite de 50 e decisao deliberada e registrada (docs/qa/05-PROGRESSO.md:746, etapa 254: "forma canonica da etapa 249: limit = 50 com offset"); o que nao esta registrado la e a falta de paginacao/aviso na UI — por isso nao derrubo, so rebaixo.

### Base excluida some da lista mas continua listada como indice vetorial "Nominal"

`src/pages/KnowledgePage.tsx:98`

**Defeito.** `handleDelete` (linhas 98-107) faz `refetch()` da lista e invalida apenas `['admin','knowledge_bases']`. As queries `['vector_indexes']` e `['chunk_embedding_stats']` do painel lateral (linhas 608-617) nao sao invalidadas e tem `staleTime` de 5 minutos (src/App.tsx:172), entao continuam servindo o cache antigo.

**O que o usuário vê.** O dono confirma a "Decomposicao" de uma base; o card some da grade e aparece o toast de sucesso, mas no painel lateral o indice daquela base continua aparecendo com o selo verde "Nominal" e as contagens de chunks nao mudam. Ele nao sabe se a exclusao limpou o indice ou nao.

**Evidência.** src/pages/KnowledgePage.tsx:100-103 — `await deleteKnowledgeBase(id); toast.success('Base removida com sucesso'); refetch(); queryClient.invalidateQueries({ queryKey: ['admin', 'knowledge_bases'] });` | src/pages/KnowledgePage.tsx:608-617 — queryKeys `['vector_indexes']` e `['chunk_embedding_stats']` | src/App.tsx:172 — `staleTime: 5 * 60 * 1000`.

**Correção.** Acrescentar em handleDelete a invalidacao de `['vector_indexes']` e `['chunk_embedding_stats']`.

**Refutador.** KnowledgePage.tsx:100-103 confirma: `refetch()` + invalidate so de `['admin','knowledge_bases']`. As queries do painel lateral sao `['vector_indexes']` (:608-611) e `['chunk_embedding_stats']` (:614-617), nunca invalidadas; App.tsx:172 `staleTime: 5 * 60 * 1000` e :179 `refetchOnWindowFocus: false`, entao o cache velho fica servindo. Conferi tambem que DangerousActionDialog nao compensa: grep por `invalidateQueries`/`queryClient` em src/components/rbac/DangerousActionDialog.tsx = nenhuma ocorrencia, so o `await onConfirm(...)` de :150. E conferi o banco, porque se nao houvesse cascade a linha do indice continuaria valida e o achado cairia: supabase/migrations/20261126234500_objetos_raiz_tipos_e_colunas.sql:2787 tem `REFERENCES public.knowledge_bases(id) ON DELETE CASCADE`, logo a linha some mesmo no banco e a tela mostra fantasma. Baixo: producao tem 0 vector_indexes, e `indexes.length > 0` (:668) esconde o bloco hoje.

### Botao "Filtros" nao abre nada quando todas as bases tem o mesmo status

`src/pages/KnowledgePage.tsx:312`

**Defeito.** O painel de filtros so renderiza se `showFilters && statuses.length > 1` (linha 312), onde `statuses` sai dos status distintos das bases carregadas (linhas 91-93). O botao, porem, e sempre clicavel e muda de variante/`aria-expanded` ao ser apertado (linhas 299-308).

**O que o usuário vê.** Com todas as bases "active" (caso mais comum), o dono clica em "Filtros", o botao fica destacado e com aria-expanded="true", e nada aparece na tela. Para quem usa leitor de tela, o estado anunciado e "expandido" sem nenhuma regiao expandida.

**Evidência.** src/pages/KnowledgePage.tsx:312 — `{showFilters && statuses.length > 1 && (` | src/pages/KnowledgePage.tsx:299-305 — `<Button variant={showFilters ? 'secondary' : 'outline'} ... aria-expanded={showFilters} aria-label="Mostrar ou ocultar filtros">`

**Correção.** Desabilitar o botao (ou nao renderiza-lo) quando `statuses.length <= 1`, ou exibir o grupo com a mensagem de que nao ha outro status para filtrar.

**Refutador.** KnowledgePage.tsx:312 `{showFilters && statuses.length > 1 && (` e :299-305 o botao sempre habilitado com `variant={showFilters ? 'secondary' : 'outline'}` e `aria-expanded={showFilters}`. `statuses` vem de :91-93 (status distintos das bases carregadas). Verifiquei que nada mais na tela reage a `showFilters`: a unica outra leitura e :96, e com `filterStatus` em 'all' (estado inicial, :74) o filtro e no-op. Com 0 ou 1 status o clique muda so a aparencia do proprio botao e anuncia "expandido" sem regiao. Hoje e o caso garantido: 0 bases na producao, logo `statuses.length === 0`.

### Rodape do card de base e um "botao" focavel sem nome e sem acao

`src/pages/KnowledgePage.tsx:415`

**Defeito.** A faixa que agrupa "Configurar" e a lixeira recebe `role="button"`, `tabIndex={0}` e `onKeyDown={handleKeyboardClick}`, mas seu unico `onClick` e `(e) => e.stopPropagation()` (linhas 415-421). `handleKeyboardClick` dispara `e.currentTarget.click()` (src/lib/a11y.ts:22-29), que so executa o stopPropagation — nada acontece. Alem disso o elemento nao tem texto nem aria-label, e contem botoes reais dentro de um role="button".

**O que o usuário vê.** Navegando por teclado, o dono passa por uma parada extra em cada card; o leitor de tela anuncia "botao" sem nome e pressionar Enter nao faz nada. Em 12 bases sao 12 paradas mortas antes de chegar em "Configurar".

**Evidência.** src/pages/KnowledgePage.tsx:415-421 — `<div role="button" tabIndex={0} onKeyDown={handleKeyboardClick} className="bg-secondary/10 ..." onClick={(e) => e.stopPropagation()}>` | src/lib/a11y.ts:22-29 — `e.preventDefault(); e.currentTarget.click();`

**Correção.** Remover `role="button"`, `tabIndex={0}` e `onKeyDown` da div da linha 415, deixando so o `onClick` com stopPropagation (os botoes internos ja sao focaveis).

**Refutador.** KnowledgePage.tsx:415-421 confirmado linha a linha: `role="button" tabIndex={0} onKeyDown={handleKeyboardClick}` e `onClick={(e) => e.stopPropagation()}` como unico onClick. src/lib/a11y.ts:23-29 — `handleKeyboardClick` faz `e.preventDefault(); e.currentTarget.click();`, e o click do proprio elemento so chama stopPropagation, entao Enter/Espaco nao fazem nada. O div nao tem texto proprio nem aria-label, e esta dentro do card que tambem e `role="button" tabIndex={0}` (:357-363, esse usando `onActivateKey`, que funciona). Parada de tabulacao extra e sem nome por card — efeito real, mas nao destrutivo: baixo.

### Cartao 'System Health' mostra OK em verde antes de qualquer medicao

`src/pages/ObservabilityOTelPage.tsx:141`

**Defeito.** Enquanto `health` e `undefined` (primeiro carregamento, refetch inicial), o cartao resolve `health?.status?.toUpperCase() || 'OK'` e `statusColor(health?.status || 'ok')`, ou seja, exibe 'OK' em verde esmeralda (:141-145 com o switch de :42-56) sem ter recebido resposta alguma da edge. A query de health nao expoe `isLoading` nem `isError` na pagina (:36-40).

**O que o usuário vê.** Usuario abre a pagina com a edge `health-check` fora do ar: por um momento ve 'OK · Node-level Status' em verde e so depois o valor muda para 'DOWN'. Se a invocacao demorar, o verde fica na tela o tempo todo — afirmando saude onde nao houve medicao.

**Evidência.** src/pages/ObservabilityOTelPage.tsx:141 — `value={health?.status?.toUpperCase() || 'OK'}`; :144 — `color={statusColor(health?.status || 'ok')}`; :42-47 — `case 'ok': case 'healthy': return 'text-nexus-emerald';`; :36-40 — useQuery sem `isLoading`/`isError`.

**Correção.** Usar um neutro enquanto nao ha dado: `value={health?.status?.toUpperCase() ?? '—'}` e `color={health ? statusColor(health.status) : 'text-muted-foreground'}`.

**Refutador.** Unico do lote que sustento. Conferi as duas pontas: ObservabilityOTelPage.tsx:141 `value={health?.status?.toUpperCase() || 'OK'}` e :144 `color={statusColor(health?.status || 'ok')}`, com o switch de :42-47 devolvendo `text-nexus-emerald` para 'ok'; a query de :36-40 nao expoe `isLoading`/`isError`. Como healthService.getSystemHealth nunca lanca (retorna DOWN_SNAPSHOT, healthService.ts:27-33,53,67), nao ha retry nem erro — mas enquanto a invocacao esta pendente `health` e `undefined` e o cartao afirma 'OK' em verde sem medicao. Rebaixo de medio para baixo: a janela e a de uma invocacao da edge (depois o valor vira DOWN), nao um estado permanente. Nao achei registro deste default em docs/ — D1-O01 cita o fallback 142ms e os numeros fixos, nao o 'OK'; D1-C05 cobre a ausencia de isError de forma generica.

### Chip de tipo de falha no cabeçalho: clique sem efeito quando sobra um só modo

`src/pages/SLODashboard.tsx:2261`

**Defeito.** `toggleFailureMode` devolve o estado anterior quando a remoção esvaziaria o conjunto (linhas 331-332). Os botões da legenda tratam isso: ficam `disabled` com o título "Mantenha pelo menos um tipo selecionado" (linhas 2506, 2512-2518). Os chips equivalentes do cabeçalho não: continuam clicáveis, com `aria-pressed=true`, e o clique simplesmente não faz nada.

**O que o usuário vê.** Usuário desliga três dos quatro tipos de falha pelos chips "Tipos de falha:" e clica no último para também desligá-lo. Nada acontece e nenhuma mensagem explica por quê — o mesmo botão na legenda abaixo aparece desabilitado com a explicação.

**Evidência.** src/pages/SLODashboard.tsx:325-334 `if (next.size === 0) return prev;` · :2261-2274 `<button key={mode} type="button" onClick={() => toggleFailureMode(mode)} title={FAILURE_MODE_META[mode].description} aria-pressed={active} ...>` (sem `disabled`) · :2506 `const isLastEnabled = enabled && failureModes.size === 1;` + :2512 `disabled={isLastEnabled}` na legenda.

**Correção.** Replicar o guard do chip da legenda no do cabeçalho: calcular `const isLastEnabled = active && failureModes.size === 1;` e passar `disabled={isLastEnabled}` com o mesmo `title`.

**Refutador.** Conferi os dois controles. Guard em :325-334 `if (next.size === 0) return prev;`. Chips do cabeçalho :2258-2275: `<button key={mode} type="button" onClick={() => toggleFailureMode(mode)} title={FAILURE_MODE_META[mode].description} aria-pressed={active} ...>` — sem `disabled` e sem título alternativo. Legenda :2505-2512: `const isLastEnabled = enabled && failureModes.size === 1;` + `disabled={isLastEnabled}` + `title` 'Mantenha pelo menos um tipo selecionado'. São 4 modos (src/lib/slo/failureModes.ts:19-26: error, critical, latency, tool), então o cenário 'três dos quatro' está correto. Efeito: clique silenciosamente inerte no chip de cima; baixo, porque o mesmo botão na legenda logo abaixo explica.

### Badge 'N Ativas' conta também as chaves revogadas

`src/pages/SecurityPage.tsx:114`

**Defeito.** `listApiKeys` traz todas as linhas de `api_keys`, sem filtro por `is_active` (securityService.ts:14-19). A página renderiza o badge `{keys.length} Ativas` (SecurityPage.tsx:114-116) usando a lista inteira, enquanto o próprio card distingue ativa de revogada pelo pontinho verde/vermelho (SecurityPage.tsx:198-204) e esconde o botão de revogar das inativas (:207).

**O que o usuário vê.** Workspace com 1 chave viva e 4 revogadas: o cabeçalho da seção mostra '5 Ativas'. O dono acredita ter 5 integrações autenticando e investiga chaves que já estão mortas.

**Evidência.** securityService.ts:14-19 `.select('id, name, key_prefix, scopes, is_active, last_used_at, created_at').order('created_at', ...)` — sem `.eq('is_active', true)` · SecurityPage.tsx:114-116 `{keys.length} Ativas` · SecurityPage.tsx:201 `k.is_active ? 'bg-nexus-emerald' : 'bg-destructive'` prova que a lista contém inativas.

**Correção.** Trocar por `{keys.filter(k => k.is_active).length} Ativas`.

**Refutador.** Verdadeiro no código: src/services/securityService.ts:14-19 seleciona `id, name, key_prefix, scopes, is_active, last_used_at, created_at` sem `.eq('is_active', true)`; src/pages/SecurityPage.tsx:114-116 renderiza `{keys.length} Ativas` com a lista inteira; e :198-204 (`k.is_active ? 'bg-nexus-emerald' : 'bg-destructive'`) mais :207 (`{k.is_active && (`, que esconde o botão de revogar das inativas) provam que a lista contém inativas. Rebaixei de medio para baixo: `public.api_keys` tem 0 linhas, então o badge mostra «0 Ativas» hoje; o erro só aparece depois de existir pelo menos uma chave revogada.

### Campo 'Nome da Organização' não pode ser apagado

`src/pages/SettingsPage.tsx:236`

**Defeito.** O input é controlado por `value={orgName || workspace?.name || ''}` (SettingsPage.tsx:236). Como `''` é falsy, qualquer estado vazio volta a exibir `workspace.name`: apagar o conteúdo não limpa o campo.

**O que o usuário vê.** O usuário seleciona tudo no campo e aperta Delete para digitar outro nome: o texto antigo reaparece imediatamente, como se a tecla não funcionasse. Só dá para editar acrescentando/apagando caractere a caractere sem nunca esvaziar.

**Evidência.** SettingsPage.tsx:235-240 `<Input value={orgName || workspace?.name || ''} onChange={(e) => setOrgName(e.target.value)} ... />`

**Correção.** Inicializar o estado a partir de `workspace?.name` num `useEffect` (ou usar `orgName ?? workspace?.name ?? ''` com `orgName` iniciando como `null`) e deixar `value={orgName}` puro.

**Refutador.** Confirmado em src/pages/SettingsPage.tsx:235-240: `value={orgName || workspace?.name || ''}` com `onChange={(e) => setOrgName(e.target.value)}`, e `orgName` inicia como `''` (:60), com `workspace` vindo do useQuery de :132-138. Com `workspace.name` preenchido, esvaziar o campo volta a mostrar o nome antigo. Rebaixei de medio para baixo porque o cenário é mais estreito do que o descrito: selecionar tudo e digitar por cima funciona (o onChange recebe o texto novo); o que falha é só apagar até deixar vazio, e o efeito prático é não conseguir salvar nome em branco.

### Fila de curadoria trunca em 100 candidatos sem paginação nem aviso

`src/pages/SkillHarvestPage.tsx:150`

**Defeito.** A página chama `listCandidates({ status, department, search })` sem `limit`, e o serviço aplica `.limit(filters.limit ?? 100)` (src/services/skillHarvestService.ts:585). Não há paginação, botão "carregar mais" nem indicação de recorte; os StatCards ("Candidatos listados", "Qualidade média") são calculados sobre esse recorte de 100.

**O que o usuário vê.** Depois de varrer um monorepo com 400 SKILL.md, o curador vê 100 cartões ordenados por qualidade e um contador "Candidatos listados: 100". Os outros 300 pendentes são inalcançáveis pela tela — aprovar os 100 e recarregar mostra os mesmos 100 enquanto o filtro continuar em "Pendente" só se os aprovados saírem da visão; qualquer candidato abaixo do corte de qualidade nunca aparece, e a "Qualidade média" exibida é a dos 100 melhores, não da fila.

**Evidência.** src/pages/SkillHarvestPage.tsx:150 `listCandidates({ status: statusFilter, department: deptFilter, search }),` (sem `limit`); :376-385 `stats` derivado de `candidates.length`; :483 `<StatCard label="Candidatos listados" value={stats.total} />`. Outro lado: src/services/skillHarvestService.ts:582-585 `.order('quality_score', { ascending: false }) .limit(filters.limit ?? 100);`

**Correção.** Pedir `{ count: 'exact' }` em `listCandidates` e devolver o total, exibindo "mostrando 100 de N" com paginação (`.range()`) na fila.

**Refutador.** Confirmei o recorte: SkillHarvestPage.tsx:150 chama listCandidates sem `limit` e o service aplica `.limit(filters.limit ?? 100)` (skillHarvestService.ts:587, ordenado por quality_score em :586); não há `.range()`, botão "carregar mais" nem contagem total na página. Mas derrubo parte do cenário: os outros 300 NÃO são inalcançáveis — ao curar os 100 do topo eles saem do filtro 'Pendente' e a próxima leva aparece; igualmente falso que "candidato abaixo do corte nunca aparece". O que resta de fato é menor: nenhuma indicação de recorte e "Qualidade média" (:380-382, :485) calculada só sobre os 100 melhores, apresentada como medição da fila. Por isso baixo, não medio.

### Checkpoint final grava total_files = 0 e o painel de retomadas perde a barra de progresso

`src/pages/SkillHarvestPage.tsx:272`

**Defeito.** Durante o laço, `onCheckpoint` salva offset e total reais (linhas 260-262). Ao encerrar incompleto, a linha 272 chama `saveHarvestCheckpoint(parsedRepos, last.nextFileOffset)` sem o terceiro argumento; o serviço usa `total = 0` como padrão (src/services/skillHarvestService.ts:356) e faz upsert de `total_files: 0`, sobrescrevendo o total já conhecido.

**O que o usuário vê.** O curador interrompe uma varredura de 4.800 arquivos. No card "Varreduras interrompidas" a entrada aparece como "1.200 arquivos" sem o "de 4.800" e sem a barra de progresso, porque `row.total` chegou como 0 — exatamente a informação que o painel existe para mostrar.

**Evidência.** src/pages/SkillHarvestPage.tsx:272 `else if (last) await saveHarvestCheckpoint(parsedRepos, last.nextFileOffset);`; src/services/skillHarvestService.ts:352-356 `export async function saveHarvestCheckpoint(repos: string[], offset: number, total = 0,)`; src/components/skills/HarvestCheckpointsCard.tsx:144 `{row.total > 0 ? \` de ${row.total}\` : ''}` e :155 `{row.total > 0 && <Progress value={pct} ... />}`

**Correção.** Passar o total conhecido na linha 272 (o mesmo `Math.max` sobre `last.repoFileTotals` já usado em `onBatch`).

**Refutador.** SkillHarvestPage.tsx:272 `else if (last) await saveHarvestCheckpoint(parsedRepos, last.nextFileOffset);` — sem o terceiro argumento, enquanto o onCheckpoint do laço passa o total real (:260-262). Service: a assinatura tem `total = 0` em skillHarvestService.ts:361-364 (o achado citou 352-356; off-by-9, conteúdo confere) e grava tanto local (`writeLocalCheckpoint(repos, offset, total)`, :367) quanto `total_files: total` no upsert (:371-377). Consumidor: HarvestCheckpointsCard.tsx:144 `{row.total > 0 ? ` de ${row.total}` : ''}` e :155 `{row.total > 0 && <Progress value={pct} ... />}` — com total 0 somem o "de N" e a barra. Caminho alcançável: ao interromper, `incomplete` é true (:267) e o último lote já foi empurrado antes do break por aborto (service:536-537), então `last` existe e a linha 272 roda.

### Atalhos de categoria do Skills Marketplace parecem clicáveis e não fazem nada

`src/pages/ToolsPage.tsx:621`

**Defeito.** Os 4 tiles de `SKILL_CATEGORIES` (ToolsPage.tsx:621-633) têm `cursor-pointer`, hover de borda/escala e fundo reativo, mas nenhum `onClick`, `href` ou role — são `<div>` inertes. Só o botão 'Explorar Store' (:635-641) navega.

**O que o usuário vê.** O usuário clica em 'Ferramentas' ou 'Conhecimento' esperando abrir a categoria no marketplace; o card reage visualmente e nada acontece. Teclado nem alcança os tiles.

**Evidência.** ToolsPage.tsx:621-633 `{SKILL_CATEGORIES.slice(0, 4).map((cat) => (<div key={cat.id} className="... cursor-pointer hover:border-primary/40 ...">` — sem handler · skillsRegistryService.ts:252-258 `SKILL_CATEGORIES` tem `id` ('tools', 'knowledge', ...) pronto para filtro.

**Correção.** Trocar o `div` por `<button onClick={() => navigate(`/skills?categoria=${cat.id}`)}>` (a rota `/skills` existe, App.tsx:820), ou remover `cursor-pointer` e os efeitos de hover.

**Refutador.** Confirmado linha a linha em src/pages/ToolsPage.tsx:621-633: os tiles são `<div key={cat.id} className="... cursor-pointer hover:border-primary/40 ... hover:bg-secondary/40 group">` sem `onClick`, sem `href`, sem `role` e sem `tabIndex` — teclado não alcança. Só o botão 'Explorar Store' (:635-641) navega, com `onClick={() => navigate('/skills')}`. As categorias têm `id` pronto para filtro em src/services/skillsRegistryService.ts:251-258 ('tools', 'knowledge', 'prompts', 'workflows', 'integrations') e a rota /skills existe em src/App.tsx:820.

### Tabela de tipografia documenta dois valores diferentes do CSS real

`src/pages/TypographyDocsPage.tsx:50`

**Defeito.** src/pages/TypographyDocsPage.tsx:49-55 declara `text-ui` com 14px e :56-62 declara `text-title-sm` com line-height 1.4. Em src/index.css:270-271, que o proprio cabecalho da pagina chama de fonte da verdade (linha 4), `text-ui` e 15px e `text-title-sm` tem line-height 1.35.

**O que o usuário vê.** Quem consulta a pagina para escolher o token le 14px para botoes e inputs e dimensiona layout/mockup por esse numero; o que o navegador aplica e 15px. A linha 'Exemplo' da propria tabela renderiza com a classe real, entao o texto mostrado contradiz o tamanho escrito ao lado.

**Evidência.** src/pages/TypographyDocsPage.tsx:49-55 `{ token: 'text-ui', size: '14px', lineHeight: '1.5', ... }` · :56-62 `{ token: 'text-title-sm', size: '16px', lineHeight: '1.4', ... }` · src/index.css:270 `.text-ui { font-size: 15px; line-height: 1.5; font-weight: 500; }` · src/index.css:271 `.text-title-sm { font-size: 16px; line-height: 1.35; ... }`

**Correção.** Corrigir as duas linhas de TOKENS para 15px e 1.35.

**Refutador.** src/pages/TypographyDocsPage.tsx:49-55 traz `{ token: 'text-ui', size: '14px', lineHeight: '1.5' }` e :56-62 `{ token: 'text-title-sm', size: '16px', lineHeight: '1.4' }`; src/index.css:270 `.text-ui { font-size: 15px; line-height: 1.5; font-weight: 500; }` e :271 `.text-title-sm { font-size: 16px; line-height: 1.35; ... }`. O cabecalho da propria pagina (:1-7) declara `src/index.css` como fonte da verdade, entao a divergencia e da pagina, nao do CSS. Nao encontrei registro dessa divergencia em docs/ (as mencoes a TypographyDocsPage em docs/qa/04-PLANO.md:25078-25135 tratam da excecao de lint, nao dos valores).

### Website e URL de documento sem esquema viram link interno quebrado

`src/pages/VendorsPage.tsx:719`

**Defeito.** Website e URL do documento sao texto livre, sem validacao no submit (:437-450, :952-958) nem no render, e vao direto para href (:719, :1070). Valor sem 'https://' e resolvido como caminho relativo pelo router da SPA.

**O que o usuário vê.** Admin digita 'openai.com' no campo Website (o placeholder sugere https:// mas nada exige). No drawer, clicar no link leva para /security/openai.com dentro do proprio app: rota inexistente, tela de 404 ou em branco, e o usuario conclui que a pagina quebrou. Mesmo efeito no icone de link externo dos documentos.

**Evidência.** src/pages/VendorsPage.tsx:719 `<a href={vendor.website} target="_blank" rel="noreferrer" ...>`; :1069-1073 `<a href={d.file_url} target="_blank" rel="noreferrer" ...>`; :531-535 Input de website sem type="url" e sem validacao em submit (:430-467).

**Correção.** Normalizar no submit (prefixar https:// quando nao houver esquema) e, no render, so emitir <a> quando a URL for http(s); caso contrario mostrar como texto.

**Refutador.** VendorsPage.tsx:719-727 `<a href={vendor.website} target="_blank" rel="noreferrer">` e :1068-1075 o mesmo com `d.file_url`. O Input de website (:529-535) nao tem type="url" nem pattern, e o submit (:430-467) so valida `name.trim()` — website vai cru em `website: website || undefined` (:444). O de documento (:1013-1019) tambem nao valida. A rota da pagina e `/security/vendors` (src/App.tsx:1350), entao 'openai.com' resolve contra a base como /security/openai.com, que nenhuma rota atende. Cenario possivel pela UI.

### Botoes de nota do assessment nao tem nome nem estado acessivel

`src/pages/VendorsPage.tsx:919`

**Defeito.** ScoreInput renderiza cinco <button> cujo unico conteudo e o numero, sem aria-label, sem agrupamento (role=radiogroup/fieldset) e sem aria-pressed/aria-checked; o rotulo 'Seguranca' e um <Label> solto, nao associado (:915). A selecao e comunicada apenas por classe de cor (:924).

**O que o usuário vê.** No formulario de assessment ha 15 botoes anunciados como '1','2','3','4','5' tres vezes seguidas. Quem usa leitor de tela nao sabe qual grupo e Seguranca, Compliance ou Operacional, nem qual nota esta selecionada - e grava a avaliacao de risco de um fornecedor as cegas.

**Evidência.** src/pages/VendorsPage.tsx:915 `<Label>{label}</Label>`; :919-928 `{[1,2,3,4,5].map((n) => (<button key={n} type="button" onClick={() => onChange(n)} className={...}>{n}</button>))}` - nenhum aria-*.

**Correção.** Envolver em role="radiogroup" com aria-label={label} e usar aria-checked (ou aria-pressed) em cada botao, com aria-label={`${label} ${n} de 5`}.

**Refutador.** VendorsPage.tsx:915 `<Label>{label}</Label>` e :919-928 os cinco `<button key={n} type="button" onClick={...} className={...}>{n}</button>` — nenhum aria-*, nenhum fieldset/role=radiogroup, e a selecao so aparece em classe de cor (:924 `value === n ? 'bg-primary...'`). src/components/ui/label.tsx:13 e um LabelPrimitive.Root (um <label>) e os botoes nao ficam dentro dele, entao nao ha associacao. CORRIJO O TITULO: cada botao TEM nome acessivel — o proprio digito; o que falta e o nome do grupo (quem le nao sabe se e Seguranca, Compliance ou Operacional) e o estado selecionado. O efeito descrito permanece.

### Campos do dialog de cadastro e da aba Documentos sem rotulo associado

`src/pages/VendorsPage.tsx:477`

**Defeito.** Os Label do CreateVendorDialog e do DocumentsTab nao tem htmlFor e os Input/Textarea nao tem id - unica excecao e o switch de DPA (:546-549). O <label> fica sem controle associado, entao o campo nao tem nome acessivel e clicar no rotulo nao foca o campo.

**O que o usuário vê.** Em 'Novo fornecedor', quem usa leitor de tela encontra seis caixas de texto sem nome (Nome, Website, E-mail, SOC 2, ISO 27001, Notas) e nao sabe qual e obrigatoria; o cadastro falha com 'Informe o nome' sem que de para saber onde digitar. Mesmo caso em 'Novo documento' (Titulo, URL, Validade).

**Evidência.** src/pages/VendorsPage.tsx:477-482 `<Label>Nome *</Label><Input value={name} onChange={...} placeholder="OpenAI, Stripe, AWS..." />`; :1005-1010 `<Label>Titulo *</Label><Input value={title} ... />`; contraste com :546-549, onde o Switch usa id="dpa" e htmlFor="dpa".

**Correção.** Dar id a cada Input/Textarea e htmlFor correspondente no Label (mesmo padrao ja usado no campo DPA).

**Refutador.** Confirmado por leitura integral do dialog (:468-577) e do DocumentsTab (:966-1026): nenhum Label tem htmlFor e nenhum Input/Textarea tem id — Nome (:477-482), Website (:529-535), E-mail (:537-544), SOC 2 (:562), ISO 27001 (:566), Notas (:570), Titulo (:1005-1010), URL (:1013-1019), Validade (:995-999). A unica excecao e o Switch de DPA, com id="dpa" e htmlFor="dpa" (:546-549), como o achado diz. src/components/ui/label.tsx:13 renderiza <label> do Radix, que exige htmlFor: sem ele nao ha associacao implicita (o Input nao e filho do Label).

### Dialog de cadastro nao limpa Tipo, Criticidade e Classificacao entre cadastros

`src/pages/VendorsPage.tsx:453`

**Defeito.** Apos sucesso, o submit reseta name, website, contactEmail, dpaSigned, dpaExpiresAt, soc2, iso e notes (:453-460), mas nao vendorType, criticality nem dataClass; o componente fica montado (:390-397), entao o estado sobrevive ao fechar/abrir.

**O que o usuário vê.** Cadastra a AWS como 'Infraestrutura/critical', depois abre o dialog para cadastrar uma consultoria e digita so o nome: o fornecedor entra como critical. Criticidade define o intervalo de review (90/180/365 dias em register_vendor), entao esse fornecedor passa a cobrar review a cada 90 dias e aparece em 'Criticos' no topo da tela.

**Evidência.** src/pages/VendorsPage.tsx:453-460 (reset parcial, sem setVendorType/setCriticality/setDataClass); :418-420 estados iniciais 'saas'/'medium'/'confidential'. supabase/migrations/20260418140149_8c99b7b5-9e49-4a90-ac85-77c1f5136dbb.sql:230-234 `v_interval := CASE p_criticality WHEN 'critical' THEN interval '90 days' ...`.

**Correção.** Acrescentar setVendorType('saas'); setCriticality('medium'); setDataClass('confidential'); ao bloco de reset do submit.

**Refutador.** Reset parcial confirmado em :453-460 (setName, setWebsite, setContactEmail, setDpaSigned, setDpaExpiresAt, setSoc2, setIso, setNotes) — sem setVendorType/setCriticality/setDataClass; iniciais em :417-420 ('saas','medium','confidential'). O componente de fato sobrevive ao fechar: :390-397 monta CreateVendorDialog sob `{workspaceId && (...)}`, nao sob `createOpen`, entao o estado persiste. Consequencia confere: criticality define o intervalo de review e o KPI 'Criticos' (20260905140000:118 conta status active + criticality critical). CORRIJO A EVIDENCIA: o CASE do intervalo nao esta em :230-234 da migration e sim em 20260418140149...sql:211-215 (`WHEN 'critical' THEN interval '90 days' WHEN 'high' THEN interval '180 days' ELSE interval '365 days'`); o texto citado existe, a linha estava errada.

### Documento de fornecedor so pode ser criado, nunca corrigido ou removido

`src/pages/VendorsPage.tsx:1032`

**Defeito.** DocumentsTab tem formulario de criacao (:974-1023) e lista (:1032-1082) sem nenhuma acao de editar ou excluir, embora o banco tenha policy de DELETE para admin e o service nao exponha delete (vendorRiskService.ts:113-121, 203-230 - so list e insert).

**O que o usuário vê.** Admin registra 'DPA OpenAI 2026' com a validade errada ou duplicada. Nao ha como apagar nem corrigir pela tela: o badge 'Expirado' piscando fica permanente no documento errado e nao da para distinguir o registro bom do ruim.

**Evidência.** src/pages/VendorsPage.tsx:1037-1081 (card do documento: so badges e link, sem botao); src/services/vendorRiskService.ts:113-121 e 203-230 (sem deleteVendorDocument). supabase/migrations/20260418140149_8c99b7b5-9e49-4a90-ac85-77c1f5136dbb.sql:129-133 `CREATE POLICY "vendor_documents_delete_admins" ON public.vendor_documents FOR DELETE ...`.

**Correção.** Adicionar deleteVendorDocument(id) no service (a policy ja cobre) e um botao de excluir com confirmacao em cada card da lista.

**Refutador.** DocumentsTab: formulario em :966-1026 e lista em :1031-1085 — li cada card (:1037-1081) e ele so tem badges de validade e, quando ha file_url, o icone de link externo; nenhum botao de editar ou excluir. No service existem so listDocuments (:113-121) e uploadVendorDocument (:203-230) — grep por deleteVendorDocument em src/ nao devolve nada. A policy de DELETE existe onde o achado diz: migration :129-133 vendor_documents_delete_admins. O badge 'Expirado' com animate-pulse do card errado fica mesmo permanente.

### Idade medida pela criação, não pela última atualização — manda arquivar conhecimento recém-atualizado

`src/services/knowledgeDecayService.ts:99`

**Defeito.** O cabeçalho do service promete "Age (days since last update)" (:6) e o campo do contrato se chama `last_updated` (:26), mas a consulta nem seleciona `updated_at`/`last_accessed_at` — a idade sai de `created_at` (:99-100) e `last_updated` é preenchido com a data de criação (:114). A tabela tem `updated_at`, `last_accessed_at` e `access_count` (src/integrations/supabase/types.ts:630-640), todos ignorados.

**O que o usuário vê.** Uma memória criada há 2 anos e revisada ontem aparece como "730 dias", nível Arquivar, com a recomendação "Muito antigo e baixa relevância — considere arquivar". O usuário clica "Selecionar arquiváveis" e apaga justamente o conhecimento que acabou de ser atualizado.

**Evidência.** Service — src/services/knowledgeDecayService.ts:6 `*  - Age (days since last update)`; :99-100 `const createdAt = m.created_at ? new Date(String(m.created_at)) : null; const ageDays = createdAt ? (now - createdAt.getTime()) / (24*60*60*1000) : 0;`; :114 `last_updated: createdAt ? createdAt.toISOString() : null`. Tipos — src/integrations/supabase/types.ts:630-636: `created_at: string | null` … `last_accessed_at: string | null` … `updated_at: string | null`. Página — src/pages/KnowledgeDecayPage.tsx:288 `<span>{item.age_days} dias</span>`, :292 `{item.recommendation}`.

**Correção.** Incluir `updated_at, last_accessed_at` no `.select()` e calcular `ageDays` a partir de `updated_at ?? last_accessed_at ?? created_at`, preenchendo `last_updated` com a mesma data usada no cálculo.

**Refutador.** As linhas dizem o que o achado afirma: knowledgeDecayService.ts:5 `*  - Age (days since last update)`, :26 campo `last_updated`, :88 o `.select()` não traz `updated_at` nem `last_accessed_at`, :99-100 `ageDays` sai de `created_at` e :114 `last_updated: createdAt...`. A tabela tem as colunas ignoradas (types.ts:626-645: `access_count`, `last_accessed_at`, `updated_at`). Checei se o cenário é alcançável e é: supabase/functions/memory-tools/index.ts:145-157 (`memory_update`) faz `.update({ content: new_content, updated_at: new Date().toISOString() })` em `agent_memories`, então existe memória antiga com conteúdo revisado. Rebaixo de médio para baixo porque o efeito visível é menor do que o achado sugere: a página nunca renderiza `last_updated` (só `item.age_days` em :288 e `item.recommendation` em :292, sem rótulo de "última atualização"), então o dano concreto é a recomendação de arquivar conteúdo recém-editado, não um campo errado na tela.

