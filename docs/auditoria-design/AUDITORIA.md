# Auditoria de design e experiência — Fator X V2

**Data:** 23/12/2026 · **Código auditado:** commit `c2ff49c`, o mesmo publicado em produção na Vercel (`fator-x-v2.vercel.app`) · **Escopo:** camada visual e de experiência. Nenhuma linha da aplicação foi alterada.

Este arquivo é o diagnóstico. O padrão a adotar e o plano de execução serão entregues em documentos próprios, nesta mesma pasta; o pedido original está em [`BRIEFING.md`](BRIEFING.md).

## Como foi feito

- **Telas públicas** (`/auth` e `/reset-password`): abertas direto na Vercel, em 375, 1366 e 1920 px. `/share` e a central de ajuda também são públicas, mas dependem de conteúdo publicado e foram vistas no ambiente descrito abaixo.
- **Telas com login:** não há credencial de teste no ambiente. Compilei o mesmo commit de produção e abri as telas com um banco **falso**, que só existiu dentro do navegador de teste, usando um administrador fictício. Nenhum dado real aparece e nada foi gravado em lugar nenhum.
- **Cobertura:** 143 endereços abertos em 375×812, 1366×768 e 1920×1080, mais uma rodada no tema claro em 1366 px, uma com listas vazias e duas com conteúdo extremo (nome de 80 caracteres, número de 9 dígitos, centenas de itens). Tamanho, corte, rolagem e contraste foram **medidos na página**, não estimados.
- **Limite do método:** os defeitos que só existiam por causa do dado falso foram descartados quando identificados. As posições em pixels dependem da quantidade de dados e podem variar um pouco com dados reais.

---

## Conteúdo

1. Resumo para o dono · 2. O que importa neste sistema · 3. Referências de proporção · 4. Inventário em números · 5. Componentes, estados e textos · 6. Espaços vazios e quebras · 7. Achados por tela · 8. Heurísticas de Nielsen · 9. Cobertura · 10. Fora de escopo · 11. Não verificado

---

## 1. Resumo para o dono

O sistema tem uma base visual boa: identidade própria, cores quase todas centralizadas, tema escuro consistente. O que atrapalha não é falta de design, é **proporção**. O título é enorme e o texto do trabalho é minúsculo; o dado que a pessoa procura fica abaixo da dobra; e há controles que não respondem ou não podem ser alcançados.

### Nota por dimensão

| Dimensão                      | Nota | Número que sustenta                                                                                                             |
| ----------------------------- | ---: | ------------------------------------------------------------------------------------------------------------------------------- |
| Cor dentro do padrão          |    9 | 99,4% dos 15.480 usos de cor saem dos tokens                                                                                    |
| Quebras em notebook e monitor |    8 | 132 de 141 telas sem rolagem lateral nem corte em 1366 px; 137 de 141 em 1920 px                                                |
| Espaçamento                   |    7 | 81,9% dos 14.551 usos dentro da escala curta                                                                                    |
| Contraste                     |    6 | 92,1% dos textos passam no tema escuro e 88,4% no claro, mas o **botão principal** reprova no escuro (2,85:1; o mínimo é 4,5:1) |
| Navegação                     |    4 | 62 dos 112 itens do menu ficam cortados e fora do alcance do mouse                                                              |
| Celular                       |    4 | 81 de 141 telas sem quebra em 375 px; com conteúdo longo, 52 de 135                                                             |
| Consistência de componentes   |    4 | 44 tabelas feitas à mão contra 25 do padrão; cerca de 35 versões do mesmo cartão de número                                      |
| Tamanho e proporção           |    3 | 132 de 142 telas com título acima do teto de 28 px; 55,6% dos textos abaixo de 12 px                                            |
| Tabelas                       |    2 | nenhuma das 27 telas com tabela tem cabeçalho fixo; a mediana é de 2 linhas visíveis sem rolar                                  |
| Retorno ao usuário            |    2 | 133 de 155 consultas não mostram erro na tela; em várias, a falha parece "lista vazia"                                          |

As notas são julgamento meu a partir dos números ao lado; os números são medição.

### Os 10 piores problemas

|   # | Problema                                                                                                                                           | O que a pessoa sente                                            | Evidência                                                                      |
| --: | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
|   1 | O menu lateral corta cada seção em 500 px, sem rolagem. Somem 29 de 43 itens em Desenvolvimento, 20 de 34 em Operações e 13 de 27 em Administração | Não acha Configurações, Equipe, Faturamento, LGPD, Aprovações   | `src/components/layout/AppSidebar.tsx:381`                                     |
|   2 | "Novo Workflow" não abre nada                                                                                                                      | Clica e nada acontece                                           | `src/pages/WorkflowsPage.tsx:145`                                              |
|   3 | "Custom Total", na criação de agente, leva a uma tela em branco                                                                                    | Acha que o sistema travou                                       | `src/components/agents/CreateAgentWizard.tsx:440`                              |
|   4 | Falha de rede não é mostrada em ao menos uma consulta de 57 das 61 páginas analisadas; em várias, vira "lista vazia"                               | Acredita que perdeu os dados                                    | `src/pages/AgentsPage.tsx:89`, `src/pages/ApprovalQueuePage.tsx:24`            |
|   5 | 33 exclusões acontecem no primeiro clique, sem confirmar                                                                                           | Apaga um fluxo inteiro sem querer                               | `src/components/workflows/WorkflowListTab.tsx:90`                              |
|   6 | Número fixo mostrado como se fosse medido: 98% de saúde, 99,9% no ar e 145 ms para **todo** agente                                                 | Decide com base em número que não existe                        | `src/pages/AgentDetailPage.tsx:204`, `src/components/agents/AgentCard.tsx:194` |
|   7 | Um defeito no código apaga o tamanho da letra de 557 botões e 435 etiquetas, que saem com 16 px em vez de 13 e 11                                  | Botões vizinhos com letras diferentes; etiquetas grandes demais | `src/lib/utils.ts:4`                                                           |
|   8 | Título de página com 48 px (60 px no painel) e texto de trabalho com 9 a 11 px                                                                     | A tela "grita" o nome e esconde a informação                    | `src/components/shared/PageHeader.tsx:43`, `src/pages/DashboardPage.tsx:120`   |
|   9 | Tabela só começa a 573 px de altura, numa tela de 768 (mediana)                                                                                    | Rola a página toda vez para ver o primeiro registro             | `src/pages/CrmPage.tsx:208`, `src/components/ui/table.tsx:49`                  |
|  10 | No celular, 42 telas rolam para o lado e 35 cortam texto ou botão                                                                                  | Não dá para usar em pé, na rua                                  | `src/components/ui/tabs.tsx:15`, `src/pages/BillingPage.tsx:120`               |

### O que o usuário vai perceber depois do refinamento

- O menu inteiro volta a ser alcançável, com o item certo aceso.
- A lista aparece assim que a tela abre, com título no tamanho de título de trabalho.
- Texto legível sem aproximar o rosto da tela.
- Se algo falhar, a tela diz que falhou e oferece "tentar de novo".
- Excluir sempre pergunta antes, dizendo o nome do item.
- Todo botão visível faz alguma coisa.

---

## 2. O que importa neste sistema

As tarefas e as respostas do percurso são **inferência pelo código e pela tela renderizada, não telemetria**: ninguém foi observado usando o sistema. `[NAV]` = conferido no navegador, com administrador fictício e dados falsos. Caminhos sem pasta ficam em `src/pages/`; `components/`, `hooks/`, `services/`, `stores/` e `data/` ficam em `src/`.

**Onde é usado:** o desenho das telas (menu lateral fixo, tabelas, painéis de várias colunas) aponta para notebook e monitor de escritório, em uso contínuo. O celular aparece como uso eventual: conversar com agente, aprovar, ver se algo falhou. É dedução pela estrutura, não medição.

### 2.1 Para que serve e quem usa

O Fator X (nome de tela "Nexus") serve para **montar agentes de IA** — identidade, modelo, prompt, base de conhecimento, ferramentas e fluxos — sem programar. Serve também para **usar** esses agentes (conversar, consultar o Oráculo multi-modelo, executar fluxos, trabalhar o funil de vendas) e para **vigiar** o que eles fazem (execuções, custo, segurança, conformidade). Na prática tem pouco uso humano: o `ESTADO-ATUAL.md:12` resume "construído e desabitado".

| Papel             | O que diz o catálogo                                                                                                   | O que consegue fazer                                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `workspace_admin` | "Acesso total a tudo no workspace" (`supabase/migrations/20260416180547_5555d03a-f522-4dc7-b8d1-dd9e75dd07c8.sql:112`) | Tudo: atalho no código (`hooks/useRBAC.ts:103`)                                                                                    |
| `agent_editor`    | "Cria, edita e implanta agentes e workflows" (`…sql:113`)                                                              | Agentes, conhecimento, workflows, implantação. Não entra em `/settings` nem `/team`                                                |
| `operator`        | "Executa agentes, consulta Oracle e monitora produção" (`…sql:114`)                                                    | Executar, testar, implantar e aprovar; ler equipe e configurações                                                                  |
| `auditor`         | "Acesso somente-leitura a logs, traces e compliance" (`…sql:115`)                                                      | Só leitura, com trilha de auditoria                                                                                                |
| `agent_viewer`    | "Apenas visualiza agentes e dashboards" (`…sql:116`)                                                                   | O equivalente no banco é `viewer` (`supabase/migrations/20261204235900_rbac_permissoes_seguranca_compliance_governanca.sql:13-14`) |

- Os cinco nomes estão no código em `services/rbacService.ts:93` e os níveis (100/70/50/40/30) em `hooks/useRBAC.ts:115-119`.
- As tarefas abaixo descrevem para quem a tela foi feita, e não uso observado.
- **O menu é igual para todos os papéis**: `components/layout/AppSidebar.tsx` não consulta permissão. Quem não pode entrar descobre depois do clique, na tela "Acesso Restrito", cuja única saída é "Voltar para Agentes" (`components/rbac/ProtectedRoute.tsx:67-77`).

### 2.2 As 5 tarefas mais prováveis de cada papel

Formato: **tela** → ação com o rótulo real → resultado. A evidência aponta para o código que executa a ação.

#### workspace_admin

| #   | Tarefa                               | Passo a passo                                                                                                                                                                                     | Evidência                                                                                                                   |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| A1  | Convidar pessoa e dar papel          | `/team` → **Convidar** → preencher "Email *", "Nome", "Papel" → **Enviar Convite** → aviso "Convite enviado para…" → na tabela, trocar o seletor da coluna "Papel" → aviso "Papel alterado para…" | `components/dialogs/InviteMemberDialog.tsx:59`, `:68`, `:90`, `:44`; `TeamPage.tsx:212`, `:93`                              |
| A2  | Cadastrar chave de um provedor de IA | `/settings` → aba **API Keys** → "Nome da chave" e "Valor" → **Adicionar** → aviso "API Key adicionada!"                                                                                          | `SettingsPage.tsx:190`; `components/settings/ApiKeysTab.tsx:62-71`, `:33`                                                   |
| A3  | Criar limite de gasto                | `/budgets` → aba **Orçamentos** → "Nome", "Limite (USD)", "Período", "Alerta (%)" → **Criar orçamento** → aviso "Orçamento criado"                                                                | `BudgetsPage.tsx:239`, `:249-282`, `:295`, `:136`                                                                           |
| A4  | Tratar vulnerabilidade               | `/security/vulnerabilities` → filtrar severidade e status → **Reconhecer** ou **Corrigida** → "Notas" → **Confirmar** → aviso                                                                     | `VulnerabilitiesPage.tsx:102-112`, `:157-163`, `:190`, `:74`                                                                |
| A5  | Atualizar o funil de vendas          | `/crm` → **Sincronizar Bitrix24** → aba **Negócios** → clicar na linha (ou **Novo negócio**) → editar → **Salvar** / **Criar negócio** → aviso                                                    | `CrmPage.tsx:210-218`, `:293`, `:309`; `components/crm/DealsTable.tsx:111`; `components/crm/DealDialog.tsx:420-424`, `:196` |

#### agent_editor

| #   | Tarefa                                      | Passo a passo                                                                                                                                                                                                        | Evidência                                                                                                                                                                 |
| --- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Criar agente                                | `/agents` → **Criar Agente** → `/agents/new` → **Criação Assistida** → 5 passos (Identidade, Tipo, Modelo, Skills, Prompt) com **Próximo** → **Criar agente** → **Confirmar e criar** → aviso → volta para `/agents` | `AgentsPage.tsx:277`; `components/agents/CreateAgentWizard.tsx:424`; `components/agents/wizard/QuickCreateWizard.tsx:94-110`, `:1349`, `:1427`, `:1501`, `:1048`, `:1053` |
| E2  | Ajustar agente                              | `/agents` → clicar no cartão → `/builder/:id` → escolher um dos 19 módulos → **Salvar** → "Salvo hh:mm"                                                                                                              | `AgentsPage.tsx:523`; `data/agentBuilderData.ts:4-22`; `components/agent-builder/AgentBuilderLayout.tsx:173`, `:163`                                                      |
| E3  | Melhorar prompt e versionar                 | `/prompts` → cartão → `/prompts/:id` → aba **Editor** → **Nova versão** ou **Atualizar vN** → aviso; voltar atrás: **Versões (n)** → comparar → **Restaurar Snapshot**                                               | `PromptsPage.tsx:254`; `PromptEditorPage.tsx:195-217`, `:104`, `:115`, `:535-538`                                                                                         |
| E4  | Alimentar base de conhecimento              | `/knowledge` → **Nova base** → criar → cartão da base → criar/escolher collection → **Adicionar** → "Título *", "Conteúdo" → **Adicionar documento** → aviso "Documento indexado com sucesso!"                       | `components/dialogs/CreateKnowledgeBaseDialog.tsx:57`, `:43`; `KnowledgePage.tsx:361`; `components/knowledge/KnowledgeBaseDetail.tsx:285`, `:347`, `:387`, `:173`         |
| E5  | Criar workflow — **bloqueada hoje** `[NAV]` | `/workflows` → **Novo Workflow** → _(nada acontece)_. Previsto: "Nome do Workflow", "Nodos Iniciais" → **Instanciar Workflow** → aviso "Workflow salvo no banco!"                                                    | `WorkflowsPage.tsx:145-151`, `:159-177`, `:79`                                                                                                                            |

#### operator

| #   | Tarefa                 | Passo a passo                                                                                                                                | Evidência                                                                                                                            |
| --- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| O1  | Conversar com agente   | `/chat` (abre o primeiro agente sozinho) → escolher na lista → escrever → Enter ou botão de enviar → resposta em fluxo                       | `ChatWithAgentPage.tsx:154-157`, `:362`; `components/chat/AgentListPane.tsx:136`; `components/chat/ChatComposer.tsx:194-196`, `:237` |
| O2  | Consultar o Oráculo    | `/oracle` → aba **Consultar** → escrever a pergunta → **CONVOCAR CONSELHO** (ou Ctrl+Enter) → etapas → resposta                              | `OraclePage.tsx:93`; `components/oracle/OracleInputArea.tsx:202`, `:275-288`, `:55-57`; `OraclePage.tsx:105-115`                     |
| O3  | Executar workflow      | `/workflows` → aba **Lista Global** → passar o mouse no cartão → seta "Executar workflow" → faixa "Executando Workflow" → aviso de conclusão | `WorkflowsPage.tsx:250`; `components/workflows/WorkflowListTab.tsx:83-86`; `WorkflowsPage.tsx:97-107`, `:186-191`                    |
| O4  | Ver se algo falhou     | `/monitoring` → filtro de agente → evento em "Eventos recentes" → detalhe ao lado; aprofundar em `/traces` → linha → **Waterfall**           | `MonitoringPage.tsx:213`, `:414`, `:446`; `TracesTimelinePage.tsx:413`, `:500`                                                       |
| O5  | Aprovar etapa de fluxo | `/approvals` → clicar no item → comentário opcional → **Aprovar e Continuar** ou **Rejeitar** → aviso                                        | `ApprovalQueuePage.tsx:98`, `:133`, `:138-147`, `:151-160`, `:35`, `:50`                                                             |

#### auditor

| #   | Tarefa                            | Passo a passo                                                                                                                                      | Evidência                                                                                 |
| --- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| U1  | Exportar trilha de auditoria      | `/security` → aba **Audit Trail** → percorrer páginas → **CSV** ou **JSON** → aviso com total exportado                                            | `SecurityPage.tsx:234`, `:283`; `components/security/AuditLogSection.tsx:87-90`, `:72-75` |
| U2  | Investigar uma execução           | `/traces` → "Buscar trace_id, agent, span name..." e filtros → linha → **Waterfall** / **JSON** → **OTLP** para exportar → aviso                   | `TracesTimelinePage.tsx:332`, `:413`, `:500-501`, `:474`, `:249`                          |
| U3  | Gerar relatório de conformidade   | `/compliance-reports` → **Novo relatório** → "Framework", "Nome do relatório", "Início", "Fim" → **Gerar** → aviso → painel lateral com evidências | `ComplianceReportsPage.tsx:195-197`, `:206-240`, `:254`, `:124`, `:129`                   |
| U4  | Conferir vulnerabilidades abertas | `/security/vulnerabilities` → já filtrada em "Abertas" → severidade → link do CVE                                                                  | `VulnerabilitiesPage.tsx:30`, `:102`, `:148`                                              |
| U5  | Conferir quem tem qual papel      | `/team` → ler tabela "Membro / Papel / Status" (papel em texto, sem seletor)                                                                       | `TeamPage.tsx:165-168`, `:191-197`                                                        |

`/lgpd` **não** é tarefa de auditor: a tela trata dos dados da própria pessoa logada (`LGPDCompliancePage.tsx:210`, `:234`). A visão de governança, `/lgpd-governanca`, exige `compliance.manage`.

#### agent_viewer (na prática, `viewer`)

| #   | Tarefa                | Passo a passo                                                                                                                                             | Evidência                                                   |
| --- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| V1  | Ver panorama          | `/` → indicadores → **Top Agentes** → cartão → cai no **Builder**                                                                                         | `DashboardPage.tsx:169-208`, `:393`                         |
| V2  | Achar e ler um agente | `/agents` → "Buscar por nome ou tag..." → cartão → **Builder** (tela de edição, não de leitura). A ficha `/agents/:id` existe, mas a lista não leva a ela | `AgentsPage.tsx:437`, `:523`; `AgentDetailPage.tsx:142-168` |
| V3  | Conversar com agente  | Igual a O1; a rota não exige permissão                                                                                                                    | `ChatWithAgentPage.tsx:362`                                 |
| V4  | Acompanhar execuções  | Igual a O4, sem agir                                                                                                                                      | `MonitoringPage.tsx:414`                                    |

São **4, não 5**: não achei no código uma quinta tarefa de leitura que se sustente. Consultar documentos em `/knowledge` é possível, mas a tela foi desenhada para quem mantém as bases.

### 2.3 As telas dessas tarefas, pelas quatro perguntas

P1 sabe o que fazer? · P2 enxerga onde clicar? · P3 entende que o controle faz o que quer? · P4 vê que deu certo?
Causa comum a quase todas: **título de 48 px**, acima do teto de 28 px do briefing `[NAV]` (`components/shared/PageHeader.tsx:43`; nas demais, `sm:text-5xl` na própria página). O título e o cabeçalho empurram o dado para baixo.

| Tela                        | Procura primeiro                    | Ação principal                 | P1      | P2      | P3      | P4      | Causa visual de cada "não"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------- | ----------------------------------- | ------------------------------ | ------- | ------- | ------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                         | Se algo exige atenção               | **Novo Agente**                | **Não** | **Não** | **Não** | —       | P1: saudação de 60 px e frase fixa de sucesso ocupam a dobra (`DashboardPage.tsx:120`, `:128`), "Sistema Nominal" é fixo (`:133`); a lista de agentes começou a 2.250 px `[NAV]`. P2: "Novo Agente" sai cortado à direita em 1366 px `[NAV]` (`:141-150`). P3: "Live Deployment", "Cloud Cost", "Vazão Neural" (`:185`, `:195`, `:206`) e barras de largura fixa que parecem medir algo (`:252-258`); "Monitoramento" e "Analytics" abrem a mesma tela (`:297`, `:318`)                                                                                                                                                                             |
| `/agents`                   | O agente, pelo nome                 | Abrir agente                   | Sim     | **Não** | **Não** | Sim     | P2: ações do cartão invisíveis até passar o mouse `[NAV]` (`components/agents/AgentCard.tsx:141`, `:148`, `:155`, `:162`); primeiro nome a 632 px, abaixo de 7 atalhos (`AgentsPage.tsx:288`) `[NAV]`. P3: clonar e favoritar sem nome (`components/agents/AgentCard.tsx:160`, `:167`); estado só pela cor da bolinha no topo (`:105-115`); métricas inventadas (`:194`, `:202`, `:210`). "Arquivar" em lote age sem confirmar (`AgentsPage.tsx:384`)                                                                                                                                                                                               |
| `/agents/:id`               | Situação e modelo                   | **Editar no Builder**          | Sim     | **Não** | Sim     | Sim     | P2: 4 botões de contorno com o mesmo peso, a ação principal é o último (`AgentDetailPage.tsx:149-168`); rótulos de 9 px (`:229`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/agents/new`               | Qual caminho escolher               | **Criação Assistida**          | **Não** | **Não** | **Não** | **Não** | P1: quatro caminhos sem dizer a diferença (`components/agents/CreateAgentWizard.tsx:324`, `:429`, `:437`, `:445`). P2: gerar é uma varinha sem nome (`:332-333`). P3: "Geração Mágica" não chama IA, espera 2 s e aplica regra (`:169-171`); "Eficiência +45%" e "ROI em < 2 semanas" fixos (`:554`, `:557`). P4: "Custom Total" fica em branco (`:440`) `[NAV]`                                                                                                                                                                                                                                                                                    |
| `/agents/new` · 5 passos    | O que falta preencher               | **Próximo** / **Criar agente** | Sim     | Sim     | Sim     | **Não** | P4: há aviso, mas a volta é para a lista, não para o agente criado (`components/agents/wizard/QuickCreateWizard.tsx:1053`). Bom exemplo: o botão bloqueado diz o motivo (`:1375-1383`)                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/builder/:id`              | Nome do agente e módulo certo       | **Salvar**                     | **Não** | **Não** | **Não** | **Não** | P1: 19 módulos em uma linha, 7 visíveis, com a barra de rolagem escondida `[NAV]` (`components/agent-builder/TabNavigation.tsx:18`); o título é "Agent Forge", não o nome (`components/agent-builder/AgentBuilderLayout.tsx:124`). P2: o rótulo "Salvar" some abaixo de 1280 px (`:183`); o botão mais forte é "Próximo Passo" (`:303-305`). P3: "Novo" limpa a tela sem confirmar (`:231`); "IA Forge", "Drafts" (`:193`, `:205`). P4: sucesso é um texto pequeno que some abaixo de 640 px (`:151`, `:163`); falha é silenciosa (`stores/agentBuilderStore.ts:292-300`)                                                                           |
| `/prompts`                  | O prompt do agente                  | Abrir cartão                   | Sim     | Sim     | **Não** | Sim     | P3: "Criar Suite de Teste" e "Analisar Biblioteca" abrem o diálogo de criar prompt (`PromptsPage.tsx:332`, `:350`); "+12 testes" é fixo (`:310`); "Last Neural Commit" (`:289`); abas em inglês (`:140`, `:146`, `:152`)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/prompts/:id`              | Texto da versão ativa               | **Nova versão**                | Sim     | Sim     | **Não** | Sim     | P3: "Atualizar vN" sobrescreve e fica ao lado de "Nova versão", sem explicar a diferença (`PromptEditorPage.tsx:203`, `:217`); "Restaurar Snapshot" age sem confirmar (`:535`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/knowledge`                | Lista de bases e quantos documentos | **Nova base**                  | **Não** | **Não** | **Não** | Sim     | P1: um diagrama decorativo de 5 etapas vem antes da lista (`KnowledgePage.tsx:213-265`). P2: "Nova base" é o 4º botão e sai cortado à direita `[NAV]` (`:157-160`); a busca está a 902 px (`:271`). P3: "Neural Search", "Pipeline Tuning" (`:179`, `:185`); a lixeira de cada base não tem nome (`:437`); a exclusão se chama "Decompor Base Neural" (`:440`)                                                                                                                                                                                                                                                                                      |
| `/knowledge` · base aberta  | Documentos já indexados             | **Adicionar**                  | **Não** | **Não** | Sim     | Sim     | P1/P2: "Adicionar" só aparece depois de escolher uma collection, e é um botão de 28 px (`components/knowledge/KnowledgeBaseDetail.tsx:344`, `:347`). O progresso percentual da indexação vai só para o log (`:168`)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/workflows`                | Os fluxos reais e seu estado        | **Novo Workflow** / executar   | **Não** | **Não** | **Não** | **Não** | P1: a aba inicial é "Canvas Visual"; a busca acima dela só filtra a outra aba (`WorkflowsPage.tsx:244`, `:236`, `:267`). P2: executar, ligar e excluir invisíveis até passar o mouse (`components/workflows/WorkflowListTab.tsx:80`, `:85`, `:90`). P3: ligar/desligar usa o ícone de "play" sem nome, e executar usa uma seta (`:81`, `:88`); exemplos aparecem como se fossem fluxos reais, até quando a consulta falha (`WorkflowsPage.tsx:51`, `:58`). P4: "Novo Workflow" não abre `[NAV]` (`:145`); excluir sempre diz "Workflow removido", mesmo com erro (`:86-87`), e não pede confirmação (`components/workflows/WorkflowListTab.tsx:90`) |
| `/chat`                     | A última resposta                   | Enviar mensagem                | Sim     | **Não** | Sim     | **Não** | P2: a caixa passa da dobra; o botão de enviar vai de 742 a 782 px em tela de 768 `[NAV]` (`ChatWithAgentPage.tsx:564`). P4: a conversa não desce sozinha e o botão de descer não funciona `[NAV]` (`:231`, `:259`)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/oracle`                   | Campo da pergunta                   | **CONVOCAR CONSELHO**          | Sim     | **Não** | **Não** | Sim     | P2: o botão mais forte do topo é "Deep Research", que só troca de aba (`OraclePage.tsx:57-60`). P3: o cancelar é um X sem nome (`components/oracle/OracleInputArea.tsx:291-297`); quem não é admin abre "Pesquisar" e não vê o formulário nem o motivo (`OraclePage.tsx:119`). Mensagem de erro e de andamento aparecem em dobro (`components/oracle/OracleInputArea.tsx:229` e `OraclePage.tsx:108`; `components/oracle/OracleInputArea.tsx:215` e `:247`)                                                                                                                                                                                         |
| `/monitoring`               | Se há erro agora, e em qual agente  | Abrir evento                   | **Não** | Sim     | **Não** | Sim     | P1: 8 abas e um filtro avançado antes dos números (`MonitoringPage.tsx:250-314`); erro de consulta vira "Nenhum trace registrado", porque só o carregamento é tratado (`:95`, `:325`). P3: abas "Traces" e "Tracing" lado a lado (`:260`, `:288`); o selo "Live" é fixo (`:203`) e a consulta de traces não se atualiza sozinha (`:95-98`)                                                                                                                                                                                                                                                                                                          |
| `/traces`                   | Execução com erro                   | Abrir execução                 | **Não** | Sim     | **Não** | **Não** | P1: indicadores e mapa de tipos antes da lista (`TracesTimelinePage.tsx:265-317`); a linha começa por um código, sem o nome do agente (`:421-423`). P3: "waterfall", "OTLP", "Todos kinds" (`:461`, `:476`, `:352`); "Fork" sai da tela recarregando a página (`:483`). P4: falha ao carregar mostra aviso passageiro e deixa "Nenhum trace encontrado com esses filtros", culpando o filtro (`:146`, `:406`)                                                                                                                                                                                                                                       |
| `/approvals`                | O que espera e desde quando         | **Aprovar e Continuar**        | Sim     | **Não** | Sim     | **Não** | P2: os botões só surgem depois de clicar no item, que não mostra que abre (`ApprovalQueuePage.tsx:97-98`, `:128`). P4: o resultado da ação avisa bem (`:35`), mas falha ao carregar aparece como "Nenhuma aprovação pendente" (`:24`, `:72-76`). "Rejeitar" age sem confirmar (`:151`)                                                                                                                                                                                                                                                                                                                                                              |
| `/security` · Audit Trail   | Quem fez o quê e quando             | **CSV** / **JSON**             | **Não** | **Não** | **Não** | Sim     | P1: "Postura Segura" e "Monitoramento 24/7 Ativo" são fixos (`SecurityPage.tsx:219`, `:221`). P2: 7 abas, e a trilha aparece em duas (`:274`, `:283`); lista presa em 300 px (`components/security/AuditLogSection.tsx:104`). P3: "Compliance & Auditoria" e "Audit Trail" competem (`SecurityPage.tsx:232`, `:234`); botões de exportar não dizem "exportar" (`components/security/AuditLogSection.tsx:88`, `:91`)                                                                                                                                                                                                                                 |
| `/security/vulnerabilities` | Críticas em aberto                  | **Reconhecer** / **Corrigida** | Sim     | Sim     | **Não** | Sim     | P3: "Corrigida" é ação com cara de situação (`VulnerabilitiesPage.tsx:163`); a coluna Status mostra o código em inglês (`:153`). O resumo é cortado em uma linha (`:152`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/compliance-reports`       | Último relatório e nota             | **Novo relatório**             | Sim     | Sim     | **Não** | Sim     | P3: "Publicar" age sem confirmar nem explicar o efeito (`ComplianceReportsPage.tsx:373`); situação em inglês (`:330`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/team`                     | Quem está e com qual papel          | **Convidar**                   | Sim     | Sim     | **Não** | **Não** | P3: o convite oferece "Admin, Editor, Viewer, Operator" (`components/dialogs/InviteMemberDialog.tsx:81-84`), outro vocabulário que o da tabela, e sem auditor; trocar o papel vale na hora, sem confirmar (`TeamPage.tsx:212`). P4: diz "Membro removido" mesmo quando nada foi removido, no caso de convite não aceito (`:107-108`)                                                                                                                                                                                                                                                                                                                |
| `/settings` · API Keys      | Quais provedores já têm chave       | **Adicionar**                  | **Não** | **Não** | **Não** | Sim     | P1: "Control Center" como título (`SettingsPage.tsx:156`). P2: uma entre 9 abas, e a barra de rolagem delas é escondida (`:182-210`). P3: o nome da chave precisa ser digitado no formato técnico exato, ensinado só na dica do rodapé (`components/settings/ApiKeysTab.tsx:63`, `:116`); se remover falhar, não há aviso (`:37-40`)                                                                                                                                                                                                                                                                                                                |
| `/budgets`                  | Quanto já gastou do limite          | **Criar orçamento**            | Sim     | Sim     | **Não** | Sim     | P3: três telas disputam a mesma função — `/budgets`, a aba "Orçamentos" de `/billing` e `/settings/budget` (`BudgetsPage.tsx:239`; `BillingPage.tsx:125`; `BudgetSettingsPage.tsx:108`); a chave de ligar/desligar não tem rótulo e falha sem aviso (`BudgetsPage.tsx:334`, `:144-150`); período em inglês (`:324`). A lista vem depois do formulário (`:304`)                                                                                                                                                                                                                                                                                      |
| `/crm`                      | Negócios em aberto e valor          | Abrir negócio                  | Sim     | **Não** | Sim     | Sim     | P2: "Novo negócio" é um botão pequeno de contorno, enquanto o topo dá peso igual a três rotinas de manutenção (`components/crm/DealsTable.tsx:83`; `CrmPage.tsx:208-237`). É a tela mais sólida do conjunto: rótulos em português, erro escrito (`:252-258`) e aviso para cada ação                                                                                                                                                                                                                                                                                                                                                                 |

**Padrões que se repetem**

- **Falta confirmação em ação que muda ou perde dado:** arquivar agentes em lote, excluir workflow, trocar papel, rejeitar aprovação, publicar relatório, restaurar versão, limpar o Builder com "Novo".
- **Falha disfarçada de vazio ou de sucesso:** `/monitoring`, `/approvals`, `/traces`, `/workflows`, `/builder/:id`.
- **Ação escondida até passar o mouse** (inexistente no toque): `/agents` e `/workflows`.
- **Vocabulário de vitrine em tela de trabalho:** "Neural", "Frota", "Nominal", "Decompor", além de inglês misturado.

### 2.4 Todas as rotas, por tipo

`src/App.tsx` tem 151 `<Route>`: 142 com tela, 8 redirecionamentos e 1 moldura de layout (`src/App.tsx:298`). Classifiquei pela função dominante; telas mistas (formulário + lista) entram no que a pessoa vai fazer ali.

**Contagem:** lista/tabela 54, painel 24, formulário 19, configuração 16, catálogo 12, detalhe 10, conversa 7. **Trabalho 126 · vitrine 15 · erro 1.** Como nenhuma rota é só vitrine de marca, "vitrine" aparece como finalidade (coluna Uso), e não como tipo.

**Demonstração** quer dizer que a página não chama backend: mostra dado escrito no código e "confirma" ações que nada gravam. São seis: `/ab-test` (`PromptABTestPage.tsx:16`, `:24`, `:34`), `/canary` (`CanaryDeploymentsPage.tsx:17-20`, `:28`), `/debugger` (`AgentDebuggerPage.tsx:18`), `/voice-telephony` (`VoiceTelephonyPage.tsx:23`, `:91`), `/residency` (`DataResidencyPage.tsx:12`, `:20`, `:56`) e `/sso` (domínios só na memória da tela, `EnterpriseSSOPage.tsx:64`). As seis estão no menu como se fossem telas de trabalho.
Telas de trabalho com parte fixa no código: `/data-storage` (latências, `DataStoragePage.tsx:8-14`) e `/observability` ("2.8M", `ObservabilityOTelPage.tsx:119`).

A classificação de cada tela está na tabela de cobertura (seção 9).

**Redirecionamentos** (sem tela própria): `/dashboard` → `/` (`src/App.tsx:307`); `/super-cerebro` → `/brain` (`src/App.tsx:406`); `/automations` → `/automation` (`src/App.tsx:543`); `/deploy/openclaw` → `/openclaw` (`src/App.tsx:622`); `/vendas` → `/crm` (`src/App.tsx:647`); `/federated-learning` → `/fine-tuning` (`src/App.tsx:1163`); `/multi-tenancy` → `/team` (`src/App.tsx:1167`); `/disaster-recovery` → `/observability/dr-drills` (`src/App.tsx:1473`).

---

## 3. Referências de proporção

Referências de tamanho e densidade em produtos de trabalho maduros. Servem de régua, não de modelo a copiar.

| Produto         | O que serve de régua                                                                                                                                                                   | Fonte                                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Carbon (IBM)    | Linhas de tabela em 24, 32, 40, 48 e 64 px; a de 64 é recomendada só quando a linha tem dois níveis de texto. Texto de interface em 14 px e título produtivo de até 32 px na versão 10 | [Tabela](https://carbondesignsystem.com/components/data-table/style) · [Tipografia produtiva](https://v10.carbondesignsystem.com/guidelines/typography/productive) |
| Primer (GitHub) | Corpo 14 px e título médio 20 px, peso 600                                                                                                                                             | [Tipografia](https://primer.style/product/primitives/typography)                                                                                                   |

**Comparação:** o Fator X usa título de 48 px e linha de tabela com mediana de 61 px, contra 20 px e 32 a 48 px nas referências.

---

## 4. Inventário em números

"Usos" são ocorrências no código (670 arquivos de tela, sem testes). "Medido" vem das 142 telas abertas em 1366×768, tema escuro.

### 4.1 Linha de base

É o número que vai medir o progresso.

| Dimensão                               | Regra usada na conta                           |                        Hoje |
| -------------------------------------- | ---------------------------------------------- | --------------------------: |
| Título de página                       | até 28 px                                      |  **7,0%** (10 de 142 telas) |
| Texto legível                          | 12 px ou mais (medido)                         | **44,4%** (5.759 de 12.965) |
| Peso de letra                          | peso realmente carregado                       |              89,6% de 2.769 |
| Cor por token                          | token em vez de cor solta                      |             99,4% de 15.480 |
| Contraste, tema escuro                 | 4,5:1 (3:1 em texto grande)                    |             92,1% de 12.102 |
| Contraste, tema claro                  | idem                                           |             88,4% de 12.469 |
| Espaçamento                            | 0, 4, 8, 12, 16, 24, 32, 48, 64                |             81,9% de 14.551 |
| Raio de canto                          | 4 raios mais usados (`md`, `lg`, `xl`, `full`) |              71,7% de 2.385 |
| Sombra                                 | 3 sombras do sistema (`sm`, `md`, `lg`)        |                43,4% de 468 |
| Altura de botão                        | 32, 36 ou 40 px (medido)                       |              61,5% de 2.082 |
| Altura de campo                        | 32, 36 ou 40 px (medido)                       |                82,3% de 283 |
| Ícone                                  | 16, 20 ou 24 px (medido)                       |              55,0% de 4.021 |
| Duração de animação                    | 150 a 250 ms                                   |                14,6% de 205 |
| Tabela com cabeçalho fixo              | —                                              |            **0%** (0 de 27) |
| Tabela com 8 linhas visíveis           | em 1366×768                                    |              7,4% (2 de 27) |
| Consulta com erro na tela              | —                                              |       **14,2%** (22 de 155) |
| Sem quebra em 1366 px                  | sem rolagem lateral nem corte                  |                       93,6% |
| Sem quebra em 375 px                   | idem                                           |                   **57,4%** |
| Sem quebra em 375 px, conteúdo extremo | idem, 135 telas medidas                        |                   **38,5%** |

### 4.2 Escala e proporção

**Título por tela:** 48 px em 109 telas, 30 px em 19, 24 px em 6, 36 px em 2, 16 px em 2, 60 px em 1, 32 px em 1; 2 telas sem título principal. A razão entre título e corpo é de 3,7 vezes (48 ÷ 13); a régua do briefing dá entre 1,4 e 2.

**Os maiores textos do sistema**

|  px | Onde                                      | Evidência                                         |
| --: | ----------------------------------------- | ------------------------------------------------- |
|  60 | / — saudação do painel                    | `src/pages/DashboardPage.tsx:120`                 |
|  48 | 91 telas com o cabeçalho padrão           | `src/components/shared/PageHeader.tsx:43`         |
|  48 | / — números do painel                     | `src/pages/DashboardPage.tsx:239`                 |
|  48 | /agents                                   | `src/pages/AgentsPage.tsx:246`                    |
|  48 | /billing                                  | `src/pages/BillingPage.tsx:103`                   |
|  48 | /settings/budget                          | `src/pages/BudgetSettingsPage.tsx:108`            |
|  48 | /observability/chaos                      | `src/pages/ChaosLabPage.tsx:133`                  |
|  48 | /cost-optimizer                           | `src/pages/CostOptimizerPage.tsx:169`             |
|  48 | /datahub                                  | `src/pages/DataHubPage.tsx:189`                   |
|  48 | /deployments                              | `src/pages/DeploymentsPage.tsx:81`                |
|  48 | /knowledge                                | `src/pages/KnowledgePage.tsx:133`                 |
|  48 | /monitoring                               | `src/pages/MonitoringPage.tsx:199`                |
|  48 | /observability                            | `src/pages/ObservabilityOTelPage.tsx:90`          |
|  48 | /prompts                                  | `src/pages/PromptsPage.tsx:95`                    |
|  48 | /security                                 | `src/pages/SecurityPage.tsx:208`                  |
|  48 | /settings                                 | `src/pages/SettingsPage.tsx:155`                  |
|  48 | /agents/swarm                             | `src/pages/SwarmOrchestrationPage.tsx:109`        |
|  48 | /voice-agents                             | `src/pages/VoiceAgentsPage.tsx:230`               |
|  48 | /workflows                                | `src/pages/WorkflowsPage.tsx:135`                 |
|  48 | /smolagent — emoji de robô                | `src/pages/SmolagentPage.tsx:292`                 |
|  48 | /workflows — emoji do canvas vazio        | `src/components/workflows/WorkflowCanvas.tsx:359` |
|  48 | /auth — chamada de marca                  | `src/components/auth/AuthBrandingPanel.tsx:112`   |
|  40 | /docs/typography                          | `src/pages/TypographyDocsPage.tsx:85`             |
|  36 | /cost-optimizer — números                 | `src/pages/CostOptimizerPage.tsx:387`             |
|  36 | /help/:slug                               | `src/pages/PublicHelpCenterPage.tsx:88`           |
|  32 | /oracle                                   | `src/pages/OraclePage.tsx:42`                     |
|  32 | /billing e /agents/:id — cartão de número | `src/components/shared/MetricCard.tsx:83`         |
|  30 | /browser-agent                            | `src/pages/BrowserAgentPage.tsx:111`              |
|  30 | /agents/templates                         | `src/pages/AgentTemplatesPage.tsx:170`            |

Em `/auth` o tamanho é aceitável: é tela de vitrine.

**Antes do primeiro dado, em 1366×768:** o primeiro cartão ou linha aparece a 251 px (mediana). Nas 27 telas com tabela, a primeira linha aparece a 573 px, com mediana de 2 linhas visíveis; em 9 delas, nenhuma.

| Tela                           | 1ª linha (px) | Linhas visíveis | Altura da linha |
| ------------------------------ | ------------: | --------------: | --------------: |
| `/security/pentest-findings`   |           305 |               4 |              69 |
| `/docs/typography`             |           312 |               9 |              45 |
| `/security/sbom`               |           372 |               3 |             105 |
| `/admin`                       |           408 |               8 |              42 |
| `/security/secrets-rotation`   |           415 |               4 |              90 |
| `/docs/partitioning`           |           417 |               3 |              45 |
| `/security/changes`            |           459 |               5 |              60 |
| `/compliance-frameworks`       |           474 |               3 |              86 |
| `/security/bcp`                |           493 |               4 |              60 |
| `/security/vulnerabilities`    |           514 |               2 |             105 |
| `/creator-payouts`             |           520 |               4 |              60 |
| `/security/pentests`           |           532 |               3 |              65 |
| `/security/vendors`            |           537 |               2 |              91 |
| `/security/forensic-snapshots` |           573 |               2 |              69 |
| `/llm-cost-by-caller`          |           575 |               4 |              44 |
| `/crm`                         |           640 |               1 |              65 |
| `/agent-evals`                 |           646 |               1 |              69 |
| `/cost-simulator`              |           677 |               2 |              37 |
| `/browser-agent`               |           859 |               0 |              72 |
| `/security/risks`              |           997 |               0 |              65 |
| `/residency`                   |          1000 |               0 |              61 |
| `/team`                        |          1048 |               0 |              61 |
| `/routing`                     |          1227 |               0 |              45 |
| `/oracle`                      |          1360 |               0 |              47 |
| `/observability/slo`           |          1836 |               0 |              45 |
| `/tools`                       |          2917 |               0 |              48 |
| `/agents/:id`                  |          3238 |               0 |              32 |

**Alturas de botão (medido):** 36 px 544, 40 px 434, 32 px 294, 28 px 196, 24 px 78, 20 px 74, 44 px 51 — 20 alturas distintas entre as mais comuns. **Campos:** 40 px 161, 32 px 71, 28 px 18, 36 px 14, 48 px 11.
**Ícones:** 16 px 1.870, 12 px 910, 14 px 432, 10 px 245, 20 px 198, 24 px 123. Os de 10 px são ilegíveis.
**Largura útil em 1920 px:** 1.320 px em 90 telas, 1.360 em 17, 1.352 em 8 e mais 17 larguras isoladas (de 326 a 1.664). A causa são quatro limites concorrentes: `max-w-[1400px]` 93 usos, `[1440px]` 20, `[1200px]` 4, `[1600px]` 4.

### 4.3 Fontes e texto

- **Famílias carregadas:** Inter (300 a 700), Space Grotesk (300 a 700), JetBrains Mono (400 a 600), com `display=swap` (`index.html:25`). Todas em uso: Inter 54% dos textos, Space Grotesk 35%, JetBrains Mono 11%.
- **Pesos usados e não carregados:** `font-black` 259 vezes em 57 arquivos e `font-extrabold` 28 em 13. O navegador usa o 700 ou engrossa artificialmente.
- **Pesos carregados e pouco usados:** 300 não aparece em nenhuma das 142 telas medidas.
- **Tamanhos:** 19 classes de tamanho e 9 valores soltos. `text-meta` (11 px) responde por 4.944 de 7.388 usos (67%). `text-[9px]` tem 193 usos e `text-[8px]`, 11.
- **Tamanhos medidos na tela:** 11 px 50%, 13 px 22%, 16 px 16%, 9 px 5%, 24 px 2%, outros 5%.
- **Espaçamento de letra:** 7 variações, 728 usos. **Altura de linha:** 7 variações, 186 usos. **Caixa alta:** 781 usos.
- **Causa raiz do tamanho errado:** a função que junta classes não conhece os tamanhos do projeto e os descarta quando há uma cor junto (`src/lib/utils.ts:4`). Efeito: 557 de 1.367 botões e 435 de 995 etiquetas perdem o tamanho; 69 botões e 451 etiquetas perdem a cor da variante. A correção é em um arquivo, mas muda o visual de quase toda tela e pede conferência visual.

### 4.4 Cor e contraste

97 usos fora dos tokens: 36 da paleta crua do Tailwind (`text-white` 13, `bg-white` 4, `bg-black/60` 4) e 61 códigos de cor, na maioria em gráficos.

**Contraste dos pares de token** (calculado a partir de `src/index.css`; mínimo 4,5 para texto, 3 para borda de controle)

| Par                             |     Escuro |      Claro |
| ------------------------------- | ---------: | ---------: |
| Texto sobre cartão              |      15,74 |      17,88 |
| Texto suave sobre cartão        |      10,06 |       8,42 |
| **Texto do botão principal**    | **2,85** ✗ |       5,78 |
| **Texto sobre cor de destaque** | **2,13** ✗ | **2,22** ✗ |
| Texto do botão destrutivo       |     4,38 ✗ |     4,38 ✗ |
| Vermelho sobre cartão           |     4,32 ✗ |     4,38 ✗ |
| Verde sobre cartão              |       8,90 | **2,27** ✗ |
| Âmbar sobre cartão              |      12,49 | **1,99** ✗ |
| Ciano sobre cartão              |      11,55 | **1,72** ✗ |
| Roxo sobre cartão               |     4,01 ✗ |       4,55 |
| **Borda de campo sobre cartão** | **1,20** ✗ | **1,34** ✗ |

- No tema claro, sucesso e alerta são praticamente ilegíveis.
- Opacidade sobre texto suave (`text-muted-foreground/40` e parecidas, 164 usos) derruba o contraste; é o caso do breadcrumb, com 2,52:1.
- **Cinco classes de cor não existem** e o texto sai sem cor nenhuma: `text-nexus-primary` 25 usos, `text-warning` 19, `text-success` 15, `text-nexus-warning` 13, `bg-warning` 10. Exemplo: `src/pages/CostAnomaliesPage.tsx:90`.
- A definição de texto suave do tema escuro aparece duas vezes no mesmo arquivo (`src/index.css:95` e `:838`).

### 4.5 Espaço, forma e movimento

| Item                     | Distintos |  Usos | Observação                                                               |
| ------------------------ | --------: | ----: | ------------------------------------------------------------------------ |
| Padding                  |        91 | 5.337 | `p-3` 571, `py-2` 375, `px-2` 315                                        |
| Gap e espaço entre itens |        40 | 6.596 | `gap-2` 1.822                                                            |
| Margem                   |        70 | 2.639 | —                                                                        |
| Fora da grade de 4 px    |         — | 2.181 | 15% do total; meios-passos como `gap-1.5`                                |
| Raio                     |        30 | 2.405 | `rounded-lg` 681, `full` 396, `xl` 360; mais `[2.5rem]` 43 e `[2rem]` 28 |
| Sombra                   |        36 |   468 | `shadow-nexus-2xl` 55 e `xl` 45 em cartões comuns                        |
| Camadas (z-index)        |         9 |    59 | há `z-[9999]`, `z-[100]` e `z-[60]` soltos                               |
| Duração                  |         8 |   205 | `duration-500` é a mais usada (103), lenta para trabalho                 |
| Animação                 |        22 |   874 | 445 são o giro de carregando                                             |

- `* { transition }` aplica 200 ms a **todo** elemento da página (`src/index.css:141`).
- Ao receber foco, o canto do elemento muda de 10 para 6 px e pode ganhar dois contornos (`src/index.css:154` e `:824`).
- 22 classes de CSS sem uso; 37 `!important`; 37 estilos fixos escritos direto na tela.

### 4.6 Layout

Pontos de quebra padrão do Tailwind. Grades mais comuns: `grid-cols-2` 205, `md:grid-cols-2` 124, `md:grid-cols-4` 69. **`grid-cols-2` sem versão para celular** é uma das causas dos cortes em 375 px. O padding de página varia entre 16, 24, 32 e 40 px (`p-10` 145 usos).

### 4.7 Acessibilidade (medido)

| Item                                                                  | Ocorrências | Telas |
| --------------------------------------------------------------------- | ----------: | ----: |
| Botão só com ícone, sem nome acessível                                |         520 |    41 |
| Campo sem rótulo associado                                            |         214 |    71 |
| Alvo menor que 24×24 px                                               |         388 |   104 |
| Área clicável que não é botão nem link                                |         143 |    14 |
| Títulos fora de ordem (pula nível)                                    |           — |   113 |
| Dois títulos principais                                               |           — |     3 |
| Campo com letra menor que 16 px no celular (o iPhone aproxima a tela) |         225 |    66 |

As contagens repetem o mesmo defeito quando ele aparece em cada linha de uma lista. Movimento reduzido é respeitado no CSS (`src/index.css:164`).

---

## 5. Componentes, estados e textos

Leitura de código em `src/`, sem testes. Nas tabelas, `Arquivo:linha` sem pasta é o nome do arquivo `.tsx`; `p/` = `src/pages/` e `c/` = `src/components/`. **[heur]** = contagem por busca de texto, aproximada. **[Chrome]** = medido no navegador com o CSS do projeto em página de teste. As contagens podem diferir em 1 ou 2 das da seção 4 porque aqui os comentários foram excluídos.

### 5.1 Componentes duplicados ou feitos à mão

#### 5.1.1 Resumo

| Elemento        | Compartilhado (usos / arquivos)                           | Feito à mão (usos / arquivos)                                    | Substituir por                                                                                     |
| --------------- | --------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Botão           | `<Button>` 1.367 / 417                                    | `<button` 240 / 143                                              | `ui/button`; chip e item de lista → `ui/toggle` ou `ui/toggle-group`                               |
| Input           | `<Input>` 458 / 192                                       | `<input` 42 / 28 (fora de ui)                                    | `ui/input`; checkbox → `ui/checkbox`; range → `ui/slider`; arquivo → criar um `FileInput` (não há) |
| Select          | `ui/select`                                               | `<select` 20 / 11                                                | `ui/select`                                                                                        |
| Textarea        | `<Textarea>` 152 / 108                                    | `<textarea` 10 / 9                                               | `ui/textarea`                                                                                      |
| Tabela          | `<Table>` 25 / 22                                         | `<table` 44 / ~36                                                | `ui/table` — **o feito à mão é maioria**                                                           |
| Card            | `<Card>` 627 / 206                                        | `.nexus-card` 325 / 137                                          | escolher **um** (5.1.4)                                                                            |
| KPI             | `shared/MetricCard` importado por **3** arquivos          | ~35 componentes locais                                           | `shared/MetricCard`                                                                                |
| Badge de status | `shared/StatusBadge` 15 / 12                              | ~19 componentes locais + 117 pílulas soltas / 64 arquivos [heur] | `StatusBadge` para status, `ui/badge` para o resto                                                 |
| Abas            | `<Tabs>` 77 / 74                                          | 8 implementações                                                 | `ui/tabs`                                                                                          |
| Modal           | Dialog 123 / 108, AlertDialog 27 / 23, Sheet 14, Drawer 1 | 3 sobreposições                                                  | `ui/dialog`                                                                                        |
| Breadcrumb      | `shared/Breadcrumbs`                                      | `ui/breadcrumb` órfão                                            | manter o shared, apagar o de ui                                                                    |
| Vazio           | 3 componentes `EmptyState`                                | 375 textos / 246 arquivos [heur]                                 | um só `EmptyState`                                                                                 |
| Cabeçalho       | `PageHeader` em 91 páginas                                | `<h1` cru em 48 arquivos                                         | `PageHeader`                                                                                       |
| Carregando      | Skeleton 166 / 57; `Button loading` **9** usos            | `animate-spin` 445 / 261                                         | prop `loading` do Button; `Skeleton` para listas                                                   |

#### 5.1.2 Campos e botões crus

| Elemento                                        | Quem concentra                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Observação                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `<button`                                       | SLODashboard 8, WorkflowCanvas 7, RestoreDiffPreview 6, DraftRecoveryBanner 6, AdvancedSearchPanel 5; 4 cada: BlueprintModule, AgentCard, KPIDeepInsightsPanel, RestoreFeedbackBanner, AuthPage. 21 no agent-builder, 43 em páginas                                                                                                                                                                                                                                             | 112 sem `type` (dentro de form viram submit), 20 sem hover, 28 em formato de pílula |
| `<button` só com ícone, sem nome acessível (13) | OrchestratorModule:299, AgentCard:167, DataBrowserFilters:96, InlineEditCell:73,74, RecordSubComponents:113,119,134, DocOcrDialog:221, NotebookFormDialog:65, WorkflowCanvas:392,401, MarketplaceMonetizedPage:492                                                                                                                                                                                                                                                              | leitor de tela lê só "botão"                                                        |
| `<input`                                        | ToolsModule 7 (137, 155, 285, 300, 342, 369, 397); DeployModule 4 (389, 450, 483, 501); AlertRulesPanel 94, 139, 189; GuardrailsModule 371, 400; RAGModule 327, 349; AgentMetricsPage 321, 343. Um cada: OrchestrationModule:154, SettingsModule:138, TestingModule:370, SavedTestRunsPanel:129, ExecutionList:166, CreateEvaluationDialog:220, StreamingChat:180, DocumentUploadTab:134, SandboxFields:29, LGPDGovernancePage:525, ObservabilityOTelPage:163, SLODashboard:902 | 20 texto, 9 arquivo, 5 número, 4 checkbox, 1 senha, 1 busca, 1 range                |
| `<select`                                       | LGPDGovernancePage 252, 309, 338, 369, 381; AlertRulesPanel 106, 122, 151; SLODashboard 847, 860, 877; PromptModule 362, 375; GuardrailsModule:308; TestingModule:298; MCPServerPanel:95; PrivacyRightsPanel:117; GenerativeUI:267; CanvasEditor:234; MobileSDKPage:276                                                                                                                                                                                                         | visual muda por sistema operacional                                                 |
| `<textarea`                                     | GuardrailsConfig:70, RestoreSummaryShare:187, ShareTimelineState:188, ChatComposer:189, Bitrix24ApiTester:200, DeepResearchPanel:132, ManualCopyDialog:96, ContextTiersTab:195, SandboxExecutionPanel:262,435                                                                                                                                                                                                                                                                   |                                                                                     |

#### 5.1.3 `<table` cru

| Área        | Arquivo:linha                                                                                                                                                                                                                                                                                                                    |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Páginas     | SLODashboard 1879, 2018, 2653; BillingPage 268, 313; PartitioningDocsPage 180, 239; TypographyDocsPage 124, 181; AgentMetricsPage:247; CostSimulatorPage:163; DataResidencyPage:130; E2EESimulationPage:250; EvaluationsPage:139; KnowledgePage:458; LlmCostByCallerPage:171; RoutingConfigPage:271; TeamPage:162; ToolsPage:504 |
| Agentes     | SavedTestRunsPanel 110, 253; BillingModule:369; AgentFailuresTable:158; AgentRichMetrics:270; SimulationResultDialog:226; GuardrailsDiffPanel:248; VersionComparePanel:108                                                                                                                                                       |
| Integrações | Bitrix24WebhookPanel 204, 257; WhatsAppWebhookPanel 207, 260                                                                                                                                                                                                                                                                     |
| Dados       | DataBrowserTable:36; BulkEditDialog:184; DataHubExplorerTab:275; DataHubPermissionsTab:242; DataHubQueryBuilderTab:241; LiveRlsView:68                                                                                                                                                                                           |
| Outros      | RealTimeCostStream:239; CostBaselinePanel:114; AuditReportDialog:89; ConsensusMatrix:63; OracleAnalyticsPanel:182; GenerativeUI:29; ProgressiveSkillLoaderPanel:223                                                                                                                                                              |

#### 5.1.4 Card x `.nexus-card`

|                | `ui/card` (card.tsx:6-15) | `.nexus-card` (index.css:350-372)                                                                               |
| -------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Canto          | `rounded-lg`              | `rounded-xl`                                                                                                    |
| Espaço interno | p-6                       | p-5                                                                                                             |
| Hover          | nenhum                    | sobe e cresce **mesmo quando não é clicável**                                                                   |
| Usos           | 627 em 206 arquivos       | 325 em 137 (SettingsPage 10; ToolsPage 8; DataHubIdentityResolutionTab, DataHubSyncTab, PartitioningDocsPage 7) |

Recomendação: `Card` como único componente, com variante `interactive` só para o clicável. Há ainda 85 raios arbitrários (`rounded-[2rem]`, `[2.5rem]`…) em 32 arquivos: DashboardPage 13, CostOptimizerPage 6, DeploymentsPage 6.

#### 5.1.5 KPI feito por tela → `shared/MetricCard`

| Nome local               | Onde                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `StatCard` ×10           | AssetInventoryPage:773, BCPPage:890, ChangeManagementPage:903, IRPlaybooksPage:1010, RiskRegisterPage:400, SecretsRotationPage:395, MarketplaceMonetizedPage:304, SkillHarvestPage:782, E2EESimulationPage:284, AuditReportDialog:126                                                                                                                  |
| `MetricCard` homônimo ×4 | SLODashboard:216, ObservabilityOTelPage:373, ContextTiersTab:228, QuickAgentTestPanel:375                                                                                                                                                                                                                                                              |
| `KpiCard` / `Kpi` ×4     | AgentMetricsPage:393, SkillbookAuditPage:658, TracesTimelinePage:547, AgentTracesPage:715                                                                                                                                                                                                                                                              |
| `Metric` ×10             | DbHealthCard:208, CostEstimateCard:96, ExperimentsModule:354, BehaviorImpactPanel:373, CadenceRunsPanel:27, RealtimeVectorCharts:168, SkillOverflowAlertCard:126, CostSimulatorPage:243, PromptExperimentsPage:236, TracesTimelinePage:574                                                                                                             |
| `Stat` ×5                | AlertSimulationPanel:171, ViolationDrillDownDialog:362, ReplayDialog:938, SlackDlqPanel:133, SkillbookAuditPage:676                                                                                                                                                                                                                                    |
| Outros ×10               | MetricBox ObservabilityModule:369; HeaderMetric DayDrillDownDrawer:287; ChangelogStat RestoreChangelogEditor:163; MiniStat SimulationResultDialog:337; SummaryStat ExecutionTimeline:618; MetricBlock SlackHealthCard:92; MetricItem AgentArenaPage:343; FinOpsMetricCard CostOptimizerPage:379; StatsCard SchemaDictionaryPage:55; CrmSummaryCards:13 |

Efeito: o mesmo tipo de número aparece em `text-title-sm`, `text-title`, `text-2xl`, `text-hero` e `text-4xl font-black`, com 6 espaçamentos (p-2.5 a p-8) e 4 raios. `MetricCard` precisa de uma variante compacta para absorver `Metric` e `Stat`.

#### 5.1.6 Badges locais

| Tipo           | Onde                                                                                                                                                                                                                                                                                                           | Substituir por                                          |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Status         | OpenclawStatusBadge:17, E2EESyncStatusBadge:15, `SyncBadge` AgentTracesPage:700, `StatusPill` MCPServersPage:21, `StatusChip` DraftRecoveryBanner:458, `StatusBadge` **homônimos** em SLODashboard:164 e SecretsRotationPage:416                                                                               | `shared/StatusBadge`                                    |
| Categoria      | ReadinessBadge:8, NexusBadge:24, `SummaryChip` AgentFailuresTable:204, `RestoreOptionBadge` RestoreHistorySection:874, `FilterChip` FilteredEmptyState:45, `ChangeKindBadge`/`RiskBadge` RestoreVersionDialog:328/374, LeadScoreBadge:56, MemoryTierBadge:35, AgentDrilldownBadge:11, SkillAttributionBadge:19 | `ui/badge` com variantes success, warning, danger, info |
| Pílulas soltas | 117 em 64 arquivos (RestoreHistorySection 8, ShareTimelineState 8, CompiledPromptPreview 7); 48 com cor semântica em 32 [heur]                                                                                                                                                                                 | idem                                                    |

`ui/badge` não tem variante de sucesso nem de aviso: é a razão de tanta cor escrita à mão. `NexusBadge` tem 21 cores arbitrárias fora dos tokens; ReadinessModule 11; BillingModule 10.

#### 5.1.7 Abas, modais, breadcrumb

| Item                        | Onde                                                                                                                                                        | Problema                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Abas com `role="tab"`       | agent-builder/TabNavigation:20,29; InteractiveSLOPanel:200,211; KPIDeepInsightsPanel:259,272; ViolationDrillDownDialog:194,203; QuickCreateWizard:1244,1254 | navegação por setas depende de cada um (NÃO VERIFICADO)     |
| Abas só visuais, sem `role` | Bitrix24ApiTester:262,268; RoutingEventsMonitor:85,91; AgentCardViewer:110                                                                                  | leitor de tela não sabe que é aba                           |
| Sobreposições à mão         | DataHubExplorerTab:368 (sem `role="dialog"`), KeyboardShortcutsDialog:59,64, OnboardingTour:135,145                                                         | usar `ui/dialog`                                            |
| Breadcrumb **duplicado**    | `AppLayout.tsx:213` (visível em telas `lg+`) **e** `PageHeader.tsx:32`, que só esconde com `hideBreadcrumbs`                                                | 91 páginas mostram o caminho duas vezes no desktop          |
| Rótulos do breadcrumb       | `Breadcrumbs.tsx:8-44`                                                                                                                                      | mistura idiomas; rota não mapeada mostra o texto cru da URL |

#### 5.1.8 Estados vazios

| Variante                      | Onde                                                                                                                                                                                                                                                                | Uso                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `shared/EmptyState`           | usa emoji como ilustração (linhas 15-20)                                                                                                                                                                                                                            | 33 usos, 20 imports |
| `shared/SharedEmptyState`     |                                                                                                                                                                                                                                                                     | 3 imports           |
| `agent-builder/ui/EmptyState` |                                                                                                                                                                                                                                                                     | 1                   |
| Locais (9)                    | EmptyChart AgentRichMetrics:344, EmptySection DayDrillDownDrawer:339, EmptyTimelineState InteractiveSLOPanel:463, EmptyTracesForAgent:53, FilteredEmptyState:65, EmptyChatState:5, EmptySecondary RecordSubComponents:150, EmptyDiff StateDiff:76, CanvasEditor:322 |                     |
| Só texto                      | 375 frases em 246 arquivos; 241 deles sem nenhum `EmptyState` (LGPDGovernancePage 6, SLODashboard 5, SystemJobsPage 5)                                                                                                                                              | [heur]              |

Unificar em `SharedEmptyState` (já usa ícone, tem tamanhos e ação) e renomear para `EmptyState`.

#### 5.1.9 Páginas com `<h1` cru (sem `PageHeader`)

AgentOrchestrationPage:166, AgentSimulationPage:84, AgentTemplatesPage:170, AgentsPage:246, BCPPage:293, BillingPage:103, BrowserAgentPage:111, BudgetSettingsPage:108, ChangeManagementPage:291, ChaosLabPage:133, CostAnomaliesPage:57, CostOptimizerPage:169, DRDrillsPage:184, DashboardPage:120, DataHubPage:189, DeploymentsPage:81, GameDayLivePage:186, IRPlaybooksPage:346, IncidentPlaybooksPage:202, KnowledgeGraphPage:88, KnowledgePage:133, MonitoringPage:199, ObservabilityOTelPage:90, OncallPage:85, OraclePage:42, PentestFindingsPage:121, PromptsPage:95, RoutingConfigPage:128, SLODashboard:768, SearchPage:56, SecretsRotationPage:152, SecurityPage:208, SettingsPage:155, SwarmOrchestrationPage:109, VoiceAgentsPage:230, VoiceTelephonyPage:39, WorkflowsPage:135; componentes AgentBuilderLayout:123, CreateAgentWizard:317, QuickCreateWizard:1235.

| Caso                               | Páginas                                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Legítimo (públicas/autenticação)   | AuthPage:181, NotFound:19, PublicForumPage:60,244, PublicHelpCenterPage:88,291, PublicNoteView:57,77, ResetPasswordPage:139,153,175 |
| Dois títulos                       | AgentDetailPage (h1 na 180 + PageHeader)                                                                                            |
| Nenhum título no arquivo da página | AgentBuilder, ArticleEditorPage, CreateAgentPage, PostmortemEditorPage (os dois de agente recebem o h1 do componente filho)         |

### A.10 Componentes sem nenhum import

| Pasta                 | Arquivos                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `c/shared`            | LoadingSpinner                                                                                                                                                |
| `c/ui`                | accordion, aspect-ratio, avatar, breadcrumb, calendar, carousel, context-menu, form, input-otp, menubar, navigation-menu, pagination, resizable, use-toast.ts |
| Página fora das rotas | `p/Index.tsx`                                                                                                                                                 |

`form.tsx` é o único com estado de erro ligado ao campo: vale **adotar**, não apagar. Também há dois sistemas de toast montados ao mesmo tempo (`App.tsx` importa `ui/sonner` e `ui/toaster`).

### 5.2 Estados dos componentes base (`src/components/ui`)

Número = linha onde o estado está. **falta** = não existe. — = não se aplica.

| Componente                    | Hover                           | Foco por teclado                           | Active         | Disabled                               | Loading                  | Erro                |
| ----------------------------- | ------------------------------- | ------------------------------------------ | -------------- | -------------------------------------- | ------------------------ | ------------------- |
| button                        | 13-23                           | 8                                          | 8 (scale .97)  | 8                                      | 42, 58 (sem `aria-busy`) | —                   |
| input                         | **falta**                       | 11                                         | —              | 11                                     | —                        | **falta**           |
| textarea                      | **falta**                       | 11                                         | —              | 11                                     | —                        | **falta**           |
| select (gatilho)              | **falta**                       | 20, com `focus:` (acende também no clique) | —              | 20                                     | **falta**                | **falta**           |
| select (item)                 | 108 via `focus:`                | 108                                        | —              | 108                                    | —                        | —                   |
| checkbox                      | **falta**                       | 14                                         | marcado 14     | 14                                     | —                        | **falta**           |
| radio-group                   | **falta**                       | 23                                         | marcado        | 23                                     | —                        | **falta**           |
| switch                        | **falta**                       | 12                                         | ligado 12      | 12                                     | **falta**                | **falta**           |
| slider                        | **falta**                       | 18                                         | **falta**      | 18                                     | —                        | **falta**           |
| toggle / toggle-group         | 8                               | 8                                          | ligado 8       | 8                                      | —                        | —                   |
| tabs (gatilho)                | **falta**                       | 30                                         | selecionada 30 | 30                                     | —                        | —                   |
| dialog / sheet (botão fechar) | 45 / 60                         | `focus:` 45 / 60                           | —              | 45 / 60                                | —                        | —                   |
| dropdown-menu                 | via `focus:` 82, 98, 121        | idem                                       | —              | 82, 98, 121; **falta** no submenu (28) | —                        | —                   |
| command                       | 108 (selecionado)               | campo 47 **sem anel próprio**              | —              | 47, 108                                | —                        | —                   |
| accordion                     | 25 (sublinhado)                 | **falta próprio**                          | aberto         | **falta**                              | —                        | —                   |
| table (linha)                 | 37                              | —                                          | selecionada 37 | —                                      | —                        | —                   |
| badge                         | 7, embora **não seja clicável** | 7                                          | —              | —                                      | —                        | —                   |
| form                          | —                               | —                                          | —              | —                                      | —                        | 91, 110 (**órfão**) |

| Conclusão                            | Evidência                                                                                                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Nenhum campo mostra erro sozinho     | só `form.tsx` põe `aria-invalid`, e ninguém o importa                                                                            |
| `loading` do botão quase não é usado | 9 de 1.367; o padrão é `Loader2` à mão (445 `animate-spin`)                                                                      |
| Alvo de toque pequeno                | checkbox e radio com 16px                                                                                                        |
| `Button asChild loading`             | o `Slot` recebe mais de um filho (button.tsx:58): risco de quebra, NÃO VERIFICADO em execução                                    |
| Inglês fixo no componente            | "Close" dialog:47, sheet:62; "Toggle Sidebar" sidebar:270,284,287. Nos órfãos: pagination:55-86, carousel:189,217, breadcrumb:77 |
| toast.tsx:70                         | cor `red-600` fora dos tokens                                                                                                    |

### 5.3 Estados de tela

#### 5.3.1 Páginas com `useQuery` próprio: o que falta em cada consulta

155 consultas em 61 páginas: **133 sem erro tratado** (49 páginas não tratam nenhum, 57 deixam ao menos um) e **72 sem indicador de carregando**. Não há aviso global de erro de leitura: `App.tsx:165-180` só trata gravação. Exemplo concreto: `AgentsPage.tsx:89` ignora o erro, e com falha a tela mostra "Sua frota está vazia" (:487).

Colunas "sem erro" e "sem carregando" trazem a **linha da consulta**. "Vazio" é por página [heur]. Consulta auxiliar (contador, nome no título) sem carregando é menos grave do que a principal.

| Página                   | Consultas | Sem erro (linhas)          | Sem carregando (linhas) | Vazio     |
| ------------------------ | --------- | -------------------------- | ----------------------- | --------- |
| KnowledgeManagementPage  | 7         | 63, 68, 73, 79, 85, 103    | 63, 68, 73, 79, 85, 103 | ok        |
| MarketplaceMonetizedPage | 6         | 65, 70, 71, 75, 398, 402   | 70, 71, 75, 402         | ok        |
| MonitoringPage           | 6         | 90, 95, 103, 108, 118, 125 | 90, 108, 118            | ok        |
| GovernancePage           | 5         | 123, 129, 135, 141, 249    | 129, 249                | ok        |
| PromptExperimentsPage    | 5         | 52, 160, 257, 261, 266     | 160, 257, 261, 266      | ok        |
| SystemJobsPage           | 5         | 103, 117, 131, 145, 159    | ok                      | ok        |
| VendorsPage              | 5         | 134, 139, 599, 775, 935    | 139, 599, 775, 935      | ok        |
| AgentInstalledSkillsPage | 4         | 99, 111, 125, 138          | 125                     | ok        |
| AgentTracesPage          | 4         | 131, 137, 217, 222         | 131, 137, 217           | ok        |
| BillingPage              | 4         | 27, 34, 41, 303            | 41                      | ok        |
| PublicForumPage          | 4         | 32, 87, 212, 216           | 32, 87, 212, 216        | ok        |
| SkillbookAuditPage       | 4         | 73, 77, 81, 82             | ok                      | ok        |
| ArticleEditorPage        | 3         | 43, 202, 259               | 202, 259                | ok        |
| CostOptimizerPage        | 6         | 42, 73, 78                 | 42, 73                  | ok        |
| DashboardPage            | 3         | 65, 72, 91                 | 72, 91                  | ok        |
| DeploymentsPage          | 3         | 46, 51, 57                 | 51, 57                  | ok        |
| KnowledgePage            | 3         | 78, 603, 609               | 603, 609                | ok        |
| RiskRegisterPage         | 3         | 97, 107, 571               | 107, 571                | ok        |
| TeamPage                 | 3         | 44, 60, 66                 | 60, 66                  | ok        |
| WebhookEventsPage        | 3         | 71, 93, 107                | ok                      | ok        |
| AgentAlertsPage          | 2         | 37, 43                     | 37, 43                  | ok        |
| AgentVersioningPage      | 2         | 156, 162                   | 156                     | ok        |
| BudgetSettingsPage       | 3         | 36, 49                     | 36, 49                  | ok        |
| BudgetsPage              | 2         | 78, 92                     | 92                      | ok        |
| ComplianceFrameworksPage | 2         | 76, 86                     | 86                      | ok        |
| CrmPage                  | 4         | 82, 90                     | 70                      | ok        |
| LGPDCompliancePage       | 2         | 38, 43                     | 38, 43                  | ok        |
| ObservabilityOTelPage    | 2         | 30, 36                     | 36                      | ok        |
| OpenclawDeployPage       | 3         | 56, 66                     | ok                      | ok        |
| PentestPage              | 2         | 106, 119                   | 119                     | ok        |
| PromptEditorPage         | 2         | 61, 67                     | 61                      | **falta** |
| PromptsPage              | 2         | 34, 39                     | 34                      | ok        |
| RoutingConfigPage        | 2         | 54, 59                     | 59                      | ok        |
| SyntheticMonitoringPage  | 2         | 51, 152                    | 51, 152                 | ok        |
| AdminPage                | 1         | 97                         | ok                      | ok        |
| AgentDetailPage          | 2         | 342                        | ok                      | ok        |
| AgentTemplatesPage       | 1         | 84                         | 84                      | ok        |
| AgentsPage               | 1         | 89                         | ok                      | ok        |
| ApprovalQueuePage        | 1         | 24                         | ok                      | ok        |
| BrowserAgentPage         | 1         | 60                         | 60                      | ok        |
| CostAnomaliesPage        | 1         | 28                         | ok                      | ok        |
| CostSimulatorPage        | 1         | 28                         | ok                      | ok        |
| DataStoragePage          | 1         | 19                         | 19                      | **falta** |
| EvaluationsPage          | 1         | 18                         | ok                      | ok        |
| ForensicSnapshotsPage    | 1         | 57                         | ok                      | ok        |
| FreezeWindowsPage        | 1         | 86                         | ok                      | ok        |
| IPWhitelistPage          | 1         | 61                         | ok                      | ok        |
| KnowledgeDecayPage       | 1         | 72                         | ok                      | ok        |
| LGPDGovernancePage       | 7         | 93                         | 93                      | ok        |
| MCPServersPage           | 1         | 43                         | ok                      | ok        |
| MemoryPage               | 1         | 39                         | ok                      | ok        |
| PerformancePage          | 1         | 55                         | ok                      | ok        |
| PublicHelpCenterPage     | 4         | 142                        | 133, 142, 265           | ok        |
| SettingsPage             | 1         | 134                        | 134                     | **falta** |
| SkillsMarketplacePage    | 1         | 78                         | ok                      | ok        |
| ToolsPage                | 1         | 152                        | ok                      | **falta** |
| WorkflowsPage            | 1         | 46                         | 46                      | ok        |

**Referência a copiar:** CreatorPayoutsPage, KnowledgeGraphPage, SchemaDictionaryPage, SkillLibraryPage tratam erro em todas as consultas; LGPDGovernancePage em 6 de 7.

#### 5.3.2 Páginas que buscam com `useEffect` + `await` (52) [heur]

| Falta                                                           | Páginas                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Erro na tela** (só toast ou log; depois a lista parece vazia) | todas menos AgentMetricsPage, FineTuningPage, ResetPasswordPage e SLODashboard. As de maior peso: AssetInventoryPage, BCPPage, BCPTestRunsPage, ChangeManagementPage, ChaosExperimentsPage, ChaosLabPage, DRDrillsPage, EmailCalendarTriggersPage, GameDaysPage, IRPlaybooksPage, IncidentPlaybooksPage, OncallPage, PentestFindingsPage, PermissionsPage, PostmortemsPage, SBOMPage, SecretsRotationPage, SyntheticDataPage, TracesTimelinePage, VulnerabilitiesPage |
| Carregando                                                      | AgentSimulationPage, ComputerUsePage, SuperCerebroPage, VoiceAgentStudioPage                                                                                                                                                                                                                                                                                                                                                                                          |
| Vazio                                                           | AIStudioPage, AgentArenaPage, RolePermissionsPage, RolesPage, SuperCerebroPage, SwarmOrchestrationPage                                                                                                                                                                                                                                                                                                                                                                |

Páginas que só montam componentes filhos (SuperCerebroPage 9, SecurityPage 7, DataHubPage 5, SlackSettingsPage 4) dependem do estado de cada filho; não foram avaliadas filho a filho.

#### 5.3.3 `catch` que só registra no log ou não faz nada

633 blocos `catch`; **34 só logam** (30 arquivos) e **81 vazios** (47 arquivos).

| Tipo                                  | Onde                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Só loga — páginas                     | AgentTemplatesPage:129, AssetInventoryPage:237, CodeInterpreterPage:74, DRDrillsPage:172, FineTuningPage:189,237, IRPlaybooksPage:148, IncidentPlaybooksPage:97, MemoryPage:46, OncallPage:43, ReplayForkPage:104, SmolagentPage:61, VendorsPage:131, VoiceAgentStudioPage:117                                                                                                                   |
| Só loga — componentes                 | AppSidebar:251,287,302, MCPServerManager:60,76, GuardrailsConfig:43, SettingsModule:47, ConversationalBuilder:154, VersionDiffDialog:51, RecordSubComponents:399, A2APanel:43, AppLayout:174, OpenclawWhatsappSetup:50, OpenclawEventsPanel:69, SecurityMonitoringPanel:82, CommandPalette:122, SkillAutoRecommendationsPanel:168, AutoFactsTab:38, use-workflow-persistence:42, useSLOAlerts:74 |
| Vazios                                | draftStore 6, useFilterPersistence 6, StepQuickPrompt 4, SLODashboard:508,521,532,678; muitos protegem `localStorage` e são aceitáveis                                                                                                                                                                                                                                                           |
| **Mostra sucesso mesmo quando falha** | `WorkflowsPage.tsx:85-88` (engole o erro e exibe "Workflow removido"); `ObservabilityModule.tsx:458-462` (não lê o `error` do `delete` e exibe "Teste removido")                                                                                                                                                                                                                                 |
| Exclusão sem tratamento de erro       | MCPServerManager:66, AlertRulesPanel:68, VoiceAgentsPage:195                                                                                                                                                                                                                                                                                                                                     |

#### 5.3.4 Exclusão **sem confirmação** (33 ações em 31 arquivos)

Critério: o clique chama direto uma exclusão gravada em serviço ou banco e o arquivo não tem nenhuma forma de confirmação. Remoção de linha de formulário ainda não salvo ficou fora.

| Gravidade                                    | Ação : linha                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Alta** (segurança, conformidade, produção) | AccessControlPanel:225 (IP liberado) e :323 (país liberado); GovernancePage:508 (janela de congelamento); ComplianceFrameworksPage:286 (controle); RoutingConfigPage:333 (rota); AlertRulesPanel:212; AlertRulesList:116 (via AgentAlertsPage); Bitrix24WebhookPanel:230; WhatsAppWebhookPanel:233; MCPServersPage:172; MCPServersPanel:131; MCPServerManager:167; AutomationRulesPanel:165; WorkflowListTab:90 (**workflow inteiro**, via WorkflowsPage:271); WorkflowSchedulerTab:149; IRPlaybooksPage:780 (passo do playbook) |
| **Média** (perde trabalho)                   | EvalsModule:216 e AgentEvalsPage:240 (dataset); ObservabilityModule:551 (teste A/B); SkillsModule:262 e SkillLibraryInstallPanel:230 (desinstala skill); CadenceStepsEditor:123; TemplateLinkedSkillsPanel:224; PostmortemEditorPage:393; ForkHistoryPanel:76; PodcastPanel:134; PropertiesPanel:139                                                                                                                                                                                                                             |
| **Baixa** (histórico)                        | OracleHistory:263, ResearchHistoryPanel:334, BrowserAgentPage:357, VoiceAgentsPage:423, HarvestCheckpointsCard:112,172                                                                                                                                                                                                                                                                                                                                                                                                           |

Botões de lixeira **sem nome acessível** nesse grupo (abertos e conferidos): EvalsModule:216, AgentEvalsPage:240, GovernancePage:508, ComplianceFrameworksPage:286, BrowserAgentPage:357, AccessControlPanel:225, ObservabilityModule:551.

#### 5.3.5 `confirm()` nativo (36 em 34 arquivos)

| Situação                     | Qtd | Onde                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Não diz o nome do item**   | 17  | OrchestratorModule:213 ("Remover?"), ExperimentsModule:216, CanvasesPanel:32, SketchPanel:154, VersionHistoryPanel:51, AgentOrchestrationPage:138, AgentWorkflowsPage:183, ChaosExperimentsPage:136, ChaosLabPage:106 (todos os experimentos), DRDrillsPage:154, IRPlaybooksPage:225, IncidentPlaybooksPage:178, KnowledgeManagementPage:312, OncallPage:76, PromptExperimentsPage:122, SyntheticDataPage:115, agentBuilderStore:213 (sobrescrever conflito) |
| Diz parte (versão ou escopo) | 2   | PromptModule:318, PrivacyRightsPanel:198 (**exclusão LGPD irreversível por caixa do navegador**)                                                                                                                                                                                                                                                                                                                                                             |
| Diz o nome                   | 17  | RestorePresetMenu:292, SavedTestRunsPanel:56, DocumentUploadTab:205,218, NoteEditor:129, TemplatesPanel:86, AgentExperimentsPage:382, AgentInstalledSkillsPage:383, BudgetsPage:342, EmailCalendarTriggersPage:82, FreezeWindowsPage:362, IPWhitelistPage:264, SBOMPage:94, SecretsRotationPage:132, SyntheticMonitoringPage:77, VendorsPage:663,701                                                                                                         |

`AlertDialog` próprio que também não diz o nome (10): ContactDialog:227, CompanyDialog:217, DealDialog:400, PromptHistoryPanel:232, WorkflowCanvasTab:196, KnowledgeBaseDetail:309,440, GuardrailPolicies:223, EvaluationDatasetsPanel:240,368, e BillingPage:231, que nem descrição tem (11 com ele).
`prompt()` nativo (8): OrchestratorModule:160, RichEditor:66,70, AdvancedSearchPanel:116, NoteEditor:214, TemplatesPanel:45, AssetInventoryPage:268, VendorsPage:686.

**Substituto único:** `shared/ConfirmDialog`, criado para trocar o `window.confirm()` e hoje usado em só 2 arquivos (DraftRecoveryBanner, SettingsModule).

### 5.4 Textos

#### 5.4.1 Inglês na interface

726 trechos em 274 arquivos têm só palavras inglesas, 145 deles com duas palavras ou mais [heur; inclui termos aceitáveis como "Tokens" e "Prompt"]. Mais presentes: "Status" 48 (válido em português), "Tokens" 47, "Input" 15, "Workflows" 12, "Staging" 11, "Output" 11, "Score" 17.

| #   | Texto                                                                       | Onde                                                                | Sugestão                                                    |
| --- | --------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | Control Center                                                              | p/SettingsPage:156 (h1)                                             | Configurações                                               |
| 2   | Agent Forge                                                                 | c/agent-builder/AgentBuilderLayout:124 (h1)                         | Construtor de agentes                                       |
| 3   | Swarm Orchestration                                                         | p/SwarmOrchestrationPage:110 (h1)                                   | Orquestração de vários agentes                              |
| 4   | Trigger Swarm Deliberation                                                  | p/SwarmOrchestrationPage:136                                        | Iniciar discussão entre agentes                             |
| 5   | Agent Battle Arena                                                          | p/AgentArenaPage:116; AppSidebar:203                                | Comparar agentes                                            |
| 6   | Billing & Usage                                                             | p/BillingPage:103 (h1)                                              | Faturamento e uso                                           |
| 7   | Budget & Limits                                                             | p/BudgetSettingsPage:108 (h1); DeployModule:476                     | Orçamento e limites                                         |
| 8   | Cost Optimizer                                                              | p/CostOptimizerPage:169 (h1); AppSidebar:165                        | Otimização de custos                                        |
| 9   | Agent Simulation Lab                                                        | p/AgentSimulationPage:85 (h1)                                       | Simulação de agentes                                        |
| 10  | Knowledge Graph                                                             | p/KnowledgeGraphPage:89 (h1); AppSidebar:163                        | Mapa de conhecimento                                        |
| 11  | Canary Deployments                                                          | p/CanaryDeploymentsPage:39                                          | Liberação gradual                                           |
| 12  | Synthetic Monitoring                                                        | p/SyntheticMonitoringPage:180; AppSidebar:194                       | Monitoramento sintético                                     |
| 13  | Compliance Reports                                                          | p/ComplianceReportsPage:190; AppSidebar:160                         | Relatórios de conformidade                                  |
| 14  | Data Residency & Multi-Tenant                                               | p/DataResidencyPage:35                                              | Localização dos dados                                       |
| 15  | Email & Calendar Triggers                                                   | p/EmailCalendarTriggersPage:135                                     | Gatilhos de e-mail e agenda                                 |
| 16  | Chaos Lab                                                                   | p/ChaosLabPage:133; AppSidebar:193                                  | Laboratório de falhas                                       |
| 17  | SLO Dashboard                                                               | p/SLODashboard:769                                                  | Painel de metas de serviço                                  |
| 18  | Voice Agents & Telefonia                                                    | p/VoiceTelephonyPage:40                                             | Voz e telefonia                                             |
| 19  | Agent Debugger                                                              | p/AgentDebuggerPage:72                                              | Depurador de agentes                                        |
| 20  | Code Interpreter                                                            | p/CodeInterpreterPage:131                                           | Executor de código                                          |
| 21  | Vision Agents                                                               | p/VisionAgentsPage:52                                               | Agentes de visão                                            |
| 22  | Widget Builder                                                              | p/WidgetBuilderPage:91                                              | Criador de widget                                           |
| 23  | Skills Marketplace                                                          | p/SkillsMarketplacePage:97                                          | Loja de skills                                              |
| 24  | Live Agent Viewport / Live View                                             | p/BrowserAgentPage:293,306                                          | Tela ao vivo                                                |
| 25  | Live Viewport (Sandbox Isolated)                                            | p/ComputerUsePage:118                                               | Tela ao vivo (ambiente isolado)                             |
| 26  | Neural Reasoning / Neural Settings                                          | p/ComputerUsePage:151,244                                           | Raciocínio / Ajustes                                        |
| 27  | Live Deployment / Total Requests                                            | p/DashboardPage:185,207                                             | No ar / Total de requisições                                |
| 28  | Cognitive Insights                                                          | p/DashboardPage:511                                                 | Observações                                                 |
| 29  | Neural Load Tracking / Cognitive Delay ms / Neural Processing Units         | c/dashboard/UsageCharts:192,312,343                                 | Uso / Latência (ms) / Tokens                                |
| 30  | Neural Ecosystem Status                                                     | p/KnowledgePage:546                                                 | Situação dos índices                                        |
| 31  | Auto-Scaling Ingestion / Ingestion Analytics                                | p/KnowledgePage:152,191                                             | Ingestão automática / Análise da ingestão                   |
| 32  | Safe-Rollback Enabled / Last Neural Commit / Prompt Library                 | p/PromptsPage:114,289,140                                           | Restauração ativa / Última versão / Biblioteca              |
| 33  | Quality Guardrails / Quality Score                                          | p/PromptEditorPage:324,614                                          | Regras de qualidade / Nota de qualidade                     |
| 34  | Collector Settings / System Health / Active Exporters / Trace Stream (Live) | p/ObservabilityOTelPage:110,140,285,154                             | Ajustes do coletor / Saúde / Exportadores / Rastros ao vivo |
| 35  | API Latency / Auto-scaling Group / 2 nodes active / Ready for Production?   | c/agent-builder/modules/DeployModule:282,286,287; TestingModule:212 | Latência / … / Pronto para produção?                        |
| 36  | Health Score / Avg Latency / Uptime                                         | p/AgentDetailPage:202,214,208                                       | Saúde / Latência média / Disponibilidade                    |
| 37  | Streaming Active / Tool Inventory / Autonomous Chat                         | p/SmolagentPage:316,335,311                                         | Transmitindo / Ferramentas / Conversa                       |
| 38  | Inference Engine / Vector Database / "{…} latency"                          | p/SettingsPage:585-600                                              | Motor / Banco vetorial / latência                           |
| 39  | Live Webhook Feed / Real-time                                               | c/routing/RoutingEventsMonitor:71,77                                | Eventos ao vivo                                             |
| 40  | Limit / UPGRADE / Industrial Intelligence                                   | c/layout/AppSidebar:463,470,349                                     | Limite / Mudar de plano / (retirar)                         |

Rodada seguinte: Audit Trail (AuditTrailPanel:129), Debug mode (AgentPlayground:184), Pass rate (EvalsModule:265, EvaluationsPage:103), Select model (IngestionConfigPanel:108), Run Worker (QueueMonitorPanel:131), Split traffic (PromptABTestPage:85), Tokens Saved (SearchTab:372), Total Traces (MonitoringPage:339).
Só 3 arquivos `.tsx` chamam `useI18n()`. Assim, o botão PT/EN da barra lateral (AppSidebar:518) muda só parte da tela.

#### 5.4.2 O menu diz uma coisa, a tela diz outra

| Menu (AppSidebar)                        | Título da tela                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Synthetic Data (:155)                    | **Monitoramento Sintético** (SyntheticDataPage:131), enquanto "Synthetic Monitoring" (:194) é outra tela com o mesmo sentido |
| Configurações (:239)                     | Control Center                                                                                                               |
| Faturamento (:236)                       | Billing & Usage                                                                                                              |
| Monitoramento (:189)                     | Observabilidade (MonitoringPage:200)                                                                                         |
| Observability (:166)                     | OpenTelemetry (ObservabilityOTelPage:91)                                                                                     |
| Segurança (:214)                         | Fortaleza de Segurança (SecurityPage:208)                                                                                    |
| Ferramentas (:126)                       | Mesh de Ferramentas & Capacidades (ToolsPage:240)                                                                            |
| Prompts (:128)                           | Engine de Prompts (PromptsPage:96)                                                                                           |
| Memória (:125)                           | Motor de Memória (MemoryPage:96)                                                                                             |
| Papéis (:234)                            | Funções (Roles) (RolesPage:53)                                                                                               |
| Orçamento (:238) **e** Orçamentos (:184) | Budget & Limits **e** Orçamentos e Custos                                                                                    |
| Marketplace Pro (:154)                   | Marketplace Monetizado                                                                                                       |
| Voice Agent (:204, `/voice`)             | 🎙️ Voice Agent Studio 10/10 (VoiceAgentStudioPage:210)                                                                       |
| Voice Realtime (:205, `/voice-agents`)   | Interface de Voz (VoiceAgentsPage:231)                                                                                       |

(ligação menu→tela deduzida pelo nome e pela rota, sem conferir cada rota; as de Orçamento, Orçamentos, Synthetic Data e Voz foram conferidas em `App.tsx`)

Também há dois títulos iguais: "A/B Testing de Prompts" em PromptABTestPage:40 e PromptExperimentsPage:79. E pares de menu quase idênticos: Engenharia de Caos / Chaos Lab; Avaliações / Eval de Agente; Playbooks / Playbooks (IR); Compliance Reports / Frameworks Compliance.

#### 5.4.3 Dois nomes para o mesmo conceito (trechos com cada palavra / arquivos)

| Conceito        | Nomes em uso                                            | Adotar                                                    |
| --------------- | ------------------------------------------------------- | --------------------------------------------------------- |
| Apagar          | remover 72/47, excluir 51/22, deletar 13/7, apagar 3/2  | **Excluir** (some do banco) e **Remover** (tira da lista) |
| Automação       | workflow 88/38, fluxo 17/15                             | um dos dois                                               |
| Pôr no ar       | deploy 34/18, publicar 17/8, implantar/implantação 13/6 | Publicar                                                  |
| Ferramenta      | ferramenta 71/42, tool 59/27                            | Ferramenta                                                |
| Skill           | skill 196/42, habilidade 5/4                            | Skill                                                     |
| Orçamento       | orçamento 39/12, budget 24/11                           | Orçamento                                                 |
| Rastro          | trace 116/41, rastro 4/4                                | um só                                                     |
| Conhecimento    | conhecimento 63/37, knowledge 17/14, collection 11/3    | Base de conhecimento                                      |
| Modelo pronto   | template 70/29, blueprint 15/6                          | Modelo                                                    |
| Papel de acesso | papel 23/10, role 6/5, "Funções (Roles)" 1              | Papel                                                     |
| Voltar versão   | rollback 45/13, restaurar 37/15                         | Restaurar                                                 |
| Avaliação       | avaliação 46/21, eval 3/2                               | Avaliação                                                 |
| Vários agentes  | multi-agente, swarm 3/2, enxame 2/2                     | Vários agentes                                            |

Verbos de botão: "Executar" 30, "Iniciar" 15, "Rodar" 7, "Disparar" 3, "Run" 1; "Exportar" 23, "Baixar" 5, "Download" 3; "Tentar de novo" 5 x "Tentar novamente" 3; "Atualizar" 32 x "Recarregar" 5.

#### 5.4.4 Capitalização (só textos em português, 2+ palavras) [heur]

| Elemento                   | Iniciais Maiúsculas | Só a primeira | Misto |
| -------------------------- | ------------------- | ------------- | ----- |
| Título de página           | 56                  | 10            | 1     |
| Título de cartão / diálogo | 163                 | 233           | 9     |
| Botão                      | 54                  | 170           | 1     |
| Rótulo de campo            | 35                  | 185           | 5     |
| Aviso (toast)              | 0                   | 441           | 30    |

Regra sugerida: só a primeira maiúscula em tudo, o que já é maioria em 4 de 5. Exemplos fora: "Próximo Passo" (AgentBuilderLayout:305), "Novo Dataset" (EvalsModule:93), "Salvar Versão" (PromptModule:269).

#### 5.4.5 Jargão

"Neural", "sináptico", "cognitivo" ou "frota" aparecem em cerca de 45 trechos; concentram KnowledgePage 8, DashboardPage 4, PromptsPage 3, PromptEditorPage 3, VoiceAgentStudioPage 3, UsageCharts 3, ToolsPage 4, ComputerUsePage 3, AgentsPage 3.

| Onde                               | Texto                                                     | Em claro                                 |
| ---------------------------------- | --------------------------------------------------------- | ---------------------------------------- |
| AgentsPage:250                     | Orquestre sua frota neural com precisão industrial…       | Crie, acompanhe e ajuste seus agentes    |
| AgentsPage:487                     | Sua frota está vazia                                      | Você ainda não tem agentes               |
| DashboardPage:159 / :206           | Inicie sua Frota Neural / Vazão Neural                    | Crie seu primeiro agente / Requisições   |
| AppLayout:298                      | Comando Central (menu do usuário)                         | Minha conta                              |
| KnowledgePage:440                  | Decompor Base Neural (**é excluir**)                      | Excluir base                             |
| PromptEditorPage:490               | Deletar Versão Neural                                     | Excluir versão                           |
| PromptEditorPage:349               | Neural Tokens (Estimated)                                 | Tokens (estimativa)                      |
| OverviewTab:188 / :214             | Telemetria Neural / Aguardando novos impulsos sinápticos… | Memórias recentes / Nenhuma memória nova |
| SearchTab:420; ComputerUsePage:201 | Histórico Sináptico; Trajetória Sináptica                 | Histórico; Passos                        |
| GuardrailsSimulator:69             | Teste de Stress Neural                                    | Testar regras                            |
| BrainModule:260                    | Poder Cognitivo                                           | Capacidade do modelo                     |
| SecurityPage:208-212               | Fortaleza de Segurança · ecossistema blindado             | Segurança                                |
| WhatsAppLiveConsole:144            | Interceptando fluxo neural…                               | Aguardando mensagens                     |
| VoiceAgentStudioPage:210           | 🎙️ Voice Agent Studio 10/10                               | Agente de voz                            |

#### 5.4.6 Mensagem de erro que não ajuda

| Tipo                                                              | Qtd                 | Quem concentra                                                                                                                                                                                                                             |
| ----------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Aviso cujo texto pode ser só "Erro", "Falha" ou "Erro inesperado" | **86**              | IRPlaybooksPage 6 (212, 221, 232, 265, 273, 321); EvaluationDatasetsPanel 4; LGPDCompliancePage 4; Bitrix24WebhookPanel 76, 88, 97; WhatsAppWebhookPanel 77, 89, 98; KnowledgeBaseDetail 103, 194, 205; ChangeManagementPage 239, 252, 270 |
| Mensagem técnica crua (`error.message`) no aviso                  | 334 em 165 arquivos | ChangeManagementPage 6, VendorsPage 6                                                                                                                                                                                                      |
| `String(e)` na tela                                               | 57 em 27 arquivos   | IRPlaybooksPage 8, AgentAlertsPage 5, IncidentPlaybooksPage 5                                                                                                                                                                              |
| Global                                                            | 1                   | `App.tsx:180` "Operação falhou" + mensagem técnica                                                                                                                                                                                         |

Modelo: o que falhou + o que fazer. "Não foi possível excluir o playbook. Tente de novo."

#### 5.4.7 Emoji como ícone e acento faltando

**Emoji:** 259 trechos em 119 arquivos [heur, inclui ✓ ⚠ ✕]. AIStudioPage 14, TestingModule 12, AutoExtractionTab 8, WorkflowCanvas 8, ObservabilityModule 7, DataHubIdentityResolutionTab 6. Em título de página: AIStudioPage:207 🎨, AutomationCenterPage:36 ⚡, NLPPipelinePage:47 🧬, SmolagentPage:104 🤖, SuperCerebroPage:149 🧠, VoiceAgentStudioPage:210 🎙️. Como status: GuardrailsConfig:95, GuardrailsModule:43-45, TestingModule:305-308. Trocar por `lucide-react`, já no projeto.

**Sem acento:** cerca de 45 trechos reais em 15 arquivos.

| Arquivo                                                                                                     | Linhas                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SchemaDictionaryPage (8)                                                                                    | 99, 139, 140, 151, 153, 160, 162, 216                                                                                                                        |
| lgpd/PrivacyRightsPanel (7)                                                                                 | 63, 74, 84, 90, 94, 107, 226                                                                                                                                 |
| lgpd/ConsentPanel (5)                                                                                       | 44, 56, 68, 90, 102                                                                                                                                          |
| EnterpriseSSOPage (4)                                                                                       | 88, 90, 217, 286                                                                                                                                             |
| RagVersionControl; SettingsPage; VoiceAgentStudioPage                                                       | 33, 42, 50; 92, 119, 120; 134, 183, 502                                                                                                                      |
| RealtimeVectorCharts; SkillSimulationPanel; PromptExperimentsPage; AgentInstalledSkillsPage; FineTuningPage | 77, 128; 50, 54; 290, 360; 628, 684; 205, 445                                                                                                                |
| Um cada                                                                                                     | AppSidebar:180 ("Dicionario do Banco", **no menu**), KnowledgePage:197, AgentSessionsPage:519, VisionAgentsPage:43, DeepResearchPanel:241, MCPServerPanel:14 |

`StatusBadge` mistura idiomas: "Staging", "Timeout", "Debug", "Dev", "Deploy...", "Depreciado" (o certo é "Descontinuado"), linhas 10-52.

#### 5.4.8 Número, moeda e data

| Problema                                                                       | Contagem                                                                                                                 | Onde                                                                                                                                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toFixed` em `.tsx` (ponto decimal: 1.5 em vez de 1,5)                         | **422 em 151 arquivos** (516 em 183 com `.ts`; parte é cálculo, não tela)                                                | SLODashboard 28, BillingModule 15, SkillClassificationEfficacyCard 13, AgentRichMetrics 11, BillingPage 11, BudgetSettingsPage 8, PromptExperimentsPage 8                                          |
| Dólar escrito à mão (`$` + `toFixed`)                                          | 102 em 56 arquivos [heur]                                                                                                | BillingModule 8, SkillClassificationEfficacyCard 6, BudgetSettingsPage 6, SLODashboard 5, AgentRichMetrics 4                                                                                       |
| "US$" x "$"                                                                    | 4 usos de "US$"                                                                                                          | AgentLivePreviewCard:180,202; GenAIProtocolPanel:268; ResearchHistoryPanel:169                                                                                                                     |
| R$ e $ na mesma tela                                                           | 3                                                                                                                        | CostEstimateCard:15-17, AgentLivePreviewCard:202-205, BillingModule:401                                                                                                                            |
| Real montado com `.replace('.', ',')`, sem separador de milhar ("R$ 12345,67") | 4                                                                                                                        | CostEstimateCard:17, AgentLivePreviewCard:205, QuickAgentTestPanel:55, costCalculatorService:282                                                                                                   |
| Câmbio fixo de R$ 5,75                                                         | 1                                                                                                                        | llmPricing.ts:48, sem data nem fonte; a tela o rotula como "cotação de referência"                                                                                                                 |
| `Intl` com `'en-US'`                                                           | 1                                                                                                                        | BudgetsPage:68 ("$1,234.50")                                                                                                                                                                       |
| `toLocaleString()` sem idioma                                                  | 37 em 23 arquivos                                                                                                        | KnowledgePage 405, 502, 637, 648; oracleExport 57, 105, 169, 214; BatchProcessorPanel 42, 92; DataHubPage 240, 351, 390; BillingPage 148, 281; BillingModule 465, 494; RealTimeCostStream 186, 266 |
| `toLocaleTimeString()` sem idioma                                              | 8 em 6 arquivos                                                                                                          | ApprovalQueuePanel:145, Bitrix24ApiTester:105,113, OverviewTab:203, WorkflowHandoffVisualizer:76, SwarmOrchestrationPage:41,54, SyntheticMonitoringPage:42                                         |
| Data em formato de banco (AAAA-MM-DD)                                          | 1                                                                                                                        | TracesTimelinePage:421                                                                                                                                                                             |
| Formatadores locais repetidos                                                  | **120 funções em 81 arquivos** (`formatDate` ×12, `formatDuration` ×6, `formatRelative` ×6, `fmtUsd` ×4, `formatBrl` ×3) | criar `src/lib/format.ts` único                                                                                                                                                                    |

`toLocale*('pt-BR')` já aparece 341 vezes em 177 arquivos: o padrão certo existe, falta unificar.

Números fixos exibidos como medidos: ver seção 10.

### 5.5 Forma

#### 5.5.1 Classe usada que não gera CSS

118 candidatas em 258 usos [heur, há falso positivo do script]. As confirmadas uma a uma contra o CSS compilado (contagem por busca direta):

| Classe                                                                 | Usos          | Efeito                                                                                                                                                                                              | Trocar por        |
| ---------------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `text-nexus-primary`                                                   | 25            | ícone/título na cor do texto                                                                                                                                                                        | `text-primary`    |
| `text-warning` / `bg-warning/*`                                        | 19 / 10       | **aviso sem cor** (DraftRecoveryBanner:605,742, StepQuickSkills:128, SkillClassificationEfficacyCard:557)                                                                                           | `nexus-amber`     |
| `text-success`                                                         | 15            | sucesso sem cor (DRDrillsPage:352, CostAnomaliesPage:90)                                                                                                                                            | `nexus-emerald`   |
| `text-nexus-warning`                                                   | 13            | idem (LeadScoreBadge:106, PartitioningDocsPage:219)                                                                                                                                                 | `nexus-amber`     |
| `focus-ring`                                                           | 15            | nenhum; o foco global cobre                                                                                                                                                                         | remover           |
| `prose` e derivadas                                                    | 11            | **resposta em Markdown sem estilo** (MessageBubble:112, OracleResultsPanel:134, NoteEditor:258): o plugin está em `package.json:154`, mas `tailwind.config.ts:141` só carrega `tailwindcss-animate` | ligar o plugin    |
| `page-enter`, `to-primary-glow`, `text-h2`, `text-h3`, `text-title-md` | 5, 4, 3, 3, 3 | animação, degradê ou tamanho ausentes                                                                                                                                                               | tokens existentes |

#### 5.5.2 CSS morto e repetido

70 classes em `index.css`; **22 sem nenhum uso** (linha):
animate-scale-in 646, animate-card-enter 556, animate-border-glow 721, animate-chart-reveal 730, collapsible-content 735, nexus-btn-press 463, nexus-card-elevated 374, nexus-card-hover 280, nexus-focus-ring 470, nexus-glass 297, nexus-glass-heavy 303, nexus-glow-md 346, nexus-grain 310, nexus-loading-bar 475, nexus-page 335, nexus-page-content 338, nexus-section-title 434, nexus-table-responsive 501, nexus-table-striped 619, nexus-tooltip-enter 490, sidebar-active-glow 627, stagger-list 698.
Animação `pulse-glow` (tailwind.config:131): 0 usos. A imagem de `nexus-grain` está malformada e não carrega [Chrome].

| Definido mais de uma vez                            | Linhas em `index.css`     |
| --------------------------------------------------- | ------------------------- |
| Barra de rolagem (cores diferentes; vale a segunda) | 200-215 e 511-526         |
| `*:focus-visible` (anel e contorno)                 | 149 e 824                 |
| Bloco de movimento reduzido                         | 164 e 815, mais 686       |
| `.skeleton-shimmer` = `.shimmer`                    | 576 e 586                 |
| `.dark --muted-foreground`                          | 95 e 838                  |
| `font-mono`                                         | 240 e 257                 |
| `slide-up` (8px x 16px)                             | tailwind.config e 651/655 |

`styles/obsidian-mode.css`: os seletores `.card` e `[data-slot="card"]` não atingem nada (0 `data-slot` em `src`).

#### 5.5.3 Peso de fonte não carregado

`index.html:29,36` carrega Inter 300-700, Space Grotesk 300-700, JetBrains Mono 400-600. **Não há 800 nem 900.**

| Classe                   | Usos                                                                                                                                                                              | Efeito                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `font-black` (900)       | **259 em 57 arquivos** (PromptEditorPage 23, DashboardPage 20, DeploymentsPage 15, ObservabilityOTelPage 12, WhatsAppInboxPanel 11, AppSidebar 11, SearchTab 10, ChaosLabPage 10) | usa o 700 ou engrossamento artificial do navegador; igual a `font-bold` |
| `font-extrabold` (800)   | 28 em 13 (OracleComparisonPanel 6, OracleResultsPanel 5, MetricCard:83)                                                                                                           | idem                                                                    |
| `font-mono` + bold/black | 34                                                                                                                                                                                | JetBrains Mono não tem 700 carregado                                    |

Além disso, 201 de 247 `font-black` não têm `font-heading`: a regra de `index.css:246-254` leva `font-bold` para Space Grotesk, mas não `font-black`. Resultado: títulos vizinhos em fontes diferentes. Correção: trocar tudo por `font-bold`.

#### 5.5.4 Foco, movimento, `!important`, `style`

| Item                        | Medida                                                                                                                                                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foco                        | Existe em todo elemento focável. **O canto muda ao focar**: botão 10 → 6px, `rounded-xl` 12 → 6px; em `div` focável 12 → 4px **com dois contornos** (anel + outline) [Chrome]. Causa: `rounded-sm` em index.css:154-162 e `border-radius: 4px` em 824-828 |
| `focus-visible:` x `focus:` | 69 x 41 (`focus:` acende também no clique): toast 7, badge, dialog, select e sheet 3 cada                                                                                                                                                                 |
| `outline-none`              | 79 em 46 arquivos; 20 sem anel próprio (SettingsPage 8, OracleResultsPanel 4), mas o anel global cobre campos e botões [Chrome]                                                                                                                           |
| Movimento reduzido          | coberto no CSS (164-192, 686, 815); sem framer-motion. O `*` com transição de 200ms em 5 propriedades (index.css:140-146) atinge todo elemento da página                                                                                                  |
| `!important`                | 16 em `index.css` (166-169, 180-182, 185, 190, 241, 258, 629, 688, 817-819), 21 em `obsidian-mode.css`, 9 com `!` do Tailwind (DraftVersionsDialog:173,230,241; CanvasEditor:291,292; ui/sidebar:494,505)                                                 |
| `style={{…}}`               | 194 em 105 arquivos; **37 fixos** em 21 [heur]: AuthBrandingPanel 5, LightLineChart, LightAreaChart e LightBarChart 4, LightPieChart 3; TabNavigation:19, AgentBuilderLayout:106, NotebookWorkspace:166, CanvasWorkspace:28, SettingsPage:561             |
| Tamanho fora da escala      | `text-[8px]`, `[9px]`, `[10px]`…: 217 em 110 arquivos (OracleComparisonPanel 10, RestoreVersionDialog 7, SearchTab 6)                                                                                                                                     |
| Escala desequilibrada       | `text-meta` (11px) 4.944 usos em 553 arquivos contra `text-body-sm` 1.415; `text-title` 3, `text-hero` 4, `text-ui` 2: a interface vive em 11px                                                                                                           |

---

## 6. Espaços vazios e quebras

**Rolagem** = quantos pixels a página passa da largura da tela. **Cortes** = textos ou botões cortados ou vazando do cartão. **Fim** = altura em que o conteúdo acaba; em 1366×768, abaixo de 500 indica tela quase vazia. "n/m" = não medido (ver seção 11).

| Situação                  | Telas medidas | Sem quebra | Rolam para o lado | Cortam conteúdo |
| ------------------------- | ------------: | ---------: | ----------------: | --------------: |
| 375 px                    |           141 |         81 |                42 |              35 |
| 1366 px                   |           141 |        132 |                 2 |               9 |
| 1920 px                   |           141 |        137 |                 3 |               1 |
| 375 px, conteúdo extremo  |           135 |         52 |                65 |              61 |
| 1366 px, conteúdo extremo |           129 |         99 |                10 |              28 |

`/openclaw/templates` ficou fora desta contagem: o estouro dela vinha das estrelas de avaliação do dado falso.

**De onde vêm as quebras no celular**

- **Barra de abas que não quebra nem rola:** 17 das telas com rolagem lateral, todas pelo mesmo componente (`src/components/ui/tabs.tsx:15`). Um ajuste resolve todas.
- **Título, selo e botões na mesma linha, sem quebra:** por exemplo `src/pages/PentestPage.tsx:287` e `src/pages/AgentDetailPage.tsx:147`.
- **Grade sem coluna definida para celular:** por exemplo `src/pages/AgentVersioningPage.tsx:514` e `src/pages/AgentTemplatesPage.tsx:252`.
- **Legenda de gráfico que não quebra linha:** `src/components/charts/ChartLegend.tsx:5`.

**Páginas sem margem nenhuma** (o conteúdo encosta no menu e na borda): `/routing` (`src/pages/RoutingConfigPage.tsx:122`), `/lgpd-governanca` (`src/pages/LGPDGovernancePage.tsx:223`), `/observability/oncall` (`src/pages/OncallPage.tsx:82`) e `/observability/postmortems/:id` (`src/pages/PostmortemEditorPage.tsx:194`).

**Título que some no fim:** `/observability/dr-drills`, `/knowledge-graph`, `/simulation` e `/voice-telephony` usam a cor `primary-glow`, que não existe, e o degradê termina transparente (`src/pages/DRDrillsPage.tsx:184`, `src/pages/KnowledgeGraphPage.tsx:88`).

| Tela                                | Rolagem 375 | Rolagem 1366 | Rolagem 1920 | Rolagem extremo 375 / 1366 | Cortes 375 / 1366 / 1920 | Fim em 1366 / 1920 |
| ----------------------------------- | ----------: | -----------: | -----------: | -------------------------- | ------------------------ | ------------------ |
| `/`                                 |           — |            — |            — | 382 / —                    | 1 / 1 / —                | 2978 / 2808        |
| `/a2a`                              |           — |            — |            — | — / —                      | — / — / —                | 1942 / 1942        |
| `/ab-test`                          |          51 |            — |            — | 51 / —                     | 1 / — / —                | 1124 / 1124        |
| `/admin`                            |           — |            — |            — | — / —                      | — / — / —                | 917 / 996          |
| `/agent-evals`                      |           — |            — |            — | — / —                      | — / — / —                | 1528 / 1504        |
| `/agent-experiments`                |           — |            — |            — | — / —                      | — / — / —                | 409 / 409          |
| `/agent-sessions`                   |          20 |            — |            — | 54 / —                     | — / — / —                | 1621 / 1621        |
| `/agents`                           |           — |            — |            — | — / —                      | — / 1 / —                | 1779 / 1723        |
| `/agents/:id`                       |         264 |            — |            — | 270 / —                    | — / — / —                | 5443 / 5270        |
| `/agents/:id/alerts`                |         n/m |          n/m |          n/m | n/m / —                    | n/m / n/m / n/m          | n/m / n/m          |
| `/agents/:id/traces`                |           — |            — |            — | 26 / 227                   | — / — / —                | 2096 / 2048        |
| `/agents/:id/versions`              |         268 |            — |            — | 3011 / 31                  | — / — / —                | 1939 / 1861        |
| `/agents/:id/versions/v/:versionId` |         543 |            — |            — | 3011 / 31                  | — / — / —                | 2013 / 1935        |
| `/agents/installed-skills`          |           — |            — |            — | — / —                      | — / — / —                | 389 / 389          |
| `/agents/new`                       |           — |            — |            — | — / —                      | 1 / — / —                | 488 / 488          |
| `/agents/swarm`                     |           — |            — |            — | — / —                      | 2 / — / —                | 2231 / 2107        |
| `/agents/templates`                 |         153 |          116 |            — | 153 / 116                  | — / 2 / —                | 5907 / 5752        |
| `/agents/workflows`                 |           — |            — |            — | 330 / —                    | — / — / —                | 2007 / 2007        |
| `/ai-studio`                        |           — |            — |            — | — / —                      | — / — / —                | 566 / 566          |
| `/approvals`                        |           — |            — |            — | — / —                      | — / — / —                | 1543 / 1543        |
| `/arena`                            |           — |            — |            — | — / —                      | — / — / —                | 857 / 857          |
| `/auth`                             |           — |            — |            — | — / —                      | — / — / —                | 704 / 1016         |
| `/automation`                       |         292 |            — |            — | 292 / —                    | — / — / —                | 1719 / 1679        |
| `/billing`                          |         467 |            — |            — | 467 / —                    | — / — / —                | 798 / 798          |
| `/brain`                            |           — |            — |            — | — / —                      | — / — / —                | 597 / 1509         |
| `/browser-agent`                    |           — |            — |            — | 21 / —                     | — / — / —                | 1748 / 1748        |
| `/budgets`                          |           — |            — |            — | — / —                      | — / — / —                | 2213 / 2213        |
| `/builder/:id`                      |          58 |            — |            — | 58 / —                     | — / — / —                | 2031 / 2001        |
| `/canary`                           |          34 |            — |            — | 34 / —                     | 1 / — / —                | 1143 / 1143        |
| `/chat`                             |           — |            — |           16 | — / —                      | — / — / —                | 1034 / 1107        |
| `/chat/:agentId`                    |           — |            — |            — | — / —                      | — / — / —                | 1034 / 1107        |
| `/code-interpreter`                 |           — |            — |            — | — / —                      | — / — / —                | 1495 / 1495        |
| `/compliance-frameworks`            |           — |            — |            — | 446 / 491                  | — / — / —                | 1529 / 1374        |
| `/compliance-reports`               |           — |            — |            — | 185 / 129                  | — / — / —                | 1752 / 1691        |
| `/computer-use`                     |           — |            — |            — | — / —                      | — / — / —                | 740 / 898          |
| `/cost-optimizer`                   |           — |            — |            — | 343 / —                    | 3 / — / —                | 2264 / 2168        |
| `/cost-simulator`                   |           — |            — |            — | — / —                      | — / — / —                | 1148 / 1148        |
| `/creator-payouts`                  |           — |            — |            — | — / —                      | — / — / —                | 1262 / 1262        |
| `/crm`                              |          92 |            — |            — | 92 / —                     | — / — / —                | 1421 / 1421        |
| `/data-storage`                     |           — |            — |            — | — / —                      | — / — / —                | 751 / 736          |
| `/datahub`                          |         630 |            — |            — | 630 / —                    | 2 / — / —                | 1229 / 1201        |
| `/debugger`                         |         191 |            — |            — | 191 / —                    | 11 / — / —               | 921 / 921          |
| `/deployments`                      |         385 |            — |            — | 3208 / —                   | 3 / 24 / —               | 3780 / 3753        |
| `/disaster-recovery`                |           — |            — |            — | 269 / 16                   | — / — / —                | 3208 / 3208        |
| `/docs/partitioning`                |           — |            — |            — | — / —                      | — / — / —                | 4439 / 4423        |
| `/docs/typography`                  |           — |            — |            — | — / —                      | — / — / —                | 1823 / 1823        |
| `/email-triggers`                   |           — |            — |            — | — / —                      | — / — / —                | 1341 / 1341        |
| `/entity-resolution`                |           — |            — |            — | — / —                      | 9 / — / —                | 1426 / 1426        |
| `/evaluations`                      |           — |            — |            — | — / —                      | — / — / —                | 1874 / 1874        |
| `/federated-learning`               |           — |            — |            — | 236 / —                    | — / — / —                | 2473 / 2458        |
| `/fine-tuning`                      |           — |            — |            — | 236 / —                    | — / — / —                | 2473 / 2458        |
| `/governance`                       |         177 |            — |            — | 177 / —                    | — / — / —                | 1670 / 1529        |
| `/governance/freeze-windows`        |           — |            — |            — | — / —                      | — / — / —                | 1928 / 1928        |
| `/graph-executions`                 |          98 |            — |            — | 138 / —                    | 25 / — / —               | 1445 / 1445        |
| `/help/:slug`                       |           — |            — |            — | 435 / —                    | — / — / —                | 2004 / 2004        |
| `/help/:slug/:articleSlug`          |           — |            — |            — | 435 / —                    | — / — / —                | 759 / 759          |
| `/help/:slug/forum`                 |           — |            — |            — | — / —                      | — / — / —                | 1620 / 1620        |
| `/help/:slug/forum/:threadId`       |           — |            — |            — | 452 / —                    | — / — / —                | 2524 / 2524        |
| `/knowledge`                        |         280 |            — |            — | 280 / —                    | 8 / 21 / —               | 2347 / 2347        |
| `/knowledge-decay`                  |           — |            — |            — | — / —                      | 24 / — / —               | 2004 / 2004        |
| `/knowledge-graph`                  |           — |            — |           16 | — / —                      | — / — / —                | 827 / 827          |
| `/knowledge-management`             |         143 |            — |            — | 233 / —                    | — / — / —                | 1386 / 1386        |
| `/knowledge-management/article/:id` |          46 |            — |            — | 46 / —                     | — / — / —                | 772 / 772          |
| `/lgpd`                             |         231 |            — |            — | 231 / —                    | — / — / —                | 604 / 604          |
| `/lgpd-governanca`                  |           — |            — |            — | 188 / —                    | — / — / —                | 2460 / 2460        |
| `/llm-cost-by-caller`               |           — |            — |            — | — / —                      | — / — / —                | 775 / 775          |
| `/marketplace-pro`                  |          55 |            — |            — | 55 / 24                    | — / — / —                | 1370 / 1370        |
| `/mcp-servers`                      |           — |            — |            — | 220 / —                    | 1 / — / —                | 1911 / 1911        |
| `/memory`                           |           — |            — |            — | 216 / —                    | 1 / — / —                | 2203 / 2188        |
| `/mobile-sdk`                       |          12 |            — |            — | 12 / —                     | 2 / — / —                | 1465 / 1465        |
| `/monitoring`                       |           — |            — |            — | 31 / —                     | 4 / — / —                | 2533 / 2476        |
| `/monitoring/metrics`               |         307 |            — |            — | 9508 / n/m                 | 4 / — / —                | 1775 / 3257        |
| `/nlp`                              |           — |            — |            — | — / —                      | — / — / —                | 785 / 785          |
| `/observability`                    |         207 |            — |            — | 396 / —                    | 3 / — / —                | 1908 / 1893        |
| `/observability/chaos`              |           — |            — |            — | — / —                      | — / — / —                | 2042 / 1831        |
| `/observability/cost-anomalies`     |           — |            — |            — | — / —                      | — / — / —                | 3025 / 3406        |
| `/observability/dr-drills`          |           — |            — |            — | 269 / —                    | — / — / —                | 3208 / 3208        |
| `/observability/game-days`          |          87 |            — |            — | — / —                      | 6 / — / —                | 2019 / 2019        |
| `/observability/game-days/:id/live` |           — |            — |            — | 349 / —                    | — / — / —                | 1051 / 1051        |
| `/observability/oncall`             |           — |            — |            — | 251 / —                    | — / — / —                | 1551 / 1551        |
| `/observability/playbooks`          |          54 |            — |            — | 313 / —                    | 12 / — / —               | 1613 / 1613        |
| `/observability/postmortems`        |           — |            — |            — | — / —                      | — / — / —                | 2041 / 2041        |
| `/observability/postmortems/:id`    |           — |            — |            — | — / —                      | 12 / — / —               | 2399 / 2399        |
| `/observability/slo`                |           — |            — |            — | — / —                      | — / — / —                | 2136 / 2046        |
| `/observability/synthetic`          |           — |            — |            — | — / —                      | — / — / —                | 1564 / 1405        |
| `/openclaw`                         |         273 |            — |            — | 273 / —                    | — / — / —                | 476 / 476          |
| `/openclaw/templates`               |  dado falso |   dado falso |   dado falso | n/m                        | dado falso               | —                  |
| `/oracle`                           |           — |            — |            — | — / —                      | 2 / 10 / 5               | 1788 / 1716        |
| `/orchestration`                    |          18 |            — |            — | 18 / —                     | — / — / —                | 848 / 848          |
| `/prompts`                          |          60 |            — |            — | 60 / —                     | 5 / — / —                | 1976 / 1805        |
| `/prompts/:id`                      |         176 |            — |            — | 178 / —                    | — / — / —                | 1151 / 1151        |
| `/prompts/experiments`              |          97 |            — |            — | 577 / —                    | — / — / —                | 2161 / 2161        |
| `/rbac/permissions`                 |           — |            — |            — | 334 / —                    | — / — / —                | 1396 / 1396        |
| `/rbac/roles`                       |           — |            — |            — | 241 / —                    | — / — / —                | 1336 / 1336        |
| `/rbac/roles/:roleKey`              |           — |            — |            — | 487 / —                    | — / — / —                | 1189 / 1189        |
| `/replay`                           |           — |            — |            — | — / —                      | — / — / —                | 1482 / 1482        |
| `/reset-password`                   |           — |            — |            — | — / —                      | — / — / —                | 506 / 662          |
| `/residency`                        |           7 |            — |            — | 7 / —                      | 2 / — / —                | 1306 / 1306        |
| `/routing`                          |           — |           36 |            — | — / 36                     | — / 5 / —                | 1788 / 1788        |
| `/schema-dictionary`                |           — |            — |            — | — / —                      | — / — / —                | 1145 / 1145        |
| `/search`                           |          44 |            — |            — | 44 / —                     | 1 / — / —                | 501 / 501          |
| `/security`                         |          56 |            — |            — | 408 / —                    | 2 / 1 / —                | 3454 / 2929        |
| `/security/assets`                  |           — |            — |            — | — / —                      | — / — / —                | 634 / 634          |
| `/security/bcp`                     |           — |            — |            — | — / —                      | — / — / —                | 1235 / 1235        |
| `/security/bcp-tests`               |           — |            — |            — | — / —                      | 1 / — / —                | 681 / 657          |
| `/security/changes`                 |           — |            — |            — | — / —                      | — / — / —                | 1177 / 1177        |
| `/security/chaos-experiments`       |           — |            — |            — | — / —                      | — / — / —                | 1769 / 1769        |
| `/security/forensic-snapshots`      |           — |            — |            — | — / n/m                    | — / — / —                | 1426 / 1426        |
| `/security/ip-whitelist`            |           — |            — |            — | — / —                      | — / — / —                | 1907 / 1907        |
| `/security/ir`                      |           — |            — |            — | — / —                      | — / — / —                | 1840 / 1840        |
| `/security/pentest-findings`        |           — |            — |            — | — / n/m                    | — / — / —                | 973 / 860          |
| `/security/pentests`                |          46 |            — |            — | 160 / 54                   | 2 / — / —                | 1337 / 1337        |
| `/security/performance`             |           — |            — |            — | — / —                      | — / — / —                | 3132 / 3107        |
| `/security/risks`                   |           — |            — |            — | — / n/m                    | — / — / —                | 1802 / 1802        |
| `/security/sbom`                    |           — |            — |            — | — / —                      | — / — / —                | 1657 / 1225        |
| `/security/secrets-rotation`        |           — |            — |            — | — / —                      | — / — / —                | 1343 / 1269        |
| `/security/vendors`                 |           — |            — |            — | — / n/m                    | — / — / —                | 833 / 726          |
| `/security/vulnerabilities`         |           — |            — |            — | — / —                      | — / — / —                | 853 / 754          |
| `/settings`                         |           — |            — |            — | — / —                      | 2 / — / —                | 999 / 984          |
| `/settings/budget`                  |           — |            — |            — | — / n/m                    | 1 / — / —                | 1684 / 1684        |
| `/settings/slack`                   |          99 |            — |            — | 99 / —                     | — / — / —                | 923 / 923          |
| `/share/n`                          |           — |            — |            — | — / —                      | — / — / —                | 454 / 610          |
| `/simulation`                       |           — |            — |            — | — / n/m                    | — / — / —                | 630 / 604          |
| `/skills`                           |           — |            — |            — | 233 / —                    | — / — / —                | 2175 / 2175        |
| `/skills/audit`                     |         184 |            — |            — | 184 / —                    | — / — / —                | 3826 / 3811        |
| `/skills/composer`                  |           — |            — |            — | n/m / n/m                  | — / — / —                | 1081 / 1081        |
| `/skills/harvest`                   |         313 |            — |            — | 313 / —                    | — / — / —                | 3201 / 3201        |
| `/skills/library`                   |         232 |            — |            — | 3055 / —                   | — / — / —                | 4354 / 4354        |
| `/smolagent`                        |           — |            — |            — | n/m / n/m                  | — / — / —                | 699 / 1362         |
| `/sso`                              |          94 |            — |            — | 94 / —                     | — / — / —                | 1347 / 1332        |
| `/super-cerebro/e2ee-simulacao`     |           — |            — |           16 | — / —                      | — / — / —                | 686 / 686          |
| `/synthetic-data`                   |           — |            — |            — | n/m / n/m                  | — / — / —                | 1641 / 1641        |
| `/system-jobs`                      |          68 |            — |            — | 68 / —                     | — / — / —                | 2273 / 2237        |
| `/team`                             |           — |            — |            — | — / —                      | 14 / — / —               | 1796 / 1796        |
| `/tools`                            |           — |            — |            — | n/m / n/m                  | 53 / 6 / —               | 6354 / 6158        |
| `/traces`                           |           — |            — |            — | — / —                      | — / — / —                | 1585 / 1585        |
| `/vision`                           |           — |            — |            — | — / —                      | — / — / —                | 827 / 990          |
| `/voice`                            |           — |            — |            — | n/m / n/m                  | — / — / —                | 1131 / 1131        |
| `/voice-agents`                     |           — |            — |            — | — / —                      | 2 / — / —                | 1742 / 1742        |
| `/voice-telephony`                  |          31 |            — |            — | 31 / —                     | — / — / —                | 768 / 768          |
| `/webhook-events`                   |           — |            — |            — | n/m / n/m                  | — / — / —                | 1658 / 1622        |
| `/widget-builder`                   |           — |            — |            — | — / —                      | — / — / —                | 1164 / 1164        |
| `/workflows`                        |           — |            — |            — | — / —                      | 2 / — / —                | 1921 / 1921        |

---

## 7. Achados por tela

O percurso das tarefas frequentes está na seção 2.3. Aqui estão os achados próprios de cada tela, além dos que valem para o sistema inteiro (título de 48 px, textos de 9 e 11 px, breadcrumb repetido, menu cortado, tamanho de letra perdido, contraste do botão principal). Impacto: **A** alto, **M** médio, **B** baixo. Defeitos de funcionamento estão na seção 10.

**519 achados** — por impacto: 128 altos, 264 médios, 127 baixos. Por tipo: quebra 126, texto 93, acessibilidade 65, coerência 58, hierarquia 57, estado 49, proporção 42, vazio 29.

### `/`

**Salta primeiro / o que importa:** salta a saudação em 60px e o hero de 374px / importa custo, volume e falhas dos agentes

| Impacto | Tipo      | Largura | Problema                                                                                                                                                              | Evidência                         | Ajuste sugerido                                                                        |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------- |
|    A    | Proporção | 1366    | Hero ocupa 374px (y 104→478) e o primeiro número só aparece em y≈690 de 768: a dobra é gasta com saudação                                                             | `src/pages/DashboardPage.tsx:110` | p-10 + h1 60px + ícone 96px → faixa de até 120px com título 24–30px e KPIs logo abaixo |
|    A    | Quebra    | 1366    | Botão primário 'Novo Agente' é cortado na borda direita do hero (overflow-hidden) porque período e botão não cabem na linha; em 375 o seletor corta '90 dias' em 39px | `src/pages/DashboardPage.tsx:141` | linha sm:flex-row sem quebra → flex-wrap, com o período fora do hero                   |
|    M    | Coerência | todas   | Dois atalhos diferentes (Analytics e Monitoramento) levam à mesma rota /monitoring                                                                                    | `src/pages/DashboardPage.tsx:297` | dois cartões para o mesmo destino → um só, ou destino próprio                          |

### `/a2a`

**Salta primeiro / o que importa:** saltam o título e o cabeçalho 'Registro Global A2A' / importa qual agente está publicado e com que skills

| Impacto | Tipo           | Largura | Problema                                                                                         | Evidência                                   | Ajuste sugerido                                                      |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------------------- |
|    M    | Estado         | todas   | Rótulo 'Skills' aparece mesmo com a lista vazia, deixando um título solto sem conteúdo no cartão | `src/components/agents/A2ARegistry.tsx:142` | rótulo sempre visível → ocultar ou mostrar 'Nenhuma skill publicada' |
|    M    | Acessibilidade | todas   | URL do agente em 9px com opacidade 50% (contraste medido 3,34:1) e truncada, sem botão de copiar | `src/components/agents/A2ARegistry.tsx:177` | 9px/opacity-50 → 12px sem opacidade, com botão copiar                |
|    B    | Texto          | todas   | Abas em inglês ('Agent Cards', 'Handoffs') numa tela em português                                | `src/pages/A2APanelPage.tsx:86`             | 'Agent Cards' / 'Handoffs' → 'Agentes publicados' / 'Transferências' |

### `/ab-test`

**Salta primeiro / o que importa:** salta 'Promover B' com 94,2% / importa saber que o teste não existe de verdade

| Impacto | Tipo      | Largura | Problema                                                                                         | Evidência                           | Ajuste sugerido                                                  |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------ | ----------------------------------- | ---------------------------------------------------------------- |
|    A    | Coerência | todas   | Declara 'p-value < 0.05' com confiança de 94,2%, abaixo do mínimo de 95 que a própria tela exige | `src/pages/PromptABTestPage.tsx:57` | veredito fixo → 'ainda sem confiança suficiente' quando < mínimo |
|    A    | Quebra    | 375     | Linha do veredito não quebra: 'Promover B' vaza 59px do cartão e a página rola 51px para o lado  | `src/pages/PromptABTestPage.tsx:52` | flex justify-between → flex-col sm:flex-row                      |

### `/admin`

**Salta primeiro / o que importa:** salta a tabela, densa e legível (linha de 42px, primeira em y=408) / importa achar o registro certo

| Impacto | Tipo           | Largura | Problema                                                                                         | Evidência                     | Ajuste sugerido                                                             |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------ | ----------------------------- | --------------------------------------------------------------------------- |
|    M    | Quebra         | 375     | Tabela sobra 310px além da tela: só cerca de 2,5 colunas visíveis, dependendo de rolagem lateral | `src/pages/AdminPage.tsx:152` | tabela com rolagem → cartões por registro em telas < 640px                  |
|    M    | Acessibilidade | todas   | Botão de excluir da linha é só um ícone, sem nome acessível                                      | `src/pages/AdminPage.tsx:186` | ícone → aria-label 'Excluir registro'                                       |
|    B    | Texto          | todas   | Rótulos em inglês misturados: 'Oracle History', 'Prompt Versions', 'Audit Trail'                 | `src/pages/AdminPage.tsx:71`  | inglês → 'Histórico do Oráculo', 'Versões de prompt', 'Trilha de auditoria' |

### `/agent-evals`

**Salta primeiro / o que importa:** saltam 4 KPIs / importa a lista de datasets e o botão Executar

| Impacto | Tipo           | Largura | Problema                                                                                                       | Evidência                          | Ajuste sugerido                                                        |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------- |
|    A    | Estado         | todas   | 'Executar' vem desabilitado em todas as linhas e o motivo (escolher agente) só aparece depois do fim da tabela | `src/pages/AgentEvalsPage.tsx:250` | aviso após a tabela → seletor de agente acima da lista com a instrução |
|    M    | Proporção      | 1366    | KPIs empurram a tabela: primeira linha em y=646 de 768 (1 linha visível); em 375 começa em y=1079              | `src/pages/AgentEvalsPage.tsx:176` | 4 cartões → faixa compacta; 2 colunas no celular                       |
|    M    | Coerência      | todas   | Taxa de aprovação fica sempre verde, mesmo em 33,8% ou 0,0%                                                    | `src/pages/AgentEvalsPage.tsx:183` | cor fixa → verde/âmbar/vermelho conforme a faixa                       |
|    M    | Acessibilidade | todas   | 12 botões de lixeira sem nome acessível                                                                        | `src/pages/AgentEvalsPage.tsx:240` | ícone → aria-label 'Excluir dataset X'                                 |

### `/agent-experiments`

**Salta primeiro / o que importa:** salta o seletor de agente sozinho / importam os experimentos em andamento

| Impacto | Tipo      | Largura | Problema                                                                                 | Evidência                                | Ajuste sugerido                                                        |
| :-----: | --------- | ------- | ---------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
|    A    | Vazio     | todas   | Conteúdo termina em y=409 (de 768 e também de 1080): nada aparece até escolher um agente | `src/pages/AgentExperimentsPage.tsx:235` | tela em branco → lista de experimentos de todos os agentes, com filtro |
|    M    | Estado    | todas   | 'Novo experimento' desabilitado sem dizer por quê                                        | `src/pages/AgentExperimentsPage.tsx:163` | botão mudo → texto 'Escolha um agente para começar'                    |
|    M    | Coerência | todas   | Existem duas telas de teste A/B: esta, com dados reais, e /ab-test, simulada             | `src/pages/AgentExperimentsPage.tsx:235` | duas telas → uma só (esta), com /ab-test redirecionando                |

### `/agent-sessions`

**Salta primeiro / o que importa:** saltam KPIs e abas / importa qual sessão falhou

| Impacto | Tipo   | Largura | Problema                                                                          | Evidência                             | Ajuste sugerido                                                  |
| :-----: | ------ | ------- | --------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------- |
|    M    | Quebra | 375     | Barra de abas Voz/Browser/WhatsApp vaza 20px e a página rola para o lado          | `src/pages/AgentSessionsPage.tsx:224` | TabsList inline → rolagem interna ou largura total com 3 colunas |
|    M    | Texto  | todas   | Status é exibido cru do banco (sem mapa de tradução)                              | `src/pages/AgentSessionsPage.tsx:300` | {s.status} → rótulo em português                                 |
|    B    | Vazio  | todas   | Botão 'Atualizar' ocupa uma linha inteira sozinho, cerca de 60px de altura        | `src/pages/AgentSessionsPage.tsx:217` | linha própria → ações do cabeçalho                               |
|    B    | Estado | todas   | Vazio diz só 'Nenhuma sessão de voz registrada.', sem dizer como uma sessão nasce | `src/pages/AgentSessionsPage.tsx:290` | frase seca → explicação + link para iniciar                      |

### `/agents`

**Salta primeiro / o que importa:** saltam hero e 7 atalhos / importa a lista de agentes

| Impacto | Tipo       | Largura | Problema                                                                                                                      | Evidência                                 | Ajuste sugerido                               |
| :-----: | ---------- | ------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------- |
|    A    | Proporção  | 1366    | Hero + atalhos empurram o primeiro agente para y≈602; 7 atalhos em 6 colunas deixam 'Enxame (A2A)' órfão numa 2ª linha (90px) | `src/pages/AgentsPage.tsx:288`            | 7 cartões → menu compacto em uma linha        |
|    A    | Proporção  | 375     | Atalhos em 1 coluna somam cerca de 614px (7×74 + 6×16) antes do primeiro agente                                               | `src/pages/AgentsPage.tsx:288`            | grid-cols-1 → rolagem horizontal ou 2 colunas |
|    A    | Hierarquia | 1366    | Nomes cortados em 'Atendimento…' porque 5 botões invisíveis (só no hover) reservam a largura                                  | `src/components/agents/AgentCard.tsx:136` | botões ocultos na linha do nome → menu '⋯'    |
|    B    | Quebra     | 1366    | Rótulo 'Monitoramento' vaza 8px do cartão de atalho                                                                           | `src/pages/AgentsPage.tsx:353`            | texto sem limite → min-w-0 + quebra de linha  |

### `/agents/:id`

**Salta primeiro / o que importa:** saltam 98% / 99,9% / 145ms / importam as métricas reais do painel logo abaixo

| Impacto | Tipo       | Largura | Problema                                                                                                         | Evidência                           | Ajuste sugerido                                               |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------- |
|    A    | Quebra     | 375     | Ações do cabeçalho não quebram: 'Simular run' e 'Editar no Builder' ficam fora da tela, rolagem lateral de 264px | `src/pages/AgentDetailPage.tsx:147` | flex sem quebra → flex-wrap ou menu '⋯'                       |
|    M    | Hierarquia | todas   | 5 ações com o mesmo peso (contorno), sem ação primária                                                           | `src/pages/AgentDetailPage.tsx:166` | 'Editar no Builder' contorno → botão primário; demais no menu |
|    M    | Hierarquia | todas   | Nome do agente aparece em dois h1 seguidos (48px no cabeçalho e 20px no cartão)                                  | `src/pages/AgentDetailPage.tsx:180` | segundo h1 → remover; manter status e modelo no cabeçalho     |
|    M    | Quebra     | 1366    | Rótulo cola no valor ('RACIOCÍNIOResponde…', 'MODELOdeepseek-flash') por falta de espaço entre eles              | `src/pages/AgentDetailPage.tsx:228` | justify-between sem gap → gap-3 e valor truncado              |

### `/agents/:id/alerts`

**Salta primeiro / o que importa:** saltam os selos âmbar e vermelho / importa se alguma regra disparou

| Impacto | Tipo      | Largura | Problema                                                                                            | Evidência                           | Ajuste sugerido                                 |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------- |
|    M    | Coerência | todas   | '0 warning' e '0 critical' ficam em âmbar e vermelho mesmo com zero, e em inglês                    | `src/pages/AgentAlertsPage.tsx:212` | cor fixa → neutro quando 0; 'aviso' / 'crítico' |
|    M    | Vazio     | 1366    | Lista tem altura fixa de 640px: com zero regras sobra um cartão quase vazio e a página vai a 1109px | `src/pages/AgentAlertsPage.tsx:233` | h-[640px] → max-h-[640px]                       |

### `/agents/:id/traces`

**Salta primeiro / o que importa:** salta o título em 2 linhas / importa a linha do tempo da execução

| Impacto | Tipo       | Largura | Problema                                                                                                                              | Evidência                                                | Ajuste sugerido                                                               |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- |
|    A    | Quebra     | 375     | Ao abrir, a página rola sozinha até a linha do tempo: o primeiro cartão fica 1.152px acima da tela, sem cabeçalho nem filtros à vista | `src/components/agents/traces/ExecutionTimeline.tsx:187` | scrollIntoView no carregamento → só após ação da pessoa e dentro do contêiner |
|    M    | Hierarquia | 1366    | Nome do agente no título leva a 2 linhas de 48px; a linha do tempo só começa depois da metade da primeira tela                        | `src/pages/AgentTracesPage.tsx:471`                      | 'Traces de execução — nome' → título curto e agente no subtítulo              |
|    B    | Vazio      | todas   | Indicador de sincronização ocupa uma linha só dele entre filtros e KPIs                                                               | `src/pages/AgentTracesPage.tsx:537`                      | linha própria → junto de 'Atualizar' no cabeçalho                             |

### `/agents/:id/versions`

**Salta primeiro / o que importa:** saltam o título de 3 linhas e o banner / importa o que mudou entre versões

| Impacto | Tipo      | Largura | Problema                                                                                             | Evidência                               | Ajuste sugerido                                                        |
| :-----: | --------- | ------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
|    A    | Quebra    | 375     | Grade sem coluna base (falta grid-cols-1): filtros esticam a página e geram 268px de rolagem lateral | `src/pages/AgentVersioningPage.tsx:514` | grid lg:grid-cols-3 → grid grid-cols-1 lg:grid-cols-3 + min-w-0        |
|    A    | Proporção | 1366    | Título de 3 linhas (144px) + banner + filtros deixam a linha do tempo só em y≈716 de 768             | `src/pages/AgentVersioningPage.tsx:419` | título longo → 'Versões' com o agente no subtítulo; filtros recolhidos |
|    M    | Estado    | todas   | Banner 'Contexto restaurado do link' aparece mesmo sem link, porque a própria tela marca a seleção   | `src/pages/AgentVersioningPage.tsx:442` | condição com selectedId → só run/focus/highlight vindos da URL         |
|    B    | Texto     | todas   | Jargão no comando principal: 'Nova Versão Canônica'                                                  | `src/pages/AgentVersioningPage.tsx:431` | 'Nova versão'                                                          |
|    B    | Coerência | todas   | Ícone de olho para 'Limpar contexto', que significa mostrar                                          | `src/pages/AgentVersioningPage.tsx:497` | Eye → X                                                                |

### `/agents/:id/versions/v/:versionId`

**Salta primeiro / o que importa:** em 375 salta um pedaço cortado da lista / importa a versão aberta pelo link

| Impacto | Tipo   | Largura | Problema                                                                                                                       | Evidência                                                 | Ajuste sugerido                                                               |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
|    A    | Quebra | 375     | Link direto rola a página inteira na vertical e na lateral (543px de sobra): cabeçalho some e textos ficam cortados à esquerda | `src/components/agents/versioning/VersionTimeline.tsx:69` | scrollIntoView da página → rolagem só do contêiner da lista, sem eixo lateral |
|    A    | Quebra | 375     | Mesma grade sem coluna base, com blocos até 502px além da borda                                                                | `src/pages/AgentVersioningPage.tsx:514`                   | grid lg:grid-cols-3 → grid-cols-1 lg:grid-cols-3 + min-w-0                    |

### `/agents/installed-skills`

**Salta primeiro / o que importa:** salta o seletor de agente / importam as skills instaladas

| Impacto | Tipo           | Largura | Problema                                                                   | Evidência                                    | Ajuste sugerido                                                         |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
|    A    | Vazio          | todas   | Conteúdo termina em y=389 de 768; nada mais aparece até escolher um agente | `src/pages/AgentInstalledSkillsPage.tsx:321` | tela em branco → lista por agente com contagem, ou orientação no espaço |
|    M    | Estado         | 1366    | Sem agentes, o texto manda 'crie um agente primeiro' mas não oferece botão | `src/pages/AgentInstalledSkillsPage.tsx:302` | texto → texto + botão 'Criar agente' (/agents/new)                      |
|    M    | Acessibilidade | todas   | Lixeira de remover skill é só ícone, sem nome acessível                    | `src/pages/AgentInstalledSkillsPage.tsx:388` | ícone → aria-label 'Remover skill X'                                    |

### `/agents/new`

**Salta primeiro / o que importa:** salta 'Geração Mágica' / importa entender qual dos 3 modos escolher

| Impacto | Tipo           | Largura | Problema                                                                  | Evidência                                         | Ajuste sugerido                                                              |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------- |
|    A    | Hierarquia     | todas   | Três modos em cartões de 128px só com ícone e nome, sem dizer a diferença | `src/components/agents/CreateAgentWizard.tsx:429` | só rótulo → rótulo + 1 frase ('Responda 4 perguntas', 'Comece de um modelo') |
|    A    | Acessibilidade | todas   | Botão que gera o agente é só uma varinha, sem texto nem nome acessível    | `src/components/agents/CreateAgentWizard.tsx:333` | ícone → 'Gerar agente'                                                       |
|    M    | Quebra         | 375     | Três colunas fixas no celular: 'Criação Assistida' vaza 5px do botão      | `src/components/agents/CreateAgentWizard.tsx:422` | grid-cols-3 → grid-cols-1 sm:grid-cols-3                                     |
|    B    | Texto          | todas   | 'Blueprints' e 'Custom Total' em inglês ao lado de 'Criação Assistida'    | `src/components/agents/CreateAgentWizard.tsx:445` | 'Modelos prontos' / 'Do zero'                                                |
|    B    | Coerência      | todas   | Título centralizado de 30px sem o cabeçalho padrão das outras telas       | `src/components/agents/CreateAgentWizard.tsx:317` | h1 avulso → PageHeader                                                       |

### `/agents/swarm`

**Salta primeiro / o que importa:** salta 'Swarm Orchestration' / importa enviar a missão, que fica abaixo de todos os cartões

| Impacto | Tipo       | Largura | Problema                                                                                                                  | Evidência                                   | Ajuste sugerido                                                          |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------ |
|    A    | Hierarquia | 1366    | A ação da tela ('Enviar Missão') vem depois do registro inteiro de agentes: com 12 agentes, a página tem 2.231px          | `src/pages/SwarmOrchestrationPage.tsx:132`  | formulário após a lista → logo abaixo do cabeçalho                       |
|    A    | Quebra     | 375     | Grade de 12 colunas com gap de 32px exige 352px só de espaços, mais que os 327px úteis: cartões encostam na borda direita | `src/pages/SwarmOrchestrationPage.tsx:127`  | grid-cols-12 gap-8 → grid-cols-1 lg:grid-cols-12                         |
|    A    | Quebra     | 375     | Título e descrição cortados em 17px pelo hero com overflow-hidden                                                         | `src/pages/SwarmOrchestrationPage.tsx:104`  | bloco sem limite → min-w-0 no texto, ícone menor e p-6                   |
|    M    | Quebra     | 1366    | Cartões de 209px espremem o ícone para 26px (era 48) e quebram o selo 'MCP 0.6' em 2 linhas                               | `src/components/agents/A2ARegistry.tsx:111` | 3 colunas → 2 dentro de 8/12; shrink-0 no ícone                          |
|    M    | Coerência  | todas   | Cabeçalho diz 'A2A v0.3' e o registro logo abaixo diz 'A2A v1.0'; o título é inglês e o atalho chama 'Enxame'             | `src/pages/SwarmOrchestrationPage.tsx:121`  | versões divergentes → uma só, do cartão real; título 'Enxame de agentes' |

### `/agents/templates`

**Salta primeiro / o que importa:** saltam o cartão amarelo de recomendação e duas buscas / importam os modelos

| Impacto | Tipo      | Largura | Problema                                                                         | Evidência                              | Ajuste sugerido                                            |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------- |
|    A    | Quebra    | 375     | Cartões estouram a tela: 153px de rolagem lateral (grade sem coluna base)        | `src/pages/AgentTemplatesPage.tsx:252` | grid md:grid-cols-2 → grid-cols-1 md:grid-cols-2 + min-w-0 |
|    A    | Proporção | 1366    | Hero, recomendação, busca e setores empurram o primeiro modelo para y≈632 de 768 | `src/pages/AgentTemplatesPage.tsx:189` | dois campos de busca → um só; hero reduzido a título       |
|    M    | Quebra    | 1366    | Faixa de setores corta 'Gestão & Estraté…' na borda, sem indicar que há mais     | `src/pages/AgentTemplatesPage.tsx:215` | rolagem escondida → quebra em linhas ou seletor            |
|    B    | Texto     | todas   | 'Base Model', 'Capabilities' e 'No Tools' em inglês em todos os cartões          | `src/pages/AgentTemplatesPage.tsx:295` | 'Modelo' / 'Ferramentas' / 'Sem ferramentas'               |

### `/agents/workflows`

**Salta primeiro / o que importa:** saltam 4 KPIs / importa qual workflow falhou

| Impacto | Tipo           | Largura | Problema                                                                                              | Evidência                              | Ajuste sugerido                          |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------- |
|    M    | Coerência      | todas   | 'Pausar' usa o ícone de reproduzir, igual ao de 'Ativar'                                              | `src/pages/AgentWorkflowsPage.tsx:326` | Play fixo → Pause quando ativo           |
|    M    | Proporção      | 375     | KPIs em 1 coluna ocupam a primeira tela inteira antes da lista                                        | `src/pages/AgentWorkflowsPage.tsx:220` | grid-cols-1 → grid-cols-2                |
|    M    | Texto          | todas   | Status exibido cru do banco (draft/active/paused), embora o formulário já tenha os nomes em português | `src/pages/AgentWorkflowsPage.tsx:292` | {wf.status} → Rascunho / Ativo / Pausado |
|    M    | Acessibilidade | todas   | 12 lixeiras sem nome acessível                                                                        | `src/pages/AgentWorkflowsPage.tsx:334` | ícone → aria-label 'Excluir workflow X'  |

### `/ai-studio`

**Salta primeiro / o que importa:** salta o título com emoji / importa enviar o arquivo e ler o resultado

| Impacto | Tipo           | Largura | Problema                                                                                                         | Evidência                       | Ajuste sugerido                                               |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------- |
|    A    | Estado         | todas   | Se a chamada falha, o painel volta a dizer 'Resultado aparecerá aqui'; o erro só passa num aviso temporário      | `src/pages/AIStudioPage.tsx:81` | ignorar error → mostrar o erro no painel com 'Tentar de novo' |
|    M    | Coerência      | todas   | Só aceita URL pública: não há como enviar arquivo do computador, embora a tela seja de áudio, imagem e documento | `src/pages/AIStudioPage.tsx:55` | campo de URL → enviar arquivo ou colar URL                    |
|    B    | Vazio          | 1366    | Conteúdo termina em y=566 de 768, com um painel 'Resultado aparecerá aqui' vazio ocupando metade da largura      | `src/pages/AIStudioPage.tsx:81` | placeholder seco → exemplo do resultado e formatos aceitos    |
|    B    | Acessibilidade | todas   | Rótulo 'URL do Áudio' não está ligado ao campo                                                                   | `src/pages/AIStudioPage.tsx:54` | Label solto → htmlFor/id                                      |

### `/approvals`

**Salta primeiro / o que importa:** salta 'Aguardando aprovação' repetido / importa o que está sendo aprovado e o botão de aprovar

| Impacto | Tipo       | Largura | Problema                                                                                                                 | Evidência                             | Ajuste sugerido                                          |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------- |
|    A    | Hierarquia | todas   | Nenhum botão visível: Aprovar e Rejeitar só surgem após clicar no cartão, e nada indica que ele abre                     | `src/pages/ApprovalQueuePage.tsx:128` | ações escondidas → botões no cartão, ou seta de expandir |
|    M    | Coerência  | todas   | Selo 'Aguardando aprovação' em 100% dos cartões de uma tela chamada 'Aprovações Pendentes', maior que o nome do workflow | `src/pages/ApprovalQueuePage.tsx:110` | selo repetido → tempo de espera ('há 3 h')               |
|    M    | Quebra     | 375     | Selo quebra em 2 linhas e a data encosta nele, sem espaço                                                                | `src/pages/ApprovalQueuePage.tsx:97`  | linha única → flex-col sm:flex-row com gap               |
|    B    | Texto      | todas   | Jargão: 'Nodo: HITL Gate', 'Human-in-the-Loop'                                                                           | `src/pages/ApprovalQueuePage.tsx:115` | 'Etapa: aprovação humana'                                |

### `/arena`

**Salta primeiro / o que importa:** salta o painel vazio de 8/12 da largura / importa escolher os dois agentes e iniciar

| Impacto | Tipo       | Largura | Problema                                                                   | Evidência                          | Ajuste sugerido                                             |
| :-----: | ---------- | ------- | -------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------- |
|    A    | Hierarquia | 1366    | Botão 'Iniciar Batalha' fica abaixo da dobra (conteúdo vai a 857px de 768) | `src/pages/AgentArenaPage.tsx:195` | A e B empilhados → lado a lado, com o botão visível         |
|    M    | Vazio      | 1366    | Painel tracejado de cerca de 680px de largura vazio até rodar              | `src/pages/AgentArenaPage.tsx:231` | 8/12 vazio → formulário em largura total antes do resultado |
|    B    | Estado     | todas   | Botão desabilitado sem dizer o que falta                                   | `src/pages/AgentArenaPage.tsx:197` | mudo → 'Escolha dois agentes e escreva o desafio'           |
|    B    | Texto      | todas   | Título em inglês 'Agent Battle Arena'                                      | `src/pages/AgentArenaPage.tsx:116` | 'Arena de agentes'                                          |

### `/auth`

**Salta primeiro / o que importa:** saltam 3 círculos chapados / importa o formulário de entrada

| Impacto | Tipo           | Largura | Problema                                                                                                                     | Evidência                                       | Ajuste sugerido                                    |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
|    A    | Coerência      | 1366    | Três círculos sólidos de 500, 400 e 350px, sem desfoque, passam por trás do título e do texto e parecem erro de renderização | `src/components/auth/AuthBrandingPanel.tsx:17`  | círculos chapados → gradiente radial suave ou nada |
|    M    | Hierarquia     | 1366    | Frase de marketing em 48px domina; o título da tela ('Bem-vindo de volta') tem 24px                                          | `src/components/auth/AuthBrandingPanel.tsx:112` | 48px → 30px, dando peso ao formulário              |
|    B    | Acessibilidade | 1366    | Linha de criptografia e LGPD em 11px com opacidade 60% (contraste medido 4,33:1, mínimo 4,5)                                 | `src/components/auth/AuthBrandingPanel.tsx:130` | text-muted-foreground/60 → sem opacidade           |

### `/automation`

**Salta primeiro / o que importa:** saltam KPIs coloridos e 'Presets Disponíveis' / importa a lista de agendamentos

| Impacto | Tipo      | Largura | Problema                                                                                           | Evidência                                              | Ajuste sugerido                                       |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
|    A    | Quebra    | 375     | Ações não quebram: 'Executar Pendentes' e 'Atualizar' ficam fora da tela, rolagem lateral de 292px | `src/components/automation/CronSchedulerPanel.tsx:168` | flex → flex-wrap, com o título em linha própria       |
|    M    | Proporção | 1366    | 10 abas em 2 linhas, KPIs e presets empurram o primeiro agendamento para y≈690 de 768              | `src/components/automation/CronSchedulerPanel.tsx:282` | cartão de presets → dentro do diálogo de criação      |
|    B    | Texto     | todas   | Status cru do banco e 'runs' em inglês na lista                                                    | `src/components/automation/CronSchedulerPanel.tsx:337` | {s.status} → Ativo / Pausado / Concluído; 'execuções' |

### `/billing`

**Salta primeiro / o que importa:** salta 'Billing & Usage' / importa quanto custou nos últimos 30 dias

| Impacto | Tipo      | Largura | Problema                                                                                                            | Evidência                                 | Ajuste sugerido                                                 |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------- |
|    A    | Quebra    | 375     | 7 abas numa linha fixa: 467px além da tela e a página inteira rola para o lado                                      | `src/pages/BillingPage.tsx:120`           | TabsList inline → rolagem interna ou seletor                    |
|    A    | Quebra    | 375     | Valor do custo ($5652.42) ignora a margem interna e termina colado na borda direita do cartão de 158px, sob o ícone | `src/components/shared/MetricCard.tsx:83` | text-hero fixo → tamanho menor no celular e ícone fora da linha |
|    A    | Proporção | 375     | Hero de cerca de 415px (título em 3 linhas) antes de qualquer número; o custo só em y≈660                           | `src/pages/BillingPage.tsx:93`            | p-10 + ícone de 80px → cabeçalho padrão                         |
|    M    | Quebra    | 1366    | KPIs colados no gráfico, sem nenhum espaço entre os blocos                                                          | `src/pages/BillingPage.tsx:152`           | sem margem → mt-4                                               |
|    M    | Texto     | todas   | Título 'Billing & Usage' e selo 'FinOps Hub' em inglês, com a trilha dizendo 'Faturamento'                          | `src/pages/BillingPage.tsx:103`           | 'Faturamento e uso'; remover o selo                             |

### `/brain`

**Salta primeiro / o que importa:** salta o bloco de 23 abas / importa a nota ou a busca

| Impacto | Tipo       | Largura | Problema                                                                                                         | Evidência                            | Ajuste sugerido                                                          |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------ |
|    A    | Hierarquia | todas   | 23 abas no mesmo nível: 3 linhas (cerca de 100px) em 1366 e 8 linhas (cerca de 256px) em 375                     | `src/pages/SuperCerebroPage.tsx:170` | 23 abas → 5 grupos (Notas, Busca, Grafo, Saúde, Ferramentas) com subabas |
|    A    | Proporção  | 1366    | Área de trabalho começa em y≈500 de 768                                                                          | `src/pages/SuperCerebroPage.tsx:158` | dica + linha de controles → dentro do cabeçalho                          |
|    M    | Coerência  | todas   | Seletor de notebook aparece duas vezes com o mesmo valor, na página e no workspace, a cerca de 200px um do outro | `src/pages/SuperCerebroPage.tsx:165` | dois seletores → um só                                                   |
|    M    | Texto      | todas   | Inglês misturado: 'Obsidian Mode', 'Context Tiers', 'Entity Resolution', 'Decay', 'Enterprise Memory Layer'      | `src/pages/SuperCerebroPage.tsx:188` | 'Camadas de contexto', 'Unificar entidades', 'Conhecimento vencido'      |

### `/browser-agent`

**Salta primeiro / o que importa:** salta o botão em gradiente de 1010px / importa o objetivo e o histórico

| Impacto | Tipo           | Largura | Problema                                                                           | Evidência                            | Ajuste sugerido                                                     |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
|    M    | Proporção      | 1366    | Histórico começa em y=859, fora da primeira tela; em 375 em y=1134                 | `src/pages/BrowserAgentPage.tsx:321` | formulário + KPIs em sequência → KPIs em faixa ou histórico ao lado |
|    M    | Coerência      | todas   | Sem o cabeçalho padrão: h1 de 30px (48 nas outras) e margem em x=280 em vez de 296 | `src/pages/BrowserAgentPage.tsx:111` | cabeçalho próprio → PageHeader e mesmo espaçamento                  |
|    M    | Acessibilidade | todas   | 12 lixeiras sem nome acessível                                                     | `src/pages/BrowserAgentPage.tsx:358` | ícone → aria-label 'Excluir sessão'                                 |
|    B    | Texto          | todas   | 'Max steps', 'Steps executados', 'Replay' misturados ao português                  | `src/pages/BrowserAgentPage.tsx:203` | 'Máximo de passos', 'Passos executados', 'Rever'                    |

### `/budgets`

**Salta primeiro / o que importa:** salta o alerta vermelho / importa qual orçamento estourou e em quanto

| Impacto | Tipo           | Largura | Problema                                                                                              | Evidência                       | Ajuste sugerido                                            |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------- |
|    A    | Proporção      | 1366    | Formulário de criação sempre aberto (cerca de 190px) empurra a lista toda para baixo de 768           | `src/pages/BudgetsPage.tsx:245` | formulário fixo → botão 'Novo orçamento' que abre diálogo  |
|    A    | Coerência      | todas   | Barra de consumo segue azul mesmo com o orçamento acima do limite                                     | `src/pages/BudgetsPage.tsx:349` | cor única → âmbar no alerta, vermelho ao estourar          |
|    M    | Acessibilidade | todas   | Interruptor de ativar não tem nome acessível                                                          | `src/pages/BudgetsPage.tsx:334` | Switch mudo → aria-label 'Ativar orçamento X'              |
|    M    | Texto          | todas   | 'Acima do threshold' e período cru do banco (weekly/monthly) na lista, embora o formulário já traduza | `src/pages/BudgetsPage.tsx:324` | {b.period} → Semanal / Mensal; 'Acima do limite de alerta' |
|    M    | Coerência      | todas   | Orçamentos também são criados na aba 'Orçamentos' de /billing, com outro formulário                   | `src/pages/BudgetsPage.tsx:246` | dois lugares → um só, com link do faturamento              |

### `/builder/:id`

**Salta primeiro / o que importa:** saltam 'Agent Forge' e as abas / importam o nome do agente, a prontidão e Salvar

| Impacto | Tipo           | Largura | Problema                                                                                           | Evidência                                                     | Ajuste sugerido                                                      |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------- |
|    A    | Quebra         | 1366    | Selo de prontidão ('0/10') fica embaixo do botão 'Salvar': os dois se sobrepõem e nenhum é legível | `src/components/agent-builder/AgentBuilderLayout.tsx:145`     | bloco esquerdo sem encolher → selo abaixo do nome ou oculto < 1536px |
|    A    | Quebra         | 375     | Rodapé não cabe: 'Próximo Passo' vaza 58px e a página rola para o lado                             | `src/components/agent-builder/AgentBuilderLayout.tsx:303`     | px-8 e texto fixo → só ícones ou largura dividida no celular         |
|    A    | Acessibilidade | 375     | Cabeçalho mostra só ícones: 4 controles sem nome acessível, inclusive Salvar                       | `src/components/agent-builder/AgentBuilderLayout.tsx:183`     | texto oculto → aria-label em cada botão                              |
|    M    | Hierarquia     | todas   | O h1 é a marca 'Agent Forge', que quebra em 2 linhas; o nome do agente é um selo de 11px           | `src/components/agent-builder/AgentBuilderLayout.tsx:123`     | marca como título → nome do agente como h1                           |
|    M    | Coerência      | todas   | A dica manda usar o 'IA Builder' no cabeçalho, mas o botão se chama 'IA Forge'                     | `src/components/agent-builder/modules/IdentityModule.tsx:125` | 'IA Builder' → mesmo nome do botão                                   |

### `/canary`

**Salta primeiro / o que importa:** Salta: 'Promover' azul e 'Ativado' azul / importa: se a versão nova está saudável

| Impacto | Tipo       | Largura | Problema                                                                                                        | Evidência                                 | Ajuste sugerido                                          |
| :-----: | ---------- | ------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------- |
|    A    | Quebra     | 375     | Cartão de status não quebra linha: 'Promover' vaza 42px, a página rola 34px de lado e o ícone encolhe para ~8px | `src/pages/CanaryDeploymentsPage.tsx:44`  | flex → flex-col sm:flex-row gap-3, com shrink-0 no ícone |
|    M    | Quebra     | 375     | Botões de % ficam numa linha só; '100%' termina em x≈361 e o cartão em 351                                      | `src/pages/CanaryDeploymentsPage.tsx:72`  | flex → flex flex-wrap                                    |
|    B    | Hierarquia | todas   | O liga/desliga 'Ativado' usa o mesmo azul primário de 'Promover': 2 primárias na tela                           | `src/pages/CanaryDeploymentsPage.tsx:83`  | botão default → Switch com rótulo                        |
|    B    | Texto      | todas   | Mistura de idiomas: status 'stable/canary' cru e 'Error rate' ao lado de textos em português                    | `src/pages/CanaryDeploymentsPage.tsx:103` | 'Error rate' → 'Taxa de erro'; 'stable' → 'Estável'      |

### `/chat`

**Salta primeiro / o que importa:** Salta: tela que aparece, some e volta / importa: escolher o agente e escrever

| Impacto | Tipo   | Largura | Problema                                                                                                                                                              | Evidência                                            | Ajuste sugerido                                                                                    |
| :-----: | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
|    A    | Quebra | todas   | A caixa do chat termina abaixo da dobra: 795 de 768, ~833 de 812 e 1107 de 1080; o campo de mensagem fica cortado                                                     | `src/pages/ChatWithAgentPage.tsx:564`                | h-[calc(100vh-14rem)] → altura flexível (flex-1 min-h-0) ou desconto do cabeçalho real (~251px)    |
|    M    | Estado | todas   | Abrir /chat redireciona para /chat/:id e repete a transição: conteúdo visível a 0,3s, opacidade 0 a 1,0s, visível de novo até 3,0s; também ignora 'reduzir movimento' | `src/components/shared/DirectionalTransition.tsx:32` | não reanimar quando só muda o parâmetro da rota; sem animação com prefers-reduced-motion           |
|    M    | Quebra | extremo | Nome longo não trunca na lista e empurra a hora 454px para fora do painel                                                                                             | `src/components/chat/AgentListPane.tsx:113`          | forçar largura do conteúdo do ScrollArea (viewport > div com display:block) para o truncate valer  |
|    M    | Texto  | todas   | Estado vazio diz que as conversas 'ficam salvas localmente', mas elas são gravadas na nuvem; e pede 'escolha um agente à esquerda' mesmo com 0 agentes                | `src/components/chat/EmptyChatState.tsx:14`          | 'ficam salvas localmente' → 'ficam salvas na sua conta'; com 0 agentes, 'Crie seu primeiro agente' |

### `/chat/:agentId`

**Salta primeiro / o que importa:** Salta: lista de agentes e cabeçalho / importa: campo de mensagem, que está cortado

| Impacto | Tipo   | Largura | Problema                                                                                                            | Evidência                                  | Ajuste sugerido                                  |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
|    A    | Quebra | 1366    | Mesma caixa de /chat: termina em 795 de 768, cortando 27px do campo de mensagem na abertura                         | `src/pages/ChatWithAgentPage.tsx:564`      | altura flexível em vez de 100vh-14rem            |
|    M    | Quebra | 375     | Campo de mensagem fica com ~157px porque divide a linha com os botões; o texto de ajuda quebra                      | `src/components/chat/ChatComposer.tsx:127` | campo em linha própria no celular, botões abaixo |
|    M    | Texto  | todas   | A trilha mostra o código '33333333...' no lugar do nome do agente: todo trecho com mais de 20 letras é cortado em 8 | `src/components/shared/Breadcrumbs.tsx:73` | código → nome do agente (ou omitir o trecho)     |

### `/code-interpreter`

**Salta primeiro / o que importa:** Salta: editor de código / importa: a saída da execução, que nasce fora da tela

| Impacto | Tipo           | Largura | Problema                                                                                            | Evidência                               | Ajuste sugerido                                                        |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
|    M    | Coerência      | todas   | Histórico pinta de vermelho tudo que não é 'completed': execução 'pending' ou 'running' parece erro | `src/pages/CodeInterpreterPage.tsx:344` | vermelho só para failed/timeout; azul para running; cinza para pending |
|    M    | Proporção      | 1366    | Editor com mínimo de 280px empurra as abas para y≈701 e a saída para ≥750 de 768                    | `src/pages/CodeInterpreterPage.tsx:195` | min-h-[280px] → min-h-[180px] ou saída ao lado do editor               |
|    M    | Quebra         | 375     | Abas da saída terminam em x≈355 e o cartão em 351; barra de exemplos ocupa 3 linhas                 | `src/pages/CodeInterpreterPage.tsx:200` | TabsList com w-full e rolagem própria                                  |
|    M    | Acessibilidade | todas   | Campo de código sem rótulo para leitor de tela                                                      | `src/pages/CodeInterpreterPage.tsx:192` | adicionar aria-label='Código a executar'                               |
|    B    | Texto          | todas   | Resumo em inglês ('Running', 'Idle', 'Exit Code', 'Latency', 'Memory')                              | `src/pages/CodeInterpreterPage.tsx:263` | 'Executando', 'Parado', 'Código de saída', 'Tempo', 'Memória'          |

### `/compliance-frameworks`

**Salta primeiro / o que importa:** Salta: 'Novo Framework' / importa: controles do framework escolhido

| Impacto | Tipo           | Largura | Problema                                                                                                   | Evidência                                    | Ajuste sugerido                                                              |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
|    M    | Acessibilidade | todas   | 12 lixeiras sem nome para leitor de tela                                                                   | `src/pages/ComplianceFrameworksPage.tsx:283` | aria-label='Remover controle {código}'                                       |
|    M    | Quebra         | extremo | Código longo vaza 209-211px do botão, a versão 233-235px, e a página rola 491px de lado                    | `src/pages/ComplianceFrameworksPage.tsx:188` | truncate + min-w-0 no código, shrink-0 na versão; coluna direita com min-w-0 |
|    M    | Proporção      | 375     | Os 12 frameworks (~75px cada) empilham antes dos controles: ~900px de rolagem para ver o que foi escolhido | `src/pages/ComplianceFrameworksPage.tsx:172` | no celular, lista → seletor suspenso                                         |
|    B    | Estado         | todas   | 'Nenhum controle mapeado' não oferece ação no próprio vazio                                                | `src/pages/ComplianceFrameworksPage.tsx:244` | incluir botão 'Adicionar controle'                                           |

### `/compliance-reports`

**Salta primeiro / o que importa:** Salta: vários 'Publicar' azuis / importa: quais relatórios estão prontos

| Impacto | Tipo       | Largura | Problema                                                                                                                      | Evidência                                 | Ajuste sugerido                             |
| :-----: | ---------- | ------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------- |
|    M    | Hierarquia | 1366    | Um 'Publicar' primário por cartão (3 visíveis, 12 na página) compete com 'Novo relatório'                                     | `src/pages/ComplianceReportsPage.tsx:373` | Publicar → variante outline                 |
|    M    | Texto      | todas   | Título em inglês 'Compliance Reports', enquanto a tela irmã é 'Frameworks de Compliance'; status sai cru do banco (linha 330) | `src/pages/ComplianceReportsPage.tsx:190` | 'Relatórios de Compliance'; traduzir status |
|    B    | Texto      | todas   | Período aparece no formato do banco (AAAA-MM-DD → AAAA-MM-DD)                                                                 | `src/pages/ComplianceReportsPage.tsx:360` | formatar dd/MM/aaaa                         |
|    B    | Quebra     | extremo | Selo com código longo vaza ~89px e a página rola 129px                                                                        | `src/pages/ComplianceReportsPage.tsx:328` | max-w-full truncate no selo                 |

### `/computer-use`

**Salta primeiro / o que importa:** Salta: tela preta grande vazia / importa: escrever a tarefa

| Impacto | Tipo   | Largura | Problema                                                                                                            | Evidência                           | Ajuste sugerido                                              |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------ |
|    A    | Quebra | 375     | Campo e botão na mesma linha: sobra espaço só para 'Ex: Er'                                                         | `src/pages/ComputerUsePage.tsx:171` | flex gap-3 → flex-col sm:flex-row gap-3                      |
|    M    | Estado | todas   | A caixa 'Neural Reasoning' aparece vazia antes de rodar e, a 375, cobre o ícone do monitor                          | `src/pages/ComputerUsePage.tsx:148` | mostrar só quando houver texto                               |
|    M    | Texto  | todas   | Jargão que não diz o que fazer: 'Aguardando Convocação', 'Trajetória Sináptica', 'Live Viewport (Sandbox Isolated)' | `src/pages/ComputerUsePage.tsx:163` | 'Descreva uma tarefa para começar', 'Passos', 'Tela ao vivo' |

### `/cost-optimizer`

**Salta primeiro / o que importa:** Salta: cabeçalho gigante / importa: gasto do mês e anomalias

| Impacto | Tipo      | Largura | Problema                                                                                                                   | Evidência                             | Ajuste sugerido                                                           |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------- |
|    A    | Quebra    | 375     | A ação principal 'Rodar detecção de anomalias' tem 148px cortados; o selo perde 12px e a descrição 16px                    | `src/pages/CostOptimizerPage.tsx:177` | botões com flex-wrap; p-10 → p-5 sm:p-10; ícone de 80px oculto no celular |
|    M    | Proporção | 1366    | Cabeçalho mais aviso empurram o 1º número para y≈490 de 768                                                                | `src/pages/CostOptimizerPage.tsx:159` | trocar o cabeçalho próprio pelo PageHeader padrão                         |
|    M    | Texto     | todas   | Nomes internos do banco aparecem ao usuário: get_current_spend, detect_cost_anomalies, cost_baselines, agent_daily_metrics | `src/pages/CostOptimizerPage.tsx:214` | 'Mês corrente (get_current_spend)' → 'Mês corrente'                       |
|    M    | Estado    | todas   | Aviso manda ir a 'Configurações → Orçamento' sem link                                                                      | `src/pages/CostOptimizerPage.tsx:208` | incluir botão 'Definir orçamento'                                         |
|    B    | Coerência | todas   | 'Distribuição' repete o conteúdo de 'Custo por agente' (linha 282)                                                         | `src/pages/CostOptimizerPage.tsx:355` | manter só um dos blocos                                                   |

### `/cost-simulator`

**Salta primeiro / o que importa:** Salta: título / importa: escolher modelo e ver o custo

| Impacto | Tipo           | Largura | Problema                                                                      | Evidência                             | Ajuste sugerido                                     |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------------------- |
|    M    | Acessibilidade | todas   | Os 2 seletores de modelo têm rótulo solto, sem ligação com o campo            | `src/pages/CostSimulatorPage.tsx:205` | Label htmlFor + id no SelectTrigger                 |
|    B    | Coerência      | todas   | A descrição promete preços em USD e BRL, mas a tabela de preços só mostra USD | `src/pages/CostSimulatorPage.tsx:175` | acrescentar o valor em BRL ou ajustar a promessa    |
|    B    | Texto          | todas   | Cabeçalhos 'Input / M' e 'Output / M' em inglês e sem unidade clara           | `src/pages/CostSimulatorPage.tsx:167` | 'Entrada (por 1 mi de tokens)' e 'Saída (por 1 mi)' |

### `/creator-payouts`

**Salta primeiro / o que importa:** Salta: 4 números / importa: valor a receber e histórico

| Impacto | Tipo       | Largura | Problema                                                                                       | Evidência                              | Ajuste sugerido           |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------- |
|    M    | Proporção  | 375     | Os 4 cartões empilhados ocupam a 1ª tela; o histórico só começa depois de ~795 de 812          | `src/pages/CreatorPayoutsPage.tsx:125` | grid-cols-1 → grid-cols-2 |
|    B    | Hierarquia | todas   | 'Ciclos' (contagem) sai em 30px e os valores em dinheiro em 24px: o menos importante é o maior | `src/pages/CreatorPayoutsPage.tsx:130` | text-3xl → text-2xl       |
|    B    | Texto      | todas   | 'Payouts do Criador' e 'Histórico de payouts' em inglês                                        | `src/pages/CreatorPayoutsPage.tsx:121` | payouts → repasses        |

### `/crm`

**Salta primeiro / o que importa:** Salta: 4 números / importa: lista de negócios

| Impacto | Tipo       | Largura | Problema                                                                             | Evidência                                   | Ajuste sugerido                                                        |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------- |
|    A    | Quebra     | 375     | As 5 abas não cabem e a página rola 92px de lado                                     | `src/pages/CrmPage.tsx:292`                 | TabsList com max-w-full e rolagem própria                              |
|    M    | Proporção  | 1366    | A 1ª linha da tabela só aparece em y=640; cabe 1 linha inteira de 65px               | `src/pages/CrmPage.tsx:208`                 | juntar as 3 ações de manutenção num menu e pôr busca na linha das abas |
|    M    | Hierarquia | todas   | Nenhuma ação primária: 'Novo negócio' tem o mesmo contorno das 3 ações de manutenção | `src/components/crm/DealsTable.tsx:83`      | variant outline → default e subir para o cabeçalho                     |
|    B    | Quebra     | extremo | Previsão com valor alto vaza 76px do cartão                                          | `src/components/crm/CrmSummaryCards.tsx:50` | valor compacto (R$ 10 mi) + truncate com title                         |

### `/data-storage`

**Salta primeiro / o que importa:** Salta: selos verdes 'Ativo' / importa: se o armazenamento está mesmo saudável

| Impacto | Tipo      | Largura | Problema                                                                                               | Evidência                          | Ajuste sugerido                                |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------- | ---------------------------------------------- |
|    M    | Estado    | todas   | Sem carregamento nem erro: se a consulta falha, o bloco de números simplesmente some                   | `src/pages/DataStoragePage.tsx:33` | mostrar esqueleto e aviso com 'Tentar de novo' |
|    B    | Coerência | todas   | pgvector aparece duas vezes ('pgvector' na linha 9 e 'pgvector Store' na 13), com latências diferentes | `src/pages/DataStoragePage.tsx:13` | unificar num cartão                            |
|    B    | Texto     | todas   | Rótulos em inglês: 'Knowledge Bases', 'Prompt Versions'                                                | `src/pages/DataStoragePage.tsx:37` | 'Bases de conhecimento', 'Versões de prompt'   |

### `/datahub`

**Salta primeiro / o que importa:** Salta: cabeçalho gigante e 'Conectividade Ativa' / importa: conexões e entidades

| Impacto | Tipo           | Largura | Problema                                                                                             | Evidência                       | Ajuste sugerido                                           |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------- |
|    A    | Quebra         | 375     | As 10 abas não cabem: a página rola 630px de lado                                                    | `src/pages/DataHubPage.tsx:276` | TabsList com rolagem própria, ou seletor no celular       |
|    M    | Quebra         | 375     | Cabeçalho corta 23px do selo e 19px da descrição; ícone de 80px espremido a ~46px                    | `src/pages/DataHubPage.tsx:192` | flex-wrap no título, p-10 → p-5 e ícone oculto no celular |
|    M    | Coerência      | 1366    | As mesmas 6 entidades aparecem duas vezes (blocos na 335 e lista na 359); a lista só começa em y≈700 | `src/pages/DataHubPage.tsx:335` | remover os blocos e manter a lista                        |
|    B    | Acessibilidade | todas   | Campo de busca sem rótulo                                                                            | `src/pages/DataHubPage.tsx:313` | aria-label='Buscar entidade'                              |

### `/debugger`

**Salta primeiro / o que importa:** Salta: botões de passo / importa: a execução depurada, que não é real

| Impacto | Tipo           | Largura | Problema                                                                                   | Evidência                             | Ajuste sugerido                                          |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------- |
|    A    | Quebra         | 375     | Barra de controle numa linha só: a página rola 191px; 'Step out' sai 96px e a sessão 204px | `src/pages/AgentDebuggerPage.tsx:77`  | flex → flex flex-wrap                                    |
|    M    | Quebra         | 375     | Na trajetória, a duração fica 127px fora do painel e o nome é cortado                      | `src/pages/AgentDebuggerPage.tsx:166` | min-w-0 truncate no nome e ScrollArea limitado à largura |
|    M    | Acessibilidade | todas   | O ponto de parada é um botão de 12px, com nome só no title em inglês ('Toggle breakpoint') | `src/pages/AgentDebuggerPage.tsx:157` | área de 24px + aria-label='Alternar ponto de parada'     |
|    B    | Texto          | todas   | Controles 'Step over/into/out' em inglês                                                   | `src/pages/AgentDebuggerPage.tsx:104` | 'Próximo passo', 'Entrar', 'Sair'                        |

### `/deployments`

**Salta primeiro / o que importa:** Salta: cabeçalho gigante / importa: agentes publicados, que ficam no fim de 3780px

| Impacto | Tipo   | Largura | Problema                                                                                                | Evidência                                               | Ajuste sugerido                                                             |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------- |
|    A    | Quebra | 375     | A coluna principal mede 739px numa tela de 375 e a página rola 385px de lado                            | `src/pages/DeploymentsPage.tsx:102`                     | adicionar min-w-0 na coluna (e grid-cols-1 na grade)                        |
|    M    | Quebra | 1366    | Na Inbox WhatsApp, status e data são cortados 45px à direita e a busca encolhe até mostrar só 'Bus'     | `src/components/deployments/WhatsAppInboxPanel.tsx:250` | conteúdo do ScrollArea limitado à largura; filtros em linha abaixo da busca |
|    B    | Texto  | todas   | Versão sai com 'v' dobrado ('vv1'): o serviço já põe 'v' (deploymentsService.ts:118) e a tela põe outro | `src/pages/DeploymentsPage.tsx:154`                     | v{dep.version} → {dep.version}                                              |

### `/disaster-recovery`

**Salta primeiro / o que importa:** Salta: 'Agendar Drill' / importa: se o último teste passou; o título quase some

| Impacto | Tipo      | Largura | Problema                                                                                                                   | Evidência                        | Ajuste sugerido                                                        |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------- |
|    A    | Quebra    | 1366    | O título 'DR Drills' desbota até sumir: usa a cor 'primary-glow', que não existe no tema, e o degradê termina transparente | `src/pages/DRDrillsPage.tsx:184` | trocar pelo PageHeader padrão                                          |
|    M    | Quebra    | 375     | A descrição fica com ~134px (5 linhas) ao lado do botão, e o título quebra em 2                                            | `src/pages/DRDrillsPage.tsx:180` | flex → flex-col sm:flex-row                                            |
|    M    | Coerência | todas   | Cabeçalho próprio de 30px, sem trilha na página, contra 48px das demais telas                                              | `src/pages/DRDrillsPage.tsx:184` | usar PageHeader                                                        |
|    M    | Texto     | todas   | 'DR Drills', 'Agendar Drill' e escopo cru 'workspace/table/full'                                                           | `src/pages/DRDrillsPage.tsx:281` | 'Testes de recuperação', 'Agendar teste', 'Workspace/Tabelas/Completo' |
|    B    | Proporção | 1366    | Cada teste ocupa ~232px, com 2 barras largas para RTO e RPO: 2 itens por tela e 3208px para 12                             | `src/pages/DRDrillsPage.tsx:304` | RTO e RPO em uma linha, detalhes só ao expandir                        |

### `/docs/partitioning`

**Salta primeiro / o que importa:** Salta: título / importa: a regra de quando particionar

| Impacto | Tipo      | Largura | Problema                                                                                                            | Evidência                                | Ajuste sugerido                                       |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------- |
|    M    | Quebra    | 375     | A tabela corta a coluna 'Retenção' e esconde 'Estratégia', sem indício de que rola                                  | `src/pages/PartitioningDocsPage.tsx:179` | no celular, linhas viram cartões (ou sombra na borda) |
|    B    | Proporção | 1366    | 8 blocos em 4439px (5,8 telas) sem índice                                                                           | `src/pages/PartitioningDocsPage.tsx:165` | índice com âncoras no topo                            |
|    B    | Coerência | todas   | O texto diz 'todas vazias', mas a tabela lista openclaw_events com 1 linha (linha 66); avaliação fixa de 23/07/2026 | `src/pages/PartitioningDocsPage.tsx:236` | 'praticamente vazias' e indicar que é retrato da data |

### `/docs/typography`

**Salta primeiro / o que importa:** Salta: título de 48px / importa: a tabela de tamanhos

| Impacto | Tipo      | Largura | Problema                                                                                         | Evidência                              | Ajuste sugerido                                      |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------ | -------------------------------------- | ---------------------------------------------------- |
|    M    | Coerência | todas   | Documenta 40px para o título de página, mas o PageHeader usa 48px no desktop (PageHeader.tsx:43) | `src/pages/TypographyDocsPage.tsx:86`  | alinhar: PageHeader passa a usar text-hero-lg (40px) |
|    M    | Quebra    | 375     | A tabela corta 'Uso recomendado' e esconde 'Exemplo', a coluna que mostra o tamanho              | `src/pages/TypographyDocsPage.tsx:123` | no celular, exemplo abaixo do nome do token          |
|    B    | Texto     | todas   | 'Line-height' e 'ESLint enforce' em inglês                                                       | `src/pages/TypographyDocsPage.tsx:174` | 'Altura da linha' e 'Bloqueado pelo ESLint'          |

### `/email-triggers`

**Salta primeiro / o que importa:** Salta: título em inglês / importa: quais gatilhos estão ligados e a qual agente

| Impacto | Tipo           | Largura | Problema                                                                                               | Evidência                                     | Ajuste sugerido                                           |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------- | --------------------------------------------------------- |
|    A    | Acessibilidade | todas   | 24 controles sem nome: o liga/desliga e a lixeira de cada um dos 12 gatilhos                           | `src/pages/EmailCalendarTriggersPage.tsx:176` | aria-label com o nome do gatilho nos dois                 |
|    M    | Hierarquia     | todas   | A ação de criar está escondida como 2ª aba; não há botão primário na tela                              | `src/pages/EmailCalendarTriggersPage.tsx:142` | aba → botão 'Novo gatilho' no cabeçalho                   |
|    M    | Estado         | todas   | O vazio manda ir à aba 'Novo trigger' em vez de levar até lá                                           | `src/pages/EmailCalendarTriggersPage.tsx:151` | incluir botão 'Criar gatilho'                             |
|    M    | Texto          | todas   | Título 'Email & Calendar Triggers' em inglês; agente é texto livre ('Nome ou ID do agente', linha 223) | `src/pages/EmailCalendarTriggersPage.tsx:135` | 'Gatilhos de e-mail e agenda'; campo → seletor de agentes |

### `/entity-resolution`

**Salta primeiro / o que importa:** Salta: 4 números / importa: o que foi unido e o que precisa de revisão

| Impacto | Tipo      | Largura | Problema                                                                                                        | Evidência                                    | Ajuste sugerido                             |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------- |
|    A    | Texto     | todas   | A entidade absorvida aparece sempre como código de 8 letras, porque só o nome da principal é buscado (linha 40) | `src/pages/EntityResolutionLogsPage.tsx:120` | buscar também o nome da entidade absorvida  |
|    M    | Estado    | todas   | 'Revisar 8' em vermelho não leva a nada: as linhas não têm ação, filtro nem detalhe                             | `src/pages/EntityResolutionLogsPage.tsx:100` | cartão vira filtro e a linha abre o detalhe |
|    M    | Proporção | 375     | 4 cartões empilhados de ~114px: a lista só começa depois da dobra (y>820)                                       | `src/pages/EntityResolutionLogsPage.tsx:93`  | grid-cols-1 → grid-cols-2                   |
|    B    | Quebra    | 375     | 'Atualizar' fica fora do cabeçalho e espreme o título a ~200px                                                  | `src/pages/EntityResolutionLogsPage.tsx:82`  | passar o botão em actions do PageHeader     |

### `/evaluations`

**Salta primeiro / o que importa:** Salta: 'Nova avaliação' / importa: taxa de acerto de cada execução

| Impacto | Tipo      | Largura | Problema                                                                                                                                | Evidência                                 | Ajuste sugerido                                        |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------ |
|    M    | Quebra    | 1366    | A cedilha de 'Avaliações' sai cortada na base: altura de linha de 48px com texto recortado no degradê. Vale para todo título com ç ou g | `src/components/shared/PageHeader.tsx:43` | adicionar leading-tight e pb-1 ao h1                   |
|    M    | Quebra    | 375     | As abas terminam em x≈373 e o conteúdo em 351: 22px além da margem                                                                      | `src/pages/EvaluationsPage.tsx:36`        | TabsList com max-w-full e rolagem própria              |
|    M    | Estado    | todas   | Avaliação que falhou não mostra motivo nem ação: só há conteúdo para 'completed' e 'running'                                            | `src/pages/EvaluationsPage.tsx:98`        | mostrar o erro e 'Executar de novo'                    |
|    B    | Coerência | todas   | 'Score visual' repete a taxa de acerto do 1º quadro como barra; rótulos 'Pass rate' e 'Test cases' em inglês                            | `src/pages/EvaluationsPage.tsx:116`       | remover o quadro; → 'Taxa de acerto', 'Casos de teste' |

### `/federated-learning`

**Salta primeiro / o que importa:** Salta: tela de Fine-Tuning / importa: a pessoa pediu aprendizado federado

| Impacto | Tipo      | Largura | Problema                                                                                                                                       | Evidência          | Ajuste sugerido                                       |
| :-----: | --------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------- |
|    B    | Coerência | todas   | O endereço só redireciona para /fine-tuning, que não fala de aprendizado federado nem avisa da troca; os achados da tela estão em /fine-tuning | `src/App.tsx:1165` | retirar o endereço ou avisar que o recurso não existe |

### `/fine-tuning`

**Salta primeiro / o que importa:** Salta: formulário / importa: se o treino realmente começou

| Impacto | Tipo   | Largura | Problema                                                                                                                       | Evidência                          | Ajuste sugerido                                                    |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------ |
|    M    | Texto  | todas   | Faltam acentos: 'Sem codigo', 'Metodo', 'Rapido', 'Maxima', 'minima', 'ate'                                                    | `src/pages/FineTuningPage.tsx:368` | corrigir a acentuação (linhas 368, 436, 442, 445, 447, 489)        |
|    M    | Quebra | 375     | O campo do agente encolhe e mostra só 'ID do'; ainda pede o código à mão                                                       | `src/pages/FineTuningPage.tsx:418` | campo → seletor de agentes em linha própria (flex-col sm:flex-row) |
|    M    | Vazio  | 1366    | Painel 'Jobs' vazio estica até a altura do formulário: 1 linha de texto em ≥495px visíveis, e repete o 'Histórico' (linha 585) | `src/pages/FineTuningPage.tsx:506` | unir Jobs e Histórico; items-start na grade                        |

### `/governance`

**Salta primeiro / o que importa:** Salta: alerta vermelho de bloqueios / importa: o que está bloqueado agora

| Impacto | Tipo           | Largura | Problema                                                                                                                                | Evidência                          | Ajuste sugerido                       |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------- |
|    A    | Quebra         | 375     | As 3 abas medem 528px e a página rola 177px de lado                                                                                     | `src/pages/GovernancePage.tsx:391` | TabsList com rolagem própria          |
|    M    | Acessibilidade | todas   | 12 lixeiras sem nome para leitor de tela                                                                                                | `src/pages/GovernancePage.tsx:505` | aria-label='Remover janela {nome}'    |
|    M    | Hierarquia     | todas   | O alerta mais forte manda consultar a aba 'IP Whitelist', mas não é clicável                                                            | `src/pages/GovernancePage.tsx:316` | botão 'Ver bloqueios' que abre a aba  |
|    M    | Coerência      | todas   | A aba 'Janelas de Congelamento' duplica a tela /governance/freeze-windows, com outros termos ('Emergência OK' × 'Emergência permitida') | `src/pages/GovernancePage.tsx:394` | manter um lugar só e apontar para ele |

### `/governance/freeze-windows`

**Salta primeiro / o que importa:** Salta: 4 números / importa: se há congelamento agora

| Impacto | Tipo           | Largura | Problema                                                                       | Evidência                             | Ajuste sugerido                          |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------ | ------------------------------------- | ---------------------------------------- |
|    A    | Acessibilidade | todas   | 24 controles sem nome: o liga/desliga de emergência e a lixeira de cada janela | `src/pages/FreezeWindowsPage.tsx:353` | aria-label com o nome da janela nos dois |
|    M    | Quebra         | 375     | 'Nova janela' passa 9px da borda do cartão (360 de 351) e espreme o título     | `src/pages/FreezeWindowsPage.tsx:217` | flex-row → flex-wrap gap-3               |
|    B    | Hierarquia     | todas   | 'Ativas 0' sai em amarelo de alerta mesmo sem nenhuma ativa                    | `src/pages/FreezeWindowsPage.tsx:198` | amarelo só quando for maior que 0        |
|    B    | Estado         | todas   | Dois avisos de vazio seguidos (linhas 179 e 305) e nenhum com ação             | `src/pages/FreezeWindowsPage.tsx:305` | um só aviso, com botão 'Nova janela'     |

### `/graph-executions`

**Salta primeiro / o que importa:** Salta: 4 números / importa: quais execuções falharam e por quê

| Impacto | Tipo           | Largura | Problema                                                                                          | Evidência                               | Ajuste sugerido                               |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------- |
|    A    | Quebra         | 375     | Linha de detalhes não quebra: o código do nó vaza 74-97px, 'erro' 123-128px, e a página rola 98px | `src/pages/GraphExecutionsPage.tsx:120` | flex gap-3 → flex flex-wrap gap-x-3           |
|    M    | Acessibilidade | todas   | 12 botões de olho sem nome                                                                        | `src/pages/GraphExecutionsPage.tsx:128` | aria-label='Ver detalhes da execução'         |
|    M    | Texto          | todas   | Status cru em inglês ('failed', 'completed') e código completo do nó (36 letras) na lista         | `src/pages/GraphExecutionsPage.tsx:117` | traduzir o status; código do nó só no detalhe |
|    B    | Coerência      | 1366    | O selo de status tem largura variável: o texto das linhas começa em x=412, 415, 432 ou 451        | `src/pages/GraphExecutionsPage.tsx:117` | largura fixa para a coluna de status          |

### `/help/:slug`

**Salta primeiro / o que importa:** Salta: 'Como podemos ajudar?' e a busca / importa: idem, está coerente

| Impacto | Tipo           | Largura | Problema                                                                                                       | Evidência                                | Ajuste sugerido                              |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------- |
|    M    | Estado         | todas   | 'Help Center não encontrado.' é uma linha solta, sem saída                                                     | `src/pages/PublicHelpCenterPage.tsx:60`  | explicar e oferecer link de volta ou contato |
|    M    | Estado         | todas   | Sem tratamento de carregamento: até os artigos chegarem, a tela afirma 'Nenhum artigo encontrado.'             | `src/pages/PublicHelpCenterPage.tsx:174` | esqueleto enquanto carrega                   |
|    B    | Acessibilidade | todas   | Busca sem rótulo, só com texto de ajuda                                                                        | `src/pages/PublicHelpCenterPage.tsx:94`  | aria-label='Buscar artigos'                  |
|    B    | Texto          | todas   | Rodapé público em inglês e com outra marca: 'Powered by Nexus Agents Studio' (o app se apresenta como Fator X) | `src/pages/PublicHelpCenterPage.tsx:114` | 'Feito com Fator X'                          |

### `/help/:slug/:articleSlug`

**Salta primeiro / o que importa:** Salta: 'Como podemos ajudar?' / importa: o artigo, que só começa em y≈350

| Impacto | Tipo       | Largura | Problema                                                                                                | Evidência                                | Ajuste sugerido                                           |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
|    M    | Proporção  | 1366    | O cabeçalho da central ocupa 310 de 768px antes do artigo                                               | `src/pages/PublicHelpCenterPage.tsx:72`  | no artigo, cabeçalho compacto: marca + busca em uma linha |
|    M    | Estado     | todas   | Enquanto carrega, mostra 'Artigo não encontrado.'                                                       | `src/pages/PublicHelpCenterPage.tsx:286` | separar carregando de não encontrado                      |
|    M    | Hierarquia | todas   | Dois títulos principais: 'Como podemos ajudar?' (36px) maior que o do artigo (30px)                     | `src/pages/PublicHelpCenterPage.tsx:88`  | no artigo, só o título do artigo como h1                  |
|    B    | Coerência  | 1366    | O artigo começa em x=299 e o cabeçalho em x=195: 104px de desalinhamento, sem link 'Voltar aos artigos' | `src/pages/PublicHelpCenterPage.tsx:290` | tirar mx-auto e incluir link de volta                     |

### `/help/:slug/forum`

**Salta primeiro / o que importa:** Salta: 'Novo tópico' / importa: a lista de tópicos

| Impacto | Tipo           | Largura | Problema                                                                                       | Evidência                           | Ajuste sugerido                                            |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------- |
|    M    | Estado         | todas   | Até os tópicos chegarem (ou se falharem), mostra '0 tópicos' e 'Sem tópicos. Seja o primeiro!' | `src/pages/PublicForumPage.tsx:157` | esqueleto e aviso de erro                                  |
|    M    | Estado         | todas   | Sem login, 'Novo tópico' fica desativado e 'Faça login para participar' não tem link           | `src/pages/PublicForumPage.tsx:154` | botão 'Entrar' que volta ao fórum                          |
|    M    | Acessibilidade | todas   | Fixo, trancado e resolvido são só ícones de 12px, sem texto nem nome                           | `src/pages/PublicForumPage.tsx:172` | selos com texto, como já é na página do tópico (linha 236) |
|    B    | Coerência      | todas   | Título de 24px contra 36px na central de ajuda                                                 | `src/pages/PublicForumPage.tsx:60`  | mesma escala nas duas páginas                              |

### `/help/:slug/forum/:threadId`

**Salta primeiro / o que importa:** Salta: dois títulos de 24px iguais / importa: a pergunta e a resposta aceita

| Impacto | Tipo           | Largura | Problema                                                                                                                                                    | Evidência                           | Ajuste sugerido                                                                             |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
|    A    | Estado         | todas   | Se o tópico não existe ou a consulta falha, a tela fica em 'Carregando...' para sempre (só testa !thread, sem isLoading/isError; confirmado no modo vazio). | `src/pages/PublicForumPage.tsx:222` | !thread único → carregando / erro com 'Tentar de novo' / 'Tópico não encontrado' com voltar |
|    M    | Hierarquia     | todas   | Título do tópico tem os mesmos 24px do cabeçalho 'Fórum da Comunidade' e a página fica com 2 h1.                                                            | `src/pages/PublicForumPage.tsx:244` | cabeçalho do fórum vira texto de 16px; só o tópico é h1                                     |
|    M    | Acessibilidade | todas   | Selo 'Resposta aceita' branco sobre verde com contraste 2,12:1 (mínimo 4,5).                                                                                | `src/pages/PublicForumPage.tsx:258` | fundo verde cheio + branco → fundo verde 15% + texto verde                                  |
|    B    | Acessibilidade | todas   | Campo de resposta sem nome para leitor de tela: o 'Sua resposta' é um h3 solto, não um rótulo ligado ao campo.                                              | `src/pages/PublicForumPage.tsx:297` | adicionar aria-label='Sua resposta'                                                         |

### `/knowledge`

**Salta primeiro / o que importa:** Salta: cabeçalho de 246px com selos decorativos / importa: criar base e ver a lista de bases

| Impacto | Tipo      | Largura | Problema                                                                                                                                                                      | Evidência                         | Ajuste sugerido                                                                          |
| :-----: | --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- |
|    A    | Quebra    | 1366    | Os 4 botões do cabeçalho não quebram linha e são cortados pelo card: 'Nova base' (ação principal) fica 284px para fora = invisível, 'Testar Rerank' 142px, OCR 11px.          | `src/pages/KnowledgePage.tsx:156` | flex sem wrap → flex-wrap justify-end, com 'Nova base' primeiro e o resto em menu 'Mais' |
|    A    | Quebra    | 375     | Barra de 5 abas é mais larga que a tela e centralizada: a 1ª aba ('Bases de Conhecimento') some para a esquerda e nem a rolagem alcança (rolagem lateral de 280px na página). | `src/pages/KnowledgePage.tsx:168` | w-full centralizado → overflow-x-auto + justify-start                                    |
|    A    | Quebra    | 375     | Cabeçalho mantém ícone de 80px ao lado do texto: título cortado 29px e descrição 127px.                                                                                       | `src/pages/KnowledgePage.tsx:127` | flex em linha → coluna abaixo de 640px, sem ícone, p-10 → p-5                            |
|    A    | Vazio     | 1366    | Card decorativo 'Fluxo de Ingestão Neural' (5 etapas fixas) começa em y=604 e empurra a lista de bases para fora da 1ª tela.                                                  | `src/pages/KnowledgePage.tsx:213` | remover ou mover para a aba de ajustes; lista logo abaixo das abas                       |
|    M    | Coerência | todas   | 'Vector DB Nominal' é texto verde fixo no código, não medição; no mesmo cabeçalho 'Neural Network' e 'Auto-Scaling Ingestion' também são enfeite em inglês.                   | `src/pages/KnowledgePage.tsx:149` | remover os 3 selos ou ligar ao status real do banco                                      |

### `/knowledge-decay`

**Salta primeiro / o que importa:** Salta: 4 cards e percentual repetido / importa: a lista de itens a revisar

| Impacto | Tipo           | Largura | Problema                                                                                            | Evidência                              | Ajuste sugerido                                                   |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------- |
|    A    | Coerência      | todas   | '% saudável' soma os itens que estão em 'Revisar': dá 100% saudável com itens pendentes de revisão. | `src/pages/KnowledgeDecayPage.tsx:122` | (fresh + review)/total → fresh/total, ou rótulo 'não arquiváveis' |
|    A    | Quebra         | 375     | Linha de datas/score não quebra e a lista corta texto em 157–165px.                                 | `src/pages/KnowledgeDecayPage.tsx:287` | adicionar flex-wrap (gap-x-3 gap-y-1)                             |
|    M    | Proporção      | todas   | Lista presa em caixa de 520px: rolagem dentro da rolagem da página.                                 | `src/pages/KnowledgeDecayPage.tsx:245` | h-[520px] → altura natural com paginação                          |
|    M    | Acessibilidade | todas   | Caixas de seleção das linhas sem nome (13 sem nome na tela).                                        | `src/pages/KnowledgeDecayPage.tsx:264` | aria-label={`Selecionar ${título}`}                               |

### `/knowledge-graph`

**Salta primeiro / o que importa:** Salta: 4 zeros e título que some / importa: o mapa

| Impacto | Tipo   | Largura | Problema                                                                                                                                                       | Evidência                              | Ajuste sugerido                                                                   |
| :-----: | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
|    A    | Quebra | todas   | Fim do título fica invisível ('Knowledge Gra…'): o degradê usa a cor 'primary-glow', que não existe no CSS nem no Tailwind do projeto, e termina transparente. | `src/pages/KnowledgeGraphPage.tsx:88`  | degradê → text-foreground e título 'Grafo de conhecimento'                        |
|    M    | Estado | 1366    | Vazio só informa que não há entidades, sem botão de próximo passo; o aviso se repete em 3 blocos (mapa, entidades, relações) e os 4 indicadores mostram 0.     | `src/pages/KnowledgeGraphPage.tsx:167` | um único vazio com botão 'Criar agente' / 'Criar base'; esconder os demais blocos |
|    B    | Vazio  | 375     | Os 4 indicadores empilham em 1 coluna antes do mapa.                                                                                                           | `src/pages/KnowledgeGraphPage.tsx:127` | grid-cols-1 → grid-cols-2                                                         |

### `/knowledge-management`

**Salta primeiro / o que importa:** Salta: seletor de base no topo / importa: a lista da aba aberta

| Impacto | Tipo      | Largura | Problema                                                                                                                    | Evidência                                   | Ajuste sugerido                                         |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------- |
|    A    | Quebra    | 375     | Abas não quebram nem rolam: página ganha 143px de rolagem lateral.                                                          | `src/pages/KnowledgeManagementPage.tsx:148` | TabsList com overflow-x-auto e w-full justify-start     |
|    M    | Coerência | todas   | Seletor 'Base de conhecimento' fica acima das abas como filtro geral, mas a aba inicial (Help Centers) não usa esse filtro. | `src/pages/KnowledgeManagementPage.tsx:131` | mover o seletor para dentro das abas Artigos e Lacunas  |
|    M    | Estado    | todas   | Vazio 'Nenhum Help Center criado.' não explica para que serve nem oferece o botão de criar ali.                             | `src/pages/KnowledgeManagementPage.tsx:240` | EmptyState com 1 frase + botão 'Criar central de ajuda' |
|    M    | Texto     | todas   | Status do artigo sai cru do banco (draft/published), sem tradução.                                                          | `src/pages/KnowledgeManagementPage.tsx:305` | mapa de rótulos Rascunho/Publicado, igual ao editor     |
|    B    | Texto     | todas   | Mesmo conceito com 2 nomes: aba 'Help Centers' e título 'Centrais de Ajuda Públicas' (:177).                                | `src/pages/KnowledgeManagementPage.tsx:151` | 'Help Centers' → 'Centrais de ajuda'                    |

### `/knowledge-management/article/:id`

**Salta primeiro / o que importa:** Salta: barra de formatação / importa: título e botão Salvar

| Impacto | Tipo       | Largura | Problema                                                                                                     | Evidência                             | Ajuste sugerido                                                                        |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------- |
|    A    | Quebra     | 375     | Barra do topo e abas não quebram: 46px de rolagem lateral e botão Salvar cortado.                            | `src/pages/ArticleEditorPage.tsx:93`  | adicionar flex-wrap gap-2; 'Salvar' fixo no rodapé no celular                          |
|    M    | Hierarquia | todas   | Tela sem nenhum h1, e o título do artigo é um campo sem borda que parece rótulo, não algo editável.          | `src/pages/ArticleEditorPage.tsx:128` | manter borda ao focar/passar o mouse e tamanho 24px efetivo; h1 oculto 'Editar artigo' |
|    M    | Estado     | todas   | 'Artigo não encontrado.' é uma linha solta, sem botão de voltar.                                             | `src/pages/ArticleEditorPage.tsx:89`  | EmptyState com 'Voltar para artigos'                                                   |
|    B    | Texto      | todas   | Selo do topo mostra 'published' cru, embora a própria tela já tenha as opções Rascunho/Publicado (:166-169). | `src/pages/ArticleEditorPage.tsx:100` | usar o mesmo rótulo traduzido                                                          |

### `/lgpd`

**Salta primeiro / o que importa:** Salta: 3 botões 'Consentir' com degradê / importa: o que cada consentimento autoriza

| Impacto | Tipo       | Largura | Problema                                                                                                                           | Evidência                              | Ajuste sugerido                                                           |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------- |
|    A    | Quebra     | 375     | Abas não quebram nem rolam: 231px de rolagem lateral (a maior do grupo depois de métricas e base).                                 | `src/pages/LGPDCompliancePage.tsx:140` | adicionar flex-wrap h-auto, como já é feito em LGPDGovernancePage.tsx:237 |
|    M    | Hierarquia | todas   | Três botões 'Consentir' idênticos com texto de 16px, maior que o nome do consentimento ao lado (:172); nenhuma ação é a principal. | `src/pages/LGPDCompliancePage.tsx:191` | botão com degradê → outline pequeno ou chave liga/desliga por linha       |
|    B    | Vazio      | 1920    | Conteúdo termina em y=604 e deixa ~476px vazios em 1080.                                                                           | `src/pages/LGPDCompliancePage.tsx:133` | juntar consentimentos e direitos do titular na mesma tela em 2 colunas    |

### `/lgpd-governanca`

**Salta primeiro / o que importa:** Salta: tudo colado nas bordas / importa: solicitações com prazo vencido

| Impacto | Tipo           | Largura | Problema                                                                                                                                            | Evidência                              | Ajuste sugerido                                                 |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------- |
|    A    | Quebra         | todas   | Página sem margem nem largura máxima: texto encosta no menu, no cabeçalho e na borda direita; em 1920 as linhas esticam de ponta a ponta (~1660px). | `src/pages/LGPDGovernancePage.tsx:223` | space-y-6 → p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto |
|    A    | Hierarquia     | todas   | Alerta de prazo legal vencido, o dado mais importante, sai em 11px e sem ação.                                                                      | `src/pages/LGPDGovernancePage.tsx:230` | texto 14px + botão 'Ver vencidas' que filtra a lista            |
|    M    | Coerência      | todas   | Cada linha mostra o status 2 vezes, lado a lado: selo e caixa de seleção com o mesmo texto.                                                         | `src/pages/LGPDGovernancePage.tsx:303` | administrador vê só a seleção; demais veem só o selo            |
|    B    | Acessibilidade | todas   | Seletor 'Tipo' tem rótulo visual, mas não ligado ao campo (Label sem htmlFor, select sem id).                                                       | `src/pages/LGPDGovernancePage.tsx:252` | adicionar id + htmlFor                                          |

### `/llm-cost-by-caller`

**Salta primeiro / o que importa:** Salta: título de 48px / importa: quem gasta mais

| Impacto | Tipo      | Largura | Problema                                                                                        | Evidência                               | Ajuste sugerido                                |
| :-----: | --------- | ------- | ----------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------- |
|    M    | Quebra    | todas   | Filtro de período corta o próprio texto ('Últimos 30…') porque tem 128px fixos.                 | `src/pages/LlmCostByCallerPage.tsx:107` | w-32 → w-44                                    |
|    M    | Vazio     | 1366    | Filtro ocupa uma linha inteira só para ele e a 1ª linha da tabela só aparece em y=575 de 768.   | `src/pages/LlmCostByCallerPage.tsx:105` | mover para a prop actions do PageHeader        |
|    M    | Proporção | todas   | Colunas de números alinhadas à esquerda, difícil comparar valores.                              | `src/pages/LlmCostByCallerPage.tsx:175` | text-right tabular-nums em cabeçalho e células |
|    M    | Texto     | todas   | Custo no formato americano com 4 casas ('$5652.4200') ao lado de '1.228' em formato brasileiro. | `src/pages/LlmCostByCallerPage.tsx:139` | Intl pt-BR, 2 casas (4 só quando < US$ 0,01)   |
|    B    | Texto     | todas   | Coluna principal chama 'Caller', sem significado para o dono.                                   | `src/pages/LlmCostByCallerPage.tsx:174` | 'Caller' → 'Origem da chamada'                 |

### `/marketplace-pro`

**Salta primeiro / o que importa:** Salta: botão azul repetido em todo card / importa: nome e preço

| Impacto | Tipo           | Largura | Problema                                                                                                                          | Evidência                                    | Ajuste sugerido                                                     |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------- |
|    M    | Quebra         | 375     | Abas não quebram nem rolam: estouram 55px.                                                                                        | `src/pages/MarketplaceMonetizedPage.tsx:114` | TabsList com overflow-x-auto                                        |
|    M    | Quebra         | extremo | Selo da categoria não encolhe (shrink-0) e vaza 53px do card, com 24px de rolagem lateral.                                        | `src/pages/MarketplaceMonetizedPage.tsx:342` | shrink-0 → max-w-[45%] truncate                                     |
|    M    | Texto          | todas   | Aviso ao usuário traz nome de tabela do banco (skill_marketplace_meta.creator_payout_pct) e 'Stripe Connect na próxima iteração'. | `src/pages/MarketplaceMonetizedPage.tsx:89`  | 'Você recebe 70% de cada venda. Pagamentos ainda em modo de teste.' |
|    M    | Acessibilidade | todas   | Card inteiro é clicável só com mouse (sem foco nem teclado) e ainda repete a ação no botão primário (:366).                       | `src/pages/MarketplaceMonetizedPage.tsx:330` | tirar o clique do card e deixar o botão, ou role=button + tabIndex  |

### `/mcp-servers`

**Salta primeiro / o que importa:** Salta: 'Remover' vermelho em cada linha / importa: status da conexão

| Impacto | Tipo       | Largura | Problema                                                                                                               | Evidência                          | Ajuste sugerido                                              |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------ |
|    A    | Quebra     | 375     | 'Remover' fica por cima do selo de status e do transporte (texto ilegível); nome, selo e transporte não quebram linha. | `src/pages/MCPServersPage.tsx:159` | flex-wrap na linha e 'Remover' como ícone em menu no celular |
|    M    | Hierarquia | todas   | Até 12 'Remover' vermelhos de 16px são o elemento mais forte da lista, acima do nome e do status.                      | `src/pages/MCPServersPage.tsx:169` | ícone cinza com nome acessível; vermelho só na confirmação   |
|    B    | Estado     | todas   | Card de lista vazia não traz o botão de criar servidor (ele fica só no cabeçalho).                                     | `src/pages/MCPServersPage.tsx:146` | incluir 'Novo Servidor' no vazio                             |

### `/memory`

**Salta primeiro / o que importa:** Salta: 6 cards explicativos / importa: buscar e ver memórias

| Impacto | Tipo   | Largura | Problema                                                                                                                                  | Evidência                      | Ajuste sugerido                                                      |
| :-----: | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------- |
|    A    | Quebra | 375     | Campo de busca encolhe até sobrar só o ícone e 'Compactar' vaza 10px do card.                                                             | `src/pages/MemoryPage.tsx:120` | flex → flex-wrap, busca em linha própria (w-full)                    |
|    A    | Vazio  | 1366    | Cards de tipo + formulário de cadastro empurram a 1ª memória para y≈750 de 768.                                                           | `src/pages/MemoryPage.tsx:119` | formulário vira botão 'Nova memória' em janela; busca acima da lista |
|    M    | Texto  | todas   | Texto de bastidor para o usuário: 'MemGPT Engine ativado', 'edge function memory-tools' e, na busca, 'semântica via memory-tools' (:123). | `src/pages/MemoryPage.tsx:98`  | 'Como a memória funciona' + frase simples; busca: 'Buscar memórias'  |
|    B    | Texto  | todas   | Tipos de memória misturam inglês e português: 'Short-term' e 'Team / Shared' ao lado de 'Episódica' e 'Semântica'.                        | `src/pages/MemoryPage.tsx:19`  | 'Curto prazo' e 'Equipe'                                             |

### `/mobile-sdk`

**Salta primeiro / o que importa:** Salta: 4 cards de plataforma / importa: o código para copiar

| Impacto | Tipo      | Largura | Problema                                                                                            | Evidência                         | Ajuste sugerido                    |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------------- |
|    A    | Coerência | todas   | Downloads ('12.4k', '18.7k'…) são números escritos no código e exibidos como métrica real.          | `src/pages/MobileSDKPage.tsx:34`  | remover ou buscar do registro real |
|    A    | Vazio     | 1366    | Card do código estica até a altura da coluna lateral (y=1465): 2 linhas de código e ~1000px vazios. | `src/pages/MobileSDKPage.tsx:154` | adicionar items-start na grade     |
|    M    | Quebra    | 375     | Abas do guia vazam 20px do card.                                                                    | `src/pages/MobileSDKPage.tsx:175` | TabsList com overflow-x-auto       |

### `/monitoring`

**Salta primeiro / o que importa:** Salta: cabeçalho de 190px / importa: erros, latência e custo

| Impacto | Tipo      | Largura | Problema                                                                                                                                    | Evidência                                         | Ajuste sugerido                                                            |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------- |
|    A    | Vazio     | 1366    | Indicadores só começam em y≈730 de 768 (números cortados): antes vêm cabeçalho, saúde, barra só com 'Filtros avançados' e abas em 2 linhas. | `src/pages/MonitoringPage.tsx:250`                | filtros avançados na mesma linha das abas; cabeçalho p-10 → p-6            |
|    A    | Quebra    | 375     | Cabeçalho corta o título ('Observabilida') em 55px, a descrição em 119px e esconde o selo LIVE.                                             | `src/pages/MonitoringPage.tsx:193`                | empilhar abaixo de 640px, sem ícone de 80px                                |
|    M    | Quebra    | 1366    | 8 abas com px-6 não cabem: 'Protocolo GenAI' fica sozinha e centralizada na 2ª linha.                                                       | `src/pages/MonitoringPage.tsx:255`                | agrupar as técnicas (Tracing, Vitals, Middleware, Protocolo) em 'Avançado' |
|    M    | Coerência | todas   | Menu chama a tela de 'Monitoramento' e o título diz 'Observabilidade', que é o endereço de outra tela (/observability).                     | `src/pages/MonitoringPage.tsx:200`                | h1 'Observabilidade' → 'Monitoramento'                                     |
|    B    | Coerência | todas   | Status escrito 2 vezes no mesmo card: 'Sistema: Saudável' e selo 'HEALTHY' em inglês.                                                       | `src/components/shared/SystemHealthBanner.tsx:93` | remover o selo                                                             |

### `/monitoring/metrics`

**Salta primeiro / o que importa:** Salta: gráfico com legenda embolada / importa: custo e taxa de erro

| Impacto | Tipo           | Largura | Problema                                                                                                                                     | Evidência                                    | Ajuste sugerido                                                              |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
|    A    | Quebra         | todas   | Legenda não quebra linha: em 375 vaza até 331px (307px de rolagem lateral); em 1366 cada nome quebra em 3 linhas e invade os cards de baixo. | `src/components/charts/ChartLegend.tsx:5`    | adicionar flex-wrap gap-y-1                                                  |
|    A    | Quebra         | todas   | A caixa do gráfico tem altura fixa igual à do desenho, então a legenda é pintada fora do card.                                               | `src/components/charts/LightBarChart.tsx:98` | height fixo → minHeight, com a altura fixa só no SVG                         |
|    A    | Acessibilidade | todas   | Paleta tem 8 cores e se repete a partir do 9º agente: com 12 agentes, 4 pares têm a mesma cor no gráfico e na legenda.                       | `src/pages/AgentMetricsPage.tsx:73`          | mostrar os 7 maiores + 'Outros'                                              |
|    M    | Estado         | todas   | Dispara 1 aviso flutuante por violação (regra × agente × dia) ao abrir; os avisos cobrem o gráfico.                                          | `src/pages/AgentMetricsPage.tsx:93`          | 1 aviso único: 'N alertas no período — ver' apontando para o bloco de regras |
|    B    | Texto          | todas   | Descrição cita a tabela interna 'agent_daily_metrics' (também nos estados de erro e vazio, :186 e :190).                                     | `src/pages/AgentMetricsPage.tsx:156`         | 'Tokens, custo e latência por agente, dia a dia.'                            |

### `/nlp`

**Salta primeiro / o que importa:** Salta: mancha azul no título / importa: colar texto e analisar

| Impacto | Tipo           | Largura | Problema                                                                                                                               | Evidência                          | Ajuste sugerido                                       |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------- |
|    M    | Quebra         | todas   | Emoji 🧬 no título vira uma mancha azul sem forma, porque o título é pintado com degradê.                                              | `src/pages/NLPPipelinePage.tsx:47` | remover o emoji; título 'Análise de texto'            |
|    M    | Acessibilidade | todas   | Botão de limpar texto é só uma lixeira, sem nome para leitor de tela nem dica.                                                         | `src/pages/NLPPipelinePage.tsx:66` | aria-label e title 'Limpar texto'                     |
|    B    | Vazio          | 1366    | Botão principal 'Analisar texto' termina em y=764 de 768, no limite da tela, enquanto o painel de resultado tem ~290px vazios ao lado. | `src/pages/NLPPipelinePage.tsx:75` | campo min-h-[200px] → 140px e exemplos acima do campo |

### `/observability`

**Salta primeiro / o que importa:** Salta: '2.8M' e 'HEALTHY' / importa: traces reais

| Impacto | Tipo      | Largura | Problema                                                                                           | Evidência                                 | Ajuste sugerido                                                   |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------- |
|    A    | Quebra    | 375     | Título cortado 39px, descrição 151px e página com 207px de rolagem lateral.                        | `src/pages/ObservabilityOTelPage.tsx:84`  | empilhar cabeçalho abaixo de 640px; linhas de trace com flex-wrap |
|    M    | Coerência | todas   | Linhas de trace têm cursor de clique e destaque ao passar o mouse, mas nenhum clique implementado. | `src/pages/ObservabilityOTelPage.tsx:204` | abrir o trace em /traces ou tirar cursor-pointer                  |

### `/observability/chaos`

**Salta primeiro / o que importa:** Salta: 3 números grandes verdes / importa: experimento ativo e botão de parar

| Impacto | Tipo      | Largura | Problema                                                                                                        | Evidência                        | Ajuste sugerido                                                      |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------- |
|    M    | Vazio     | 375     | Cabeçalho + 3 indicadores empilhados ocupam mais de uma tela (812px) antes do formulário.                       | `src/pages/ChaosLabPage.tsx:154` | indicadores em grid-cols-3 compacto; cabeçalho p-10 → p-5            |
|    B    | Proporção | todas   | Histórico preso em caixa de 600px (rolagem dentro da rolagem), com nome cortado em 150px mesmo sobrando espaço. | `src/pages/ChaosLabPage.tsx:251` | altura natural com 'Ver todos'; nome max-w-[150px] → flex-1 truncate |
|    B    | Texto     | todas   | Inglês misturado: 'Alvo (Target)', 'Histórico Live', 'LIVE' e tipo de falha cru (latency, error_500).           | `src/pages/ChaosLabPage.tsx:272` | usar o rótulo já existente em FAULT_TYPES                            |

### `/observability/cost-anomalies`

**Salta primeiro / o que importa:** Salta: selo azul 'WARNING' / importa: quanto passou do esperado

| Impacto | Tipo           | Largura | Problema                                                                                                                  | Evidência                             | Ajuste sugerido                                              |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------ |
|    A    | Coerência      | todas   | Alerta 'warning' usa selo azul, a cor de ação do sistema, e sai em inglês; o filtro logo acima diz 'Atenção' e 'Crítico'. | `src/pages/CostAnomaliesPage.tsx:126` | selo âmbar 'Atenção' / vermelho 'Crítico' / cinza 'Info'     |
|    A    | Hierarquia     | todas   | A diferença sobre o esperado (o que decide a ação) está em 11px cinza no fim do card, menor que o Z-score.                | `src/pages/CostAnomaliesPage.tsx:147` | destacar '+US$ X (+Y%)' em 20px; Z-score vira detalhe        |
|    M    | Vazio          | 1366    | Cada alerta ocupa ~200px: só 2 inteiros por tela, página com 3025px.                                                      | `src/pages/CostAnomaliesPage.tsx:99`  | card → linha de tabela com valor, esperado, diferença e ação |
|    M    | Acessibilidade | todas   | Alerta tratado recebe opacidade 60% no card inteiro: contraste do selo cai para 1,92:1.                                   | `src/pages/CostAnomaliesPage.tsx:112` | tirar opacidade; usar selo 'Tratado'                         |
|    M    | Texto          | todas   | Botão da ação principal em inglês: 'Acknowledge'.                                                                         | `src/pages/CostAnomaliesPage.tsx:154` | 'Acknowledge' → 'Marcar como tratado'                        |

### `/observability/dr-drills`

**Salta primeiro / o que importa:** Salta: título que some / importa: testes que falharam

| Impacto | Tipo      | Largura | Problema                                                                                               | Evidência                        | Ajuste sugerido                                                         |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------------------ | -------------------------------- | ----------------------------------------------------------------------- |
|    A    | Quebra    | todas   | Fim do título fica invisível ('DR Dril…'): o degradê usa a cor 'primary-glow', inexistente no projeto. | `src/pages/DRDrillsPage.tsx:184` | text-foreground e título 'Testes de recuperação'                        |
|    M    | Quebra    | 375     | Cabeçalho não quebra: título e descrição ficam espremidos ao lado do botão 'Agendar Drill'.            | `src/pages/DRDrillsPage.tsx:180` | flex-col sm:flex-row                                                    |
|    M    | Vazio     | 1366    | Cada teste ocupa ~230px e só 2 cabem na tela; página com 3208px.                                       | `src/pages/DRDrillsPage.tsx:304` | RTO e RPO numa linha compacta sem barra                                 |
|    M    | Proporção | todas   | Barra de progresso é azul em qualquer caso; passar da meta só aparece num símbolo de 11px no canto.    | `src/pages/DRDrillsPage.tsx:312` | colorir a barra pelo mesmo estado do símbolo e escrever 'acima da meta' |
|    B    | Texto     | todas   | Escopo sai cru do banco (workspace, table, full); a janela de criação já tem 'Tabelas específicas'.    | `src/pages/DRDrillsPage.tsx:281` | reaproveitar os rótulos do formulário                                   |

### `/observability/game-days`

**Salta primeiro / o que importa:** Salta: rótulos dos cards maiores que o número / importa: simulação em andamento

| Impacto | Tipo   | Largura | Problema                                                                                                    | Evidência                        | Ajuste sugerido                         |
| :-----: | ------ | ------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------- |
|    A    | Quebra | 375     | Botões 'Acompanhar / Concluir / Abortar' não quebram linha: 'Abortar' vaza 124px (87px de rolagem lateral). | `src/pages/GameDaysPage.tsx:247` | flex gap-2 → flex-wrap                  |
|    M    | Vazio  | todas   | 'Novo Game Day' ocupa uma linha só para ele, abaixo dos indicadores.                                        | `src/pages/GameDaysPage.tsx:200` | mover para a prop actions do PageHeader |

### `/observability/game-days/:id/live`

**Salta primeiro / o que importa:** Salta: nome da simulação / importa: tempo decorrido e registrar evento

| Impacto | Tipo           | Largura | Problema                                                                                      | Evidência                           | Ajuste sugerido                                             |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------- |
|    A    | Estado         | todas   | Simulação inexistente ou erro de carga deixa 'Carregando...' para sempre, sem voltar.         | `src/pages/GameDayLivePage.tsx:168` | estado de erro com 'Tentar de novo' e 'Voltar para a lista' |
|    M    | Texto          | todas   | Status sai cru do banco ('completed'); a lista mostra 'Concluído'.                            | `src/pages/GameDayLivePage.tsx:189` | usar o mesmo mapa de rótulos da lista                       |
|    M    | Coerência      | todas   | Cenário em inglês ('Provider Outage') aqui e em português na lista ('Falha de Provedor LLM'). | `src/services/gameDayService.ts:57` | traduzir SCENARIO_LABELS e usar só ele nas 2 telas          |
|    B    | Acessibilidade | todas   | Botão de enviar nota é só um ícone, sem nome.                                                 | `src/pages/GameDayLivePage.tsx:297` | aria-label 'Adicionar nota' ou texto 'Adicionar'            |

### `/observability/oncall`

**Salta primeiro / o que importa:** Salta: página colada nas bordas / importa: quem atende agora

| Impacto | Tipo           | Largura | Problema                                                                                                                     | Evidência                      | Ajuste sugerido                                         |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------- |
|    A    | Quebra         | todas   | Página sem margem nem largura máxima: título encosta no cabeçalho e no menu, e o botão 'Adicionar plantão' na borda direita. | `src/pages/OncallPage.tsx:82`  | adicionar p-6 sm:p-8 lg:p-10 max-w-[1400px] mx-auto     |
|    A    | Quebra         | 375     | Linha 'Quem está on-call' não quebra: nome em 3 linhas e 'até 23/12 às 09:29' em 4 linhas.                                   | `src/pages/OncallPage.tsx:117` | empilhar abaixo de 640px: nome, depois e-mail e horário |
|    M    | Proporção      | 1366    | Horário de término fica a ~585px do e-mail da pessoa, difícil ligar um ao outro (pior em 1920).                              | `src/pages/OncallPage.tsx:123` | colocar o horário logo após o nome                      |
|    M    | Acessibilidade | todas   | Lixeiras das 12 linhas sem nome para leitor de tela.                                                                         | `src/pages/OncallPage.tsx:148` | aria-label={`Remover plantão de ${nome}`}               |

### `/observability/playbooks`

**Salta primeiro / o que importa:** Salta: selos de 16px / importa: nome, ligado/desligado, disparar

| Impacto | Tipo           | Largura | Problema                                                                                                | Evidência                                 | Ajuste sugerido                                                |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------- |
|    A    | Quebra         | 375     | Coluna do texto encolhe para ~60px: descrição com uma palavra por linha (10 linhas) ao lado dos botões. | `src/pages/IncidentPlaybooksPage.tsx:342` | flex-1 min-w-0 → basis-full sm:basis-0 para os botões descerem |
|    A    | Quebra         | 375     | Nome e 3 selos não quebram linha: 'execuções' vaza 67px (54px de rolagem lateral).                      | `src/pages/IncidentPlaybooksPage.tsx:343` | adicionar flex-wrap                                            |
|    A    | Acessibilidade | todas   | Chave liga/desliga e lixeira sem nome: 24 controles anônimos na tela.                                   | `src/pages/IncidentPlaybooksPage.tsx:365` | aria-label com o nome do playbook nos dois                     |
|    B    | Texto          | todas   | Status da execução no Histórico sai cru do banco (succeeded, failed).                                   | `src/pages/IncidentPlaybooksPage.tsx:412` | 'Concluída' / 'Falhou'                                         |

### `/observability/postmortems`

**Salta primeiro / o que importa:** Salta: rótulos maiores que os números / importa: ações pendentes

| Impacto | Tipo   | Largura | Problema                                                                      | Evidência                           | Ajuste sugerido                                                     |
| :-----: | ------ | ------- | ----------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------- |
|    M    | Vazio  | todas   | 'Novo Post-Mortem' ocupa uma linha só para ele, abaixo dos indicadores.       | `src/pages/PostmortemsPage.tsx:217` | mover para a prop actions do PageHeader                             |
|    B    | Texto  | todas   | Descrição mistura idiomas: 'timeline, root cause e action items rastreáveis'. | `src/pages/PostmortemsPage.tsx:179` | 'Registro de incidentes: linha do tempo, causa e ações de correção' |
|    B    | Estado | todas   | Vazio é só texto, sem botão de criar no próprio bloco.                        | `src/pages/PostmortemsPage.tsx:233` | EmptyState com 'Novo post-mortem'                                   |

### `/observability/postmortems/:id`

**Salta primeiro / o que importa:** Salta: aviso amarelo e selos / importa: título do incidente e o que falta

| Impacto | Tipo       | Largura | Problema                                                                                             | Evidência                                | Ajuste sugerido                                        |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
|    A    | Quebra     | 375     | Página sem margem: cards encostam nas duas bordas e o título encosta no cabeçalho (y=64).            | `src/pages/PostmortemEditorPage.tsx:194` | space-y-5 → p-6 sm:p-8 lg:p-10 space-y-5               |
|    A    | Quebra     | 375     | Ações em grade fixa de 12 colunas: status vaza 4–28px e a descrição fica ilegível.                   | `src/pages/PostmortemEditorPage.tsx:379` | empilhar abaixo de 768px (grid-cols-1 md:grid-cols-12) |
|    M    | Hierarquia | todas   | Tela sem h1 e o título do incidente é um campo sem borda, menor que os selos logo abaixo no celular. | `src/pages/PostmortemEditorPage.tsx:201` | título 24px com borda ao focar e aria-label 'Título'   |

### `/observability/slo`

**Salta primeiro / o que importa:** Salta: rótulos e selo 'Saudável' maiores que o dado / importa: metas estouradas

| Impacto | Tipo           | Largura | Problema                                                                                                     | Evidência                         | Ajuste sugerido                                           |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------- | --------------------------------------------------------- |
|    A    | Quebra         | 375     | Cabeçalho fica em 2 colunas: título espremido em ~150px encosta nos 7 controles.                             | `src/pages/SLODashboard.tsx:766`  | flex-col lg:flex-row                                      |
|    A    | Coerência      | todas   | Rodapé mostra ao usuário uma linha de depuração: 'debounce telemetry · requests · dropped (token)'.          | `src/pages/SLODashboard.tsx:2728` | remover da tela (deixar só no console de desenvolvimento) |
|    M    | Hierarquia     | 1366    | Tabela 'agentes com pior performance', a parte acionável, só começa em y=1836.                               | `src/pages/SLODashboard.tsx:2641` | subir para logo abaixo dos 4 indicadores                  |
|    M    | Acessibilidade | todas   | Linha da tabela filtra a página ao clicar, mas só com mouse (sem foco nem teclado).                          | `src/pages/SLODashboard.tsx:2671` | nome do agente vira botão                                 |
|    B    | Texto          | todas   | Título e subtítulo em inglês: 'SLO Dashboard', 'Service Level Objectives', 'Error Budget Consumido' (:1102). | `src/pages/SLODashboard.tsx:769`  | 'Metas de serviço' e 'Margem de erro usada'               |

### `/observability/synthetic`

**Salta primeiro / o que importa:** Salta: selo vermelho de falhas / importa: o que está fora do ar

| Impacto | Tipo           | Largura | Problema                                                                                                   | Evidência                                   | Ajuste sugerido                                                      |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------- |
|    A    | Acessibilidade | todas   | Chave liga/desliga e lixeira de cada card sem nome: 24 controles anônimos.                                 | `src/pages/SyntheticMonitoringPage.tsx:107` | aria-label com o nome da verificação (chave e lixeira :130)          |
|    M    | Proporção      | 1366    | Selos de configuração (alvo, intervalo, limite) ocupam até 3 linhas de 16px e pesam mais que uptime e P95. | `src/pages/SyntheticMonitoringPage.tsx:98`  | 1 linha de texto 12px: 'llm-gateway · a cada 5 min · limite 3000 ms' |
|    M    | Coerência      | todas   | Cards não são ordenados por problema: verificação com falhas seguidas fica misturada às saudáveis.         | `src/pages/SyntheticMonitoringPage.tsx:239` | ordenar por falhas seguidas (maior primeiro) e desligadas no fim     |
|    B    | Coerência      | 1920    | Página sem largura máxima e com margem diferente das telas irmãs (p-6 contra p-10 + 1400px).               | `src/pages/SyntheticMonitoringPage.tsx:178` | usar o mesmo contêiner padrão                                        |
|    B    | Texto          | todas   | Título e termos em inglês: 'Synthetic Monitoring', 'Novo check', 'Runs', 'Target'.                         | `src/pages/SyntheticMonitoringPage.tsx:180` | 'Monitoramento automático', 'Nova verificação', 'Execuções'          |

### `/openclaw`

**Salta primeiro / o que importa:** salta o título e 6 abas / importa saber se o runtime está no ar e o que fazer se não estiver

| Impacto | Tipo   | Largura | Problema                                                                                                                      | Evidência                              | Ajuste sugerido                                                            |
| :-----: | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------- |
|    A    | Quebra | 375     | as 6 abas em linha única criam 273px de rolagem horizontal na página                                                          | `src/pages/OpenclawDeployPage.tsx:145` | TabsList sem quebra → w-full overflow-x-auto (rolagem só na barra de abas) |
|    M    | Estado | todas   | sem runtime, o cartão mostra só "unknown / — / —" e o conteúdo acaba em y=476 (768 e 1080 de altura), sem dizer como conectar | `src/pages/OpenclawDeployPage.tsx:186` | status cru → "Runtime não conectado" + próximo passo                       |
|    B    | Texto  | todas   | abas em inglês (Agents, Skills, Deploy) ao lado de "Visão Geral" e "Atualizar"                                                | `src/pages/OpenclawDeployPage.tsx:150` | Agents/Skills/Deploy → Agentes/Habilidades/Publicar                        |

### `/openclaw/templates`

**Salta primeiro / o que importa:** saltam os cartões e filtros / importa implantar o template escolhido

| Impacto | Tipo           | Largura | Problema                                                                                    | Evidência                                | Ajuste sugerido                                      |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------- |
|    M    | Acessibilidade | todas   | cartão inteiro é clicável só por mouse: Card com onClick sem role, tabIndex ou tecla        | `src/pages/OpenclawTemplatesPage.tsx:99` | Card onClick → botão "Ver detalhes" dentro do cartão |
|    B    | Texto          | todas   | dificuldade é só uma sequência de 1 a 3 emojis de estrela, sem rótulo; lê-se como avaliação | `src/pages/OpenclawTemplatesPage.tsx:38` | ⭐⭐ → "Fácil / Média / Avançada"                    |

### `/oracle`

**Salta primeiro / o que importa:** saltam 3 botões em degradê / importa consultar o conselho

| Impacto | Tipo       | Largura | Problema                                                                                                                                  | Evidência                                             | Ajuste sugerido                                                        |
| :-----: | ---------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- |
|    A    | Quebra     | 1366    | 3 colunas dentro de painel lateral de ~316px: rótulos vazam 53px por cima do checkbox vizinho e a descrição fica com 17px; repete em 1920 | `src/components/oracle/OracleComparisonPanel.tsx:231` | grid md:grid-cols-3 → 1 coluna no painel lateral                       |
|    M    | Hierarquia | todas   | "Deep Research" em degradê só troca para a aba "Pesquisar" já visível e disputa com o botão de convocar e o de benchmark                  | `src/pages/OraclePage.tsx:58`                         | 3 botões primários → 1; remover "Deep Research"                        |
|    M    | Quebra     | 375     | linha de ações não quebra e o cabeçalho tem overflow-hidden: "Compartilhar" fica cortado em 119px                                         | `src/pages/OraclePage.tsx:53`                         | flex → flex flex-wrap                                                  |
|    M    | Vazio      | 1366    | coluna principal acaba em ~690px e a lateral segue até 1788px (1716 em 1920): dois terços da largura vazios por ~1100px                   | `src/pages/OraclePage.tsx:86`                         | benchmark e análises na lateral → abaixo da consulta, em largura total |

### `/orchestration`

**Salta primeiro / o que importa:** salta um bloco vazio de 600px / importa a lista de grafos

| Impacto | Tipo           | Largura | Problema                                                                                                      | Evidência                                  | Ajuste sugerido                                                               |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------- |
|    A    | Quebra         | 375     | grade fixa de 12 colunas também no celular: a lista fica com ~70px e os nomes dos grafos somem                | `src/pages/AgentOrchestrationPage.tsx:178` | grid-cols-12 → grid-cols-1 lg:grid-cols-12 (e col-span só em lg)              |
|    M    | Vazio          | 1366    | sem grafo selecionado, 25% da largura (col-span-3) fica em branco ao lado de um cartão de 600px com uma frase | `src/pages/AgentOrchestrationPage.tsx:286` | coluna direita sempre reservada → só com grafo aberto; abrir o primeiro grafo |
|    M    | Acessibilidade | todas   | excluir grafo é um ícone de 12px invisível até passar o mouse e sem foco de teclado; no toque não há hover    | `src/pages/AgentOrchestrationPage.tsx:204` | svg com onClick → botão com nome, visível                                     |
|    B    | Texto          | todas   | "edges", "LangGraph-style" e "handoffs" na interface em português                                             | `src/pages/AgentOrchestrationPage.tsx:201` | edges → conexões                                                              |

### `/prompts`

**Salta primeiro / o que importa:** salta o banner com "Versioning Nominal" / importa a lista de prompts

| Impacto | Tipo      | Largura | Problema                                                                                  | Evidência                       | Ajuste sugerido                                                |
| :-----: | --------- | ------- | ----------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------- |
|    A    | Quebra    | 375     | 60px de rolagem horizontal; selo e textos do banner cortados de 29 a 42px                 | `src/pages/PromptsPage.tsx:89`  | linha flex fixa → flex-col sm:flex-row e selo abaixo do título |
|    M    | Proporção | 1366    | banner com p-10 e ícone de 80px empurra o primeiro cartão para y=417 de 768 (54% da tela) | `src/pages/PromptsPage.tsx:85`  | banner → PageHeader padrão compacto                            |
|    M    | Texto     | todas   | abas "Prompt Library / Unit Testing / Prompt Optimizer" e "Last Neural Commit" em inglês  | `src/pages/PromptsPage.tsx:140` | Biblioteca / Testes / Otimizador / Última alteração            |

### `/prompts/:id`

**Salta primeiro / o que importa:** salta um bloco azul no título / importa editar e salvar uma versão

| Impacto | Tipo      | Largura | Problema                                                                                                         | Evidência                            | Ajuste sugerido                                        |
| :-----: | --------- | ------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------ |
|    A    | Quebra    | 375     | 4 abas com px-6 em linha única geram 176px de rolagem horizontal                                                 | `src/pages/PromptEditorPage.tsx:224` | overflow-x-auto só na barra e px-3 no celular          |
|    M    | Quebra    | todas   | emoji do agente dentro do título em degradê transparente vira bloco azul sólido de ~55×48px                      | `src/pages/PromptEditorPage.tsx:185` | emoji no title → fora do texto em degradê              |
|    M    | Proporção | 1366    | editor com altura mínima de 500px joga o resumo da alteração para fora da tela, longe do botão de salvar no topo | `src/pages/PromptEditorPage.tsx:275` | min-h 500px → altura pela tela, resumo junto do salvar |

### `/prompts/experiments`

**Salta primeiro / o que importa:** salta a lista de testes A/B / importa qual variante vence

| Impacto | Tipo           | Largura | Problema                                                                             | Evidência                                 | Ajuste sugerido                                   |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------- |
|    A    | Quebra         | 375     | ações com shrink-0 na mesma linha do título: 97px de rolagem e botões fora do cartão | `src/pages/PromptExperimentsPage.tsx:185` | flex fixo → flex-wrap com ações na linha de baixo |
|    M    | Acessibilidade | todas   | 21 botões só com ícone sem nome (iniciar/pausar e excluir)                           | `src/pages/PromptExperimentsPage.tsx:200` | aria-label "Excluir experimento" etc.             |
|    B    | Texto          | todas   | métrica de sucesso exibida como código interno do banco (success_metric)             | `src/pages/PromptExperimentsPage.tsx:208` | código → rótulo em português                      |

### `/rbac/permissions`

**Salta primeiro / o que importa:** salta o código técnico em azul / importa o nome da permissão

| Impacto | Tipo       | Largura | Problema                                                                              | Evidência                           | Ajuste sugerido                              |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------- |
|    M    | Hierarquia | todas   | a chave técnica em azul vem antes e com mais destaque que o nome legível da permissão | `src/pages/PermissionsPage.tsx:98`  | chave → nome primeiro, chave em cinza abaixo |
|    B    | Texto      | todas   | selo de categoria mostra o valor cru em inglês do banco (read, write, execute)        | `src/pages/PermissionsPage.tsx:110` | read/write → Leitura/Escrita                 |

### `/rbac/roles`

**Salta primeiro / o que importa:** saltam os cartões de função / importa ver o que cada função pode

| Impacto | Tipo           | Largura | Problema                                                                                         | Evidência                     | Ajuste sugerido                            |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------ | ----------------------------- | ------------------------------------------ |
|    M    | Proporção      | todas   | barra de progresso encosta no botão "Ver permissões" (0px): o Link é inline e ignora o space-y-4 | `src/pages/RolesPage.tsx:102` | <Link> inline → className="block"          |
|    B    | Estado         | todas   | lista vazia não tem mensagem: a grade renderiza nada abaixo da dica                              | `src/pages/RolesPage.tsx:67`  | "Nenhuma função cadastrada" com orientação |
|    B    | Coerência      | todas   | descrição promete "Defina o que cada tipo de usuário pode fazer", mas a tela é só de leitura     | `src/pages/RolesPage.tsx:54`  | Defina → Veja o que cada função pode fazer |
|    B    | Acessibilidade | todas   | botão dentro de link: dois elementos focáveis para a mesma ação em cada cartão                   | `src/pages/RolesPage.tsx:103` | Link>Button → Button asChild com Link      |

### `/rbac/roles/:roleKey`

**Salta primeiro / o que importa:** salta o nome da função / importa a lista de permissões

| Impacto | Tipo      | Largura | Problema                                                                                   | Evidência                              | Ajuste sugerido                               |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------------------ | -------------------------------------- | --------------------------------------------- |
|    B    | Coerência | todas   | link "Voltar" feito à mão acima do cabeçalho, em vez do backTo que o PageHeader já oferece | `src/pages/RolePermissionsPage.tsx:89` | Link avulso → PageHeader backTo="/rbac/roles" |

### `/replay`

**Salta primeiro / o que importa:** salta um painel vazio de 580px / importa escolher a execução

| Impacto | Tipo           | Largura | Problema                                                                                 | Evidência                                       | Ajuste sugerido                                                    |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
|    A    | Hierarquia     | todas   | execuções identificadas só por 14 caracteres de UUID; não dá para reconhecer qual é qual | `src/pages/ReplayForkPage.tsx:308`              | UUID → agente + data/hora, UUID secundário                         |
|    M    | Vazio          | 1366    | coluna central mostra bloco de 580px com uma única frase até escolher uma execução       | `src/pages/ReplayForkPage.tsx:387`              | vazio → abrir a execução mais recente                              |
|    M    | Proporção      | 1366    | laterais fixas somam 600px e deixam ~398px para o painel principal                       | `src/pages/ReplayForkPage.tsx:262`              | 280/1fr/320 → 240/1fr e bifurcações abaixo até xl                  |
|    M    | Acessibilidade | todas   | 12 botões de excluir bifurcação só com ícone, sem nome                                   | `src/components/replay/ForkHistoryPanel.tsx:76` | aria-label "Excluir bifurcação"                                    |
|    B    | Texto          | todas   | descrição mistura "Time-travel debugging", "replay", "fork" e "step"                     | `src/pages/ReplayForkPage.tsx:242`              | "Reveja uma execução passo a passo e teste um caminho alternativo" |

### `/reset-password`

**Salta primeiro / o que importa:** salta "Link inválido" / importa conseguir um link novo

| Impacto | Tipo   | Largura | Problema                                                                                    | Evidência                             | Ajuste sugerido                                            |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------- |
|    M    | Estado | todas   | com link expirado, a única saída é "Voltar para o login"; não há como pedir novo link daqui | `src/pages/ResetPasswordPage.tsx:157` | botão principal "Pedir novo link" + voltar como secundário |

### `/residency`

**Salta primeiro / o que importa:** saltam as regiões com selos / importa saber onde os dados estão de verdade

| Impacto | Tipo      | Largura | Problema                                                                       | Evidência                            | Ajuste sugerido                 |
| :-----: | --------- | ------- | ------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------- |
|    M    | Coerência | todas   | cartão "Região primária" é fixo e não acompanha a região escolhida logo abaixo | `src/pages/DataResidencyPage.tsx:40` | texto fixo → região selecionada |
|    M    | Quebra    | 375     | selos da região não quebram: vazam 19 a 56px e criam 7px de rolagem            | `src/pages/DataResidencyPage.tsx:67` | flex-wrap justify-end           |
|    B    | Texto     | todas   | título em inglês "Data Residency & Multi-Tenant"                               | `src/pages/DataResidencyPage.tsx:35` | "Localização dos dados"         |

### `/routing`

**Salta primeiro / o que importa:** saltam "Pausar todas" em vermelho cortado / importa a tabela de rotas

| Impacto | Tipo      | Largura | Problema                                                                                      | Evidência                             | Ajuste sugerido                                               |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------- |
|    A    | Quebra    | todas   | página sem margem interna: título e cartões colados no menu, no topo e na borda direita (0px) | `src/pages/RoutingConfigPage.tsx:122` | space-y-6 → p-6 sm:p-8 lg:p-10 max-w-[1400px] mx-auto         |
|    A    | Quebra    | 1366    | "Pausar todas" vaza 24px para fora do cartão, invade o vizinho e cria 36px de rolagem         | `src/pages/RoutingConfigPage.tsx:216` | 2 botões lado a lado em 4 colunas → menu ou botões empilhados |
|    A    | Proporção | 1366    | tabela de rotas só começa em y=1227 (2ª tela), abaixo do monitor de eventos                   | `src/pages/RoutingConfigPage.tsx:226` | monitor antes → tabela primeiro, monitor em aba               |
|    A    | Estado    | todas   | "Pausar todas" desativa todas as rotas do canal num clique, sem confirmação                   | `src/pages/RoutingConfigPage.tsx:214` | confirmar com o nº de rotas afetadas                          |
|    B    | Texto     | todas   | subtítulo em português com palavra em inglês: "todas as rotas across Bitrix24"                | `src/i18n/translations.ts:372`        | across → do                                                   |

### `/schema-dictionary`

**Salta primeiro / o que importa:** salta o título sem acento / importa a busca por tabela

| Impacto | Tipo  | Largura | Problema                                                                            | Evidência                                | Ajuste sugerido                                   |
| :-----: | ----- | ------- | ----------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------- |
|    M    | Texto | todas   | tela inteira sem acentos: "Dicionario", "catalogo", "descricao", "Nao foi possivel" | `src/pages/SchemaDictionaryPage.tsx:139` | Dicionário, catálogo, descrição, Não foi possível |

### `/search`

**Salta primeiro / o que importa:** salta o botão Buscar / importa o campo de busca

| Impacto | Tipo   | Largura | Problema                                                                                                                 | Evidência                      | Ajuste sugerido                                  |
| :-----: | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ------------------------------------------------ |
|    A    | Quebra | 375     | campo e 2 botões na mesma linha: o campo encolhe até caber só a lupa, "Buscar por imagem" vaza 51px e há 44px de rolagem | `src/pages/SearchPage.tsx:66`  | flex → flex-col sm:flex-row                      |
|    M    | Estado | todas   | busca sem resultado mostra o mesmo texto de antes de buscar ("Nenhum resultado ainda. Faça uma busca acima.")            | `src/pages/SearchPage.tsx:126` | após buscar: "Nada encontrado para X" + sugestão |
|    B    | Texto  | todas   | termos técnicos na tela: "cache hit" e o valor cru de matched_via (linha 145)                                            | `src/pages/SearchPage.tsx:109` | remover ou "resultado salvo"                     |

### `/security`

**Salta primeiro / o que importa:** salta "Postura Segura" em verde / importa a nota real de segurança

| Impacto | Tipo      | Largura | Problema                                                                           | Evidência                        | Ajuste sugerido                         |
| :-----: | --------- | ------- | ---------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------- |
|    A    | Quebra    | 375     | título e selo na mesma linha: 56px de rolagem e "Grade Industrial" cortado em 58px | `src/pages/SecurityPage.tsx:207` | flex-wrap e remover o selo              |
|    M    | Proporção | 1366    | banner com p-10 joga o primeiro cartão para y=376 de 768; página total de 3454px   | `src/pages/SecurityPage.tsx:198` | banner → PageHeader padrão              |
|    M    | Proporção | 375     | 7 abas com px-6 quebram em ~6 linhas antes do conteúdo (2 linhas em 1366)          | `src/pages/SecurityPage.tsx:228` | flex-wrap → rolagem horizontal na barra |
|    B    | Coerência | todas   | o mesmo registro de auditoria aparece em duas abas (linhas 274 e 283)              | `src/pages/SecurityPage.tsx:274` | duplicado → só na aba de auditoria      |

### `/security/assets`

**Salta primeiro / o que importa:** saltam os selos / importa garantia e auditoria vencendo

| Impacto | Tipo           | Largura | Problema                                                                                                                  | Evidência                              | Ajuste sugerido                                           |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------- |
|    M    | Texto          | todas   | classificação, ambiente (598) e status (602) aparecem em inglês cru na tabela, enquanto os filtros estão em português     | `src/pages/AssetInventoryPage.tsx:594` | {a.classification} → mapa de rótulos já usado nos filtros |
|    M    | Coerência      | todas   | garantia sai no formato cru do banco, ao lado de auditoria em dd/mm/aaaa                                                  | `src/pages/AssetInventoryPage.tsx:618` | valor cru → toLocaleDateString(pt-BR)                     |
|    M    | Acessibilidade | todas   | linha abre o detalhe só por clique de mouse, sem foco nem tecla                                                           | `src/pages/AssetInventoryPage.tsx:587` | nome do ativo como botão                                  |
|    B    | Estado         | todas   | vazio diz só "Nenhum ativo encontrado", igual para inventário vazio ou filtro sem resultado (o filtro já abre em "Ativo") | `src/pages/AssetInventoryPage.tsx:566` | separar os casos: "Cadastrar ativo" ou "Limpar filtros"   |

### `/security/bcp`

**Salta primeiro / o que importa:** saltam 5 indicadores / importa quais sistemas têm teste vencido

| Impacto | Tipo           | Largura | Problema                                                                            | Evidência                   | Ajuste sugerido                             |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------- |
|    M    | Coerência      | todas   | cabeçalho próprio com título de 30px, fora do PageHeader usado nas telas vizinhas   | `src/pages/BCPPage.tsx:293` | h1 avulso → PageHeader                      |
|    M    | Estado         | todas   | filtro sem resultado mostra "Nenhum sistema cadastrado", mesmo havendo sistemas     | `src/pages/BCPPage.tsx:530` | "Nenhum sistema com esses filtros" + limpar |
|    M    | Acessibilidade | todas   | linha clicável só por mouse, sem foco nem tecla                                     | `src/pages/BCPPage.tsx:555` | nome do sistema como botão                  |
|    B    | Texto          | todas   | teste vencido há menos de 12h aparece como "Vencido há 0d" (arredondamento de dias) | `src/pages/BCPPage.tsx:589` | 0d → "Vence hoje" / "Venceu hoje"           |

### `/security/bcp-tests`

**Salta primeiro / o que importa:** saltam os rótulos dos indicadores / importa o histórico de testes

| Impacto | Tipo       | Largura | Problema                                                                                                 | Evidência                           | Ajuste sugerido                                   |
| :-----: | ---------- | ------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------- |
|    M    | Estado     | todas   | carga sem tratamento de erro: se a consulta falha, "Carregando…" fica para sempre                        | `src/pages/BCPTestRunsPage.tsx:81`  | try/catch/finally com mensagem e "Tentar de novo" |
|    M    | Hierarquia | todas   | ação principal "Registrar Teste" fica numa linha só dela entre indicadores e histórico, não no cabeçalho | `src/pages/BCPTestRunsPage.tsx:190` | actions do PageHeader                             |
|    B    | Quebra     | 375     | rótulo "Gaps Identificados" vaza 15px do cartão                                                          | `src/pages/BCPTestRunsPage.tsx:182` | "Lacunas"                                         |

### `/security/changes`

**Salta primeiro / o que importa:** saltam os indicadores / importa o que aguarda aprovação

| Impacto | Tipo           | Largura | Problema                                                                                 | Evidência                                     | Ajuste sugerido           |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------- |
|    M    | Texto          | todas   | risco aparece cru em inglês (low, medium, high, critical) ao lado de status em português | `src/pages/ChangeManagementPage.tsx:587`      | Baixo/Médio/Alto/Crítico  |
|    M    | Coerência      | todas   | cabeçalho próprio com título de 30px, fora do PageHeader das telas vizinhas              | `src/pages/ChangeManagementPage.tsx:291`      | h1 avulso → PageHeader    |
|    M    | Acessibilidade | todas   | linha abre o detalhe só por mouse, sem foco nem tecla                                    | `src/pages/ChangeManagementPage.tsx:576`      | título como botão         |
|    B    | Texto          | todas   | tipo "Standard / Normal / Emergency" em inglês                                           | `src/services/changeManagementService.ts:254` | Padrão/Normal/Emergencial |
|    B    | Estado         | todas   | filtro sem resultado mostra "Nenhuma mudança registrada", sem limpar filtro nem criar    | `src/pages/ChangeManagementPage.tsx:555`      | separar vazio de filtro   |

### `/security/chaos-experiments`

**Salta primeiro / o que importa:** salta o tipo de falha em azul / importa o aviso de que afeta produção

| Impacto | Tipo           | Largura | Problema                                                                                                 | Evidência                                | Ajuste sugerido                             |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------- |
|    A    | Hierarquia     | todas   | aviso de falha real em produção sai sem cor: usa nexus-warning, cor que não existe em tailwind.config.ts | `src/pages/ChaosExperimentsPage.tsx:161` | nexus-warning → nexus-amber                 |
|    M    | Acessibilidade | todas   | 12 botões de excluir só com ícone, sem nome                                                              | `src/pages/ChaosExperimentsPage.tsx:253` | aria-label "Excluir experimento"            |
|    M    | Estado         | todas   | carga sem tratamento de erro: se a consulta falha, "Carregando…" fica para sempre                        | `src/pages/ChaosExperimentsPage.tsx:73`  | try/catch/finally com mensagem              |
|    B    | Hierarquia     | todas   | selo azul cheio do tipo de falha chama mais que o nome e o estado ativo/expirado                         | `src/pages/ChaosExperimentsPage.tsx:226` | Badge padrão → outline; cor só para "ativo" |

### `/security/forensic-snapshots`

**Salta primeiro / o que importa:** saltam 3 indicadores / importa a cadeia e se há elo quebrado

| Impacto | Tipo           | Largura | Problema                                                      | Evidência                                 | Ajuste sugerido                               |
| :-----: | -------------- | ------- | ------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------- |
|    M    | Proporção      | 1366    | tabela começa em y=573: só 2 linhas visíveis na primeira tela | `src/pages/ForensicSnapshotsPage.tsx:105` | 3 cartões altos → faixa compacta de uma linha |
|    M    | Acessibilidade | todas   | 12 botões de olho sem nome                                    | `src/pages/ForensicSnapshotsPage.tsx:234` | aria-label "Ver detalhes do passo N"          |
|    B    | Texto          | todas   | colunas "Timestamp" e "Chain hash" em inglês                  | `src/pages/ForensicSnapshotsPage.tsx:207` | Data e hora / Código da cadeia                |

### `/security/ip-whitelist`

**Salta primeiro / o que importa:** saltam 3 indicadores / importa a lista de IPs e quem está ativo

| Impacto | Tipo           | Largura | Problema                                                              | Evidência                           | Ajuste sugerido                      |
| :-----: | -------------- | ------- | --------------------------------------------------------------------- | ----------------------------------- | ------------------------------------ |
|    M    | Acessibilidade | todas   | 24 controles sem nome: chave de ativar e lixeira de cada IP           | `src/pages/IPWhitelistPage.tsx:256` | aria-label com o IP                  |
|    M    | Proporção      | 1366    | cada IP ocupa ~110px em cartão próprio: 12 IPs geram página de 1907px | `src/pages/IPWhitelistPage.tsx:227` | cartões → tabela com linhas de ~48px |
|    B    | Texto          | todas   | título em inglês "IP Whitelist" com o resto em português              | `src/pages/IPWhitelistPage.tsx:132` | "IPs permitidos"                     |

### `/security/ir`

**Salta primeiro / o que importa:** saltam os selos de cada plano / importa qual plano usar e se está vencido

| Impacto | Tipo           | Largura | Problema                                                                                              | Evidência                           | Ajuste sugerido                                      |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------- |
|    M    | Acessibilidade | todas   | cartão abre o plano só por mouse (Card com onClick, sem foco nem tecla)                               | `src/pages/IRPlaybooksPage.tsx:484` | nome do plano como botão                             |
|    M    | Acessibilidade | todas   | 12 lixeiras sem nome; além disso o grupo de ações recebe foco como "botão" sem fazer nada (linha 525) | `src/pages/IRPlaybooksPage.tsx:553` | aria-label e remover role/tabIndex do grupo          |
|    M    | Texto          | todas   | estado cru em inglês ("active v1", "draft v1"), mais "Review vencido" e "Tabletop"                    | `src/pages/IRPlaybooksPage.tsx:505` | Ativo v1 / Rascunho v1 / Revisão vencida / Simulação |
|    M    | Coerência      | todas   | cabeçalho próprio com título de 30px, fora do PageHeader das telas vizinhas                           | `src/pages/IRPlaybooksPage.tsx:346` | h1 avulso → PageHeader                               |

### `/security/pentest-findings`

**Salta primeiro / o que importa:** salta a coluna de ações empilhadas / importa o que venceu

| Impacto | Tipo      | Largura | Problema                                                                                     | Evidência                               | Ajuste sugerido                               |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------- |
|    M    | Proporção | 1366    | 3 ações de texto empilhadas por linha levam a linha a ~117px: 4 achados por tela             | `src/pages/PentestFindingsPage.tsx:227` | 3 botões → 1 ação principal + menu            |
|    M    | Coerência | todas   | prazo estourado de risco aceito aparece em verde ("3d atrasado")                             | `src/pages/PentestFindingsPage.tsx:217` | urgência "done" verde → cinza, sem "atrasado" |
|    M    | Texto     | todas   | "Findings", "Engagement" e "finding" em inglês no título, tabela e vazio                     | `src/pages/PentestFindingsPage.tsx:123` | Achados de pentest / Projeto                  |
|    B    | Quebra    | 1366    | filtro de severidade tem 140px e mostra "Todas...", sem dizer do que é                       | `src/pages/PentestFindingsPage.tsx:147` | w-[140px] → w-[180px]                         |
|    B    | Estado    | todas   | base sem nenhum achado mostra "Nenhum finding com esses filtros", sem apontar onde registrar | `src/pages/PentestFindingsPage.tsx:181` | separar vazio de filtro, link para Pentests   |

### `/security/pentests`

**Salta primeiro / o que importa:** saltam os indicadores / importa o andamento de cada pentest

| Impacto | Tipo           | Largura | Problema                                                                               | Evidência                       | Ajuste sugerido                  |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------- |
|    A    | Quebra         | 375     | título e botão na mesma linha: "Novo engagement" vaza 58px e cria 46px de rolagem      | `src/pages/PentestPage.tsx:287` | flex-col sm:flex-row             |
|    M    | Texto          | todas   | status e tipo crus na tabela (in_progress, white_box), ao lado de seletor em português | `src/pages/PentestPage.tsx:340` | {e.status} → rótulo em português |
|    M    | Acessibilidade | todas   | linha que abre os achados só responde a mouse, e nada indica que é clicável            | `src/pages/PentestPage.tsx:334` | nome como botão "Ver achados"    |

### `/security/performance`

**Salta primeiro / o que importa:** salta a saúde do banco / importam os alertas de consulta lenta

| Impacto | Tipo           | Largura | Problema                                                                             | Evidência                           | Ajuste sugerido                                   |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------- |
|    M    | Proporção      | 1366    | página de 3132px (4 telas): os alertas de consultas lentas ficam depois de 3 cartões | `src/pages/PerformancePage.tsx:94`  | alertas primeiro; saúde e EXPLAIN em abas         |
|    B    | Acessibilidade | todas   | botão de atualizar só com ícone, sem nome (há 2 na tela)                             | `src/pages/PerformancePage.tsx:105` | aria-label "Atualizar alertas"                    |
|    B    | Acessibilidade | todas   | campo de SQL sem rótulo, só texto de exemplo                                         | `src/pages/PerformancePage.tsx:157` | Label "Consulta SQL"                              |
|    B    | Coerência      | todas   | o mesmo cartão de saúde do banco também está em /security (SecurityPage.tsx:250)     | `src/pages/PerformancePage.tsx:87`  | duplicado → manter só aqui, com link em /security |

### `/security/risks`

**Salta primeiro / o que importa:** salta a matriz cinza / importam os riscos críticos

| Impacto | Tipo       | Largura | Problema                                                                                                                                              | Evidência                            | Ajuste sugerido                             |
| :-----: | ---------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------- |
|    A    | Hierarquia | todas   | matriz de risco sem cor nenhuma: usa nexus-danger/warning/success, que não existem em tailwind.config.ts; o fundo de score 25 e de score 1 fica igual | `src/pages/RiskRegisterPage.tsx:86`  | destructive / nexus-amber / nexus-emerald   |
|    M    | Hierarquia | todas   | selos de status e ícones dos indicadores (403) também perdem a cor pelo mesmo motivo                                                                  | `src/pages/RiskRegisterPage.tsx:79`  | cores existentes nexus-*                    |
|    M    | Vazio      | 1366    | matriz ocupa ~510px de ~1030px: metade do cartão vazia                                                                                                | `src/pages/RiskRegisterPage.tsx:250` | matriz + lista dos 5 maiores riscos ao lado |
|    M    | Proporção  | 1366    | tabela de riscos começa em y=997, fora da primeira tela                                                                                               | `src/pages/RiskRegisterPage.tsx:291` | tabela antes ou matriz compacta             |
|    M    | Texto      | todas   | categoria, tratamento (334) e status (336) em inglês cru do banco                                                                                     | `src/pages/RiskRegisterPage.tsx:321` | rótulos em português                        |

### `/security/sbom`

**Salta primeiro / o que importa:** salta: título e botões "Escanear" por linha / importa: quais SBOMs têm vulnerabilidade crítica

| Impacto | Tipo           | Largura | Problema                                                                                                                                                                       | Evidência                    | Ajuste sugerido                                                           |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------- |
|    M    | Quebra         | 1366    | A célula de ações não tem flex nem nowrap: "Escanear" e a lixeira quebram em 2 linhas, a linha sobe para 105px e só 3 SBOMs ficam visíveis em 768px (em 1920 cabem em 1 linha) | `src/pages/SBOMPage.tsx:158` | célula solta → div flex justify-end gap-1 whitespace-nowrap (linha ~56px) |
|    M    | Acessibilidade | todas   | Lixeira só com ícone, sem nome acessível (12 botões sem nome na medição)                                                                                                       | `src/pages/SBOMPage.tsx:162` | sem rótulo → aria-label="Excluir SBOM {nome}"                             |
|    M    | Acessibilidade | todas   | O detalhe só abre por clique na linha: não há botão nem foco de teclado                                                                                                        | `src/pages/SBOMPage.tsx:141` | onClick na linha → nome do SBOM vira botão/link focável                   |
|    B    | Texto          | todas   | Severidade resumida em "C/H/M/L", iniciais do inglês e sem legenda                                                                                                             | `src/pages/SBOMPage.tsx:146` | "C 2 / H 3" → "Crítica 2 / Alta 3" (ou legenda no cabeçalho)              |
|    B    | Estado         | todas   | O vazio manda colar o package.json, mas não traz botão ali                                                                                                                     | `src/pages/SBOMPage.tsx:123` | só texto → texto + botão primário de criar SBOM                           |

### `/security/secrets-rotation`

**Salta primeiro / o que importa:** salta: 5 cartões de contagem / importa: segredos vencidos e qual rotacionar

| Impacto | Tipo      | Largura | Problema                                                                                                       | Evidência                               | Ajuste sugerido                                                        |
| :-----: | --------- | ------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
|    M    | Coerência | todas   | Cabeçalho próprio de 30px em container max-w-7xl; as outras telas de /security usam PageHeader (48px) e 1400px | `src/pages/SecretsRotationPage.tsx:152` | h1 manual → PageHeader padrão                                          |
|    M    | Quebra    | 375     | 5 cartões em 2 colunas deixam 1 cartão órfão e empurram a tabela para ~y 790 de 812                            | `src/pages/SecretsRotationPage.tsx:237` | grade 2 col → faixa rolável compacta ou só vencidos + total no celular |
|    B    | Texto     | todas   | "Overdue" em inglês no cartão entre rótulos em português (repete no filtro, linha 273)                         | `src/pages/SecretsRotationPage.tsx:239` | "Overdue" → "Vencidos"                                                 |
|    B    | Quebra    | 1366    | Filtro de ambiente com 140px fixos corta "Todos ambientes" em "Todos…"                                         | `src/pages/SecretsRotationPage.tsx:261` | w-[140px] → w-[180px] ou largura automática                            |
|    B    | Coerência | todas   | A tabela mostra o valor cru do ambiente (prod/staging/dev) enquanto o filtro o chama por nome em português     | `src/pages/SecretsRotationPage.tsx:317` | {s.environment} → mesmo rótulo do filtro                               |

### `/security/vendors`

**Salta primeiro / o que importa:** salta: 5 cartões e selos pulsando / importa: fornecedores com revisão vencida

| Impacto | Tipo       | Largura | Problema                                                                                                                   | Evidência                       | Ajuste sugerido                                                        |
| :-----: | ---------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------- |
|    M    | Hierarquia | 375     | 5 cartões em 1 coluna ocupam a tela inteira antes de qualquer fornecedor; em 1366 a 1ª linha está em y=537 e só 2 aparecem | `src/pages/VendorsPage.tsx:182` | 1 coluna → grid-cols-2 compacto no celular                             |
|    M    | Estado     | todas   | Com filtro sem resultado a tela diz "Sem fornecedores / Cadastre seu primeiro", como se a base estivesse vazia             | `src/pages/VendorsPage.tsx:261` | texto único → "Nenhum resultado" + limpar filtros quando houver filtro |
|    M    | Hierarquia | todas   | Até 4 selos com animate-pulse na mesma linha (311, 338, 351, 366): nada se destaca                                         | `src/pages/VendorsPage.tsx:311` | 4 selos pulsando → 1 selo estático com o pior estado                   |
|    B    | Texto      | todas   | Criticidade, classificação e status saem crus do banco em inglês, embora a página já tenha os rótulos traduzidos           | `src/pages/VendorsPage.tsx:297` | {v.criticality} → rótulo em português                                  |

### `/security/vulnerabilities`

**Salta primeiro / o que importa:** salta: 4 números de severidade / importa: a crítica aberta mais antiga e a ação

| Impacto | Tipo   | Largura | Problema                                                                                                                | Evidência                               | Ajuste sugerido                                                         |
| :-----: | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------- |
|    A    | Quebra | 1366    | "Reconhecer" e "Corrigida" quebram em 2 linhas: linha de 105px, 1ª em y=514, só 2 achados visíveis em 768px             | `src/pages/VulnerabilitiesPage.tsx:155` | célula solta → flex justify-end gap-1 whitespace-nowrap                 |
|    M    | Texto  | todas   | Título "Findings", "Critical (SLA: 24h)", filtro Critical/High/Medium/Low e status cru em inglês numa tela em português | `src/pages/VulnerabilitiesPage.tsx:100` | "Findings" → "Vulnerabilidades"; severidades e status traduzidos        |
|    M    | Estado | todas   | O vazio culpa "os filtros atuais" mesmo sem filtro e não leva ao SBOM, de onde vêm os achados                           | `src/pages/VulnerabilitiesPage.tsx:129` | texto único → sem filtro: "Escaneie um SBOM" + link para /security/sbom |
|    B    | Quebra | 1366    | O código CVE parte em 2 linhas por falta de nowrap                                                                      | `src/pages/VulnerabilitiesPage.tsx:147` | font-mono → font-mono whitespace-nowrap                                 |
|    B    | Quebra | 1366    | Filtro com 144px corta "Todas severidades"                                                                              | `src/pages/VulnerabilitiesPage.tsx:103` | w-36 → w-48                                                             |

### `/settings`

**Salta primeiro / o que importa:** salta: ícone de 80px, "Control Center" e "Operational" / importa: os campos do workspace

| Impacto | Tipo       | Largura | Problema                                                                                                            | Evidência                        | Ajuste sugerido                                                   |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
|    A    | Quebra     | 375     | Título e selo em linha sem quebra: "Operational" cortado 25px, descrição cortada e ícone espremido de 80 para ~46px | `src/pages/SettingsPage.tsx:154` | flex → flex-wrap com min-w-0; ícone shrink-0 ou oculto no celular |
|    M    | Hierarquia | 1366    | Bloco de abertura com p-10 e ícone de 80px: o 1º cartão útil só começa em y=395 de 768                              | `src/pages/SettingsPage.tsx:145` | bloco decorativo → PageHeader padrão (1º cartão ~y 270)           |
|    M    | Texto      | todas   | A tela de Configurações se chama "Control Center", em inglês                                                        | `src/pages/SettingsPage.tsx:156` | "Control Center" → "Configurações"                                |

### `/settings/budget`

**Salta primeiro / o que importa:** salta: bloco de abertura e ícone de carteira / importa: limite, corte automático e salvar

| Impacto | Tipo           | Largura | Problema                                                                                                   | Evidência                              | Ajuste sugerido                                            |
| :-----: | -------------- | ------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------- |
|    A    | Quebra         | 375     | Bloco de abertura com ~337px; o título parte em 3 linhas ("Budget / & / Limits") e o selo é cortado em 8px | `src/pages/BudgetSettingsPage.tsx:107` | flex sem quebra → flex-wrap + ícone oculto no celular      |
|    M    | Hierarquia     | 1366    | "Salvar orçamento" fica abaixo da dobra; o 1º cartão só começa em y=313                                    | `src/pages/BudgetSettingsPage.tsx:201` | abertura p-10 → PageHeader padrão, ou barra de salvar fixa |
|    M    | Texto          | todas   | Título "Budget & Limits" em inglês com campos em português                                                 | `src/pages/BudgetSettingsPage.tsx:108` | "Orçamento e limites"                                      |
|    M    | Acessibilidade | todas   | O interruptor que bloqueia gastos não tem rótulo ligado (1 controle sem nome)                              | `src/pages/BudgetSettingsPage.tsx:192` | <Switch> → id + Label htmlFor                              |

### `/settings/slack`

**Salta primeiro / o que importa:** salta: assistente de conexão / importa: conectar o Slack antes de criar rotas

| Impacto | Tipo       | Largura | Problema                                                                                           | Evidência                             | Ajuste sugerido                                            |
| :-----: | ---------- | ------- | -------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------- |
|    A    | Quebra     | 375     | A barra de 4 abas passa 99px da tela e faz a página toda rolar na horizontal; "Fontes RAG" some    | `src/pages/SlackSettingsPage.tsx:165` | <TabsList> → envolver em overflow-x-auto com w-max         |
|    M    | Hierarquia | todas   | "Nova rota" e as abas ficam disponíveis mesmo sem o Slack configurado, competindo com o assistente | `src/pages/SlackSettingsPage.tsx:185` | ativo sempre → desabilitado com "Conecte o Slack primeiro" |

### `/share/n`

**Salta primeiro / o que importa:** salta: cartão de erro pequeno no centro de uma tela vazia / importa: saber o que fazer com o link quebrado

| Impacto | Tipo   | Largura | Problema                                                                                           | Evidência                         | Ajuste sugerido                                                             |
| :-----: | ------ | ------- | -------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------- |
|    M    | Estado | todas   | O erro do link é um cartão max-w-md sem marca, sem saída e sem orientação para o visitante externo | `src/pages/PublicNoteView.tsx:55` | só mensagem → marca + "Peça um novo link a quem enviou" + botão para o site |
|    M    | Texto  | todas   | Mensagem técnica ao visitante: "Payload ausente." (e "Snapshot público · read-only" na linha 70)   | `src/pages/PublicNoteView.tsx:58` | "Este link está incompleto." / "Cópia pública · somente leitura"            |

### `/simulation`

**Salta primeiro / o que importa:** salta: botão azul de largura total / importa: escolher agente e entender o que será avaliado

| Impacto | Tipo           | Largura | Problema                                                                                                                                                    | Evidência                               | Ajuste sugerido                                                                 |
| :-----: | -------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------- |
|    A    | Quebra         | todas   | O título some no fim ("Agent Simulation La…"): o gradiente vai para primary-glow, cor que não existe no tailwind.config nem no CSS, e vira transparente     | `src/pages/AgentSimulationPage.tsx:84`  | h1 manual → PageHeader, ou retirar to-primary-glow                              |
|    M    | Proporção      | 1920    | Botão w-full com ~1300px para uma ação de 2 palavras; conteúdo acaba em y=604 de 1080                                                                       | `src/pages/AgentSimulationPage.tsx:147` | w-full → w-full sm:w-auto, formulário com max-w-2xl                             |
|    M    | Acessibilidade | todas   | Os rótulos "Agente alvo", "Cenários" e "Objetivo" não estão ligados aos campos                                                                              | `src/pages/AgentSimulationPage.tsx:108` | <Label> → htmlFor + id                                                          |
|    M    | Vazio          | todas   | Antes de rodar nada mostra o que o resultado traz, e o seletor (até 100) não diz quantas chamadas ao modelo serão feitas; isso só está na descrição do topo | `src/pages/AgentSimulationPage.tsx:128` | só "Cenários: 50" → "50 cenários = 50 chamadas ao modelo" + prévia do resultado |

### `/skills`

**Salta primeiro / o que importa:** salta: painel de recomendações / importa: buscar e instalar uma skill

| Impacto | Tipo       | Largura | Problema                                                                                                | Evidência                                 | Ajuste sugerido                                          |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------- |
|    M    | Hierarquia | 1366    | Aviso e painel de recomendações vêm antes: a busca está em y=558 e os primeiros cartões em y=643 de 768 | `src/pages/SkillsMarketplacePage.tsx:112` | recomendações no topo → depois do catálogo ou recolhidas |
|    B    | Quebra     | 375     | Filtros com 180px e 210px fixos, desalinhados da busca que ocupa a largura toda                         | `src/pages/SkillsMarketplacePage.tsx:128` | w-[180px] → w-full sm:w-[180px]                          |
|    B    | Texto      | todas   | O selo mostra a categoria crua, embora CATEGORIES já tenha o rótulo usado no filtro                     | `src/pages/SkillsMarketplacePage.tsx:210` | {skill.category} → rótulo de CATEGORIES                  |

### `/skills/audit`

**Salta primeiro / o que importa:** salta: período ativo em verde e 5 números coloridos / importa: quais skills dão resultado e quanto custam

| Impacto | Tipo           | Largura | Problema                                                            | Evidência                              | Ajuste sugerido                                    |
| :-----: | -------------- | ------- | ------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------- |
|    A    | Quebra         | 375     | Barra de 4 abas passa 184px da tela; "Impacto por agente" fica fora | `src/pages/SkillbookAuditPage.tsx:377` | <TabsList> → envolver em overflow-x-auto com w-max |
|    M    | Acessibilidade | todas   | Período ativo em branco sobre verde, contraste 2,12:1               | `src/pages/SkillbookAuditPage.tsx:240` | texto branco → texto escuro sobre o verde (≥4,5:1) |
|    B    | Texto          | todas   | O eixo do gráfico mostra a data crua (AAAA-MM-DD), sem formatação   | `src/pages/SkillbookAuditPage.tsx:311` | sem tickFormatter → dd/MM                          |

### `/skills/composer`

**Salta primeiro / o que importa:** salta: 3 erros vermelhos e "Publicar skill" apagado / importa: começar pelo nome

| Impacto | Tipo           | Largura | Problema                                                                                            | Evidência                                 | Ajuste sugerido                                      |
| :-----: | -------------- | ------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- |
|    A    | Estado         | todas   | Formulário abre com 3 erros em vermelho antes de qualquer digitação (nome, slug, descrição)         | `src/pages/SkillComposerPage.tsx:203`     | errors.x → só após tocar no campo ou tentar publicar |
|    M    | Texto          | todas   | O erro do slug sai em inglês ("String must contain at least 3 character(s)"): falta mensagem no min | `src/lib/skillComposer/skillDraft.ts:131` | .min(3) → .min(3, "Mínimo 3 caracteres")             |
|    M    | Acessibilidade | 375     | As 6 abas viram só ícones; o texto fica hidden e o botão perde o nome                               | `src/pages/SkillComposerPage.tsx:179`     | hidden sm:inline → sr-only sm:not-sr-only            |
|    M    | Hierarquia     | todas   | O maior botão do topo (size lg) está desabilitado e não diz o que falta                             | `src/pages/SkillComposerPage.tsx:149`     | lg apagado → tamanho padrão + "Faltam N campos"      |
|    B    | Acessibilidade | todas   | Remover tag é clique num selo, sem teclado nem nome                                                 | `src/pages/SkillComposerPage.tsx:278`     | Badge onClick → botão "Remover {tag}"                |

### `/skills/harvest`

**Salta primeiro / o que importa:** salta: um botão azul por cartão / importa: decidir o que promover

| Impacto | Tipo       | Largura | Problema                                                                                                                   | Evidência                            | Ajuste sugerido                                            |
| :-----: | ---------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------- |
|    A    | Quebra     | 375     | Barra de 6 abas passa 314px da tela: "Histórico", "Curadoria recente" e "Demanda" ficam fora e a página rola na horizontal | `src/pages/SkillHarvestPage.tsx:405` | <TabsList> → envolver em overflow-x-auto com w-max         |
|    M    | Hierarquia | 375     | 3 cartões empilhados e filtros antes da fila: o 1º "Promover" está em y=1139 de 812                                        | `src/pages/SkillHarvestPage.tsx:482` | sm:grid-cols-3 → grid-cols-3 compacto já no celular        |
|    M    | Hierarquia | todas   | "Promover ao registry" é botão primário cheio em todo cartão (12 iguais): nenhuma ação principal                           | `src/pages/SkillHarvestPage.tsx:876` | primário por cartão → outline; primário só na ação em lote |
|    B    | Texto      | todas   | "Promover ao registry" mistura idiomas e não diz o efeito                                                                  | `src/pages/SkillHarvestPage.tsx:882` | "Publicar na biblioteca"                                   |

### `/skills/library`

**Salta primeiro / o que importa:** salta: 7 painéis de diagnóstico / importa: buscar e instalar uma skill

| Impacto | Tipo       | Largura | Problema                                                                                                                  | Evidência                            | Ajuste sugerido                                                        |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------- |
|    A    | Hierarquia | 1366    | O catálogo com busca é o último bloco: começa em y=3537, após 4,6 telas de diagnóstico (página de 4354px)                 | `src/pages/SkillLibraryPage.tsx:117` | painel de instalação no fim → logo após os números; diagnóstico em aba |
|    A    | Quebra     | 375     | A grade final não define grid-cols-1: a coluna cresce com o texto e passa 232px da tela, a página toda rola na horizontal | `src/pages/SkillLibraryPage.tsx:115` | grid gap-6 lg:grid-cols-3 → grid grid-cols-1 gap-6 lg:grid-cols-3      |

### `/smolagent`

**Salta primeiro / o que importa:** salta: chat vazio no meio da página / importa: título, tarefa e Executar

| Impacto | Tipo       | Largura | Problema                                                                                                                             | Evidência                                    | Ajuste sugerido                                                       |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | --------------------------------------------------------------------- |
|    A    | Quebra     | todas   | A página abre já rolada 669px: o chat chama scrollIntoView ao montar, mesmo sem mensagens, e título e formulário ficam acima da tela | `src/components/shared/StreamingChat.tsx:63` | rolar sempre → só com mensagens e apenas dentro da caixa do chat      |
|    M    | Estado     | todas   | Sem ferramentas ou com falha na busca, "Carregando inventário…" pulsa para sempre (o erro só vai ao log)                             | `src/pages/SmolagentPage.tsx:354`            | tools.length===0 → estados carregando / vazio / erro + tentar de novo |
|    M    | Hierarquia | todas   | Dois jeitos de rodar o mesmo agente na tela: formulário com Executar e um chat abaixo                                                | `src/pages/SmolagentPage.tsx:320`            | 2 blocos juntos → abas "Tarefa" e "Chat"                              |
|    B    | Texto      | todas   | "Autonomous Chat", "Tool Inventory" e "Capabilities Registry" em inglês                                                              | `src/pages/SmolagentPage.tsx:311`            | "Chat autônomo", "Ferramentas"                                        |

### `/sso`

**Salta primeiro / o que importa:** salta: botão de largura total "Salvar configuração" / importa: saber que nada é salvo

| Impacto | Tipo   | Largura | Problema                                                                 | Evidência                            | Ajuste sugerido                                    |
| :-----: | ------ | ------- | ------------------------------------------------------------------------ | ------------------------------------ | -------------------------------------------------- |
|    A    | Quebra | 375     | Barra de 3 abas passa 94px da tela; "Domínios verificados" fica fora     | `src/pages/EnterpriseSSOPage.tsx:99` | <TabsList> → envolver em overflow-x-auto com w-max |
|    M    | Texto  | todas   | O aviso mais importante está sem acentos ("Configuracao nao persistida") | `src/pages/EnterpriseSSOPage.tsx:88` | "Configuração não é salva ainda"                   |

### `/super-cerebro/e2ee-simulacao`

**Salta primeiro / o que importa:** salta: formulário com campo sozinho / importa: rodar e ver falhas

| Impacto | Tipo      | Largura | Problema                                                                                            | Evidência                              | Ajuste sugerido                                              |
| :-----: | --------- | ------- | --------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------ |
|    M    | Proporção | 1366    | 4 campos de percentual em grade de 3 colunas: "% Conflict" fica sozinho na 3ª linha, com 2/3 vazios | `src/pages/E2EESimulationPage.tsx:105` | md:grid-cols-3 → percentuais em linha própria md:grid-cols-4 |
|    B    | Vazio     | 1920    | Antes de rodar o conteúdo acaba em y=686 de 1080 e nada indica onde sai o resultado                 | `src/pages/E2EESimulationPage.tsx:176` | nada → cartão "O resultado aparece aqui"                     |
|    B    | Texto     | todas   | Rótulos "% Insert / Update / Keep / Conflict" em inglês                                             | `src/pages/E2EESimulationPage.tsx:137` | "% Inserir / Atualizar / Manter / Conflito"                  |

### `/synthetic-data`

**Salta primeiro / o que importa:** salta: formulário de criação / importa: quais checks estão falhando

| Impacto | Tipo           | Largura | Problema                                                                                          | Evidência                             | Ajuste sugerido                                                                |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
|    M    | Hierarquia     | 1366    | O formulário "Novo check" ocupa o topo e a lista só começa em y=484, sem resumo de quantos falham | `src/pages/SyntheticDataPage.tsx:135` | formulário aberto → botão "Novo check" no cabeçalho; lista com falhas primeiro |
|    M    | Acessibilidade | todas   | Lixeira só com ícone e sem nome (12 na medição)                                                   | `src/pages/SyntheticDataPage.tsx:214` | aria-label="Remover {nome}"                                                    |
|    B    | Estado         | todas   | Vazio diz só "Nenhum check criado ainda", sem ação nem explicação                                 | `src/pages/SyntheticDataPage.tsx:187` | explicação curta + botão "Criar primeiro check"                                |
|    B    | Texto          | todas   | Alvos aparecem como nome técnico ("health", "llm-gateway") na escolha e na lista                  | `src/pages/SyntheticDataPage.tsx:159` | {t} → "Saúde da API", "Gateway de IA", "Executor de workflows"                 |

### `/system-jobs`

**Salta primeiro / o que importa:** salta: aviso de playbook e cartão de partições / importa: quais rotinas falharam

| Impacto | Tipo       | Largura | Problema                                                                                                                                      | Evidência                                          | Ajuste sugerido                                                   |
| :-----: | ---------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
|    A    | Hierarquia | 1366    | Os 5 números de falha vêm depois do aviso e do cartão de partições: y=1253 com 12 partições de teste (a altura varia com o dado, a ordem não) | `src/pages/SystemJobsPage.tsx:263`                 | partições primeiro → números e rotinas primeiro, partições no fim |
|    M    | Quebra     | 375     | Barra de 5 abas passa 68px da tela; "Entidades" fica fora                                                                                     | `src/pages/SystemJobsPage.tsx:294`                 | <TabsList> → envolver em overflow-x-auto com w-max                |
|    M    | Quebra     | 375     | Selo "Runway mínimo: 3 meses" quebra em 3 linhas e vira uma bola de ~83px ao lado do título                                                   | `src/components/system/PartitionHealthCard.tsx:47` | flex-row → flex-wrap; selo whitespace-nowrap                      |
|    B    | Texto      | todas   | "Runway mínimo" em inglês                                                                                                                     | `src/components/system/PartitionHealthCard.tsx:68` | "Folga mínima: 3 meses"                                           |

### `/team`

**Salta primeiro / o que importa:** salta: convites pendentes / importa: membros, papel e remoção

| Impacto | Tipo       | Largura | Problema                                                                                                                                          | Evidência                    | Ajuste sugerido                                                     |
| :-----: | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------- |
|    A    | Quebra     | 375     | A tabela tem 641px num cartão de 325px com overflow-hidden: Status e Ações ficam cortados e não dá para rolar, não se remove ninguém pelo celular | `src/pages/TeamPage.tsx:161` | overflow-hidden → overflow-x-auto, ou cartões por membro no celular |
|    M    | Texto      | todas   | "Convite pendente para um workspace" não diz qual: o usuário aceita às cegas                                                                      | `src/pages/TeamPage.tsx:133` | "Convite para {workspace}"                                          |
|    B    | Hierarquia | todas   | Cada convite usa o mesmo botão em gradiente de "Convidar": várias ações principais ao mesmo tempo                                                 | `src/pages/TeamPage.tsx:141` | gradiente → outline nos convites                                    |
|    B    | Estado     | todas   | O vazio pede "Convide membros" sem botão no bloco                                                                                                 | `src/pages/TeamPage.tsx:157` | só texto → texto + InviteMemberDialog                               |

### `/tools`

**Salta primeiro / o que importa:** salta: título em 3 linhas e selos "Runtime/1.2k req/min" / importa: achar e ativar uma ferramenta

| Impacto | Tipo       | Largura | Problema                                                                                                                           | Evidência                                                | Ajuste sugerido                                             |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------- |
|    A    | Quebra     | 1366    | Painéis Bitrix e WhatsApp em 2 colunas dentro de meia página: "Adicionar" vaza 61px do cartão e a coluna "Ativo" é cortada em 11px | `src/pages/ToolsPage.tsx:687`                            | md:grid-cols-2 → 1 coluna até 2xl                           |
|    A    | Quebra     | 375     | Cabeçalho do console WhatsApp não quebra: "Conexão Ativa" cortado 41px e "Forçar Sync" 167px, inacessível (overflow-hidden)        | `src/components/integrations/WhatsAppLiveConsole.tsx:60` | flex justify-between → flex-wrap gap-3                      |
|    A    | Hierarquia | todas   | Catálogo, conectores, testador de API, console, MCP e mockup na mesma rolagem: 6354px em 1366 e 13829px em 375                     | `src/pages/ToolsPage.tsx:669`                            | tudo empilhado → abas Catálogo / Conectores / Console / MCP |

### `/traces`

**Salta primeiro / o que importa:** salta: painel direito vazio / importa: o trace com erro

| Impacto | Tipo           | Largura | Problema                                                                                                       | Evidência                              | Ajuste sugerido                                                      |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------- |
|    M    | Vazio          | 1366    | Sem seleção o painel maior tem 600px vazios e a instrução só aparece em y=745 de 768                           | `src/pages/TracesTimelinePage.tsx:493` | h-[600px] centrado → abrir o 1º trace (ou o 1º com erro) selecionado |
|    M    | Hierarquia     | 375     | Números e filtros antes da lista: o 1º trace está em y=835 de 812                                              | `src/pages/TracesTimelinePage.tsx:326` | filtros abertos → recolhidos em "Filtros" no celular                 |
|    M    | Texto          | todas   | Descrição "LangSmith-grade — waterfall hierárquico de spans, heatmap…" e filtro "Todos kinds" misturam idiomas | `src/pages/TracesTimelinePage.tsx:256` | "Veja cada execução passo a passo: tempo, custo e erros"             |
|    B    | Acessibilidade | todas   | Busca e os 2 filtros sem rótulo; só o texto de exemplo identifica                                              | `src/pages/TracesTimelinePage.tsx:338` | aria-label "Filtrar por status" / "tipo"                             |

### `/vision`

**Salta primeiro / o que importa:** salta: área de envio grande / importa: enviar e analisar

| Impacto | Tipo           | Largura | Problema                                                                                                             | Evidência                            | Ajuste sugerido                                  |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------ |
|    M    | Hierarquia     | 1366    | "Analisar com Vision" cai abaixo da dobra (conteúdo termina em y=827 de 768) por causa da área em proporção de vídeo | `src/pages/VisionAgentsPage.tsx:82`  | aspect-video → altura máx. ~240px antes do envio |
|    B    | Acessibilidade | todas   | Campo da pergunta sem rótulo                                                                                         | `src/pages/VisionAgentsPage.tsx:113` | Label "O que você quer saber?"                   |

### `/voice`

**Salta primeiro / o que importa:** salta: borrão azul e "10/10" no título / importa: Iniciar Estúdio

| Impacto | Tipo           | Largura | Problema                                                                                                       | Evidência                                | Ajuste sugerido                                  |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------ |
|    A    | Texto          | todas   | Título "🎙️ Voice Agent Studio 10/10": nota interna na tela e o emoji vira um borrão azul no texto em gradiente | `src/pages/VoiceAgentStudioPage.tsx:210` | "Estúdio de Voz", sem emoji e sem nota           |
|    M    | Quebra         | 375     | A linha Latência/VAD/Barge-in não quebra e é cortada nas duas bordas do cartão ("Or" no lugar de "On")         | `src/pages/VoiceAgentStudioPage.tsx:258` | flex gap-4 → flex-wrap gap-2                     |
|    M    | Acessibilidade | todas   | Instrução do vazio da transcrição com contraste 2,54:1 (muted a 40%)                                           | `src/pages/VoiceAgentStudioPage.tsx:330` | text-muted-foreground/40 → text-muted-foreground |
|    B    | Acessibilidade | todas   | 2 interruptores sem nome acessível (Smart VAD e Barge-in)                                                      | `src/pages/VoiceAgentStudioPage.tsx:462` | id + Label htmlFor                               |

### `/voice-agents`

**Salta primeiro / o que importa:** salta: bloco de abertura e 4 números / importa: Iniciar Conversa

| Impacto | Tipo       | Largura | Problema                                                                                 | Evidência                           | Ajuste sugerido                                                |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
|    A    | Hierarquia | 375     | 4 cartões empilhados: "Iniciar Conversa" só aparece em y=1161, mais de uma tela abaixo   | `src/pages/VoiceAgentsPage.tsx:256` | grid-cols-1 → grid-cols-2 compacto, conversa antes dos números |
|    M    | Quebra     | 375     | Título e selo sem quebra: "Real-time" cortado 9px e descrição 16px                       | `src/pages/VoiceAgentsPage.tsx:229` | flex → flex-wrap, ícone oculto no celular                      |
|    B    | Texto      | todas   | Estados "Nominal", "Live Listening", "Neural Processing" e status cru do banco em inglês | `src/pages/VoiceAgentsPage.tsx:205` | "Pronto", "Ouvindo", "Processando", "Falando"                  |

### `/voice-telephony`

**Salta primeiro / o que importa:** salta: 128 chamadas e 94% / importa: saber que nada disso é real

| Impacto | Tipo           | Largura | Problema                                                                                     | Evidência                             | Ajuste sugerido                         |
| :-----: | -------------- | ------- | -------------------------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------- |
|    M    | Quebra         | todas   | O título some no fim ("Telefoni…"): gradiente para primary-glow, cor não definida no projeto | `src/pages/VoiceTelephonyPage.tsx:39` | h1 manual → PageHeader padrão           |
|    M    | Quebra         | 375     | A linha da chamada não quebra e passa 35px da tela: botão de áudio fora e rolagem horizontal | `src/pages/VoiceTelephonyPage.tsx:65` | flex justify-between → flex-wrap gap-3  |
|    B    | Acessibilidade | todas   | 4 botões de áudio só com ícone e sem nome                                                    | `src/pages/VoiceTelephonyPage.tsx:77` | aria-label="Ouvir gravação de {número}" |

### `/webhook-events`

**Salta primeiro / o que importa:** salta: frase "12 • 3 falhas nesta página" / importa: eventos que falharam

| Impacto | Tipo       | Largura | Problema                                                                            | Evidência                             | Ajuste sugerido                                               |
| :-----: | ---------- | ------- | ----------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------- |
|    M    | Hierarquia | 1366    | O 1º número é uma frase de 30px que quebra em 2 linhas e desalinha os 3 cartões     | `src/pages/WebhookEventsPage.tsx:166` | frase como valor → valor 12 + legenda "3 falhas nesta página" |
|    M    | Coerência  | todas   | O mesmo cartão soma o total geral com falhas só da página atual: a proporção engana | `src/pages/WebhookEventsPage.tsx:134` | falhas da página → contagem total de falhas                   |
|    M    | Hierarquia | todas   | Não há filtro por falha: com paginação, achar o erro exige abrir página por página  | `src/pages/WebhookEventsPage.tsx:187` | só lista → filtro "Todos / Com falha" no cabeçalho            |

### `/widget-builder`

**Salta primeiro / o que importa:** salta: prévia vazia de 600px / importa: escolher o agente

| Impacto | Tipo           | Largura | Problema                                                                                               | Evidência                             | Ajuste sugerido                                                         |
| :-----: | -------------- | ------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------- | ----------------------------------------------------------------------- |
|    M    | Vazio          | 1366    | Sem agente a prévia é uma área vazia de 600px e a instrução fica fora dela, abaixo da dobra            | `src/pages/WidgetBuilderPage.tsx:325` | aviso embaixo → dentro da prévia, no lugar de "Seu site aparecerá aqui" |
|    M    | Acessibilidade | todas   | Rótulos Agente, Título, Subtítulo e boas-vindas não estão ligados aos campos (4 sem rótulo na medição) | `src/pages/WidgetBuilderPage.tsx:122` | <Label> → htmlFor + id                                                  |
|    B    | Proporção      | 1366    | Margem dupla (nexus-card + CardHeader): 45px antes do conteúdo e campos com 308px num cartão de 398px  | `src/pages/WidgetBuilderPage.tsx:98`  | Card className="nexus-card" → só Card                                   |
|    B    | Texto          | todas   | Título "Widget Builder", descrição "embarcável… preview" e aba "Código embed" misturam idiomas         | `src/pages/WidgetBuilderPage.tsx:245` | "Código embed" → "Código para o site"; "Preview" → "Prévia"             |

### `/workflows`

**Salta primeiro / o que importa:** salta: abertura e 4 números / importa: o canvas do fluxo

| Impacto | Tipo       | Largura | Problema                                                                                       | Evidência                                         | Ajuste sugerido                                          |
| :-----: | ---------- | ------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------- |
|    A    | Hierarquia | 1366    | Abertura, números, busca e abas empurram o canvas: a barra do fluxo está em y=754 de 768       | `src/pages/WorkflowsPage.tsx:125`                 | bloco p-10 → PageHeader padrão e números só na aba Lista |
|    M    | Coerência  | todas   | A busca fica acima das abas, mas só filtra a aba "Lista Global"; no canvas aberto não faz nada | `src/pages/WorkflowsPage.tsx:235`                 | busca global → dentro da aba Lista                       |
|    M    | Hierarquia | 1366    | Dois "Salvar" na mesma aba, a 68px um do outro (o outro em WorkflowCanvasTab.tsx:141)          | `src/components/workflows/WorkflowCanvas.tsx:156` | 2 botões → 1 só, na barra do canvas                      |

---

## 8. Conferência com as 10 heurísticas de Nielsen

|   # | Heurística                     | Situação  | Evidência principal                                                                                                                                                                       |
| --: | ------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Mostrar o que está acontecendo | **Falha** | 133 de 155 consultas sem erro visível; "Nominal" e "Live" fixos (`src/pages/MonitoringPage.tsx:203`)                                                                                      |
|   2 | Falar a língua de quem usa     | **Falha** | "Decompor Base Neural" é o botão de excluir (`src/pages/KnowledgePage.tsx:440`); 145 trechos em inglês com duas palavras ou mais                                                          |
|   3 | Dar controle e saída           | **Falha** | No celular, "Voltar" do chat reabre o agente (`src/pages/ChatWithAgentPage.tsx:153`); "Novo" limpa o construtor sem perguntar (`src/components/agent-builder/AgentBuilderLayout.tsx:231`) |
|   4 | Consistência                   | **Falha** | Nome no menu diferente do título em 14 telas; 44 tabelas à mão contra 25 do padrão                                                                                                        |
|   5 | Prevenir erro                  | **Falha** | 33 exclusões sem confirmação; "Pausar todas" num clique (`src/pages/RoutingConfigPage.tsx:214`)                                                                                           |
|   6 | Reconhecer em vez de lembrar   | Parcial   | Botões só com ícone sem nome (520 ocorrências); execuções identificadas por código (`src/pages/ReplayForkPage.tsx:308`)                                                                   |
|   7 | Atalhos para quem usa muito    | Boa       | Busca global Ctrl+K (`src/components/shared/CommandPalette.tsx:90`) e janela de atalhos, mas faltam páginas na busca                                                                      |
|   8 | Só o necessário na tela        | **Falha** | Cabeçalho de 374 px no painel (`src/pages/DashboardPage.tsx:110`); 23 abas no mesmo nível (`src/pages/SuperCerebroPage.tsx:170`)                                                          |
|   9 | Ajudar a sair do erro          | **Falha** | 86 avisos podem dizer só "Erro" ou "Falha"; tela presa em "Carregando..." (`src/pages/PublicForumPage.tsx:38`)                                                                            |
|  10 | Ajuda e documentação           | Parcial   | Há tour inicial (`src/components/shared/OnboardingTour.tsx:78`) e dicas em 16 arquivos. A qualidade do conteúdo não foi avaliada                                                          |

---

## 9. Cobertura

**143 de 143 endereços auditados.** "3 larguras" = visto em 375, 1366 e 1920 px, tema escuro. Mais 6 redirecionamentos que não têm tela própria.

| Tela                                | Arquivo                                   | Tipo         | Uso                       | Visto             | Achados |
| ----------------------------------- | ----------------------------------------- | ------------ | ------------------------- | ----------------- | ------: |
| `/`                                 | `src/pages/DashboardPage.tsx`             | painel       | trabalho                  | 3 larguras        |       5 |
| `/a2a`                              | `src/pages/A2APanelPage.tsx`              | catálogo     | trabalho                  | 3 larguras        |       3 |
| `/ab-test`                          | `src/pages/PromptABTestPage.tsx`          | painel       | vitrine (demonstração)    | 3 larguras        |       5 |
| `/admin`                            | `src/pages/AdminPage.tsx`                 | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/agent-evals`                      | `src/pages/AgentEvalsPage.tsx`            | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/agent-experiments`                | `src/pages/AgentExperimentsPage.tsx`      | lista/tabela | trabalho                  | 3 larguras        |       3 |
| `/agent-sessions`                   | `src/pages/AgentSessionsPage.tsx`         | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/agents`                           | `src/pages/AgentsPage.tsx`                | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/agents/:id`                       | `src/pages/AgentDetailPage.tsx`           | detalhe      | trabalho                  | 3 larguras        |       5 |
| `/agents/:id/alerts`                | `src/pages/AgentAlertsPage.tsx`           | configuração | trabalho                  | só vazio (ver 11) |       2 |
| `/agents/:id/traces`                | `src/pages/AgentTracesPage.tsx`           | lista/tabela | trabalho                  | 3 larguras        |       3 |
| `/agents/:id/versions`              | `src/pages/AgentVersioningPage.tsx`       | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/agents/:id/versions/v/:versionId` | `src/pages/AgentVersioningPage.tsx`       | detalhe      | trabalho                  | 3 larguras        |       2 |
| `/agents/installed-skills`          | `src/pages/AgentInstalledSkillsPage.tsx`  | lista/tabela | trabalho                  | 3 larguras        |       3 |
| `/agents/new`                       | `src/pages/CreateAgentPage.tsx`           | formulário   | trabalho                  | 3 larguras        |       5 |
| `/agents/swarm`                     | `src/pages/SwarmOrchestrationPage.tsx`    | catálogo     | trabalho                  | 3 larguras        |       5 |
| `/agents/templates`                 | `src/pages/AgentTemplatesPage.tsx`        | catálogo     | trabalho                  | 3 larguras        |       5 |
| `/agents/workflows`                 | `src/pages/AgentWorkflowsPage.tsx`        | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/ai-studio`                        | `src/pages/AIStudioPage.tsx`              | formulário   | trabalho                  | 3 larguras        |       4 |
| `/approvals`                        | `src/pages/ApprovalQueuePage.tsx`         | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/arena`                            | `src/pages/AgentArenaPage.tsx`            | formulário   | trabalho                  | 3 larguras        |       5 |
| `/auth`                             | `src/pages/AuthPage.tsx`                  | formulário   | vitrine (entrada pública) | 3 larguras        |       3 |
| `/automation`                       | `src/pages/AutomationCenterPage.tsx`      | configuração | trabalho                  | 3 larguras        |       5 |
| `/billing`                          | `src/pages/BillingPage.tsx`               | painel       | trabalho                  | 3 larguras        |       5 |
| `/brain`                            | `src/pages/SuperCerebroPage.tsx`          | painel       | trabalho                  | 3 larguras        |       4 |
| `/browser-agent`                    | `src/pages/BrowserAgentPage.tsx`          | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/budgets`                          | `src/pages/BudgetsPage.tsx`               | configuração | trabalho                  | 3 larguras        |       5 |
| `/builder/:id`                      | `src/pages/AgentBuilder.tsx`              | formulário   | trabalho                  | 3 larguras        |       5 |
| `/canary`                           | `src/pages/CanaryDeploymentsPage.tsx`     | painel       | vitrine (demonstração)    | 3 larguras        |       5 |
| `/chat`                             | `src/pages/ChatWithAgentPage.tsx`         | conversa     | trabalho                  | 3 larguras        |       5 |
| `/chat/:agentId`                    | `src/pages/ChatWithAgentPage.tsx`         | conversa     | trabalho                  | 3 larguras        |       3 |
| `/code-interpreter`                 | `src/pages/CodeInterpreterPage.tsx`       | formulário   | trabalho                  | 3 larguras        |       5 |
| `/compliance-frameworks`            | `src/pages/ComplianceFrameworksPage.tsx`  | catálogo     | trabalho                  | 3 larguras        |       5 |
| `/compliance-reports`               | `src/pages/ComplianceReportsPage.tsx`     | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/computer-use`                     | `src/pages/ComputerUsePage.tsx`           | conversa     | trabalho                  | 3 larguras        |       5 |
| `/cost-optimizer`                   | `src/pages/CostOptimizerPage.tsx`         | painel       | trabalho                  | 3 larguras        |       5 |
| `/cost-simulator`                   | `src/pages/CostSimulatorPage.tsx`         | formulário   | trabalho                  | 3 larguras        |       3 |
| `/creator-payouts`                  | `src/pages/CreatorPayoutsPage.tsx`        | lista/tabela | trabalho                  | 3 larguras        |       3 |
| `/crm`                              | `src/pages/CrmPage.tsx`                   | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/data-storage`                     | `src/pages/DataStoragePage.tsx`           | painel       | trabalho                  | 3 larguras        |       4 |
| `/datahub`                          | `src/pages/DataHubPage.tsx`               | painel       | trabalho                  | 3 larguras        |       5 |
| `/debugger`                         | `src/pages/AgentDebuggerPage.tsx`         | painel       | vitrine (demonstração)    | 3 larguras        |       5 |
| `/deployments`                      | `src/pages/DeploymentsPage.tsx`           | painel       | trabalho                  | 3 larguras        |       5 |
| `/disaster-recovery`                | `src/pages/DRDrillsPage.tsx`              | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/docs/partitioning`                | `src/pages/PartitioningDocsPage.tsx`      | detalhe      | vitrine (documentação)    | 3 larguras        |       3 |
| `/docs/typography`                  | `src/pages/TypographyDocsPage.tsx`        | detalhe      | vitrine (documentação)    | 3 larguras        |       3 |
| `/email-triggers`                   | `src/pages/EmailCalendarTriggersPage.tsx` | configuração | trabalho                  | 3 larguras        |       5 |
| `/entity-resolution`                | `src/pages/EntityResolutionLogsPage.tsx`  | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/evaluations`                      | `src/pages/EvaluationsPage.tsx`           | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/federated-learning`               | `src/pages/FineTuningPage.tsx`            | formulário   | trabalho                  | 3 larguras        |       1 |
| `/fine-tuning`                      | `src/pages/FineTuningPage.tsx`            | formulário   | trabalho                  | 3 larguras        |       5 |
| `/governance`                       | `src/pages/GovernancePage.tsx`            | configuração | trabalho                  | 3 larguras        |       5 |
| `/governance/freeze-windows`        | `src/pages/FreezeWindowsPage.tsx`         | configuração | trabalho                  | 3 larguras        |       4 |
| `/graph-executions`                 | `src/pages/GraphExecutionsPage.tsx`       | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/help/:slug`                       | `src/pages/PublicHelpCenterPage.tsx`      | catálogo     | vitrine (pública)         | 3 larguras        |       5 |
| `/help/:slug/:articleSlug`          | `src/pages/PublicHelpCenterPage.tsx`      | detalhe      | vitrine (pública)         | 3 larguras        |       5 |
| `/help/:slug/forum`                 | `src/pages/PublicForumPage.tsx`           | lista/tabela | vitrine (pública)         | 3 larguras        |       5 |
| `/help/:slug/forum/:threadId`       | `src/pages/PublicForumPage.tsx`           | detalhe      | vitrine (pública)         | 3 larguras        |       4 |
| `/knowledge`                        | `src/pages/KnowledgePage.tsx`             | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/knowledge-decay`                  | `src/pages/KnowledgeDecayPage.tsx`        | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/knowledge-graph`                  | `src/pages/KnowledgeGraphPage.tsx`        | painel       | trabalho                  | 3 larguras        |       3 |
| `/knowledge-management`             | `src/pages/KnowledgeManagementPage.tsx`   | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/knowledge-management/article/:id` | `src/pages/ArticleEditorPage.tsx`         | formulário   | trabalho                  | 3 larguras        |       4 |
| `/lgpd`                             | `src/pages/LGPDCompliancePage.tsx`        | configuração | trabalho                  | 3 larguras        |       3 |
| `/lgpd-governanca`                  | `src/pages/LGPDGovernancePage.tsx`        | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/llm-cost-by-caller`               | `src/pages/LlmCostByCallerPage.tsx`       | painel       | trabalho                  | 3 larguras        |       5 |
| `/marketplace-pro`                  | `src/pages/MarketplaceMonetizedPage.tsx`  | catálogo     | trabalho                  | 3 larguras        |       5 |
| `/mcp-servers`                      | `src/pages/MCPServersPage.tsx`            | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/memory`                           | `src/pages/MemoryPage.tsx`                | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/mobile-sdk`                       | `src/pages/MobileSDKPage.tsx`             | catálogo     | vitrine (documentação)    | 3 larguras        |       5 |
| `/monitoring`                       | `src/pages/MonitoringPage.tsx`            | painel       | trabalho                  | 3 larguras        |       5 |
| `/monitoring/metrics`               | `src/pages/AgentMetricsPage.tsx`          | painel       | trabalho                  | 3 larguras        |       5 |
| `/nlp`                              | `src/pages/NLPPipelinePage.tsx`           | formulário   | trabalho                  | 3 larguras        |       3 |
| `/observability`                    | `src/pages/ObservabilityOTelPage.tsx`     | painel       | trabalho                  | 3 larguras        |       5 |
| `/observability/chaos`              | `src/pages/ChaosLabPage.tsx`              | painel       | trabalho                  | 3 larguras        |       4 |
| `/observability/cost-anomalies`     | `src/pages/CostAnomaliesPage.tsx`         | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/observability/dr-drills`          | `src/pages/DRDrillsPage.tsx`              | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/observability/game-days`          | `src/pages/GameDaysPage.tsx`              | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/observability/game-days/:id/live` | `src/pages/GameDayLivePage.tsx`           | detalhe      | trabalho                  | 3 larguras        |       4 |
| `/observability/oncall`             | `src/pages/OncallPage.tsx`                | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/observability/playbooks`          | `src/pages/IncidentPlaybooksPage.tsx`     | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/observability/postmortems`        | `src/pages/PostmortemsPage.tsx`           | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/observability/postmortems/:id`    | `src/pages/PostmortemEditorPage.tsx`      | formulário   | trabalho                  | 3 larguras        |       5 |
| `/observability/slo`                | `src/pages/SLODashboard.tsx`              | painel       | trabalho                  | 3 larguras        |       5 |
| `/observability/synthetic`          | `src/pages/SyntheticMonitoringPage.tsx`   | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/openclaw`                         | `src/pages/OpenclawDeployPage.tsx`        | painel       | trabalho                  | 3 larguras        |       3 |
| `/openclaw/templates`               | `src/pages/OpenclawTemplatesPage.tsx`     | catálogo     | trabalho                  | 3 larguras        |       3 |
| `/oracle`                           | `src/pages/OraclePage.tsx`                | conversa     | trabalho                  | 3 larguras        |       5 |
| `/orchestration`                    | `src/pages/AgentOrchestrationPage.tsx`    | formulário   | trabalho                  | 3 larguras        |       5 |
| `/prompts`                          | `src/pages/PromptsPage.tsx`               | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/prompts/:id`                      | `src/pages/PromptEditorPage.tsx`          | formulário   | trabalho                  | 3 larguras        |       5 |
| `/prompts/experiments`              | `src/pages/PromptExperimentsPage.tsx`     | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/rbac/permissions`                 | `src/pages/PermissionsPage.tsx`           | catálogo     | trabalho                  | 3 larguras        |       2 |
| `/rbac/roles`                       | `src/pages/RolesPage.tsx`                 | configuração | trabalho                  | 3 larguras        |       4 |
| `/rbac/roles/:roleKey`              | `src/pages/RolePermissionsPage.tsx`       | configuração | trabalho                  | 3 larguras        |       1 |
| `/replay`                           | `src/pages/ReplayForkPage.tsx`            | detalhe      | trabalho                  | 3 larguras        |       5 |
| `/reset-password`                   | `src/pages/ResetPasswordPage.tsx`         | formulário   | trabalho                  | 3 larguras        |       1 |
| `/residency`                        | `src/pages/DataResidencyPage.tsx`         | configuração | vitrine (demonstração)    | 3 larguras        |       5 |
| `/routing`                          | `src/pages/RoutingConfigPage.tsx`         | configuração | trabalho                  | 3 larguras        |       5 |
| `/schema-dictionary`                | `src/pages/SchemaDictionaryPage.tsx`      | catálogo     | trabalho                  | 3 larguras        |       1 |
| `/search`                           | `src/pages/SearchPage.tsx`                | lista/tabela | trabalho                  | 3 larguras        |       3 |
| `/security`                         | `src/pages/SecurityPage.tsx`              | painel       | trabalho                  | 3 larguras        |       5 |
| `/security/assets`                  | `src/pages/AssetInventoryPage.tsx`        | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/security/bcp`                     | `src/pages/BCPPage.tsx`                   | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/security/bcp-tests`               | `src/pages/BCPTestRunsPage.tsx`           | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/security/changes`                 | `src/pages/ChangeManagementPage.tsx`      | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/chaos-experiments`       | `src/pages/ChaosExperimentsPage.tsx`      | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/security/forensic-snapshots`      | `src/pages/ForensicSnapshotsPage.tsx`     | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/security/ip-whitelist`            | `src/pages/IPWhitelistPage.tsx`           | configuração | trabalho                  | 3 larguras        |       3 |
| `/security/ir`                      | `src/pages/IRPlaybooksPage.tsx`           | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/security/pentest-findings`        | `src/pages/PentestFindingsPage.tsx`       | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/pentests`                | `src/pages/PentestPage.tsx`               | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/performance`             | `src/pages/PerformancePage.tsx`           | painel       | trabalho                  | 3 larguras        |       5 |
| `/security/risks`                   | `src/pages/RiskRegisterPage.tsx`          | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/sbom`                    | `src/pages/SBOMPage.tsx`                  | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/secrets-rotation`        | `src/pages/SecretsRotationPage.tsx`       | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/vendors`                 | `src/pages/VendorsPage.tsx`               | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/security/vulnerabilities`         | `src/pages/VulnerabilitiesPage.tsx`       | lista/tabela | trabalho                  | 3 larguras        |       5 |
| `/settings`                         | `src/pages/SettingsPage.tsx`              | configuração | trabalho                  | 3 larguras        |       5 |
| `/settings/budget`                  | `src/pages/BudgetSettingsPage.tsx`        | configuração | trabalho                  | 3 larguras        |       4 |
| `/settings/slack`                   | `src/pages/SlackSettingsPage.tsx`         | configuração | trabalho                  | 3 larguras        |       2 |
| `/share/n`                          | `src/pages/PublicNoteView.tsx`            | detalhe      | vitrine (pública)         | 3 larguras        |       2 |
| `/simulation`                       | `src/pages/AgentSimulationPage.tsx`       | formulário   | trabalho                  | 3 larguras        |       4 |
| `/skills`                           | `src/pages/SkillsMarketplacePage.tsx`     | catálogo     | trabalho                  | 3 larguras        |       4 |
| `/skills/audit`                     | `src/pages/SkillbookAuditPage.tsx`        | painel       | trabalho                  | 3 larguras        |       4 |
| `/skills/composer`                  | `src/pages/SkillComposerPage.tsx`         | formulário   | trabalho                  | 3 larguras        |       5 |
| `/skills/harvest`                   | `src/pages/SkillHarvestPage.tsx`          | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/skills/library`                   | `src/pages/SkillLibraryPage.tsx`          | painel       | trabalho                  | 3 larguras        |       2 |
| `/smolagent`                        | `src/pages/SmolagentPage.tsx`             | conversa     | trabalho                  | 3 larguras        |       5 |
| `/sso`                              | `src/pages/EnterpriseSSOPage.tsx`         | configuração | vitrine (demonstração)    | 3 larguras        |       5 |
| `/super-cerebro/e2ee-simulacao`     | `src/pages/E2EESimulationPage.tsx`        | formulário   | trabalho                  | 3 larguras        |       3 |
| `/synthetic-data`                   | `src/pages/SyntheticDataPage.tsx`         | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/system-jobs`                      | `src/pages/SystemJobsPage.tsx`            | painel       | trabalho                  | 3 larguras        |       4 |
| `/team`                             | `src/pages/TeamPage.tsx`                  | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/tools`                            | `src/pages/ToolsPage.tsx`                 | catálogo     | trabalho                  | 3 larguras        |       5 |
| `/traces`                           | `src/pages/TracesTimelinePage.tsx`        | lista/tabela | trabalho                  | 3 larguras        |       4 |
| `/vision`                           | `src/pages/VisionAgentsPage.tsx`          | formulário   | trabalho                  | 3 larguras        |       4 |
| `/voice`                            | `src/pages/VoiceAgentStudioPage.tsx`      | conversa     | trabalho                  | 3 larguras        |       5 |
| `/voice-agents`                     | `src/pages/VoiceAgentsPage.tsx`           | conversa     | trabalho                  | 3 larguras        |       5 |
| `/voice-telephony`                  | `src/pages/VoiceTelephonyPage.tsx`        | painel       | vitrine (demonstração)    | 3 larguras        |       5 |
| `/webhook-events`                   | `src/pages/WebhookEventsPage.tsx`         | lista/tabela | trabalho                  | 3 larguras        |       3 |
| `/widget-builder`                   | `src/pages/WidgetBuilderPage.tsx`         | formulário   | trabalho                  | 3 larguras        |       4 |
| `/workflows`                        | `src/pages/WorkflowsPage.tsx`             | lista/tabela | trabalho                  | 3 larguras        |       5 |

**Componentes compartilhados.** Todos auditados por código; "arquivos" é a quantidade de arquivos que importam o componente.

| Componente                                          | Arquivos que usam |
| --------------------------------------------------- | ----------------: |
| `src/components/shared/AgentDrilldownBadge.tsx`     |                 1 |
| `src/components/shared/AnimatedCounter.tsx`         |                 1 |
| `src/components/shared/BackButton.tsx`              |                 2 |
| `src/components/shared/Breadcrumbs.tsx`             |                 2 |
| `src/components/shared/ChaosBanner.tsx`             |                 1 |
| `src/components/shared/CommandPalette.tsx`          |                 1 |
| `src/components/shared/ConfirmDialog.tsx`           |                 2 |
| `src/components/shared/DiffViewer.tsx`              |                 1 |
| `src/components/shared/DirectionalTransition.tsx`   |                 1 |
| `src/components/shared/EmptyState.tsx`              |                20 |
| `src/components/shared/ErrorBoundary.tsx`           |                 2 |
| `src/components/shared/FatorXLogo.tsx`              |                 2 |
| `src/components/shared/GenerativeUI.tsx`            |                 1 |
| `src/components/shared/HealthAlertsMounter.tsx`     |                 1 |
| `src/components/shared/InfoHint.tsx`                |                16 |
| `src/components/shared/JanelaAviso.tsx`             |                11 |
| `src/components/shared/KeyboardShortcutsDialog.tsx` |                 1 |
| `src/components/shared/LoadingSpinner.tsx`          |       0 (sem uso) |
| `src/components/shared/ManualCopyDialog.tsx`        |                 1 |
| `src/components/shared/MetricCard.tsx`              |                 3 |
| `src/components/shared/NLPAnalysisDialog.tsx`       |                 1 |
| `src/components/shared/NavigationProgress.tsx`      |                 1 |
| `src/components/shared/NotificationBell.tsx`        |                 1 |
| `src/components/shared/NotificationsDrawer.tsx`     |                 1 |
| `src/components/shared/OnboardingTour.tsx`          |                 1 |
| `src/components/shared/PageHeader.tsx`              |                91 |
| `src/components/shared/PageLoading.tsx`             |                 1 |
| `src/components/shared/PageSkeleton.tsx`            |                 7 |
| `src/components/shared/PaginationControls.tsx`      |                 5 |
| `src/components/shared/QueryErrorState.tsx`         |                54 |
| `src/components/shared/QuickActionsBar.tsx`         |                 1 |
| `src/components/shared/RealtimeAlertsMounter.tsx`   |                 1 |
| `src/components/shared/SLOAlertsMounter.tsx`        |                 1 |
| `src/components/shared/ScrollRestoration.tsx`       |                 1 |
| `src/components/shared/SharedEmptyState.tsx`        |                 3 |
| `src/components/shared/SkeletonLoader.tsx`          |                 2 |
| `src/components/shared/StatusBadge.tsx`             |                10 |
| `src/components/shared/StreamingChat.tsx`           |                 1 |
| `src/components/shared/SwipeNavigation.tsx`         |                 1 |
| `src/components/shared/SystemHealthBanner.tsx`      |                 1 |
| `src/components/shared/SystemStatusIndicator.tsx`   |                 1 |
| `src/components/shared/ThemeToggle.tsx`             |                 1 |
| `src/components/shared/WorkspaceSwitcher.tsx`       |                 1 |
| `src/components/ui/accordion.tsx`                   |       0 (sem uso) |
| `src/components/ui/alert-dialog.tsx`                |                23 |
| `src/components/ui/alert.tsx`                       |                26 |
| `src/components/ui/aspect-ratio.tsx`                |       0 (sem uso) |
| `src/components/ui/avatar.tsx`                      |       0 (sem uso) |
| `src/components/ui/badge.tsx`                       |               357 |
| `src/components/ui/breadcrumb.tsx`                  |       0 (sem uso) |
| `src/components/ui/button.tsx`                      |               422 |
| `src/components/ui/calendar.tsx`                    |       0 (sem uso) |
| `src/components/ui/card.tsx`                        |               206 |
| `src/components/ui/carousel.tsx`                    |       0 (sem uso) |
| `src/components/ui/checkbox.tsx`                    |                19 |
| `src/components/ui/collapsible.tsx`                 |                 6 |
| `src/components/ui/command.tsx`                     |                 4 |
| `src/components/ui/context-menu.tsx`                |       0 (sem uso) |
| `src/components/ui/dialog.tsx`                      |               109 |
| `src/components/ui/drawer.tsx`                      |                 1 |
| `src/components/ui/dropdown-menu.tsx`               |                 9 |
| `src/components/ui/form.tsx`                        |       0 (sem uso) |
| `src/components/ui/hover-card.tsx`                  |                 1 |
| `src/components/ui/input-otp.tsx`                   |       0 (sem uso) |
| `src/components/ui/input.tsx`                       |               193 |
| `src/components/ui/label.tsx`                       |               137 |
| `src/components/ui/menubar.tsx`                     |       0 (sem uso) |
| `src/components/ui/navigation-menu.tsx`             |       0 (sem uso) |
| `src/components/ui/pagination.tsx`                  |       0 (sem uso) |
| `src/components/ui/popover.tsx`                     |                11 |
| `src/components/ui/progress.tsx`                    |                29 |
| `src/components/ui/radio-group.tsx`                 |                 2 |
| `src/components/ui/resizable.tsx`                   |       0 (sem uso) |
| `src/components/ui/scroll-area.tsx`                 |                59 |
| `src/components/ui/select.tsx`                      |               136 |
| `src/components/ui/separator.tsx`                   |                 6 |
| `src/components/ui/sheet.tsx`                       |                15 |
| `src/components/ui/sidebar.tsx`                     |                 2 |
| `src/components/ui/skeleton.tsx`                    |                58 |
| `src/components/ui/slider.tsx`                      |                28 |
| `src/components/ui/sonner.tsx`                      |                 1 |
| `src/components/ui/switch.tsx`                      |                50 |
| `src/components/ui/table.tsx`                       |                22 |
| `src/components/ui/tabs.tsx`                        |                74 |
| `src/components/ui/textarea.tsx`                    |               108 |
| `src/components/ui/toast.tsx`                       |                 2 |
| `src/components/ui/toaster.tsx`                     |                 1 |
| `src/components/ui/toggle-group.tsx`                |                 2 |
| `src/components/ui/toggle.tsx`                      |                 2 |
| `src/components/ui/tooltip.tsx`                     |                20 |

---

## 10. Fora de escopo

São defeitos de funcionamento ou de dado, vistos durante a auditoria. **Não viram etapa de design**, mas alguns pesam mais que qualquer ajuste visual. Todos foram lidos no código; os que também foram testados no navegador dizem isso no texto.

### 10.1 Números e situações inventados no código

A tela mostra como se fosse medição. Contraria a regra do próprio projeto (`AGENTS.md`).

| Tela                   | O que mostra                                                                                                                                        | Evidência                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `/`                    | Indicadores inventados: '+2', 'Nominal', 'Optimized', 'High Cap' fixos e barras com largura fixa 75/90/45/82% que não medem nada                    | `src/pages/DashboardPage.tsx:253`         |
| `/`                    | Todo trace recente recebe o selo 'Verified' fixo, sem olhar o nível (inclusive erro)                                                                | `src/pages/DashboardPage.tsx:475`         |
| `/ab-test`             | Tela inteira é simulação: variantes e a confiança de 94,2% são constantes no código, sem consulta ao banco                                          | `src/pages/PromptABTestPage.tsx:24`       |
| `/agents`              | Cartão inventa métricas quando não há dado: '1.2k' execuções, '98' de acerto, '240' de latência                                                     | `src/components/agents/AgentCard.tsx:194` |
| `/agents/:id`          | 'Health Score 98%', 'Uptime 99.9%' e 'Avg Latency 145ms' são texto fixo, iguais para todo agente                                                    | `src/pages/AgentDetailPage.tsx:204`       |
| `/agents/templates`    | Detalhe promete '+45% de eficiência' e '-60% de latência' fixos, iguais para os 41 modelos                                                          | `src/pages/AgentTemplatesPage.tsx:456`    |
| `/arena`               | Latência é inventada: tempo total dividido por 2, e o agente B recebe +50ms fixos; custo ausente vira 0,002 e 0,0015                                | `src/pages/AgentArenaPage.tsx:94`         |
| `/canary`              | Versões, taxa de erro e latência são fixas no código; Promover e Rollback só mudam estado local e avisam 'promovido a 100%' sem publicar nada       | `src/pages/CanaryDeploymentsPage.tsx:17`  |
| `/computer-use`        | '98.4%' de confiança e a barra de 98% são fixos no código, não vêm da execução                                                                      | `src/pages/ComputerUsePage.tsx:251`       |
| `/data-storage`        | 'Ativo' e a latência ('12ms', '8ms') são constantes no código: a tela mostra tudo saudável mesmo com o banco fora                                   | `src/pages/DataStoragePage.tsx:8`         |
| `/datahub`             | 'Federado & Seguro / Conectividade Ativa' é texto fixo e aparece verde com 0/4 conexões ativas                                                      | `src/pages/DataHubPage.tsx:205`           |
| `/debugger`            | Passos, variáveis, mensagens e a sessão 'sess_a4f2e1' são fixos no código: não depura nenhuma execução                                              | `src/pages/AgentDebuggerPage.tsx:18`      |
| `/deployments`         | Saúde & SLA mostra '99.99%' fixo; sem resposta, cai em 'Online' e latência 142ms inventada (linhas 251 e 258)                                       | `src/pages/DeploymentsPage.tsx:252`       |
| `/evaluations`         | A barra de progresso de execução em andamento é fixa em 40% (w-2/5), sem relação com o avanço                                                       | `src/pages/EvaluationsPage.tsx:179`       |
| `/observability`       | '2.8M' spans e '+14%' (e '-4ms' em :128) são números fixos no código; aparecem iguais com o banco vazio.                                            | `src/pages/ObservabilityOTelPage.tsx:119` |
| `/observability`       | Lista 'Active Exporters' (Jaeger 2ms, Honeycomb 42ms, Grafana, Datadog) é inventada no código, com status e latência falsos.                        | `src/pages/ObservabilityOTelPage.tsx:289` |
| `/observability/chaos` | Os 3 indicadores são inventados: 'Nominal/+420ms', '0.01%/2.4%' (:164) e '100%' (:169) estão escritos no código e só mudam se há experimento ativo. | `src/pages/ChaosLabPage.tsx:158`          |
| `/oracle`              | "Status do Conselho" é texto fixo no código: Uptime 99.9%, 24/26 modelos, 1.2s                                                                      | `src/pages/OraclePage.tsx:154`            |
| `/prompts`             | todo cartão exibe "1 2 3 +12 testes" fixo no código, mesmo sem nenhum teste                                                                         | `src/pages/PromptsPage.tsx:310`           |
| `/prompts/:id`         | notas inventadas no código: Fidelidade 92, Contexto 85, densidade 0.84 (362), "+12.4% Precisão" (574), "1.2x" (583)                                 | `src/pages/PromptEditorPage.tsx:333`      |
| `/residency`           | clientes, usuários e volumes (28 usuários, 142 GB…) são inventados no código, sem aviso de demonstração                                             | `src/pages/DataResidencyPage.tsx:20`      |
| `/security`            | "Postura Segura" e "Monitoramento 24/7 Ativo" são fixos no código; o painel abaixo calculava 50% (3/6) na mesma tela                                | `src/pages/SecurityPage.tsx:219`          |
| `/settings`            | Uso, saúde e nota são fixos no código: tokens 4.2M/10M, armazenamento 1.2GB, 92% (l.555), motores "Nominal 14ms" (l.585)                            | `src/pages/SettingsPage.tsx:612`          |
| `/settings`            | Campo de plano fixo em "Plano Enterprise (Ativo)", enquanto o menu lateral mostra "Pro"                                                             | `src/pages/SettingsPage.tsx:250`          |
| `/smolagent`           | Selo "Streaming Active" é texto fixo, aparece com o chat parado                                                                                     | `src/pages/SmolagentPage.tsx:316`         |
| `/sso`                 | Domínios de exemplo fixos no código, um deles exibido como verificado                                                                               | `src/pages/EnterpriseSSOPage.tsx:41`      |
| `/tools`               | Métricas fixas no código: "1.2k req/min", 98.4%, "128 endpoints" (l.608), latências e "Últimos Eventos" (l.649); aparecem até com a conta vazia     | `src/pages/ToolsPage.tsx:327`             |
| `/voice`               | "Latência: 380ms" com a sessão inativa não é medição: é o valor do controle "Latência Alvo"                                                         | `src/pages/VoiceAgentStudioPage.tsx:262`  |
| `/voice-agents`        | "Gateway Ativo / Latência Sub-500ms" e "Vozes Ativas 6" (l.281) são texto fixo, aparecem com a conta vazia                                          | `src/pages/VoiceAgentsPage.tsx:246`       |
| `/voice-telephony`     | Tela inteira fictícia: 4 chamadas inventadas (mockCalls), 128 hoje, 94%, $47.20 e 3 números "Ativo" aparecem até com a conta vazia                  | `src/pages/VoiceTelephonyPage.tsx:63`     |
| `/workflows`           | "Execuções (24h) 124" e "Taxa de sucesso 99.4%" são fixos no código                                                                                 | `src/pages/WorkflowsPage.tsx:217`         |

**Telas inteiras de demonstração**, com dado escrito no código e ações que não gravam nada, mas que aparecem no menu como telas de trabalho: `/ab-test`, `/canary`, `/debugger`, `/voice-telephony`, `/residency` e `/sso`.

### 10.2 Defeitos de funcionamento

| Tela                             | Defeito                                                                                                                                                                                                  | Impacto | Evidência                                              |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | ------------------------------------------------------ |
| `/workflows`                     | "Novo Workflow" não abre a janela (testado no navegador)                                                                                                                                                 |    A    | `src/pages/WorkflowsPage.tsx:145`                      |
| `/agents/new`                    | "Custom Total" abre tela em branco (testado no navegador)                                                                                                                                                |    A    | `src/components/agents/CreateAgentWizard.tsx:440`      |
| `/chat`                          | A conversa não desce sozinha e "Ir para o fim" não funciona (testado no navegador)                                                                                                                       |    A    | `src/pages/ChatWithAgentPage.tsx:231`                  |
| `/builder/:id`                   | Falha ao salvar não mostra aviso                                                                                                                                                                         |    A    | `src/stores/agentBuilderStore.ts:292`                  |
| `/workflows`                     | Diz "Workflow removido" mesmo quando a exclusão falha                                                                                                                                                    |    A    | `src/pages/WorkflowsPage.tsx:85`                       |
| `/ab-test`                       | 'Promover B' só mostra um aviso de sucesso; nenhum prompt é alterado                                                                                                                                     |    A    | `src/pages/PromptABTestPage.tsx:34`                    |
| `/ab-test`                       | Critérios de parada são campos soltos (defaultValue, sem estado nem salvar): editar não tem efeito                                                                                                       |    M    | `src/pages/PromptABTestPage.tsx:123`                   |
| `/admin`                         | Selo 'N registros' conta só o que foi carregado (limite de 200), não o total da tabela                                                                                                                   |    M    | `src/pages/AdminPage.tsx:137`                          |
| `/agent-evals`                   | Excluir dataset roda com um clique, sem confirmação                                                                                                                                                      |    A    | `src/pages/AgentEvalsPage.tsx:240`                     |
| `/agents/workflows`              | A linha não abre o workflow: só há pausar e excluir, sem editar nem ver execuções                                                                                                                        |    A    | `src/pages/AgentWorkflowsPage.tsx:283`                 |
| `/approvals`                     | Erro de consulta não é tratado: a lista vira vazia e a tela afirma 'Nenhuma aprovação pendente'                                                                                                          |    A    | `src/pages/ApprovalQueuePage.tsx:24`                   |
| `/automation`                    | Presets parecem clicáveis (cursor de mão e hover) mas não têm ação; o vazio ainda manda 'Use os presets acima'                                                                                           |    A    | `src/components/automation/CronSchedulerPanel.tsx:292` |
| `/automation`                    | A linha do agendamento não tem pausar, editar nem excluir, embora haja KPI de 'Pausados'                                                                                                                 |    A    | `src/components/automation/CronSchedulerPanel.tsx:335` |
| `/browser-agent`                 | Excluir sessão roda com um clique, sem confirmação                                                                                                                                                       |    A    | `src/pages/BrowserAgentPage.tsx:357`                   |
| `/chat`                          | No celular 'Voltar' não volta: a seleção automática reabre o 1º agente e a lista nunca aparece (testado ao vivo a 150, 500 e 1500ms)                                                                     |    A    | `src/pages/ChatWithAgentPage.tsx:153`                  |
| `/compliance-frameworks`         | A lixeira apaga o controle na hora, sem confirmação                                                                                                                                                      |    A    | `src/pages/ComplianceFrameworksPage.tsx:286`           |
| `/compliance-reports`            | 'Publicar' publica o relatório no clique, sem confirmação                                                                                                                                                |    M    | `src/pages/ComplianceReportsPage.tsx:373`              |
| `/computer-use`                  | Durante a execução o botão mostra 'Parar', mas fica desativado: não há como parar                                                                                                                        |    A    | `src/pages/ComputerUsePage.tsx:185`                    |
| `/crm`                           | Os números do topo são somados da lista já filtrada: filtrar 'Ganhos' ou buscar um nome muda 'Negócios abertos' e 'Taxa de conversão'                                                                    |    A    | `src/pages/CrmPage.tsx:192`                            |
| `/deployments`                   | O widget exibe o nome do agente, mas o campo 'Agent ID' nasce vazio (o valor inicial é lido antes de os agentes carregarem) e pede o código à mão                                                        |    A    | `src/components/deployments/WebWidgetPanel.tsx:22`     |
| `/email-triggers`                | Só o nome é obrigatório: dá para criar gatilho já ativo sem agente, que aparece como '→ sem agente'                                                                                                      |    M    | `src/pages/EmailCalendarTriggersPage.tsx:95`           |
| `/entity-resolution`             | Com mais de 1 página, o rótulo 'Nesta página' vai no cartão com o total geral, e os 3 que somam só a página ficam sem aviso                                                                              |    M    | `src/pages/EntityResolutionLogsPage.tsx:94`            |
| `/fine-tuning`                   | 'Iniciar fine-tuning' avisa 'Treinamento iniciado', mas o servidor só cria um repositório vazio no Hugging Face (hf-autotrain/index.ts:158, status 'repo_created'); os dados preparados não são enviados |    A    | `src/pages/FineTuningPage.tsx:219`                     |
| `/fine-tuning`                   | Depois de preparar os dados a tela sempre mostra '0 exemplos prontos': lê samples_count, mas o servidor responde dataset_size                                                                            |    A    | `src/pages/FineTuningPage.tsx:266`                     |
| `/governance`                    | A lixeira apaga a janela de congelamento na hora, sem confirmação; a tela /governance/freeze-windows confirma a mesma ação (linha 361)                                                                   |    A    | `src/pages/GovernancePage.tsx:508`                     |
| `/graph-executions`              | Com mais de 1 página, 'Nesta página' rotula o total geral, e Rodando/Falharam/Custo somam só a página sem avisar                                                                                         |    M    | `src/pages/GraphExecutionsPage.tsx:89`                 |
| `/help/:slug`                    | 'Iniciar tópico' não abre a criação: leva à mesma lista do fórum que 'Ver fórum' (linha 215)                                                                                                             |    M    | `src/pages/PublicHelpCenterPage.tsx:247`               |
| `/help/:slug/:articleSlug`       | A busca não faz nada dentro do artigo: o texto digitado só chega à lista (linha 108). Testado ao vivo: nada muda                                                                                         |    A    | `src/pages/PublicHelpCenterPage.tsx:96`                |
| `/help/:slug/forum`              | Endereço inexistente ou falha de rede prende a tela em 'Carregando...' para sempre: a mesma condição cobre carregando, erro e não encontrado                                                             |    A    | `src/pages/PublicForumPage.tsx:38`                     |
| `/knowledge-decay`               | 'Arquivar (N)' executa em lote no primeiro clique, sem confirmação.                                                                                                                                      |    M    | `src/pages/KnowledgeDecayPage.tsx:219`                 |
| `/marketplace-pro`               | Receita e ganhos iguais a zero aparecem como 'Grátis' (função de preço usada para saldo).                                                                                                                |    A    | `src/pages/MarketplaceMonetizedPage.tsx:97`            |
| `/mcp-servers`                   | 'Remover' apaga o servidor no primeiro clique, sem confirmação.                                                                                                                                          |    A    | `src/pages/MCPServersPage.tsx:172`                     |
| `/mobile-sdk`                    | 'Copiar' sempre copia o código de Init, mesmo com '1. Instalação' (aba inicial) ou Streaming aberta.                                                                                                     |    A    | `src/pages/MobileSDKPage.tsx:165`                      |
| `/mobile-sdk`                    | Aba '3. Chat' mostra exatamente o mesmo código da aba '2. Init'.                                                                                                                                         |    M    | `src/pages/MobileSDKPage.tsx:206`                      |
| `/observability`                 | Botão 'Collector Settings' só mostra aviso de sucesso 'Configurações do Collector abertas' e não abre nada.                                                                                              |    A    | `src/pages/ObservabilityOTelPage.tsx:107`              |
| `/observability/game-days`       | 'Concluir' na lista encerra com nota 0, roteiro 'não seguido' e sem retrospectiva, sem perguntar nada; na tela ao vivo há formulário para isso.                                                          |    A    | `src/pages/GameDaysPage.tsx:263`                       |
| `/observability/game-days`       | 'Abortar' muda o status no primeiro clique, sem confirmação.                                                                                                                                             |    M    | `src/pages/GameDaysPage.tsx:267`                       |
| `/observability/playbooks`       | 'Disparar' executa as ações de incidente no primeiro clique, sem confirmação (excluir pede).                                                                                                             |    A    | `src/pages/IncidentPlaybooksPage.tsx:369`              |
| `/observability/postmortems`     | 'Publicar' na lista publica direto, pulando as exigências do editor (resumo, causa raiz e 1 ação).                                                                                                       |    A    | `src/pages/PostmortemsPage.tsx:285`                    |
| `/observability/postmortems/:id` | Ação concluída troca a lixeira por um ✓ verde, mas o botão continua apagando a ação, sem confirmação.                                                                                                    |    A    | `src/pages/PostmortemEditorPage.tsx:394`               |
| `/observability/postmortems/:id` | Horário da linha do tempo é exibido em UTC e regravado como hora local: aparece 3h adiantado e anda 3h ao editar.                                                                                        |    A    | `src/pages/PostmortemEditorPage.tsx:284`               |
| `/openclaw/templates`            | "Implantar no Runtime" navega com state.templateSlug, mas nenhum arquivo de src lê esse valor: abre /openclaw na aba inicial sem nada carregado                                                          |    A    | `src/pages/OpenclawTemplatesPage.tsx:212`              |
| `/orchestration`                 | custo divide centavos por 100 e exibe com "¢": valor mostrado 100× menor que o real                                                                                                                      |    M    | `src/pages/AgentOrchestrationPage.tsx:356`             |
| `/prompts`                       | "Analisar Biblioteca" e "Criar Suite de Teste" (linha 332) só abrem o diálogo de criar prompt                                                                                                            |    A    | `src/pages/PromptsPage.tsx:350`                        |
| `/prompts/:id`                   | aba "Telemetria" não tem conteúdo correspondente e abre em branco                                                                                                                                        |    A    | `src/pages/PromptEditorPage.tsx:244`                   |
| `/prompts/experiments`           | cost_cents exibido com "$" sem dividir por 100: custo aparece 100× maior (também na linha 519)                                                                                                           |    A    | `src/pages/PromptExperimentsPage.tsx:429`              |
| `/residency`                     | clicar numa região mostra aviso de sucesso, mas só muda estado local: nada é salvo                                                                                                                       |    A    | `src/pages/DataResidencyPage.tsx:56`                   |
| `/security/bcp-tests`            | histórico passa o id do workspace a uma função que filtra por system_id: com dado real a lista volta vazia                                                                                               |    A    | `src/pages/BCPTestRunsPage.tsx:83`                     |
| `/security/forensic-snapshots`   | "Total registrado" mostra só as linhas carregadas (janela), não o total do banco, que já está em snapTotal                                                                                               |    M    | `src/pages/ForensicSnapshotsPage.tsx:114`              |
| `/security/pentests`             | criar grava status "scheduled", que o CHECK das migrations não aceita (scoping, in_progress, reporting, completed, cancelled): a criação deve falhar; banco não consultado                               |    A    | `src/pages/PentestPage.tsx:159`                        |
| `/security/pentests`             | seletor de status não tem "scoping" nem "reporting", válidos no banco: a célula aparece em branco                                                                                                        |    A    | `src/pages/PentestPage.tsx:352`                        |
| `/security/performance`          | gráfico de WAL usa --nexus-primary, variável que não existe no projeto: a cor da linha é inválida (conclusão pelo código; gráfico não aparece nos prints)                                                |    M    | `src/components/admin/DbHealthTimeseriesCard.tsx:106`  |
| `/security/vendors`              | "N na lista atual" conta todos os fornecedores e não a lista filtrada (print: 9 na lista atual com 3 linhas exibidas)                                                                                    |    M    | `src/pages/VendorsPage.tsx:157`                        |
| `/skills`                        | "Instalar" não instala nem abre a escolha de agente: só mostra o aviso "Selecione um agente" (12 cartões)                                                                                                |    A    | `src/pages/SkillsMarketplacePage.tsx:231`              |
| `/skills/audit`                  | "Custo total" soma todo o histórico e ignora o período escolhido, ao lado de números que mudam com ele                                                                                                   |    A    | `src/pages/SkillbookAuditPage.tsx:125`                 |
| `/sso`                           | "Salvar configuração" é o botão principal, mas só mostra aviso de que não salvou                                                                                                                         |    A    | `src/pages/EnterpriseSSOPage.tsx:214`                  |
| `/sso`                           | "Forçar SSO para todo o workspace" liga e desliga na tela sem nenhum efeito: falsa sensação de segurança                                                                                                 |    A    | `src/pages/EnterpriseSSOPage.tsx:235`                  |
| `/tools`                         | Os 4 cartões de categoria do Marketplace têm cursor de clique, mas nenhum onClick                                                                                                                        |    M    | `src/pages/ToolsPage.tsx:623`                          |
| `/vision`                        | A área diz "Clique ou arraste uma imagem", mas não há onDrop na página: arrastar não envia                                                                                                               |    M    | `src/pages/VisionAgentsPage.tsx:86`                    |
| `/vision`                        | A análise sempre devolve OCR, objetos e tags vazios, mas as abas "OCR" e "Objetos" abrem em branco                                                                                                       |    M    | `src/pages/VisionAgentsPage.tsx:40`                    |
| `/voice-agents`                  | A lixeira do histórico apaga a sessão na hora, sem confirmação                                                                                                                                           |    M    | `src/pages/VoiceAgentsPage.tsx:423`                    |
| `/voice-telephony`               | Ações fingem sucesso: ouvir gravação, "Salvar" (l.91) e "Adicionar" número (l.106) só mostram aviso                                                                                                      |    A    | `src/pages/VoiceTelephonyPage.tsx:77`                  |
| `/workflows`                     | Com a base vazia ou com erro, 4 modelos viram "seus" fluxos (2 ativos, 22 etapas) e excluir um só mostra "removido"                                                                                      |    A    | `src/pages/WorkflowsPage.tsx:51`                       |

### 10.3 Publicação

Os dois envios de produção anteriores ao atual constam como bloqueados na Vercel (commits `7a249e8` e `945f2cb`). O atual está no ar.

---

## 11. Não verificado

- **Uso real.** Nenhuma pessoa foi observada e não há telemetria de uso nesta análise.
- **Quem não é administrador.** Todas as telas foram abertas como administrador fictício.
- **Dados reais.** As telas com login usaram dados falsos. Posições em pixels variam com o volume.
- **`/agents/:id/alerts`:** com dados, a tela quebrou no ambiente de teste, provavelmente por causa do dado falso. Só foi avaliada vazia. NÃO VERIFICADO VISUALMENTE com dados.
- **`/agents/:id/versions/v/:versionId`:** a captura em 1366 saiu em branco e a de 1920, deslocada. Os achados valem só para 375 px.
- **Conteúdo extremo:** em 1366 px, 14 telas não terminaram de carregar (`/monitoring/metrics`, `/openclaw/templates`, `/security/forensic-snapshots`, `/security/pentest-findings`, `/security/risks`, `/security/vendors`, `/settings/budget`, `/simulation`, `/skills/composer`, `/smolagent`, `/synthetic-data`, `/tools`, `/voice`, `/webhook-events`); em 375 px, 8.
- **Listas vazias em `/rbac/*` e parte de `/security/*`:** o ambiente de teste mostrou "Acesso Restrito". Os achados de estado vazio nessas 14 telas vêm do código.
- **Tema claro:** medido em 1366 px (contraste e tamanhos); não foi revisado tela a tela.
- **Janelas, menus suspensos e abas internas:** só o que aparece ao abrir a tela foi capturado. Conteúdo de aba não inicial foi avaliado por código.
- **Envio de mensagem no chat e leitor de tela:** não testados.
- **iPhone e Android reais:** o celular foi simulado.
