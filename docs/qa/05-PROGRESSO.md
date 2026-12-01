# 05 — PROGRESSO

> Uma linha por etapa. O agente executor marca aqui, **na mesma PR da etapa**.

> `[ ]` não iniciada · `[x]` concluída e verificada · `[!]` aplicada, verificação não executada ·
> `[?]` PR aberta aguardando o dono · `[~]` não aplicada por código divergente

> Ao marcar `[x]`, cole a evidência indentada abaixo da linha. Ao marcar `[!]`, `[?]` ou `[~]`, escreva o
> motivo na mesma linha.

## Onda 1 — Segurança e risco de perda de dado

- [ ] **001** — Remover a edge function `migrate-helper` do projeto de produção — onda 1 — Crítica · **aprovação do dono**
- [ ] **002** — Rotacionar a `service_role` key e a senha do banco de produção — onda 1 — Crítica · **aprovação do dono**
- [ ] **003** — Apagar `migrate-helper` do repositório e do `config.toml` — onda 1 — Crítica
- [ ] **004** — Decidir a visibilidade do repositório e ligar as proteções de segredo — onda 1 — Crítica · **aprovação do dono**
- [ ] **005** — Varrer o histórico completo do Git em busca de outros segredos commitados — onda 1 — Crítica · **aprovação do dono**
- [ ] **006** — Definir o segredo dos jobs agendados **antes** de religar o JWT — onda 1 — Crítica · **aprovação do dono**
- [ ] **007** — Parar de deployar as 89 edge functions com `--no-verify-jwt` — onda 1 — Crítica · **aprovação do dono**
- [ ] **008** — `cron-executor`: exigir identidade do chamador (usuário **ou** cron) — onda 1 — Crítica
- [ ] **009** — `queue-worker`: exigir identidade do chamador (usuário **ou** cron) — onda 1 — Crítica
- [ ] **010** — `openclaw-proxy`: exigir JWT de usuário antes de gastar o token do OpenClaw — onda 1 — Crítica
- [ ] **011** — `a2a-server`: parar de inventar credencial e separar descoberta pública de execução de tarefa — onda 1 — Crítica · **aprovação do dono**
- [ ] **012** — `incident-orchestrator`: exigir identidade antes de pausar agentes de produção — onda 1 — Crítica
- [ ] **013** — `rag-embed-backfill`: validar segredo de serviço (é a **única** defesa possível aqui) — onda 1 — Crítica
- [ ] **014** — `validate-access`: o portão de IP/país que qualquer um atravessa e envenena — onda 1 — Crítica
- [ ] **015** — `synthetic-runner`: exigir identidade (usuário **ou** cron) antes de disparar as sondas — onda 1 — Crítica
- [ ] **016** — `slack-alert-dispatcher`: autenticar os dois chamadores (UI e trigger do banco) — onda 1 — Crítica · **aprovação do dono**
- [ ] **017** — `slack-dlq-retry`: autenticar o cron e o botão de reprocessamento — onda 1 — Crítica
- [ ] **018** — `slack-agent-notify`: **não tem chamador nenhum** — remover, ou fechar com segredo se o dono quiser mantê-la — onda 1 — Crítica · **aprovação do dono**
- [ ] **019** — `slack-rag-sync`: autenticar antes de copiar conversas de Slack para a base de conhecimento — onda 1 — Crítica
- [ ] **020** — `bitrix24-oauth`: autenticar `authorize` por JWT e amarrar o `callback` a um `state` assinado — onda 1 — Crítica · **aprovação do dono**
- [ ] **021** — `health-check`: exigir JWT e parar de usar `service_role` para um ping — onda 1 — Crítica
- [ ] **022** — `workflow-engine-v2`: parar de fabricar credencial `anon` quando o chamador não se identifica — onda 1 — Alta
- [ ] **023** — `agent-conversational-builder`: exigir JWT antes de chamar a OpenRouter — onda 1 — Alta
- [ ] **024** — `quick-agent-test`: exigir JWT antes de executar prompt arbitrário do chamador — onda 1 — Alta
- [ ] **025** — `skill-classify-llm`: **já autentica** — confirmar, corrigir a lista do achado e fechar o escopo de workspace — onda 1 — Alta
- [ ] **026** — `skill-describe-llm`: **já autentica** — mesma correção de registro e de escopo da 025 — onda 1 — Alta
- [ ] **027** — `cost-calculator`: exigir JWT — a `service_role` está aqui, escondida atrás de `createAdminClient()` — onda 1 — Crítica
- [ ] **028** — `geo-code`: **já autentica em cascata** — confirmar, corrigir o comentário mentiroso e decidir se a function tem dono — onda 1 — Alta · **aprovação do dono**
- [ ] **029** — `kb-analyze-gaps`: escopo de workspace (o resíduo que a etapa 034 **não** cobre) — onda 1 — Crítica
- [ ] **030** — `kb-translate-article`: escopo de workspace (o resíduo que a etapa 035 **não** cobre) — onda 1 — Crítica
- [ ] **031** — `visual-search`: mover o gate para antes da chamada de visão (o resíduo que a etapa 036 **não** cobre) — onda 1 — Alta
- [ ] **032** — Fazer o guard de CI validar o deploy real, não apenas a intenção declarada — onda 1 — Alta · **aprovação do dono**
- [ ] **033** — `llm-gateway`: negar por padrão quando não há workspace, em vez de liberar — onda 1 — Crítica
- [ ] **034** — `kb-analyze-gaps`: validar o token, não só a presença do header — onda 1 — Crítica
- [ ] **035** — `kb-translate-article`: mesma correção da 034 — onda 1 — Crítica
- [ ] **036** — Decidir, por teste, se `visual-search` é bypass de autorização ou feature morta — onda 1 — Alta
- [ ] **037** — `a2a-server`: recusar com 401 quando o chamador não manda credencial, em vez de inventar uma — onda 1 — Alta
- [ ] **038** — `cron-executor`: validar o destino antes de disparar a requisição com a chave do sistema — onda 1 — Alta · **aprovação do dono**
- [ ] **039** — `agent-conversational-builder`: autenticar e aplicar orçamento antes de gastar LLM — onda 1 — Crítica
- [ ] **040** — `kb-analyze-gaps`: rotear a chamada de LLM pelo `llm-gateway` — onda 1 — Crítica
- [ ] **041** — `kb-translate-article`: rotear a chamada de LLM pelo `llm-gateway` — onda 1 — Crítica
- [ ] **042** — `quick-agent-test`: autenticar e rotear a chamada de LLM pelo `llm-gateway` — onda 1 — Crítica
- [ ] **043** — `skill-classify-llm`: aplicar `check_budget` antes da chamada paga — onda 1 — Alta
- [ ] **044** — `skill-describe-llm`: aplicar `check_budget` antes da chamada paga — onda 1 — Alta
- [ ] **045** — `visual-search`: aplicar `check_budget` antes da chamada de visão — onda 1 — Crítica
- [ ] **046** — Gerar os códigos de recuperação do 2FA com `crypto.getRandomValues` — onda 1 — Alta
- [ ] **047** — Servir os três cabeçalhos de segurança como cabeçalho HTTP no Vite (dev e preview) — onda 1 — Alta
- [ ] **048** — `e2e/security.spec.ts`: verificar o cabeçalho em vigor, não o texto da meta tag — onda 1 — Alta
- [ ] **049** — Remover do `index.html` as três metas de segurança que o navegador ignora — onda 1 — Média
- [ ] **050** — Entregar a CSP também como cabeçalho, com `frame-ancestors 'none'` — onda 1 — Alta · **aprovação do dono**
- [ ] **051** — Corrigir a regra de alteração que deixa mover registro para o workspace de outro cliente — onda 1 — Crítica · **aprovação do dono**
- [ ] **052** — Fazer o host de produção entregar os quatro cabeçalhos de segurança — onda 1 — Alta · **aprovação do dono**
- [ ] **053** — Corrigir a regra de inserção que permite gravar linha em nome de outra pessoa — onda 1 — Crítica · **aprovação do dono**
- [ ] **054** — Tornar o teste de cabeçalhos um check obrigatório da `main` — onda 1 — Média · **aprovação do dono**
- [ ] **055** — Confirmar no banco se `public.exec_sql` ainda está acessível a `anon` — PRIMEIRA ação do executor — onda 1 — Crítica · **aprovação do dono**
- [ ] **056** — Criar o gate de dependências que separa runtime de dev e tem exceções versionadas — onda 1 — Alta
- [ ] **057** — Criar o caminho que atribui papel a um usuário — onda 1 — Alta · **aprovação do dono**
- [ ] **058** — Ligar o gate novo no `Security Audit` do CI — onda 1 — Alta · **aprovação do dono**
- [ ] **059** — Fazer o build falhar quando o código lê variável de ambiente que ninguém define — onda 1 — Alta · **aprovação do dono**
- [ ] **060** — Fechar a vulnerabilidade alta de runtime do `zod` no front-end — onda 1 — Alta · **aprovação do dono**
- [ ] **061** — Parar de gravar cabeçalho de requisição em `webhook_events` — onda 1 — Crítica
- [ ] **062** — Corrigir a mesma vulnerabilidade do `zod` nas 47 edge functions, que o `npm audit` não vê — onda 1 — Alta
- [ ] **063** — Limpar os cabeçalhos com credencial já gravados em `webhook_events` — onda 1 — Crítica · **aprovação do dono**
- [ ] **064** — `db-drift-check`: falhar quando não consegue verificar, em vez de sair 0 — onda 1 — Média · **aprovação do dono**
- [ ] **065** — Trocar a policy `webhook_events_all` por isolamento de workspace — onda 1 — Crítica · **aprovação do dono**
- [ ] **066** — Decidir e registrar a política de revisão da `main`, e consertar o CODEOWNERS inerte — onda 1 — Média · **aprovação do dono**
- [ ] **067** — Trocar a policy `webhooks_all` e tirar o segredo do webhook de texto claro — onda 1 — Crítica · **aprovação do dono**
- [ ] **068** — `AGENTS.md`: corrigir "repositório privado" para o que foi medido (público) — onda 1 — Alta
- [ ] **069** — Gerar segredo e path de webhook com gerador criptográfico — onda 1 — Alta
- [ ] **070** — `docs/agentes/deploy.md`: corrigir o caminho de deploy do front para o que existe — onda 1 — Alta
- [ ] **071** — Fazer o guard de drift também reprovar policy que não separa inquilino — onda 1 — Alta · **aprovação do dono**
- [ ] **072** — `ESTADO-ATUAL.md`: marcar como fechados os três riscos vermelhos de agosto que já foram corrigidos — onda 1 — Alta

## Onda 2 — Fluxos principais quebrados

- [ ] **073** — `syncSteps`: parar de apagar as etapas sem verificar se o delete funcionou — onda 2 — Crítica
- [ ] **074** — `syncSteps`: propagar a falha do insert em vez de só registrar no log — onda 2 — Crítica
- [ ] **075** — Tornar o toast de sucesso do canvas condicional ao resultado real — onda 2 — Crítica
- [ ] **076** — Aguardar `syncExternalAuth` antes de liberar a tela — onda 2 — Alta
- [ ] **077** — `syncExternalAuth`: limpar a sessão do client externo no logout — onda 2 — Alta
- [ ] **078** — Criar o `vercel.json` que faz o endereço oficial responder a todas as rotas — onda 2 — Crítica · **aprovação do dono**
- [ ] **079** — CodeQL: publicar o resultado da análise e deixar de ignorar a falha — onda 2 — Alta · **aprovação do dono**
- [ ] **080** — Parar de regravar a baseline visual imediatamente antes de compará-la — onda 2 — Alta · **aprovação do dono**
- [ ] **081** — Fazer o teste de RLS gritar em vez de pular em silêncio — onda 2 — Alta
- [ ] **082** — Ligar `tests/rls/` a um job de CI com os secrets que já existem — onda 2 — Alta · **aprovação do dono**
- [ ] **083** — Tornar `RLS Tests` check obrigatório da `main` — onda 2 — Alta · **aprovação do dono**
- [ ] **084** — `authenticateRequest`: tornar a checagem de workspace o padrão, não o opt-in — onda 2 — Média
- [ ] **085** — `eval-engine-v2`: validar a filiação antes de gravar no workspace recebido no payload — onda 2 — Média
- [ ] **086** — `rag-embed-v2`: o caminho interno pega os segredos de um workspace aleatório — onda 2 — Alta
- [ ] **087** — `rag-rerank` e `rag-rerank-v2`: resolução de workspace determinística e obrigatória — onda 2 — Média
- [ ] **088** — Um só resolvedor de workspace no front, determinístico, e o RBAC passa a usá-lo — onda 2 — Média
- [ ] **089** — Os três pontos que pegam o workspace **de qualquer usuário**, não do usuário logado — onda 2 — Alta
- [ ] **090** — Migrar os 5 pontos restantes e impedir a 11ª cópia com um guard — onda 2 — Média · **aprovação do dono**
- [ ] **091** — `SLACK_WEBHOOK_URL`: ou o alerta de falha de CI existe, ou o job sai — onda 2 — Média · **aprovação do dono**
- [ ] **092** — `OPENCLAW_WEBHOOK_SECRET` ausente: o webhook do OpenClaw devolve 500 a tudo — onda 2 — Alta · **aprovação do dono**
- [ ] **093** — `HERMES_API_KEY`/`HERMES_BASE_URL`: decidir se o provedor existe, e parar de fingir — onda 2 — Média · **aprovação do dono**
- [ ] **094** — Instalar o ffmpeg no CI: hoje o erro de gravação mascara a asserção real — onda 2 — Média · **aprovação do dono**
- [ ] **095** — Fazer os 4 jobs de verificação rodarem também em push na `main` — onda 2 — Média · **aprovação do dono**
- [ ] **096** — Tornar `E2E Tests` e `Edge Function Contract Tests` checks obrigatórios — onda 2 — Média · **aprovação do dono**
- [ ] **097** — Provar que uma falha de E2E realmente reprova o job — onda 2 — Média · **aprovação do dono**
- [ ] **098** — `bitrix24-webhook`: rejeitar por assinatura **antes** de consultar o dedupe — onda 2 — Média
- [ ] **099** — `webhook-receiver`: fechar a porta `is_public` e tratar os `auth_type` não previstos — onda 2 — Média · **aprovação do dono**
- [ ] **100** — Limitar o corpo do pedido pelo que foi lido, não pelo que o cliente declara — onda 2 — Média
- [ ] **101** — CORS: substituir os curingas de subdomínio por hosts exatos — onda 2 — Média · **aprovação do dono**
- [ ] **102** — Impedir que o "modo desenvolvimento" devolva `*` em produção — onda 2 — Média · **aprovação do dono**
- [ ] **103** — Parar de documentar o rate limiter em memória como se fosse global — onda 2 — Média
- [ ] **104** — Rate limit real (compartilhado) para os endpoints que gastam dinheiro — onda 2 — Média · **aprovação do dono**
- [ ] **105** — Tirar a chave `anon` embutida das funções `SECURITY DEFINER` de alerta — onda 2 — Média · **aprovação do dono**
- [ ] **106** — Upload com `upsert: true` sem policy de UPDATE: alinhar código e policy — onda 2 — Média · **aprovação do dono**
- [ ] **107** — Congelar o mapa rota → permissão num teste, antes de mexer em qualquer rota — onda 2 — Alta
- [ ] **108** — Guardar as 8 rotas de alto risco que não têm RBAC nenhum — onda 2 — Alta
- [ ] **109** — Separar as 26 rotas de `settings.api_keys` em três grupos, com as permissões que já existem — onda 2 — Alta
- [ ] **110** — Criar as permissões que faltam, em vez de reaproveitar as que mais ou menos servem — onda 2 — Alta · **aprovação do dono**

## Onda 3 — Integridade de dados e regras de negócio

- [ ] **111** — Unificar as três tabelas de preço das edge functions numa só, na mesma unidade — onda 3 — Alta
- [ ] **112** — `llm-gateway`: tornar explícita a conversão por-1k → por-1M e eliminar o preço-fantasma — onda 3 — Alta
- [ ] **113** — Front: apagar a quarta e a quinta tabela de preço e a segunda cotação do dólar — onda 3 — Média
- [ ] **114** — Gravar consumo no caminho do `ai-provider`: as 19 functions que gastam LLM fora do gateway — onda 3 — Alta · **aprovação do dono**
- [ ] **115** — Remover o botão que grava 50 medições falsas em `prompt_experiment_runs` — onda 3 — Crítica
- [ ] **116** — Marcar a origem de cada linha de `prompt_experiment_runs` — onda 3 — Crítica · **aprovação do dono**
- [ ] **117** — Fazer a estatística e o guardrail de promoção contarem só medição real — onda 3 — Crítica · **aprovação do dono**
- [ ] **118** — `VectorSearchResults`: ligar na busca semântica que já funciona, ou apagar a aba — onda 3 — Alta · **aprovação do dono**
- [ ] **119** — `IngestionLogsPanel`: ligar nos eventos reais de ingestão — onda 3 — Alta
- [ ] **120** — `RealtimeVectorCharts`: o card que diz "Live" e não mede nada — onda 3 — Alta · **aprovação do dono**
- [ ] **121** — `RagVersionControl`: histórico de versões de pipeline que nunca existiu — onda 3 — Alta · **aprovação do dono**
- [ ] **122** — `MemoryModule`: o "% Prob. Hit" que muda a cada render — onda 3 — Alta
- [ ] **123** — `PromptABTestDialog`: a "Arena de Teste A/B" que não chama LLM nenhuma — onda 3 — Alta · **aprovação do dono**
- [ ] **124** — `ToolSuggestions`: "sugestão de IA" com três ferramentas fixas — onda 3 — Alta · **aprovação do dono**
- [ ] **125** — `PromptModule`: parar de atribuir a uma IA um texto montado por `if` — onda 3 — Alta
- [ ] **126** — `RAGModule` e `DeployModule`: decidir o que fazer com os dois painéis rotulados "Simulado" — onda 3 — Média · **aprovação do dono**
- [ ] **127** — `HibernatedDatabasesPanel`: tirar do código a lista de bancos a monitorar — onda 3 — Média · **aprovação do dono**
- [ ] **128** — Triagem final do `Math.random` e guard para não reincidir — onda 3 — Média · **aprovação do dono**
- [ ] **129** — `tool_policies`: parar de engolir o erro do upsert de ferramentas do agente — onda 3 — Média
- [ ] **130** — `tool_policies`: corrigir a chave de conflito a partir do esquema real — onda 3 — Média · **aprovação do dono**
- [ ] **131** — `useSlackConfig`: declarar a chave de conflito nos dois upserts que têm `UNIQUE` no banco — onda 3 — Média
- [ ] **132** — `slack_channel_routes`: a tabela não tem chave natural, então o upsert sempre insere — onda 3 — Média · **aprovação do dono**
- [ ] **133** — `use2FA`: guard de cancelamento no efeito que carrega o estado do segundo fator — onda 3 — Média
- [ ] **134** — `use2FA`: parar de descartar o erro da consulta de estado do 2FA — onda 3 — Média
- [ ] **135** — Decidir o ADR-006: sair de `Proposed` e escrever a regra em termos verificáveis — onda 3 — Alta · **aprovação do dono**
- [ ] **136** — Criar o ratchet de CI do ADR-006 com baseline em 220, antes de corrigir qualquer arquivo — onda 3 — Alta · **aprovação do dono**
- [ ] **137** — Bloco notebook: tirar a trilha de auditoria de um banco diferente do dado auditado — onda 3 — Alta
- [ ] **138** — `workspaceContextService`: o service que centralizou o padrão errado — onda 3 — Alta
- [ ] **139** — GRC, bloco risco e fornecedor: `riskService` + `vendorRiskService` — onda 3 — Alta
- [ ] **140** — GRC, bloco segurança técnica: `sbomService` + `pentestService` + `secretsRotationService` — onda 3 — Alta
- [ ] **141** — GRC, bloco conformidade e ativos: `complianceService` + `assetInventoryService` — onda 3 — Alta
- [ ] **142** — Resiliência, bloco continuidade: `bcpService` + `drDrillService` + `chaosService` + `syntheticService` — onda 3 — Alta
- [ ] **143** — Operação, bloco exercício e incidente: `gameDayService` + `incidentService` — onda 3 — Alta
- [ ] **144** — Operação, bloco resposta e postmortem: `irPlaybookService` + `postmortemService` — onda 3 — Alta
- [ ] **145** — Mudança e janela de congelamento: `changeManagementService` + `freezeWindowService` — onda 3 — Alta
- [ ] **146** — Custo e orçamento: `budgetService` + `costAnomalyService` + `costCalculatorService` — onda 3 — Alta
- [ ] **147** — Runtime de agente, sete services pequenos de uma vez — onda 3 — Alta
- [ ] **148** — `documentIngestionService`: 13 chamadas, com Realtime no meio — onda 3 — Alta
- [ ] **149** — `knowledgeManagementService`: a maior concentração, 28 chamadas num arquivo inteiro no client errado — onda 3 — Alta
- [ ] **150** — Fechar o ratchet em zero e estendê-lo a hooks, stores, lib e pages — onda 3 — Alta · **aprovação do dono**

## Onda 4 — Funcionalidades incompletas

- [ ] **151** — Revogar o ADR-004 e travar por teste a regra que produziu a tabela fantasma — onda 4 — Alta
- [ ] **152** — `listAgentCards`: apontar para `agents` e destravar as duas telas de registro A2A — onda 4 — Alta
- [ ] **153** — `getAgentCard` e `saveAgentCard`: gravar o card onde o agente de fato mora — onda 4 — Alta
- [ ] **154** — `generateAndSaveAgentCard` e o `catch` que transforma erro em tela vazia — onda 4 — Alta
- [ ] **155** — Regenerar o `types.ts`: 13 das 14 tabelas "sem tipo" já existem no banco — onda 4 — Média
- [ ] **156** — Bloco workflow: trocar `fromTable()` por `from()` tipado em `workflowCheckpointService` e `agentHandoffService` — onda 4 — Média
- [ ] **157** — Bloco credencial e conector: `credentialVaultService` e `connectorRegistryService` tipados — onda 4 — Média · **aprovação do dono**
- [ ] **158** — Bloco fila, execução e template: os 6 últimos `fromTable()` com tipo disponível — onda 4 — Média
- [ ] **159** — Agendar o `rag-embed-backfill`: hoje ele só roda quando alguém reindexa um documento — onda 4 — Média · **aprovação do dono**
- [ ] **160** — `EmbeddingCoverageCard`: o botão "reprocessar" zera o contador e não reprocessa nada — onda 4 — Média · **aprovação do dono**
- [ ] **161** — Guardrails: registrar por teste que a policy salva nunca chega ao motor — onda 4 — Alta
- [ ] **162** — `guardrails-engine`: ler a policy do agente em vez de usar números fixos — onda 4 — Alta
- [ ] **163** — O console de teste manda `rails` e o motor descarta em silêncio — onda 4 — Média
- [ ] **164** — `get_config` devolve um catálogo estático e a UI afirma que a policy é aplicada — onda 4 — Média
- [ ] **165** — Decidir se os guardrails entram no caminho de execução ou são declarados console de teste — onda 4 — Alta · **aprovação do dono**
- [ ] **166** — `test-runner`: aceitar `dataset_id`/`evaluation_run_id` e carregar os casos do dataset — onda 4 — Alta
- [ ] **167** — `test-runner`: gravar o resultado em `evaluation_runs`, como o `eval-judge` já faz — onda 4 — Alta
- [ ] **168** — O caminho "avaliação sem dataset" cria um run que ninguém pode executar nem fechar — onda 4 — Média
- [ ] **169** — `evaluation_runs.status`: um CHECK no banco e a varredura dos runs já presos — onda 4 — Média · **aprovação do dono**
- [ ] **170** — `purchase_skill`: a venda é registrada como paga sem que exista cobrança — onda 4 — Alta · **aprovação do dono**
- [ ] **171** — `skill_purchases`: três dos quatro status não têm quem os escreva — onda 4 — Média · **aprovação do dono**
- [ ] **172** — `creator_payouts`: uma página inteira que lê uma tabela que nada no repositório escreve — onda 4 — Alta · **aprovação do dono**
- [ ] **173** — O split 70/30 do criador não tem UI e tem uma segunda cópia do número no front — onda 4 — Média · **aprovação do dono**
- [ ] **174** — Skillbook do agente: o sistema lê e poda habilidades que nunca são aprendidas — onda 4 — Alta · **aprovação do dono**
- [ ] **175** — `reflectOnTraces` e `buildSkillbookPrompt`: a reflexão e o prompt que ninguém usa — onda 4 — Média · **aprovação do dono**
- [ ] **176** — `MiddlewarePipelinePanel`: a docstring afirma uma ligação que não existe, e um middleware fantasma conta no total — onda 4 — Média
- [ ] **177** — `middlewarePipelineService`: decidir entre ligar no gateway ou remover as 300 linhas — onda 4 — Média · **aprovação do dono**
- [ ] **178** — `hf-autotrain`: o filtro de qualidade do dataset é lido para uma variável que ninguém usa — onda 4 — Média
- [ ] **179** — `FineTuningPage` manda 0.7 num campo que vai de 0 a 5 — onda 4 — Média · **aprovação do dono**
- [ ] **180** — `risk_register`: duas rotas de acesso ao mesmo dado, e duas funções do service mortas — onda 4 — Baixa
- [ ] **181** — `deleteAgent`: arquiva sem conferir se gravou, e tira o agente da tela de qualquer jeito — onda 4 — Alta
- [ ] **182** — `vendors`: a tela tem filtro "Suspensos" para um status que nada no sistema escreve — onda 4 — Baixa · **aprovação do dono**
- [ ] **183** — `checkRequestBudget`: a guarda de orçamento por requisição vive numa variável do navegador e ninguém a chama — onda 4 — Média · **aprovação do dono**
- [ ] **184** — `monthly_budget` e `budget_alert_threshold`: dois controles em duas telas, zero leitores nas 89 edges — onda 4 — Alta · **aprovação do dono**
- [ ] **185** — `billingService.setBudget`: função sem chamador que grava 0.8 por cima do limiar escolhido — onda 4 — Média
- [ ] **186** — `checkBudgetStatus` ignora o limiar salvo e usa 80 escrito na linha — onda 4 — Média
- [ ] **187** — `oracle-research`: o teto de custo chega na edge, é devolvido no relatório e nunca interrompe a pesquisa — onda 4 — Alta · **aprovação do dono**
- [ ] **188** — Teto de custo da pesquisa: a tela aceita até USD 50 e a edge recusa acima de USD 20 — onda 4 — Média · **aprovação do dono**
- [ ] **189** — `notifications.retry_count` e `max_retries`: gravados em toda notificação, lidos por ninguém — onda 4 — Média
- [ ] **190** — `MAX_BULK_INSTALL`: o lote é cortado em 100 sem avisar, e no servidor não há teto nenhum — onda 4 — Média · **aprovação do dono**
- [ ] **191** — As cinco edges sem limite de taxa, e três delas são as mais caras do sistema — onda 4 — Alta · **aprovação do dono**
- [ ] **192** — 45 arquivos invocam edge function pelo cliente que existe só para autenticação — onda 4 — Alta · **aprovação do dono**
- [ ] **193** — Regressão: `geo-code`, `pg-net-smoke-test` e `slack-agent-notify` deixaram de ser functions mortas — travar isso por teste — onda 4 — Baixa
- [ ] **194** — Medir o número real de exports mortos em `src/services/` e registrar o baseline — onda 4 — Média
- [ ] **195** — Fechar a Onda 4: um guard que reprova service contra tabela inexistente e export de produção sem consumidor — onda 4 — Média

## Onda 5 — Robustez: erros, estados, concorrência

- [ ] **196** — `approvalService`: fazer "Rejeitado" significar rejeitado, e fixar a convenção de erro da camada — onda 5 — Alta
- [ ] **197** — `knowledgeService`: 17 chamadas sem checagem, incluindo um `delete` de chunks — onda 5 — Alta
- [ ] **198** — `monitoringService`: o painel de monitoramento não sabe quando está cego — onda 5 — Alta
- [ ] **199** — `notesService`: salvar nota e etiqueta sem confirmar que salvou — onda 5 — Alta
- [ ] **200** — Família notebook: `notebooksService`, `noteTemplatesService`, `noteVersionsService` — onda 5 — Média
- [ ] **201** — `knowledgeManagementService`: a base do Help Center público, sem checagem — onda 5 — Alta
- [ ] **202** — `documentIngestionService`: dois `delete` com o erro explicitamente jogado fora — onda 5 — Alta
- [ ] **203** — `cerebroService`: totais do Super Cérebro que viram zero quando falham — onda 5 — Média
- [ ] **204** — Métricas de agente: `agentsService`, `agentDailyMetricsService`, `agentEvolutionService`, `agentTracesService` — onda 5 — Média
- [ ] **205** — Simulação e versões de prompt: `agentPromptSimulationService`, `agentSkillLoadService`, `promptVersionService` — onda 5 — Média
- [ ] **206** — Família de skills: 8 arquivos, uma chamada cada — onda 5 — Média
- [ ] **207** — Segurança e auditoria: `securityService`, `auditLogService`, `pentestService` — onda 5 — Alta
- [ ] **208** — Custo e deploy: `billingService`, `costAnomalyService`, `deploymentsService` — onda 5 — Alta
- [ ] **209** — Resto da camada: `restorePresetsService`, `workflowsService`, `chatThreadService` — e corrigir 3 falsos positivos do inventário — onda 5 — Média
- [ ] **210** — Estender o guard de erro engolido, que já existe, para `src/` — onda 5 — Alta
- [ ] **211** — Criar o componente de estado de erro de consulta (`QueryErrorState`) e fixar a ordem dos três estados — onda 5 — Alta
- [ ] **212** — Super Cérebro, abas principais: falha de rede deixa de virar "zero documentos" — onda 5 — Alta
- [ ] **213** — Super Cérebro, abas analíticas e notebook: 6 telas de relatório sem sinal de falha — onda 5 — Alta
- [ ] **214** — Segurança e auditoria: a tela que audita não sabe quando parou de ver — onda 5 — Alta
- [ ] **215** — Conhecimento e DataHub: detalhe de base e resolução de identidade — onda 5 — Média
- [ ] **216** — Detalhe do agente: métricas, falhas e drill-down sem sinal de falha — onda 5 — Alta
- [ ] **217** — Agent Builder: handoff, observabilidade e skills do editor — onda 5 — Média
- [ ] **218** — Home, notificações e paleta de comandos: o que todo usuário vê primeiro — onda 5 — Alta
- [ ] **219** — Skills: catálogo, recomendação e seleção — listas que decidem o que o agente pode fazer — onda 5 — Média
- [ ] **220** — Integrações Bitrix24 e WhatsApp: painéis de webhook e monitor de roteamento — onda 5 — Média
- [ ] **221** — Slack e Workflows: DLQ, binding, agendamentos e handoff — onda 5 — Média
- [ ] **222** — Configurações e avaliações: chaves de API, ambientes, datasets e RAGAS — onda 5 — Média
- [ ] **223** — Monitoramento e Oráculo: o painel que existe para avisar não avisa de si mesmo — onda 5 — Alta
- [ ] **224** — Custo, aprovação de deploy e CRM: fechar as 4 telas vivas que restam do UI-STATE-01 — onda 5 — Alta
- [ ] **225** — Guard de regressão: nova tela com `useQuery` não entra sem estado de erro — onda 5 — Média
- [ ] **226** — `/help/<slug>`: a única tela pública medida em falha — localizada a linha exata — onda 5 — Média · **aprovação do dono**
- [ ] **227** — Exclusão de agente: desfazer a remoção da tela quando o banco recusa — onda 5 — Alta
- [ ] **228** — Versão do agente: usar a versão do banco, não a da memória, ao incrementar — onda 5 — Alta
- [ ] **229** — Autosave do builder: o timer global que grava no agente errado — onda 5 — Alta
- [ ] **230** — Canvas de workflow: cortar o laço de gravação a cada 3 segundos — onda 5 — Alta
- [ ] **231** — Oráculo: parar a enxurrada de tentativas quando o serviço está fora — onda 5 — Alta
- [ ] **232** — Oráculo em tempo real: copiar o buffer de SSE que já existe no repositório — onda 5 — Média
- [ ] **233** — Streaming do agente: parar de exibir mensagem de erro como se fosse resposta — onda 5 — Média
- [ ] **234** — Guardrail: parar de aprovar por falha, e fechar a porta antes de alguém usá-la — onda 5 — Alta
- [ ] **235** — Salvar agente e a lista continuar velha: invalidar o cache a partir do store — onda 5 — Média

## Onda 6 — Performance

- [ ] **236** — `useCostEstimate`: debounce do texto antes de invocar a edge `cost-calculator` — onda 6 — Média
- [ ] **237** — Definir o padrão de paginação do projeto (um documento curto + um helper), antes de tocar em qualquer service — onda 6 — Alta
- [ ] **238** — `monitoringService`: limitar `getSessionTraces` e `getTraceEvents`, as duas únicas consultas de verdade ilimitadas do arquivo — onda 6 — Alta
- [ ] **239** — `monitoringService`: limitar os três selects restantes (`agents` do dropdown, `alert_rules`, `usage_records` do dashboard) — onda 6 — Média
- [ ] **240** — Índices compostos para as consultas paginadas de trace e alerta (DDL em produção) — onda 6 — Média · **aprovação do dono**
- [ ] **241** — `billingService` e `agentsService`: paginar as séries de `usage_records` e `agent_usage` — onda 6 — Alta · **aprovação do dono**
- [ ] **242** — `knowledgeService`: paginar as 6 listagens de coleção, base e documento — onda 6 — Média
- [ ] **243** — RAG: limitar as duas varreduras de janela em `agent_memories` e `chunks` (`temporalKnowledgeService`) e proteger os `.in()` de `contextTiersService` — onda 6 — Alta
- [ ] **244** — Workflows: limitar as 4 consultas de `workflow_steps` e as 2 de `workflows` — onda 6 — Média
- [ ] **245** — Notebook/notas: limitar as 15 listagens da família `notesService` / `notebooksService` / `noteTemplatesService` / `canvasesService` / `notebookPodcastsService` / `e2eeService` — onda 6 — Média
- [ ] **246** — Avaliação e versionamento de prompt: limitar `evaluationsService`, `promptVersionService` e a varredura de `agent_traces` do `agentEvolutionService` — onda 6 — Alta
- [ ] **247** — Skills: limitar `skillsRegistryService`, `skillDemandService`, `skillHarvestService`, `templateSkillLinkService` e `skillbookAuditService` — onda 6 — Média · **aprovação do dono**
- [ ] **248** — Central de ajuda e fórum: limitar as 8 listagens de `knowledgeManagementService` (as únicas desta onda expostas a usuário não interno) — onda 6 — Média
- [ ] **249** — GRC e resiliência: limitar as ~40 listagens dos 18 services de compliance, risco, incidente e continuidade — onda 6 — Média
- [ ] **250** — Guard de CI: ratchet que impede nova consulta sem limite de entrar no repositório — onda 6 — Alta · **aprovação do dono**
- [ ] **251** — `manualChunks`: consertar os 6 matchers que deixam as dependências transitivas vazarem para o `vendor` — onda 6 — Média
- [ ] **252** — Remover o `return "vendor"` final: é ele que anula os `import()` dinâmicos e põe 826 KB de `pdfjs-dist` na tela de login — onda 6 — Alta
- [ ] **253** — `mammoth`: tornar dinâmico o import do leitor de .docx (ele e a árvore dele somam ~1,18 MB para um formato que quase ninguém abre) — onda 6 — Média
- [ ] **254** — Tornar dinâmicos os quatro últimos pesos de uma tela só: `jszip`, `otpauth`, `qrcode.react` e `diff` — onda 6 — Média
- [ ] **255** — `bundle-budget.json`: o gate está em 96 % do total e **não tem orçamento nenhum para os 6 maiores chunks** — onda 6 — Média · **aprovação do dono**
- [ ] **256** — `AuthContext`: memoizar o `value` e as 5 funções, hoje recriados a cada render — onda 6 — Média
- [ ] **257** — `AuthContext`: parar de trocar a identidade do objeto `user` a cada `onAuthStateChange` — onda 6 — Média
- [ ] **258** — Trocar `[user]` por `[user?.id]` nos 13 consumidores, para o contrato não depender da implementação do contexto — onda 6 — Média
- [ ] **259** — Consolidar os 4 canais de realtime globais em um canal único (e registrar que eles escutam o banco de **auth**, não o de dados) — onda 6 — Média · **aprovação do dono**
- [ ] **260** — Mover os 6 Mounters de `src/App.tsx:226-231` para dentro do `AuthGuardLayout` — onda 6 — Média

## Onda 7 — Experiência de uso e consistência

- [ ] **261** — `NotificationBell`: dar handler próprio ao botão "marcar como lida" do item — onda 7 — Média
- [ ] **262** — `MCPServerManager`: ligar o botão `RefreshCw` a "reconectar e redescobrir tools" — onda 7 — Média
- [ ] **263** — `Bitrix24ApiTester`: transformar "Ver documentação oficial" em link real por método — onda 7 — Baixa
- [ ] **264** — `DeepResearchPanel`: ligar "Salvar Relatório" ao `downloadText` que já existe — onda 7 — Média
- [ ] **265** — `RagVersionControl`: remover "Clonar Atual" e o botão de promover enquanto não houver backend — onda 7 — Média
- [ ] **266** — `RagVersionControl`: remover "Reverter"/"Deletar" — que, além de mortos, são invisíveis — onda 7 — Média
- [ ] **267** — `WhatsAppLiveConsole`: resolver "Ver Trace"/"Agente" junto com o destino do componente órfão — onda 7 — Baixa
- [ ] **268** — Fechar como falso positivo os 2 candidatos HIPÓTESE de botão morto e corrigir o registro — onda 7 — Baixa
- [ ] **269** — Regra de lint `nexus-design/no-dead-button` para impedir que o problema volte — onda 7 — Média · **aprovação do dono**
- [ ] **270** — Criar a porta de entrada do editor de postmortem (`/observability/postmortems/:id`) — onda 7 — Média
- [ ] **271** — Criar a porta de entrada do painel ao vivo de Game Day (`/observability/game-days/:id/live`) — onda 7 — Média
- [ ] **272** — Dar entrada na sidebar ao módulo de administração de RBAC (3 telas num laço fechado) — onda 7 — Média
- [ ] **273** — Dar entrada a `/settings/slack` e a `/search`, as duas telas vivas sem alias — onda 7 — Média
- [ ] **274** — Decidir o destino das 2 telas internas de engenharia (`/docs/typography`, `/super-cerebro/e2ee-simulacao`) — onda 7 — Baixa
- [ ] **275** — Remover os 6 paths-alias mortos e o deep-link sem gerador — onda 7 — Média
- [ ] **276** — `/automations` × `/automation`: duas páginas diferentes com nomes quase iguais; e registrar as 2 rotas de entrada externa — onda 7 — Média · **aprovação do dono**
- [ ] **277** — Guarda de rota: apagar o `AuthGuard` órfão e corrigir o comentário que aponta para ele — onda 7 — Média
- [ ] **278** — Painel de debug do cache de signed URLs: não montar em produção — onda 7 — Baixa
- [ ] **279** — Retirar a alegação "SOC 2" da página de login — onda 7 — Média · **aprovação do dono**
- [ ] **280** — Remover ou substanciar o depoimento de cliente com nome, cargo e métrica — onda 7 — Média · **aprovação do dono**
- [ ] **281** — Conferir "Criptografia ponta-a-ponta" e "LGPD Compliant" contra o que o sistema faz — onda 7 — Média · **aprovação do dono**
- [ ] **282** — `AlertRulesPanel`: associar os 5 rótulos aos controles e tirar o `eslint-disable` do arquivo — onda 7 — Baixa
- [ ] **283** — `DocumentViewerDialog`: usar o sanitizador do projeto em vez do perfil genérico do DOMPurify — onda 7 — Baixa
- [ ] **284** — Atalhos de teclado: fazer o hook honrar `alt` e tirar a navegação por tecla nua — onda 7 — Baixa
- [ ] **285** — Agent Builder: 7 rótulos que já têm o `id` do campo ao lado, só falta o `htmlFor` — onda 7 — Baixa
- [ ] **286** — Família Sandbox: 8 rótulos, 3 tipos diferentes de problema (e código duplicado entre 2 arquivos) — onda 7 — Baixa
- [ ] **287** — 6 rótulos que embrulham controle Radix: dar `id` + `htmlFor` em vez de confiar no aninhamento — onda 7 — Baixa
- [ ] **288** — 4 `<label>` que não rotulam controle nenhum: deixar de ser `<label>` — onda 7 — Baixa
- [ ] **289** — Primitivos `ui/` e `autoFocus`: 5 supressões que são falso positivo legítimo — mover para o `eslint.config.js` — onda 7 — Baixa · **aprovação do dono**
- [ ] **290** — As 11 supressões de interação em elemento não-interativo — e o comentário de ESLint que está sendo renderizado na tela — onda 7 — Média

## Onda 8 — Higiene: código morto, CI, observabilidade

- [ ] **291** — Extrair o gate de lint do `ci.yml` para `scripts/lint-gate.mjs`, sem mudar comportamento — onda 8 — Média · **aprovação do dono**
- [ ] **292** — O gate passa a contar `suppressedMessages`, em modo catraca com baseline — onda 8 — Média · **aprovação do dono**
- [ ] **293** — Estender o gate de `src/` para `supabase/functions`, `scripts`, `e2e` e `tests` — onda 8 — Média · **aprovação do dono**
- [ ] **294** — `llm-gateway`: remover as 5 `(supabase as any)` e corrigir os dois bugs que elas escondiam — onda 8 — Alta
- [ ] **295** — `datahub-query`: tipar `ENTITY_MAPPINGS` e eliminar 10 das 15 supressões de uma vez — onda 8 — Média
- [ ] **296** — `datahub-query`: as 5 supressões restantes (`query: any` e `sseEvent(data: any)`) — onda 8 — Média
- [ ] **297** — `test-runner/versioning_contract_test.ts`: as 17 supressões do maior bloco do repositório — onda 8 — Média
- [ ] **298** — As 7 supressões de `exhaustive-deps` em `src/components/automation`: trocar `useToast` por `sonner` — onda 8 — Média
- [ ] **299** — As 31 supressões de `jsx-a11y/label-has-associated-control`: associar `Label` ao controle — onda 8 — Média
- [ ] **300** — Os 11 `no-control-regex`: um override com escopo em `eslint.config.js`, no lugar de 11 disables — onda 8 — Baixa

## Achados novos (não corrigidos)

> Problema encontrado no caminho de uma etapa **não é corrigido na hora**. Anote aqui, com
> `arquivo:linha` e uma frase. O dono decide.

_(vazio no início)_
