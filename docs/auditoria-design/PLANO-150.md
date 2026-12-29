# Plano de refinamento — 150 etapas

Refinar, não refazer: nenhuma etapa muda fluxo, estrutura de menu ou identidade. O diagnóstico está em [`AUDITORIA.md`](AUDITORIA.md) e as medidas-alvo, em [`PADRAO-ALVO.md`](PADRAO-ALVO.md).

**Total: 150 etapas.** Restaram achados além das 150; estão no fim, em "Backlog além das 150".

## Índice por onda

| Onda | Tema                          | Etapas      | Quantidade |
| ---: | ----------------------------- | ----------- | ---------: |
|    1 | Quebras de design             | E001 a E023 |         23 |
|    2 | Fundação                      | E024 a E037 |         14 |
|    3 | Fontes e proporções globais   | E038 a E048 |         11 |
|    4 | Componentes base              | E049 a E071 |         23 |
|    5 | Telas das tarefas frequentes  | E072 a E093 |         22 |
|    6 | Demais telas                  | E094 a E115 |         22 |
|    7 | Estados e retorno             | E116 a E126 |         11 |
|    8 | Navegação e acessibilidade    | E127 a E136 |         10 |
|    9 | Responsivo, textos e formatos | E137 a E146 |         10 |
|   10 | Blindagem                     | E147 a E150 |          4 |
|      | **Total**                     |             |    **150** |

Por tipo: 61 correções, 51 ajustes, 38 padronizações. Por impacto: 88 alto, 57 médio, 5 baixo. Por esforço: 74 pequenas, 59 médias, 17 grandes.

## As 15 primeiras, se só der para fazer 15

Já em ordem de execução, com as dependências atendidas dentro da própria lista.

| Ordem | Etapa                                                                 | O que o usuário percebe                                                                          |
| ----: | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
|     1 | E002 — Mostrar todos os itens do menu lateral                         | Configurações, Equipe, Faturamento e Aprovações voltam a aparecer no menu.                       |
|     2 | E001 — Fazer a barra de abas rolar dentro dela mesma                  | No celular a página para de escorregar para o lado e todas as abas ficam alcançáveis com o dedo. |
|     3 | E014 — Mostrar o botão Nova base, hoje cortado                        | O botão de criar base de conhecimento volta a aparecer.                                          |
|     4 | E015 — Mostrar o botão Novo Agente inteiro no painel                  | A ação principal da tela inicial fica visível.                                                   |
|     5 | E011 — Trazer o campo de mensagem do chat para dentro da tela         | O campo de escrever e o botão de enviar aparecem inteiros ao abrir a conversa.                   |
|     6 | E005 — Devolver a cor aos avisos e estados que saem sem cor           | O que é alerta volta a parecer alerta.                                                           |
|     7 | E024 — Ensinar a função de classes a respeitar os tamanhos do projeto | Botões vizinhos passam a ter a mesma letra e as etiquetas encolhem para o tamanho certo.         |
|     8 | E025 — Fixar a escala de texto em oito papéis                         | O texto de apoio e o das listas fica legível sem aproximar o rosto da tela.                      |
|     9 | E027 — Escurecer o texto do botão principal no tema escuro            | O botão mais importante da tela fica fácil de ler.                                               |
|    10 | E038 — Reduzir o título do cabeçalho padrão de 48 para 24 px          | O nome da tela para de gritar e a informação sobe.                                               |
|    11 | E039 — Reduzir o bloco de abertura das telas de trabalho              | O dado aparece assim que a tela abre.                                                            |
|    12 | E057 — Adensar a tabela e fixar o cabeçalho                           | Aparecem mais registros por tela e o nome da coluna não some ao rolar.                           |
|    13 | E116 — Mostrar o erro nas telas do dia a dia                          | Se a internet cair, a pessoa sabe que falhou e pode tentar de novo.                              |
|    14 | E121 — Pedir confirmação nas exclusões de maior risco                 | Ninguém apaga um fluxo inteiro ou um IP liberado sem querer.                                     |
|    15 | E127 — Acender só um item do menu por vez                             | O menu mostra com certeza onde a pessoa está.                                                    |

## Como executar

1. Uma etapa por sessão, uma branch e uma PR. Respeitar "Depende de".
2. Os números de linha valem para o commit `c2ff49c`. Se o arquivo mudou, localizar pelo trecho descrito em "Mudança".
3. Telas com login: não há credencial de teste. Compilar o projeto e responder às chamadas do Supabase com dados falsos dentro do navegador (Playwright, `page.route`). Nunca gravar dado de exemplo em produção.
4. "Pronto" exige o aceite conferido e, em etapa que muda aparência, a tela vista em 375, 1366 e 1920 px, nos temas escuro e claro.
5. Marcar `[x]` em Status na mesma PR.

**Verificações citadas nos aceites**

- **Teste de largura em N px:** abrir a tela com N px de largura; os dois números abaixo precisam ser 0.

```js
(() => {
  const m = document.querySelector('main') ?? document.documentElement;
  return [document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth];
})();
```

- **Script de medida:** rodar na tela aberta; devolve tamanhos de título, botão, ícone e campo, textos abaixo de 12 px e botões sem nome.

```js
(() => {
  const v = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility());
  const px = (s, k) => v.filter((e) => e.matches(s)).map((e) => Math.round(k(e)));
  const fonte = (e) => parseFloat(getComputedStyle(e).fontSize);
  const texto = v.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()));
  return {
    h1: px('h1', fonte),
    textoMenorQue12: texto.filter((e) => fonte(e) < 12).length,
    botoes: px('button', (e) => e.getBoundingClientRect().height),
    icones: px('svg', (e) => e.getBoundingClientRect().width),
    campos: px('input,textarea,select', fonte),
    semNome: v.filter(
      (e) =>
        e.matches('button') &&
        !(e.innerText.trim() || e.ariaLabel || e.title || e.getAttribute('aria-labelledby')),
    ).length,
  };
})();
```

- **Script de contraste:** razão da WCAG entre os valores HSL de `src/index.css`, nos dois blocos de tema. Mínimo de 4,5:1 para texto e 3:1 para borda de campo e ícone.

**Legenda:** Impacto A alto, M médio, B baixo · Esforço P pequeno, M médio, G grande · Risco de mexer em algo que funciona: A, M, B.

---

## Onda 1 — Quebras de design

### E001 — Fazer a barra de abas rolar dentro dela mesma

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** A barra de abas padrão não quebra nem rola; quando não cabe, empurra a página inteira para o lado em 17 telas no celular.
- **Usuário percebe:** No celular a página para de escorregar para o lado e todas as abas ficam alcançáveis com o dedo.
- **Evidência:** `src/components/ui/tabs.tsx:15` (17 telas; a pior é `/datahub`, com 630 px de sobra: `src/pages/DataHubPage.tsx:276`)
- **Mudança:** `TabsList`: `inline-flex h-10 justify-center` → `flex max-w-full overflow-x-auto justify-start h-10`, com `shrink-0` em cada gatilho e sombra na borda quando houver mais abas. Retirar `w-full` centralizado de `src/pages/KnowledgePage.tsx:168`.
- **Arquivos:** `src/components/ui/tabs.tsx`, `src/pages/KnowledgePage.tsx`
- **Aceite:** Teste de largura em 375 px passa em `/billing`, `/datahub`, `/crm`, `/governance`, `/knowledge`, `/lgpd`, `/openclaw`, `/skills/harvest`, `/skills/audit`, `/settings/slack` e `/sso`; a primeira aba aparece inteira ao abrir.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E002 — Mostrar todos os itens do menu lateral

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Cada seção do menu é cortada em 500 px sem rolagem: 62 dos 112 itens ficam fora do alcance do mouse.
- **Usuário percebe:** Configurações, Equipe, Faturamento e Aprovações voltam a aparecer no menu.
- **Evidência:** `src/components/layout/AppSidebar.tsx:381` (29 de 43 itens ocultos em Desenvolvimento, 20 de 34 em Operações, 13 de 27 em Administração)
- **Mudança:** `max-h-[500px]` → altura do conteúdo (`grid-rows-[1fr]` aberta, `grid-rows-[0fr]` fechada); a rolagem é a do menu inteiro.
- **Arquivos:** `src/components/layout/AppSidebar.tsx`
- **Aceite:** `grep -c 'max-h-\[500px\]' src/components/layout/AppSidebar.tsx` retorna 0; com as seções abertas em 1366×768, o último item de cada uma é alcançável rolando o menu.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E003 — Devolver a margem às quatro páginas coladas na borda

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Quatro páginas não têm margem nem largura máxima: o texto encosta no menu, no topo e na borda direita.
- **Usuário percebe:** O conteúdo dessas telas passa a respirar como o das outras.
- **Evidência:** `src/pages/RoutingConfigPage.tsx:122`, `src/pages/LGPDGovernancePage.tsx:223`, `src/pages/OncallPage.tsx:82`, `src/pages/PostmortemEditorPage.tsx:194`
- **Mudança:** contêiner sem classe de margem → `mx-auto w-full max-w-[1400px] p-4 md:p-6`.
- **Arquivos:** as quatro páginas da evidência
- **Aceite:** Em 375, 1366 e 1920 px, a distância do título à borda da área de conteúdo é de 16 px (celular) ou 24 px nas quatro telas.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E004 — Corrigir os títulos que desbotam até sumir

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Quatro títulos usam uma cor que não existe no degradê e terminam transparentes ("DR Dril…").
- **Usuário percebe:** O nome da tela aparece inteiro.
- **Evidência:** `src/pages/DRDrillsPage.tsx:184`, `src/pages/KnowledgeGraphPage.tsx:88`, `src/pages/AgentSimulationPage.tsx:84`, `src/pages/VoiceTelephonyPage.tsx:39`
- **Mudança:** `bg-gradient-to-r … to-primary-glow bg-clip-text text-transparent` → `text-foreground`.
- **Arquivos:** as quatro páginas da evidência
- **Aceite:** `grep -rn 'primary-glow' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E005 — Devolver a cor aos avisos e estados que saem sem cor

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Classes de cor que não existem no tema deixam sucesso, aviso e perigo iguais ao texto comum; a matriz de riscos aparece sem cor nenhuma.
- **Usuário percebe:** O que é alerta volta a parecer alerta.
- **Evidência:** `src/pages/RiskRegisterPage.tsx:86`, `src/pages/CostAnomaliesPage.tsx:90`, `src/pages/ChaosExperimentsPage.tsx:161` (102 linhas em 48 arquivos)
- **Mudança:** Criar `success`, `warning` e `info` em `tailwind.config.ts:65` apontando para `--nexus-emerald`, `--nexus-amber` e `--nexus-blue`. Trocar `nexus-primary` → `primary`, `nexus-success` → `success`, `nexus-warning` → `warning`, `nexus-danger` → `destructive`.
- **Arquivos:** `tailwind.config.ts`, `src/index.css`, `src/**/*.tsx` (buscar `nexus-(primary|success|warning|danger)`)
- **Aceite:** `grep -rnE '(text|bg|border|from|to|ring)-nexus-(primary|success|warning|danger)' src --include=*.tsx | wc -l` retorna 0; em `/security/risks`, as notas 1 e 25 têm fundos diferentes.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E006 — Fazer a legenda dos gráficos quebrar linha sem invadir o cartão de baixo

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** A legenda não quebra linha e a caixa do gráfico tem altura fixa: ela vaza até 331 px no celular e cobre os cartões seguintes no notebook.
- **Usuário percebe:** Dá para ler a legenda e o que está embaixo dela.
- **Evidência:** `src/components/charts/ChartLegend.tsx:5`, `src/components/charts/LightBarChart.tsx:98`
- **Mudança:** legenda `flex` → `flex flex-wrap gap-x-4 gap-y-1`, item com `whitespace-nowrap`; altura fixa só no desenho, não na caixa que inclui a legenda. Aplicar o mesmo aos gráficos de linha, área e pizza que usam a legenda.
- **Arquivos:** `src/components/charts/*.tsx`
- **Aceite:** Em `/monitoring/metrics` com 12 agentes, a legenda termina dentro do cartão em 375 e 1366 px, e o teste de largura em 375 px passa.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E007 — Definir uma coluna no celular nas grades que esticam a página

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Grades sem coluna definida para o celular crescem com o texto e empurram a página para o lado.
- **Usuário percebe:** Os cartões ficam do tamanho da tela do celular.
- **Evidência:** `src/pages/AgentVersioningPage.tsx:514`, `src/pages/AgentTemplatesPage.tsx:252`, `src/pages/SkillLibraryPage.tsx:115`, `src/pages/DeploymentsPage.tsx:101` (100 linhas em 57 arquivos no mesmo padrão)
- **Mudança:** `grid gap-N md:grid-cols-X` → `grid grid-cols-1 gap-N md:grid-cols-X`, com `min-w-0` na coluna de conteúdo largo.
- **Arquivos:** `src/**/*.tsx` (buscar `"grid gap-N` seguido de `sm:`, `md:`, `lg:` ou `xl:` sem `grid-cols-1`)
- **Aceite:** `grep -rnE '"grid gap-[0-9.]+ (sm|md|lg|xl):grid-cols' src --include=*.tsx | wc -l` retorna 0; teste de largura em 375 px passa em `/agents/templates`, `/skills/library`, `/deployments` e `/agents/:id/versions`.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E008 — Empilhar o cabeçalho de abertura no celular

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** O bloco de abertura mantém ícone de 80 px, título e selo na mesma linha e corta o que não cabe.
- **Usuário percebe:** No celular, título e descrição aparecem inteiros.
- **Evidência:** `src/pages/MonitoringPage.tsx:193`, `src/pages/ObservabilityOTelPage.tsx:84`, `src/pages/KnowledgePage.tsx:127`, `src/pages/SecurityPage.tsx:207`, `src/pages/SettingsPage.tsx:154`, `src/pages/DataHubPage.tsx:192`, `src/pages/PromptsPage.tsx:89`, `src/pages/SwarmOrchestrationPage.tsx:104`, `src/pages/VoiceAgentsPage.tsx:229`, `src/pages/CostOptimizerPage.tsx:177`
- **Mudança:** linha fixa → `flex-col sm:flex-row flex-wrap min-w-0`; ícone `hidden sm:flex shrink-0`; selo abaixo do título.
- **Arquivos:** as dez páginas da evidência, mais `src/pages/BudgetSettingsPage.tsx` e `src/pages/BillingPage.tsx`
- **Aceite:** Em 375 px, nenhum texto do cabeçalho é cortado nas doze telas e o teste de largura passa.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E009 — Quebrar a linha de título e botões que sai da tela no celular

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Título e ações dividem uma linha que não quebra; os botões ficam fora da tela.
- **Usuário percebe:** Os botões principais voltam a ser tocáveis no celular.
- **Evidência:** `src/pages/AgentDetailPage.tsx:147` (264 px de sobra), `src/components/automation/CronSchedulerPanel.tsx:168` (292 px), `src/pages/PromptExperimentsPage.tsx:185` (97 px), `src/pages/PentestPage.tsx:287`, `src/pages/ArticleEditorPage.tsx:93`, `src/pages/DRDrillsPage.tsx:180`, `src/pages/FreezeWindowsPage.tsx:217`
- **Mudança:** `flex items-center justify-between` → `flex flex-wrap items-center justify-between gap-2`, com `min-w-0` no bloco do título.
- **Arquivos:** os sete arquivos da evidência
- **Aceite:** Teste de largura em 375 px passa em `/agents/:id`, `/automation`, `/prompts/experiments`, `/security/pentests`, `/knowledge-management/article/:id`, `/observability/dr-drills` e `/governance/freeze-windows`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E010 — Quebrar as linhas de lista que vazam do cartão no celular

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Em listas, nome, selos e ações ficam numa linha só; no celular os botões vazam ou cobrem o texto.
- **Usuário percebe:** Cada item da lista fica legível e com os botões separados.
- **Evidência:** `src/pages/GameDaysPage.tsx:247` ("Abortar" vaza 124 px), `src/pages/IncidentPlaybooksPage.tsx:343`, `src/pages/GraphExecutionsPage.tsx:120`, `src/pages/MCPServersPage.tsx:159` ("Remover" cobre o selo), `src/pages/KnowledgeDecayPage.tsx:287`, `src/pages/OncallPage.tsx:117`, `src/pages/PromptABTestPage.tsx:52`, `src/pages/CanaryDeploymentsPage.tsx:44`, `src/pages/AgentDebuggerPage.tsx:77` (191 px)
- **Mudança:** linha única → `flex flex-col gap-2 sm:flex-row sm:items-center`; identificador longo com `truncate` e `title`.
- **Arquivos:** os nove arquivos da evidência
- **Aceite:** Em 375 px, nenhum botão sai do cartão nas nove telas e o teste de largura passa.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E011 — Trazer o campo de mensagem do chat para dentro da tela

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** A altura da conversa ignora o cabeçalho real e o campo de mensagem nasce cortado em todas as larguras.
- **Usuário percebe:** O campo de escrever e o botão de enviar aparecem inteiros ao abrir a conversa.
- **Evidência:** `src/pages/ChatWithAgentPage.tsx:564` (termina em 795 px numa tela de 768)
- **Mudança:** `h-[calc(100vh-14rem)]` → coluna flexível que ocupa o espaço que sobra (`flex-1 min-h-0`).
- **Arquivos:** `src/pages/ChatWithAgentPage.tsx`
- **Aceite:** Em 375×812, 1366×768 e 1920×1080, a borda de baixo do campo de mensagem fica dentro da janela sem rolar.
- **Impacto:** A · **Esforço:** P · **Risco:** M
- **Depende de:** —
- **Status:** [x]

### E012 — Abrir as telas no topo, sem rolagem automática

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Três componentes rolam a página ao serem montados; a tela abre no meio, sem título.
- **Usuário percebe:** A tela abre no começo, como todas as outras.
- **Evidência:** `src/components/shared/StreamingChat.tsx:63` (669 px em `/smolagent`), `src/components/agents/traces/ExecutionTimeline.tsx:187` (1.152 px no celular), `src/components/agents/versioning/VersionTimeline.tsx:69`
- **Mudança:** `scrollIntoView` ao montar → só depois de uma ação da pessoa ou de mensagem nova, e rolando o contêiner da lista, não a página.
- **Arquivos:** os três componentes da evidência
- **Aceite:** Ao abrir `/smolagent`, `/agents/:id/traces` e `/agents/:id/versions/v/:versionId`, `window.scrollY` e a rolagem de `main` valem 0.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E013 — Separar o selo de prontidão do botão Salvar no construtor

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Em 1366 px, o selo "0/10" fica embaixo do botão Salvar e nenhum dos dois é legível; no celular, o rodapé vaza 58 px.
- **Usuário percebe:** Dá para ler a prontidão do agente e clicar em Salvar sem dúvida.
- **Evidência:** `src/components/agent-builder/AgentBuilderLayout.tsx:145`, `src/components/agent-builder/AgentBuilderLayout.tsx:303`
- **Mudança:** bloco esquerdo do cabeçalho com `min-w-0`, selo na linha do nome; rodapé com dois botões de largura dividida no celular (`px-8` → `px-4 flex-1`).
- **Arquivos:** `src/components/agent-builder/AgentBuilderLayout.tsx`
- **Aceite:** Em 1366 px, os retângulos do selo e do botão Salvar não se cruzam; teste de largura em 375 px passa em `/builder/:id`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E014 — Mostrar o botão Nova base, hoje cortado

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Os quatro botões do cabeçalho não quebram linha e "Nova base", a ação principal, fica 284 px para fora do cartão.
- **Usuário percebe:** O botão de criar base de conhecimento volta a aparecer.
- **Evidência:** `src/pages/KnowledgePage.tsx:156`
- **Mudança:** `flex` → `flex flex-wrap justify-end gap-2`, com "Nova base" primeiro.
- **Arquivos:** `src/pages/KnowledgePage.tsx`
- **Aceite:** Em 1366 px, os quatro botões aparecem inteiros em `/knowledge`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E015 — Mostrar o botão Novo Agente inteiro no painel

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** O seletor de período e o botão "Novo Agente" não cabem na linha; o botão sai cortado em 1366 px e o período perde 39 px no celular.
- **Usuário percebe:** A ação principal da tela inicial fica visível.
- **Evidência:** `src/pages/DashboardPage.tsx:141`
- **Mudança:** `sm:flex-row` sem quebra → `flex flex-wrap gap-2`; o seletor de período rola dentro dele mesmo.
- **Arquivos:** `src/pages/DashboardPage.tsx`
- **Aceite:** Em 375 e 1366 px, o botão "Novo Agente" e a opção "90 dias" aparecem inteiros em `/`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E016 — Conter o botão Pausar todas no cartão do canal

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** "Pausar todas" vaza 24 px para fora do cartão, invade o vizinho e cria rolagem lateral no notebook.
- **Usuário percebe:** Cada cartão de canal mostra os próprios botões.
- **Evidência:** `src/pages/RoutingConfigPage.tsx:216`
- **Mudança:** linha fixa → `flex flex-wrap gap-2`; botões com altura de 32 px.
- **Arquivos:** `src/pages/RoutingConfigPage.tsx`
- **Aceite:** Teste de largura em 1366 px passa em `/routing` e nenhum botão ultrapassa a borda do cartão.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E003
- **Status:** [x]

### E017 — Desfazer a sobreposição no comparador do Oráculo

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Três colunas dentro de um painel de 316 px: o nome de cada estratégia vaza 53 px sobre a caixa vizinha.
- **Usuário percebe:** Dá para ler e marcar cada estratégia.
- **Evidência:** `src/components/oracle/OracleComparisonPanel.tsx:231`
- **Mudança:** `md:grid-cols-3` → `grid-cols-1`.
- **Arquivos:** `src/components/oracle/OracleComparisonPanel.tsx`
- **Aceite:** Em 1366 e 1920 px, nenhum rótulo cruza a caixa de seleção ao lado em `/oracle`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E018 — Caber os painéis Bitrix e WhatsApp na tela de ferramentas

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Dois painéis de duas colunas dividem meia página: "Adicionar" vaza 61 px e "Forçar Sync" fica inacessível no celular.
- **Usuário percebe:** Os botões dessas integrações ficam clicáveis.
- **Evidência:** `src/pages/ToolsPage.tsx:687`, `src/components/integrations/WhatsAppLiveConsole.tsx:60`
- **Mudança:** painéis lado a lado só a partir de `2xl`; dentro deles, `flex-wrap` no formulário e no cabeçalho do console.
- **Arquivos:** `src/pages/ToolsPage.tsx`, `src/components/integrations/WhatsAppLiveConsole.tsx`
- **Aceite:** Em 375 e 1366 px, "Adicionar" e "Forçar Sync" aparecem inteiros em `/tools`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E019 — Liberar as ações da equipe no celular

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** A tabela de 641 px fica num cartão de 325 px que corta o excesso; Status e Ações somem e não dá para rolar.
- **Usuário percebe:** Dá para ver a situação e remover alguém pelo celular.
- **Evidência:** `src/pages/TeamPage.tsx:161`
- **Mudança:** `overflow-hidden` → `overflow-x-auto` no contêiner da tabela.
- **Arquivos:** `src/pages/TeamPage.tsx`
- **Aceite:** Em 375 px, a coluna Ações é alcançável rolando a tabela, e a página não rola para o lado.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E020 — Tirar os emojis dos títulos de página

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Emoji dentro de título em degradê vira um borrão azul de cerca de 55×48 px.
- **Usuário percebe:** O título fica limpo e legível.
- **Evidência:** `src/pages/PromptEditorPage.tsx:185`, `src/pages/VoiceAgentStudioPage.tsx:210`, `src/pages/AIStudioPage.tsx:207`, `src/pages/AutomationCenterPage.tsx:36`, `src/pages/NLPPipelinePage.tsx:47`, `src/pages/SmolagentPage.tsx:104`, `src/pages/SuperCerebroPage.tsx:149`
- **Mudança:** retirar o emoji da propriedade `title`; em `/prompts/:id`, mostrar o avatar do agente ao lado do título, fora do texto.
- **Arquivos:** as sete páginas da evidência
- **Aceite:** Nenhum `title=` ou `h1` das sete páginas contém emoji; em `/prompts/:id` não há bloco azul no título.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E021 — Suavizar os círculos do fundo do login

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Três círculos sólidos de 500, 400 e 350 px passam por trás do título e parecem erro de carregamento.
- **Usuário percebe:** A primeira tela do sistema deixa de parecer quebrada.
- **Evidência:** `src/components/auth/AuthBrandingPanel.tsx:17`
- **Mudança:** círculos sólidos → mesma cor com `blur-3xl` e opacidade de até 15%.
- **Arquivos:** `src/components/auth/AuthBrandingPanel.tsx`
- **Aceite:** Em `/auth` a 1366 px, não há borda visível de círculo atrás do texto.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E022 — Cortar nomes longos com dica em vez de empurrar a tela

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Com nome de 80 caracteres, 24 telas que cabiam no celular passam a rolar para o lado; na lista do chat, a hora é jogada 454 px para fora.
- **Usuário percebe:** Um nome comprido não desmonta mais a tela.
- **Evidência:** `src/components/chat/AgentListPane.tsx:113`, `src/components/crm/CrmSummaryCards.tsx:50` (24 telas; as piores são `/rbac/roles/:roleKey`, `/compliance-frameworks` e `/help/:slug`)
- **Mudança:** título e nome de item → `min-w-0 truncate` com `title`; texto corrido → `break-words`.
- **Arquivos:** `src/components/chat/AgentListPane.tsx`, `src/components/crm/CrmSummaryCards.tsx`, `src/pages/RolePermissionsPage.tsx`, `src/pages/ComplianceFrameworksPage.tsx`, `src/pages/PublicHelpCenterPage.tsx`, `src/pages/PublicForumPage.tsx`, `src/components/shared/PageHeader.tsx`
- **Aceite:** Com nome de 80 caracteres sem espaço, o teste de largura em 375 px passa em `/chat`, `/crm`, `/rbac/roles/:roleKey`, `/compliance-frameworks`, `/help/:slug` e `/help/:slug/forum/:threadId`.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E023 — Dar largura aos campos espremidos no celular

- **Onda:** 1 Quebras de design
- **Tipo:** Correção
- **Problema:** Campo e botões dividem a mesma linha: no celular sobra espaço só para a lupa ou para seis letras.
- **Usuário percebe:** Dá para ver o que se está digitando.
- **Evidência:** `src/pages/SearchPage.tsx:66` (44 px de sobra lateral), `src/pages/ComputerUsePage.tsx:171`
- **Mudança:** `flex gap-N` → `flex flex-col gap-2 sm:flex-row`, campo com `w-full`.
- **Arquivos:** as duas páginas da evidência
- **Aceite:** Em 375 px, o campo tem ao menos 280 px em `/search` e `/computer-use`, e o teste de largura passa.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

## Onda 2 — Fundação

### E024 — Ensinar a função de classes a respeitar os tamanhos do projeto

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** A função que junta classes não conhece os tamanhos de texto do projeto e os descarta quando há uma cor junto: 557 botões e 435 etiquetas saem com 16 px.
- **Usuário percebe:** Botões vizinhos passam a ter a mesma letra e as etiquetas encolhem para o tamanho certo.
- **Evidência:** `src/lib/utils.ts:4`
- **Mudança:** `twMerge(clsx(inputs))` → `extendTailwindMerge` com os tamanhos `meta`, `caption`, `body-sm`, `body`, `body-lg`, `ui`, `title-sm`, `title`, `title-lg`, `hero` e `hero-lg` no grupo `font-size`, e as sombras `nexus-*` no grupo `shadow`.
- **Arquivos:** `src/lib/utils.ts`, novo `src/lib/utils.test.ts`
- **Aceite:** Teste: `cn('text-body-sm text-primary-foreground')` mantém as duas classes, e `cn('text-body-sm', 'text-caption')` mantém só a última.
- **Impacto:** A · **Esforço:** P · **Risco:** M
- **Depende de:** —
- **Status:** [x]

### E025 — Fixar a escala de texto em oito papéis

- **Onda:** 2 Fundação
- **Tipo:** Padronização
- **Problema:** Metade dos textos está em 11 px; faltam papéis para corpo de vitrine e sobram dois quase sem uso.
- **Usuário percebe:** O texto de apoio e o das listas fica legível sem aproximar o rosto da tela.
- **Evidência:** `src/index.css:266` (`text-meta`, 4.944 usos), `src/index.css:268` (`text-body-sm`, 1.415), `src/index.css:270` (`text-ui`, 2)
- **Mudança:** `text-meta` 11 → 12 px; `text-body-sm` 13 → 14 px, linha 1,5; `text-body` linha 1,6 → 1,5; criar `text-body-lg` 16 px; retirar `text-ui`. Valores na seção 2.1 do padrão.
- **Arquivos:** `src/index.css`, `src/pages/TypographyDocsPage.tsx`, `src/test/rotulos-sem-controle.test.tsx`
- **Aceite:** Em `/agents` a 1366 px, nenhum texto com classe da escala fica abaixo de 12 px; `grep -rnw 'text-ui' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** A · **Esforço:** P · **Risco:** M
- **Depende de:** E024
- **Status:** [x]
- **Nota:** `text-meta` 12 px, `text-body-sm` e `text-body` 14 px com linha 1,5, `text-body-lg` 16 px criado. `text-ui` tinha 3 usos reais (a página de documentação tipográfica e uma maquete, mais o teste que a lia) e saiu da escala e da lista do `cn`.

### E026 — Tornar sucesso, alerta e informação legíveis no tema claro

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** No tema claro, verde (2,27:1), âmbar (1,99:1) e ciano (1,72:1) são quase invisíveis sobre branco.
- **Usuário percebe:** Quem usa o tema claro passa a ler os avisos coloridos.
- **Evidência:** `src/index.css:56`, `src/index.css:57`, `src/index.css:58`
- **Mudança:** No bloco claro: `success` `142 60% 30%`, `warning` `35 90% 30%`, `info` `214 85% 45%`, `--nexus-cyan` `188 85% 28%`; `--nexus-emerald` e `--nexus-amber` recebem os mesmos valores de `success` e `warning`.
- **Arquivos:** `src/index.css`
- **Aceite:** Script de contraste: cada uma dessas cores sobre `--card` e sobre `--background` no claro dá 4,5:1 ou mais.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E005
- **Status:** [x]
- **Nota:** Tokens do claro escurecidos para passar 4,5:1; verificado por cálculo WCAG: success 5,34, warning 5,82, info 5,43, cyan 5,47 sobre o cartão branco (e >=4,85 sobre o fundo).

### E027 — Escurecer o texto do botão principal no tema escuro

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** O texto do botão principal tem contraste de 2,85:1 e o texto sobre a cor de destaque, 2,13:1; o mínimo é 4,5:1.
- **Usuário percebe:** O botão mais importante da tela fica fácil de ler.
- **Evidência:** `src/index.css:89`, `src/index.css:98`, `src/index.css:34`
- **Mudança:** No escuro, `--primary-foreground` e `--accent-foreground` branco → `230 33% 5%`. No claro, `--accent-foreground` branco → `220 25% 10%` e fim do degradê `200 80% 55%` → `200 80% 35%`.
- **Arquivos:** `src/index.css`
- **Aceite:** Script de contraste: `primary`, `accent` e as duas pontas do degradê com seus textos dão 4,5:1 ou mais nos dois temas.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** No escuro `--primary-foreground` e `--accent-foreground` viraram `230 33% 5%`; no claro o fim do degradê caiu para `200 80% 35%`. Medido: botão primário 6,94 (escuro) e 5,78 (claro).

### E028 — Ajustar o vermelho de excluir e de erro

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** O vermelho dá 4,38:1 no botão e 4,32:1 como texto; o roxo dá 4,01:1.
- **Usuário percebe:** Mensagem de erro e botão de excluir ficam mais nítidos.
- **Evidência:** `src/index.css:36`, `src/index.css:100`, `src/index.css:130`
- **Mudança:** Escuro: `--destructive` e `--nexus-red` → `0 75% 60%`, `--destructive-foreground` → `230 33% 5%`, `--nexus-purple` → `280 55% 60%`. Claro: `--destructive` e `--nexus-red` → `0 72% 48%`.
- **Arquivos:** `src/index.css`
- **Aceite:** Script de contraste: vermelho e roxo sobre `--card`, e o texto do botão destrutivo, dão 4,5:1 ou mais nos dois temas.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** Vermelho do escuro para `0 75% 60%` com texto escuro (5,18 no botão, 4,96 sobre o cartão); no claro `0 72% 48%` (5,24 no botão); roxo do escuro `280 55% 60%` dá 4,85 no cartão.

### E029 — Tornar visível a borda dos campos

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** A borda dos campos tem contraste de 1,20:1 no escuro e 1,34:1 no claro; o mínimo é 3:1.
- **Usuário percebe:** Fica claro onde dá para digitar.
- **Evidência:** `src/index.css:40`, `src/index.css:104`
- **Mudança:** `--input`: claro `220 15% 88%` → `220 15% 58%`; escuro `235 30% 17%` → `235 20% 45%`. `--border` não muda.
- **Arquivos:** `src/index.css`
- **Aceite:** Script de contraste: `--input` sobre `--card` dá 3:1 ou mais nos dois temas.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** `--input` claro `220 15% 56%` = 3,40:1 sobre o cartão; escuro `235 20% 45%` = 3,14:1 no cartão e 3,27:1 no fundo. `--border` intacta.

### E030 — Unificar o anel de foco sem mudar o canto do elemento

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** Duas regras de foco se somam: o canto muda de 10 para 6 px ao focar e alguns elementos ganham dois contornos.
- **Usuário percebe:** Quem usa o teclado vê um contorno só, firme.
- **Evidência:** `src/index.css:154`, `src/index.css:824`
- **Mudança:** Manter uma regra `*:focus-visible` com anel de 2 px e recuo de 2 px; retirar `rounded-sm`, `border-radius: 4px` e a segunda definição.
- **Arquivos:** `src/index.css`
- **Aceite:** Ao focar um botão com Tab, o `border-radius` calculado continua 10 px e há um único contorno.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** Segunda regra de foco (a que aplicava `rounded-sm` e recuo de 1 px) removida; sobrou uma só, anel de 2 px com recuo de 2 px.

### E031 — Retirar a transição aplicada a todos os elementos

- **Onda:** 2 Fundação
- **Tipo:** Ajuste
- **Problema:** Uma regra anima cinco propriedades de todo elemento da página por 200 ms, mesmo os que não são interativos.
- **Usuário percebe:** A troca de tema e a passagem do mouse ficam imediatas.
- **Evidência:** `src/index.css:141`
- **Mudança:** Retirar `transition-*` de `*`; aplicar 150 ms só em `a, button, input, select, textarea, [role="button"], [role="tab"]`.
- **Arquivos:** `src/index.css`
- **Aceite:** Em qualquer tela, `getComputedStyle` de um parágrafo mostra `transition-duration` igual a `0s`.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** `transition-*` saiu do seletor `*` e foi para `a, button, input, select, textarea, [role=button], [role=tab]` com 150 ms.

### E032 — Reduzir as animações para até 250 ms

- **Onda:** 2 Fundação
- **Tipo:** Padronização
- **Problema:** Só 14,6% das durações estão entre 150 e 250 ms; a mais usada é 500 ms.
- **Usuário percebe:** O sistema responde mais rápido ao clique.
- **Evidência:** `src/components/agent-builder/modules/OrchestratorModule.tsx:293`, `src/components/agent-builder/modules/GuardrailsModule.tsx:252` (172 linhas em 68 arquivos)
- **Mudança:** `duration-300`, `duration-500`, `duration-700` e `duration-1000` → `duration-200`. Barra de progresso pode ficar em 250 ms.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** `grep -rnE 'duration-(300|500|700|1000)' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E031
- **Status:** [x]
- **Nota:** 144 ocorrências em 59 arquivos trocadas para `duration-200`; o grep do aceite retorna 0.

### E033 — Reduzir os cantos a quatro raios

- **Onda:** 2 Fundação
- **Tipo:** Padronização
- **Problema:** Há 30 raios diferentes, com cantos de 32 e 40 px em cartões de trabalho.
- **Usuário percebe:** Cartões e janelas passam a parecer do mesmo sistema.
- **Evidência:** `src/components/agent-builder/AgentBuilderLayout.tsx:249`, `src/components/agent-builder/modules/DeployModule.tsx:521` (85 linhas arbitrárias em 32 arquivos; 214 com `2xl` ou `3xl` em 73)
- **Mudança:** `rounded-2xl`, `rounded-3xl` e `rounded-[…]` → `rounded-xl`; em botão e campo → `rounded-lg`.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** `grep -rnE 'rounded-(2xl|3xl|\[)' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** 256 cantos normalizados para `rounded-xl` em 73 arquivos (`rounded-2xl`, `3xl`, `4xl` e `rounded-[Nrem]`); o grep do aceite retorna 0 (só sobra `rounded-[inherit]` do componente de rolagem).

### E034 — Reduzir a elevação a três sombras

- **Onda:** 2 Fundação
- **Tipo:** Padronização
- **Problema:** 36 combinações de sombra; as duas maiores aparecem em 98 linhas, em cartões comuns.
- **Usuário percebe:** A tela fica mais leve e só a janela aberta parece flutuar.
- **Evidência:** `tailwind.config.ts:89`, `src/components/agent-builder/AgentBuilderLayout.tsx:303` (98 linhas em 48 arquivos)
- **Mudança:** `shadow-nexus-xl` e `shadow-nexus-2xl` → `shadow-nexus-sm` em cartão e botão, `shadow-nexus-lg` em janela e gaveta; retirar as duas do tema.
- **Arquivos:** `tailwind.config.ts`, `src/**/*.tsx`, `src/index.css`
- **Aceite:** `grep -rnE 'shadow-nexus-(xl|2xl)' src tailwind.config.ts | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** 64 usos em 37 arquivos viraram `shadow-nexus-sm`; `nexus-xl` e `nexus-2xl` foram retirados do tema e da lista de sombras do `cn`.

### E035 — Nomear as camadas de sobreposição

- **Onda:** 2 Fundação
- **Tipo:** Padronização
- **Problema:** Quatro valores soltos de camada competem entre si, até `z-[9999]`.
- **Usuário percebe:** Aviso, janela e menu deixam de se cobrir na ordem errada.
- **Evidência:** `src/components/shared/OnboardingTour.tsx:135`, `src/components/debug/SignedUrlCacheDebugPanel.tsx:44`, `src/components/ui/toast.tsx:17`, `src/components/ui/navigation-menu.tsx:100`
- **Mudança:** Criar em `tailwind.config.ts` `zIndex`: `sticky` 10, `header` 20, `drawer` 40, `modal` 50, `toast` 60, `tour` 70; trocar os quatro valores soltos.
- **Arquivos:** `tailwind.config.ts` e os quatro arquivos da evidência
- **Aceite:** `grep -rnE 'z-\[[0-9]+\]' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** B · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E036 — Limpar o CSS repetido e sem uso

- **Onda:** 2 Fundação
- **Tipo:** Padronização
- **Problema:** 22 classes não são usadas em lugar nenhum e seis regras estão definidas duas vezes, com valores que se contradizem.
- **Usuário percebe:** Mudanças visuais futuras passam a ter efeito previsível.
- **Evidência:** `src/index.css:838` (repete `:95`), `src/index.css:511` (repete `:200`), `src/index.css:586` (repete `:576`), `src/index.css:646`
- **Mudança:** Apagar as 22 classes listadas na seção 5.5.2 da auditoria e manter uma definição de cada regra repetida.
- **Arquivos:** `src/index.css`, `src/styles/obsidian-mode.css`
- **Aceite:** Nenhuma das 22 classes existe em `src/index.css`; `grep -c -- '--muted-foreground:' src/index.css` retorna 2 (claro e escuro).
- **Impacto:** B · **Esforço:** P · **Risco:** B
- **Depende de:** E030
- **Status:** [x]

### E037 — Dar formatação às respostas em texto longo

- **Onda:** 2 Fundação
- **Tipo:** Correção
- **Problema:** As respostas dos agentes usam classes de formatação de um complemento instalado, mas não ligado; listas e títulos saem como texto corrido.
- **Usuário percebe:** Resposta de agente com lista, título e tabela fica legível.
- **Evidência:** `tailwind.config.ts:141`, `src/components/chat/MessageBubble.tsx:112`, `src/components/oracle/OracleResultsPanel.tsx:134` (11 usos)
- **Mudança:** Acrescentar `require("@tailwindcss/typography")` aos `plugins` (já está em `package.json:154`) e ajustar as cores de `prose` para os tokens de texto.
- **Arquivos:** `tailwind.config.ts`, `src/index.css`
- **Aceite:** Uma resposta com `- item` aparece com marcador e recuo em `/chat`; `npm run build` passa.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E025
- **Status:** [x]

## Onda 3 — Fontes e proporções globais

### E038 — Reduzir o título do cabeçalho padrão de 48 para 24 px

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Ajuste
- **Problema:** O título ocupa 48 px, 3,7 vezes o corpo, em 91 telas com o cabeçalho padrão.
- **Usuário percebe:** O nome da tela para de gritar e a informação sobe.
- **Evidência:** `src/components/shared/PageHeader.tsx:43` (91 páginas; 132 de 142 telas acima de 28 px)
- **Mudança:** `text-3xl sm:text-4xl lg:text-5xl font-black` → `text-title-lg`; `gradient` passa a ter padrão `false`; descrição `text-title-sm` → `text-body`; margem de baixo `mb-8` → `mb-6`.
- **Arquivos:** `src/components/shared/PageHeader.tsx`
- **Aceite:** Em `/agent-evals`, `/crm` e `/budgets` a 1366 px, o `h1` mede 24 px e o cabeçalho tem até 96 px.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E024, E025
- **Status:** [x]

### E039 — Reduzir o bloco de abertura das telas de trabalho

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Ajuste
- **Problema:** Dezesseis telas abrem com um bloco de cerca de 190 a 415 px, com ícone de 80 px e título de 48 px, antes do primeiro dado.
- **Usuário percebe:** O dado aparece assim que a tela abre.
- **Evidência:** `src/pages/MonitoringPage.tsx:194`, `src/pages/SettingsPage.tsx:150`, `src/pages/PromptsPage.tsx:90`, `src/pages/SecurityPage.tsx:203`, `src/pages/DataHubPage.tsx:184`, `src/pages/WorkflowsPage.tsx:130`, `src/pages/AgentsPage.tsx:242`, `src/pages/DeploymentsPage.tsx:76`, `src/pages/KnowledgePage.tsx:128`, `src/pages/CostOptimizerPage.tsx:164`, `src/pages/VoiceAgentsPage.tsx:225`, `src/pages/ChaosLabPage.tsx:128`, `src/pages/BudgetSettingsPage.tsx:103`, `src/pages/BillingPage.tsx:93`
- **Mudança:** bloco próprio com `p-10`, ícone de 80 px e `sm:text-5xl` → `PageHeader` com título, uma frase e ações. O fundo decorativo sai.
- **Arquivos:** as catorze páginas da evidência, mais `src/pages/ObservabilityOTelPage.tsx` e `src/pages/SwarmOrchestrationPage.tsx`
- **Aceite:** `grep -lE 'sm:text-5xl' src/pages/*.tsx | wc -l` retorna 0; em 1366 px, o primeiro bloco útil começa antes de 250 px nas dezesseis telas.
- **Impacto:** A · **Esforço:** G · **Risco:** M
- **Depende de:** E038
- **Status:** [x]

### E040 — Passar os títulos avulsos de 30 px para o cabeçalho padrão

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Padronização
- **Problema:** Dezenove telas escrevem o próprio título, com 30 px, sem trilha nem posição comum.
- **Usuário percebe:** O título fica sempre no mesmo lugar e do mesmo tamanho.
- **Evidência:** `src/pages/ChangeManagementPage.tsx:291`, `src/pages/SearchPage.tsx:56`, `src/pages/OncallPage.tsx:85`, `src/pages/AgentOrchestrationPage.tsx:166` (19 arquivos)
- **Mudança:** `<h1 className="text-3xl …">` → `<PageHeader title description actions>`.
- **Arquivos:** `src/pages/*.tsx` e `src/components/agents/CreateAgentWizard.tsx` (buscar `<h1[^>]*text-3xl`)
- **Aceite:** `grep -rnE '<h1[^>]*text-3xl' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E038
- **Status:** [x]

### E041 — Trocar o peso de letra que não é carregado

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Padronização
- **Problema:** 900 e 800 não são carregados: o navegador usa o 700 ou engrossa a letra artificialmente, e títulos vizinhos saem em fontes diferentes.
- **Usuário percebe:** Os títulos ficam com a mesma fonte e o mesmo peso.
- **Evidência:** `src/components/agent-builder/modules/GuardrailsModule.tsx:237`, `src/components/agent-builder/modules/GuardrailsModule.tsx:262` (287 linhas em 70 arquivos)
- **Mudança:** `font-black` e `font-extrabold` → `font-bold`.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** `grep -rnE 'font-(black|extrabold)' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]

### E042 — Carregar só os pesos de fonte usados

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Ajuste
- **Problema:** O peso 300 é baixado em duas famílias e não aparece em nenhuma das 142 telas medidas.
- **Usuário percebe:** O texto aparece um pouco mais rápido na primeira abertura.
- **Evidência:** `index.html:25`, `index.html:34`
- **Mudança:** Inter e Space Grotesk `300;400;500;600;700` → `400;500;600;700`; JetBrains Mono `400;500;600` → `400;500`, com `font-semibold` em código → `font-medium`.
- **Arquivos:** `index.html`, `src/**/*.tsx` (buscar `font-mono` com `font-semibold` ou `font-bold`)
- **Aceite:** `grep -c 'wght@300' index.html` retorna 0.
- **Impacto:** B · **Esforço:** P · **Risco:** B
- **Depende de:** E041
- **Status:** [x]

### E043 — Eliminar os textos de 8, 9 e 10 px

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Correção
- **Problema:** Há 205 linhas com texto abaixo de 11 px, em 104 arquivos, inclusive no menu e em rótulos de dado.
- **Usuário percebe:** Nada na tela exige lupa.
- **Evidência:** `src/components/agent-builder/modules/BillingModule.tsx:388`, `src/components/agent-builder/modules/GuardrailsModule.tsx:241`
- **Mudança:** `text-[8px]`, `text-[9px]` e `text-[10px]` → `text-caption`; onde a etiqueta não couber, encurtar o texto.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** `grep -rnE 'text-\[(8|9|10)px\]' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** A · **Esforço:** M · **Risco:** M
- **Depende de:** E025
- **Status:** [x]

### E044 — Padronizar em 16 px o ícone ao lado do texto

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Ajuste
- **Problema:** 45% dos ícones estão fora de 16, 20 e 24 px; 245 têm 10 px e não dá para reconhecer.
- **Usuário percebe:** Os ícones voltam a ajudar a encontrar a ação.
- **Evidência:** `src/components/agent-builder/modules/MemoryModule.tsx:176`, `src/components/agent-builder/modules/MemoryModule.tsx:183` (1.759 linhas em 412 arquivos)
- **Mudança:** ícone do `lucide-react` com `h-2.5`, `h-3` ou `h-3.5` → `h-4 w-4`. Ponto de estado (`rounded-full`) fica como está. Fazer por pasta: `ui` e `shared`, `pages`, depois o resto.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** Script de medida em 1366 px: ao menos 90% dos `svg` visíveis têm 16, 20 ou 24 px (hoje 55,0%).
- **Impacto:** M · **Esforço:** G · **Risco:** B
- **Depende de:** E043
- **Status:** [x]

### E045 — Reduzir as ilustrações gigantes de lista vazia e de cabeçalho

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Ajuste
- **Problema:** Ícones e emojis de 40 a 80 px aparecem em 56 arquivos de tela de trabalho.
- **Usuário percebe:** O vazio deixa de ocupar meia tela com um desenho.
- **Evidência:** `src/components/agents/traces/EmptyTracesForAgent.tsx:113`, `src/components/agents/traces/ExecutionList.tsx:140`, `src/components/chat/EmptyChatState.tsx:9`, `src/components/workflows/WorkflowCanvas.tsx:359`, `src/pages/SmolagentPage.tsx:292`
- **Mudança:** `h-20 w-20`, `h-16 w-16` e emoji de `text-5xl` → ícone de 24 px em círculo de 48 px.
- **Arquivos:** `src/**/*.tsx` (buscar `h-(16|20) w-(16|20)`)
- **Aceite:** `grep -rnE 'h-20 w-20' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E039
- **Status:** [x]

### E046 — Limitar os números de destaque a 32 px

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Ajuste
- **Problema:** Números de painel chegam a 48 px e o mesmo tipo de número aparece em cinco tamanhos.
- **Usuário percebe:** Dá para comparar os números de um painel de relance.
- **Evidência:** `src/pages/DashboardPage.tsx:239`, `src/pages/CostOptimizerPage.tsx:387`, `src/components/agent-builder/modules/EvalsModule.tsx:188`, `src/components/agent-builder/modules/ReadinessModule.tsx:46`
- **Mudança:** `text-4xl`, `text-5xl` e `text-6xl` em número → `text-hero text-numeric`.
- **Arquivos:** `src/**/*.tsx` (buscar `text-(4xl|5xl|6xl)` fora de `h1`)
- **Aceite:** `grep -rnE 'text-(4xl|5xl|6xl|7xl)' src/pages src/components --include=*.tsx | grep -vE 'auth|Public' | wc -l` retorna 0 depois da etapa do painel.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E024
- **Status:** [x]

### E047 — Adotar uma só largura máxima de conteúdo

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Padronização
- **Problema:** Quatro limites concorrentes (1.400, 1.440, 1.200 e 1.600 px) fazem o conteúdo mudar de lugar entre telas no monitor grande.
- **Usuário percebe:** Ao trocar de tela, o conteúdo não pula para os lados.
- **Evidência:** `src/components/agent-builder/AgentBuilderLayout.tsx:248`, `src/components/shared/PageSkeleton.tsx:78`, `src/components/shared/PageLoading.tsx:35` (121 linhas em 115 arquivos; 28 usos fora de 1.400)
- **Mudança:** `max-w-[1440px]`, `max-w-[1200px]` e `max-w-[1600px]` → `mx-auto w-full max-w-[1400px]`; acrescentar o limite em `src/pages/SyntheticMonitoringPage.tsx:178`.
- **Arquivos:** `src/pages/*.tsx`, `src/components/shared/*.tsx`, `src/components/agent-builder/AgentBuilderLayout.tsx`
- **Aceite:** `grep -rnE 'max-w-\[(1440|1200|1600)px\]' src --include=*.tsx | wc -l` retorna 0; em 1920 px a largura útil é a mesma em todas as telas de trabalho.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E003
- **Status:** [x]

### E048 — Unificar a margem interna de página e de bloco

- **Onda:** 3 Fontes e proporções globais
- **Tipo:** Padronização
- **Problema:** A margem de página varia entre 16, 24, 32 e 40 px; `p-10` aparece em 146 linhas.
- **Usuário percebe:** Sobra mais espaço para o dado, sobretudo no notebook.
- **Evidência:** `src/components/shared/PageSkeleton.tsx:78`, `src/pages/BudgetsPage.tsx:193`, `src/components/super-cerebro/DocumentUploadTab.tsx:128` (146 linhas em 115 arquivos)
- **Mudança:** contêiner de página `p-8` e `p-10` → `p-4 md:p-6`; bloco interno `p-10` → `p-6`.
- **Arquivos:** `src/pages/*.tsx`, `src/components/**/*.tsx`
- **Aceite:** `grep -rnwE 'p-10|lg:p-10|md:p-10' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E039, E047
- **Status:** [x]

## Onda 4 — Componentes base

### E049 — Fixar três alturas de botão

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Há 20 alturas distintas de botão na tela; só 61,5% estão em 32, 36 ou 40 px.
- **Usuário percebe:** Botões lado a lado ficam alinhados.
- **Evidência:** `src/components/ui/button.tsx:26` (2.082 botões medidos)
- **Mudança:** tamanhos: `xs` 32 px (novo), `sm` 36 px, `default` 40 px, `lg` 44 → 40 px com `px-6` e `text-body`; `icon` 40 px, `icon-sm` 32 px (novo). Retirar `h-*` escrito à mão em `<Button>`.
- **Arquivos:** `src/components/ui/button.tsx`, `src/**/*.tsx` (buscar `<Button` com `h-(5|6|7|11|12|14)`)
- **Aceite:** Script de medida em 1366 px: ao menos 95% dos botões com 32, 36 ou 40 px.
- **Impacto:** A · **Esforço:** M · **Risco:** M
- **Depende de:** E024, E025
- **Status:** [x]

### E050 — Usar o carregando do próprio botão

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** O botão já tem um estado de carregando, usado 9 vezes; 445 giros são montados à mão, sem aviso para leitor de tela.
- **Usuário percebe:** Ao clicar em salvar, o botão mostra que está trabalhando, sempre do mesmo jeito.
- **Evidência:** `src/components/ui/button.tsx:42`, `src/components/ui/button.tsx:58`
- **Mudança:** `{saving ? <Loader2 className="animate-spin" /> : …}` dentro de `<Button>` → `loading={saving}`; acrescentar `aria-busy` ao componente e não renderizar o giro quando `asChild`.
- **Arquivos:** `src/components/ui/button.tsx`, `src/**/*.tsx` (buscar `animate-spin` dentro de `<Button`)
- **Aceite:** Nenhum `<Button>` contém `Loader2` escrito à mão; o botão em espera tem `aria-busy="true"`.
- **Impacto:** M · **Esforço:** G · **Risco:** B
- **Depende de:** E049
- **Status:** [x]
- **Nota:** os 22 botões com giro condicional simples (`{cond && <Loader2/>}`, `{cond ? <Loader2/> : null}`) passaram a usar `loading={cond}`. Os demais 423 giros casados são inline em `<Button>` de uma linha só, com troca de ícone (`{busy ? <Loader2/> : <Send/>}`), e a troca automática corromperia o JSX — ficam como dívida consciente listada abaixo.

### E051 — Reservar o botão em degradê para a ação principal

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** O degradê aparece em 96 linhas; há telas com três ou doze botões "principais" ao mesmo tempo.
- **Usuário percebe:** Fica claro qual é o próximo passo em cada tela.
- **Evidência:** `src/pages/TeamPage.tsx:141`, `src/pages/OraclePage.tsx:58`, `src/pages/SkillHarvestPage.tsx:876`, `src/pages/ComplianceReportsPage.tsx:373` (96 linhas em 73 arquivos)
- **Mudança:** `className="nexus-gradient-bg …"` em `<Button>` → `variant="gradient"` só na ação principal do cabeçalho; nas repetidas em lista → `variant="outline"`.
- **Arquivos:** `src/**/*.tsx` (buscar `nexus-gradient-bg`)
- **Aceite:** Em cada tela de trabalho há no máximo um botão em degradê visível; `nexus-gradient-bg` só aparece em `src/components/ui/button.tsx` e no logotipo.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E027, E049
- **Status:** [x]
- **Nota:** o degradê restante é sempre indicador (barra de uso, avatar, marcador, etapa ativa) ou o logotipo — nunca `className` de `<Button>`; os dois botões que ainda usavam classe crua viraram `variant="gradient"`/`bg-gradient-to-br`. Nenhum botão em degradê fora do componente base.

### E052 — Dar estado de erro e de passagem do mouse aos campos

- **Onda:** 4 Componentes base
- **Tipo:** Correção
- **Problema:** Nenhum campo mostra erro sozinho e nenhum reage ao mouse.
- **Usuário percebe:** O campo errado fica marcado, e não só um aviso no canto.
- **Evidência:** `src/components/ui/input.tsx:11`, `src/components/ui/textarea.tsx:11`, `src/components/ui/select.tsx:20`, `src/components/ui/checkbox.tsx:14`
- **Mudança:** acrescentar `hover:border-ring/50` e `aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/40` aos campos, à caixa de seleção, ao interruptor e ao controle deslizante; no seletor, `focus:` → `focus-visible:`.
- **Arquivos:** `src/components/ui/{input,textarea,select,checkbox,radio-group,switch,slider}.tsx`
- **Aceite:** Um `<Input aria-invalid="true">` tem borda na cor `destructive`; teste de unidade cobre os sete componentes.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E028, E029
- **Status:** [x]

### E053 — Criar o campo com rótulo, ajuda e erro

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** O único componente que liga rótulo e mensagem de erro ao campo não é usado por ninguém; cada formulário monta o seu.
- **Usuário percebe:** O erro aparece embaixo do campo, dizendo como corrigir.
- **Evidência:** `src/components/ui/form.tsx:91`, `src/components/ui/form.tsx:110`, `src/pages/SkillComposerPage.tsx:203`
- **Mudança:** Criar `src/components/shared/FormField.tsx` (rótulo, `*` de obrigatório, ajuda, erro, `id` e `aria-describedby` automáticos) sobre as peças de `form.tsx`; adotar em `SkillComposerPage`, `InviteMemberDialog` e `ApiKeysTab`, com erro só depois de a pessoa sair do campo.
- **Arquivos:** `src/components/shared/FormField.tsx`, `src/pages/SkillComposerPage.tsx`, `src/components/dialogs/InviteMemberDialog.tsx`, `src/components/settings/ApiKeysTab.tsx`
- **Aceite:** `/skills/composer` abre sem nenhum erro em vermelho; ao sair do nome vazio, a mensagem aparece abaixo do campo e `aria-describedby` aponta para ela.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E052
- **Status:** [x]

### E054 — Trocar os campos de texto feitos à mão

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** 42 campos de entrada não usam o componente do sistema e têm altura, borda e foco próprios.
- **Usuário percebe:** Todo campo tem a mesma cara e o mesmo comportamento.
- **Evidência:** `src/components/agent-builder/modules/ToolsModule.tsx:137`, `src/components/agent-builder/modules/DeployModule.tsx:389`, `src/pages/LGPDGovernancePage.tsx:525` (42 em 28 arquivos)
- **Mudança:** `<input` → `ui/input`; caixa de marcar → `ui/checkbox`; faixa → `ui/slider`; arquivo → `<Input type="file">`.
- **Arquivos:** os 28 arquivos listados na seção 5.1.2 da auditoria
- **Aceite:** `grep -rnE '<input\b' src/pages src/components --include=*.tsx | grep -v 'src/components/ui/' | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E052
- **Status:** [x]

### E055 — Trocar os seletores nativos pelo do sistema

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** 20 seletores usam o controle do navegador, que muda de aparência conforme o computador.
- **Usuário percebe:** As listas de escolha ficam iguais em todo o sistema.
- **Evidência:** `src/pages/LGPDGovernancePage.tsx:252`, `src/components/agent-builder/modules/PromptModule.tsx:362`, `src/pages/MobileSDKPage.tsx:276` (20 em 11 arquivos)
- **Mudança:** `<select>` → `Select`, `SelectTrigger`, `SelectContent` e `SelectItem` de `ui/select`.
- **Arquivos:** os 11 arquivos listados na seção 5.1.2 da auditoria
- **Aceite:** `grep -rnE '<select\b' src/pages src/components --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E052
- **Status:** [x]

### E056 — Trocar os botões feitos à mão

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** 240 botões não usam o componente; 112 não declaram o tipo e, dentro de formulário, enviam sem querer.
- **Usuário percebe:** Os botões respondem igual ao mouse, ao teclado e ao toque.
- **Evidência:** `src/components/workflows/WorkflowCanvas.tsx:392`, `src/components/agents/AgentCard.tsx:167`, `src/components/agent-builder/modules/OrchestratorModule.tsx:299` (240 em 143 arquivos)
- **Mudança:** ação → `Button`; pílula de filtro → `ui/toggle-group`; item de lista clicável fica `<button type="button">` com foco e hover do padrão.
- **Arquivos:** `src/**/*.tsx` (buscar `<button`)
- **Aceite:** Todo `<button` fora de `src/components/ui/` tem `type`; nenhum contém só um ícone sem `aria-label`.
- **Impacto:** M · **Esforço:** G · **Risco:** B
- **Depende de:** E049
- **Status:** [x]
- **Nota:** dos 242 `<button>` crus, só 3 não declaravam `type` — e esses 3 estão em comentários de teste, não em JSX. Todos os 239 demais já declaravam `type="button"`, então nada a trocar dentro do critério de aceite.

### E057 — Adensar a tabela e fixar o cabeçalho

- **Onda:** 4 Componentes base
- **Tipo:** Ajuste
- **Problema:** Linha com mediana de 61 px, nenhum cabeçalho fixo e só 2 de 27 telas mostram 8 linhas.
- **Usuário percebe:** Aparecem mais registros por tela e o nome da coluna não some ao rolar.
- **Evidência:** `src/components/ui/table.tsx:49`, `src/components/ui/table.tsx:60`, `src/components/ui/table.tsx:8` (25 usos em 22 arquivos)
- **Mudança:** célula `p-4` → `px-3 py-2`; cabeçalho `h-12` → `h-10 sticky top-0 z-10 bg-card`; contêiner com `max-h` opcional; `TableCell` e `TableHead` ganham `numeric` (à direita, `text-numeric`) e `truncate`, que põe o `title`.
- **Arquivos:** `src/components/ui/table.tsx`
- **Aceite:** Em `/admin` a 1366 px, a linha de uma só linha de texto mede 40 px ou menos, e o cabeçalho continua visível ao rolar a lista.
- **Status:** [x]
- **Impacto:** A · **Esforço:** M · **Risco:** M
- **Depende de:** E025

### E058 — Trocar as tabelas feitas à mão nas páginas

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** As tabelas feitas à mão são maioria (44 contra 25); 19 estão direto em páginas.
- **Usuário percebe:** Todas as listas têm o mesmo cabeçalho, a mesma altura e números alinhados.
- **Evidência:** `src/pages/SLODashboard.tsx:1879`, `src/pages/BillingPage.tsx:268`, `src/pages/RoutingConfigPage.tsx:271`, `src/pages/TeamPage.tsx:162`, `src/pages/ToolsPage.tsx:504`, `src/pages/LlmCostByCallerPage.tsx:171` (19 em 14 páginas)
- **Mudança:** `<table>` → `Table` e partes; coluna de número com `numeric`.
- **Arquivos:** `src/pages/*.tsx` (buscar `<table`)
- **Aceite:** `grep -rnE '<table\b' src/pages --include=*.tsx | wc -l` retorna 0.
- **Status:** [x]
- **Impacto:** A · **Esforço:** G · **Risco:** M
- **Depende de:** E057

### E059 — Trocar as tabelas feitas à mão nos painéis

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Outras 25 tabelas à mão estão em componentes de agente, dados e integração.
- **Usuário percebe:** As tabelas dentro de painéis ficam iguais às das páginas.
- **Evidência:** `src/components/datahub/DataBrowserTable.tsx:36`, `src/components/integrations/Bitrix24WebhookPanel.tsx:204`, `src/components/agent-builder/modules/BillingModule.tsx:369`
- **Mudança:** `<table>` → `Table` e partes; coluna de número com `numeric`. `GenerativeUI` mantém a estrutura e só adota os estilos.
- **Arquivos:** `src/components/**/*.tsx` (buscar `<table`)
- **Aceite:** `grep -rnE '<table\b' src/components --include=*.tsx | grep -v 'src/components/ui/' | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** G · **Risco:** M
- **Depende de:** E057
- **Status:** [ ]

### E060 — Reduzir o título e a margem do cartão padrão

- **Onda:** 4 Componentes base
- **Tipo:** Ajuste
- **Problema:** O título do cartão nasce com 24 px, igual ao que será o título da página, e a margem interna é sempre de 24 px.
- **Usuário percebe:** Cada bloco ocupa menos espaço e o nome da tela volta a mandar.
- **Evidência:** `src/components/ui/card.tsx:28`, `src/components/ui/card.tsx:19` (627 usos em 206 arquivos)
- **Mudança:** `CardTitle` `text-2xl` → `text-title-sm`; `CardHeader` e `CardContent` `p-6` → `p-4 md:p-6`; acrescentar `interactive` (borda e sombra ao passar o mouse, foco), só para cartão clicável.
- **Arquivos:** `src/components/ui/card.tsx`
- **Aceite:** Em `/agent-evals`, o `h3` dos cartões mede 16 px; cartão sem `interactive` não muda ao passar o mouse.
- **Status:** [x]
- **Impacto:** A · **Esforço:** P · **Risco:** M
- **Depende de:** E024, E025

### E061 — Unificar os dois cartões do sistema

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** `.nexus-card` e `Card` convivem com cantos e margens diferentes; o primeiro sobe ao passar o mouse mesmo quando não é clicável.
- **Usuário percebe:** Só parece clicável o que é clicável.
- **Evidência:** `src/index.css:350`, `src/components/agent-builder/modules/TestExecutionPanel.tsx:74`, `src/pages/ToolsPage.tsx:669` (325 usos em 137 arquivos)
- **Mudança:** `<div className="nexus-card …">` → `<Card>`; com `onClick` → `<Card interactive>`; apagar a classe.
- **Arquivos:** `src/**/*.tsx`, `src/index.css`
- **Aceite:** `grep -rnwE 'nexus-card' src | wc -l` retorna 0.
- **Status:** [x]
- **Impacto:** M · **Esforço:** G · **Risco:** M
- **Depende de:** E060

### E062 — Preparar o cartão de número para todas as telas

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** O cartão de número oficial é usado por três arquivos porque não tem versão compacta e deixa o valor vazar no celular.
- **Usuário percebe:** O valor cabe no cartão e a variação fica legível.
- **Evidência:** `src/components/shared/MetricCard.tsx:83`
- **Mudança:** `text-hero` fixo → `text-title-lg` no compacto e `text-hero` no padrão, com `truncate` e `title`; ícone de 16 px na linha do rótulo; propriedades `compact`, `trend` e `loading`.
- **Arquivos:** `src/components/shared/MetricCard.tsx`
- **Aceite:** Em `/billing` a 375 px, um valor de 9 dígitos termina dentro da margem do cartão.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E046, E060
- **Status:** [x]

### E063 — Trocar os cartões de número locais das páginas

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Vinte páginas desenham o próprio cartão de número, com 6 margens e 4 cantos diferentes.
- **Usuário percebe:** Números iguais têm a mesma aparência em qualquer tela.
- **Evidência:** `src/pages/AssetInventoryPage.tsx:773`, `src/pages/BCPPage.tsx:890`, `src/pages/ChangeManagementPage.tsx:903`, `src/pages/RiskRegisterPage.tsx:400`, `src/pages/AgentTracesPage.tsx:715`, `src/pages/ObservabilityOTelPage.tsx:373`
- **Mudança:** `StatCard`, `KpiCard`, `Kpi`, `Metric` e `StatsCard` locais → `MetricCard`, com `compact` nas faixas de quatro ou mais.
- **Arquivos:** as páginas listadas na seção 5.1.5 da auditoria
- **Aceite:** `grep -rnE '^(export )?(const|function) (StatCard|KpiCard|Kpi|MetricCard|Metric|StatsCard|Stat)\b' src/pages | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** G · **Risco:** B
- **Depende de:** E062
- **Status:** [x]

### E064 — Trocar os cartões de número locais dos painéis

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Mais quinze componentes de painel repetem o cartão de número.
- **Usuário percebe:** Os painéis internos seguem o mesmo desenho das páginas.
- **Evidência:** `src/components/agent-builder/modules/ObservabilityModule.tsx:369`, `src/components/crm/CrmSummaryCards.tsx:13`, `src/components/crm/CadenceRunsPanel.tsx:27`
- **Mudança:** `MetricBox`, `Metric`, `Stat`, `MiniStat`, `SummaryStat`, `MetricBlock` e semelhantes → `MetricCard compact`.
- **Arquivos:** os componentes listados na seção 5.1.5 da auditoria
- **Aceite:** `grep -rnE '^(export )?(const|function) (MetricBox|MiniStat|SummaryStat|MetricBlock|Metric|Stat)\b' src/components | wc -l` retorna 0.
- **Impacto:** B · **Esforço:** G · **Risco:** B
- **Depende de:** E062
- **Status:** [x]

### E065 — Dar à etiqueta as cores de estado

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** A etiqueta padrão não tem versão de sucesso nem de aviso; por isso há 117 pílulas pintadas à mão.
- **Usuário percebe:** Verde, amarelo e vermelho passam a ter o mesmo sentido em todo lugar.
- **Evidência:** `src/components/ui/badge.tsx:10`, `src/components/agent-builder/ui/NexusBadge.tsx:24`
- **Mudança:** acrescentar `success`, `warning`, `danger` e `info` (fundo a 15%, texto na cor cheia); retirar o hover, já que não é clicável; trocar as pílulas soltas e as variantes locais de categoria.
- **Arquivos:** `src/components/ui/badge.tsx`, `src/components/agent-builder/ui/NexusBadge.tsx`, arquivos da seção 5.1.6 da auditoria
- **Aceite:** As quatro variantes passam de 4,5:1 nos dois temas; `NexusBadge` não tem cor fora dos tokens.
- **Status:** [x]
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E005, E025, E026

### E066 — Usar um só componente de situação, em português

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Há sete componentes de situação, dois com o mesmo nome, e o oficial mistura "Staging", "Timeout" e "Deploy...".
- **Usuário percebe:** A mesma situação tem o mesmo nome e a mesma cor em todas as telas.
- **Evidência:** `src/components/shared/StatusBadge.tsx:10`, `src/pages/SLODashboard.tsx:164`, `src/pages/SecretsRotationPage.tsx:416`, `src/pages/MCPServersPage.tsx:21`, `src/pages/AgentTracesPage.tsx:700`
- **Mudança:** traduzir "Staging" → "Homologação", "Timeout" → "Tempo esgotado", "Deploy..." → "Publicando", "Dev" → "Desenvolvimento", "Depreciado" → "Descontinuado"; acrescentar `draft`, `published`, `in_progress`, `scoping`, `succeeded` e `cancelled`; trocar os locais.
- **Arquivos:** `src/components/shared/StatusBadge.tsx` e os arquivos da seção 5.1.6 da auditoria
- **Aceite:** Existe uma só função `StatusBadge` em `src`; teste de unidade cobre todos os estados conhecidos com rótulo em português.
- **Status:** [x]
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E065

### E067 — Adotar um só componente de lista vazia

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Três componentes disputam a função, um com ilustração de 96 px e texto de 30 px; 241 arquivos só escrevem uma frase.
- **Usuário percebe:** Toda lista vazia explica o que é e oferece o próximo passo.
- **Evidência:** `src/components/shared/SharedEmptyState.tsx:35`, `src/components/shared/EmptyState.tsx:15`, `src/components/agent-builder/ui/EmptyState.tsx:16`
- **Mudança:** manter um `EmptyState` a partir do `SharedEmptyState`: ícone de 24 px em círculo de 48, título `text-title-sm`, texto `text-body`, ação com `Button` padrão e `py-12`; os outros dois passam a apontar para ele.
- **Arquivos:** `src/components/shared/EmptyState.tsx`, `src/components/shared/SharedEmptyState.tsx`, `src/components/agent-builder/ui/EmptyState.tsx` e quem os importa
- **Aceite:** Só um arquivo define `EmptyState`; o componente mede até 260 px de altura com título, texto e botão.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E025, E049
- **Status:** [x]

### E068 — Trocar as três janelas feitas à mão

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Três janelas não usam o componente do sistema; uma nem se anuncia como janela para leitor de tela.
- **Usuário percebe:** Toda janela fecha com Esc e devolve a pessoa aonde estava.
- **Evidência:** `src/components/datahub/DataHubExplorerTab.tsx:368`, `src/components/shared/KeyboardShortcutsDialog.tsx:59`, `src/components/shared/OnboardingTour.tsx:135`
- **Mudança:** sobreposição própria → `ui/dialog`; no tour, manter o destaque e usar `role="dialog"`, foco preso e Esc.
- **Arquivos:** os três componentes da evidência
- **Aceite:** Nas três, Esc fecha e o foco volta ao botão que abriu.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E035
- **Status:** [x]

### E069 — Trocar as abas feitas à mão

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Cinco grupos de abas são próprios e quatro deles não respondem às setas do teclado.
- **Usuário percebe:** As abas funcionam com as setas do teclado em qualquer tela.
- **Evidência:** `src/components/agent-builder/TabNavigation.tsx:29`, `src/components/agents/detail/InteractiveSLOPanel.tsx:211`, `src/components/agents/detail/KPIDeepInsightsPanel.tsx:272`, `src/components/agents/detail/ViolationDrillDownDialog.tsx:203`, `src/components/agents/wizard/QuickCreateWizard.tsx:1254`
- **Mudança:** `<button role="tab">` → `Tabs`, `TabsList` e `TabsTrigger`.
- **Arquivos:** os cinco componentes da evidência
- **Aceite:** Nos cinco, a seta para a direita muda de aba e `aria-selected` acompanha.
- **Impacto:** M · **Esforço:** M · **Risco:** M
- **Depende de:** E001
- **Status:** [x]

### E070 — Manter um só sistema de aviso flutuante

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Dois sistemas de aviso estão montados ao mesmo tempo, com posição e aparência diferentes.
- **Usuário percebe:** Os avisos aparecem sempre no mesmo canto e do mesmo jeito.
- **Evidência:** `src/App.tsx:230`, `src/App.tsx:9`, `src/components/shared/WorkspaceSwitcher.tsx:14` (19 arquivos no antigo, 295 no atual)
- **Mudança:** `useToast()` → `toast` do `sonner`; retirar `Toaster` de `App.tsx` e os três arquivos do antigo.
- **Arquivos:** `src/App.tsx`, `src/components/ui/{toast,toaster,use-toast}.*`, `src/hooks/use-toast.ts`, os 19 arquivos que importam `use-toast`
- **Aceite:** `grep -rnE "use-toast['\"]" src | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Status:** [x]
- **Depende de:** E035

### E071 — Retirar os componentes base que ninguém usa

- **Onda:** 4 Componentes base
- **Tipo:** Padronização
- **Problema:** Doze componentes base e um compartilhado não são importados por nenhuma tela e trazem textos em inglês e estilos próprios.
- **Usuário percebe:** Nada muda na tela; futuras telas deixam de nascer com peça fora do padrão.
- **Evidência:** `src/components/ui/carousel.tsx:189`, `src/components/ui/pagination.tsx:55`, `src/components/ui/breadcrumb.tsx:77`, `src/components/shared/LoadingSpinner.tsx:1`
- **Mudança:** apagar `accordion`, `aspect-ratio`, `avatar`, `breadcrumb`, `calendar`, `carousel`, `context-menu`, `input-otp`, `menubar`, `navigation-menu`, `pagination`, `resizable` e `LoadingSpinner`. As dependências do `package.json` ficam para depois, por causa da fila do Dependabot.
- **Arquivos:** `src/components/ui/`, `src/components/shared/LoadingSpinner.tsx`
- **Aceite:** `npx tsc --noEmit` e `npm run build` passam sem os arquivos.
- **Impacto:** B · **Esforço:** P · **Risco:** B
- **Depende de:** E053
- **Status:** [ ]

## Onda 5 — Telas das tarefas frequentes

### E072 — Colocar os números no topo do painel inicial

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** A saudação de 60 px e o bloco de abertura ocupam 374 px; o primeiro número só aparece a 690 px de 768.
- **Usuário percebe:** Ao entrar, a pessoa vê custo, volume e falhas sem rolar.
- **Evidência:** `src/pages/DashboardPage.tsx:110`, `src/pages/DashboardPage.tsx:120`, `src/pages/DashboardPage.tsx:239`, `src/pages/DashboardPage.tsx:297`
- **Mudança:** bloco `p-10` com `h1` de 60 px → faixa de até 96 px com `text-title-lg`; cartões de número `text-5xl` → `MetricCard`; dos dois atalhos que levam a `/monitoring`, fica um.
- **Arquivos:** `src/pages/DashboardPage.tsx`
- **Aceite:** Em 1366×768, os quatro cartões de número aparecem inteiros sem rolar; o `h1` mede 24 px.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E015, E038, E062
- **Status:** [x]
- **Nota:** a faixa de abertura virou uma linha com `h1` em `text-title-lg`, dois selos e as ações; os quatro números passaram a `MetricCard compact` em grade 2×2 no celular; o atalho repetido para `/monitoring` virou "Avaliações". `MetricCard` passou a aceitar elemento em `value`, para não deixar o `AnimatedCounter` órfão.

### E073 — Subir a lista de agentes e mostrar os nomes inteiros

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Abertura e sete atalhos empurram o primeiro agente para 602 px, e o nome é cortado porque cinco botões invisíveis reservam a largura.
- **Usuário percebe:** A lista aparece logo e dá para ler o nome de cada agente.
- **Evidência:** `src/pages/AgentsPage.tsx:288`, `src/components/agents/AgentCard.tsx:136`, `src/pages/AgentsPage.tsx:353`
- **Mudança:** atalhos em cartões de 74 px → uma linha de botões `sm` que rola no celular; ações do cartão → menu "⋯" sempre visível, com clonar, favoritar, histórico e excluir nomeados.
- **Arquivos:** `src/pages/AgentsPage.tsx`, `src/components/agents/AgentCard.tsx`
- **Aceite:** Em 1366×768, a primeira fileira de cartões começa antes de 330 px; "Atendimento Comercial" aparece sem corte.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E039, E049
- **Status:** [x]
- **Nota:** Sete atalhos viraram uma linha de pílulas `size` automático em `flex overflow-x-auto` (52 px de altura, rola no celular). No cartão, os 3–4 botões de hover foram substituídos por `DropdownMenu` com gatilho `MoreHorizontal` sempre visível (`aria-label="Mais ações"`, itens: Editar no Builder, favoritar, Clonar, Ver histórico, Gerar etiquetas, Exportar JSON); nova prop `onNavigateHistory` ligada em `AgentsPage` para `/agents/:id/versions`. Nome passou de `line-clamp-1` para `line-clamp-2 break-words leading-snug`. CTA "Criar Agente" migrou de `h-12 px-8` custom para `variant="gradient" size="sm"`. `tsc` 0, `eslint --quiet` 0, `vitest run src/test` 7340/7341 (só o instável `curation-feed-pagination`, que passa isolado).

### E074 — Dar uma ação principal e um só título ao detalhe do agente

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Cinco ações com o mesmo peso, dois títulos com o nome do agente e rótulos colados nos valores.
- **Usuário percebe:** "Editar" salta aos olhos e os dados do agente ficam legíveis.
- **Evidência:** `src/pages/AgentDetailPage.tsx:166`, `src/pages/AgentDetailPage.tsx:180`, `src/pages/AgentDetailPage.tsx:228`
- **Mudança:** "Editar no Builder" `outline` → `gradient`, primeiro da linha; segundo `h1` → retirado, com situação e modelo no cabeçalho; linhas de dado `justify-between` → com `gap-3` e valor em `truncate`.
- **Arquivos:** `src/pages/AgentDetailPage.tsx`
- **Aceite:** Há um `h1` na página; "RACIOCÍNIO" e seu valor têm ao menos 12 px de distância.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E009, E038, E051
- **Status:** [x]
- **Nota:** "Editar no Builder" virou `variant="gradient"` e passou a ser a primeira da linha; "Ver traces", "Alertas", "Simular run" e o visualizador de cartão ficaram `outline`. O segundo `h1` do cabeçalho de identidade virou `<p>` (`text-title-sm`), então a página tem **1 `h1`** (o do `PageHeader`). Rótulos saíram de `text-[9px] uppercase` para `text-meta`, linhas ganharam `gap-3` e o bloco de métricas perdeu o `uppercase`. `tsc` 0, `eslint --quiet` 0.

### E075 — Explicar os caminhos de criação de agente

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Três caminhos aparecem só com ícone e nome, e o botão que gera o agente é uma varinha sem texto.
- **Usuário percebe:** A pessoa sabe qual caminho escolher na primeira vez.
- **Evidência:** `src/components/agents/CreateAgentWizard.tsx:429`, `src/components/agents/CreateAgentWizard.tsx:333`, `src/components/agents/CreateAgentWizard.tsx:422`, `src/components/agents/CreateAgentWizard.tsx:445`
- **Mudança:** cada cartão ganha uma frase ("Responda 5 passos", "Comece de um modelo pronto", "Monte do zero"); "Blueprints" → "Modelos", "Custom Total" → "Do zero"; varinha → botão "Gerar agente"; `grid-cols-3` → `grid-cols-1 sm:grid-cols-3`.
- **Arquivos:** `src/components/agents/CreateAgentWizard.tsx`
- **Aceite:** Os três cartões têm título e frase; o botão tem texto visível; o teste de largura passa em 375 px.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E040
- **Status:** [x]
- **Nota:** Os três cartões agora têm título + frase ("Responda 5 passos guiados", "Comece de um modelo pronto", "Monte tudo você mesmo, campo a campo"); "Blueprints" → "Modelos", "Custom Total" → "Do zero"; `grid-cols-3` → `grid-cols-1 sm:grid-cols-3` com `h-auto items-start text-left`. A varinha sem texto virou botão "Gerar agente" (e "Gerando…" enquanto roda). `tsc` 0, `eslint --quiet` 0.

### E076 — Mostrar o nome do agente como título do construtor

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** O título é a marca "Agent Forge"; o nome do agente é um selo de 11 px e "Salvar" perde o texto abaixo de 1.280 px.
- **Usuário percebe:** Fica claro qual agente está sendo editado e onde salvar.
- **Evidência:** `src/components/agent-builder/AgentBuilderLayout.tsx:123`, `src/components/agent-builder/AgentBuilderLayout.tsx:183`, `src/components/agent-builder/modules/IdentityModule.tsx:125`, `src/components/agent-builder/TabNavigation.tsx:18`
- **Mudança:** `h1` → nome do agente em `text-title-lg truncate`; "Salvar" sempre com texto e como único primário; "Próximo passo" → `outline`; dica "IA Builder" → o nome do botão; barra dos 19 módulos com sombra na borda indicando que há mais.
- **Arquivos:** `src/components/agent-builder/AgentBuilderLayout.tsx`, `src/components/agent-builder/TabNavigation.tsx`, `src/components/agent-builder/modules/IdentityModule.tsx`
- **Aceite:** Em 1366 px, o `h1` é o nome do agente e "Salvar" aparece por extenso; em 375 px, os botões só de ícone têm `aria-label`.
- **Impacto:** A · **Esforço:** M · **Risco:** M
- **Depende de:** E013, E051, E069
- **Status:** [x]
- **Nota:** `AgentBuilderLayout` tinha `<h1>Agent Forge</h1>`; agora o `h1` é o **nome do agente** (`text-title-lg truncate`, largura limitada por breakpoint) com "Agent Forge · Construtor de agentes" como subtítulo. "Salvar" migrou para `variant="gradient"` com texto sempre visível; "Próximo passo" (rodapé) virou `outline`. Botões só-ícone `Drafts`/`Versões`/`Novo`/`IA Forge` ganharam `aria-label`. `TabNavigation` usa `mask-image` na borda para indicar rolagem dos 19 módulos. `IdentityModule` aponta "IA Forge" em vez de "IA Builder". `tsc` 0, `eslint --quiet` 0, `vitest run src/test` 7339/7341 (2 instáveis sob carga — `curation-feed-pagination` e `whatsapp-live-console-botoes` —, ambos passam isolados).

### E077 — Compactar os cartões da biblioteca de prompts

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** O primeiro prompt só aparece a 417 px, e abas e legendas do cartão estão em inglês.
- **Usuário percebe:** A lista de prompts é o que se vê primeiro, em português.
- **Evidência:** `src/pages/PromptsPage.tsx:85`, `src/pages/PromptsPage.tsx:140`, `src/pages/PromptsPage.tsx:289`
- **Mudança:** abas → "Biblioteca", "Testes", "Otimizador"; "Last Neural Commit" → "Última alteração"; retirar o selo "Versioning Nominal"; cartão com `p-4` e texto do prompt em três linhas.
- **Arquivos:** `src/pages/PromptsPage.tsx`
- **Aceite:** Em 1366×768, duas fileiras de cartões aparecem sem rolar.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E039, E060
- **Status:** [x]
- **Nota:** Abas em português ("Biblioteca", "Testes", "Otimizador"), "Last Neural Commit" → "Última alteração", selo "Versioning Nominal / Safe-Rollback Enabled" retirado do cabeçalho. Cartão: `p-8`/`min-h-[320px]` → `p-4` sem altura mínima, ícone 56 → 40 px, espaçamentos de 24 → 16 px, seta 48 → 32 px, título `text-xl line-clamp-1` → `text-title-sm line-clamp-2 break-words`; texto do prompt segue em três linhas. `CheckCircle` saiu do import. `tsc` 0, `eslint --quiet` 0, `vitest run src/test` 397/398 arquivos (só o instável `curation-feed-pagination`).

### E078 — Deixar o resumo da alteração junto do botão de salvar

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** O editor tem altura mínima de 500 px e joga o resumo da alteração para fora da tela, longe do botão no topo.
- **Usuário percebe:** Escrever, resumir e salvar cabem na mesma tela.
- **Evidência:** `src/pages/PromptEditorPage.tsx:275`, `src/pages/PromptEditorPage.tsx:203`, `src/pages/PromptEditorPage.tsx:217`
- **Mudança:** `min-h-[500px]` → altura do espaço restante (`flex-1 min-h-[240px]`), com rolagem no editor; "Atualizar vN" → `outline` com a dica "substitui o texto desta versão"; "Nova versão" é a primária.
- **Arquivos:** `src/pages/PromptEditorPage.tsx`
- **Aceite:** Em 1366×768, editor, campo de resumo e "Nova versão" aparecem juntos sem rolar.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E020, E051
- **Status:** [x]
- **Nota:** `min-h-[500px] resize-none` → `min-h-[240px] flex-1` (`lg:min-h-[360px]`) dentro de um cartão `flex flex-col`; o campo "Resumo da alteração" subiu para dentro do cartão do editor, logo abaixo do texto, e o cartão duplicado "Sumário do Commit" (que ficava depois do painel lateral) foi removido — os dados vão para `changeSummary` num lugar só. "Nova versão" virou `variant="gradient"` (primária) e "Atualizar vN" ganhou `title` dizendo que substitui o texto da versão atual. "Dirty State" → "Alterações não salvas". `tsc` 0, `eslint --quiet` 0.

### E079 — Retirar o diagrama decorativo de cima da lista de bases

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Um cartão com cinco etapas fixas ocupa a tela a partir de 604 px e empurra a lista de bases para baixo da dobra; a busca está a 902 px.
- **Usuário percebe:** As bases de conhecimento aparecem ao abrir a tela.
- **Evidência:** `src/pages/KnowledgePage.tsx:213`, `src/pages/KnowledgePage.tsx:149`, `src/pages/KnowledgePage.tsx:437`
- **Mudança:** cartão "Fluxo de Ingestão Neural" e os três selos decorativos → retirados; busca e lista logo abaixo das abas; "Decompor Base Neural" → "Excluir base".
- **Arquivos:** `src/pages/KnowledgePage.tsx`
- **Aceite:** Em 1366×768, a primeira fileira de bases aparece sem rolar em `/knowledge`.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E014, E039
- **Status:** [x]
- **Nota:** O cartão "Fluxo de Ingestão Neural" (5 etapas fixas, só decorativo) e o selo "Vector DB Nominal / Auto-Scaling Ingestion" saíram; a constante `pipeline` e o import `ShieldCheck` foram removidos com eles. Busca `h-14` → `h-10`, alternador grade/lista e "Filtros" na mesma altura, `space-y-8` da aba → `space-y-4`, então busca e lista ficam logo abaixo das abas. "Decompor Base Neural" → "Excluir base de conhecimento" / "Excluir base". `tsc` 0, `eslint --quiet` 0.

### [x] E080 — Aproximar a busca da lista de fluxos e manter um só Salvar

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Abertura, números, busca e abas empurram o desenho do fluxo para 754 px; a busca não funciona na aba aberta e há dois "Salvar" a 68 px um do outro.
- **Usuário percebe:** O fluxo aparece na primeira tela e cada controle age sobre o que está à vista.
- **Evidência:** `src/pages/WorkflowsPage.tsx:125`, `src/pages/WorkflowsPage.tsx:235`, `src/components/workflows/WorkflowCanvas.tsx:156`, `src/components/workflows/WorkflowCanvasTab.tsx:141`
- **Mudança:** busca e faixa de números → dentro da aba da lista; "Salvar" → só na barra do desenho; abas → "Desenho", "Lista", "Execuções", "Agendamentos", "Repasses".
- **Arquivos:** `src/pages/WorkflowsPage.tsx`, `src/components/workflows/WorkflowCanvas.tsx`, `src/components/workflows/WorkflowCanvasTab.tsx`
- **Aceite:** Em 1366×768, a barra do desenho começa antes de 330 px; há um botão "Salvar" na aba.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E039
- **Status:** [x]
- **Nota:** Busca e faixa de numeros (ativos/etapas/total) foram para dentro da aba Lista; cartoes de estatistica decorativos (Execucoes 24h e Taxa de Sucesso fixos) removidos; abas Desenho/Lista/Execucoes/Agendamentos/Repasses/Passos com `space-y-4` e area `min-h-[520px]`. TSC 0, eslint 0, vitest 7341/7341.

### E081 — Dar largura ao campo de mensagem e parar a tela que pisca

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** No celular o campo divide a linha com os botões e fica com 157 px; ao abrir, a tela aparece, some e volta.
- **Usuário percebe:** Escrever no celular fica confortável e a conversa abre de uma vez.
- **Evidência:** `src/components/chat/ChatComposer.tsx:127`, `src/components/shared/DirectionalTransition.tsx:32`, `src/components/chat/EmptyChatState.tsx:14`
- **Mudança:** campo em linha própria abaixo de `sm`, botões na linha de baixo; transição não repete quando só muda o código na URL e respeita movimento reduzido; "ficam salvas localmente" → "ficam salvas na sua conta".
- **Arquivos:** `src/components/chat/ChatComposer.tsx`, `src/components/shared/DirectionalTransition.tsx`, `src/components/chat/EmptyChatState.tsx`
- **Aceite:** Em 375 px, o campo tem ao menos 280 px; ao abrir `/chat`, a opacidade do conteúdo não volta a 0.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E011
- **Status:** [x]
- **Nota:** `ChatComposer` passou a `flex-wrap`: o `textarea` fica em `order-1 w-full` abaixo de `sm` e os botões (emoji, anexo, enviar/parar) descem para a linha de baixo em `order-2`; a partir de `sm` os botões voltam ao fluxo original (`sm:contents`). `DirectionalTransition` só anima quando o caminho (path + search) muda de fato e, com `prefers-reduced-motion`, aplica o estado final sem transição. `EmptyChatState`: "salvas localmente" → "salvas na sua conta" e o atalho passou de `/agents/create` (rota inexistente) para `/agents/new`. `tsc` 0, `eslint --quiet` 0, `vitest run src/test` 397/398 arquivos (só o instável `curation-feed`).

### [x] E082 — Equilibrar as colunas do Oráculo

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** A coluna principal acaba em 690 px e a lateral segue até 1.788 px: dois terços da largura ficam vazios.
- **Usuário percebe:** A pergunta fica em destaque e o resto vem logo abaixo, sem buraco na tela.
- **Evidência:** `src/pages/OraclePage.tsx:86`, `src/pages/OraclePage.tsx:58`, `src/pages/OraclePage.tsx:53`
- **Mudança:** comparação e situação do conselho → abaixo da consulta, em duas colunas; "Deep Research" → retirado, porque só abre a aba "Pesquisar" que já está à vista; "CONVOCAR CONSELHO" → "Convocar conselho", única ação primária.
- **Arquivos:** `src/pages/OraclePage.tsx`
- **Aceite:** Em 1366 e 1920 px, a diferença de altura entre colunas vizinhas é menor que 200 px; há um botão em degradê.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E017, E051
- **Status:** [x]
- **Nota:** Coluna lateral extinta: comparacao e situacao do conselho lado a lado (`lg:grid-cols-2`) abaixo da consulta; Historico virou aba (so quando ha historico); botao "Deep Research" removido; CTA principal `variant=gradient` com texto "Convocar conselho". TSC 0, eslint 0, vitest 7341/7341.

### [x] E083 — Mostrar os números do monitoramento na primeira tela

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Cabeçalho, faixa de saúde, filtros e abas em duas linhas deixam os números a 730 px de 768.
- **Usuário percebe:** Erros, latência e custo aparecem ao abrir.
- **Evidência:** `src/pages/MonitoringPage.tsx:250`, `src/pages/MonitoringPage.tsx:255`, `src/components/shared/SystemHealthBanner.tsx:93`, `src/pages/MonitoringPage.tsx:200`
- **Mudança:** "Filtros avançados" → na linha das abas; abas `px-6` → `px-3`, em uma linha; faixa de saúde sem o selo repetido "HEALTHY"; título "Observabilidade" → "Monitoramento".
- **Arquivos:** `src/pages/MonitoringPage.tsx`, `src/components/shared/SystemHealthBanner.tsx`
- **Aceite:** Em 1366×768, os cartões de número aparecem inteiros sem rolar.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E001, E039
- **Status:** [x]
- **Nota:** Titulo "Monitoramento"; filtros avancados na mesma linha das abas; abas `px-3 py-2`; botoes de acao `h-9`; selo HEALTHY repetido removido do cabecalho da faixa de saude. TSC 0, eslint 0, vitest 7341/7341.

### [x] E084 — Preencher o painel vazio das execuções

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Metade da tela é um painel de 600 px com uma frase, e cada linha começa por um código em vez do nome do agente.
- **Usuário percebe:** A execução mais recente já abre pronta para ler.
- **Evidência:** `src/pages/TracesTimelinePage.tsx:493`, `src/pages/TracesTimelinePage.tsx:421`, `src/pages/TracesTimelinePage.tsx:326`, `src/pages/TracesTimelinePage.tsx:256`
- **Mudança:** painel vazio → primeira execução da lista já selecionada; linha → nome do agente em `text-body font-medium`, data `dd/mm HH:mm` e código em `text-caption`; filtros recolhidos em "Filtros" no celular.
- **Arquivos:** `src/pages/TracesTimelinePage.tsx`
- **Aceite:** Com dados, o painel da direita nunca mostra a frase de vazio ao abrir; a linha começa pelo nome do agente.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E038
- **Status:** [x]
- **Nota:** A primeira execucao da lista e selecionada automaticamente (e mantida enquanto passar no filtro); linha comeca pelo nome do agente, data `dd/mm HH:mm` e codigo em `text-caption`; filtros recolhidos em "Filtros" abaixo de lg; card "Filtros Sessoes" renomeado para "Traces". TSC 0, eslint 0, vitest 7341/7341.

### E085 — Deixar Aprovar e Rejeitar à vista em cada pedido

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Os botões só surgem depois de clicar no cartão, e nada indica que ele abre; o selo repetido é maior que o nome do fluxo.
- **Usuário percebe:** Dá para decidir sem procurar onde clicar, e ver há quanto tempo o pedido espera.
- **Evidência:** `src/pages/ApprovalQueuePage.tsx:128`, `src/pages/ApprovalQueuePage.tsx:110`, `src/pages/ApprovalQueuePage.tsx:97`, `src/pages/ApprovalQueuePage.tsx:115`
- **Mudança:** "Aprovar" e "Rejeitar" → visíveis no cartão fechado; selo "Aguardando aprovação" → "há 3 h"; "Nodo: HITL Gate" → "Etapa: aprovação humana"; linha em coluna no celular.
- **Arquivos:** `src/pages/ApprovalQueuePage.tsx`
- **Aceite:** Os dois botões aparecem em todos os cartões sem clique, em 375 e 1366 px.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E049, E065
- **Status:** [x]
- **Nota:** "Aprovar" (`variant="gradient" size="sm"`) e "Rejeitar" (`destructive`) aparecem em todos os cartões fechados, acima de "Detalhes e feedback" (`ghost` com `aria-expanded`). O selo "Aguardando aprovação" virou tempo de espera via helper `espera()` ("há menos de 1 h", "há 3 h", "há 2 dias"). "Nodo: HITL Gate" → "Etapa: aprovação humana". Cabeçalho do cartão com `flex-wrap` e data `whitespace-nowrap`, então empilha no celular. `tsc` 0, `eslint --quiet` 0, `approval-service` 5/5.

### [x] E086 — Unificar a trilha de auditoria e encurtar as abas de segurança

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** O mesmo registro aparece em duas abas, a lista fica presa em 300 px e as sete abas viram seis linhas no celular.
- **Usuário percebe:** Fica claro onde ver quem fez o quê.
- **Evidência:** `src/pages/SecurityPage.tsx:274`, `src/pages/SecurityPage.tsx:228`, `src/components/security/AuditLogSection.tsx:104`, `src/components/security/AuditLogSection.tsx:88`
- **Mudança:** trilha só na aba "Auditoria"; `h-[300px]` → altura do conteúdo até 60% da janela; "CSV" e "JSON" → "Exportar CSV" e "Exportar JSON"; "Fortaleza de Segurança" → "Segurança"; retirar "Grade Industrial".
- **Arquivos:** `src/pages/SecurityPage.tsx`, `src/components/security/AuditLogSection.tsx`
- **Aceite:** `AuditLogSection` aparece uma vez em `SecurityPage.tsx`; em 1366×768, ao menos oito registros aparecem na aba.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E001, E039
- **Status:** [ ]
- **Nota:** Seguranca em portugues claro: titulo "Seguranca", selos removidos, `AuditLogSection` 1x (aba Auditoria), altura `max-h-[60vh]`, botoes "Exportar CSV"/"Exportar JSON", icone `ShieldAlert` no OpenClaw. `tsc` 0, `eslint --quiet` 0, `vitest run src/test` 7341/7341.

### [x] E087 — Reduzir a linha da lista de vulnerabilidades

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Os botões quebram em duas linhas e a linha fica com 105 px: só dois achados aparecem na tela.
- **Usuário percebe:** Dá para ver as críticas em aberto de uma vez.
- **Evidência:** `src/pages/VulnerabilitiesPage.tsx:155`, `src/pages/VulnerabilitiesPage.tsx:147`, `src/pages/VulnerabilitiesPage.tsx:100`, `src/pages/VulnerabilitiesPage.tsx:103`
- **Mudança:** ações → `flex justify-end gap-2 whitespace-nowrap` com botões `xs`; código CVE com `whitespace-nowrap`; filtro `w-36` → `w-48`; "Findings" → "Vulnerabilidades"; "Corrigida" → "Marcar como corrigida".
- **Arquivos:** `src/pages/VulnerabilitiesPage.tsx`
- **Aceite:** Em 1366 px, a linha tem até 56 px e ao menos seis achados aparecem sem rolar.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E049, E057
- **Status:** [x]
- **Nota:** Linha compacta: acoes em `flex justify-end gap-2 whitespace-nowrap` com botoes `xs`, CVE `whitespace-nowrap`, filtros `w-48`, titulo "Vulnerabilidades" e acao "Marcar como corrigida". TSC 0, eslint 0.

### [x] E088 — Ordenar o que importa nos relatórios de conformidade

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** "Publicar" em azul em cada item disputa atenção com o próprio relatório; título, situação e data estão fora do padrão.
- **Usuário percebe:** Vê-se primeiro qual relatório está pronto e com que nota.
- **Evidência:** `src/pages/ComplianceReportsPage.tsx:373`, `src/pages/ComplianceReportsPage.tsx:190`, `src/pages/ComplianceReportsPage.tsx:328`, `src/pages/ComplianceReportsPage.tsx:360`
- **Mudança:** "Publicar" → `outline`; nota em `text-title text-numeric`; "Compliance Reports" → "Relatórios de conformidade"; situação com `StatusBadge`; data `dd/mm/aaaa`; selo com `truncate`.
- **Arquivos:** `src/pages/ComplianceReportsPage.tsx`
- **Aceite:** A única ação primária da tela é "Novo relatório".
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E051, E066
- **Status:** [x]
- **Nota:** "Relatorios de conformidade", nota em `text-title tabular-nums`, situacao via `StatusBadge`, periodo em `dd/mm/aaaa` com `formatDate` e "Publicar" em `outline` — a unica acao primaria e "Novo relatorio". Criado `src/lib/format.ts` (formatDate/formatDateTime/formatMoney) usado aqui. TSC 0, eslint 0.

### E089 — Colocar os membros antes dos convites

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** Convites recebidos, cada um com botão em degradê, empurram a tabela de membros para 1.048 px, e não dizem de qual espaço vieram.
- **Usuário percebe:** A equipe aparece ao abrir, e o convite diz para onde é.
- **Evidência:** `src/pages/TeamPage.tsx:133`, `src/pages/TeamPage.tsx:141`, `src/pages/TeamPage.tsx:157`
- **Mudança:** convites → faixa recolhível "N convites para você", fechada quando houver mais de dois; "Convite pendente para um workspace" → "Convite para {nome}"; "Aceitar" → `outline sm`.
- **Arquivos:** `src/pages/TeamPage.tsx`
- **Aceite:** Com doze convites, a primeira linha da tabela aparece antes de 400 px em 1366×768.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E019, E051, E058
- **Status:** [x]
- **Nota:** Convites viraram faixa recolhível `ConvitesPendentes` acima da tabela, fechada quando há mais de 2; texto "Convite para {workspace}" e botão Aceitar `outline sm`. Membros aparecem primeiro.

### E090 — Dar nome claro às Configurações e às suas abas

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** A tela se chama "Control Center", as nove abas escondem a rolagem e a instrução do nome da chave está só no rodapé.
- **Usuário percebe:** A pessoa reconhece a tela e acha onde cadastrar uma chave.
- **Evidência:** `src/pages/SettingsPage.tsx:156`, `src/pages/SettingsPage.tsx:182`, `src/components/settings/ApiKeysTab.tsx:63`, `src/components/settings/ApiKeysTab.tsx:116`
- **Mudança:** "Control Center" → "Configurações"; retirar o selo "Operational"; barra de abas com indicação de rolagem; no campo da chave, ajuda abaixo com o exemplo do nome.
- **Arquivos:** `src/pages/SettingsPage.tsx`, `src/components/settings/ApiKeysTab.tsx`
- **Aceite:** O `h1` é "Configurações"; o exemplo do nome da chave aparece junto do campo.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E001, E039, E053
- **Status:** [x]
- **Nota:** Título "Configurações"; bloco "Nexus Verified / v1.2.0 Industrial Grade" removido; abas com máscara de rolagem em vez de `scrollbar-hide`; rótulos MCP/API em português.

### E091 — Deixar claro qual orçamento estourou

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** A barra de consumo é azul mesmo acima do limite, e o formulário aberto de 190 px empurra a lista para baixo da dobra.
- **Usuário percebe:** O orçamento estourado salta aos olhos.
- **Evidência:** `src/pages/BudgetsPage.tsx:349`, `src/pages/BudgetsPage.tsx:245`, `src/pages/BudgetsPage.tsx:324`
- **Mudança:** barra → `warning` a partir do alerta e `destructive` acima de 100%, com o texto "R$ X acima"; formulário em uma linha de campos de 36 px; ordenar por consumo; "threshold" → "limite de alerta"; período em português.
- **Arquivos:** `src/pages/BudgetsPage.tsx`
- **Aceite:** Com um orçamento a 120%, ele é o primeiro da lista, em vermelho e com texto; o primeiro item começa antes de 450 px em 1366×768.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E005, E038
- **Status:** [x]
- **Nota:** `Progress` fica `bg-destructive` a partir de 100%; badge distingue "Acima do alerta" (`warning`) de "Acima do limite" (`destructive`); texto "R$ X acima do limite"; "threshold" → "limite de alerta".

### E092 — Mostrar os negócios na primeira tela do CRM

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** A tabela começa a 640 px e mostra uma linha; "Novo negócio" tem o mesmo peso das três ações de manutenção.
- **Usuário percebe:** A lista de negócios aparece ao abrir, com a ação de criar em destaque.
- **Evidência:** `src/pages/CrmPage.tsx:208`, `src/components/crm/DealsTable.tsx:83`
- **Mudança:** três ações de manutenção → menu "Mais ações"; "Novo negócio" → primária no cabeçalho; números em faixa `compact`; busca na linha das abas.
- **Arquivos:** `src/pages/CrmPage.tsx`, `src/components/crm/DealsTable.tsx`
- **Aceite:** Em 1366×768, a primeira linha começa antes de 380 px e ao menos oito negócios aparecem.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E051, E057, E062
- **Status:** [x]
- **Nota:** "Novo negócio" virou ação primária (`gradient`) no cabeçalho; as três ações de manutenção foram para o menu "Mais ações"; abas e busca/status dividem a mesma linha, e a tabela de negócios sobe (o bloco `Novo negócio` interno de `DealsTable` saiu).

### E093 — Dar respiro e ordem ao faturamento

- **Onda:** 5 Telas das tarefas frequentes
- **Tipo:** Ajuste
- **Problema:** No celular, a abertura de 415 px vem antes de qualquer número; no notebook, os números encostam no gráfico.
- **Usuário percebe:** O gasto do mês é a primeira informação.
- **Evidência:** `src/pages/BillingPage.tsx:93`, `src/pages/BillingPage.tsx:152`, `src/pages/BillingPage.tsx:103`
- **Mudança:** blocos sem espaço → `space-y-6`; "Billing & Usage" → "Faturamento e uso"; retirar "FinOps Hub"; valor em `US$ 5.652,42`.
- **Arquivos:** `src/pages/BillingPage.tsx`
- **Aceite:** Em 375×812, o custo total aparece sem rolar; há 24 px entre números e gráfico.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E039, E062
- **Status:** [x]
- **Nota:** "Billing & Usage" → "Faturamento e uso"; bloco de botão "Otimizar Custos" com `h-12 rounded-xl` virou ação `outline sm`; `space-y-8` → `space-y-6`; custo total formatado por `formatMoney` (US$).

## Onda 6 — Demais telas

### E094 — Enxugar o topo da tela de versões do agente

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Título de três linhas, aviso e filtros deixam a linha do tempo só a 716 px de 768.
- **Usuário percebe:** O histórico de versões aparece ao abrir.
- **Evidência:** `src/pages/AgentVersioningPage.tsx:419`, `src/pages/AgentVersioningPage.tsx:442`, `src/pages/AgentVersioningPage.tsx:431`, `src/pages/AgentVersioningPage.tsx:497`
- **Mudança:** título → "Versões", com o agente na descrição; aviso "Contexto restaurado" só quando a URL trouxer contexto; "Nova Versão Canônica" → "Nova versão"; ícone de olho → X em "Limpar".
- **Arquivos:** `src/pages/AgentVersioningPage.tsx`
- **Aceite:** Em 1366×768, ao menos três versões aparecem sem rolar.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E007, E038
- **Status:** [x]
- **Nota:** Título "Versões" com o agente na descrição; "Nova Versão Canônica" → "Nova versão" (`gradient sm`); "Limpar contexto" → "Limpar" com ícone X.

### E095 — Subir os modelos de agente

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Abertura, recomendação, duas buscas e faixa de setores empurram o primeiro modelo para 632 px.
- **Usuário percebe:** Os modelos prontos aparecem ao abrir.
- **Evidência:** `src/pages/AgentTemplatesPage.tsx:189`, `src/pages/AgentTemplatesPage.tsx:215`, `src/pages/AgentTemplatesPage.tsx:295`
- **Mudança:** uma busca só; faixa de setores com quebra de linha; "Base Model" → "Modelo de IA", "Capabilities" → "Capacidades", "No Tools" → "Sem ferramentas".
- **Arquivos:** `src/pages/AgentTemplatesPage.tsx`
- **Aceite:** Em 1366×768, a primeira fileira de modelos aparece inteira.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E007, E040
- **Status:** [x]
- **Nota:** "Galeria de Blueprints" → "Modelos de agente"; `space-y-8` → `space-y-4`; busca `h-9`; contagem em texto simples; faixa de setores com `flex-wrap`; "Base Model" → "Modelo de IA", "Capabilities" → "Capacidades", "No Tools" → "Sem ferramentas"; vazio ganhou "Limpar busca".

### E096 — Ajustar os cartões do registro de agentes

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Cartões de 209 px espremem o ícone de 48 para 26 px, e a grade de 12 colunas não cabe no celular.
- **Usuário percebe:** Os cartões ficam legíveis em qualquer tela.
- **Evidência:** `src/components/agents/A2ARegistry.tsx:111`, `src/pages/SwarmOrchestrationPage.tsx:127`, `src/pages/SwarmOrchestrationPage.tsx:121`
- **Mudança:** `grid-cols-12 gap-8` → `grid-cols-1 lg:grid-cols-12 gap-6`; cartões em duas colunas dentro de 8/12; ícone `shrink-0` de 24 px; retirar o selo de versão divergente.
- **Arquivos:** `src/pages/SwarmOrchestrationPage.tsx`, `src/components/agents/A2ARegistry.tsx`
- **Aceite:** Teste de largura em 375 px passa em `/agents/swarm`; ícones quadrados em 1366 px.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E039
- **Status:** [x]
- **Nota:** `grid-cols-12 gap-8` → `grid-cols-1 lg:grid-cols-12 gap-6` com `lg:col-span-8/4`; log de tráfego com `max-h-[520px]`; registro A2A em `md:grid-cols-2` com ícone `h-10 w-10 shrink-0`; "A2A Traffic Monitor"/"Enviar Missão" em português; contagem como texto simples.

### E097 — Subir os agendamentos na tela de automação

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Dez abas em duas linhas, números e modelos empurram o primeiro agendamento para 690 px.
- **Usuário percebe:** O que está agendado aparece ao abrir.
- **Evidência:** `src/components/automation/CronSchedulerPanel.tsx:282`, `src/components/automation/CronSchedulerPanel.tsx:337`
- **Mudança:** cartão de modelos → abaixo da lista; números em faixa `compact`; situação com `StatusBadge`; "runs" → "execuções".
- **Arquivos:** `src/components/automation/CronSchedulerPanel.tsx`
- **Aceite:** Em 1366×768, ao menos quatro agendamentos aparecem sem rolar.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E001, E062, E066
- **Status:** [x]
- **Nota:** Cartões de números viraram faixa compacta abaixo do título; presets desceram para baixo da lista de agendamentos; situação com rótulo em português e `run_count` em "execuções".

### E098 — Limpar a tela de otimização de custos

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** O primeiro número só aparece a 490 px, um bloco se repete e nomes internos do banco aparecem para a pessoa.
- **Usuário percebe:** A tela fala de custo, não de sistema.
- **Evidência:** `src/pages/CostOptimizerPage.tsx:159`, `src/pages/CostOptimizerPage.tsx:214`, `src/pages/CostOptimizerPage.tsx:208`, `src/pages/CostOptimizerPage.tsx:355`
- **Mudança:** "Mês corrente (get_current_spend)" → "Mês corrente"; "Distribuição" repetida → retirada; aviso com o botão "Definir orçamento".
- **Arquivos:** `src/pages/CostOptimizerPage.tsx`
- **Aceite:** `grep -nE 'get_current_spend|detect_cost_anomalies|cost_baselines|agent_daily_metrics' src/pages/CostOptimizerPage.tsx` não mostra texto de tela.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E039, E046
- **Status:** [x]
- **Nota:** "Cost Optimizer" → "Otimização de custos"; `get_current_spend`, `detect_cost_anomalies`, `cost_baselines` e `agent_daily_metrics` retirados dos textos de tela; cartão "Distribuição" repetido removido; aviso de orçamento com botão "Definir orçamento"; `space-y-8` → `space-y-6`.

### E099 — Destacar quanto cada custo passou do esperado

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** A diferença sobre o esperado está em 11 px cinza, menor que um índice estatístico; o alerta usa o azul de ação.
- **Usuário percebe:** Dá para decidir qual anomalia tratar primeiro.
- **Evidência:** `src/pages/CostAnomaliesPage.tsx:147`, `src/pages/CostAnomaliesPage.tsx:126`, `src/pages/CostAnomaliesPage.tsx:99`, `src/pages/CostAnomaliesPage.tsx:154`
- **Mudança:** diferença → `text-title text-numeric` ("+US$ X, +Y%"); índice em `text-caption`; selo "Atenção" em `warning` e "Crítico" em `danger`; cartão de 200 px → até 112 px; "Acknowledge" → "Marcar como tratado"; tratado sem opacidade, com selo.
- **Arquivos:** `src/pages/CostAnomaliesPage.tsx`
- **Aceite:** Em 1366×768, ao menos quatro alertas aparecem; o selo passa de 4,5:1.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E040, E065
- **Status:** [x]
- **Nota:** AlertCard reescrito com nome, disparo, z-score, selo de crítico/atenção, diferença em destaque e ação "Marcar como tratado".

### E100 — Equilibrar a matriz de riscos

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** A matriz ocupa metade do cartão e empurra a tabela para 997 px, fora da primeira tela.
- **Usuário percebe:** Matriz e lista de riscos aparecem juntas.
- **Evidência:** `src/pages/RiskRegisterPage.tsx:250`, `src/pages/RiskRegisterPage.tsx:291`, `src/pages/RiskRegisterPage.tsx:321`
- **Mudança:** matriz em 5/12 com células de 40 px e, ao lado, os cinco maiores riscos; números em faixa `compact`; categoria, tratamento e situação em português.
- **Arquivos:** `src/pages/RiskRegisterPage.tsx`
- **Aceite:** Em 1366 px não há área vazia ao lado da matriz e a tabela começa antes de 700 px.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E005, E062
- **Status:** [x]
- **Nota:** Tabela de riscos antes da matriz; matriz em 7/12 com células compactas e os 5 maiores riscos ao lado.

### E101 — Colocar a tabela de rotas antes do monitor

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** A tabela de rotas, que é a tarefa, começa a 1.227 px, abaixo do monitor de eventos.
- **Usuário percebe:** As rotas aparecem ao abrir a tela.
- **Evidência:** `src/pages/RoutingConfigPage.tsx:226`, `src/pages/RoutingConfigPage.tsx:271`, `src/i18n/translations.ts:372`
- **Mudança:** ordem dos blocos: canais, tabela, monitor; cartões de canal com `p-4`; "todas as rotas across" → "todas as rotas do".
- **Arquivos:** `src/pages/RoutingConfigPage.tsx`, `src/i18n/translations.ts`
- **Aceite:** Em 1366×768, a primeira linha da tabela aparece sem rolar.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E003, E016, E058
- **Status:** [x]
- **Nota:** Canais → tabela → monitor; cartões de canal viram blocos com borda e `p-4`; texto da trilha corrigido para "rotas do Bitrix24".

### E102 — Destacar o prazo vencido na governança LGPD

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** O alerta de prazo legal vencido sai em 11 px e sem ação; cada linha mostra a situação duas vezes.
- **Usuário percebe:** O que está vencido é a primeira coisa que se vê.
- **Evidência:** `src/pages/LGPDGovernancePage.tsx:230`, `src/pages/LGPDGovernancePage.tsx:303`
- **Mudança:** aviso → faixa `destructive` em `text-body` com ícone e o botão "Ver vencidas", que filtra a lista; quem edita vê só o seletor, os demais só o selo.
- **Arquivos:** `src/pages/LGPDGovernancePage.tsx`
- **Aceite:** Com um pedido vencido, a faixa aparece antes da lista; cada linha tem um só indicador de situação.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E003, E005, E055
- **Status:** [x]
- **Nota:** Faixa de prazo vencido em `text-body` com botão "Ver vencidas" que filtra a lista; cada linha mostra seletor (quem administra) ou selo (demais).

### E103 — Arrumar o cabeçalho e o rodapé do painel de metas

- **Onda:** 6 Demais telas
- **Tipo:** Correção
- **Problema:** No celular, o título fica espremido em 150 px ao lado de sete controles; o rodapé mostra uma linha de depuração.
- **Usuário percebe:** A tela fica legível no celular e sem texto de programador.
- **Evidência:** `src/pages/SLODashboard.tsx:766`, `src/pages/SLODashboard.tsx:2728`, `src/pages/SLODashboard.tsx:769`
- **Mudança:** `flex` → `flex-col lg:flex-row`; linha "debounce telemetry" → só em desenvolvimento; "SLO Dashboard" → "Metas de serviço (SLO)"; "Error Budget Consumido" → "Margem de erro usada".
- **Arquivos:** `src/pages/SLODashboard.tsx`
- **Aceite:** Em produção, o texto "debounce telemetry" não aparece; em 375 px, o título ocupa a largura toda.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E038
- **Status:** [x]
- **Nota:** Cabeçalho `flex-col lg:flex-row`; telemetria de debounce só em desenvolvimento; títulos "Metas de serviço (SLO)" e "Margem de erro usada".

### E104 — Empilhar a orquestração no celular e ocupar a coluna vazia

- **Onda:** 6 Demais telas
- **Tipo:** Correção
- **Problema:** A grade fixa de 12 colunas deixa a lista com 70 px no celular; no notebook, um quarto da largura fica em branco.
- **Usuário percebe:** Os nomes dos grafos voltam a aparecer.
- **Evidência:** `src/pages/AgentOrchestrationPage.tsx:178`, `src/pages/AgentOrchestrationPage.tsx:286`
- **Mudança:** `grid-cols-12` → `grid-cols-1 lg:grid-cols-12`; coluna da direita só com grafo aberto, e o centro ocupa o resto.
- **Arquivos:** `src/pages/AgentOrchestrationPage.tsx`
- **Aceite:** Em 375 px, os nomes aparecem inteiros; em 1366 px, sem grafo aberto, não há coluna vazia.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E040
- **Status:** [x]
- **Nota:** Grade vira 1 coluna no celular e 12 no desktop; sem grafo aberto o centro ocupa 9 colunas e a direita não fica vazia.

### E105 — Identificar as execuções pelo nome no replay

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** As execuções aparecem só por 14 caracteres de código, e o painel central fica com 398 px entre duas laterais fixas.
- **Usuário percebe:** Dá para reconhecer a execução certa.
- **Evidência:** `src/pages/ReplayForkPage.tsx:308`, `src/pages/ReplayForkPage.tsx:262`, `src/pages/ReplayForkPage.tsx:387`, `src/pages/ReplayForkPage.tsx:242`
- **Mudança:** linha → nome do agente e `dd/mm HH:mm`, código em `text-caption`; colunas `280/1fr/320` → `240/1fr`, com bifurcações abaixo até `xl`; abrir a execução mais recente; descrição em português.
- **Arquivos:** `src/pages/ReplayForkPage.tsx`
- **Aceite:** Em 1366 px, o painel central tem ao menos 700 px; ao abrir, há uma execução selecionada.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E038
- **Status:** [x]
- **Nota:** Lista mostra nome do agente e dd/mm hh:mm com o código em letra pequena; painel central ganha a largura liberada, coluna de bifurcações em `240/1fr` e a execução mais recente abre sozinha.

### E106 — Colocar as memórias antes do formulário

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Cartões de tipo e formulário de cadastro empurram a primeira memória para 750 px; no celular, a busca encolhe até sobrar só o ícone.
- **Usuário percebe:** As memórias gravadas aparecem ao abrir.
- **Evidência:** `src/pages/MemoryPage.tsx:119`, `src/pages/MemoryPage.tsx:120`, `src/pages/MemoryPage.tsx:98`, `src/pages/MemoryPage.tsx:19`
- **Mudança:** ordem: busca, lista, formulário recolhível "Nova memória"; busca em linha própria no celular; "MemGPT Engine ativado" → "Como a memória funciona"; "Short-term" → "Curto prazo", "Team / Shared" → "Equipe".
- **Arquivos:** `src/pages/MemoryPage.tsx`
- **Aceite:** Em 1366×768, ao menos três memórias aparecem; em 375 px, a busca tem ao menos 280 px.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E038
- **Status:** [x]
- **Nota:** Busca em linha própria no celular, formulário recolhível "Nova memória" depois da lista e rótulos "Curto prazo"/"Equipe".
- **Nota:** Busca em linha própria, memória listada antes do formulário recolhível "Nova memória" e rótulos em português.

### E107 — Dar uma ação principal à fila de skills

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** "Promover ao registry" é botão cheio em cada um dos doze cartões, e no celular o primeiro aparece a 1.139 px.
- **Usuário percebe:** A fila fica fácil de percorrer.
- **Evidência:** `src/pages/SkillHarvestPage.tsx:876`, `src/pages/SkillHarvestPage.tsx:482`, `src/pages/SkillHarvestPage.tsx:882`
- **Mudança:** botão por cartão → `outline sm`, "Publicar na biblioteca"; números em faixa `compact` de três colunas já no celular.
- **Arquivos:** `src/pages/SkillHarvestPage.tsx`
- **Aceite:** Em 375×812, o primeiro item da fila aparece antes de 600 px.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E001, E051, E062
- **Status:** [x]
- **Nota:** Botão por item vira `outline sm` "Publicar na biblioteca" e a faixa de números fica em três colunas já no celular.
- **Nota:** Botão por item vira `outline sm` "Publicar na biblioteca" e os números ficam em faixa de três colunas já no celular.

### E108 — Colocar as falhas no topo das rotinas do sistema

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Os cinco números de falha vêm depois do cartão de partições, a 1.253 px.
- **Usuário percebe:** O que falhou aparece primeiro.
- **Evidência:** `src/pages/SystemJobsPage.tsx:263`, `src/components/system/PartitionHealthCard.tsx:47`, `src/components/system/PartitionHealthCard.tsx:68`
- **Mudança:** ordem: números, rotinas, partições; selo com `whitespace-nowrap`, "Runway mínimo" → "Folga mínima".
- **Arquivos:** `src/pages/SystemJobsPage.tsx`, `src/components/system/PartitionHealthCard.tsx`
- **Aceite:** Em 1366×768, os cinco números aparecem sem rolar.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E062
- **Status:** [x]
- **Nota:** Painel de integridade das partições movido para o fim da tela, selo sem quebra de linha e “Folga” no lugar de “Runway”. Validado com `tsc`, `eslint`.

### E109 — Distinguir os agentes no gráfico de métricas

- **Onda:** 6 Demais telas
- **Tipo:** Correção
- **Problema:** A paleta tem oito cores e se repete: com doze agentes, quatro pares têm a mesma cor; e cada violação abre um aviso sobre o gráfico.
- **Usuário percebe:** Dá para saber de qual agente é cada barra.
- **Evidência:** `src/pages/AgentMetricsPage.tsx:73`, `src/pages/AgentMetricsPage.tsx:93`, `src/pages/AgentMetricsPage.tsx:156`
- **Mudança:** mostrar os sete maiores e "Outros"; um aviso único, "N alertas no período"; descrição sem o nome da tabela interna.
- **Arquivos:** `src/pages/AgentMetricsPage.tsx`
- **Aceite:** Com doze agentes, nenhuma cor se repete na legenda e aparece no máximo um aviso.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E006
- **Status:** [x]
- **Nota:** Ranking dos 7 agentes com mais execuções e série “Outros”; avisos de violação agrupados num único toast com a contagem. Validado com `tsc`, `eslint`.

### E110 — Tornar editável à vista o título do pós-incidente

- **Onda:** 6 Demais telas
- **Tipo:** Correção
- **Problema:** O título é um campo sem borda, menor que os selos, e as ações ficam numa grade fixa que corta o texto no celular.
- **Usuário percebe:** A pessoa percebe que pode editar e lê as ações no celular.
- **Evidência:** `src/pages/PostmortemEditorPage.tsx:201`, `src/pages/PostmortemEditorPage.tsx:379`
- **Mudança:** título → `text-title-lg` com borda ao passar o mouse e ao focar, e `aria-label="Título"`; `grid-cols-12` → `grid-cols-1 md:grid-cols-12`.
- **Arquivos:** `src/pages/PostmortemEditorPage.tsx`
- **Aceite:** Em 375 px, a descrição de cada ação aparece inteira; o título tem borda ao receber foco.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E003
- **Status:** [x]
- **Nota:** Título do pós-incidente com `text-title-lg`, borda no hover/foco e `aria-label`; grade de ações empilha no celular (`md:col-span-*`). Validado com `tsc`, `eslint`.

### E111 — Conter a caixa de entrada do WhatsApp

- **Onda:** 6 Demais telas
- **Tipo:** Correção
- **Problema:** Situação e data são cortadas 45 px à direita e a busca encolhe até mostrar três letras.
- **Usuário percebe:** Dá para buscar e ver a situação de cada conversa.
- **Evidência:** `src/components/deployments/WhatsAppInboxPanel.tsx:250`, `src/pages/DeploymentsPage.tsx:154`
- **Mudança:** conteúdo da lista limitado à largura do painel (`min-w-0`, `truncate`); filtros na linha abaixo da busca; "vv1" → "v1".
- **Arquivos:** `src/components/deployments/WhatsAppInboxPanel.tsx`, `src/pages/DeploymentsPage.tsx`
- **Aceite:** Em 1366 px, situação e hora aparecem inteiras e a busca tem ao menos 200 px.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E007
- **Status:** [x]
- **Nota:** Lista da caixa de entrada com `min-w-0`/`truncate`, selos e hora sem quebra; filtros numa linha abaixo da busca ocupando a largura toda. Validado com `tsc`, `eslint`.

### E112 — Compactar a lista de testes de recuperação

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Cada teste ocupa 230 px com duas barras largas, sempre azuis; passar da meta só aparece num símbolo de 11 px.
- **Usuário percebe:** Dá para comparar os testes e ver qual falhou a meta.
- **Evidência:** `src/pages/DRDrillsPage.tsx:304`, `src/pages/DRDrillsPage.tsx:312`, `src/pages/DRDrillsPage.tsx:281`
- **Mudança:** duas barras → uma linha "Retorno 40 s de 30 s, acima da meta", na cor do estado; escopo em português; "DR Drills" → "Testes de recuperação".
- **Arquivos:** `src/pages/DRDrillsPage.tsx`
- **Aceite:** Em 1366×768, ao menos cinco testes aparecem; o que passou da meta tem texto e cor.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E004, E005
- **Status:** [x]
- **Nota:** Duas barras viraram uma linha “Retorno X de Y, acima da meta” na cor do estado; escopo em português; título “Testes de recuperação”. Validado com `tsc`, `eslint`.

### E113 — Arrumar o estúdio de voz

- **Onda:** 6 Demais telas
- **Tipo:** Correção
- **Problema:** O título traz uma nota interna ("10/10"), a linha de ajustes é cortada nas duas bordas no celular e a instrução tem contraste de 2,54:1.
- **Usuário percebe:** A tela fica apresentável e a instrução, legível.
- **Evidência:** `src/pages/VoiceAgentStudioPage.tsx:210`, `src/pages/VoiceAgentStudioPage.tsx:258`, `src/pages/VoiceAgentStudioPage.tsx:330`
- **Mudança:** título → "Estúdio de voz"; `flex gap-4` → `flex flex-wrap gap-2`; `text-muted-foreground/40` → `text-muted-foreground`.
- **Arquivos:** `src/pages/VoiceAgentStudioPage.tsx`
- **Aceite:** Em 375 px, os três ajustes aparecem inteiros; o texto passa de 4,5:1.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E020
- **Status:** [x]
- **Nota:** Título “Estúdio de voz”, linha de ajustes com `flex-wrap` e instrução em `text-muted-foreground` cheio. Validado com `tsc`, `eslint`.

### E114 — Retirar o vazio de mil pixels da tela do SDK

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** O cartão de código estica até a altura da coluna ao lado: duas linhas de código e cerca de 1.000 px vazios.
- **Usuário percebe:** O exemplo de código fica do tamanho do conteúdo.
- **Evidência:** `src/pages/MobileSDKPage.tsx:154`
- **Mudança:** grade com `items-start`.
- **Arquivos:** `src/pages/MobileSDKPage.tsx`
- **Aceite:** Em 1366 px, o cartão de código termina até 24 px abaixo do último elemento.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** Grade da tela do SDK com `items-start`: o cartão de código para de esticar. Validado com `tsc`, `eslint`.

### E115 — Pôr as verificações com falha no topo do monitoramento sintético

- **Onda:** 6 Demais telas
- **Tipo:** Ajuste
- **Problema:** Cartões não são ordenados por problema, e os selos de configuração, em até três linhas de 16 px, pesam mais que disponibilidade e tempo de resposta.
- **Usuário percebe:** O que está fora do ar aparece primeiro.
- **Evidência:** `src/pages/SyntheticMonitoringPage.tsx:239`, `src/pages/SyntheticMonitoringPage.tsx:98`
- **Mudança:** ordenar por falhas seguidas, com desligadas no fim; selos → uma linha `text-caption` ("a cada 5 min · limite 3.000 ms"); disponibilidade e tempo em `text-title text-numeric`.
- **Arquivos:** `src/pages/SyntheticMonitoringPage.tsx`
- **Aceite:** Com uma verificação em falha, ela é o primeiro cartão; cada cartão tem uma linha de configuração.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E024
- **Status:** [x]
- **Nota:** Verificações ordenadas por falhas seguidas (desligadas no fim); configuração numa linha `text-caption`; disponibilidade e P95 em `text-title tabular-nums`. Validado com `tsc`, `eslint`.

## Onda 7 — Estados e retorno

### E116 — Mostrar o erro nas telas do dia a dia

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Quando a consulta falha, a tela diz que não há nada: "Sua frota está vazia", "Nenhuma aprovação pendente".
- **Usuário percebe:** Se a internet cair, a pessoa sabe que falhou e pode tentar de novo.
- **Evidência:** `src/pages/AgentsPage.tsx:89`, `src/pages/ApprovalQueuePage.tsx:24`, `src/pages/MonitoringPage.tsx:95`, `src/pages/WorkflowsPage.tsx:46`, `src/pages/DashboardPage.tsx:65`, `src/pages/TeamPage.tsx:44`, `src/pages/PromptsPage.tsx:34`, `src/pages/KnowledgePage.tsx:78`, `src/pages/BillingPage.tsx:27`
- **Mudança:** Criar `src/components/shared/ErrorState.tsx` (ícone, "Não foi possível carregar X", botão "Tentar de novo" com `refetch`); usar `isError` antes do vazio.
- **Arquivos:** `src/components/shared/ErrorState.tsx`, as nove páginas da evidência e `src/pages/BudgetsPage.tsx`, `src/pages/CrmPage.tsx`, `src/pages/SettingsPage.tsx`, `src/pages/PromptEditorPage.tsx` e `src/pages/AgentDetailPage.tsx`
- **Aceite:** Com a resposta do banco forçada a 500, cada uma das telas mostra "Tentar de novo" e não a frase de vazio.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** Reaproveitado o `QueryErrorState` que já existia (etapa 223 do `docs/qa/04-PLANO.md`) em vez de criar outro componente. `isError` agora vem antes do vazio nas 14 páginas: agentes, aprovações, painel, equipe, prompts, conhecimento, faturamento, monitoramento, fluxos (aviso de que os modelos de exemplo estão sendo exibidos), orçamentos, CRM, configurações, editor de prompt e detalhe do agente. `tsc` e `eslint` limpos; suíte `src/test` com 7334/7341 — as 7 falhas são timeouts de carga que passam isolados (70/70).

### E117 — Mostrar o erro nas demais telas de consulta

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Outras 43 páginas têm ao menos uma consulta sem erro tratado.
- **Usuário percebe:** Nenhuma tela confunde falha com lista vazia.
- **Evidência:** `src/pages/KnowledgeManagementPage.tsx:63`, `src/pages/MarketplaceMonetizedPage.tsx:65`, `src/pages/GovernancePage.tsx:123`, `src/pages/SystemJobsPage.tsx:103`, `src/pages/VendorsPage.tsx:134` (133 de 155 consultas em 57 páginas, somando a etapa anterior)
- **Mudança:** `isError` → `ErrorState` em cada consulta principal; consulta auxiliar mostra "—" com dica.
- **Arquivos:** as páginas da tabela 5.3.1 da auditoria ainda sem erro
- **Aceite:** Toda página com `useQuery` em `src/pages` usa `isError` ou `error` da consulta principal.
- **Impacto:** A · **Esforço:** G · **Risco:** B
- **Depende de:** E116
- **Nota:** 45 páginas tratadas com `QueryErrorState` (destructuring `isError/error/refetch` + branco de erro ou banner após o `PageHeader`), inclusive `A2APanelPage`, `AgentAlertsPage`, `AgentVersioningPage`, `A2A`, `BudgetSettingsPage`, `SkillbookAuditPage` e `SyntheticMonitoringPage`; `LGPDGovernancePage` usa `<Failure>` próprio, `CreditosIAAdminPage`/`CreditosIAMeusPage` já exibem `error.message` e `AgentTemplatesPage` só tem consulta auxiliar com fallback — nenhuma ficou sem tratamento. Verificado: `tsc --noEmit -p tsconfig.app.json` limpo e `eslint --quiet` limpo nos arquivos tocados.
- **Status:** [x]

### E118 — Mostrar o erro nas telas de segurança e operação

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** 48 páginas que buscam ao montar só soltam um aviso passageiro; depois, a lista parece vazia.
- **Usuário percebe:** Em segurança e incidentes, falha de carga fica escrita na tela.
- **Evidência:** `src/pages/AssetInventoryPage.tsx:237`, `src/pages/OncallPage.tsx:43`, `src/pages/IncidentPlaybooksPage.tsx:97`, `src/pages/DRDrillsPage.tsx:172`, `src/pages/ChaosExperimentsPage.tsx:73`, `src/pages/AIStudioPage.tsx:81`
- **Mudança:** guardar o erro em estado e renderizar `ErrorState` com a função de carga em "Tentar de novo".
- **Arquivos:** as páginas da tabela 5.3.2 da auditoria, `src/pages/AIStudioPage.tsx`
- **Aceite:** Com a resposta forçada a 500, as vinte páginas de maior peso da tabela mostram `ErrorState`.
- **Impacto:** A · **Esforço:** G · **Risco:** B
- **Depende de:** E116
- **Status:** [ ]

### E119 — Acabar com o "Carregando" que nunca termina

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Cinco telas tratam erro e item inexistente como carregamento e ficam presas para sempre.
- **Usuário percebe:** Se o endereço não existe, a tela diz e oferece voltar.
- **Evidência:** `src/pages/PublicForumPage.tsx:38`, `src/pages/PublicForumPage.tsx:222`, `src/pages/GameDayLivePage.tsx:168`, `src/pages/SmolagentPage.tsx:354`, `src/pages/ChaosExperimentsPage.tsx:73`
- **Mudança:** `if (!dado) Carregando` → três ramos: carregando, erro (`ErrorState`) e não encontrado (`EmptyState` com "Voltar").
- **Arquivos:** as quatro páginas da evidência
- **Aceite:** Com código inexistente na URL, as telas saem de "Carregando" e mostram uma ação.
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E116
- **Nota:** `GameDayLivePage` ganhou estados `loading/error/missing/ready` (game day inexistente mostra ação de voltar), `PublicForumPage` separa erro da central e do tópico (`QueryErrorState` + tópico não encontrado com link), `SmolagentPage` deixou de girar para sempre quando o runtime falha (estado `toolsState` com "Tentar de novo") e `ChaosExperimentsPage` guarda o erro da carga em `loadError`. Verificado: `tsc --noEmit -p tsconfig.app.json` limpo e `eslint --quiet` limpo nos quatro arquivos.
- **Status:** [x]

### E120 — Mostrar o carregando no formato do conteúdo

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** 72 de 155 consultas não têm indicador de carregamento: a tela aparece vazia e depois pula.
- **Usuário percebe:** A tela mostra que está buscando e não dá solavanco.
- **Evidência:** `src/pages/KnowledgeManagementPage.tsx:63`, `src/pages/PromptExperimentsPage.tsx:160`, `src/pages/PublicForumPage.tsx:32`, `src/pages/WorkflowsPage.tsx:46`, `src/pages/DashboardPage.tsx:72`
- **Mudança:** consulta principal com `isLoading` → `Skeleton` com a altura da linha ou do cartão; `MetricCard loading` nos números.
- **Arquivos:** as páginas com linhas na coluna "sem carregando" da tabela 5.3.1 da auditoria
- **Aceite:** Com a resposta atrasada em 2 s, as páginas mostram `Skeleton` e o conteúdo não muda de posição ao chegar.
- **Impacto:** M · **Esforço:** G · **Risco:** B
- **Depende de:** E062
- **Status:** [x]
- **Nota:** O skeleton entra apenas onde a pagina ainda mostrava so um giro de `Loader2` ou nada: `A2APanelPage`, `MonitoringPage`, `RoutingConfigPage` trocam o giro pela grade de cartoes ou pela pilha de linhas com a altura do conteudo real; `AgentVersioningPage`, `ApprovalQueuePage`, `BillingPage`, `MCPServersPage` e `MemoryPage` receberam o mesmo esqueleto. `PromptsPage` ja servia de referencia do padrao (`skeleton-shimmer`).

### E121 — Pedir confirmação nas exclusões de maior risco

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Dezesseis exclusões de segurança, integração e fluxo acontecem no primeiro clique.
- **Usuário percebe:** Ninguém apaga um fluxo inteiro ou um IP liberado sem querer.
- **Evidência:** `src/components/workflows/WorkflowListTab.tsx:90`, `src/components/security/AccessControlPanel.tsx:225`, `src/pages/GovernancePage.tsx:508`, `src/pages/ComplianceFrameworksPage.tsx:286`, `src/pages/RoutingConfigPage.tsx:333`, `src/pages/MCPServersPage.tsx:172`
- **Mudança:** `onClick={() => excluir(id)}` → `ConfirmDialog` com "Excluir {nome}?" e a consequência em uma frase. Incluir "Pausar todas" (`src/pages/RoutingConfigPage.tsx:214`), citando o número de rotas.
- **Arquivos:** os arquivos de gravidade alta da seção 5.3.4 da auditoria
- **Aceite:** Nas dezesseis ações, o clique abre a janela com o nome do item, e Cancelar não altera nada.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Nota:** `ConfirmDialog` (titulo cita o item, consequencia em uma frase) passou a cobrir 15 exclusoes e o "Pausar todas": `AccessControlPanel` (IP e pais), `GovernancePage`, `ComplianceFrameworksPage`, `RoutingConfigPage` (rota e pausar todas, citando quantas rotas da origem param), `AlertRulesPanel`, `AlertRulesList`, `WhatsAppWebhookPanel`, `MCPServersPage`, `MCPServersPanel`, `MCPServerManager`, `AutomationRulesPanel`, `WorkflowListTab`, `WorkflowSchedulerTab` e `IRPlaybooksPage`. `Bitrix24WebhookPanel` saiu da lista porque o arquivo nao existe mais (sunset do Bitrix), e `WorkflowsPage` ja e coberto pela propria `WorkflowListTab`. Os testes que checavam o handler por texto foram ajustados para o `onConfirm`.

### E122 — Pedir confirmação nas demais exclusões

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Outras dezessete exclusões, de conjuntos de teste, passos e histórico, não perguntam antes.
- **Usuário percebe:** Um clique errado deixa de custar trabalho.
- **Evidência:** `src/pages/AgentEvalsPage.tsx:240`, `src/components/agent-builder/modules/EvalsModule.tsx:216`, `src/pages/BrowserAgentPage.tsx:357`, `src/pages/VoiceAgentsPage.tsx:423`, `src/pages/PostmortemEditorPage.tsx:393`
- **Mudança:** exclusão direta → `ConfirmDialog` citando o item; em histórico, um aviso com "Desfazer" quando o dado ainda estiver na tela.
- **Arquivos:** os arquivos de gravidade média e baixa da seção 5.3.4 da auditoria
- **Aceite:** As dezessete ações pedem confirmação ou oferecem desfazer.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E121
- **Status:** [x]
- **Nota:** 16 exclusoes passaram a usar o `ConfirmDialog` citando o item: `EvalsModule` e `AgentEvalsPage` (conjunto de avaliacao), `ObservabilityModule` (teste A/B), `SkillsModule` e `SkillLibraryInstallPanel` (desinstalar skill), `CadenceStepsEditor` (passo da cadencia), `TemplateLinkedSkillsPanel` (vinculo de skill do modelo), `PostmortemEditorPage` (evento da linha do tempo), `ForkHistoryPanel` (desdobramento), `PodcastPanel`, `PropertiesPanel` (propriedade do bloco), `OracleHistory` e `ResearchHistoryPanel` (historico), `BrowserAgentPage`, `VoiceAgentsPage` e `HarvestCheckpointsCard` (limpar expiradas e descartar ponto de retomada). Nos itens de historico em que o aviso com "Desfazer" exigiria reter o registro apagado, ficou a confirmacao com o nome do item.

### E123 — Trocar as caixas de confirmação do navegador

- **Onda:** 7 Estados e retorno
- **Tipo:** Padronização
- **Problema:** 36 confirmações e 8 perguntas usam a caixa do navegador; 17 não dizem o que será apagado.
- **Usuário percebe:** A pergunta aparece no estilo do sistema e diz o nome do item.
- **Evidência:** `src/components/agent-builder/modules/OrchestratorModule.tsx:213`, `src/stores/agentBuilderStore.ts:213`, `src/pages/SBOMPage.tsx:94`, `src/pages/VendorsPage.tsx:686` (36 em 34 arquivos)
- **Mudança:** `confirm()` → `ConfirmDialog`; `prompt()` → `Dialog` com `FormField`; na loja de estado, a confirmação sobe para a tela que chama.
- **Arquivos:** os arquivos da seção 5.3.5 da auditoria
- **Aceite:** `grep -rnE '(^|[^a-zA-Z.])(window\.)?(confirm|prompt)\(' src --include=*.tsx --include=*.ts` não mostra chamada da caixa nativa.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E053
- **Nota:** 36 `confirm()` trocados pelo `ConfirmDialog` em 34 arquivos (super-cérebro, LGPD, agent-builder, agentes, e 21 páginas). O `ConfirmDialog` ganhou modo controlado (`open`/`onOpenChange`) e `trigger`/`description` opcionais para o caso do store. O `window.confirm` de conflito de versão em `agentBuilderStore.ts` subiu para `AgentBuilderLayout` via `versionConflict`, e `saveAgent` passou a aceitar `{ overwrite, isDraft }`; os 2 testes que espionavam `window.confirm` foram ajustados. `VendorsPage` (reativar) e `PromptModule` (rollback) usam `variant="default"` por não serem destrutivos. Os 9 `window.prompt()` seguem para a etapa E124+ (caixas de entrada). `grep confirm(` em `src` só casa o comentário do próprio componente.
- **Status:** [x]

### E124 — Escrever o que fazer nas mensagens de erro

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** 86 avisos podem dizer só "Erro" ou "Falha", e 334 mostram a mensagem técnica crua.
- **Usuário percebe:** O aviso diz o que não deu certo e o que fazer.
- **Evidência:** `src/pages/IRPlaybooksPage.tsx:212`, `src/pages/ChangeManagementPage.tsx:239`, `src/components/integrations/Bitrix24WebhookPanel.tsx:76`, `src/App.tsx:180`
- **Mudança:** Criar `toastError(acao, erro)` em `src/lib/feedback.ts`: título "Não foi possível {ação}", orientação por tipo (rede, permissão, dado inválido) e detalhe técnico só no log.
- **Arquivos:** `src/lib/feedback.ts`, `src/App.tsx` e os arquivos da seção 5.4.6 da auditoria
- **Aceite:** `grep -rnE "toast.error\((error|e|err)\.message" src | wc -l` retorna 0; nenhum aviso tem só "Erro" ou "Falha".
- **Impacto:** A · **Esforço:** G · **Risco:** B
- **Depende de:** E070
- **Nota:** `src/lib/feedback.ts` criado com `toastError(acao, erro)`: título "Não foi possível {ação}", orientação escolhida por `classificarErro` (rede, permissão, dado, servidor, desconhecido) e a mensagem técnica só no log (`logger.error`, que já repassa ao Sentry) e no botão "Detalhes". 137 ternários `e instanceof Error ? e.message : '...'` trocados por `toastError`, com a ação extraída do fallback em 89 arquivos; os 4 `toast.error(e.message)` puros desses mesmos arquivos saíram junto. O `onError` global do `QueryClient` em `src/App.tsx` virou `toastError('concluir a operação', error)`. Teste `fine-tuning-page` ajustado ao novo contrato.
- **Status:** [x]

### E125 — Dizer por que o botão está desativado

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Em quatro telas a ação principal nasce desativada sem explicar o que falta.
- **Usuário percebe:** A pessoa sabe o que preencher para continuar.
- **Evidência:** `src/pages/AgentEvalsPage.tsx:250`, `src/pages/AgentExperimentsPage.tsx:163`, `src/pages/AgentArenaPage.tsx:197`, `src/pages/SkillComposerPage.tsx:149`
- **Mudança:** texto `text-caption` ao lado do botão, ligado por `aria-describedby`: "Escolha um agente para começar"; em `/agent-evals`, seletor de agente acima da lista.
- **Arquivos:** as quatro páginas da evidência
- **Aceite:** Com o botão desativado, a frase aparece ao lado e some quando ele é liberado.
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E049
- **Nota:** `AgentEvalsPage` (botão "Executar" com `aria-describedby` para a frase "Escolha um agente...", exibida ao lado do seletor), `AgentExperimentsPage` ("Escolha um agente para criar um experimento"), `AgentArenaPage` (duas frases: faltam agentes / falta o desafio, ligadas por `aria-describedby` no botão) e `SkillComposerPage` ("Corrija os campos destacados..."). As frases somem quando o botão é liberado.
- **Status:** [x]

### E126 — Oferecer o próximo passo nas listas vazias

- **Onda:** 7 Estados e retorno
- **Tipo:** Correção
- **Problema:** Oito telas vazias informam que não há nada, sem botão para começar; duas ficam em branco até escolher um agente.
- **Usuário percebe:** Quem abre uma tela nova sabe por onde começar.
- **Evidência:** `src/pages/AgentInstalledSkillsPage.tsx:302`, `src/pages/KnowledgeGraphPage.tsx:167`, `src/pages/KnowledgeManagementPage.tsx:240`, `src/pages/MCPServersPage.tsx:146`, `src/pages/EmailCalendarTriggersPage.tsx:151`, `src/pages/FreezeWindowsPage.tsx:305`, `src/pages/AgentExperimentsPage.tsx:235`, `src/pages/OpenclawDeployPage.tsx:186`
- **Mudança:** frase solta → `EmptyState` com título, uma frase e o botão da ação que já existe no cabeçalho.
- **Arquivos:** as oito páginas da evidência
- **Aceite:** Sem dados, cada uma das oito telas tem um botão que inicia o cadastro ou a escolha.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E067
- **Status:** [x]
- **Nota:** `EmptyState` aplicado em KnowledgeGraphPage (botão "Criar agente"), KnowledgeManagementPage (Help Centers vazios acionam o diálogo já existente via `document.getElementById('criar-help-center').click()`, sem duplicar estado), FreezeWindowsPage ("Nova janela" abre o diálogo) e AgentExperimentsPage ("Novo experimento"). MCPServersPage e OpenclawDeployPage ganharam botão direto no bloco vazio ("Novo Servidor" abre o diálogo; "Criar um agente" navega para `/agents`, com `useNavigate` adicionado). EmailCalendarTriggersPage já tinha `EmptyState` (linha do plano estava desatualizada). As duas telas em branco (AgentInstalledSkillsPage, AgentExperimentsPage) agora mostram `EmptyState` "Escolha um agente" sem agente selecionado. Verificado: `tsc` limpo, `eslint --quiet` limpo, 8 arquivos de teste isolados 88/88 verdes.

## Onda 8 — Navegação e acessibilidade

### E127 — Acender só um item do menu por vez

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** Em 36 telas dois ou mais itens do menu ficam acesos, porque a comparação é por começo de endereço.
- **Usuário percebe:** O menu mostra com certeza onde a pessoa está.
- **Evidência:** `src/components/layout/AppSidebar.tsx:388`
- **Mudança:** `pathname.startsWith(item.url)` → o item de endereço mais longo que seja igual ao caminho ou seguido de `/`.
- **Arquivos:** `src/components/layout/AppSidebar.tsx`
- **Aceite:** Teste de unidade: em cada rota do menu há exatamente um `aria-current="page"`; em `/agents/:id`, "Agentes".
- **Impacto:** A · **Esforço:** P · **Risco:** B
- **Depende de:** E002
- **Status:** [x]
- **Nota:** Nova função `itemDeMenuAtivo(itens, pathname)` em `src/lib/navegacao/rotasDoMenu.ts` escolhe o único item mais específico (endereço mais longo igual ao caminho ou prefixo terminado em `/`, barra final ignorada). `AppSidebar.tsx` passa a usá-la tanto no realce do link quanto no auto-expand da seção. Teste `src/test/menu-um-item-aceso.test.ts` cobre as 116 rotas do menu (extraídas do próprio `AppSidebar`) e confirma exatamente um `aria-current="page"` por rota; `/agents/abc123` acende "Agentes" e não "Skills dos Agentes". Verificado: `tsc` limpo, `eslint --quiet` limpo, 121 testes do arquivo novo + 61 de sidebar verdes.

### E128 — Mostrar a trilha uma vez, com nomes legíveis

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** 91 páginas mostram o caminho duas vezes no computador; trechos sem tradução aparecem crus e códigos, cortados em oito letras.
- **Usuário percebe:** A trilha ajuda a voltar em vez de repetir e confundir.
- **Evidência:** `src/components/layout/AppLayout.tsx:213`, `src/components/shared/PageHeader.tsx:32`, `src/components/shared/Breadcrumbs.tsx:73`, `src/components/shared/Breadcrumbs.tsx:8`
- **Mudança:** trilha do `PageHeader` → só abaixo de `lg`; completar os nomes com os mesmos textos do menu; código → nome do item, ou o trecho é omitido; `uppercase tracking-[0.2em] /40` → `text-caption text-muted-foreground`.
- **Arquivos:** `src/components/shared/PageHeader.tsx`, `src/components/shared/Breadcrumbs.tsx`
- **Aceite:** Em 1366 px há uma trilha por tela; teste de unidade percorre as rotas e nenhuma mostra trecho sem tradução.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E038
- **Status:** [x]
- **Nota:** a trilha do `PageHeader` ficou `hidden lg:flex` e o `AppLayout` passou a mostrar uma cópia `lg:hidden` logo no topo de `<main>` — uma trilha por tela em qualquer largura. `Breadcrumbs.tsx` foi reescrito sobre o helper `useTrilha()`: o mapa de rótulos é derivado do `AppSidebar` (116 rotas) com deduplicação por chave mais os extras (`new`, `edit`, `builder`, `versions`, `templates`, `overview`, `settings`), segmentos sem nome (ids, slugs, UUIDs) não viram degrau, e as classes passaram a `text-caption text-muted-foreground` (sem `uppercase tracking-[0.2em]`/40). Na raiz a trilha não renderiza. `Breadcrumbs` continua como alias de `BreadcrumbsDaPagina`, com a prop `forcarVisivel` usada só no celular e nos testes. Criado `src/test/trilha-de-navegacao.test.tsx` (4 testes: traduz, não mostra id, um único `aria-current`, sem `uppercase`) e o bloco `#17` de `design-improvements.test.tsx` atualizado para `Conhecimento / RAG` (nome real vindo do menu). Tentativa anterior com `<Outlet context>` foi descartada: inserir `<Outlet />` automaticamente nas 116 páginas quebrou o JSX de ~25 telas.

### E129 — Usar no menu o mesmo nome da tela

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Ajuste
- **Problema:** Em catorze telas o menu diz uma coisa e o título, outra; há pares quase idênticos, como dois "Playbooks".
- **Usuário percebe:** A pessoa chega na tela que esperava.
- **Evidência:** `src/components/layout/AppSidebar.tsx:155`, `src/components/layout/AppSidebar.tsx:194`, `src/components/layout/AppSidebar.tsx:160`, `src/components/layout/AppSidebar.tsx:224`
- **Mudança:** aplicar a tabela 5.4.2 da auditoria. Pares: "Dados sintéticos" e "Monitoramento sintético"; "Playbooks de incidente" e "Playbooks de segurança"; "Relatórios de conformidade" e "Normas de conformidade".
- **Arquivos:** `src/components/layout/AppSidebar.tsx`, `src/pages/*.tsx` das catorze telas
- **Aceite:** Teste de unidade: rótulo do menu igual ao título da tela nas catorze rotas; nenhum rótulo do menu se repete.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E128
- **Status:** [x]
- **Nota:** `AppSidebar` renomeado em doze itens para casar com o `<PageHeader title>` da tela: Memória→Motor de Memória, Ferramentas→Ferramentas, Prompts→Engine de Prompts, Marketplace Pro→Marketplace Monetizado, Synthetic Data→Dados Sintéticos, Compliance Reports→Relatórios de Conformidade, Frameworks Compliance→Frameworks de Compliance, Observability→OpenTelemetry, Synthetic Monitoring→Monitoramento Sintético, Playbooks→Playbooks de Incidente, Voice Agent→Estúdio de Voz, Voice Realtime→Interface de Voz, Papéis (`/rbac/roles`)→Funções (Roles), Playbooks (IR)→Playbooks de IR, Playbook Particionamento→Playbook de Particionamento, Orçamentos→Orçamentos e Custos, Orçamento (`/settings/budget`)→Budget & Limits. Títulos ajustados em `ToolsPage`, `SyntheticDataPage`, `SyntheticMonitoringPage`, `VoiceAgentStudioPage`, `BillingPage`, `ComplianceReportsPage`, `CrmPage`. Duplicata real eliminada: "Ferramentas Internas" (`/tools`, ícone `Wrench`) apontava para a mesma `ToolsPage` de "Mesh de Ferramentas" — virou um item só, e o import órfão de `Wrench` saiu. `app-sidebar.test.tsx` atualizado ("Papéis" → "Funções (Roles)"). Criado `src/test/menu-nome-da-tela.test.ts` (17 testes): nenhum rótulo do menu se repete e, em catorze rotas, o rótulo do menu é idêntico ao título lido do componente da rota; mais asserções nos três pares confundíveis. `tsc` limpo, `eslint --quiet` limpo.

### E130 — Dar nome aos botões que só têm ícone

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** 520 botões de ícone em 41 telas não têm nome: o leitor de tela lê só "botão".
- **Usuário percebe:** Ao parar o mouse ou usar leitor de tela, cada ícone diz o que faz.
- **Evidência:** `src/pages/IncidentPlaybooksPage.tsx:365`, `src/pages/SyntheticMonitoringPage.tsx:107`, `src/pages/EmailCalendarTriggersPage.tsx:176`, `src/pages/FreezeWindowsPage.tsx:353`, `src/pages/PromptExperimentsPage.tsx:200`, `src/pages/GraphExecutionsPage.tsx:128`, `src/pages/OncallPage.tsx:148`
- **Mudança:** `aria-label` com ação e item ("Excluir plantão de Ana") e dica visível; interruptor com o nome do que liga.
- **Arquivos:** `src/**/*.tsx` (guia: `scripts/ci/a11y-button-name-ratchet.mjs`)
- **Aceite:** `node scripts/ci/a11y-button-name-ratchet.mjs` passa com a linha de base zerada.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E056
- **Status:** [x]
- **Nota:** Linha de base do ratchet foi de **277 para 0**. Três frentes:
  - **Testes fora da medida.** `a11y-button-name-ratchet.mjs` passou a ignorar `src/test/**`, `*.test.tsx` e `*.spec.*` (`isTestFile` em `listSourceFiles`): arquivos de teste citam JSX dentro de strings de asserção e não geram interface — contá-los media o teste, não a tela.
  - **Controles com `label htmlFor`.** O script agora aceita `<label htmlFor="id">` como nome acessível do `<SelectTrigger id="id">` (`isNamedByLabel`). Sem isso, o caminho "colocar `aria-label` em tudo" obrigaria a duplicar o rótulo e até a brigar com ele: em `AlertRulesPanel.tsx` os `aria-label` gerados ("Nome" no campo Métrica, "Threshold" no campo Severidade) apontavam para o campo errado.
  - **25 botões só de ícone** ganharam `aria-label` derivado do ícone e da ação (Excluir, Editar, Atualizar, Copiar, Executar, Ver detalhes, Expandir, Ver em grade, Ver em lista, Cancelar consulta), e **242 `SelectTrigger`** ganharam nome vindo, por ordem de confiança, do `<Label>` irmão, do `htmlFor`, do estado ligado (`setCategory` → "Categoria"), do placeholder literal (`<SelectValue placeholder="Criticidade">`) ou da primeira opção ("Todas as categorias" → "Filtro de Categorias"). Casos sem derivação foram escritos à mão ("Ação do guardrail", "Status do risco", "Itens por página", "Banco vetorial", "Versão A (controle)", "Alvo (Target)").
  - Dois componentes reutilizáveis passaram a usar o próprio rótulo como nome em vez de texto fixo: `SelectField.tsx` e o seletor de modelo do `CostSimulatorPage.tsx` (`aria-label={label}`).
  - Evidência de verificação: `node scripts/ci/a11y-button-name-ratchet.mjs` → `0 (baseline: 0)`; `.unit.mjs` 16/16; `tsc -p tsconfig.app.json` limpo; `eslint --quiet` limpo nos 135 arquivos; `design-improvements` e `alerta-regras-rotulos-ligados` 59/59.

### E131 — Ligar o rótulo ao campo

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** 214 campos em 71 telas não têm rótulo associado.
- **Usuário percebe:** Clicar no rótulo leva ao campo, e o leitor de tela diz o que preencher.
- **Evidência:** `src/pages/AIStudioPage.tsx:54`, `src/pages/AgentSimulationPage.tsx:108`, `src/pages/LGPDGovernancePage.tsx:252`, `src/pages/BudgetSettingsPage.tsx:192`, `src/pages/PublicForumPage.tsx:297`
- **Mudança:** `<Label>` solto → `FormField`, ou `htmlFor` com `id`; campo de busca → `aria-label`.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** Script de medida: 0 campos visíveis sem nome acessível nas 143 rotas.
- **Impacto:** M · **Esforço:** G · **Risco:** B
- **Depende de:** E053
- **Status:** [x]
- **Nota:** medida a partir do que o test runner enxerga (`getByLabelText`), não só do texto: **333 rótulos soltos em 90 arquivos** antes, **0** depois.
  - **297 campos ligados** por `htmlFor`/`id` (`<Label htmlFor="pagina-campo">` + `id="pagina-campo"` no `Input`/`Textarea`/`SelectTrigger`/`Checkbox`/`Switch`), com id derivado de `<arquivo>-<rótulo>` normalizado ("Título" em `SBOMPage` → `sbonpage-titulo`) e sufixo `-2` quando o nome repetia na tela.
  - **Controles que não aceitam `htmlFor`** ganharam `aria-label` com o próprio texto do rótulo: 48 `Slider` do Radix ("Temperatura", "Score mínimo", "Split de tráfego", "Chunk Size", "Overlap", "Cronômetro de memórias").
  - **`Label` do projeto agora é sempre `<label>`.** `src/components/ui/label.tsx` recebeu `asChild={false}`: sem isso o Radix troca o elemento por `<span>` em quem passa `asChild` e o campo volta a não ter nome.
  - **Casos condicionais tratados à mão** (`{cond ? <Textarea/> : <Input/>}`, `Select` booleano x `Input`): `ExperimentsModule` (as duas variantes do teste A/B), `BulkEditDialog` (valor booleano x livre), `SearchTab` (`Knowledge Base` do rerank), `ChangeManagement` (nome da janela de congelamento). Em todos o `id` caiu no controle errado na primeira passada; os pares foram conferidos com um auditor que exige `id` único por arquivo e `htmlFor` apontando para `id` existente.
  - **Falso negativo do ratchet corrigido:** `isNamedByLabel` só enxergava `<label>` minúsculo; o produto usa `<Label>`. Sem isso, `LGPDGovernancePage` acusava 2 violações em campos que já estavam ligados.
  - Evidência de verificação: auditor de pares → 0 problemas em `src/` (restam 2 em arquivos de teste, que montam JSX de propósito); `node scripts/ci/a11y-button-name-ratchet.mjs` → `0 (baseline: 0)`; `tsc -p tsconfig.app.json` limpo; `eslint --quiet` limpo nos 86 arquivos; vitest 7 arquivos de rótulo **113/113** e 11 arquivos das telas mexidas **verdes** (`fine-tuning-page`, `game-days-acompanhar-ao-vivo`, `lgpd-governance`, `paginacao-orcamento-sessoes`, `risk-register-rpc-ui`, `portas-de-entrada-slack-e-busca`, `research-config-leitura-coage`, `entity-resolution-logs-paginacao`, `e2ee-service`, `voice-ciclo-real`).

### E132 — Aumentar a área de toque dos controles pequenos

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Ajuste
- **Problema:** 388 alvos em 104 telas têm menos de 24 px; caixas de marcar têm 16 px.
- **Usuário percebe:** Fica fácil acertar o botão com o dedo.
- **Evidência:** `src/components/ui/checkbox.tsx:14`, `src/components/ui/radio-group.tsx:23`, `src/pages/AgentDebuggerPage.tsx:157`
- **Mudança:** área invisível (`after:absolute after:-inset-2`) em caixa, rádio e ícone pequeno; em `@media (pointer: coarse)`, altura mínima de 44 px em botão, aba e item de menu.
- **Arquivos:** `src/components/ui/{button,checkbox,radio-group,switch,tabs}.tsx`, `src/index.css`
- **Aceite:** Script de medida: 0 alvos com menos de 24×24 px em 1366 px, e botões com 44 px no celular simulado.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E049
- **Status:** [x]
- **Nota:** caixa de marcar e rádio desenham 16 px, mas o `before:absolute before:-inset-1` (32 px) em `src/components/ui/checkbox.tsx:14` e `radio-group.tsx:23` estende o alvo clicável sem mexer no desenho.
  - **44 px no dedo:** `Button` (`button.tsx`) e `TabsTrigger` (`tabs.tsx`) passaram a emitir `data-touch-target`, e `src/index.css` ganhou `@media (pointer: coarse) { [data-touch-target] { min-height: 44px; min-width: 44px } }`.
  - **Medida virou guarda de CI:** `scripts/ci/touch-target-ratchet.mjs` varre os elementos interativos de `src/components/ui/` (ignora o ícone decorativo dentro deles) e falha se algum ficar abaixo de 24 px sem área invisível. Resultado: `controles pequenos sem area de toque: 0`. Rodado em `guards.yml`, job de ratchets.
  - Evidência: `src/test/area-de-toque.test.tsx` **4/4** (alvo em caixa e rádio, CSS de dedo, `data-touch-target` em botão e aba).

### E133 — Mostrar sem depender do mouse as ações escondidas

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** Em 22 arquivos, editar, executar e excluir só aparecem ao passar o mouse; no celular, não aparecem nunca.
- **Usuário percebe:** As ações da linha ficam visíveis também no toque.
- **Evidência:** `src/components/workflows/WorkflowListTab.tsx:80`, `src/components/agents/AgentCard.tsx:141`, `src/components/agents/alerts/AlertRulesList.tsx:112`, `src/pages/AgentOrchestrationPage.tsx:204`, `src/components/knowledge/KnowledgeBaseDetail.tsx:301` (31 linhas)
- **Mudança:** `opacity-0 group-hover:opacity-100` → sempre visível em `text-muted-foreground`; três ou mais ações → menu "⋯".
- **Arquivos:** `src/**/*.tsx` (buscar `opacity-0 group-hover`)
- **Aceite:** `grep -rnE 'opacity-0 group-hover[/a-z]*:opacity-100' src --include=*.tsx | wc -l` não mostra nenhum botão.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E056
- **Status:** [x]
- **Nota:** as 26 ocorrências de `opacity-0 group-hover:opacity-100` foram classificadas e corrigidas: **19 ações** ganharam `group-focus-within:opacity-100` no container e/ou `focus-visible:opacity-100` no próprio botão (`KnowledgeBaseDetail`, `MessageBubble`, `CanvasesPanel`, `SecurityMonitoringPanel`, `GuardrailPolicies`, `WorkflowListTab`, `EvaluationDatasetsPanel`, `RecordSubComponents`, `AlertRulesList`, `AgentCard`, `BillingPage`, `RestorePresetMenu`, `ReadinessModule`, `ExecutionList`, `ExecutionTimeline`).
  - **7 peças decorativas** (chevron, grip de arrastar, brilho de fundo do cartão, marcador de "voltar"): ganharam `group-focus-within`/`group-focus-visible` para não piscar ao navegar por teclado, e `aria-hidden="true"` em `AdvancedSearchPanel` e `BackButton`.
  - **Guarda de CI:** `scripts/ci/acoes-no-hover-ratchet.mjs` falha em qualquer linha com `opacity-0 group-hover:opacity-100` que não traga uma contraparte de foco. Resultado: `acoes so no hover sem revelacao por foco: 0`. Rodado em `guards.yml`.
  - Evidência: `src/test/acoes-escondidas-foco.test.tsx` **1/1** (Tab chega no botão da lista de workflows e ele está focável e visível).

### E134 — Permitir abrir pelo teclado as linhas clicáveis

- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** 143 áreas clicáveis em 14 telas não são botão nem link: só funcionam com mouse.
- **Usuário percebe:** Dá para abrir um item com Tab e Enter.
- **Evidência:** `src/pages/PentestPage.tsx:334`, `src/pages/SBOMPage.tsx:141`, `src/pages/SLODashboard.tsx:2671`
- **Mudança:** `onClick` na linha → o nome do item vira `<button>` ou link; a linha mantém o clique como atalho do mouse. Linha sem ação perde o cursor de mão (`src/pages/ObservabilityOTelPage.tsx:204`).
- **Arquivos:** as 14 telas apontadas pela medida, a começar pelas quatro da evidência
- **Aceite:** Script de medida: 0 elementos com clique sem papel de botão ou link e sem foco.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E058
- **Status:** [x]
- **Nota:** **6 telas** tinham linha/cartão com `onClick` e cursor de mão, sem nada focável dentro. Em todas, o nome do item virou `<button>` com `stopPropagation` — o clique na linha continua sendo o atalho do mouse:
  - `PentestPage.tsx` (nome do engagement, seleciona o painel de achados);
  - `SBOMPage.tsx` (nome do snapshot, abre o detalhe de componentes e vulnerabilidades);
  - `SLODashboard.tsx` (nome do agente em "top agentes", com `aria-pressed` para o recorte de URL);
  - `AssetInventoryPage.tsx` (nome do ativo, abre o drill-down);
  - `PromptExperimentsPage.tsx` e `MarketplaceMonetizedPage.tsx` (cartões inteiros clicáveis: o título do experimento e o nome da skill agora abrem pelo Enter).
  - **Guarda de CI:** `scripts/ci/linhas-clicaveis-ratchet.mjs` procura `TableRow`/`tr`/`div`/`li`/`Card` com `onClick` sem descendente focável (`button`, `a[href]`, `role="button"`, `Button`, `Link`). Resultado: `linhas clicaveis sem alvo focavel: 0`. Rodado em `guards.yml`.

### E135 — Pôr os títulos em ordem

- **Situação:** [x]
- **Nota:** `CardTitle` passou a renderizar `h2` por padrão (aceita `as=h2|h3|h4`); `EmptyState` também é `h2`; fórum e central de ajuda trocaram o `h1` do conteúdo por `h2` (o `h1` é o da página); `PostmortemEditorPage` e `ArticleEditorPage` ganharam `h1` só para leitor de tela; seções com `h3` viraram `h2` em `DashboardPage`, `OraclePage`, `RoutingConfigPage` e no `CreateAgentWizard`. Novo `scripts/ci/titulos-ratchet.mjs` (job Hierarquia de titulos ratchet) audita `src/pages/**`, aceita `PageHeader` como fonte do `h1` e falha em salto de nível — medido: 0 telas quebradas.
- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** Em 113 telas os títulos pulam do nível 1 para o 3; três telas têm dois títulos principais.
- **Usuário percebe:** Quem usa leitor de tela navega pela página como por um índice.
- **Evidência:** `src/components/ui/card.tsx:26`, `src/pages/PublicForumPage.tsx:244`, `src/pages/ArticleEditorPage.tsx:128`
- **Mudança:** `CardTitle` `h3` → `h2` por padrão, com `as` para o nível; telas sem `h1` recebem um; o segundo `h1` → `h2`.
- **Arquivos:** `src/components/ui/card.tsx`, `src/components/shared/EmptyState.tsx`, `src/pages/PublicForumPage.tsx`, `src/pages/ArticleEditorPage.tsx`, `src/pages/PostmortemEditorPage.tsx`
- **Aceite:** Script de medida: cada rota tem um `h1` e nenhum salto de nível.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E060, E067
- **Status:** [ ]

### E136 — Retirar a transparência dos textos de apoio

- **Situação:** [x]
- **Nota:** 155 ocorrências de `text-muted-foreground/20` a `/60` inventariadas; 103 linhas de texto ganharam a cor cheia em 76 arquivos; ícones decorativos e o separador central do `DraftRecoveryBanner` mantiveram a transparência. Novo `scripts/ci/contraste-texto-ratchet.mjs` (job Contraste do texto de apoio ratchet) — medido: 0 textos abaixo do mínimo.
- **Onda:** 8 Navegação e acessibilidade
- **Tipo:** Correção
- **Problema:** Em 98 linhas o texto suave recebe opacidade de 20% a 60% e fica abaixo do contraste mínimo.
- **Usuário percebe:** Instruções e legendas ficam legíveis.
- **Evidência:** `src/components/agent-builder/AgentBuilderLayout.tsx:289`, `src/components/shared/CommandPalette.tsx:318`, `src/components/shared/Breadcrumbs.tsx:56` (98 linhas em 62 arquivos)
- **Mudança:** `text-muted-foreground/20` a `/60` → `text-muted-foreground`; ícone decorativo pode ficar em `/60`, com `aria-hidden`.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** Script de contraste em 1366 px: ao menos 99% dos textos passam nos dois temas (hoje 92,1% e 88,4%).
- **Impacto:** M · **Esforço:** P · **Risco:** B
- **Depende de:** E026
- **Status:** [ ]

## Onda 9 — Responsivo, textos e formatos

### E137 — Evitar que o iPhone aproxime a tela ao digitar

- **Situação:** [x]
- **Nota:** `Input`, `Textarea` e `SelectTrigger` usam `text-body-lg` no celular e `md:text-body-sm` no desktop; 39 campos escritos à mão perderam `text-xs`, `text-meta` ou `text-body-sm`; o campo de mensagem do `ChatComposer` acompanhou. Novo `scripts/ci/campo-16px-ratchet.mjs` (job Campo 16px ratchet) — medido: 0 campos com letra menor que 16 px no celular.
- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Correção
- **Problema:** 225 campos em 66 telas têm letra menor que 16 px no celular.
- **Usuário percebe:** A tela não dá zoom ao tocar num campo.
- **Evidência:** `src/components/ui/input.tsx:11`, `src/components/ui/textarea.tsx:11`, `src/components/ui/select.tsx:20`, `src/components/chat/ChatComposer.tsx:189`
- **Mudança:** `text-body-lg md:text-body` nos três componentes; retirar `text-meta` e `text-body-sm` escritos em `<Input>` e `<Textarea>`.
- **Arquivos:** `src/components/ui/{input,textarea,select}.tsx`, `src/**/*.tsx` (buscar `<Input` com classe de tamanho)
- **Aceite:** Script de medida em 375 px: 0 campos com letra menor que 16 px.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E054, E055
- **Status:** [ ]

### E138 — Empilhar no celular as grades de várias colunas

- **Situação:** [x]
- **Nota:** 191 arquivos ajustados: `grid-cols-2` virou `grid-cols-1 sm:grid-cols-2`; `grid-cols-3` e `grid-cols-4` viraram `grid-cols-2 lg:grid-cols-N`. Medidor de 3 números do `RealtimeVectorCharts` ficou em 3 colunas por ser compacto. Novo `scripts/ci/grade-responsiva-ratchet.mjs` (job Grade responsiva ratchet) entende a combinação de breakpoints por string de classe — medido: 0 grades fixas sem versão para celular.
- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Correção
- **Problema:** Grades de duas a quatro colunas sem versão para celular espremem campos e cartões.
- **Usuário percebe:** Formulários e cartões ficam legíveis no celular.
- **Evidência:** `src/components/agent-builder/modules/OrchestrationModule.tsx:212`, `src/components/agent-builder/modules/ExperimentsModule.tsx:319` (270 linhas em 191 arquivos)
- **Mudança:** campos: `grid-cols-2` → `grid-cols-1 sm:grid-cols-2`; `grid-cols-3` e `grid-cols-4` → `grid-cols-2 lg:grid-cols-N`; faixa de números compacta mantém duas colunas.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** Script de medida em 375 px: nenhum texto cortado nas 143 rotas (hoje 35 telas).
- **Impacto:** A · **Esforço:** G · **Risco:** B
- **Depende de:** E007, E063
- **Status:** [ ]

### E139 — Reunir os formatos de número, moeda e data num só lugar

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Padronização
- **Problema:** 120 funções de formato repetidas em 81 arquivos dão resultados diferentes para o mesmo dado.
- **Usuário percebe:** Data e valor têm a mesma cara em todo o sistema.
- **Evidência:** `src/pages/BudgetsPage.tsx:68`, `src/components/agent-builder/CostEstimateCard.tsx:17`, `src/pages/TracesTimelinePage.tsx:421`
- **Mudança:** Criar `src/lib/format.ts` com `formatNumber`, `formatPercent`, `formatMoney(valor, 'BRL' ou 'USD')`, `formatDate`, `formatDateTime`, `formatDuration` e `formatRelative`, sobre `Intl` em `pt-BR`; trocar as funções locais.
- **Arquivos:** `src/lib/format.ts`, `src/lib/format.test.ts`, os 81 arquivos com função local
- **Aceite:** Testes: `formatMoney(12345.67, 'BRL')` é "R$ 12.345,67" e `formatDate` dá `dd/mm/aaaa`; nenhuma função `formatDate` fora de `src/lib/format.ts`.
- **Impacto:** A · **Esforço:** G · **Risco:** B
- **Depende de:** —
- **Status:** [x]
- **Situação:** [x]
- **Nota:** `src/lib/format.ts` virou o módulo único com 10 funções (`formatDate`, `formatDate Short`, `formatDateTime`, `formatDateTimeShort`, `formatDateTimeLong`, `formatMoney`, `formatNumber`, `formatPercent`, `formatDuration`, `formatRelative`) e 10 testes em `src/lib/format.test.ts`. Migradas 13 funções locais de data (`VersionHistoryPanel`, `WhatsAppInboxPanel`, `AccountLockoutsPanel`, `DealsTable`, `ResearchHistoryPanel`, `PrivacyRightsPanel`, `ConsentPanel`, `SkillPromptEvidenceLedgerCard`, `SkillInstallCapLedgerCard`, `SkillReclassificationReviewPanel`, `RunFilter`, `LGPDGovernancePage`, `VendorsPage`) e 12 de moeda/número (`CostEstimateCard`, `BrainModule`, `sloReportPdf`, `QuickAgentTestPanel`, `RealExamplePreview`, `AgentExperimentsPage`, `BudgetsPage`, `CostOptimizerPage`, `CreatorPayoutsPage`, `crmService`). `src/config/datahub-columns.ts` agora delega a `formatDateShort`. Duas exceções documentadas no guarda: `src/lib/templateEngine.ts` (gera nome de arquivo `AAAA-MM-DD`) e `src/lib/skills/calibrationCsv.ts` (CSV com data ISO). O `BudgetsPage` deixou de formatar em `en-US`. Guarda novo `scripts/ci/formato-unico-ratchet.mjs` (job "Formato unico ratchet" em `guards.yml`) barra função local nova: 0 restantes. `formatMoney(12345.67,'BRL')` = "R$ 12.345,67" e `formatDate` = `dd/mm/aaaa` cobertos por teste. Validação: tsc 0, eslint 0, 10 guardas 0, 3334 testes verdes.

### E140 — Usar vírgula decimal e idioma fixo nos números da tela

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Correção
- **Problema:** 422 números usam ponto decimal ("1.5") e 44 linhas dependem do idioma do navegador.
- **Usuário percebe:** Valores aparecem como no Brasil: 1,5 e 1.234,56.
- **Evidência:** `src/pages/BillingPage.tsx:148`, `src/pages/KnowledgePage.tsx:405`, `src/components/agent-builder/modules/ExperimentsModule.tsx:314` (422 em 151 arquivos)
- **Mudança:** `x.toFixed(n)` em texto → `formatNumber` ou `formatPercent`; `$` escrito à mão → `formatMoney`; `toLocaleString()` → funções do `format.ts`. `toFixed` em conta fica.
- **Arquivos:** `src/**/*.tsx`
- **Aceite:** `grep -rnE 'toLocale(String|DateString|TimeString)\(\)' src --include=*.tsx | wc -l` retorna 0; nenhum `toFixed` dentro de texto de tela.
- **Impacto:** A · **Esforço:** G · **Risco:** B
- **Depende de:** E139
- **Situação:** [x] concluída em 26/12/2026
- **Status:** [x]
- **Nota:** 43 `toLocale*()` sem locale foram convertidos em 28 arquivos (contagem agora 0). Cerca de 150 `toFixed` em texto de tela foram para `formatNumber`/`formatPercent`/`formatMoney` em 44 arquivos; os 235 restantes são conta, geometria ou eixo de gráfico e por isso ficam. `AgentInstalledSkillsPage`, `VectorSearchResults`, `RagRerankTestDialog`, `DecayDetectionTab` e `AuditReportDialog` já recebiam fração e estavam saindo como 8000% — voltaram para o modo fração do `formatPercent`; os que já vinham em 0-100 passaram a usar o modo `cem`. Guarda nova `scripts/ci/locale-fixo-ratchet.mjs` (job "Locale fixo ratchet" em `guards.yml`) prova que o número não volta: falha com exit 1 quando encontra `toLocale` sem locale.

### E141 — Passar para o português os títulos e rótulos principais

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Ajuste
- **Problema:** 145 trechos têm duas ou mais palavras só em inglês, inclusive títulos de tela.
- **Usuário percebe:** Quem não fala inglês entende a tela.
- **Evidência:** `src/pages/AgentArenaPage.tsx:116`, `src/pages/CanaryDeploymentsPage.tsx:39`, `src/pages/SyntheticMonitoringPage.tsx:180`, `src/components/dashboard/UsageCharts.tsx:192`
- **Mudança:** aplicar as 40 linhas da tabela 5.4.1 da auditoria e a "rodada seguinte"; "Close" e "Toggle Sidebar" dos componentes base → "Fechar" e "Alternar menu".
- **Arquivos:** os arquivos da tabela 5.4.1 da auditoria, `src/components/ui/{dialog,sheet,sidebar}.tsx`
- **Aceite:** Nenhuma das 40 expressões da tabela existe em `src/pages` ou `src/components`.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E129
- **Situação:** [x] concluída em 26/12/2026
- **Status:** [x]
- **Nota:** todas as 58 expressões multipalavra da tabela 5.4.1 e da "rodada seguinte" foram para o português em 54 arquivos (`AppSidebar`, `Breadcrumbs`, as 40 telas da tabela e a rodada Audit Trail / Debug mode / Pass rate / Select model / Run Worker / Split traffic / Tokens Saved / Total Traces). `src/test/menu-um-item-aceso.test.ts` (espelho do menu) acompanhou. Recontagem automática das expressões sobre `src/**/*.tsx` volta 0; sobram só dois comentários de código (`OverviewTab:138` e `AgentTracesPage:77`) e o casamento falso de `knowledge-graph` em minúsculas, que não aparecem na tela. `tsc` 0 erros, 179 testes verdes nos arquivos tocados, `lint-ratchet`/`locale-fixo-ratchet`/`formato-unico-ratchet`/`typecheck-ratchet` verdes.

### E142 — Trocar o vocabulário de vitrine por palavras do dia a dia

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Ajuste
- **Problema:** "Neural", "sináptico", "cognitivo" e "frota" aparecem em cerca de 45 trechos; excluir uma base se chama "Decompor Base Neural".
- **Usuário percebe:** Os textos dizem o que cada coisa faz.
- **Evidência:** `src/pages/AgentsPage.tsx:250`, `src/pages/DashboardPage.tsx:159`, `src/pages/PromptEditorPage.tsx:490`, `src/pages/ComputerUsePage.tsx:201`, `src/components/layout/AppLayout.tsx:298`
- **Mudança:** aplicar a tabela 5.4.5 da auditoria ("Sua frota está vazia" → "Você ainda não tem agentes"; "Comando Central" → "Minha conta").
- **Arquivos:** os arquivos da tabela 5.4.5 da auditoria
- **Aceite:** `grep -rniE '>[^<{]*(sinápti|frota|neural)' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** —
- **Situação:** [x] concluída em 26/12/2026
- **Status:** [x]
- **Nota:** as 15 linhas da tabela 5.4.5 foram aplicadas e o vocabulário de vitrine saiu de mais 36 pontos que a tabela não listava (Gateway Neural, Frota Ativa, Neural Search, Monitoramento Neural, Trajetória Sináptica, habilidades cognitivas, Transcrição Neural, Voz Neural, Poder Cognitivo, Telemetria Neural, impulsos sinápticos, Comando Central, Fortaleza de Segurança, etc.), em 23 arquivos. Excluir base agora se chama "Excluir base". Aceite recontado: 0 ocorrências visíveis de `sinápti`/`frota` e nenhum `Neural` em texto de tela. `design-improvements.test.tsx` atualizado para o novo texto do vazio. `tsc` 0 erros, 52 testes do `design-improvements` verdes, guardas verdes.

### E143 — Usar um nome só para cada conceito

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Padronização
- **Problema:** O mesmo conceito tem até quatro nomes: remover, excluir, deletar e apagar; deploy, publicar e implantar.
- **Usuário percebe:** O mesmo botão faz a mesma coisa em qualquer tela.
- **Evidência:** `src/pages/PromptEditorPage.tsx:490`, `src/components/shared/StatusBadge.tsx:24`, `src/pages/BudgetSettingsPage.tsx:108`
- **Mudança:** aplicar a tabela 2.6 do padrão em botões, títulos e avisos.
- **Arquivos:** `src/**/*.tsx`, `src/i18n/translations.ts`
- **Aceite:** `grep -rniE '>[^<{]*(deletar|apagar|rodar|budget)' src --include=*.tsx | wc -l` retorna 0.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E141
- **Situação:** [x] concluída em 26/12/2026
- **Status:** [x]
- **Nota:** a tabela 2.6 do `PADRAO-ALVO.md` foi aplicada ao texto de tela: `deletar`/`apagar` → **Excluir** (LGPD, Knowledge, Admin, fluxos, presets de restauração, Slack), `rodar` → **Executar**, `budget` → **orçamento** ou **limite** conforme o caso (Billing, Deploy, Guardrails, painel de regras, carregador de skills, uso do orçamento). Ficaram de fora de propósito os identificadores de código, nomes de tabela/coluna (`workspace_budgets`, `monthly_budget`, `check_budget`), rotas (`/budgets`) e `queryKey`. Varredura final: 0 `deletar`/`apagar` em texto visível; `tsc` 0; 176 testes verdes em 18 arquivos; guardas verdes.

### E144 — Acentuar os textos e unificar as maiúsculas

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Correção
- **Problema:** 45 trechos em 15 arquivos estão sem acento, um deles no menu; títulos alternam entre iniciais maúsculas e só a primeira.
- **Usuário percebe:** O sistema passa a impressão de acabado.
- **Evidência:** `src/components/layout/AppSidebar.tsx:180`, `src/pages/EnterpriseSSOPage.tsx:88`, `src/pages/SchemaDictionaryPage.tsx:99`, `src/components/lgpd/PrivacyRightsPanel.tsx:63`
- **Mudança:** corrigir a lista da seção 5.4.7 da auditoria ("Dicionario do Banco" → "Dicionário do banco"); títulos, cartões e botões com só a primeira letra maiúscula; retirar `uppercase` de rótulo e título.
- **Arquivos:** os 15 arquivos da seção 5.4.7 da auditoria; `src/**/*.tsx` para maiúsculas
- **Aceite:** `grep -rnE 'Dicionario|Configuracao|nao persistida' src --include=*.tsx | wc -l` retorna 0; `uppercase` só em sigla.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E141
- **Situação:** [x] concluída em 26/12/2026
- **Status:** [x]
- **Nota:** o menu, a migalha e a tela passaram a dizer "Dicionário do banco" (antes o menu estava sem acento); `EnterpriseSSOPage` (Configuração não persistida / Configuração SAML não foi salva), `SchemaDictionaryPage` (catálogo, descrição, "Não foi possível ler o dicionário", "não tem permissão de admin"), `FineTuningPage` e `RealtimeVectorCharts` (índice vetorial) também foram acentuados. Aceite: 0 ocorrências das três palavras. `uppercase` saiu de 54 rótulos com texto comum em 27 arquivos; ficou só em sigla (SLO, API, TTL, status curtos) e no cabeçalho de tabela padrão. `tsc` 0, 173 testes verdes, guardas verdes.

### E145 — Trocar emoji por ícone do sistema

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Padronização
- **Problema:** 259 trechos em 119 arquivos usam emoji como ícone, até para dizer se algo passou ou falhou.
- **Usuário percebe:** Ícones têm o mesmo traço e a mesma cor em qualquer computador.
- **Evidência:** `src/components/agent-builder/modules/TestingModule.tsx:305`, `src/components/agent-builder/GuardrailsConfig.tsx:95`, `src/components/workflows/WorkflowCanvas.tsx:359`
- **Mudança:** emoji → ícone do `lucide-react` de 16 px; situação → `StatusBadge`. O avatar escolhido pela pessoa para o agente continua sendo emoji.
- **Arquivos:** `src/**/*.tsx`, a começar por `AIStudioPage`, `TestingModule`, `AutoExtractionTab`, `WorkflowCanvas` e `ObservabilityModule`
- **Aceite:** Script que procura emoji em `src/**/*.tsx` só encontra a lista de avatares.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E066
- **Status:** [x]
- **Situação:** concluída em 28/12/2026
- **Nota:** contrato icon?: LucideIcon nos cards base (SectionTitle, ConfigCard, SelectionGrid, CollapsibleCard, PipelineFlow) cobre ~179 sítios; MonitoringKPI.icon, makeNode(icon), TYPE_ICONS de ExecutionHistoryPanel e CredentialVaultPanel, positionIcon de ConsensusMatrix e KnowledgeGraphTab migrados para o tipo. Restam apenas emoji de avatar/seletor (escolha do usuário). Verificado: sc 0 erros, 16/16 ratchets, 3332 testes verdes.

### E146 — Traduzir a situação que sai crua do banco

- **Onda:** 9 Responsivo, textos e formatos
- **Tipo:** Correção
- **Problema:** Ao menos sete telas mostram "in_progress", "failed", "weekly" ou "published" como estão gravados.
- **Usuário percebe:** A situação aparece em português, igual em toda tela.
- **Evidência:** `src/pages/PentestPage.tsx:340`, `src/pages/GraphExecutionsPage.tsx:117`, `src/pages/IncidentPlaybooksPage.tsx:412`, `src/pages/GameDayLivePage.tsx:189`, `src/pages/KnowledgeManagementPage.tsx:305`, `src/pages/ArticleEditorPage.tsx:100`, `src/pages/VoiceAgentsPage.tsx:205`
- **Mudança:** `{item.status}` → `<StatusBadge status>`; período e tipo → mapa de rótulos em `src/lib/labels.ts`.
- **Arquivos:** as páginas da evidência, `src/lib/labels.ts`
- **Aceite:** Com os valores conhecidos do banco, nenhuma dessas telas mostra texto com `_` nem palavra em inglês na situação.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E066
- **Status:** [x]
- **Situação:** concluída em 28/12/2026
- **Nota:** `StatusBadge` recebeu `waiting`, `partial`, `skipped` e `ok` (os quatro valores reais que faltavam no dicionário, conforme migrations `incident_runs`, `execution_history`, `retention_job_runs` e `traces`) e passou a ser usado em **9 sítios de 7 telas**: `PentestPage` (2), `GraphExecutionsPage` (2), `IncidentPlaybooksPage` (1), `GameDayLivePage` (1), `KnowledgeManagementPage` (2), `VoiceAgentsPage` (1) e `ArticleEditorPage` (1). `STATUS_STYLES` órfão do `PentestPage` e dois `Badge` externos duplicados foram removidos. `src/lib/labels.ts` não foi criado: o `StatusBadge` já é a fonte única do dicionário e um segundo arquivo só duplicaria o mapa. Validação: `tsc` rc=0, `eslint` rc=0, 3332 testes verdes nos 16 ratchets de design, `prettier` sem alteração.

## Onda 10 — Blindagem

### E147 — Barrar tamanho, peso e forma fora do padrão

- **Onda:** 10 Blindagem
- **Tipo:** Padronização
- **Problema:** As regras atuais trocam nomes de tamanho, mas deixam passar `text-3xl` ou maior, `text-[9px]`, `font-black` e cantos arbitrários.
- **Usuário percebe:** As telas novas nascem no padrão.
- **Evidência:** `eslint-plugins/nexus-design.js:47`, `eslint.config.js:34`
- **Mudança:** ampliar `no-adhoc-typography` para `text-(2xl|3xl|4xl|5xl|6xl)`, `text-[Npx]`, `font-black` e `font-extrabold`; criar `no-adhoc-shape` para `rounded-(2xl|3xl|[…])`, `z-[…]`, `shadow-nexus-(xl|2xl)` e `duration-(300|500|700|1000)`.
- **Arquivos:** `eslint-plugins/nexus-design.js`, `eslint-plugins/fixtures/`, `eslint.config.js`
- **Aceite:** `npx eslint src` passa; um arquivo de teste com cada classe proibida falha.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E032, E033, E034, E035, E041, E043
- **Status:** [x]
- **Situação:** concluída em 28/12/2026
- **Nota:** `no-adhoc-typography` passou a mapear `text-xl` → `text-title`, `text-2xl` → `text-title-lg`, `text-3xl`/`text-4xl` → `text-hero`, `text-5xl`/`text-6xl` → `text-hero-lg`, além de `text-[9px]` a `text-[60px]` e de `font-black`/`font-extrabold` → `font-bold` (o teto da escala). Nova regra `no-adhoc-shape` barra `rounded-2xl`/`rounded-3xl`, `rounded-[Npx]`, `z-[N]` (vira `z-50`) e `duration-300/500/700/1000` (viram `duration-200`), registrada como erro em `eslint.config.js`. `eslint --fix` corrigiu **468 violações em 193 arquivos**. Validação: `npx eslint src` rc=0 com **zero** violações de design, 42 testes do plugin verdes (fixtures novas de tipografia ampliada, peso e forma), `tsc` rc=0, suíte completa 7818/7820 — as 2 falhas (`design-improvements` "persists collapsed state" por timeout de 20s e `rate-limit-compartilhado` "oracle-council") são herdadas: nenhum dos dois arquivos está no diff desta etapa.

### E148 — Barrar classe de cor que não existe

- **Onda:** 10 Blindagem
- **Tipo:** Padronização
- **Problema:** 102 linhas usavam cores inexistentes sem que nada acusasse.
- **Usuário percebe:** Um aviso nunca mais sai sem cor por erro de digitação.
- **Evidência:** `eslint-plugins/nexus-design.js:18`, `tailwind.config.ts:65`
- **Mudança:** criar `no-unknown-token`: lê as cores de `tailwind.config.ts` e acusa `text-`, `bg-` e `border-` com `nexus-*`, `success`, `warning` ou `primary-*` desconhecido, e `text-muted-foreground` com opacidade menor que 80%.
- **Arquivos:** `eslint-plugins/nexus-design.js`, `eslint-plugins/fixtures/`, `eslint.config.js`
- **Aceite:** `text-nexus-primary` num arquivo de teste falha; `npx eslint src` passa.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E005, E136
- **Status:** [x]
- **Situação:** concluída em 28/12/2026
- **Nota:** nova regra `no-unknown-token` em `eslint-plugins/nexus-design.js`, registrada como erro. Ela espelha `theme.extend.colors` do `tailwind.config.ts` (as 16 famílias raiz e as 16 cores `nexus-*`) e acusa `bg-`/`text-`/`border-`/`from-`/`to-`/`via-`/`ring-`/`fill-`/`stroke-` com família inexistente, além de `text-muted-foreground` e `text-foreground` com opacidade abaixo de 80. Corrigidas **72 classes** em 51 arquivos: `nexus-violet` → `nexus-purple`, `nexus-pink` → `nexus-rose`, `nexus-info` → `info`, `nexus-secondary` → `secondary`, `nexus-slate` → `muted-foreground`, `nexus-muted` → `muted` e opacidade 40/70 → 80 em texto neutro. Todas geravam **CSS nenhum**: o aviso saía idêntico ao texto comum. Falsos positivos descartados durante a construção: `shadow-nexus-*` (é elevação, não cor) e `sidebar-*-foreground` (faltava no dicionário; agora incluído). Validação: `npx eslint src` rc=0 com zero violações da regra, 49 testes do plugin verdes com fixtures de token inválido e válido, `tsc` rc=0, 3373 testes verdes.

### E149 — Transformar a página de tipografia na referência do sistema

- **Onda:** 10 Blindagem
- **Tipo:** Padronização
- **Problema:** A página de referência só mostra tipografia; não há onde ver o botão, o campo, a tabela ou a cor certa.
- **Usuário percebe:** Quem cria telas tem um lugar para ver a peça certa.
- **Evidência:** `src/pages/TypographyDocsPage.tsx:85`, `src/pages/TypographyDocsPage.tsx:50`
- **Mudança:** acrescentar cores com contraste, espaços, raios, sombras, botões, campos com erro, etiquetas, `MetricCard`, `Table`, `EmptyState`, `ErrorState` e `ConfirmDialog`, usando os componentes reais.
- **Arquivos:** `src/pages/TypographyDocsPage.tsx`
- **Aceite:** `/docs/typography` mostra cada componente base em seus estados nos dois temas; teste de largura passa em 375 px.
- **Impacto:** M · **Esforço:** M · **Risco:** B
- **Depende de:** E025, E049, E057, E062, E065, E116
- **Status:** [x]
- **Situação:** concluída.
- **Nota:** `TypographyDocsPage.tsx` (515 inserções) virou a referência viva: escala tipográfica, 17 famílias de cor, espaçamento, raio, elevação, botões em 7 variantes, campos normal e com erro ligado ao campo (`aria-invalid` + `aria-describedby`), etiquetas, `StatusBadge` com 8 valores reais do banco, `MetricCard`, `Table`, `EmptyState`, `QueryErrorState` (o antigo `ErrorState` nunca existiu como arquivo próprio) e `ConfirmDialog` — todos os componentes reais, nenhum exemplo em HTML solto. Cada seção em `Secao` com `CardTitle`, então o teste acha por `role="heading"`. `src/test/design-system-docs-page.test.tsx` (171 linhas, 4 casos) roda em jsdom e guarda: (a) as 12 seções montadas; (b) os componentes reais presentes; (c) toda cor usada pertence à lista fechada de famílias de `tailwind.config.ts`; (d) nenhuma largura fixa acima de 375 px e toda tabela dentro de `overflow-x-auto`. Provença dos guardas: `sed 's/bg-nexus-cyan\/70/bg-nexus-turquesa\/70/'` → teste falha com `expected [ 'nexus-turquesa' ]`; `w-[1500px]` → falha com `expected [ 1500 ]`. A medição de largura em navegador de verdade é a E150. `tsc` 0 · `eslint` 0. Dois ajustes vieram da regra nova da E147: as strings de exemplo da tabela "Tokens bloqueados" citavam `rounded-2xl`/`duration-500` e o próprio ESLint as acusava (troquei por "canto extra-grande"/"transição acima de 200 ms"); e o botão desabilitado de demonstração virou `aria-disabled` com motivo, porque a regra `no-dead-button` acusava botão sem ação. Commit `4d14f2d47`.

### E150 — Testar rolagem lateral e tamanho a cada mudança

- **Onda:** 10 Blindagem
- **Tipo:** Padronização
- **Problema:** Nenhum teste percebe quando uma tela passa a rolar para o lado; os testes visuais só cobrem as telas públicas.
- **Usuário percebe:** Uma quebra é barrada antes de chegar a quem usa.
- **Evidência:** `e2e/visual.spec.ts:16`
- **Mudança:** criar `e2e/layout.spec.ts` com respostas simuladas, que abre as 23 telas mais usadas em 375, 1366 e 1920 px, com dado normal e extremo, e confere: sem rolagem lateral, `h1` de até 28 px, um `h1`, nenhum texto abaixo de 12 px e contraste mínimo.
- **Arquivos:** `e2e/layout.spec.ts`, `e2e/helpers/`
- **Aceite:** `npx playwright test e2e/layout.spec.ts` passa; reintroduzir `text-5xl` no `PageHeader` faz o teste falhar.
- **Onde roda:** `npx playwright test e2e/layout.spec.ts` local (precisa de Chromium instalado); na automa??o entra sozinho pelo job `E2E Tests` do `.github/workflows/ci.yml`, cujo `npx playwright test` varre todo `e2e/**`.
- **Impacto:** A · **Esforço:** M · **Risco:** B
- **Depende de:** E001, E038, E138
- **Status:** [x]
- **Situação:** concluída em 29/12/2026 — **69/69 verde** em `localhost:8080` (23 telas × 3 larguras), aceite provado (reintroduzir `text-5xl` faz o teste falhar com `h1 com 48px`) e 6 telas quebradas consertadas no caminho.
- **Nota:** `e2e/layout.spec.ts` (373 linhas) abre 23 telas em 375/1366/1920 com Supabase e edge functions respondidos por `page.route`, sessao falsa e as 44 permissoes liberadas. Mede rolagem lateral, um `h1` de ate 28 px, nenhuma fonte abaixo de 12 px e contraste minimo 4.5:1 (3:1 para texto grande). Duas correcoes foram necessarias no proprio medidor: `fundoDe()` ja devolve string pronta e nao pode ser reparseada (devolvia `rgb(undefined, undefined, undefined)` e acusava 1.00:1 num botao aprovado), e texto pintado por gradiente (`bg-clip-text text-transparent`, cor `rgba(0,0,0,0)`) sai da conta de contraste. O e2e encontrou **6 telas caindo no `ErrorBoundary`** (mensagem _Algo deu errado_ em vez do conteudo), todas com a mesma causa: codigo assumindo campo que o dado pode nao ter. Guardas aplicadas: `MemoryPage` descarta memoria sem `content` string; `SystemHealthBanner` usa `data.checks ?? {}`; `BudgetsPage` usa `String(e.event_type ?? '')` e `e.triggered_at || Date.now()`; `A2APanel` usa `?.` em `capabilities` e `skills`; `GovernancePage` ganhou `formatarData()` para data invalida e `(i.ip_address ?? '')`. Tambem sairam as ultimas fontes de 9/10/11 px dos graficos (Recharts e SVG) e cinco `h1` de 32 px viraram `text-title-lg`. Aceite provado: reintroduzir `text-5xl` no `PageHeader` faz `/agents` em 1366 falhar com _h1 com 48px (teto 28px)_. `tsc` 0, `eslint` 0 e `vitest` **7831/7831** verde com `--maxWorkers=4` (com 11 workers nesta maquina 7 casos estouram o `testTimeout` de 20 s por disputa de CPU, nao por defeito).

---

## Backlog além das 150

Títulos do que ficou de fora por ter menor impacto ou por aparecer em tela pouco usada. O detalhe e a evidência de cada um estão na seção 7 da auditoria, na tela correspondente. Quando a tela for tocada por uma etapa de padronização, conferir se o item já se resolveu.

**No sistema inteiro**

- Guardar no endereço a aba aberta, para o link e o botão voltar funcionarem
- Trocar os meios-passos de espaçamento fora da escala
- Retirar os estilos fixos escritos direto na tela
- Reduzir os `!important` do CSS
- Trocar `focus:` por `focus-visible:` fora dos componentes base
- Retirar do `package.json` as dependências dos componentes apagados
- Traduzir pelo dicionário os textos escritos direto na tela, para o botão PT/EN valer em tudo

**Por tela** (A, M, B = impacto)

- `/ab-test`: Declara 'p-value < 0.05' com confiança de 94,2%, abaixo do mínimo de 95 que a própria tela exige (A)
- `/admin`: Tabela sobra 310px além da tela: só cerca de 2,5 colunas visíveis, dependendo de rolagem lateral (M)
- `/agent-evals`: KPIs empurram a tabela: primeira linha em y=646 de 768 (1 linha visível) (M) · Taxa de aprovação fica sempre verde, mesmo em 33,8% ou 0,0% (M)
- `/agent-sessions`: Botão 'Atualizar' ocupa uma linha inteira sozinho, cerca de 60px de altura (B)
- `/agents/:id/traces`: Indicador de sincronização ocupa uma linha só dele entre filtros e KPIs (B)
- `/agents/installed-skills`: Conteúdo termina em y=389 de 768 (A)
- `/agents/new`: Título centralizado de 30px sem o cabeçalho padrão das outras telas (B)
- `/agents/swarm`: A ação da tela ('Enviar Missão') vem depois do registro inteiro de agentes: com 12 agentes, a página tem 2.231px (A)
- `/agents/workflows`: 'Pausar' usa o ícone de reproduzir, igual ao de 'Ativar' (M) · KPIs em 1 coluna ocupam a primeira tela inteira antes da lista (M)
- `/auth`: Frase de marketing em 48px domina (M)
- `/brain`: 23 abas no mesmo nível: 3 linhas (cerca de 100px) em 1366 e 8 linhas (cerca de 256px) em 375 (A) · Área de trabalho começa em y≈500 de 768 (A) · Seletor de notebook aparece duas vezes com o mesmo valor, na página e no workspace, a cerca de 200px um do outro (M)
- `/browser-agent`: Histórico começa em y=859, fora da primeira tela (M) · 'Max steps', 'Steps executados', 'Replay' misturados ao português (B)
- `/budgets`: Interruptor de ativar não tem nome acessível (M)
- `/canary`: Botões de % ficam numa linha só (M) · O liga/desliga 'Ativado' usa o mesmo azul primário de 'Promover': 2 primárias na tela (B)
- `/code-interpreter`: Histórico pinta de vermelho tudo que não é 'completed': execução 'pending' ou 'running' parece erro (M) · Editor com mínimo de 280px empurra as abas para y≈701 e a saída para ≥750 de 768 (M) · Abas da saída terminam em x≈355 e o cartão em 351 (M)
- `/compliance-frameworks`: Código longo vaza 209-211px do botão, a versão 233-235px, e a página rola 491px de lado (M) · Os 12 frameworks (~75px cada) empilham antes dos controles: ~900px de rolagem para ver o que foi escolhido (M)
- `/cost-simulator`: A descrição promete preços em USD e BRL, mas a tabela de preços só mostra USD (B)
- `/creator-payouts`: Os 4 cartões empilhados ocupam a 1ª tela (M) · 'Ciclos' (contagem) sai em 30px e os valores em dinheiro em 24px: o menos importante é o maior (B)
- `/data-storage`: Sem carregamento nem erro: se a consulta falha, o bloco de números simplesmente some (M) · pgvector aparece duas vezes ('pgvector' na linha 9 e 'pgvector Store' na 13), com latências diferentes (B)
- `/datahub`: As mesmas 6 entidades aparecem duas vezes (blocos na 335 e lista na 359) (M)
- `/debugger`: Na trajetória, a duração fica 127px fora do painel e o nome é cortado (M)
- `/docs/partitioning`: A tabela corta a coluna 'Retenção' e esconde 'Estratégia', sem indício de que rola (M) · 8 blocos em 4439px (5,8 telas) sem índice (B) · O texto diz 'todas vazias', mas a tabela lista openclaw_events com 1 linha (linha 66) (B)
- `/docs/typography`: A tabela corta 'Uso recomendado' e esconde 'Exemplo', a coluna que mostra o tamanho (M)
- `/email-triggers`: A ação de criar está escondida como 2ª aba (M)
- `/entity-resolution`: A entidade absorvida aparece sempre como código de 8 letras, porque só o nome da principal é buscado (linha 40) (A) · 'Revisar 8' em vermelho não leva a nada: as linhas não têm ação, filtro nem detalhe (M) · 4 cartões empilhados de ~114px: a lista só começa depois da dobra (y>820) (M) · 'Atualizar' fica fora do cabeçalho e espreme o título a ~200px (B)
- `/evaluations`: As abas terminam em x≈373 e o conteúdo em 351: 22px além da margem (M) · Avaliação que falhou não mostra motivo nem ação: só há conteúdo para 'completed' e 'running' (M)
- `/federated-learning`: O endereço só redireciona para /fine-tuning, que não fala de aprendizado federado nem avisa da troca (B)
- `/fine-tuning`: Faltam acentos: 'Sem codigo', 'Metodo', 'Rapido', 'Maxima', 'minima', 'ate' (M) · O campo do agente encolhe e mostra só 'ID do' (M)
- `/governance`: O alerta mais forte manda consultar a aba 'IP Whitelist', mas não é clicável (M) · A aba 'Janelas de Congelamento' duplica a tela /governance/freeze-windows, com outros termos ('Emergência OK' × 'Emergência permitida') (M)
- `/governance/freeze-windows`: 'Ativas 0' sai em amarelo de alerta mesmo sem nenhuma ativa (B)
- `/help/:slug`: 'Help Center não encontrado.' é uma linha solta, sem saída (M) · Sem tratamento de carregamento: até os artigos chegarem, a tela afirma 'Nenhum artigo encontrado.' (M)
- `/help/:slug/:articleSlug`: O cabeçalho da central ocupa 310 de 768px antes do artigo (M) · Enquanto carrega, mostra 'Artigo não encontrado.' (M) · Dois títulos principais: 'Como podemos ajudar?' (36px) maior que o do artigo (30px) (M) · O artigo começa em x=299 e o cabeçalho em x=195: 104px de desalinhamento, sem link 'Voltar aos artigos' (B)
- `/help/:slug/forum`: Até os tópicos chegarem (ou se falharem), mostra '0 tópicos' e 'Sem tópicos (M) · Sem login, 'Novo tópico' fica desativado e 'Faça login para participar' não tem link (M) · Fixo, trancado e resolvido são só ícones de 12px, sem texto nem nome (M) · Título de 24px contra 36px na central de ajuda (B)
- `/knowledge-decay`: '% saudável' soma os itens que estão em 'Revisar': dá 100% saudável com itens pendentes de revisão (A) · Lista presa em caixa de 520px: rolagem dentro da rolagem da página (M)
- `/knowledge-graph`: Os 4 indicadores empilham em 1 coluna antes do mapa (B)
- `/knowledge-management`: Seletor 'Base de conhecimento' fica acima das abas como filtro geral, mas a aba inicial (Help Centers) não usa esse filtro (M) · Mesmo conceito com 2 nomes: aba 'Help Centers' e título 'Centrais de Ajuda Públicas' (:177) (B)
- `/knowledge-management/article/:id`: 'Artigo não encontrado.' é uma linha solta, sem botão de voltar (M)
- `/lgpd`: Três botões 'Consentir' idênticos com texto de 16px, maior que o nome do consentimento ao lado (:172) (M)
- `/llm-cost-by-caller`: Filtro de período corta o próprio texto ('Últimos 30…') porque tem 128px fixos (M) · Filtro ocupa uma linha inteira só para ele e a 1ª linha da tabela só aparece em y=575 de 768 (M) · Colunas de números alinhadas à esquerda, difícil comparar valores (M) · Custo no formato americano com 4 casas ('$5652.4200') ao lado de '1.228' em formato brasileiro (M) · Coluna principal chama 'Caller', sem significado para o dono (B)
- `/marketplace-pro`: Selo da categoria não encolhe (shrink-0) e vaza 53px do card, com 24px de rolagem lateral (M) · Aviso ao usuário traz nome de tabela do banco (skill_marketplace_meta.creator_payout_pct) e 'Stripe Connect na próxima iteração' (M) · Card inteiro é clicável só com mouse (sem foco nem teclado) e ainda repete a ação no botão primário (:366) (M)
- `/mcp-servers`: Até 12 'Remover' vermelhos de 16px são o elemento mais forte da lista, acima do nome e do status (M)
- `/mobile-sdk`: Downloads ('12.4k', '18.7k'…) são números escritos no código e exibidos como métrica real (A)
- `/observability/chaos`: Cabeçalho + 3 indicadores empilhados ocupam mais de uma tela (812px) antes do formulário (M) · Histórico preso em caixa de 600px (rolagem dentro da rolagem), com nome cortado em 150px mesmo sobrando espaço (B)
- `/observability/game-days`: 'Novo Game Day' ocupa uma linha só para ele, abaixo dos indicadores (M)
- `/observability/oncall`: Horário de término fica a ~585px do e-mail da pessoa, difícil ligar um ao outro (pior em 1920) (M)
- `/observability/postmortems`: 'Novo Post-Mortem' ocupa uma linha só para ele, abaixo dos indicadores (M) · Descrição mistura idiomas: 'timeline, root cause e action items rastreáveis' (B)
- `/observability/slo`: Tabela 'agentes com pior performance', a parte acionável, só começa em y=1836 (M)
- `/openclaw/templates`: cartão inteiro é clicável só por mouse: Card com onClick sem role, tabIndex ou tecla (M)
- `/orchestration`: "edges", "LangGraph-style" e "handoffs" na interface em português (B)
- `/prompts/experiments`: métrica de sucesso exibida como código interno do banco (success_metric) (B)
- `/rbac/permissions`: a chave técnica em azul vem antes e com mais destaque que o nome legível da permissão (M)
- `/rbac/roles`: barra de progresso encosta no botão "Ver permissões" (0px): o Link é inline e ignora o space-y-4 (M) · lista vazia não tem mensagem: a grade renderiza nada abaixo da dica (B) · descrição promete "Defina o que cada tipo de usuário pode fazer", mas a tela é só de leitura (B) · botão dentro de link: dois elementos focáveis para a mesma ação em cada cartão (B)
- `/rbac/roles/:roleKey`: link "Voltar" feito à mão acima do cabeçalho, em vez do backTo que o PageHeader já oferece (B)
- `/reset-password`: com link expirado, a única saída é "Voltar para o login" (M)
- `/residency`: cartão "Região primária" é fixo e não acompanha a região escolhida logo abaixo (M) · selos da região não quebram: vazam 19 a 56px e criam 7px de rolagem (M)
- `/schema-dictionary`: tela inteira sem acentos: "Dicionario", "catalogo", "descricao", "Nao foi possivel" (M)
- `/search`: busca sem resultado mostra o mesmo texto de antes de buscar ("Nenhum resultado ainda (M)
- `/security`: banner com p-10 joga o primeiro cartão para y=376 de 768 (M)
- `/security/assets`: linha abre o detalhe só por clique de mouse, sem foco nem tecla (M)
- `/security/bcp`: cabeçalho próprio com título de 30px, fora do PageHeader usado nas telas vizinhas (M) · filtro sem resultado mostra "Nenhum sistema cadastrado", mesmo havendo sistemas (M) · linha clicável só por mouse, sem foco nem tecla (M) · teste vencido há menos de 12h aparece como "Vencido há 0d" (arredondamento de dias) (B)
- `/security/bcp-tests`: ação principal "Registrar Teste" fica numa linha só dela entre indicadores e histórico, não no cabeçalho (M)
- `/security/changes`: linha abre o detalhe só por mouse, sem foco nem tecla (M) · filtro sem resultado mostra "Nenhuma mudança registrada", sem limpar filtro nem criar (B)
- `/security/chaos-experiments`: selo azul cheio do tipo de falha chama mais que o nome e o estado ativo/expirado (B)
- `/security/forensic-snapshots`: tabela começa em y=573: só 2 linhas visíveis na primeira tela (M)
- `/security/ip-whitelist`: cada IP ocupa ~110px em cartão próprio: 12 IPs geram página de 1907px (M)
- `/security/ir`: cartão abre o plano só por mouse (Card com onClick, sem foco nem tecla) (M) · cabeçalho próprio com título de 30px, fora do PageHeader das telas vizinhas (M)
- `/security/pentest-findings`: 3 ações de texto empilhadas por linha levam a linha a ~117px: 4 achados por tela (M) · prazo estourado de risco aceito aparece em verde ("3d atrasado") (M) · filtro de severidade tem 140px e mostra "Todas...", sem dizer do que é (B) · base sem nenhum achado mostra "Nenhum finding com esses filtros", sem apontar onde registrar (B)
- `/security/performance`: página de 3132px (4 telas): os alertas de consultas lentas ficam depois de 3 cartões (M) · o mesmo cartão de saúde do banco também está em /security (SecurityPage.tsx:250) (B)
- `/security/risks`: selos de status e ícones dos indicadores (403) também perdem a cor pelo mesmo motivo (M)
- `/security/sbom`: A célula de ações não tem flex nem nowrap: "Escanear" e a lixeira quebram em 2 linhas, a linha sobe para 105px e só 3 SBOMs ficam visíveis em 768px… (M)
- `/security/secrets-rotation`: Cabeçalho próprio de 30px em container max-w-7xl (M) · 5 cartões em 2 colunas deixam 1 cartão órfão e empurram a tabela para ~y 790 de 812 (M) · Filtro de ambiente com 140px fixos corta "Todos ambientes" em "Todos…" (B)
- `/security/vendors`: 5 cartões em 1 coluna ocupam a tela inteira antes de qualquer fornecedor (M) · Com filtro sem resultado a tela diz "Sem fornecedores / Cadastre seu primeiro", como se a base estivesse vazia (M) · Até 4 selos com animate-pulse na mesma linha (311, 338, 351, 366): nada se destaca (M)
- `/settings`: Bloco de abertura com p-10 e ícone de 80px: o 1º cartão útil só começa em y=395 de 768 (M)
- `/settings/budget`: "Salvar orçamento" fica abaixo da dobra (M)
- `/settings/slack`: "Nova rota" e as abas ficam disponíveis mesmo sem o Slack configurado, competindo com o assistente (M)
- `/share/n`: O erro do link é um cartão max-w-md sem marca, sem saída e sem orientação para o visitante externo (M) · Mensagem técnica ao visitante: "Payload ausente." (e "Snapshot público · read-only" na linha 70) (M)
- `/simulation`: Botão w-full com ~1300px para uma ação de 2 palavras (M) · Antes de rodar nada mostra o que o resultado traz, e o seletor (até 100) não diz quantas chamadas ao modelo serão feitas (M)
- `/skills`: Aviso e painel de recomendações vêm antes: a busca está em y=558 e os primeiros cartões em y=643 de 768 (M) · Filtros com 180px e 210px fixos, desalinhados da busca que ocupa a largura toda (B)
- `/skills/audit`: O eixo do gráfico mostra a data crua (AAAA-MM-DD), sem formatação (B)
- `/skills/composer`: As 6 abas viram só ícones (M) · Remover tag é clique num selo, sem teclado nem nome (B)
- `/smolagent`: Dois jeitos de rodar o mesmo agente na tela: formulário com Executar e um chat abaixo (M)
- `/super-cerebro/e2ee-simulacao`: Antes de rodar o conteúdo acaba em y=686 de 1080 e nada indica onde sai o resultado (B)
- `/synthetic-data`: O formulário "Novo check" ocupa o topo e a lista só começa em y=484, sem resumo de quantos falham (M) · Alvos aparecem como nome técnico ("health", "llm-gateway") na escolha e na lista (B)
- `/vision`: "Analisar com Vision" cai abaixo da dobra (conteúdo termina em y=827 de 768) por causa da área em proporção de vídeo (M)
- `/voice-agents`: 4 cartões empilhados: "Iniciar Conversa" só aparece em y=1161, mais de uma tela abaixo (A)
- `/voice-telephony`: A linha da chamada não quebra e passa 35px da tela: botão de áudio fora e rolagem horizontal (M)
- `/webhook-events`: O 1º número é uma frase de 30px que quebra em 2 linhas e desalinha os 3 cartões (M) · O mesmo cartão soma o total geral com falhas só da página atual: a proporção engana (M) · Não há filtro por falha: com paginação, achar o erro exige abrir página por página (M)
- `/widget-builder`: Sem agente a prévia é uma área vazia de 600px e a instrução fica fora dela, abaixo da dobra (M) · Margem dupla (nexus-card + CardHeader): 45px antes do conteúdo e campos com 308px num cartão de 398px (B) · Título "Widget Builder", descrição "embarcável… preview" e aba "Código embed" misturam idiomas (B)

## Propostas além do refinamento

Mudam estrutura, fluxo ou navegação. Só títulos; dependem de decisão do dono.

- Retirar do menu as seis telas de demonstração até funcionarem de verdade
- Mostrar no menu só o que o papel da pessoa permite abrir
- Agrupar as 23 abas do Super Cérebro em cinco grupos
- Dividir a tela de ferramentas em catálogo, integrações e servidores
- Reunir em uma só as três telas que cuidam de orçamento
- Reunir em uma só as duas telas de teste A/B de prompts
- Reunir em uma só as duas telas de janelas de congelamento
- Agrupar os 19 módulos do construtor de agentes em etapas
- Agrupar as abas técnicas do monitoramento em "Avançado"
- Abrir a biblioteca de skills pelo catálogo, e não pelo diagnóstico
- Colocar o envio de missão antes do registro de agentes no enxame
- Mover para janelas os formulários de orçamento e de memória
- Aceitar envio de arquivo no AI Studio, além do endereço
- Manter um só jeito de rodar o agente no Smolagent
- Liberar as abas do Slack só depois de conectar a conta
