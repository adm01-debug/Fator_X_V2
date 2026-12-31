# 06 — Revalidação dos achados contra a `main` de hoje

**Por que este arquivo existe.** A auditoria foi medida entre 20 e 24 de novembro de 2026 e mergeada na
`main` em 24/11 (PR #146). De lá para cá **115 pull requests entraram na `main`, mexendo em 243 arquivos
(+30.985 / −2.321 linhas)**. Parte dos defeitos foi corrigida nesse intervalo, parte mudou de lugar, parte
continua idêntica. Um plano de correção que mandasse consertar o que já foi consertado não serviria para
nada — e, pior, faria o agente executor mexer em código que hoje está certo.

Então cada achado do `03-ACHADOS.md` foi reaberto e conferido contra o código do commit `7037687`
(30/11/2026), em 01/12/2026.

**Este arquivo tem precedência sobre o `03-ACHADOS.md`.** Quando os dois divergirem, vale o que está aqui.

## 1. O que mudou de mais importante

### 1.1 A correção mais urgente da auditoria foi feita

`SEC-01` — a função `supabase/functions/migrate-helper`, que entregava a chave de serviço do banco a quem
soubesse uma chave fixa escrita no próprio código — **não existe mais**. Foi apagada pelo commit `ef5746c`
(PR #154), e a verificação por request real em 01/12 confirma que ela também não está publicada: o gateway
devolve `404 NOT_FOUND`.

Sobra um resíduo que **não é de código e ninguém pode verificar a partir do repositório**: apagar o arquivo
não apagou o histórico. A chave continua recuperável no histórico público do Git, e não há como saber daqui
se a chave de serviço do banco foi rotacionada depois da exposição. Isso é decisão do dono, não etapa de
engenharia — está na seção 4.

### 1.2 Uma medição nova, pior do que o achado original

**O gateway do Supabase não está aplicando `verify_jwt` nas edge functions já publicadas.**

Medido por request real em 01/12/2026, por mim, nesta sessão:

| Request (sem nenhum cabeçalho de autorização)                                  | `verify_jwt` no manifesto | Resposta                           |
| ------------------------------------------------------------------------------ | ------------------------- | ---------------------------------- |
| `GET https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/geo-code`           | `true`                    | `{"error":"method not allowed"}`   |
| `GET https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/skill-classify-llm` | `true`                    | `{"error":"Método não permitido"}` |

As duas respostas vêm **do código da função**, não do gateway. Se o gateway estivesse exigindo JWT, nenhuma
das duas requisições teria chegado lá: teria voltado `401` antes. Ou seja: as 79 edge functions que o
`supabase/deployment-manifest.json` marca como protegidas **estão alcançáveis da internet sem login neste
momento**.

A correção do `scripts/deploy-edge-functions.sh` (commit `e9d6777`, PR #264) está certa no repositório e
**ausente em produção**: ela só passa a valer para as functions que forem **republicadas**. Nada republicou
as 88 desde então.

Isto corrige, para pior, uma inferência que aparece na revalidação do grupo 3 abaixo (em `COST-01`), escrita
antes desta medição: lá se supõe que um deploy posterior a #264 já teria fechado as portas. Não fechou.

> **Consequência para quem for executar o plano:** nenhuma etapa pode tratar `verify_jwt` como defesa
> suficiente. Toda edge function precisa autenticar no próprio código. E a etapa que republica as 88
> functions é pré-requisito de qualquer alívio real nesta frente.

**Uma medição que eu não repeti de propósito.** A revalidação do grupo 1 registra `GET` sem autorização em
`/functions/v1/cron-executor` devolvendo `HTTP 200` e **executando** a varredura de agendamentos (`executed:0`
no instante). O resultado é consistente com o que medi acima, e por isso ele entra como evidência. Não
repeti esse request: `cron-executor` dispara trabalho agendado, e repetir seria escrever em produção numa
sessão de auditoria que é só de leitura. As duas requisições que eu fiz (`geo-code` e `skill-classify-llm`)
não têm efeito nenhum — foram escolhidas por isso.

### 1.3 Um achado que estava substancialmente errado, e eu já havia corrigido

A revalidação do grupo 1 afirma, como "surpresa", que `skill-classify-llm`, `skill-describe-llm` e `geo-code`
**não** autenticam — contrariando a correção de rumo que já consta do `03-ACHADOS.md`. **A revalidação está
errada neste ponto, e eu conferi os três arquivos de novo:**

- `supabase/functions/skill-classify-llm/index.ts:133-134` — `const userId = await getAuthUserId(req); if (!userId) return json({ error: 'Não autenticado' }, 401, corsHeaders);`
- `supabase/functions/skill-describe-llm/index.ts:239-240` — idêntico.
- `supabase/functions/geo-code/index.ts:51-56` — `validateApiKey(req)` e, se inválida, `getAuthUserId(req)`; sem nenhum dos dois, `401`.

Os três autenticam. A varredura do grupo 1 usou um padrão de busca que não pega `getAuthUserId`. Vale como
lembrete do que já aconteceu duas vezes nesta auditoria: **grep não substitui abrir o arquivo.**

> **Aviso - leia antes de usar esta secao (2026-12-09).** A tabela abaixo e o retrato de **24/11/2026** e
> **nao** deve ser tratada como backlog. Ja foi reconferida uma vez, achado por achado: os **28 achados de
> severidade Alta** marcados `AINDA VALIDO` **estao todos corrigidos** - com etapa carimbada no codigo, teste
> ou migration, ou por medicao reproduzivel. O veredito atual, com a prova de cada um, esta na **secao 7**
> (`## 7. Reconferencia dos 28 achados de Alta`); o `DOC-01`, unico `PARCIAL` que sobrava, tambem caiu (7.3).
>
> Trabalhar sobre a coluna "Veredito hoje" desta secao leva ao retrabalho de reimplementar o que ja existe.
> As dividas reais estao em `docs/qa/05-PROGRESSO.md` (etapas 002 e 004, decisao do dono) - nenhuma delas
> nesta tabela.

## 2. Resumo dos vereditos

70 achados reconferidos, de um catálogo de 103 (os demais são ocorrências agrupadas sob um
mesmo ID ou verificações sem defeito).

| Veredito            | Quantos | O que significa para o plano                              |
| ------------------- | ------- | --------------------------------------------------------- |
| **AINDA VÁLIDO**    | 55      | o defeito acontece hoje; a etapa vale como está           |
| **PARCIAL**         | 8       | parte caiu; a etapa precisa ser reduzida ao que sobrou    |
| **CORRIGIDO**       | 4       | não acontece mais; a etapa vira teste de regressão ou sai |
| **MUDOU DE FORMA**  | 1       | continua, mas o conserto proposto não serve mais          |
| **ACHADO ERRADO**   | 1       | o defeito nunca existiu; não gaste etapa                  |
| **NÃO VERIFICÁVEL** | 1       | depende de acesso que a sessão não tem (ver seção 4)      |

### 2.1 Tabela por achado

| Achado         | Severidade na auditoria | Veredito hoje       |
| -------------- | ----------------------- | ------------------- |
| `DATA-01`      | Crítica                 | **CORRIGIDO**       |
| `SEC-01`       | Crítica                 | **CORRIGIDO**       |
| `COST-01`      | Crítica                 | **PARCIAL**         |
| `DEPLOY-01`    | Crítica                 | **PARCIAL**         |
| `SEC-02`       | Crítica                 | **PARCIAL**         |
| `SEC-03`       | Crítica                 | **PARCIAL**         |
| `COST-02`      | Crítica                 | **AINDA VÁLIDO**    |
| `INT-01`       | Crítica                 | **AINDA VÁLIDO**    |
| `RBAC-05`      | Crítica                 | **AINDA VÁLIDO**    |
| `TEN-01`       | Crítica                 | **AINDA VÁLIDO**    |
| `TEN-02`       | Crítica                 | **AINDA VÁLIDO**    |
| `WF-LOSS-01`   | Crítica                 | **AINDA VÁLIDO**    |
| `SEC-EXEC-01`  | Crítica                 | **NÃO VERIFICÁVEL** |
| `SEC-11`       | Alta                    | **CORRIGIDO**       |
| `SRV-DEAD-01`  | Alta                    | **CORRIGIDO**       |
| `TEN-06`       | Alta                    | **ACHADO ERRADO**   |
| `DOC-01`       | Alta                    | **PARCIAL**         |
| `ADR-01`       | Alta                    | **AINDA VÁLIDO**    |
| `COST-03`      | Alta                    | **AINDA VÁLIDO**    |
| `CQL-01`       | Alta                    | **AINDA VÁLIDO**    |
| `DATA-02`      | Alta                    | **AINDA VÁLIDO**    |
| `ENV-01`       | Alta                    | **AINDA VÁLIDO**    |
| `HK-GUARD-01`  | Alta                    | **AINDA VÁLIDO**    |
| `HK-LOOP-01`   | Alta                    | **AINDA VÁLIDO**    |
| `HK-OPT-01`    | Alta                    | **AINDA VÁLIDO**    |
| `HK-SAVE-01`   | Alta                    | **AINDA VÁLIDO**    |
| `HK-VER-01`    | Alta                    | **AINDA VÁLIDO**    |
| `INT-02`       | Alta                    | **AINDA VÁLIDO**    |
| `ORA-RETRY-01` | Alta                    | **AINDA VÁLIDO**    |
| `PERF-03`      | Alta                    | **AINDA VÁLIDO**    |
| `RBAC-06`      | Alta                    | **AINDA VÁLIDO**    |
| `RBAC-07`      | Alta                    | **AINDA VÁLIDO**    |
| `RLS-TEST-01`  | Alta                    | **AINDA VÁLIDO**    |
| `SEC-04`       | Alta                    | **AINDA VÁLIDO**    |
| `SEC-05`       | Alta                    | **AINDA VÁLIDO**    |
| `SEC-06`       | Alta                    | **AINDA VÁLIDO**    |
| `SRV-ERR-01`   | Alta                    | **AINDA VÁLIDO**    |
| `SRV-RACE-01`  | Alta                    | **AINDA VÁLIDO**    |
| `TEN-03`       | Alta                    | **AINDA VÁLIDO**    |
| `TEN-04`       | Alta                    | **AINDA VÁLIDO**    |
| `TEN-05`       | Alta                    | **AINDA VÁLIDO**    |
| `UI-MOCK-01`   | Alta                    | **AINDA VÁLIDO**    |
| `UI-STATE-01`  | Alta                    | **AINDA VÁLIDO**    |
| `VIS-01`       | Alta                    | **AINDA VÁLIDO**    |
| `HK-UPSERT-01` | Média                   | **MUDOU DE FORMA**  |
| `HK-RACE-01`   | Média                   | **PARCIAL**         |
| `INT-04`       | Média                   | **PARCIAL**         |
| `INT-07`       | Média                   | **PARCIAL**         |
| `ENV-02`       | Média                   | **AINDA VÁLIDO**    |
| `ENV-03`       | Média                   | **AINDA VÁLIDO**    |
| `HK-CACHE-01`  | Média                   | **AINDA VÁLIDO**    |
| `INT-03`       | Média                   | **AINDA VÁLIDO**    |
| `INT-05`       | Média                   | **AINDA VÁLIDO**    |
| `INT-06`       | Média                   | **AINDA VÁLIDO**    |
| `LINT-01`      | Média                   | **AINDA VÁLIDO**    |
| `ORA-SSE-01`   | Média                   | **AINDA VÁLIDO**    |
| `PERF-04`      | Média                   | **AINDA VÁLIDO**    |
| `RBAC-04`      | Média                   | **AINDA VÁLIDO**    |
| `RBAC-08`      | Média                   | **AINDA VÁLIDO**    |
| `RBAC-09`      | Média                   | **AINDA VÁLIDO**    |
| `RBAC-10`      | Média                   | **AINDA VÁLIDO**    |
| `RBAC-11`      | Média                   | **AINDA VÁLIDO**    |
| `SEC-10`       | Média                   | **AINDA VÁLIDO**    |
| `SRV-TYPE-01`  | Média                   | **AINDA VÁLIDO**    |
| `STR-ERR-01`   | Média                   | **AINDA VÁLIDO**    |
| `TEN-07`       | Média                   | **AINDA VÁLIDO**    |
| `UI-LOAD-01`   | Média                   | **AINDA VÁLIDO**    |
| `ENV-04`       | Baixa                   | **AINDA VÁLIDO**    |
| `ENV-05`       | Baixa                   | **AINDA VÁLIDO**    |
| `ENV-06`       | Baixa                   | **AINDA VÁLIDO**    |

### 2.2 Mudanças de severidade propostas pela revalidação

- SEC-01: Crítica → não se aplica mais (via de exfiltração fechada; resíduos de higiene permanecem)
- SEC-02: mantém Crítica — a parte documental fechou, mas a exposição em produção foi confirmada por request real (HTTP 200 sem autorização no cron-executor)
- DEPLOY-01: Crítica → Média — o bloqueio total de rotas acabou; sobrou o canônico apontando para build velho do Lovable
- SEC-03: cai de Crítica para Alta — eram duas functions; sobrou uma (kb-translate-article), que ainda lê/grava kb_articles de qualquer tenant com Bearer arbitrário e queima LLM
- CQL-01: mantém Alta, mas quantitativamente pior — 830 → 1155 execuções descartadas (+325 em 7 dias)
- SEC-10: mantém Média; alcance caiu marginalmente (85 → 82 functions sem verificação)
- CQL-01, VIS-01, RLS-TEST-01, LINT-01, SEC-04, SEC-05, SEC-06, RBAC-04: severidade mantida sem alteração
- COST-01: Crítica → Alta. O que a fazia Crítica era 'sete endereços públicos, sem conta'. Hoje sobrou 1 porta pública confirmada por configuração (widget-proxy) e 4 handlers sem check próprio cuja exposição depende do estado do deploy (#264 fechou a porta no caminho de deploy). O defeito estrutural — segundo caminho de LLM sem orçamento e sem registro de consumo — continua grave em dinheiro, mas não é mais anônimo em escala.
- COST-02: Crítica → Alta. Medi um atenuante que já existia em 24/11 e o achado não registrou: llm-gateway/index.ts:752-758 deriva workspaceId da filiação do usuário autenticado ANTES do payload (`const workspaceId = member?.workspace_id || workspace_id;`, introduzido em f618216/#87, pré-auditoria). O fail-open só dispara para usuário autenticado que não é membro de nenhum workspace e omite workspace_id. O default continua sendo 'permitir'.
- COST-03: Alta → Crítica. PR #247 criou versionamento de preço por vigência em model_pricing (`.is('effective_to', null)` em :59), mas :53-54 faz curto-circuito com aiCostUsd antes de consultar o banco. Como aiModel() (ai-provider.ts:24-25) devolve deepseek/deepseek-chat-v3-0324 ou deepseek/deepseek-reasoner por default — justamente 2 dos 3 modelos hardcoded —, o preço versionado nunca é lido no caminho mais usado: atualizar preço no banco não muda nada.
- PERF-04: mantém Média.
- DATA-01: não se aplica mais.
- UI-MOCK-01: mantém Alta.
- UI-STATE-01 — mantém Alta, mas o volume PIOROU: 70 de 89 componentes sem leitura de erro hoje, contra 59 de 83 na auditoria. Piora por crescimento (entraram ~6 componentes novos com useQuery, todos sem estado de erro), não por regressão.
- UI-LOAD-01 — mantém Média, mas o sintoma a consertar troca: não é 'loading infinito', é 'mensagem de erro errada (Help Center não encontrado) + sem botão de tentar de novo' numa página pública.
- HK-OPT-01 — mantém Alta; nuance de mecanismo: não é otimismo estrito (há await), é erro nunca capturado, e a trilha de auditoria (:316) também registra exclusão que não ocorreu.
- HK-UPSERT-01 — mantém Média, mas o impacto troca de natureza (gravação silenciosamente perdida, não duplicata) e o escopo cai de 4 locais para 1 (a parte Slack do achado não existe).
- HK-RACE-01: Média → Baixa (a troca rápida de usuário não vaza mais estado; sobra só o error engolido em :54).
- SEC-11: Alta → não se aplica mais.
- SRV-DEAD-01: Alta → não se aplica mais (mas a causa raiz em docs/adr/004 permanece).
- ADR-01: mantém Alta, com volume ~10% maior (220→242 em services).
- SRV-TYPE-01: mantém Média, com superfície 50% maior (14→21 tabelas).
- PERF-03: agregado mantém Alta (120→181 sem limite); o exemplo-vitrine monitoringService.ts cai para Média (2 queries sem limite, não 4, e ambas filtradas por FK).
- DOC-01: mantém Alta.
- INT-04: Média → Baixa (não há 2 filas sem dedupe atômico; há 1 — Bitrix — com dedupe não-atômico já protegido por índice único, risco de reprocessamento de efeito colateral, não de linha duplicada)
- SEC-EXEC-01, INT-01, INT-02, INT-03, INT-05, INT-06, INT-07: severidade mantida
- ENV-01 mantem Alta
- ENV-02 mantem Media
- ENV-03 mantem Media
- ENV-04 mantem Baixa (mesmo defeito, mais pontos de divergencia)
- ENV-05 mantem Baixa
- ENV-06 mantem Baixa
- TEN-06 — nao se aplica mais (era Alta/HIPOTESE)
- DATA-02 — mantem Alta, mas a janela de disparo ficou menor: cbf4ddd (PR #238) reescreveu getWorkspaceId (src/lib/agentService.ts:67-78) e hoje ele so lanca quando listUserWorkspaces() vem vazia ou a rede falha; o resultado (linha orfa) e o mesmo
- Nenhuma outra severidade mudou: os 14 achados restantes mantem a severidade original

## 3. O que a revalidação viu e o achado não previa

Registrado em separado porque não é "o achado continua ou não": é informação nova, medida ao reconferir.

- SEC-02 — o fix do PR #264 corrige o script mas NÃO corrigiu produção: o verify_jwt das edges já publicadas ficou congelado em false. Provei com request real: GET sem nenhum header de autorização em /functions/v1/cron-executor devolveu HTTP 200 e EXECUTOU a varredura de agendamentos (0 vencidos no instante, por sorte), apesar de o manifesto marcar verify_jwt: true. Qualquer plano que considere o #264 suficiente deixa o risco no ar; falta republicar as 88 edges.

- SEC-01 — o repositório CONTINUA PÚBLICO e sem secret scanning (gh api repos/adm01-debug/Fator_X_V2 → private:false, visibility:public, secret_scanning:null, push_protection:null), e AGENTS.md ainda afirma 'privado'. A ACCESS_KEY hex segue recuperável no histórico git público (commit anterior a ef5746c; git log -S confirma ef5746c e f618216): apagar o arquivo não apagou o histórico.

- SEC-02 — a reconciliação do achado afirmava que skill-classify-llm, skill-describe-llm e geo-code 'de fato autenticam' (base das etapas 025, 026 e 028). Minha varredura de hoje não encontrou nenhum mecanismo nas três. Ou o mecanismo é indireto de um jeito que a varredura não pega, ou a leitura individual relatada no achado estava otimista — vale abrir as três antes de tratá-las como 'só endurecer'.

- SEC-02 — o script tem fallback perigoso: JWT_FLAG default é '--no-verify-jwt' (linha 26) quando o manifesto não existe ou a edge não está nele. Hoje é inócuo (as 88 estão no manifesto e o guard força isso), mas uma edge nova mergeada antes do manifesto ser regerado subiria sem JWT.

- DEPLOY-01 — a cópia do Lovable não só continua velha: ela aponta para um projeto Supabase DIFERENTE (tdprnylgyrogbbhgdoik) do oficial (qdlnzopxrlsoljcrcmzv). São dois front-ends no ar contra bancos distintos, e é o do banco morto que a canonical declara.

- SEC-05: a2a-server/index.ts:236 faz `const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? supabaseKey` — se SUPABASE_ANON_KEY não estiver setada na edge, o fallback é a PRÓPRIA service_role, repassada a processTask. O achado original não previa isso.

- RBAC-04: securityService.ts e auditLogService.ts foram tocados depois da auditoria por e8131ba (PR #219, 'liga a trilha de auditoria que estava morta') e aae4b7b (PR #173, 'expõe a trilha real de security_events') — os PRs mexeram nos arquivos e NÃO corrigiram o .limit(1) sem order(), só deslocaram as linhas (36 → 66-67 e 73 → 77-78). Exemplo direto de 'título de PR não prova correção'.

- SEC-10: o próprio helper correto tem o vício do RBAC-04 — _shared/auth.ts:106 resolve a associação com `.limit(1).maybeSingle()` sem ordenação. Quem usa requireWorkspace: true sem mandar x-workspace-id recebe um workspace arbitrário, dentro da função que deveria ser a referência de uso correto.

- LINT-01: `as unknown as` em src/ SUBIU de 267 para 275 nos 115 PRs pós-auditoria — o problema está crescendo, não estacionado.

- SEC-03: o fix do #261 deixou um comentário no código (kb-analyze-gaps/index.ts:26-27) descrevendo o defeito antigo, o que facilita a confirmação; mas nenhum teste de autenticação foi adicionado — o único teste que cita as duas functions, supabase/functions/_shared/edge-contract_test.ts:44-45, só valida payload inválido, então o #261 pode retroceder sem o CI acusar.

- SEC-03: kb-analyze-gaps virou mais um dos 7 casos de requireWorkspace: true contados em SEC-10 — os dois achados se cruzam, e as etapas 034 e 074-077 se sobrepõem.

- A citação do COST-02 estava errada no achado, embora o defeito seja real: ele apontava llm-gateway/index.ts:325-332 como 'workspaceId é opcional no payload'. Conferi em bb13d20 (estado de 24/11) e aquelas linhas eram o tipo do parâmetro de recordTrace (`workspaceId?: string;`), não o schema do payload. A evidência correta da opcionalidade é _shared/contracts.ts:75. O plano de correção deve mirar :265 + contracts.ts:75, não :325-332.

- COST-03 piorou por causa de uma PR que parecia melhoria: #247 ('versiona o preco dos modelos por faixa de vigencia') entregou uma feature que está inerte para os 3 modelos default, porque a precedência do hardcoded (llm-gateway/index.ts:53-54, que vem de f618216/#87) nunca foi removida. A correção de COST-03 agora também destrava #247.

- Descobri um caminho de gasto de IA que o COST-01 não listou como porta aberta e é o mais claro hoje: widget-proxy. Declarado verify_jwt=false em config.toml:15-16 e no deployment-manifest.json (um dos 9 que seguem sem JWT), importa ai-provider, e o único freio no POST /chat é checkRateLimit em memória (widget-proxy/index.ts:121). O achado o contava entre os 19 importadores mas não entre as portas abertas.

- DATA-01 foi corrigido removendo o lado que escrevia, sem colocar nada no lugar: recordRun (src/services/promptExperimentService.ts:127-141, com `fromTable('prompt_experiment_runs').insert(input)`) ficou órfã — grep -rn recordRun em src/, e2e/, tests/ e supabase/ devolve só a definição. Resultado: nada grava run real, então guardrailsOk (:295-316) nunca atinge os 50 runs exigidos e promote (:273) é inalcançável. A feature de A/B de prompt perdeu o lado que mede.

- As PRs #273–#276 citadas como pista NÃO tocaram UI-MOCK-01. As únicas deleções em src/pages e src/components desde 24/11 são DisasterRecoveryPage.tsx, FederatedLearningPage.tsx e MultiTenancyPage.tsx. Efeito colateral medido: a triagem de Math.random caiu de 17 para 13 arquivos, só pelas 3 páginas deletadas; todos os componentes que o achado manda triar seguem lá, intocados.

- Sobre a defesa de COST-01: os 3 handlers sem auth no código passam a depender exclusivamente do gateway após #264. Se alguém republicar pelo painel do Supabase ou com --no-verify-jwt, a porta reabre sem nenhum sinal no código — não há teste nem guard cobrindo o verify_jwt efetivo das 88 edges.

- Zero achados corrigidos neste grupo. As 115 PRs desde 24/11 não tocaram nenhum dos 15 defeitos. A PR #283 ('corrige closures obsoletas em agentes, segurança e DataHub'), apontada como suspeita de ter corrigido stores/hooks, mexe só em src/components/datahub/DataBrowser.tsx, src/components/security/SecurityMonitoringPanel.tsx(+test) e src/pages/AgentsPage.tsx — nenhum arquivo deste grupo.

- ORA-RETRY-01 é um caso literal de 'comentário não prova correção': src/stores/oracleStore.ts:277 diz `// Auto-retry once for network errors or transient 500s` e o código abaixo não implementa limite nenhum.

- A migration nova 20261126234500_objetos_raiz_tipos_e_colunas.sql:2721 (26/11, DEPOIS da auditoria) adicionou `id UUID … PRIMARY KEY` a tool_policies, o que REFORÇA o HK-UPSERT-01: a chave composta do ON CONFLICT segue sem existir, e agora está documentado que a PK é só `id`.

- Dois arquivos mudaram em volta do defeito sem corrigi-lo, deslocando a linha e invalidando o endereço da etapa de correção: useStreamingResponse.ts (3c3acdb, #160 — só trocou os tipos do protocolo AG-UI, 13→16) e AuthContext.tsx (10a72df/9af8878/18aacbd, 2FA — nenhum deles pôs await no syncExternalAuth). Se o executor usar as linhas do achado, patcheia o lugar errado.

- A auditoria original apontou useSlackConfig.ts:107-109,238-240,307-309 como tendo o padrão NULL+onConflict. Relendo: o arquivo tem UM único onConflict (:389) e é justamente o caso que o achado chamou de correto. Os três upserts 'defeituosos' não passam onConflict nenhum. Leitura original errada nessa parte do HK-UPSERT-01.

- Nenhum dos 15 defeitos tem teste de regressão de comportamento. O único teste que cita qualquer um dos arquivos é src/test/regression-ui-invariants.test.tsx:143 (use-workflow-persistence.ts), e ele só varre `any` explícito.

- ORA-SSE-01 e ORA-RETRY-01 são o MESMO catch (oracleStore.ts:266-287): um JSON.parse partido entre chunks lança, cai no catch e, se a mensagem contiver 'fetch'/'network', entra no retry infinito. Valem uma etapa só.

- HK-CACHE-01 não é one-liner: o store é Zustand, fora do React, então o queryClient precisa ser injetado ou virar singleton importável antes de qualquer invalidateQueries.

- HK-LOOP-01 tem perna extra: o mesmo handleSave serve o autosave e o atalho de teclado (WorkflowCanvasTab.tsx:47), então memoizar o watchValue não elimina o toast 'Canvas salvo!' repetido a cada gravação automática.

- HK-SAVE-01 tem gatilho não citado no achado: resetAgent (:108) e loadAgent (:110) não limpam autoSaveTimer — trocar de agente não cancela o timer pendente, que é exatamente o caminho para gravar no agente errado.

- PERF-03 tem erro de leitura na evidência original: src/services/monitoringService.ts está sem alteração desde 13/11 (f618216) e, das 4 tabelas que o achado diz estarem 'sem limite', duas SEMPRE tiveram .limit(limit) — agent_traces em :17-21 e alerts em :84-88 (mais sessions :36-40 e getRecentTraceEvents :170-174). O agregado do achado é verdadeiro e piorou, mas a etapa de correção precisa mudar de alvo: os casos reais são session_traces :52, trace_events :66 e usage_records :150.

- A pista do enunciado desta revalidação ('a PR #282 reescreveu docs/agentes/') é falsa: git show 2b71a4d --stat mostra 1 arquivo, AGENTS.md, +12 linhas (a seção de worktree). docs/agentes/ não tem nenhum commit desde 24/11 — é exatamente o efeito que DOC-01 descreve, se reproduzindo dentro do próprio processo de auditoria.

- SRV-DEAD-01 foi corrigido no código, mas o conserto tornou docs/adr/004-dynamic-table-access.md:12,27 MAIS errado: o ADR continua listando agent_configs como tabela planejada de agentCardService, que não a usa mais, e :8 continua autorizando o padrão para workflow_handoffs, workflow_executions e workflow_checkpoints — as três aparecem hoje entre as 21 tabelas sem tipo de SRV-TYPE-01.

- SEC-11: o novo generateBackupCodes (:36-40) usa `byte % BACKUP_ALPHABET.length` com alfabeto de 31 símbolos, o que deixa viés de módulo (256 mod 31 = 8). Irrelevante na prática (~39,5 bits reais contra ~41 nominais) e não reabre o achado, mas é imperfeição introduzida pela correção.

- As 115 PRs do período adicionaram services novos já no padrão errado do ADR-006: postmortemService.ts (14 chamadas), irPlaybookService.ts (11), incidentService.ts (10), changeManagementService.ts (9), gameDayService.ts (9) — ADR-01 e PERF-03 cresceram justamente pelo código novo, não pelo antigo.

- Nenhum dos 8 achados deste grupo foi tocado pelos 115 PRs desde 24/11: git log --since=2026-11-23 nos arquivos da cadeia (webhook-receiver/index.ts, WebhookEventsPage.tsx, webhookTriggerService.ts, slack-events-webhook/index.ts, _shared/slack.ts, _shared/circuitBreaker.ts, openclaw-webhook/index.ts) volta vazio; em edge-deploy.yml só entrou um bump de actions/checkout (140960a).

- INT-01: existe migration 20261121120000_finish_partial_work_entidades.sql:221-244 criando policies webhook_endpoints_member_* e webhook_events_member_* escopadas por workspace — mas é de 21/11 (anterior à auditoria) e NÃO derruba as policies cegas. Policies permissivas no Postgres são OR, então adicionar a restritiva ao lado não fecha nada; quem só olhar o nome dessa migration pode concluir errado que INT-01 foi corrigido.

- INT-04/INT-06: dois trechos que o achado tratou como ausentes entraram no commit f618216 ('feat(llm-gateway): adiciona fallback OPENROUTER_API_KEY no env', PR #87, 13/11) — um commit cujo título não tem relação com índices de dedupe nem com circuit breaker. A auditoria leu o repositório depois desse commit e ainda assim registrou os índices como inexistentes.

- INT-03/INT-06 interagem: slack-events-webhook importa _shared/slack.ts, que tem breaker (:11), mas o breaker cobre só as chamadas à API do Slack — a chamada ao llm-gateway em :182 fica fora dele. Qualquer plano que marque essa function como 'já tem breaker' erraria.

- ENV-01: o comando de verificacao proposto no achado (grep -c "apikey:void 0" dist/assets/*.js) SUBCONTA. dist/assets/KnowledgePage-CQ6tSN2b.js tambem manda a credencial vazia pelo caminho de KnowledgeBaseDetail, mas o minificador hoisteou para variavel (ps=void 0 e apikey:ps no mesmo chunk), entao nao casa com a string literal. A verificacao da correcao precisa olhar 'void 0' perto do header, nao a string.

- ENV-01: o build so e representativo do CI com VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY definidos. Sem nenhuma variavel o grep da 11 arquivos (inclui PUBLISHABLE_KEY ausente) — risco de falso positivo para quem medir a correcao.

- ENV-04 piorou de escopo desde 24/11: entraram 4 workflows novos sem padrao de Node — gen-types.yml (20, #219), sync-vulnerabilities.yml (20, #215), migrations-deploy.yml (22, #206), schema-probe.yml (#207). A correcao agora toca 2 arquivos a mais do que o achado lista.

- ENV-06: a sub-afirmacao 'bun.lock/bun.lockb nao sao referenciados por nenhum workflow ou script' NAO e mais verdade. Tres scripts os leem para detectar o gerenciador: scripts/ai-context/gerar.mjs:105, scripts/regras_negocio/generate.py:284 e scripts/maintenance/lib.mjs:242,342. Efeito: o contexto gerado para agentes declara hoje gerenciador_pacotes: 'bun', contradizendo AGENTS.md e o CI. Remover os dois arquivos conserta essa deteccao de brinde.

- ENV-05: o denominador do titulo esta errado — .env.example declara 26 variaveis, nao 24 (o numerador 9 esta certo).

- ENV-02: o job notify-failure mudou de linha (era ci.yml:293-322, hoje :334-350) por causa do #246, que adicionou openapi-sync ao needs; o comportamento e identico.

- ENV-01: o unico guard novo nessa area (guards.yml:133-150, job achados-herdados) e informativo (continue-on-error: true) e cobre VITE_SUPABASE_URL/PUBLISHABLE_KEY, nao ANON_KEY — nao fecha o furo.

- RBAC-07: a funcao invite_workspace_member FOI reescrita depois da auditoria (supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:2447-2481, lote PR #203 / c10942b, 26/11) e os dois defeitos do achado sobreviveram intactos. O conserto deve ser aplicado nessa definicao nova, nao em 20260418174123:58,79-83 que o achado cita (superada). Ganho real: a nova versao passou a exigir is_workspace_admin OR workspaces.owner_id para chamar (:2464-2469).

- RBAC-07/RBAC-06: a reescrita introduziu um problema novo — p_role DEFAULT 'agent_viewer' (:2450), valor do vocabulario RBAC, gravado em workspace_members.role (:2473-2475), coluna do vocabulario de equipe. Agrava RBAC-06 em vez de aliviar.

- RBAC-09: o PR #223 (bd77db9, 29/11) tem titulo 'fecha escalacao via SECURITY DEFINER sem search_path' mas a migration 20261129022000_blindar_search_path_definer.sql:24-31 blinda exatamente tres funcoes (update_budget_on_usage, check_budget_alert, create_partition_if_not_exists) e NAO inclui user_has_permission. Nome de PR nao provou correcao.

- TEN-01: existe um molde de conserto ja mergeado — 20261129023000_consentimento_lgpd.sql:150-160 (PR #224) endureceu data_subject_requests_member_update para 'is_workspace_admin(...) OR (workspace_id IS NULL AND user_id = auth.uid())'. Cobre 1 tabela de ~260; reaproveitar o predicado no laco em massa.

- TEN-02: o exemplo audit_log do achado esta errado — audit_log tem policy service-role-only desde julho (20260724000009_audit_log_append_only.sql:57-60). O defeito permanece nas outras tabelas do laco; em audit_events e ate pior (20261114093000:185-187 aceita INSERT em qualquer workspace quando user_id = auth.uid()).

- TEN-02: o alvo do conserto nao e 20260905120000:200-201 (citado no achado) e sim 20260905140000:217-219 — o hotfix de setembro ja havia substituido a policy de INSERT, e a auditoria citou a linha superada.

- TEN-05: remover a variante de 1 argumento de is_workspace_admin quebraria get_db_health_timeseries, que passou a usa-la em 20261127000000_recuperar_objetos_internos.sql:108 (27/11, depois da auditoria). O conserto precisa tratar esse consumidor.

- RBAC-05: a pista do orquestrador sobre src/services/rbacService.ts:149 confere — .single() sem checagem de erro e ?.id ?? '' seguem nas linhas 149-150, fazendo roleId = '' e getUserPermissions devolver Set vazio em silencio. Nada em volta mudou.

- TEN-06 residuo: o padrao EXCEPTION WHEN OTHERS do laco (20260905120000:176-218, handler em :211-213) continua armadilha latente para provisionar ambiente NOVO (reverte o ENABLE ROW LEVEL SECURITY junto com o CREATE POLICY que falhar). Nao e defeito em producao hoje.

### 3.1 Premissas do achado que a reconferência derrubou

Aqui o defeito pode continuar valendo, mas uma afirmação usada para sustentá-lo é falsa — e seguir
o achado ao pé da letra levaria o executor a mexer no lugar errado.

- `INT-04` — ACHADO ERRADO: INT-04 (premissa) — a afirmação 'whatsapp_webhook_events e bitrix24_webhook_events não têm índice único; os únicos índices são os não-únicos idx_whatsapp_received e idx_bitrix_received' é falsa, e já era falsa na data da auditoria: os dois índices ÚNICOS estão no mesmo arquivo citado pelo achado, nas linhas imediatamente anteriores aos não-únicos (supabase/migrations/20260726210258_4f29d314-f420-4fba-897e-392a62a1f9be.sql:270-272 e :309-311), com comentários explicando que fecham a corrida; entraram em f618216, 13/11/2026.

## 4. Decisões do dono e o que ninguém pode verificar daqui

### 4.1 Decisão: o repositório é público e a auditoria está publicada nele

`gh api repos/adm01-debug/Fator_X_V2` devolve `"visibility": "public"` e `"private": false` —
embora o `AGENTS.md` afirme que o repositório é privado. A revalidação acrescenta que
`secret_scanning` e `push_protection` estão nulos (desligados).

O `SECURITY.md:44` do próprio projeto pede **"não divulgação pública enquanto o patch não estiver disponível
a 100% dos tenants em produção"**. A PR #146 publicou neste repositório público o detalhe operacional de
falhas que seguem abertas — arquivo, linha e caminho de uso. Com `SEC-01` fechada, saiu o pior; mas
`SEC-02`, `SEC-03`, `INT-01`, `TEN-01`, `TEN-02`, `TEN-04` e `RBAC-07` continuam abertas e descritas aqui
com precisão suficiente para serem usadas.

Isso é decisão do dono, não de engenharia. Duas saídas, as duas executáveis por um agente via MCP:
tornar o repositório privado (e ligar secret scanning), ou reescrever os achados ainda abertos deixando a
causa e o arquivo, sem o caminho de uso. Enquanto não houver decisão, **nada novo deve ser acrescentado a
este diretório sobre falha aberta**.

### 4.2 Fora de alcance desta sessão

Nenhum MCP desta sessão aponta para o Supabase `qdlnzopxrlsoljcrcmzv`, que é o banco oficial
(`supabase/config.toml:1`). Os quatro Supabase disponíveis são outros produtos, e o
`rls-schema-explorer` falhou ao conectar (`ERR_PROXY_TUNNEL`). Também não há credencial de usuário logado,
então nada atrás da tela de login foi exercitado.

Por isso continuam sem veredito definitivo:

- `COST-01` — COST-01 (parte) — se produção hoje exige JWT nas 4 edges sem check próprio. #264 corrigiu o script de deploy, não republicou nada: AGENTS.md e docs/agentes/deploy.md dizem que edge function não sobe no merge (bash scripts/deploy-edge-functions.sh ou painel). Sem MCP do projeto qdlnzopxrlsoljcrcmzv nesta sessão não consigo ler o verify_jwt efetivo no gateway. VERIFIQUEI estaticamente: o manifesto declara verify_jwt:true para as 4 (já declarava em 24/11, conferi em bb13d20) e o script agora respeita o manifesto.
- `COST-01` — COST-01 (parte) — quanto crédito já foi gasto por esse caminho: exige painel da OpenRouter.
- `COST-02` — COST-02 (parte) — quantas chamadas reais chegam sem workspace_id: exige os logs do gateway. VERIFIQUEI estaticamente que o fail-open e o contrato v1 opcional continuam no código.
- `CQL-01` — CQL-01 (confirmação cruzada) — `gh api repos/adm01-debug/Fator_X_V2/code-scanning/alerts` devolve 403 'Resource not accessible by integration' com o token desta sessão, então não reconferi o '404 no analysis found'. O `upload: never` em codeql.yml:59 e as 1155 execuções foram verificados.
- `DATA-01` — DATA-01 (resíduo) — quantas linhas fabricadas ficaram em prompt_experiment_runs antes de 28/11: sem MCP do banco oficial não consigo contar. VERIFIQUEI que o caminho que as gravava não existe mais no front.
- `DEPLOY-01` — DEPLOY-01 (resíduo) — estado dos deploys de produção, env vars e configuração de Git do projeto Vercel prj_xuVWFlazuE2AgkJJGos4FpYak0mc: curl para fator-x-v2.vercel.app é recusado pelo proxy de egresso (403 connect_rejected) e a credencial Vercel da sessão não enxerga o projeto. O comportamento HTTP, que é o que o achado descrevia, foi medido via Playwright MCP e está confirmado.
- `DOC-01` — DOC-01, linha do deploy.md sobre o time `juca1` ter 0 projetos na Vercel — exige o MCP da Vercel, não consultei. Verificado estaticamente: o texto de docs/agentes/deploy.md:6-16 não mudou (nenhum commit em docs/agentes/ desde 24/11).
- `HK-GUARD-01` — HK-GUARD-01 (parte) — a pergunta que o próprio achado deixou aberta ('quais fluxos usam validateInput/validateOutput como única barreira') continua não verificada: não mapeei os consumidores de useGuardrails nesta revalidação, estava fora do escopo do veredito. Verificado estaticamente: os dois `return true` em exceção e a ausência de logger no arquivo.
- `HK-UPSERT-01` — HK-UPSERT-01 (parte) — o schema de fato APLICADO em qdlnzopxrlsoljcrcmzv não é verificável nesta sessão: não há MCP apontando para o projeto oficial (os Supabase disponíveis são pgxfvjmuubtbowutlide, doufsxqlfjyuvxuezpln, tnnnlkbymytvtqngbbqh e outros produtos) e ESTADO-ATUAL.md §3 registra drift real entre migration e banco. A conclusão sobre a ausência da constraint única vem da leitura das migrations, não do banco. Verificado estaticamente: as 329 migrations só criam índices simples em tool_policies e PK em id.
- `INT-07` — INT-07 (parte) — lista de secrets do repositório: gh api .../actions/secrets responde 403 pelo proxy; o executor precisa reconferir no painel do GitHub.
- `RBAC-04` — RBAC-04 (impacto observado) — confirmar que o usuário vê permissões do workspace errado exigiria conta com 2 workspaces e banco de produção; o defeito de código (ausência de ORDER BY) é inequívoco estaticamente.
- `SEC-01` — SEC-01 (resíduo) — rotação do SUPABASE_SERVICE_ROLE_KEY e do SUPABASE_DB_URL depois da exposição: exige painel do projeto qdlnzopxrlsoljcrcmzv e não há MCP apontando para ele nesta sessão. Verificado estaticamente: a function não existe no repo nem está publicada (404 do gateway).
- `SEC-04` — SEC-04 (desfecho, não o achado) — continua NÃO VERIFICADO se o JWT de service_role passa pelo auth.getUser() de semantic-search, logo não sei se é bypass de autorização (Crítica) ou function morta (Alta). Exige invocar semantic-search com service_role como Bearer em ambiente descartável: sem MCP do projeto qdlnzopxrlsoljcrcmzv e sem Postgres/GoTrue descartável nesta sessão. Verificado estaticamente: o código do encaminhamento e a ausência de autenticação em visual-search.
- `SEC-05` — SEC-05 (agravante) — qual valor está setado em SUPABASE_ANON_KEY no ambiente da edge em produção não é verificável daqui; o fallback de código em a2a-server/index.ts:236 foi verificado.
- `SEC-06` — SEC-06 (dependência de SEC-02) — supabase/config.toml não declara verify_jwt para cron-executor (grep sem resultado), então não confirmei aqui se a function é pública; isso pertence a SEC-02.
- `SEC-10` — SEC-10 (última defesa) — não foi possível verificar a RLS das tabelas multi-tenant: nenhum MCP desta sessão aponta para qdlnzopxrlsoljcrcmzv (os 4 Supabase disponíveis são outros projetos) e o MCP rls-schema-explorer falhou ao conectar (ERR_PROXY_TUNNEL). O defeito de código em auth.ts:93-95 foi verificado estaticamente.
- `UI-LOAD-01` — UI-LOAD-01 (parte) — o 'Carregando... para sempre' observado em navegador não é confirmável estaticamente e, pelo código, NÃO acontece: com retry: (failureCount) => failureCount < 2 (src/App.tsx:174-178) são 3 tentativas e depois a tela cai em PublicHelpCenterPage.tsx:24 e mostra 'Help Center não encontrado.'. O 'para sempre' foi provavelmente a janela das 3 tentativas com backoff sob ERR_TUNNEL_CONNECTION_FAILED. Medir o tempo real exige navegador com rede bloqueada. Verificado estaticamente: ausência total de isError nos 4 useQuery e o throw em knowledgeManagementService.ts:21.

## 5. Revalidação, achado por achado

O que segue é o texto integral produzido na reconferência, por grupo. A evidência citada é do commit
`7037687`.

### 5.1 Grupo 1 — SEC-01, SEC-02, DEPLOY-01

#### SEC-01 — CORRIGIDO

**Evidência hoje:**

- `supabase/functions/migrate-helper/` **não existe** (`ls` → `No such file or directory`); o diretório
  `supabase/functions/` tem 88 pastas + `_shared`, sem `migrate-helper`.
- `supabase/config.toml` tem 9 blocos `verify_jwt = false` (linhas 3-34) e **nenhum** `[functions.migrate-helper]`
  (`grep -c migrate-helper supabase/config.toml` → 0).
- `supabase/deployment-manifest.json`: 88 entradas, **nenhuma** `migrate-helper`.
- **Não está mais no ar** (EXECUTADO, request real, sem chave):
  `GET https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/migrate-helper` →
  **HTTP 404** `{"code":"NOT_FOUND","message":"Requested function was not found"}`,
  headers `sb-error-code: NOT_FOUND`, `sb-project-ref: qdlnzopxrlsoljcrcmzv`, `x-served-by: supabase-edge-runtime`
  (`sb-request-id: 01a23129-51e5-736b-9d1f-ecf3cff4efb8`, 01/12/2026 10:32Z). Erro de gateway = function
  não publicada, não é 401 de dentro do código. Isso resolve o ponto que o plano antigo
  (`docs/auditoria-funcionalidades-2026-11/09-plano-qa.md:12`) marcava como "NÃO VERIFICÁVEL NO CÓDIGO".

**O que mudou desde 24/11:** commit `ef5746c` — `fix(seguranca): remove a edge migrate-helper que expunha as
credenciais do banco (#154)` (apagou a pasta, diff-filter=D). O deploy automático (`Edge Deploy`) deixou de
republicá-la e a function foi removida do projeto remoto.

**Severidade hoje:** não se aplica mais (a via de exfiltração descrita está fechada).

**Resíduo:**

1. **O repositório continua PÚBLICO e sem secret scanning** — `gh api repos/adm01-debug/Fator_X_V2` →
   `{"private":false,"visibility":"public","secret_scanning":null,"push_protection":null}`. `AGENTS.md` ainda
   afirma "**privado**". A premissa errada que originou o achado segue de pé.
2. **A `ACCESS_KEY` hex continua recuperável no histórico git público** — ela está no commit anterior a
   `ef5746c` (`git log -S"ACCESS_KEY" -- supabase/functions/migrate-helper` → `ef5746c`, `f618216`). Apagar o
   arquivo não apaga o histórico.
3. **Rotação do `SUPABASE_SERVICE_ROLE_KEY` e do `SUPABASE_DB_URL`**: a function ficou no ar entregando esses
   valores até ~24/11. Não é verificável nesta sessão se foram rotacionados (precisa do painel do projeto
   `qdlnzopxrlsoljcrcmzv`, que não tenho MCP para ler).
4. Referências órfãs, inofensivas: `.github/workflows/edge-prune.yml:18` (default `"migrate-helper"` do input
   manual) e `inventario/estado/edges.json` (inventário de 09/11, cita `migrate-helper` em
   `sem_chamador_no_repo`).

---

#### SEC-02 — PARCIAL

##### Caiu: o script de deploy não força mais `--no-verify-jwt` em todas

**Evidência hoje:** `scripts/deploy-edge-functions.sh:23-36` — o flag passou a ser lido por edge do manifesto:

```
26  JWT_FLAG="--no-verify-jwt"
27  if [ -f supabase/deployment-manifest.json ]; then
32      process.exit(e && e.verify_jwt === true ? 0 : 1);
34      JWT_FLAG=""
```

**O que mudou:** commit `e9d6777` — `fix(seguranca): deploy respeita verify_jwt de cada edge (#264)`. É uma
correção real, não só nome de PR: o `node -e` da linha 28-33 consulta `deployment-manifest.json` e zera o flag
quando `verify_jwt === true`.

Consistência dos três artefatos, hoje: `supabase/config.toml` tem **9** `verify_jwt = false`;
`supabase/deployment-manifest.json` tem **88 entradas / 79 true / 9 false**, e os 9 nomes são **os mesmos**
(`bitrix24-webhook`, `openclaw-webhook`, `rag-embed-backfill`, `slack-agent-notify`, `slack-events-webhook`,
`webhook-receiver`, `whatsapp-router`, `whatsapp-webhook`, `widget-proxy`). O guard
`node scripts/edge-deploy/generate-manifest.mjs --check` (`.github/workflows/guards.yml:126`) roda verde:
`Edge manifest OK: 88 functions, 128 source files`. Como o script agora deriva do manifesto, a contradição
"CI certifica a versão errada" deixou de existir na prática.

Os 9 `verify_jwt = false` são legítimos — cada um autentica por conta própria (EXECUTADO, varredura por
arquivo): `openclaw-webhook` (`WEBHOOK_SECRET` + `x-openclaw-signature`), `slack-events-webhook`
(`verifySlackSignature` + `SIGNING_SECRET`), `whatsapp-webhook` (`x-hub-signature-256`, `x-twilio-signature`,
`verify_token`), `webhook-receiver` (`x-hub-signature-256`/`x-signature` + `constantTimeEqual`),
`bitrix24-webhook` e `whatsapp-router` (`constantTimeEqual`), `widget-proxy` (`auth.getUser`),
`slack-agent-notify` (`x-slack-notify-secret`), `rag-embed-backfill` (`authenticateRequest`).

##### Ficou de pé (1): produção segue sem JWT — o conserto só vale no próximo deploy

**Evidência hoje — request real, sem nenhum header de autorização:**
`GET https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/cron-executor` →
**HTTP 200** `{"executed":0,"results":[],"checked_at":"2026-12-01T10:32:34.329Z"}`
(`sb-request-id: 01a23129-d245-714e-836f-7e91e78b55a4`, `x-deno-execution-id: d9476c9a-2246-4ab0-b0ac-2a8f8c8afa0e`).

`cron-executor` está com `verify_jwt: true` no manifesto, logo **o gateway deveria ter devolvido 401**. Devolveu
200 e **executou a varredura de agendamentos** (0 vencidos no momento, por sorte). Ou seja: o `verify_jwt` das
edges **já publicadas** continua `false`, herdado dos deploys antigos com `--no-verify-jwt`; o fix do `#264` só
passa a valer quando cada function for **republicada**. Até lá o impacto descrito no achado — "qualquer pessoa
na internet pode disparar tarefas internas" — **acontece hoje, em produção**.

##### Ficou de pé (2): 20 das 24 edges listadas continuam sem autenticar o chamador

**Evidência hoje:** `supabase/functions/cron-executor/index.ts:10-35` — CORS (11-12) → rate limit (14-16) → zod
`z.object({}).passthrough().optional()` (8, 19-27) → `createClient(supabaseUrl, serviceRoleKey)` (28-35).
**Nenhuma checagem de quem chamou**, idêntico ao achado. `git log --since=2026-11-24 -- supabase/functions/cron-executor`
→ vazio. Mesma situação em `queue-worker/index.ts:20-30` (CORS → rate limit → zod → service_role, sem auth) e
`validate-access`, `health-check` (log desde 24/11 vazio nos três).

Varredura (EXECUTADO) nas 24 da lista original, por `auth.getUser|authenticateRequest|requireAuth|hmacSha256Hex|
constantTimeEqual|x-access-key|CRON_SECRET|WEBHOOK_SECRET|x-signature|x-hub-signature|x-slack-signature|
SIGNING_SECRET|verify_token|resolveWorkspace|getAuthenticatedUser`:

- **Passaram a autenticar (4):** `bitrix24-oauth`, `kb-analyze-gaps` (PR #261, `1570a29`),
  `rag-embed-backfill` (PR #263, `0f7860d`), `slack-agent-notify`.
- **Continuam sem nenhum mecanismo (20):** `a2a-server`, `agent-conversational-builder`, `cost-calculator`,
  `cron-executor`, `geo-code`, `health-check`, `incident-orchestrator`, `kb-translate-article`,
  `openclaw-proxy`, `queue-worker`, `quick-agent-test`, `skill-classify-llm`, `skill-describe-llm`,
  `slack-alert-dispatcher`, `slack-dlq-retry`, `slack-rag-sync`, `synthetic-runner`, `validate-access`,
  `visual-search`, `workflow-engine-v2`. Destas, **14 instanciam cliente com `SUPABASE_SERVICE_ROLE_KEY`**
  (todas acima exceto `agent-conversational-builder`, `cost-calculator`, `geo-code`, `quick-agent-test`,
  `skill-classify-llm`, `skill-describe-llm`, `workflow-engine-v2`).

**O que mudou desde 24/11:** `e9d6777` (#264) no script; `1570a29` (#261) e `0f7860d` (#263) autenticaram
2 edges. Nada mudou em `.github/workflows/edge-deploy.yml` nem em `supabase/config.toml` quanto a este achado.

**Severidade hoje:** mantém Crítica. O que mudou é o caminho do conserto, não o risco: a parte documental
(script × manifesto × config) está fechada, mas a exposição em produção foi **confirmada por request real**.

**Resíduo:**

1. **Republicar as 88 edges** para o `verify_jwt` do manifesto valer em produção — sem isso o `#264` é um fix
   que não chegou ao ar. Confirmar depois com um `GET` sem Authorization esperando 401.
2. **Autenticar as 20 edges** acima (as etapas 006-032 do plano seguem válidas para elas; as etapas 025, 026 e
   028 — `skill-classify-llm`, `skill-describe-llm`, `geo-code` — continuam pendentes: minha varredura de hoje
   não achou mecanismo em nenhuma das três, ao contrário da leitura individual relatada no achado).
3. **Nenhum teste automatizado** assegura que o script honra o manifesto (`grep deploy-edge-functions` em
   `tests/`, `src/`, `e2e/` → só o próprio script e docs). O guard de CI valida manifesto × `supabase/functions/`,
   não o comportamento do script nem o estado real do gateway.

---

#### DEPLOY-01 — PARCIAL

##### Caiu: o 404 em toda rota fora de `/` acabou

**Evidência hoje:** `vercel.json:1-4` (arquivo novo, 126 bytes):

```
"rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
```

Rewrite de SPA **correto** para Vite: catch-all de qualquer path para `/index.html`, e como `rewrites` roda
depois do filesystem, os assets de `/assets/*` continuam sendo servidos direto.

**Confirmado com request real** (o `curl` desta sessão é bloqueado pelo proxy de egresso para
`fator-x-v2.vercel.app`; medido via Playwright MCP, que devolve status e headers):

- `GET https://fator-x-v2.vercel.app/auth` → **HTTP 200**, `server: Vercel`,
  `content-disposition: inline; filename="index.html"`, `x-vercel-id: iad1::wltmq-1796121090994-c014a4b70550`.
  Renderiza a tela de login: `h1` = "Bem-vindo de volta", `form` com `#auth-email`/`#auth-password` e botão
  "Entrar". **O esperado do achado era 404.**
- `GET https://fator-x-v2.vercel.app/rota-inexistente-xyz` → **HTTP 200**, servindo `index.html`, e o
  **catch-all da própria aplicação** desenha "404 / Página não encontrada / A rota /rota-inexistente-xyz não
  existe ou foi movida" — ou seja, o roteador React é alcançado, não o 404 da Vercel.

**O que mudou desde 24/11:** commit `f2a4f3a` — `chore(vercel): deep link da SPA deixa de dar 404 (#164)`
(único commit que toca `vercel.json`; o arquivo nasceu nele).

##### Ficou de pé: a `canonical` continua apontando para a cópia velha do Lovable

**Evidência hoje:** `index.html:38` — `<link rel="canonical" href="https://superagent-lab.lovable.app" />`.
`git log --since=2026-11-24 -- index.html` → **vazio, nada mudou neste arquivo**.

E a cópia do Lovable **continua desatualizada** (EXECUTADO, Playwright, `GET https://superagent-lab.lovable.app/auth`
→ 200, `x-deployment-id: 27a9e340-0031-4efb-b00b-c7b1699b51a9`):

- `dns-prefetch` → `https://tdprnylgyrogbbhgdoik.supabase.co` (projeto abandonado), **não** `qdlnzopxrlsoljcrcmzv`.
  O comando de verificação do achado (`grep -o 'dns-prefetch[^>]*'` citando `qdlnzopxrlsoljcrcmzv`) **falha**.
- CSP em vigor **sem `*.sentry.io`** em `connect-src`, **sem `form-action`**, **sem `media-src`**:
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.anthropic.com https://openrouter.ai https://api-inference.huggingface.co`.

Como o Vercel agora atende todas as rotas, o host oficial funciona — mas SEO, Open Graph e qualquer link
gerado a partir da `canonical` continuam mandando o usuário para o build anterior a 11/11 (hoje ~20 dias
atrasado), sem Sentry e com `dns-prefetch` para um projeto morto.

**Severidade hoje:** cai de Crítica para **Média**. O bloqueio total ("não consegue nem abrir a tela de
login") acabou; sobrou o host canônico errado servindo build velho.

**Resíduo:**

1. Trocar a `canonical` de `index.html:38` para o host oficial (`https://fator-x-v2.vercel.app` ou o domínio
   próprio), ou republicar o Lovable — hoje o canônico aponta para o build velho.
2. Decidir se o deploy do Lovable continua existindo. Enquanto existir e estiver atrasado, há dois front-ends
   no ar com schemas de Supabase diferentes (`tdprnylgyrogbbhgdoik` vs `qdlnzopxrlsoljcrcmzv`).
3. **Não verificável nesta sessão:** estado dos deploys de produção, env vars e config de Git do projeto
   Vercel. `curl` para `fator-x-v2.vercel.app` é recusado pelo proxy de egresso (403 `connect_rejected`), e o
   limite registrado no achado (credencial Vercel da sessão não enxerga
   `prj_xuVWFlazuE2AgkJJGos4FpYak0mc`) não foi reavaliado. O comportamento HTTP, que é o que o achado
   descrevia, foi medido por outro caminho e está acima.

### 5.2 Grupo 2 — CI, edge functions e RBAC de hook

#### CQL-01 — AINDA_VALIDO

**Evidencia hoje:** `.github/workflows/codeql.yml:59` → `upload: never`; `:17` → `continue-on-error: true`; `:36` ainda `queries: security-extended,security-and-quality` e `:38-41` escopo `src`, `supabase/functions`, `scripts`. EXECUTADO: `gh api .../actions/workflows/codeql.yml/runs` → `total_count: 1155`, as 3 últimas (30/11) `success`.
**O que mudou desde 24/11:** só `140960a` (bump `actions/checkout` 6.1.0 → 7.0.1, PR #150). As linhas do defeito são as mesmas. O volume de execuções desperdiçadas subiu de 830 para **1155** (+325 em 7 dias).
**Severidade hoje:** mantém (Alta). Quantitativamente pior.
**Residuo:** o achado inteiro. Não consegui reconferir `github_list_code_scanning_alerts` — `gh api repos/adm01-debug/Fator_X_V2/code-scanning/alerts` devolve **403 "Resource not accessible by integration"** com o token desta sessão; mas `upload: never` no YAML é prova suficiente de que nada chega ao Code Scanning.

#### VIS-01 — AINDA_VALIDO

**Evidencia hoje:** `.github/workflows/ci.yml:155-158`:

```
- name: Refresh visual baselines for CI environment
  run: npx playwright test e2e/visual.spec.ts --update-snapshots
- name: Run Playwright tests
  run: npx playwright test
```

A tolerância redundante continua em `playwright.config.ts:29-30` (`threshold: 0.2`, `maxDiffPixelRatio: 0.05`). `e2e/visual.spec.ts` e `e2e/__screenshots__/visual.spec.ts/` existem, intocados desde 22/11.
**O que mudou desde 24/11:** nada neste bloco. `ci.yml` recebeu 3 commits (`9d07a13` openapi-sync PR #246, `37702c7` drift guard PR #165, `140960a` bump PR #150) — nenhum toca o job visual; só deslocaram as linhas de **152-155 para 154-158**.
**Severidade hoje:** mantém (Alta).
**Residuo:** o achado inteiro. Linha nova para o executor: `ci.yml:155-156` é o passo a remover.

#### RLS-TEST-01 — AINDA_VALIDO

**Evidencia hoje:** EXECUTADO agora `npx vitest run --config vitest.rls.config.ts` → exit **0**, `1 skipped (1)` / `8 skipped (8)`, `⚠️ RLS tests skipped — set SUPABASE_SERVICE_ROLE_KEY`. EXECUTADO `grep -rn "test:rls\|vitest.rls" .github/workflows/` → **zero ocorrências** (as 6 linhas que citam `SUPABASE_SERVICE_ROLE_KEY` em `ci.yml:144,162-163,272,285-286` são dos jobs de Playwright e k6, não do RLS). O script segue em `package.json:26` (era `:24`) sem chamador. `vitest.config.ts:12` ainda tem `exclude: [..., 'tests/rls/**', ...]`.
**O que mudou desde 24/11:** nada — `git log --since="2026-11-24" -- vitest.rls.config.ts tests/rls/ vitest.config.ts` não retorna commit algum.
**Severidade hoje:** mantém (Alta).
**Residuo:** o achado inteiro (etapas 071-073). Não consegui confirmar que os secrets continuam presentes no repo: `gh api .../actions/secrets` não foi tentado por falta de escopo demonstrado (o 403 do code-scanning indica token restrito) — mas isso não altera o veredito, porque nenhum job os consumiria.

#### LINT-01 — AINDA_VALIDO

**Evidencia hoje:** falha 1 — `ci.yml:67` (`npx eslint src/ --ext .ts,.tsx --max-warnings 0`) e o gate de `:68-87` rodam **só em `src/`**; `supabase/functions` fora. Falha 2 — o script do gate segue em `for (const f of r) for (const m of f.messages)` (`ci.yml:79`), sem olhar `suppressedMessages`.
EXECUTADO agora:

- `npx eslint supabase/functions scripts e2e tests -f json` → 204 arquivos, **0 erros**, **121 suprimidas**, das quais **115 `@typescript-eslint/no-explicit-any`**.
- `npx eslint src/ --ext .ts,.tsx -f json` → 1288 arquivos, **0 erros**, **153 suprimidas** (86 `react-hooks/exhaustive-deps`, 31 `jsx-a11y/label-has-associated-control`, 11 `no-control-regex`, 7 `no-explicit-any`).
- **Total 274 violações desativadas por comentário, CI verde.**
- `grep -rn "as any" supabase/functions/ | wc -l` → **40**; `grep -rn "as unknown as" src/ | wc -l` → **275** (era 267, subiu).
  **O que mudou desde 24/11:** nada no gate. Só deslocamento: `npx eslint src/` saiu de `:68` para `:67`; os `(supabase as any).from(...)` de `llm-gateway/index.ts` saíram de `376,383,391,409` para **`377,384,392,410`** (mais `:423`).
  **Severidade hoje:** mantém (Média). Números praticamente idênticos (275 → 274 suprimidas), o que mostra que nenhum dos 115 PRs atacou isso.
  **Residuo:** o achado inteiro (etapas 281-290), com as linhas atualizadas acima.

#### SEC-03 — PARCIAL

**Caiu (kb-analyze-gaps):** `supabase/functions/kb-analyze-gaps/index.ts:28-30` agora faz
`const auth = await authenticateRequest(req, { requireWorkspace: true }); if (auth.error) return auth.error;` e usa `supabaseAdmin` escopado pelo `workspaceId` (`:46-49` filtra `workspace_members` do workspace autenticado antes de ler `oracle_history`). Corrigido por **`1570a29` — "fix(seguranca): escopa memoria e analise de gaps ao tenant dono (#261)"**. O comentário `:26-27` descreve exatamente o defeito original.
**Ficou (kb-translate-article):** `supabase/functions/kb-translate-article/index.ts:35-40` continua idêntico — `const auth = req.headers.get('Authorization'); if (!auth) return 401`, token nunca validado — e `:51-54` cria o cliente com `requireEnv('SUPABASE_SERVICE_ROLE_KEY')`. Sem nenhum commit desde 24/11. Chamada pela UI em `src/services/knowledgeManagementService.ts:196`, ou seja, caminho vivo.
**O que mudou desde 24/11:** PR #261 (`1570a29`) corrigiu metade do achado; a outra metade não foi tocada.
**Severidade hoje:** cai para **Alta** (era Crítica por serem duas funções com gasto de LLM; sobrou uma: `Authorization: Bearer qualquer-coisa` lê e grava qualquer `kb_articles` de qualquer tenant e queima token de LLM).
**Residuo:** etapa 035 (kb-translate-article) segue necessária; etapa 034 (kb-analyze-gaps) deve sair do plano. Falta teste de regressão de autenticação: o único teste que cita as duas functions é `supabase/functions/_shared/edge-contract_test.ts:44-45`, e ele só checa validação de payload inválido — nenhum teste verifica que token inválido é rejeitado, então nada impede a volta do padrão nem o retrocesso do #261.

#### SEC-06 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/cron-executor/index.ts:60-71` (ramo `edge_function`) — `const baseUrl = Deno.env.get('SUPABASE_URL') ?? 'https://qdlnzopxrlsoljcrcmzv.supabase.co'; const fnUrl = \`${baseUrl}/functions/v1/${schedule.target_id}\``com`Authorization: Bearer ${serviceRoleKey}` (`:68`). `:79-82`(ramo`webhook`) — `const webhookUrl = schedule.target_id;`usado como URL inteira, corpo com`schedule_id`, `schedule_name`, `triggered_at`, `config` (`:84-89`). Nenhuma allowlist em nenhum dos dois.
**O que mudou desde 24/11:** **nada mudou neste arquivo** — `git log --since="2026-11-24" -- supabase/functions/cron-executor/`não retorna commit. As linhas citadas no achado (60-71, 79-82, 84-89) são exatamente as de hoje.
**Severidade hoje:** mantém (Alta), inclusive a correção de rumo do achado: o ramo com`service_role`tem host fixo, o ramo com host arbitrário não leva a chave.
**Residuo:** o achado inteiro. A function é invocada pela UI em`src/services/cronSchedulerService.ts:407`; `supabase/config.toml`não declara`verify_jwt`para`cron-executor` (grep sem resultado), então a dependência de SEC-02 (function pública) não pôde ser confirmada aqui — isso é **NÃO VERIFICADO** e pertence a SEC-02, não a este achado.

#### SEC-04 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/visual-search/index.ts:141-150` encaminha para `semantic-search` com `Authorization: Bearer ${SERVICE_KEY}` e `apikey: SERVICE_KEY`, sendo `SERVICE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY')` (`:142`). `visual-search` não autentica ninguém: o `serve()` de `:48-56` vai de CORS → rate limit → `req.json()`, sem `authenticateRequest` nem `getUser` (o arquivo não importa nada de `_shared/auth.ts`, `:17-28`). Do outro lado, `semantic-search/index.ts:83-91` faz `supabase.auth.getUser()` e devolve 401 sem usuário.
**O que mudou desde 24/11:** nada mudou nestes arquivos (`git log --since="2026-11-24" -- supabase/functions/visual-search/` vazio).
**Severidade hoje:** mantém (Alta), com a mesma bifurcação do achado original.
**Residuo:** **continua NÃO VERIFICADO qual dos dois desfechos ocorre** — (a) bypass de autorização se `service_role` passa pelo `getUser()`, (b) `visual-search` morta se não passa. Verificar exige invocar `semantic-search` com o JWT de `service_role` como Bearer num ambiente descartável, o que esta sessão não pode fazer (sem MCP do projeto `qdlnzopxrlsoljcrcmzv`, sem Postgres/GoTrue descartável). Estaticamente confirmei só o código. A etapa 036 deve continuar começando por esse teste. Caminho vivo: `src/services/searchService.ts:56` invoca a function.

#### SEC-05 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/a2a-server/index.ts:235` — `const authHeader = req.headers.get('Authorization') || \`Bearer ${Deno.env.get('SUPABASE_ANON_KEY')}\`;`e o fluxo segue para`processTask(...)`em`:237-247`, sem 401. A function opera com `SUPABASE_SERVICE_ROLE_KEY`lido em`:202`e passado como`supabaseKey`em`:244`. O card de descoberta (`:214-218`) também responde sem credencial.
**O que mudou desde 24/11:** **nada mudou neste arquivo**; a linha 235 é exatamente a citada no achado.
**Severidade hoje:** mantém (Alta).
**Residuo:** o achado inteiro (etapa 037). Agravante não previsto: `:236`faz`const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? supabaseKey`— se`SUPABASE_ANON_KEY`não estiver setada no ambiente da edge, o fallback é a **própria`service_role`**, que é então repassada a `processTask`. Qual valor está setado em produção é NÃO VERIFICÁVEL daqui (sem MCP do projeto oficial).

#### SEC-10 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/_shared/auth.ts:93-95` — `let workspaceId = req.headers.get('x-workspace-id'); if (options.requireWorkspace || workspaceId) { ... }`: fora desses dois casos o pertencimento nunca é checado, e `:106` ainda resolve a associação com `.limit(1).maybeSingle()` sem ordenação (mesmo vício do RBAC-04). Medição de hoje: `grep -rln "requireWorkspace: true" supabase/functions/` → **7** functions (`memory-manager`, `bitrix24-oauth`, `kb-analyze-gaps`, `lgpd-manager`, `rag-embed-backfill`, `test-runner`, `whatsapp-outbound`); `authenticateRequest` aparece em 27 de **89** functions.
**O que mudou desde 24/11:** `auth.ts` não mudou. A contagem subiu de **4 para 7** por correções pontuais: `50cbedd` (#249, lgpd-manager), `1570a29` (#261, kb-analyze-gaps), `0f7860d` (#263, rag-embed-backfill). Restam **82 de 89** sem a verificação.
**Severidade hoje:** mantém (Média). O defeito estrutural é o mesmo; o alcance caiu marginalmente.
**Residuo:** etapas 074-077 continuam válidas, com o alvo atualizado (82 functions, não 85). A última defesa — RLS — segue **NÃO VERIFICÁVEL** nesta sessão: não há MCP apontando para `qdlnzopxrlsoljcrcmzv` (os 4 MCPs Supabase desta sessão são outros projetos) e o MCP `rls-schema-explorer` falhou ao conectar (ERR_PROXY_TUNNEL).

#### RBAC-04 — AINDA_VALIDO

**Evidencia hoje:** `src/hooks/useRBAC.ts:52-57` — `.from('workspace_members').select('workspace_id').eq('user_id', user!.id).limit(1).maybeSingle()`, sem `order()` nem escolha explícita; o `workspace_id` resultante alimenta `getUserRole`/`getUserPermissions` em `:66-69`. O mesmo padrão nos 5 services, com as linhas de hoje:

- `src/services/monitoringService.ts:114` e `:123` (inalterados, e sem nem o `.eq('user_id', ...)`)
- `src/services/auditLogService.ts:77-78` (era `:73`)
- `src/services/securityService.ts:66-67` (era `:36`)
- `src/services/knowledgeService.ts:220` (era `:217`)
  **O que mudou desde 24/11:** `useRBAC.ts` e `monitoringService.ts` não mudaram. Em `securityService.ts`/`auditLogService.ts` o trecho **só se deslocou** — `e8131ba` (#219, "liga a trilha de auditoria que estava morta") e `aae4b7b` (#173, "expõe a trilha real de security_events") mexeram nesses arquivos mas **não** no `.limit(1)`: títulos de PR sobre auditoria, defeito de RBAC intacto.
  **Severidade hoje:** mantém (Média).
  **Residuo:** etapas 078-080 inteiras, com as linhas novas acima. Confirmar que o usuário realmente vê o workspace errado exigiria conta com 2 workspaces e banco de produção — **não verificável** aqui; estaticamente o defeito é inequívoco (sem `ORDER BY`, o Postgres não garante linha).

### 5.3 Grupo 3 — Custo, dado fabricado e mock na tela

Base: HEAD `7037687` (01/12/2026). Referência da auditoria: `bb13d20` (24/11/2026).

#### COST-01 — PARCIAL

**Evidencia hoje:**

- Núcleo intacto: `supabase/functions/_shared/ai-provider.ts:11-12` (`AI_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions'`, `AI_API_KEY_ENV = 'OPENROUTER_API_KEY'`), tabela de 3 modelos em `:37-41`, `aiCostUsd` em `:44-52` devolvendo `null` em silêncio para modelo fora da tabela. **Arquivo sem nenhum commit desde 24/11** e sem verificação de orçamento.
- Ainda 19 functions importam `ai-provider` (20 arquivos; `llm-gateway/providers/openai.ts` é sub-arquivo do gateway). Nenhuma edge nova desde 24/11.
- Freio de rate limit segue em memória de isolate: `supabase/functions/_shared/rate-limiter.ts:40` → `const store = new Map<string, number[]>();`; identificador cai para `x-forwarded-for` em `:61`. Arquivo sem commit desde 24/11.
- **Handlers sem autenticação (3, não 5):** `agent-conversational-builder/index.ts:50-74` (`Deno.serve` → rate limit → lê a chave da OpenRouter em `:60`, nenhum check de usuário), `quick-agent-test/index.ts:56-75`, `visual-search/index.ts:48-70`. `kb-translate-article/index.ts:35-39` continua só conferindo que o header `Authorization` **existe** (`const auth = req.headers.get('Authorization'); if (!auth) ... 401`), sem validar o token.
- **Porta pública que sobra, de verdade:** `widget-proxy` é declarado `verify_jwt = false` em `supabase/config.toml:15-16` e no manifesto, importa `ai-provider`, e o único freio no `POST /chat` é `checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.standard)` (`widget-proxy/index.ts:121`) — o mesmo contador em memória. Gasta crédito de IA sem login e sem orçamento, por desenho.

**O que mudou desde 24/11:**

1. `1570a29` (PR #261, "escopa memoria e analise de gaps ao tenant dono") **autenticou `kb-analyze-gaps`**: `kb-analyze-gaps/index.ts:28-30` agora faz `const auth = await authenticateRequest(req, { requireWorkspace: true }); if (auth.error) return auth.error;`. Sai da lista de portas abertas.
2. `e9d6777` (PR #264, 29/11, "deploy respeita verify_jwt de cada edge") corrigiu `scripts/deploy-edge-functions.sh:23-38`: antes o laço passava `--no-verify-jwt` para **todas** as 88 edges; agora o flag vem de `supabase/deployment-manifest.json` por edge. As 4 functions acima estão declaradas `verify_jwt: true` no manifesto (e já estavam em 24/11), então **um deploy feito por esse script depois de 29/11 as publica exigindo JWT no gateway** — a falta de check no código deixa de ser alcançável anonimamente. Só 9 edges seguem `verify_jwt != true`: `bitrix24-webhook`, `openclaw-webhook`, `rag-embed-backfill`, `slack-agent-notify`, `slack-events-webhook`, `webhook-receiver`, `whatsapp-router`, `whatsapp-webhook`, `widget-proxy`.
3. `ai-provider.ts`, `rate-limiter.ts` e os 3 handlers sem auth: **nada mudou nesses arquivos**.

**Severidade hoje:** cai para **Alta**. O que fazia a severidade ser Crítica era "qualquer pessoa na internet, em sete endereços, sem conta". Hoje: 1 endereço público confirmado por configuração (`widget-proxy`) e 4 handlers sem check próprio cuja exposição depende do estado do deploy. O defeito estrutural — segundo caminho de LLM sem orçamento e sem registro de consumo — continua Crítico em dinheiro mas já não é anônimo em escala.

**NÃO VERIFICÁVEL:** se produção hoje exige JWT nessas 4 edges. `AGENTS.md` e `docs/agentes/deploy.md` dizem que edge function **não sobe no merge** (`bash scripts/deploy-edge-functions.sh` ou painel); o merge de #264 só corrige o script, não republica nada. Sem MCP do projeto `qdlnzopxrlsoljcrcmzv` nesta sessão, não consigo ler o `verify_jwt` efetivo de cada function no gateway. Quanto já foi gasto segue NÃO VERIFICADO (exige painel da OpenRouter).

**Residuo:**

- `ai-provider.ts` continua sem checagem de orçamento e sem gravar consumo — vale para as 19 functions (é o núcleo de COST-03).
- `widget-proxy`: endpoint público pagando LLM com rate limit em memória.
- 3 handlers (`agent-conversational-builder`, `quick-agent-test`, `visual-search`) sem check de usuário no código — defesa única é o gateway; se alguém republicar com `--no-verify-jwt` (ou pelo painel), a porta reabre sem aviso.
- `kb-translate-article:35-39`: check de header sem validar token (SEC-03) — não autentica nada.
- Rate limiter em memória de isolate: não compartilhado, não é freio real.
- Confirmar em produção o `verify_jwt` efetivo das 88 edges depois de #264 — nenhum teste ou guard cobre isso.

#### COST-02 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/llm-gateway/index.ts:265` → `if (!workspaceId) return { allowed: true };` — primeira linha de `checkBudget` (`:259-264`), **antes** do `rpc('check_budget')` (`:268`), da varredura de `budgets` (`:286-300`) e do kill switch por agente (`:307-311`). Opcionalidade do payload hoje está em `supabase/functions/_shared/contracts.ts:75` → `workspace_id: z.string().uuid().optional()` no contrato **v1** usado por `parseBody(req, LLMGatewayContracts, ...)` (`index.ts:733`); o v2 exige o campo (`contracts.ts:95`). Chamada é `checkBudget(supabase, workspaceId ?? undefined, agent_id)` em `:1066`.

**O que mudou desde 24/11:** nada neste caminho. Comparei com `bb13d20`: a linha `if (!workspaceId) return { allowed: true };` estava no mesmo lugar (`:264` então, `:265` hoje — deslocou 1 linha). Os 2 commits no arquivo (`5e8f39d`/#247, `71009dd`/#171) não tocaram o fail-open.

**Correção na citação do achado:** o achado apontava `index.ts:325-332` como "workspaceId é opcional no payload". Em `bb13d20` aquelas linhas eram o **tipo do parâmetro de `recordTrace`** (`workspaceId?: string;`), não o schema do payload — a citação estava errada, o defeito não. A evidência certa da opcionalidade é `_shared/contracts.ts:75`.

**Atenuante medido (já existia em 24/11, não é mudança):** `index.ts:752-758` deriva `workspaceId` da filiação do usuário autenticado **antes** do payload (`const workspaceId = member?.workspace_id || workspace_id;`, introduzido em `f618216`/#87, pré-auditoria). O fail-open só dispara quando o chamador autenticado não é membro de nenhum workspace **e** omite `workspace_id`. Não anula o defeito (o default continua "permitir"), mas reduz a superfície.

**Severidade hoje:** cai para **Alta**. Não é "o orçamento é opcional para quem chama" em qualquer chamada: exige usuário autenticado sem filiação. Continua sendo default-permitir num controle de gasto.

**Residuo:** fail-open em `:265` intacto; contrato v1 ainda aceita a omissão (`contracts.ts:75`); nenhum teste de regressão cobrindo "chamada sem workspace passa pelo orçamento". Quantas chamadas reais chegam sem `workspace_id` segue NÃO VERIFICÁVEL (precisa dos logs do gateway).

#### COST-03 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/llm-gateway/index.ts:53-54` → `const deepseekCost = aiCostUsd(model, promptTokens, completionTokens); if (deepseekCost !== null) return deepseekCost;`; só depois vem a tabela do banco em `:57-59` (`.from('model_pricing').select('model_pattern, input_cost_per_1k, output_cost_per_1k').is('effective_to', null)`) e a conta **por 1.000** tokens em `:69-70`. Do outro lado, `_shared/ai-provider.ts:37-41` tem `PRICES_PER_1M` hardcoded com 3 modelos e `:49-51` faz a conta **por 1.000.000**. Duas unidades, duas fontes, exatamente como descrito.

**O que mudou desde 24/11:** `5e8f39d` (PR #247, "versiona o preco dos modelos por faixa de vigencia") adicionou `.is('effective_to', null)` ao caminho do banco (`:59`). A precedência `aiCostUsd` primeiro é anterior à auditoria (`f618216`/#87). Linhas deslocaram: achado citava `:58,68-69`, hoje `:58,69-70`.

**Severidade hoje:** **sobe para Crítica.** #247 criou versionamento de preço por vigência no banco, mas `:53-54` faz curto-circuito antes de consultá-lo: para os 3 modelos do hardcoded (que são os modelos padrão do projeto — `aiModel()` em `ai-provider.ts:24-25` devolve `deepseek/deepseek-chat-v3-0324` ou `deepseek/deepseek-reasoner` por default), o preço versionado **nunca é lido**. Ou seja: a feature de preço por vigência está desligada de fato no caminho mais usado, e atualizar preço no banco não muda nada.

**Residuo:** fonte única de preço não existe; `ai-provider` segue sem gravar consumo, então o custo real das 19 functions não entra em `budgets`; o fallback cego de `:78` (`(promptTokens + completionTokens) * 0.000003`) é uma terceira fonte de número; `model_pricing` com `effective_to` é inerte para os 3 modelos default.

#### PERF-04 — AINDA_VALIDO

**Evidencia hoje:** `src/hooks/useCostEstimate.ts:118` → `}, [input.model, input.systemPrompt, input.userInput, input.maxTokens, input.toolsCount]);` — sem debounce, sem timer; `:116` chama `calculate()` direto no corpo do efeito e `:63` faz `await supabase.functions.invoke('cost-calculator', ...)`. O único guard é `isMounted` (`:50`, `:72`, `:117`), que descarta a resposta mas **não cancela o request**: a invocação já saiu.

**O que mudou desde 24/11:** nada neste arquivo (`git log --since="2026-11-24" -- src/hooks/useCostEstimate.ts` vazio).

**Severidade hoje:** mantém Média. Consumidores seguem 5: `src/components/agent-builder/CostEstimateCard.tsx`, `src/components/agent-builder/AgentPlayground.tsx`, `src/components/agents/wizard/quickSteps/AgentLivePreviewCard.tsx`, `src/components/agents/wizard/quickSteps/RealExamplePreview.tsx`, `src/components/agents/wizard/quickSteps/QuickAgentTestPanel.tsx`.

**Residuo:** debounce ausente; sem `AbortController` no `invoke`, então request em voo não é cancelado (cada tecla gera uma invocação que chega até o fim).

#### DATA-01 — CORRIGIDO

**Evidencia hoje:** `src/pages/PromptExperimentsPage.tsx:286-293` → `const previewAssignment = useMutation({ mutationFn: () => promptExperimentService.assignVariant(experimentId, crypto.randomUUID()), ...})` — só consulta a RPC `assign_variant` e mostra um toast (`:288-291`); **não grava linha nenhuma**. O botão em `:347-348` (`onClick={() => previewAssignment.mutate()}`) é o antigo "Simular 50 runs". O laço de 50 iterações com `Math.random()`, os campos `latency_ms`/`cost_cents`/`quality_score`/`success` e a vantagem embutida na variante B **não existem mais no arquivo**: a única ocorrência de `Math.random` em `PromptExperimentsPage.tsx` hoje é dentro do comentário de `:283` que documenta a remoção. `guardrailsOk` (`:295-316`) e `canPromote` (`:317`) continuam exigindo 50 runs, mas agora só com runs reais, porque nada na UI fabrica run.

**O que mudou desde 24/11:** `b684427` (PR #235, 28/11) trocou `simulate` por `previewAssignment`. Comentário do próprio diff em `:283-285`: _"Substitui o antigo 'Simular 50 runs', que gravava 50 linhas com Math.random em prompt_experiment_runs -- dado fabricado em tabela de producao. Nada aqui grava metricas"_ — e o código confere com o comentário.

**Severidade hoje:** não se aplica mais. O caminho de fabricação de dado pela UI foi removido.

**Residuo:**

1. `promptExperimentService.recordRun` (`src/services/promptExperimentService.ts:127-141`, termina em `fromTable('prompt_experiment_runs').insert(input)`) ficou **órfã**: `grep -rn "recordRun" src/ e2e/ tests/ supabase/` devolve só a própria definição (`:127`). Nenhum chamador em lugar nenhum — nem produção, nem teste. Continua sem campo de origem.
2. Nada grava run real em `prompt_experiment_runs` hoje: o experimento nunca chega aos 50 runs que `guardrailsOk` (`:295-316`) exige, então `promote` (`:273`) fica inalcançável. Feature A/B de prompt está, na prática, sem o lado que mede.
3. Linhas falsas já gravadas antes de 28/11 continuam na tabela, indistinguíveis — **NÃO VERIFICÁVEL** (sem MCP do `qdlnzopxrlsoljcrcmzv` nesta sessão não consigo contar linhas de `prompt_experiment_runs`).
4. Nenhum teste de regressão impedindo que a UI volte a inserir em `prompt_experiment_runs`.

#### UI-MOCK-01 — AINDA_VALIDO

**Evidencia hoje:** todos os itens nomeados no achado continuam montados, nas mesmas linhas:

- `src/pages/KnowledgePage.tsx:496` `<IngestionLogsPanel />`, `:497` `<RealtimeVectorCharts />`, `:555` `<VectorSearchResults />`, `:560` `<RagVersionControl />` — linhas idênticas às do achado.
- Os 4 painéis são 100 % array literal, sem nenhuma query: `VectorSearchResults.tsx:25` `const mockResults: SearchResult[] = [` renderizado em `:65`; `IngestionLogsPanel.tsx:26` `const mockLogs: LogEntry[] = [` em `:99`; `RealtimeVectorCharts.tsx:22` `const latencyData = [` e `:32` `const scoreDistribution = [`; `RagVersionControl.tsx:28` `const versions: PipelineVersion[] = [`. Nenhum deles importa `supabase`, `fromTable` ou `useQuery`.
- `src/components/agent-builder/modules/MemoryModule.tsx:319-320` → `const hitChance = !layer.active ? 0 : testSimInput.length > 0 ? (Math.random() * 80 + 20).toFixed(0) : 0;` (achado citava `:318-320`).
- `src/components/agent-builder/modules/PromptABTestDialog.tsx:47-57` → `metricsA`/`metricsB` com `quality: 70 + Math.random() * 30`, `speed: 400 + Math.random() * 600`, `adherence: 80 + Math.random() * 20`, alimentando `scoreA`/`scoreB` em `:59-60` (achado citava `:44-61`).
- `src/components/datahub/HibernatedDatabasesPanel.tsx:33-35` → `const KNOWN_HIBERNATED = [{ project_ref: 'xyykivpcdbfukaongpbw', name: 'financeiro_promo', expected_tables: 25 }];` — `project_ref` de outro sistema fixo no front (achado citava `:33`).

**O que mudou desde 24/11:** **nenhum** dos arquivos listados no achado tem commit desde 24/11 (verifiquei os 4 painéis de knowledge, `KnowledgePage.tsx`, `MemoryModule.tsx`, `PromptABTestDialog.tsx`, `HibernatedDatabasesPanel.tsx` — todos vazios no `git log --since`). As PRs #273–#276 removeram outras telas fictícias, **não estas**: as únicas deleções em `src/pages`/`src/components` desde 24/11 são `DisasterRecoveryPage.tsx`, `FederatedLearningPage.tsx` e `MultiTenancyPage.tsx` (#274 multi-tenancy, #275 federated learning, #276 menu duplicado). Efeito colateral medido: a triagem de `Math.random` caiu de **17 para 13** arquivos em `src/pages` + `src/components`, pelas 3 páginas deletadas — mas os arquivos que o achado manda triar seguem todos lá.

**Severidade hoje:** mantém Alta. Contagem de `Math.random` a triar diminuiu; nenhum dos componentes que mostram métrica de negócio falsa saiu.

**Residuo:** os 4 painéis de `KnowledgePage` (mock integral em página viva), `MemoryModule:319-320` e `PromptABTestDialog:47-57` (número aleatório dentro do fluxo de configuração de agente de produção), `HibernatedDatabasesPanel:33` (`project_ref` de outro sistema hardcoded). A lista de 13 arquivos com `Math.random` hoje está abaixo; os legítimos (id/jitter/skeleton) são: `agents/wizard/QuickCreateWizard.tsx`, `agents/wizard/draftStore.ts`, `agents/wizard/promptHistoryStore.ts`, `auth/AuthBrandingPanel.tsx`, `billing/RealTimeCostStream.tsx:63` (id de fallback), `shared/DashboardSkeleton.tsx`, `ui/sidebar.tsx`, `workflows/WorkflowCanvas.tsx`, `pages/ChatWithAgentPage.tsx:57` (id de sessão), `pages/SwarmOrchestrationPage.tsx:40,53` (id). `pages/PromptExperimentsPage.tsx` aparece no grep só pelo comentário de `:283` — não precisa de triagem.

### 5.4 Grupo 4 — Hooks, stores e estados de tela

Contexto verificado antes de abrir arquivo: `git show 7037687 --stat` (PR #283, "corrige closures
obsoletas em agentes, segurança e DataHub") toca **apenas** `src/components/datahub/DataBrowser.tsx`,
`src/components/security/SecurityMonitoringPanel.tsx(+test)` e `src/pages/AgentsPage.tsx`. **Não toca
nenhum arquivo deste grupo** — nem `agentBuilderStore.ts`, nem `oracleStore.ts`, nem os hooks.
`git log --since=2026-11-24` nos 12 arquivos do grupo: só `src/hooks/useStreamingResponse.ts` (3c3acdb,
#160) e `src/contexts/AuthContext.tsx` (10a72df/9af8878/18aacbd, 2FA) mudaram — e em nenhum dos dois o
defeito foi tocado, só deslocou linha.

---

#### WF-LOSS-01 — AINDA_VALIDO

**Evidência hoje:** `src/hooks/use-workflow-persistence.ts:82` —
`await supabaseExternal.from('workflow_steps').delete().eq('workflow_id', wfId);` (resultado inteiramente
descartado, erro do delete nunca lido). `:99-104` — `const { error: stepErr } = … .insert(stepsToInsert);
if (stepErr) { logger.error('Failed to sync workflow_steps', …) }` — não lança, não desfaz, não avisa.
`:121` — `toast.success('Canvas salvo!');` incondicional depois de `await syncSteps(workflowId)` (`:120`).
**O que mudou desde 24/11:** nada mudou neste arquivo (`git log --since="2026-11-24" --
src/hooks/use-workflow-persistence.ts` → vazio). Linhas idênticas às do achado.
**Severidade hoje:** mantém (Crítica).
**Resíduo:** o fix inteiro. Sem teste de regressão: o único teste que cita o arquivo é
`src/test/regression-ui-invariants.test.tsx:143`, e ele só varre `any` explícito — não testa
comportamento de salvamento.

#### SRV-ERR-01 — AINDA_VALIDO

**Evidência hoje:** caso exemplar intacto — `src/services/approvalService.ts:34-40`:
`export async function rejectWorkflowRun(runId, feedback) { await supabaseExternal.from('workflow_runs')
.update({ status: 'failed', … }).eq('id', runId); }` — sem `const { error }`, sem retorno, sem throw;
o contraste `approveWorkflowRun` (`:26-32`, `if (error) throw error;`) continua no mesmo arquivo.
`listPendingApprovals` (`:18`) também descarta o erro (`const { data } = …`).
Recontagem de hoje em `src/services/` (175 arquivos, era 171): das chamadas `.from()`/`.rpc()`,
**32 desestruturam só `{ data }`** (erro nunca capturado) e **26 linhas são `await supabase…` sem nenhuma
desestruturação** (resultado inteiramente descartado). Números não batem exatamente com os 56/51 do achado
porque o método de contagem é outro (eu contei por chamada com regex multilinha), mas a ordem de grandeza e
o padrão estão confirmados.
**O que mudou desde 24/11:** nada mudou em `src/services/approvalService.ts`.
**Severidade hoje:** mantém (Alta).
**Resíduo:** o fix inteiro. Atenção ao montar a etapa: o inventário de 56/51 do achado não é reprodutível
linha a linha; o executor deve regerar a lista antes de atacar em lote, e começar por
`rejectWorkflowRun`, que é ação de usuário com efeito invisível.

#### UI-STATE-01 — AINDA_VALIDO

**Evidência hoje:** recontado hoje com varredura em `src/components/**/*.tsx`: **89 componentes usam
`useQuery`** (eram 83). Desses, **83 não mencionam `isError`/`isLoadingError`** e **70 não leem erro
nenhum** da query (sem `isError` e sem `error` desestruturado do `useQuery`) — ou seja, o número de hoje é
**70 de 89 sem estado de erro**, pior que os 59 de 83 do achado. Sem loading: **14**. Sem estado vazio:
**18** (heurística de regex; use como ordem de grandeza).
Os 3 casos de alto impacto citados estão intactos e sem nenhum `isError`:

- `src/components/super-cerebro/KnowledgeAreasTab.tsx:39` — `const { data: stats, isLoading, refetch,
isFetching } = useQuery({…})` (mesma linha do achado).
- `src/components/security/AuditLogSection.tsx:10` — `const { data: logsRaw = [], isLoading } =
useQuery({…})` (mesma linha do achado).
- `src/components/admin/AuditTrailPanel.tsx:71` — `} = useQuery({ queryKey: ['audit-trail', actionFilter],
… refetchInterval: 60_000 })`, sem `isError` em nenhum ponto do arquivo (o achado não dava linha).
  **O que mudou desde 24/11:** nada nos três arquivos citados. Entraram ~6 componentes novos com `useQuery`,
  todos sem estado de erro — o número piorou por crescimento, não por regressão.
  **Severidade hoje:** mantém (Alta); o volume subiu de 59 para ≥70.
  **Resíduo:** o fix inteiro, com o número atualizado (70/89, não 59/83). O `queryClient` global
  (`src/App.tsx:169-180`) tem `onError` com toast **só para mutations** (`:181-184`) — queries não têm
  fallback global, então não há atalho: cada tela precisa do seu estado.

#### UI-LOAD-01 — AINDA_VALIDO

**Evidência hoje:** a lacuna que o achado deixou como "NÃO VERIFICADO" está localizada. Rota
`/help/:slug` (`src/App.tsx:264`) → `src/pages/PublicHelpCenterPage.tsx`.
`:17` — `const { data: hc, isLoading } = useQuery({ queryKey: ["public_hc", slug], queryFn: () => slug ?
getHelpCenterBySlug(slug) : … })` — **`isError` nunca é destruturado**, em nenhum dos 4 `useQuery` do
arquivo (`:17`, `:60`, `:61`, `:115`).
`:23` — `if (isLoading) return <div …>Carregando...</div>;`
`:24` — `if (!hc) return <div …>Help Center não encontrado.</div>;`
`src/services/knowledgeManagementService.ts:21` — `if (error) throw error;` → a falha de rede chega ao
react-query como rejeição.
**Correção de forma (importante para o conserto):** com `retry: (failureCount) => failureCount < 2`
(`src/App.tsx:174-178`), são 3 tentativas e depois `isLoading` vira false com `data` undefined — então a
tela **não fica em "Carregando..." para sempre**; ela cai em `:24` e mostra **"Help Center não
encontrado."**, que é mensagem errada para uma falha de conexão e também não tem botão de tentar de novo.
O "para sempre" observado em navegador foi, com alta probabilidade, a janela das 3 tentativas com backoff
(`ERR_TUNNEL_CONNECTION_FAILED` é lento por tentativa). Confirmar o tempo exato exige navegador com rede
bloqueada: **não verificável estaticamente**.
**O que mudou desde 24/11:** nada mudou em `src/pages/PublicHelpCenterPage.tsx` nem em
`src/services/knowledgeManagementService.ts:14-23`.
**Severidade hoje:** mantém (Média). O defeito é real e é página pública, mas o sintoma a consertar é
"mensagem de erro errada + sem retry", não "loading infinito".
**Resíduo:** a etapa 216 pode ser escrita com arquivo:linha agora (`PublicHelpCenterPage.tsx:17,23,24`),
e deve tratar os 4 `useQuery`, não só o primeiro.

#### HK-OPT-01 — AINDA_VALIDO

**Evidência hoje:** `src/stores/agentBuilderStore.ts:308-317` (`deleteAgent`):
`:311-314` — `await supabaseExternal.from('agents').update({ status: 'archived' as const }).eq('id', id);`
— **o erro não é nem capturado**; `:315` — `set((s) => ({ savedAgents: s.savedAgents.filter((a) => a.id
!== id) }));` remove da lista de qualquer jeito; `:316` — `audit.agentDeleted(…)` registra a exclusão
mesmo quando o banco negou.
**O que mudou desde 24/11:** nada mudou neste arquivo. Linhas praticamente idênticas (`:311-316` do achado
→ `:311-316` hoje).
**Severidade hoje:** mantém (Alta). Nuance: não é "otimista" no sentido estrito (há `await`), é
erro-ignorado — o efeito descrito no achado (desaparece da tela, continua no banco) é o mesmo, e a trilha
de auditoria também mente.
**Resíduo:** além do rollback, o `audit.agentDeleted` em `:316` precisa ficar dentro do caminho de sucesso.

#### HK-VER-01 — AINDA_VALIDO

**Evidência hoje:** `src/stores/agentBuilderStore.ts:181` — `row.version = (agent.version || 1) + 1;`
(valor **local**), apesar de `current` já estar em mãos desde `:158-162`
(`const { data: current } = await supabaseExternal.from('agents').select('*')…`).
`:165-171` — o conflito é resolvido por `window.confirm(...)`, e com `overwrite` o código segue para `:181`
e grava `agent.version + 1`, que pode ser **menor** que `current.version`.
**O que mudou desde 24/11:** nada mudou neste arquivo. Linhas idênticas às do achado.
**Severidade hoje:** mantém (Alta).
**Resíduo:** o fix inteiro (`current.version + 1`). Nenhum teste cobre o caminho de conflito.

#### HK-SAVE-01 — AINDA_VALIDO

**Evidência hoje:** `src/stores/agentBuilderStore.ts:60` — `let autoSaveTimer: number | undefined;`
(módulo, um único timer global). `:99-105` —
`if (autoSaveTimer) clearTimeout(autoSaveTimer); autoSaveTimer = window.setTimeout(() => { const state =
get(); if (state.isDirty && state.agent.id) { state.saveAgent(); } }, 5000);` — o `get()` roda **no
disparo**, não no agendamento, e nada compara o `agent.id` do agendamento com o do disparo.
**O que mudou desde 24/11:** nada mudou neste arquivo. Linhas idênticas (`:60`, `:99-105`).
**Severidade hoje:** mantém (Alta).
**Resíduo:** o fix inteiro. Note que `resetAgent` (`:108`) e `loadAgent` (`:110`) **não** limpam
`autoSaveTimer` — trocar de agente não cancela o timer pendente, que é exatamente o gatilho do defeito.

#### HK-LOOP-01 — AINDA_VALIDO

**Evidência hoje:** as três pernas do ciclo estão no lugar:

- `src/components/workflows/WorkflowCanvasTab.tsx:50` — `watchValue: { nodes: canvasNodes, edges:
canvasEdges, name: canvasName },` — objeto literal novo a cada render.
- `src/hooks/useWorkflowAutosave.ts:63` — `}, [watchValue, enabled]);` (com
  `// eslint-disable-next-line react-hooks/exhaustive-deps` em `:62`), `delay` de 3000 vindo de
  `WorkflowCanvasTab.tsx:52`.
- `src/hooks/use-workflow-persistence.ts:121-123` — `toast.success('Canvas salvo!'); setSaving(false);
await fetchWorkflows();` e `fetchWorkflows` faz `setWorkflows(...)` em `:56` → novo render → novo
  `watchValue` → efeito reagenda. Ciclo fechado.
  **O que mudou desde 24/11:** nada mudou nos três arquivos.
  **Severidade hoje:** mantém (Alta).
  **Resíduo:** o fix inteiro. O mesmo `handleSave` é usado pelo autosave e pelo atalho de teclado
  (`WorkflowCanvasTab.tsx:47`), então cada gravação automática também dispara o toast de sucesso —
  memoizar o `watchValue` sozinho não tira o toast repetido.

#### ORA-RETRY-01 — AINDA_VALIDO

**Evidência hoje:** `src/stores/oracleStore.ts:277-286`:
`// Auto-retry once for network errors or transient 500s` → `if (msg.includes('fetch') ||
msg.includes('network') || msg.includes('502') || msg.includes('503')) { toast.info('…Tentando novamente em
3 segundos…'); setTimeout(() => get().submitQuery(), 3000); }` — **não existe contador**, nenhum estado de
tentativa no store, nenhum backoff. O comentário diz "once" e o código não implementa "once": cada falha
reagenda, e `submitQuery` volta a cair no mesmo `catch`.
**O que mudou desde 24/11:** nada mudou neste arquivo.
**Severidade hoje:** mantém (Alta). O comentário "Auto-retry once" é justamente o caso de "comentário não
prova correção".
**Resíduo:** o fix inteiro (contador + backoff). Casar erro por `msg.includes('fetch')` também pega
mensagens de negócio que contenham a palavra — vale corrigir no mesmo passo.

#### ORA-SSE-01 — AINDA_VALIDO

**Evidência hoje:** `src/stores/oracleStore.ts:210-215`:
`const chunk = decoder.decode(value); const lines = chunk.split('\n'); for (const line of lines) { if
(line.startsWith('data: ')) { const { type, data } = JSON.parse(line.slice(6)); …` — nenhum buffer entre
iterações do `while` (`:206-265`), `decode` sem `{ stream: true }` e `JSON.parse` sem `try`: uma linha
`data:` partida entre dois chunks lança e cai no `catch` de `:266`, que encerra a consulta inteira.
A implementação correta citada pelo achado continua no repositório, agora em
`src/hooks/useStreamingResponse.ts:165-167` (era `:167`): `buffer += decoder.decode(value, { stream: true
}); const lines = buffer.split('\n'); buffer = lines.pop() || '';`.
**O que mudou desde 24/11:** nada em `oracleStore.ts`; o arquivo de referência mudou de linha por causa
de 3c3acdb (#160) — o padrão correto segue lá.
**Severidade hoje:** mantém (Média). Agravante: um `JSON.parse` que falha aqui também dispara o
auto-retry infinito do ORA-RETRY-01 se a mensagem contiver "fetch"/"network".
**Resíduo:** o fix inteiro. Corrigir ORA-SSE-01 e ORA-RETRY-01 na mesma etapa: são o mesmo `catch`.

#### STR-ERR-01 — AINDA_VALIDO

**Evidência hoje:** o bloco **mudou de linha**, não de lógica. Hoje em
`src/hooks/useStreamingResponse.ts:248-259` (o achado citava `:265-277`):
`:248` — `} catch (parseErr) {`
`:249-254` — `if (parseErr instanceof Error && parseErr.message !== raw) { if
(parseErr.message.startsWith('All streaming providers failed') ||
parseErr.message.includes('Stream error')) { throw parseErr; } }` — só duas mensagens são repropagadas.
`:255-259` — `// Non-JSON SSE line, treat as raw text token` → `fullText += raw; tokenCount++;
setState(prev => ({ …, text: fullText, … })); options?.onToken?.(raw);` — qualquer outro erro do backend
entra no texto da resposta do agente.
**O que mudou desde 24/11:** `3c3acdb` (#160, 26/11, "expoe atributos GenAI/OpenTelemetry e o protocolo
AG-UI na tela") mexeu no arquivo (+25/-21) e deslocou o bloco ~17 linhas para cima; `git show 3c3acdb --
src/hooks/useStreamingResponse.ts` mostra que ele só trocou os tipos do protocolo (13 → 16, importados de
`src/lib/ag-ui`). O `catch` não foi tocado.
**Severidade hoje:** mantém (Média).
**Resíduo:** atualizar a linha na etapa 223 (`:248-259`, não `:265-277`) antes de executar — senão o
executor patcheia o lugar errado.

#### HK-GUARD-01 — CORRIGIDO

**Evidência hoje:** o arquivo cresceu para 73 linhas e os dois `fail open` não existem mais:
`:17-20` declara o terceiro estado `{ status: 'unavailable'; error: string }` no `GuardrailVerdict`;
`:42-52` (dentro de `executar`) limpa `lastCheck`, registra
`logger.error('Guardrail indisponível — não foi possível avaliar', { error, agent_id, mode, trecho })`
e devolve `{ status: 'unavailable' }` em vez de `true`; `:1-2` importa `logger` de `@/lib/logger` — o
"sem log" do achado original não existe.

**Consumidor único mapeado (resíduo do achado original):**
`src/components/agent-builder/modules/GuardrailsModule.tsx:51` consome o hook e `:108` trata
`unavailable` (zera o resultado e mostra `toast.error`), então queda do serviço não é mais
exibida como "Aprovado pelo ML".

**O que mudou desde 24/11:** fix completo (hook + UI + log), com `src/test/use-guardrails.test.ts`.

**Severidade hoje:** fechado.

**Resíduo:** nenhum neste achado.

#### HK-CACHE-01 — AINDA_VALIDO

**Evidência hoje:** `grep -n "queryClient|invalidateQueries|useQueryClient" src/stores/agentBuilderStore.ts`
→ **nenhuma ocorrência** no arquivo de 578 linhas. Os três pontos de escrita citados continuam cegos ao
cache: `:183-186` (`update` em `agents`), `:208-212` (`insert` em `agents`) e `:273-293` (`insert` em
`agent_versions`). Em `src/components/agent-builder/AgentBuilderLayout.tsx` o único vínculo é
`:59` (`saveAgent,` desestruturado do store) e `:151` (`onClick={() => saveAgent()}`) — nenhum
`invalidateQueries`.
**O que mudou desde 24/11:** nada mudou nos dois arquivos.
**Severidade hoje:** mantém (Média).
**Resíduo:** o fix inteiro. Chaves a invalidar: `['agents']`, `['agent', id]`, `['agent-versions',
agentId]`. Como o store é Zustand (fora do React), o `queryClient` precisa ser injetado ou importado de um
módulo singleton — o conserto não é um one-liner.

#### HK-UPSERT-01 — MUDOU_DE_FORMA

**Evidência hoje:** o código citado está idêntico — `src/stores/agentBuilderStore.ts:248-268`:
`.from('tool_policies').upsert({ agent_id: agentId, tool_integration_id: null, … }, { onConflict:
'agent_id,tool_integration_id' }).then(() => {}, () => {})` (`:253` o `null`, `:263` o `onConflict`,
`:265-268` os dois handlers vazios que engolem qualquer erro).
**Mas o mecanismo do achado não se sustenta, por dois motivos:**

1. **Não existe constraint única em `(agent_id, tool_integration_id)`.** Nas 329 migrations só há índices
   simples: `supabase/migrations/20260418164725_…sql:19-20`
   (`CREATE INDEX … ON public.tool_policies(agent_id)` e `… (tool_integration_id)`), nenhum UNIQUE.
   E `supabase/migrations/20261126234500_objetos_raiz_tipos_e_colunas.sql:2721` (migration **nova**, de
   26/11, depois da auditoria) adiciona `id UUID … PRIMARY KEY` — PK só na coluna `id`. Sem constraint
   casando, o Postgres responde **42P10** ("no unique or exclusion constraint matching the ON CONFLICT
   specification") e **nada é gravado**; o `.then(()=>{}, ()=>{})` de `:265-268` esconde isso. Ou seja: o
   sintoma de hoje é "a política de ferramenta nunca é salva, em silêncio", não "cria linha duplicada".
2. **As referências secundárias do achado estão erradas.** `src/hooks/useSlackConfig.ts` tem **um único**
   `onConflict` em todo o arquivo, e é justamente o caso que o achado chamou de correto (`:389`,
   `{ onConflict: "workspace_id" }`). Os três upserts citados como defeituosos — `:109` (`.upsert(payload)`
   em `slack_channel_routes`), `:240` e `:309` (`.upsert({ ...input, workspace_id: workspaceId })`) — **não
   passam `onConflict` nenhum** e não têm `tool_integration_id: null`. O padrão descrito no achado não
   existe nesse arquivo.
   **O que mudou desde 24/11:** `agentBuilderStore.ts` não mudou; `useSlackConfig.ts` não mudou desde 13/11
   (f618216, #87 — anterior à auditoria). O que entrou foi a migration de 26/11 acima, que fixou a PK em `id`
   e, com isso, tornou o `onConflict` composto inviável de forma documentada.
   **Severidade hoje:** mantém Média, mas o impacto troca de natureza: de "duplicata no banco" para "gravação
   silenciosamente perdida". Perde a parte Slack (cai de 4 locais para 1).
   **Resíduo:** a etapa 119-122 precisa ser reescrita: o conserto não é tratar NULL em `ON CONFLICT`, é
   (a) decidir a chave real de `tool_policies` e criar a constraint única, ou abandonar o upsert em favor de
   delete+insert por `agent_id`, e (b) parar de engolir o erro em `:265-268`. **NÃO VERIFICÁVEL** por aqui: o
   schema que está de fato aplicado em `qdlnzopxrlsoljcrcmzv` — não há MCP apontando para o projeto oficial
   nesta sessão (os 4 Supabase disponíveis são outros projetos) e `ESTADO-ATUAL.md` §3 registra drift real
   entre migration e banco. A leitura acima é das migrations, não do banco.

#### SRV-RACE-01 — AINDA_VALIDO

**Evidência hoje:** `src/contexts/AuthContext.tsx` — as linhas andaram, o defeito não.
`:37-43` (`onAuthStateChange`): `setSession(session); setUser(…); setLoading(false);` em `:38-40` e só
**depois** `syncExternalAuth();` em `:42`, **sem `await`** (o callback nem é async). Ou seja, `setLoading
(false)` roda antes de o token chegar ao client externo — era `:36` antes do `syncExternalAuth` em `:38`,
hoje é `:40` antes do `:42`.
`:45-53` (`getSession`): `syncExternalAuth();` em `:51` também **sem `await`**, seguido de `setLoading
(false)` em `:52` — o `setLoading` não espera a promessa.
`src/integrations/supabase/externalClient.ts:43-44` — `persistSession: false, autoRefreshToken: false`
(confirmado), e `syncExternalAuth` (`:53-65`) é `async` e faz dois awaits (`getSession` em `:55`,
`setSession` em `:57`) — então a janela sem credencial é real.
**O que mudou desde 24/11:** três commits de 2FA/segurança mexeram no arquivo — `10a72df` (#258),
`9af8878` (#220), `18aacbd` (#201) — e deslocaram o bloco (`:36/:38/:47` → `:40/:42/:51`). Nenhum deles
adicionou `await` no `syncExternalAuth`.
**Severidade hoje:** mantém (Alta).
**Resíduo:** atualizar as linhas nas etapas 066-067 (`:40`, `:42`, `:51`, não `:36`, `:38`, `:47`) antes
de executar. O ADR-006 continua valendo: `externalClient` faz todos os `from()`/RPC, então a janela afeta
toda a aplicação, não uma tela.

---

#### Resumo

| Achado       | Veredito                                                       |
| ------------ | -------------------------------------------------------------- |
| WF-LOSS-01   | AINDA_VALIDO                                                   |
| SRV-ERR-01   | AINDA_VALIDO                                                   |
| UI-STATE-01  | AINDA_VALIDO (pior: 70/89, era 59/83)                          |
| UI-LOAD-01   | AINDA_VALIDO (localizado: `PublicHelpCenterPage.tsx:17,23,24`) |
| HK-OPT-01    | AINDA_VALIDO                                                   |
| HK-VER-01    | AINDA_VALIDO                                                   |
| HK-SAVE-01   | AINDA_VALIDO                                                   |
| HK-LOOP-01   | AINDA_VALIDO                                                   |
| ORA-RETRY-01 | AINDA_VALIDO                                                   |
| ORA-SSE-01   | AINDA_VALIDO                                                   |
| STR-ERR-01   | AINDA_VALIDO (linha nova: `:248-259`)                          |
| HK-GUARD-01  | AINDA_VALIDO                                                   |
| HK-CACHE-01  | AINDA_VALIDO                                                   |
| HK-UPSERT-01 | **MUDOU_DE_FORMA** (conserto proposto não serve)               |
| SRV-RACE-01  | AINDA_VALIDO (linhas novas: `:40,:42,:51`)                     |

**Zero corrigidos.** As 115 PRs desde 24/11 não tocaram nenhum dos defeitos deste grupo. Os 3 arquivos que
mudaram (`useStreamingResponse.ts`, `AuthContext.tsx`, e a migration de `tool_policies`) mudaram em volta
do defeito, sem corrigi-lo — em dois casos só deslocando a linha, no terceiro reforçando que a chave do
`ON CONFLICT` não existe.

**Linhas que o plano de correção precisa atualizar antes de executar:** STR-ERR-01 (`:265-277` →
`:248-259`), SRV-RACE-01 (`:36,:38,:47` → `:40,:42,:51`), UI-STATE-01 (número 59/83 → 70/89),
UI-LOAD-01 (arquivo/linha agora conhecidos), HK-UPSERT-01 (etapa inteira a reescrever).

### 5.5 Grupo 5 — Services, 2FA, arquitetura e documentação

#### HK-RACE-01 — PARCIAL

**Evidência hoje:** `src/hooks/use2FA.ts:52-55` e `:65-67` — o guard de cancelamento existe:

```ts
let active = true;
(async () => {
  const { data } = await supabase.rpc('get_my_2fa_status');
  if (!active) return;
```

e o cleanup `return () => { active = false; }` em `:65-67`. **O que ficou:** `:54` continua descartando o
`error` (`const { data } = await ...`, sem `error`) — falha de RPC fica silenciosa e o hook reporta
`enabled: false` como se fosse resposta válida. A parte de `Math.random()` citada no mesmo achado caiu (ver SEC-11).
**O que mudou desde 24/11:** `70dccb4` (PR #157, 26/11, "2FA passa a ler status pela RPC e usa CSPRNG nos
codigos") introduziu o guard `active` e a leitura via RPC; `18aacbd` (PR #201, 27/11) moveu a gravação para RPC.
**Severidade hoje:** cai para Baixa (a troca rápida de usuário não vaza mais estado; sobra erro engolido)
**Resíduo:** tratar o `error` de `supabase.rpc('get_my_2fa_status')` em `:54` (hoje nem loga). Não há teste
de regressão para o cancelamento: `src/test/use2fa.test.ts` cobre RPC, enable/disable e `generateBackupCodes`
(`:143-148`), nada sobre troca de usuário no meio do fetch.

#### SEC-11 — CORRIGIDO

**Evidência hoje:** `src/hooks/use2FA.ts:32-41` — `Math.random()` foi substituído por CSPRNG com comprimento fixo:

```ts
const bytes = new Uint8Array(count * 8);
crypto.getRandomValues(bytes);
```

sobre `BACKUP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'` (`:14`, 31 chars, sem 0/O/1/I/L), 8 caracteres
exatos por código. A gravação não usa mais `supabase as unknown as {…}`: `:99-103` chama
`supabase.rpc('enable_my_2fa', { _secret, _token, _backup_codes })`, e o comentário `:93-94` registra que
INSERT/UPDATE de `(secret, backup_codes)` foi revogado para `authenticated` — a RPC revalida o TOTP no banco.
Teste de regressão existe: `src/test/use2fa.test.ts:143-148` (CSPRNG, alfabeto, 8 códigos únicos) e `:123-125`.
**O que mudou desde 24/11:** `70dccb4` (PR #157, 26/11) trocou `Math.random` por `crypto.getRandomValues` e
criou `generateBackupCodes`; `18aacbd` (PR #201, 27/11) tirou o `from()` com cast e pôs a ativação na RPC
`enable_my_2fa`; `cf0151d` (PR #259, 29/11) corrigiu o HMAC do TOTP. Os três pontos do achado (não-CSPRNG,
comprimento variável, estado derivável) caíram.
**Severidade hoje:** não se aplica mais
**Resíduo:** dois detalhes menores, nenhum é o defeito do achado. (1) `bytes[i] % 31` em `:38` tem viés de
módulo (256 mod 31 = 8 → 8 dos 31 símbolos são 9/256 em vez de 8/256); entropia efetiva ~39,5 bits, não
compromete o uso. (2) `use2FA.ts` continua chamando `.rpc()` pelo client de **auth** (`:54,99,122`) —
isso é ADR-01, não SEC-11.

#### ADR-01 — AINDA_VALIDO

**Evidência hoje:** piorou. Medido agora em `src/services/` (mesmo escopo do inventário):
**242 chamadas `supabase.from()`/`supabase.rpc()` diretas em 39 arquivos** (auditoria: 220 em 34).
Em `src/` inteiro são 362 ocorrências em 86 arquivos. Os casos nomeados no achado estão todos intactos:

- `src/services/riskService.ts:1` (`import { supabase } from "@/integrations/supabase/client"`), `:87,114,131,141,146`
- `src/services/vendorRiskService.ts:84,126,153,166,203` · `src/services/sbomService.ts:95,146,151,156`
- `src/services/secretsRotationService.ts:103,112,132,142,170` · `src/services/pentestService.ts:72,89,115,136,145`
- `src/services/knowledgeManagementService.ts`: **36 ocorrências** (era 28) — `:1` importa o client de auth,
  chamadas em `:5-6,15-16,35,41,52,86,149,204,357,358,…`
- O caso irônico segue: `src/services/workspaceContextService.ts:14` importa o client de auth e faz
  `supabase\n.from('workspaces')` em `:24-27` e `:68-71`, exatamente o padrão que o docstring `:5-7` diz ter vindo centralizar.
- O guard continua sem cobrir a regra principal: `src/test/architecture-dual-client.test.ts:45,55,63,76` —
  4 testes (`fromTable`, `rpcCall`, `isUserLockedOut`, `syncExternalAuth`) e **zero** asserção contra `supabase.from(`.
- `docs/adr/006-dual-client-architecture.md:3-4` ainda com status `Proposed`.
  A correção de escopo SRV-ADR-01 continua válida: `src/lib/supabaseExtended.ts` ancora `fromTable`/`rpcCall`
  no client externo, então só as chamadas diretas contam.
  **O que mudou desde 24/11:** nada nesses arquivos (`git log --since=2026-11-24` em
  `workspaceContextService.ts`, `architecture-dual-client.test.ts` e `docs/adr/006-*.md` → vazio). As 115 PRs do
  período adicionaram services novos no padrão errado (`postmortemService.ts` 14, `irPlaybookService.ts` 11,
  `incidentService.ts` 10, `changeManagementService.ts` 9, `gameDayService.ts` 9).
  **Severidade hoje:** mantém Alta (o volume cresceu ~10% e o guard não fechou)
  **Resíduo:** tudo. Sem asserção de CI contra `supabase.from(`/`supabase.rpc(`, cada PR nova soma violação —
  foi o que aconteceu nestes 7 dias.

#### SRV-DEAD-01 — CORRIGIDO

**Evidência hoje:** `agent_configs` não aparece mais em `src/services/agentCardService.ts` (grep → 0). As 4
funções de storage passaram para a tabela `agents`, campo `config` (JSONB), via o client **externo**:
`:14` `import { fromTable } from '@/lib/supabaseExtended'`; `:264` e `:275` (`saveAgentCard`, merge em
`config.agent_card`), `:292` (`getAgentCard`), `:315`, `:334` (`listAgentCards`).
A coluna existe de verdade: `supabase/migrations/20260401000003_fix_stub_schemas.sql:24`
(`ADD COLUMN IF NOT EXISTS config JSONB DEFAULT '{}'`) sobre `public.agents`
(`20260330000001_schema_baseline.sql:16`). O consumidor `src/components/agents/A2ARegistry.tsx:2,11` continua
chamando `listAgentCards` e agora bate em tabela existente.
**O que mudou desde 24/11:** `4631eb4` (PR #199, 27/11, "fix(a2a): agent card lê a tabela agents, não a
inexistente agent_configs"). O comentário `:273-275` assume o erro: "a tabela que este serviço tentava usar
nunca existiu".
**Severidade hoje:** não se aplica mais
**Resíduo:** a **causa raiz não foi tocada**. `docs/adr/004-dynamic-table-access.md:8` segue autorizando
`Use (supabase as any).from('table') cast for tables planned but not yet created`, `:12` e `:27` seguem
listando `agent_configs` como tabela planejada de `agentCardService` (agora falso) e `:19` ainda tem como
meta "create all planned tables" — a porta que produziu o achado continua aberta para
`workflow_handoffs`, `workflow_executions`, `workflow_checkpoints` (ver SRV-TYPE-01).

#### SRV-TYPE-01 — AINDA_VALIDO

**Evidência hoje:** piorou: **21 tabelas usadas pelo código e ausentes de
`src/integrations/supabase/types.ts`** (auditoria: 14). Medido cruzando os nomes literais de
`.from('x')`/`fromTable('x')` em `src/` (212 tabelas distintas) com as 427 declarações de `types.ts`
(hoje 15.678 linhas; auditoria: 15.459 linhas / 377 declarações):
`automation_templates, batch_jobs, connector_instances, connector_registry, credential_audit_logs,
credential_vault, data_breach_log, data_processing_register, data_retention_policies,
data_subject_requests, dead_letter_queue, execution_history, finetune_jobs, hf_config,
installed_templates, lgpd_settings, personal_data_inventory, prompt_ab_tests, workflow_checkpoints,
workflow_executions, workflow_handoffs`.
As três últimas são exatamente as "tabelas planejadas" que `docs/adr/004-dynamic-table-access.md:12`
autoriza — mesma causa raiz de SRV-DEAD-01.
**O que mudou desde 24/11:** `types.ts` cresceu (+219 linhas, +50 declarações), mas o conjunto de tabelas sem
tipo cresceu mais — as telas novas das 115 PRs (cofre de credenciais, LGPD, DLQ, conectores) usam tabelas
fora do `types.ts`.
**Severidade hoje:** mantém Média
**Resíduo:** tudo, e com superfície maior: 7 tabelas novas sem tipo. `credential_vault` e
`credential_audit_logs` merecem prioridade — entraram com a PR #260 (cofre de credenciais) e são dado
sensível sem validação de tipo.

#### PERF-03 — AINDA_VALIDO

**Evidência hoje:** o defeito agregado acontece e piorou: em `src/services/` há **181 cadeias de `select`
sem `.limit()`/`.single()`/`head:true`** e **261 `select('*')`** (auditoria: 120 e 162).
**Correção importante na evidência do achado:** `src/services/monitoringService.ts` está **sem alteração
desde 13/11** (`f618216`) e, de duas das quatro tabelas citadas, a leitura original estava errada —
`agent_traces` **tem** limite (`:17-21`, `.limit(limit)`, default 50) e `alerts` também (`:84-88`), assim como
`sessions` (`:36-40`) e `getRecentTraceEvents` (`:170-174`). Os casos reais sem limite no arquivo são:

- `:51-55` `session_traces` → `.select('*').eq('session_id', …).order(…)`, sem limite
- `:65-69` `trace_events` → `.select('*').eq('session_trace_id', …).order(…)`, sem limite
- `:150` `fromTable('usage_records').select('cost_usd').gte('created_at', dayAgo)` — janela de 24 h, sem limite
  **O que mudou desde 24/11:** nada em `monitoringService.ts`. O total subiu porque os services novos
  (`postmortemService`, `irPlaybookService`, `changeManagementService`, `assetInventoryService`,
  `costAnomalyService`, `budgetService`, `restorePresetsService`…) entraram no mesmo padrão.
  **Severidade hoje:** mantém Alta no agregado; o exemplo-vitrine cai para Média (2 queries em vez de 4,
  e ambas filtradas por chave estrangeira, o que limita o volume por trace/sessão)
  **Resíduo:** a etapa de correção precisa reescrever o alvo: não é "pôr limite nas 6 linhas de
  `monitoringService`", é `session_traces:52`, `trace_events:66`, `usage_records:150` + as 181 cadeias da
  camada. Sem gate de CI contra `select('*')` sem limite, a contagem volta a subir.

#### DOC-01 — PARCIAL

**O que caiu (1 de 10 linhas da tabela):**

- `supabase/deployment-manifest.json` × deploy: **corrigido** por `e9d6777` (PR #264, 29/11). O script agora lê
  o `verify_jwt` de cada edge no manifesto: `scripts/deploy-edge-functions.sh:23-32`
  (`JWT_FLAG="--no-verify-jwt"` só como default; `process.exit(e && e.verify_jwt === true ? 0 : 1)`), e o
  comentário `:23-25` registra que "antes o script passava --no-verify-jwt para TODAS". O manifesto hoje diz
  `verify_jwt_true: 79` (`:12`), não 80.

**O que ficou (9 de 10, nenhum arquivo tocado):**

- `AGENTS.md:66` ainda afirma repo **"privado"**; medido agora: `gh api repos/adm01-debug/Fator_X_V2` →
  `{"private":false,"visibility":"public"}`. A PR #282 (`2b71a4d`, 30/11) **mexeu no `AGENTS.md`** — e não
  tocou nessa linha (`git show 2b71a4d -- AGENTS.md | grep privado` → vazio).
- `docs/agentes/deploy.md:6-16` segue dizendo que a Vercel é o caminho oficial, projeto `fator-x-v2` no time
  `juca1`. **`docs/agentes/` não tem um único commit desde 24/11** (`git log --since=2026-11-24 -- docs/agentes/`
  → vazio): a PR #282 alterou só o `AGENTS.md`, não reescreveu `docs/agentes/`.
- `ESTADO-ATUAL.md` **sem alteração desde 13/11** (`f618216`); as 4 linhas desmentidas continuam no texto:
  `:142-144` (§4.2, `user_roles` com RLS desligado + `anon` com CRUD), `:148-150` (§4.3, "176 das 215 tabelas
  sem RLS, todas legíveis por `anon`"), §3 `:59-115` (drift de migrations), `:171` (§4.6, triggers para
  `fqdohnmgmtaycfwsioik`). `:372` ainda propõe como ação B "ligar RLS nas 176 tabelas".
- `e2e/security.spec.ts:4-36`: os 5 testes seguem validando `meta[http-equiv="X-Frame-Options"]` (`:15`),
  `meta[http-equiv="Permissions-Policy"]` (`:31`) e `meta[http-equiv="Content-Security-Policy"]` (`:6`) —
  cabeçalhos que o navegador ignora via `<meta>`; `index.html:8-12` continua entregando-os só por meta.
- `supabase/functions/bitrix24-webhook/index.ts:30-31` ainda diz "Mismatched tokens are logged with
  signature_valid=false but still recorded for forensics", enquanto `:284` devolve `status: 401`.
- `docs/adr/004-dynamic-table-access.md:8,12,27` ainda autoriza service contra tabela inexistente e ainda
  lista `agent_configs` para `agentCardService` — agora duplamente errado, porque SRV-DEAD-01 foi corrigido
  e o service usa `agents.config`.
  **O que mudou desde 24/11:** só a linha do `verify_jwt` (PR #264). Nenhum dos documentos citados foi
  atualizado; o `ESTADO-ATUAL.md` e o `docs/agentes/` seguem no estado de 13/11 e 08/11.
  **Severidade hoje:** mantém Alta — e o risco se confirmou dentro da janela: o enunciado desta própria
  revalidação parte da premissa de que "a PR #282 reescreveu `docs/agentes/`", o que não aconteceu.
  **Resíduo:** 9 das 10 linhas. A de `ESTADO-ATUAL.md` §4.2/§4.3 é a mais caustosa: manda o próximo agente
  "ligar RLS em 176 tabelas" (`:372`) que o drift check de 21/11 já mediu como `221/221`.
  **Não verificável estaticamente:** a linha de `deploy.md` sobre o time `juca1` ter 0 projetos na Vercel —
  exige o MCP da Vercel, que não consultei; o que verifiquei é que o texto do documento não mudou.

### 5.6 Grupo 6 — `exec_sql` e integrações

HEAD: 7037687 · data da revalidação: 2026-12-01 · somente leitura

#### SEC-EXEC-01 — NAO_VERIFICAVEL

**Evidência hoje:** `supabase/migrations/20260905140000_security_hotfix_validation.sql:22-27` — a revogação continua condicional e idêntica: `IF to_regprocedure('public.exec_sql(text)') IS NOT NULL THEN` (`:23`) → `REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM PUBLIC, anon, authenticated;` (`:24`) + `GRANT ... TO service_role;` (`:25`). `grep -rln exec_sql supabase/migrations/` devolve **só esse arquivo** — nenhuma migration nova mexe nos grants de `exec_sql`.
**O que mudou desde 24/11:** nada neste arquivo (últimos commits: `b571324` 21/11 e `f618216` 13/11, ambos anteriores à auditoria).
**Severidade hoje:** mantém (Crítica, hipótese). Não há MCP apontando para `qdlnzopxrlsoljcrcmzv` nesta sessão — os MCPs Supabase disponíveis são de outros projetos (`pgxfvjmuubtbowutlide`, `doufsxqlfjyuvxuezpln`, `tnnnlkbymytvtqngbbqh`) e o MCP `rls-schema-explorer:supabase` falhou na conexão (ERR_PROXY_TUNNEL). Logo, impossível ler grants de produção.
**Resíduo:** a consulta que resolve, rodada em `qdlnzopxrlsoljcrcmzv`:

```sql
SELECT to_regprocedure('public.exec_sql(text)') IS NOT NULL AS existe,
       has_function_privilege('anon','public.exec_sql(text)','EXECUTE') AS anon_exec,
       has_function_privilege('authenticated','public.exec_sql(text)','EXECUTE') AS auth_exec;
```

Verificado estaticamente: a correção escrita cobre o caso, mas só roda se a função existir **no momento em que a migration foi aplicada** — função recriada manualmente depois disso volta a ter os grants default (e `PUBLIC` tem EXECUTE por default em função nova). Continua sendo a primeira ação do executor.

---

#### INT-01 — AINDA_VALIDO

**Evidência hoje:** as duas policies cegas seguem vivas e **nunca foram derrubadas**:

- `supabase/migrations/20260405220001_automation_services.sql:118` → `CREATE POLICY "webhook_events_all" ON public.webhook_events FOR ALL USING (auth.uid() IS NOT NULL);`
- `supabase/migrations/20260405220001_automation_services.sql:86` → `CREATE POLICY "webhooks_all" ON public.webhook_endpoints FOR ALL USING (auth.uid() IS NOT NULL);` com `:63` → `secret TEXT NOT NULL` (segredo HMAC em texto claro).

`grep -rn "webhooks_all\|webhook_events_all" supabase/migrations/` → **só** essas 2 linhas; `grep "DROP POLICY" ... | grep webhook` só acha drops de policies antigas de service_role (`20260722103557_...sql:2,7`). As migrations novas de 24–29/11 (`ls supabase/migrations/ | tail -40`) **não tocam** nessas tabelas: só `20261126220000`, `20261126234500`, `20261127000000`, `20261129012000` e `20261201000000` mencionam "webhook", nenhuma com policy.

Existe `20261121120000_finish_partial_work_entidades.sql:221-244` criando policies `webhook_endpoints_member_*`/`webhook_events_member_*` escopadas por workspace — **mas é anterior à auditoria (21/11) e não derruba as policies cegas**. Policies permissivas no Postgres são OR: `webhook_events_all` (FOR ALL, sem `TO`, portanto também `authenticated`) continua liberando SELECT/INSERT/UPDATE/DELETE para qualquer logado. Adicionar policy restritiva ao lado não fecha nada.

O resto da cadeia está intacto:

- `supabase/functions/webhook-receiver/index.ts:74-76` — `const headers: Record<string,string> = {}; req.headers.forEach((v,k) => { headers[k] = v; });` sem allowlist nem redação;
- grava em `:198` (`supabase.from('webhook_events').insert({...})`) e também no caminho de rejeição `:248` (`logEvent`, chamado em `:83,102,121,138,154,170`);
- `src/pages/WebhookEventsPage.tsx:70-74` — `.from("webhook_events" as never).select("*").order(...).limit(100)` **sem nenhum filtro de workspace** (grep por `workspace_id` no arquivo: zero);
- `src/pages/WebhookEventsPage.tsx:363` — `{JSON.stringify(selectedEvent.headers ?? {}, null, 2)}` na tela; a página segue montada em `src/App.tsx:60,630`.
  **O que mudou desde 24/11:** nada em nenhum dos 4 arquivos da cadeia (`git log --since=2026-11-23` em cada um: vazio).
  **Severidade hoje:** mantém (Crítica).
  **Resíduo:** tudo. Precisa de migration nova com `DROP POLICY webhook_events_all`/`webhooks_all` + allowlist/redação de cabeçalhos na edge + filtro de workspace na tela. Confirmação em produção de quais policies estão ativas depende de acesso ao banco (indisponível) — o veredito aqui é sobre o que o repositório declara.

---

#### INT-02 — AINDA_VALIDO

**Evidência hoje:** `src/services/webhookTriggerService.ts:41-49` (`generateWebhookPath`) e `:50-58` (`generateWebhookSecret`) — ambos `chars.charAt(Math.floor(Math.random() * chars.length))` (`:43` e `:54`), enquanto `:67,74` usam `crypto.subtle.importKey`/`crypto.subtle.sign('HMAC', ...)`. Nenhuma ocorrência de `crypto.getRandomValues` no arquivo. Os geradores são chamados em `:129-130` e `:192`, e o service é consumido pela UI em `src/components/automation/WebhookManagerPanel.tsx:23`.
**O que mudou desde 24/11:** nada neste arquivo. Só as **linhas** andaram (achado citava `:49-57` e `:39-47`; hoje `:50-58` e `:41-49`).
**Severidade hoje:** mantém (Alta).
**Resíduo:** trocar por `crypto.getRandomValues`. Atenção: o fix de 2FA/TOTP de 29/11 (`20261129150000_corrige_totp_hmac.sql`, `20261129160000_totp_correto.sql`) resolveu o lado do banco da mesma causa raiz (SEC-11), mas **não** encostou neste arquivo do front.

---

#### INT-03 — AINDA_VALIDO

**Evidência hoje:** `supabase/functions/slack-events-webhook/index.ts:182` → `const reply = await callLlmGateway(cleanText || 'Olá!', agentId);` e a resposta ao Slack só sai em `:203` (`return jsonResponse(req, { ok: true, replied: true });`). `callLlmGateway` (`:41-62`) é `fetch` cru: sem `signal`/`AbortController`, sem `fetchWithTimeout`, sem `withRetry`, sem breaker — grep por `AbortController|fetchWithTimeout|withRetry|circuitBreaker` no arquivo: zero ocorrências.
**O que mudou desde 24/11:** nada neste arquivo.
**Severidade hoje:** mantém (Média).
**Resíduo:** responder 200 antes e processar em background (ou `AbortController` < 3 s + dedupe). Observação: o arquivo **já importa** `_shared/slack.ts`, que tem breaker (`_shared/slack.ts:11`) — o breaker cobre a chamada ao Slack, não a chamada ao LLM.

---

#### INT-04 — PARCIAL (premissa do índice estava errada; a corrida sobrevive só no Bitrix)

**O que caiu (índice único existe, e já existia antes da auditoria):**

- `supabase/migrations/20260726210258_4f29d314-f420-4fba-897e-392a62a1f9be.sql:270-272` → `CREATE UNIQUE INDEX IF NOT EXISTS idx_bitrix_dedupe ON public.bitrix24_webhook_events (workspace_id, event_type, bitrix_event_id) WHERE bitrix_event_id IS NOT NULL;` — com comentário em `:268-269` dizendo exatamente "o índice único fecha a corrida entre entregas simultâneas".
- `:309-311` → `CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_dedupe ON public.whatsapp_webhook_events (provider, message_id) WHERE message_id IS NOT NULL;` (e um irmão em `supabase/migrations/20260408190000_whatsapp_webhook.sql:44-46`, `idx_wa_webhook_dedup`).
- O WhatsApp **tem** dedupe atômico: `supabase/functions/whatsapp-webhook/index.ts:385-390` → `insert(row)` e `if (String(error.code) === '23505') { ...duplicata ignorada... }` — mesmo padrão do `openclaw-webhook/index.ts:135-161`. O `isReplay` de `:495` é só atalho de curto-circuito.

**O que ficou (defeito real, de outra forma):** `supabase/functions/bitrix24-webhook/index.ts:255-270` faz consulta-e-depois-insere (`.select('id').eq(...).maybeSingle()`) e o writer `writeAudit` (`:160-166`) **engole qualquer erro no console** (`console.error('Audit write failed:', error.message)`), sem tratar `23505`. Numa entrega simultânea o índice único impede a linha duplicada, mas a segunda execução **já rodou o roteamento/efeito colateral** antes de `writeAudit` e sai 200 sem sinalizar duplicata.
**O que mudou desde 24/11:** nada — os índices entraram em `f618216` (**13/11/2026**, PR #87), ou seja, **já estavam no repo na data da auditoria**. A leitura original ("os únicos índices são os não-únicos `idx_whatsapp_received` e `idx_bitrix_received`") estava errada: esses dois índices ficam nas linhas imediatamente **seguintes** aos dois índices únicos, no mesmo arquivo citado pelo achado.
**Severidade hoje:** cai para Baixa (de Média). Não há mais 2 filas sem dedupe atômico: há 1 fila (Bitrix) com dedupe não-atômico protegido por índice único, e o risco é reprocessamento de efeito colateral, não linha duplicada.
**Resíduo:** no `bitrix24-webhook`, mover o insert para antes do processamento e tratar `23505` como duplicata (padrão do `openclaw-webhook:148-158`). A etapa de "criar índice único" do plano **deve sair** — o índice já existe; criá-lo de novo é no-op e o `whatsapp` não precisa de nada.

---

#### INT-05 — AINDA_VALIDO

**Evidência hoje:** `supabase/functions/_shared/slack.ts:245-267` (`isDuplicateEvent`) — `:259` envia `Prefer: "resolution=ignore-duplicates,return=minimal"`; `:264` `if (res.status === 201) return false; // fresh`; `:265` `if (res.status === 200 || res.status === 409) return true;`. Como `ignore-duplicates` gera `ON CONFLICT DO NOTHING`, o PostgREST devolve 201 também quando ignorou, então o caminho de `:265` praticamente nunca é alcançado e todo evento é classificado como novo.
**O que mudou desde 24/11:** nada neste arquivo.
**Severidade hoje:** mantém (Média).
**Resíduo:** trocar por `Prefer: return=representation` (lista vazia = duplicata) ou tirar `ignore-duplicates` e tratar `23505`/409. Falta teste de regressão: não há teste cobrindo `isDuplicateEvent`.

---

#### INT-06 — AINDA_VALIDO

**Evidência hoje:** `grep -rln circuitBreaker supabase/functions/` → 4 arquivos, dos quais só **2 são edge functions**: `supabase/functions/llm-gateway/index.ts` e `supabase/functions/openclaw-proxy/index.ts`; os outros 2 são o próprio módulo auxiliar `_shared/breakerEvents.ts` e `_shared/slack.ts:11` (`import { getBreaker }`), que cobre transitivamente as 7 functions que importam `_shared/slack` (`crm-cadence-runner`, `slack-agent-notify`, `slack-alert-dispatcher`, `slack-dlq-retry`, `slack-events-webhook`, `slack-rag-sync`, `slack-verify-connection`) — e **apenas** para as chamadas à API do Slack, não para as outras saídas dessas functions (ver INT-03). Comparação do achado continua válida: `retry.ts` é importado por **42** arquivos (eram 35), contra 2 do breaker, em 88 edge functions.
**O que mudou desde 24/11:** nada — o uso do breaker em `_shared/slack.ts` também é de `f618216` (13/11), anterior à auditoria. O único movimento foi `retry.ts` subir de 35 para 42 consumidores.
**Severidade hoje:** mantém (Média).
**Resíduo:** tudo; priorizar as 7 functions públicas que gastam LLM (COST-01).

---

#### INT-07 — PARCIAL (claim principal válido; o sub-claim dos 15 secrets não é verificável aqui)

**Evidência hoje:** `.github/workflows/edge-deploy.yml:55-60` aplica exatamente os mesmos **6** secrets: `OPENROUTER_API_KEY`, `HERMES_API_KEY`, `HERMES_BASE_URL`, `OPENCLAW_WEBHOOK_SECRET`, `GOOGLE_MAPS_API_KEY`, `MAPBOX_ACCESS_TOKEN`. O `apply_secret()` (`:48-54`) segue com `if [ -n "$value" ]` — valor vazio é ignorado **sem erro e sem warning** (`:50`). Contagem independente hoje: `Deno.env.get`/`requireEnv` nas edges leem **54 nomes distintos** de variável (confere com o inventário), dos quais ~25 são segredos externos que alguém precisa definir (`SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `SLACK_ALERT_WEBHOOK_URL`, `SLACK_NOTIFY_SECRET`, `WHATSAPP_*` ×8, `BITRIX24_*` ×4, `RESEND_API_KEY`, `EMAIL_FROM`, `OPENAI_API_KEY`, `COHERE_API_KEY`, `HF_API_TOKEN`, `HUGGINGFACE_API_KEY`, `GITHUB_TOKEN`, `GITHUB_API_KEY`, `LOVABLE_API_KEY`, `OPENCLAW_API_TOKEN`, `OPENCLAW_URL`, …) — **nenhum deles entra no `apply_secret`**.
**O que mudou desde 24/11:** no arquivo, só `140960a` (bump de `actions/checkout` 6.1.0 → 7.0.1, Dependabot). A lista de secrets aplicados é a mesma.
**Severidade hoje:** mantém (Média).
**Resíduo:** o sub-claim "`HERMES_API_KEY`, `HERMES_BASE_URL` e `OPENCLAW_WEBHOOK_SECRET` não existem entre os 15 secrets do repositório" é **NÃO_VERIFICÁVEL nesta sessão**: `gh api repos/adm01-debug/Fator_X_V2/actions/secrets` devolve HTTP 403 ("Access to this GitHub Actions path is not permitted through this proxy"). O executor precisa reconferir a lista de secrets no painel do GitHub antes de assumir que esses 3 estão ausentes. Falta também um warning quando o valor vem vazio (`edge-deploy.yml:50`), hoje silencioso.

### 5.7 Grupo 7 — Variáveis de ambiente e artefato de build

#### ENV-01 — AINDA_VALIDO

**Evidencia hoje:** as 5 leituras continuam identicas e nos mesmos arquivos (linhas conferidas uma a uma):
`src/stores/oracleStore.ts:167`, `src/components/knowledge/KnowledgeBaseDetail.tsx:129`
(`const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;` → `apikey: supabaseKey` em `:139`),
`src/services/codeInterpreterService.ts:59` (`apikey: import.meta.env.VITE_SUPABASE_ANON_KEY`),
`src/lib/otel-genai.ts:91` (+ `Authorization: Bearer ${supabaseKey}` em `:97`), `src/pages/ComputerUsePage.tsx:46`.
`.env.example` continua sem declarar a variavel (declara `VITE_SUPABASE_PUBLISHABLE_KEY` em `:11` e
`VITE_EXTERNAL_SUPABASE_ANON_KEY` em `:20`). O job `Build` continua injetando so duas variaveis —
`.github/workflows/ci.yml:209-211` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`); o secret
`VITE_SUPABASE_ANON_KEY` existe no repo desde 2026-11-13 e nenhum job o usa (conferido via
`github_list_actions_secrets`: 16 secrets hoje).

Build rodado nesta sessao reproduzindo o ambiente do CI
(`VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... npx vite build`, exit 0) → **3 arquivos** com
`apikey:void 0`, exatamente o numero medido na auditoria:

```
dist/assets/CodeInterpreterPage-ChVpiM_P.js
dist/assets/ComputerUsePage-xENz2tX5.js
dist/assets/OraclePage-D7ng3m2B.js
```

(os nomes de chunk mudaram — `AgentBuilder` virou `OraclePage` —, o defeito nao). O build sem nenhuma
variavel injetada da 11 arquivos, mas esse numero inclui `PUBLISHABLE_KEY` ausente e nao representa o CI.

**O que mudou desde 24/11:** nada nos 5 arquivos de `src/` nem em `.env.example`
(`git log --since=2026-11-24` vazio para todos). `ci.yml` recebeu #246, #165 e #150, nenhum deles mexendo
nas variaveis do job `Build`. O unico guard novo nessa area (`.github/workflows/guards.yml:133-150`,
job `achados-herdados`) e **informativo** (`continue-on-error: true`) e cobre
`VITE_SUPABASE_URL`/`PUBLISHABLE_KEY`, nao `ANON_KEY`.

**Severidade hoje:** mantem (Alta).

**Residuo:** tudo. Dois ajustes no achado, para o executor nao medir errado:
(1) o comando de verificacao `npx vite build && grep -c "apikey:void 0" dist/assets/*.js` **subconta** —
`dist/assets/KnowledgePage-CQ6tSN2b.js` tambem manda a credencial vazia, mas pelo caminho de
`KnowledgeBaseDetail` o minificador hoisteou para variavel (`ps=void 0` e `apikey:ps` no mesmo chunk),
entao nao casa com a string. A verificacao precisa ser por `void 0` perto do header, nao pela string literal.
(2) o build so e representativo com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` definidos; sem
eles o grep da 11 arquivos e cria falso positivo. O agravante do `Bearer` em `otel-genai.ts:97` continua de pe.

#### ENV-02 — AINDA_VALIDO

**Evidencia hoje:** `github_list_actions_secrets` em `adm01-debug/Fator_X_V2` → 16 secrets
(`DB_MCP_URL`, `DEPENDABOT_TOKEN`, `E2E_EMAIL`, `E2E_PASSWORD`, `GOOGLE_MAPS_API_KEY`,
`MAPBOX_ACCESS_TOKEN`, `OPENROUTER_API_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `VERCEL_TOKEN`, `VITE_SUPABASE_ANON_KEY`,
`VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`). **Nenhum** dos cinco
citados existe. As referencias continuam:

- `SLACK_WEBHOOK_URL` — `.github/workflows/ci.yml:4`, `:340-350` (o job `notify-failure` mudou de linha:
  era `:293-322`, hoje e `:334-350`; o ramo `if: env.SLACK_WEBHOOK_URL == ''` do `::warning::` em `:340-342`
  e o unico que executa).
- `HERMES_API_KEY` / `HERMES_BASE_URL` / `OPENCLAW_WEBHOOK_SECRET` — `edge-deploy.yml:56-58`, dentro de
  `apply_secret()` que so age `if [ -n "$value" ]` (`:50`) → ignorados em silencio, igual ao descrito.
- `SUPABASE_DB_URL` — `contexto.yml:230,233-236`.
  `BITRIX24_APP_TOKEN`: `supabase/functions/bitrix24-webhook/index.ts:94` continua com
  `requireEnv('BITRIX24_APP_TOKEN')` e o nome **nao aparece** em `.env.example` nem em `scripts/`. A unica
  mencao em docs usa outro nome (`docs/agentes/deploy.md:76`: `BITRIX24_WEBHOOK_TOKEN`).

**O que mudou desde 24/11:** so `DEPENDABOT_TOKEN` entrou (criado 27/11), que nao e nenhum dos cinco.
`edge-deploy.yml` mudou apenas por #150 (bump do `actions/checkout`). `contexto.yml`: nada.

**Severidade hoje:** mantem (Media).

**Residuo:** tudo.

#### ENV-03 — AINDA_VALIDO

**Evidencia hoje:** `.github/workflows/edge-deploy.yml:44-47` → `if [ -z "$SUPABASE_ACCESS_TOKEN" ]; then
echo "::warning::..."; exit 0; fi`; o passo seguinte, `:61-62`
(`- name: Deploy de todas as Edge Functions` / `run: bash scripts/deploy-edge-functions.sh`) continua
**sem nenhum `if:`**. `scripts/deploy-edge-functions.sh:6` (`set -euo pipefail`) e `:11`
(`npx supabase link --project-ref "$PROJECT_ID"`) inalterados → job vermelho em vez de pulado.
Numeros de linha identicos aos do achado.

**O que mudou desde 24/11:** apenas #150 (`actions/checkout` 6.1.0 → 7.0.1) tocou o arquivo; nao mexeu na
condicao.

**Severidade hoje:** mantem (Media).

**Residuo:** tudo.

#### ENV-04 — AINDA_VALIDO (piorou de escopo)

**Evidencia hoje:** sem `.nvmrc` (`ls: cannot access '.nvmrc'`) e sem campo `engines` em `package.json`
(`grep -n engines package.json` → nada), com tres versoes de Node em **21 passos `setup-node`** de
**9 workflows** (eram 5):

- Node **24**: `automation-local.yml:35`.
- Node **22**: `ci.yml:23,44,60,111,151,216,243,302`; `guards.yml:59,75,97,122,145`;
  `edge-deploy.yml:38`; `edge-prune.yml:42`; `migrations-deploy.yml:46`.
- Node **20**: `contexto.yml:133`; `inventario-estado-semanal.yml:54`; `gen-types.yml:43`;
  `sync-vulnerabilities.yml:53`.
  `AGENTS.md` continua afirmando "o CI roda Node 20 e o Vercel builda com 24.x" — o CI roda **22**.

**O que mudou desde 24/11:** quatro workflows novos entraram e nenhum consultou um padrao, porque nao existe:
`gen-types.yml` (Node 20, #219, 27/11), `sync-vulnerabilities.yml` (Node 20, #215, 27/11),
`migrations-deploy.yml` (Node 22, #206, 27/11), `schema-probe.yml` (#207, 27/11). `package.json` mudou por
#246/#216/#153/#152/#149 (dependencias) e continua sem `engines`.

**Severidade hoje:** mantem (Baixa) — o defeito e o mesmo, so com mais pontos de divergencia.

**Residuo:** tudo, e dois arquivos a mais na correcao (`gen-types.yml:43`, `sync-vulnerabilities.yml:53`)
alem dos cinco que o achado lista.

#### ENV-05 — AINDA_VALIDO

**Evidencia hoje:** `.env.example:43` continua `VITE_LANGFUSE_SECRET_KEY=sk_REPLACE_ME`, e a variavel nao e
lida por nenhum codigo (`grep` com fronteira de palavra em `src/` e `supabase/functions/` → zero
ocorrencias). Contei as nao lidas uma por uma e sao exatamente **9**:
`ANTHROPIC_API_KEY` (`:25`), `TWILIO_AUTH_TOKEN` (`:34`), `VITE_LANGFUSE_PUBLIC_KEY` (`:42`),
`VITE_LANGFUSE_SECRET_KEY` (`:43`), `VITE_LANGFUSE_HOST` (`:44`),
`VITE_OTEL_EXPORTER_OTLP_ENDPOINT` (`:47`), `VITE_OTEL_SERVICE_NAME` (`:48`), `VITE_APP_URL` (`:51`),
`VITE_APP_ENV` (`:52`). `TWILIO_AUTH_TOKEN` so casava por substring com
`WHATSAPP_TWILIO_AUTH_TOKEN` (outro nome) — confirmado nao lido.

**O que mudou desde 24/11:** nada neste arquivo (`git log --since=2026-11-24 -- .env.example` vazio).

**Severidade hoje:** mantem (Baixa) — nao ha vazamento hoje, so a instrucao que levaria a um.

**Residuo:** tudo. Correcao de contagem no achado: o denominador e **26** variaveis declaradas em
`.env.example`, nao 24 (linhas 10,11,12,19,20,24-36,39,42,43,44,47,48,51,52). O numerador (9) esta certo.

#### ENV-06 — AINDA_VALIDO (uma sub-afirmacao do achado caiu)

**Evidencia hoje:** os tres lockfiles continuam no repo — `bun.lock` (435.169 B), `bun.lockb` (246.885 B),
`package-lock.json` (676.864 B) — e o CI usa so `npm ci`: hoje sao **11 passos** (`ci.yml` x7,
`guards.yml` x3, `edge-deploy.yml` x1), nao 10. Nenhum workflow invoca bun.

**O que mudou desde 24/11:** nada em `bun.lock`/`bun.lockb` (`git log --since=2026-11-24` vazio). O que
mudou e a premissa "nao sao referenciados por nenhum workflow ou script": **tres scripts os leem para
detectar o gerenciador de pacotes** — `scripts/ai-context/gerar.mjs:105`
(`gerenciador_pacotes: exists('bun.lock') || exists('bun.lockb') ? 'bun' : ...`),
`scripts/regras_negocio/generate.py:284` e `scripts/maintenance/lib.mjs:242,342`. Efeito pratico: o contexto
gerado para agentes declara hoje `gerenciador_pacotes: "bun"`, que contradiz o `AGENTS.md` e o CI. Remover os
dois arquivos nao quebra esses scripts — faz a deteccao cair no ramo `npm`, que e o correto.

**Severidade hoje:** mantem (Baixa). Nao sobe: nenhum build consome a deteccao.

**Residuo:** tudo, com um ganho embutido (corrige a deteccao em `scripts/ai-context/gerar.mjs:105`) e a
mesma trava de antes: `package.json`/`package-lock.json` tem fila do Dependabot, entao a remocao dos dois
`bun.*` sozinha nao toca esses dois arquivos e pode seguir; qualquer mexida neles exige o dono.

### 5.8 Grupo 8 — Isolamento entre clientes e RBAC

HEAD verificado: `7037687` (2026-12-01). Migrations: 384 arquivos (eram 329 no AGENTS.md).

#### TEN-01 — AINDA_VALIDO

**Evidencia hoje:** `supabase/migrations/20260905120000_rls_complete_reconciliation.sql:204` (laço `:182-218`):
`'... FOR UPDATE TO authenticated USING (user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id)) WITH CHECK (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR user_id = auth.uid())'`
O ramo `OR user_id = auth.uid()` no `WITH CHECK` continua idêntico. Nenhuma migration posterior refaz essas policies em massa: os únicos arquivos que tocam `*_member_update` são `20260905140000` (só INSERT), `20261114093000`, `20261121120000` (ambos pré-auditoria e com o **mesmo** predicado frouxo, ex. `20261114093000:191`) e `20261129023000_consentimento_lgpd.sql:150-160`, que corrigiu **uma** tabela.
**O que mudou desde 24/11:** `20261129023000` (PR #224, `3a47e54`, 29/11) endureceu só `data_subject_requests_member_update` para `is_workspace_admin(auth.uid(), workspace_id) OR (workspace_id IS NULL AND user_id = auth.uid())`. Serve de molde para o conserto, mas cobre 1 tabela.
**Severidade hoje:** mantém (Crítica)
**Residuo:** falta a migration que reescreva `*_member_update` em massa com o padrão já validado em `20261129023000:150-160`; sem teste em `tests/rls/` para cross-tenant UPDATE.

#### TEN-02 — AINDA_VALIDO

**Evidencia hoje:** a policy de INSERT que **roda hoje** não é a citada no achado — é a do hotfix de setembro, `supabase/migrations/20260905140000_security_hotfix_validation.sql:217-219`:
`'... FOR INSERT TO authenticated WITH CHECK (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR (workspace_id IS NULL AND user_id = auth.uid()))'`
Continua **sem** `user_id = auth.uid()` quando o `workspace_id` é o próprio: forjar autoria dentro do próprio workspace segue possível. Em `audit_events` é pior (`20261114093000:185-187`: `OR user_id = auth.uid()` também no INSERT, sem amarrar workspace).
**O que mudou desde 24/11:** nada nessas policies. Ressalva de leitura: o exemplo `audit_log` do achado está errado — `audit_log` tem policy própria service-role-only desde julho (`20260724000009_audit_log_append_only.sql:57-60`). O defeito permanece nas demais tabelas do laço (`audit_events`, `*_runs`, aprovações).
**Severidade hoje:** mantém (Crítica)
**Residuo:** corrigir no mesmo passo de TEN-01, mas o alvo é `20260905140000:217-219`, não `20260905120000:200-201` como diz o achado; tirar `audit_log` da lista de impacto.

#### TEN-03 — AINDA_VALIDO

**Evidencia hoje:**

- `supabase/functions/graph-execute/index.ts:102` `createClient(SUPABASE_URL, SERVICE_KEY)`; `:132-137` `.from('agent_graphs').select('*').eq('id', graph_id).single()` sem filtro de inquilino; `:152-164` insere `graph_executions` com `workspace_id: graph.workspace_id`.
- `supabase/functions/agent-eval-runner/index.ts:170-181` `admin.from('agent_eval_datasets')...eq('id', dataset_id)` e `admin.from('agents')...eq('id', agent_id)`; `:188-199` grava `agent_eval_runs` com `workspace_id: dataset.workspace_id`.
- `supabase/functions/llm-gateway/index.ts:753-758` `const workspaceId = member?.workspace_id || workspace_id;` — fallback para o corpo da requisição.
  **O que mudou desde 24/11:** nada nesses três trechos. `llm-gateway` só recebeu `5e8f39d` (#247, preço por vigência) e `71009dd` (#171, HF por workspace); as linhas do achado deslocaram 3 posições (750-756 → 753-758).
  **Severidade hoje:** mantém (Alta)
  **Residuo:** três guards de inquilino a escrever; a mitigação de segredos no `llm-gateway` (client anon+JWT em `:34-38`) continua valendo e não cobre contabilização de custo/uso no workspace errado.

#### TEN-04 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/slack-alert-dispatcher/index.ts` — `Deno.serve` em `:55`, zero leitura de `Authorization` em todo o arquivo (165 linhas; `grep -n "Authorization\|getUser\|auth\."` só acha o comentário de uso em `:11`); `workspace_id` vem do corpo (`:38`), `action_url` do corpo (`:43`), client `service_role` em `:73-76`, `slack_channel_routes` lido por `:80-84`, post no Slack em `:120`. Função ausente de `supabase/config.toml` (grep vazio) → sem `verify_jwt` declarado.
**O que mudou desde 24/11:** nada neste arquivo (`git log --since=2026-11-24 -- supabase/functions/slack-alert-dispatcher/index.ts` vazio).
**Severidade hoje:** mantém (Alta)
**Residuo:** exigir JWT + checagem de membership do `workspace_id`, e declarar a função em `config.toml`.

#### TEN-05 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/skill-harvester/index.ts:132-134`:
`await admin.rpc('is_workspace_admin', { _user_id: auth.user.id })` — variante de 1 argumento, sem workspace. As assinaturas existentes continuam só duas (`src/integrations/supabase/types.ts:15106-15111`: `{_user_id}` e `{_user_id,_workspace_id}`); a variante global segue definida em `20260721222207_...sql:26`, e as policies de escrita de `openclaw_agent_templates` que a usam (`:43-51`) não foram refeitas.
**O que mudou desde 24/11:** nada no guard. `20261127130000_estabilizar_particoes_e_overloads.sql` mexe só em overloads de `internal.*` (`:1-3`), não em `is_workspace_admin`.
**Severidade hoje:** mantém (Alta)
**Residuo:** decidir o dono do catálogo global (role de plataforma) e trocar o guard; a variante de 1 argumento tem outros consumidores novos — `get_db_health_timeseries` (`20261127000000_recuperar_objetos_internos.sql:108`) usa `is_workspace_admin(auth.uid())`, então remover a variante sem mais nada quebraria essa função.

#### RBAC-05 — AINDA_VALIDO

**Evidencia hoje:**

- `src/services/rbacService.ts:170` (`assignRole`) e `:193` (`removeRole`) seguem sem nenhum chamador — `grep -rn "assignRole\|removeRole" src/ e2e/` devolve só as duas declarações; o grafo (`graphify query`) também não mostra aresta de entrada.
- `src/services/teamsService.ts:129` (`updateMemberRole`) só é referenciada por `src/test/extended-services.test.ts:145` (`expect(typeof mod.updateMemberRole).toBe('function')`).
- As três telas continuam só de leitura, com o mesmo tamanho do achado: `src/pages/RolesPage.tsx` (114 linhas), `RolePermissionsPage.tsx` (145), `PermissionsPage.tsx` (122) — `grep -n "insert\|update\|upsert\|delete\|mutation"` vazio nas três.
- Escrita em `user_roles` em todo o `src/`: só `rbacService.ts:176` e `:194` (órfãs). Leitura: `AuthContext.tsx:119` (era :93-99) e `rbacService.ts:132`.
- O gatilho que sustenta o produto segue lá: `supabase/migrations/20260405000002_rbac_system.sql:232-251` (`auto_assign_admin_role` + `trg_auto_assign_admin`), e `src/hooks/useRBAC.ts:103` `if (state.role === 'workspace_admin') return true;`.
  **O que mudou desde 24/11:** nada de funcional. Só `cbf4ddd` (#238, seletor de workspace) e `c3e765c` (#168, e-mail do time); nenhum tocou tela ou serviço de papel.
  Observação da pista do orquestrador: `src/services/rbacService.ts:149-150` continua idêntico — `.single()` sem checar erro e `?.id ?? ''`, então um `role_key` sem linha em `roles` faz `roleId = ''` e `getUserPermissions` devolve `Set` vazio em silêncio (mesmo caminho que leva `can()` a falso).
  **Severidade hoje:** mantém (Crítica)
  **Residuo:** tudo — tela/dialogo de atribuição chamando `assignRole`, e tratamento do `.single()` em `:149`.

#### RBAC-06 — AINDA_VALIDO

**Evidencia hoje:** os dois vocabulários continuam separados e ambos lidos:

- escrita em `workspace_members.role`: `src/components/dialogs/InviteMemberDialog.tsx:22,81-84` → `'admin' | 'editor' | 'viewer' | 'operator'`;
- `user_roles.role_key`: ninguém escreve (RBAC-05); lido por `src/hooks/useRBAC.ts:66-73` e por `is_workspace_admin` (`20260905120000:64-67`, ramo `role_key IN ('owner','admin','workspace_admin')`), que também lê `workspace_members.role IN ('owner','admin')` em `:60-62`.
- Nenhum `CHECK` em `workspace_members.role` em nenhuma migration.
  **O que mudou desde 24/11:** piorou num ponto. `20261126230000_recuperar_funcoes_e_triggers.sql:2450` redefiniu `invite_workspace_member` com `p_role text DEFAULT 'agent_viewer'` — valor do vocabulário **RBAC** gravado em `workspace_members.role` (`:2473-2475`), coluna do vocabulário de **equipe**. E `src/services/teamsService.ts:129` declara `newRole: RoleKey` (tipo RBAC) escrevendo na mesma coluna de equipe.
  **Severidade hoje:** mantém (Alta)
  **Residuo:** o conserto agora tem duas pontas novas além das do achado: o default `agent_viewer` da RPC e a assinatura `RoleKey` de `updateMemberRole`.

#### RBAC-07 — AINDA_VALIDO (a função foi reescrita depois da auditoria, sem corrigir nada disso)

**Evidencia hoje:** a definição vigente é a mais nova, `supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:2447-2481`:

- `:2450` `p_role text DEFAULT 'agent_viewer'` — sem `CHECK`, sem validação no corpo; `:2473-2475` insere `p_role` cru em `workspace_members.role`. Gravar `'owner'` continua aceito, e `is_workspace_admin` (`20260905120000:60-62`) passa nesse valor.
- `:2471` `v_user_id := COALESCE(p_user_id, gen_random_uuid());` — o UUID do convidado continua vindo do chamador, sem conferir inquilino.
- Novidade útil: `:2464-2469` agora exige `is_workspace_admin(auth.uid(), p_workspace_id)` **ou** `workspaces.owner_id = auth.uid()` para chamar. O guard de quem chama existe; a validação do **que** se grava não.
  **O que mudou desde 24/11:** `20261126230000` (PR #203 / lote `c10942b`, 26/11) recriou a função. Nome e corpo novos, os dois defeitos do achado intactos — caso clássico de "a migration diz recuperar, não corrige".
  **Severidade hoje:** mantém (Alta)
  **Residuo:** o conserto deve ser aplicado sobre `20261126230000:2447`, não sobre `20260418174123:58,79-83` como diz o achado (aquela definição está superada).

#### RBAC-08 — AINDA_VALIDO

**Evidencia hoje:** `src/services/teamsService.ts:104-112` (`removeMember`) — `.from('workspace_members').delete().eq('workspace_id', ...).eq('user_id', ...)`, sem tocar `user_roles`. O ramo que mantém o privilégio continua em `20260905120000_rls_complete_reconciliation.sql:64-67` (`EXISTS ... user_roles ... role_key IN ('owner','admin','workspace_admin')`).
**O que mudou desde 24/11:** `c3e765c` (#168) acrescentou `listMembersForTeam` e deslocou `removeMember` de `:65-73` para `:104-112`; a lógica é a mesma.
**Severidade hoje:** mantém (Média)
**Residuo:** apagar `user_roles` na remoção (ou fazê-lo numa RPC transacional); nenhum teste cobre o privilégio residual.

#### RBAC-09 — AINDA_VALIDO (as duas metades)

**Evidencia hoje:**

- A policy frouxa continua declarada: `supabase/migrations/20260405000002_rbac_system.sql:98-107` `"Admins can manage user roles" ... FOR ALL USING (...)` sem `WITH CHECK`; nenhuma migration faz `DROP POLICY` dela (`grep -rn "Admins can manage user roles" supabase/migrations/` devolve só essa linha). Convive com `user_roles_admin_manage` (`20260905120000:243-246`) — permissivas, combinadas com OR.
- `public.user_has_permission` segue `SECURITY DEFINER` sem `SET search_path`: `20260405000002_rbac_system.sql:213-229`, com `$$ LANGUAGE plpgsql SECURITY DEFINER;` em `:229` e nenhuma redefinição em nenhuma outra migration (é a única ocorrência de `user_has_permission` em `supabase/migrations/`).
  **O que mudou desde 24/11:** entrou `20261129022000_blindar_search_path_definer.sql` (PR #223, `bd77db9`, 29/11), que blinda exatamente três funções — `update_budget_on_usage`, `check_budget_alert`, `create_partition_if_not_exists` (`:24-31`). **Não inclui `user_has_permission`.** O título do PR ("fecha escalacao via SECURITY DEFINER sem search_path") sugere cobertura total; o código cobre 3 funções.
  **Severidade hoje:** mantém (Média)
  **Residuo:** `DROP POLICY "Admins can manage user roles"` + `ALTER FUNCTION public.user_has_permission(uuid,uuid,text) SET search_path = public, pg_temp` — uma migration de 2 linhas.

#### TEN-06 — ACHADO_ERRADO

**Evidencia hoje:** medição ao vivo contra o banco oficial, hoje: job `DB Drift Check` do run `46629781345`/`46629781056` (Nexus CI, 2026-12-01T10:45Z, conclusão `success`) imprime `RLS: 267/267 tabelas com RLS`. O script roda exatamente a consulta que o achado pediu: `scripts/db-drift-check.mjs:128` — `SELECT count(*) ..., count(*) FILTER (WHERE c.relrowsecurity) ... WHERE n.nspname='public' AND c.relkind='r'`, e falharia o CI com `RLS incompleto` (`:132-134`) se houvesse uma tabela sem RLS. Zero tabelas sem RLS. O número subiu de 221 (21/11) para 267 (01/12) sem nunca abrir buraco.
**O que mudou desde 24/11:** 46 tabelas novas entraram e todas com RLS; nenhuma migration precisou "consertar" o laço. Confirma o critério de fechamento que o próprio achado definiu ("se vier vazia, feche como não confirmado").
**Severidade hoje:** não se aplica mais
**Residuo:** o padrão `EXCEPTION WHEN OTHERS` do laço (`20260905120000:176-218`, handler em `:211-213`) continua sendo armadilha latente para **ambiente novo** (reverte o `ENABLE ROW LEVEL SECURITY` junto com o `CREATE POLICY` que falhar). Não é defeito em produção hoje; se virar tarefa, é "endurecer migration para provisionar ambiente limpo", não "corrigir RLS".

#### DATA-02 — AINDA_VALIDO

**Evidencia hoje:** `src/lib/agentService.ts:163-170` (`saveAgent`):
`let workspaceId: string | null = null;`
`try { workspaceId = await getWorkspaceId(); } catch (err) { logger.error("Operation failed:", err);}`
e logo abaixo `workspace_id: workspaceId` na row (`:170`). A falha continua engolida e o agente é gravado com `workspace_id` nulo.
**O que mudou desde 24/11:** `cbf4ddd` (PR #238, seletor de workspace ativo) reescreveu `getWorkspaceId` (`:67-78`: cache + `localStorage` + `listUserWorkspaces`, hoje lança `Error('Workspace not found')` só quando o usuário não tem nenhum workspace) e deslocou o trecho de `:111-121` para `:163-170`. O `try/catch` vazio sobreviveu intacto ao PR que mexeu na função ao lado.
**Severidade hoje:** mantém (Alta) — na prática a janela ficou menor (agora só dispara quando `listUserWorkspaces()` vem vazia ou falha a rede), mas o resultado é o mesmo: linha órfã invisível.
**Residuo:** trocar o `catch` por propagação do erro (ou bloquear o save); nenhum teste cobre `saveAgent` sem workspace — `src/test/workspace-selecao.test.ts` (novo em #238) testa a seleção, não este caminho.

#### TEN-07 — AINDA_VALIDO

**Evidencia hoje:** `supabase/functions/slack-dlq-discard/index.ts:70-71`:
`const { data: isAdmin } = await admin.rpc('is_workspace_admin', { p_workspace_id: workspace_id });`
`if (!isAdmin) return errorResponse(req, 'Forbidden — admin only', 403);`
Client `service_role` em `:65-67` (sem `auth.uid()`), erro descartado, argumento `p_workspace_id` inexistente — as assinaturas continuam só `{_user_id}` e `{_user_id,_workspace_id}` (`src/integrations/supabase/types.ts:15106-15111`, antes 14888-14893).
**O que mudou desde 24/11:** nada neste arquivo. Só o deslocamento das linhas em `types.ts`, por regeneração de tipos.
**Severidade hoje:** mantém (Média) — falha fechada, função inutilizável
**Residuo:** autenticar o chamador e passar `_user_id` + `_workspace_id`; checar `error` da RPC.

#### RBAC-10 — AINDA_VALIDO

**Evidencia hoje:** `src/pages/TeamPage.tsx:63` — `actions={<InviteMemberDialog onInvited={() => refetch()} />}`, sem `AccessControl` em volta, enquanto a remoção em `:122-147` está dentro de `<AccessControl permission="team.remove">`. O import de `AccessControl` existe em `:6`.
**O que mudou desde 24/11:** `c3e765c` (#168) tocou só `:12` e `:24` (troca de `listMembers` por `listMembersForTeam`). A linha 63 é a mesma do achado.
**Severidade hoje:** mantém (Média) — é UX pelo ADR-005, não fronteira; a RPC agora barra de fato (`20261126230000:2464-2469`)
**Residuo:** envolver em `<AccessControl permission="team.invite">`.

#### RBAC-11 — AINDA_VALIDO

**Evidencia hoje:** a policy vigente é `"Admins can view secrets"` (`supabase/migrations/20260522143137_...sql:62-71`): `USING (workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('admin','owner')))`. Nenhuma migration posterior a redefine — o arquivo mais novo que menciona `workspace_secrets` é `20261126234500_objetos_raiz_tipos_e_colunas.sql`, e nenhum toca a policy de SELECT.
O `llm-gateway` lê as chaves com o client anon+JWT do usuário (`:34-38`): `:518-521`, `:549-553` e `:570-574` (`.from('workspace_secrets').select('key_value')`). Sem linha visível, cai nas chaves de ambiente: `:589` `Deno.env.get(AI_API_KEY_ENV)`, `:600` `OPENROUTER_API_KEY`, `:610` `HERMES_API_KEY`.
**O que mudou desde 24/11:** nada na policy. `71009dd` (#171) e `5e8f39d` (#247) mexeram no `llm-gateway` e deslocaram as linhas (515-551 → 518-574), sem alterar o caminho.
**Severidade hoje:** mantém (Média) — custo silenciosamente transferido para o dono da plataforma
**Residuo:** decisão de negócio (quem deve ler a chave do inquilino) antes do patch de policy; não há métrica que mostre hoje quanto do consumo caiu no crédito da plataforma por esse desvio.

---

## 6. Fechamento em 2026-12-09 - SEC-02 medido em producao

O item SEC-02 da secao 3 ficou aberto porque faltava medir o `verify_jwt` **publicado**, nao o do
manifesto. Medido hoje, o veredito muda de "falta republicar as 88 edges" para "ja esta no ar":

- **O manifesto nao marca 88 edges com `verify_jwt: true`.** `supabase/deployment-manifest.json` tem 88
  edges: **77 com `true`** e **11 com `false`** - `bitrix24-webhook`, `cron-executor`, `openclaw-webhook`,
  `rag-embed-backfill`, `slack-agent-notify`, `slack-dlq-retry`, `slack-events-webhook`,
  `webhook-receiver`, `whatsapp-router`, `whatsapp-webhook`, `widget-proxy`. Sao exatamente os
  recebedores de webhook e de cron, que nao tem JWT de usuario para apresentar.
- **Producao recusa request sem credencial.** `GET` sem nenhum header, hoje:
  `skill-classify-llm` -> **401** `UNAUTHORIZED_NO_AUTH_HEADER`; `skill-describe-llm` -> **401**;
  `geo-code` -> **401**; `cron-executor` -> **401**. As tres primeiras eram justamente as que a secao 3
  mandava abrir antes de trata-las como "so endurecer": respondem 401, entao autenticam.
- **As 11 sem `verify_jwt` autenticam dentro do handler.** `bitrix24-webhook` valida HMAC e responde
  `401 Invalid signature` (`supabase/functions/bitrix24-webhook/index.ts:255-273`, com a assinatura
  conferida **antes** do banco desde a etapa 110); `slack-agent-notify` exige `x-slack-notify-secret`
  (`SLACK_NOTIFY_SECRET`) ou admin do workspace (`:72-116`); `slack-dlq-retry` exige `x-cron-secret`
  e usuario autenticado (`:78-99`).
- **Nao ha o que republicar.** O script de deploy segue lendo `verify_jwt` do manifesto por edge
  (`scripts/deploy-edge-functions.sh:23-41`) e o workflow `edge-deploy.yml` re-verifica o modo publicado
  depois do deploy. O risco que a secao 3 descrevia ("APIs executaveis sem credencial") nao existe
  hoje; o que resta do SEC-02 e nenhum item de infra.

---

## 7. Reconferencia dos 28 achados de Alta marcados "AINDA_VALIDO" (2026-12-09)

A secao 2 marca 28 achados de severidade Alta como **AINDA_VALIDO**, mas cada veredito foi escrito em
24/11 e nunca foi reescrito depois que as etapas seguintes do `docs/qa/04-PLANO.md` corrigiram quase
todos. Reconferido agora contra a `main`: **os 28 estao corrigidos**. Nao ha achado de severidade Alta
aberto. A tabela da secao 2 fica como registro historico; **vale esta secao**.

### 7.1 Corrigidos, com a etapa citada no proprio codigo

| Achado | Etapa | Prova |
|---|---|---|
| `COST-03` | 125 | `src/lib/llmPricing.ts:4` como fonte unica; testes `llm-pricing-sem-tabela-local.test.ts` e `pricing-tabela-unica.test.ts` |
| `DATA-02` | 083 | `src/lib/agentService.ts:181`, `QuickCreateWizard.tsx:916`; teste `agent-save-workspace.test.ts` |
| `ENV-01` | 059 | `scripts/ci/check-env-vars.mjs:3` |
| `HK-GUARD-01` | 246 | `src/hooks/useGuardrails.ts:15` - tres estados, com `logger`; teste `use-guardrails.test.ts` |
| `HK-LOOP-01` | 242 | `WorkflowCanvasTab.tsx:74`; teste `workflow-canvas-autosave-sem-laco.test.ts` |
| `HK-OPT-01` | 193+239 | `agentBuilderStore.deleteAgent` le `error` e lanca antes de mexer na lista e na trilha; teste `agent-builder-store-delete.test.ts` |
| `HK-SAVE-01` | 241 | `agentBuilderStore.ts:106` - id do agente capturado no agendamento, timer limpo em reset/load |
| `HK-VER-01` | 240 | `agentBuilderStore.ts:197` - versao parte de `current.version`, erro de leitura propagado |
| `ORA-RETRY-01` | 243 | `src/stores/oracleStore.ts:310`; teste `oraculo-retry-teto.test.ts` |
| `PERF-03` | 252+262 | migration `20261205010000_indices_compostos_alerts_telemetria.sql`; `scripts/ci/unbounded-select-ratchet.mjs` |
| `RBAC-06` | 080 | migration `20261202210000_is_workspace_admin_fonte_unica.sql` |
| `RBAC-07` | 081+082 | migrations `20261202220000_invite_valida_papel.sql` e `20261202230000_invite_resolve_usuario_por_email.sql` |
| `SEC-04` | 031+045 | `supabase/functions/visual-search/index.ts` autentica com `authenticateRequest({ requireWorkspace: true })` **antes** do payload e checa `check_budget` antes de pagar a visao |
| `SEC-05` | 011+037 | `supabase/functions/a2a-server/index.ts:270` |
| `SEC-06` | 008+038 | `cron-executor` identifica o chamador (`identifyCaller`) e valida o destino: `isKnownEdgeFunction` no ramo de edge e `webhookTargetError` no ramo webhook (SSRF) |
| `SRV-ERR-01` | 209-210 | teste `src/test/servicos-nao-engolem-erro.test.ts` |
| `SRV-RACE-01` | - | `src/contexts/AuthContext.tsx`: `loading` so cai em `syncExternalAuth().finally(...)` no `onAuthStateChange`, e no `getSession` o `await syncExternalAuth()` vem antes do `setLoading(false)` |
| `TEN-03` | 074-076 | `graph-execute/index.ts:150,197` |
| `TEN-04` | - | `slack-alert-dispatcher/index.ts:18` |
| `TEN-05` | 077 | migration `20261202200000_guard_plataforma_catalogo_global.sql` |
| `UI-MOCK-01` | 130-131 | `IngestionLogsPanel.tsx:2`, `VectorSearchResults.tsx:2` |
| `UI-STATE-01` | 223 | `src/components/shared/QueryErrorState.tsx:7`; teste `query-error-state.test.tsx` |
| `VIS-01` | - | nenhum workflow roda `--update-snapshots`: `grep -rn "update-snapshots" .github/workflows/` nao devolve nada, entao a baseline visual nao e regravada pelo CI |

### 7.2 Corrigidos, medido nesta rodada (o codigo nao cita o ID)

| Achado | Medicao |
|---|---|
| `ADR-01` | **1** ocorrencia de `supabase.from(`/`supabase.rpc(` em `src/services` hoje, contra **242** na revalidacao - o dual-client (`supabaseExternal`) entrou com as etapas 124-162 (#360) |
| `CQL-01` | `codeql.yml` nao tem mais `upload: never` nem `continue-on-error`; os achados vao para o Code Scanning |
| `INT-02` | `src/services/webhookTriggerService.ts` gera path e segredo com `crypto.getRandomValues` (etapa 069) - sem `Math.random` |
| `RLS-TEST-01` | job `RLS Tests` existe e roda (`.github/workflows/ci.yml:158`). Divida que resta e outra: nao e *required* na branch protection |

### 7.3 `DOC-01` tambem caiu (era o unico "PARCIAL")

| Item do achado | Estado medido | Prova |
|---|---|---|
| `AGENTS.md` afirmava repo "privado" | **corrigido** | `AGENTS.md:60-63` diz **publico**, com a medicao da API e a ressalva de que fechar o repo e a etapa 004, decisao do dono |
| `docs/agentes/deploy.md` so apontava a Vercel de 08/11 | **corrigido** | nota "Atualizacao medida em 02/12/2026" no topo do arquivo, sobrepondo a tabela antiga |
| `ESTADO-ATUAL.md` §4.2/4.3 ("176 tabelas sem RLS") | **corrigido** | a tabela de §4 traz as tres linhas como **Fechado**, com **267 de 267** tabelas com RLS e 889 policies |
| `docs/adr/004` autorizava escrever contra tabela inexistente | **corrigido** | o ADR esta **Superseded** desde 02/12, com a explicacao do caso `agent_configs` (SRV-DEAD-01) |
| manifesto de deploy com `verify_jwt` fixo | **corrigido** | PR #264: `scripts/deploy-edge-functions.sh` le o `verify_jwt` por edge |
| Comentario do `bitrix24-webhook` ("still recorded for forensics") | **residuo textual** | a trilha de fato registra (`routing_status = 'invalid_signature'`) antes do `401`; o texto sugere processamento que nao acontece. Correcao de 1 linha, nao muda comportamento |

**Veredito final desta secao:** dos **28 achados de severidade Alta** marcados "AINDA_VALIDO", **28 estao
corrigidos** - 23 com a etapa carimbada no codigo/teste/migration, 4 por medicao reproduzivel, e o
`DOC-01` pela atualizacao dos documentos. O unico residuo e um comentario de uma linha numa edge, sem
efeito de comportamento.

O que resta de divida **nao** esta na tabela da secao 2: esta em `docs/qa/05-PROGRESSO.md` como etapas 002
(rotacionar `service_role`) e 004 (visibilidade do repo), ambas decisao do dono, mais o `RLS Tests` que
roda mas nao e *required* na branch protection.

---

## 8. Remedicao medida em 12/12/2026: as 88 edges autenticam

O residuo 2 do `SEC-02` (secao 1.2) dizia que **20 edges** nao estabeleciam quem chamou. Remedido neste
commit por varredura de arquivo, nao por leitura de PR:

| Medida | Valor | Como foi medido |
|---|---|---|
| pastas de edge com `index.ts` | **88** | `ls supabase/functions/*/index.ts` |
| edges com gate de identidade ou verificacao de segredo/assinatura | **88** | varredura por `identifyCaller`, `authenticateRequest`, `auth.getUser`, `requireAuth`, `hmacSha256Hex`, `constantTimeEqual`, `verifySlackSignature`, `verify_cron_token`/`CRON_SECRET`, `WEBHOOK_SECRET`, `SIGNING_SECRET`, `x-hub-signature`, `x-signature` |
| edges sem nenhum desses mecanismos | **0** | mesma varredura |

As quatro que a secao 1.2 dava como "passaram a autenticar" (`bitrix24-oauth`, `kb-analyze-gaps`,
`rag-embed-backfill`, `slack-agent-notify`) continuam cobertas, e as 20 restantes tambem: as que tem dois
chamadores legitimos (`queue-worker`, `cron-executor`, `rag-embed-backfill`, `slack-rag-sync`,
`synthetic-runner`) usam o gate unico `supabase/functions/_shared/callerIdentity.ts` (`x-cron-secret`
conferido contra `public.verify_cron_token`, ou `authenticateRequest`); as demais usam
`authenticateRequest` de `_shared/auth.ts`.

**O que esta medicao NAO prova** (e por isso o achado nao fecha inteiro):

1. **Producao continua com o `verify_jwt` antigo.** O gate de codigo protege, mas o gateway so passa a
   exigir JWT quando cada function for republicada. Confirmar com `GET` sem `Authorization` esperando
   `401` numa edge com `verify_jwt: true` no manifesto. Precisa de `SUPABASE_ACCESS_TOKEN`, que nao existe
   no runner hoje.
2. **Nenhum teste automatizado assegura o comportamento de `scripts/deploy-edge-functions.sh`.** O guard
   `node scripts/edge-deploy/generate-manifest.mjs --check` valida manifesto ? pastas, nao o script. Testar
   o script exigiria stub de `npx supabase functions deploy`; optei por nao refatorar o script so para isso
   - o custo (reescrever o loop de deploy) supera o ganho de um guard que o manifesto ja cobre por outro
   angulo.
3. **`RLS Tests` continua rodando sem ser _required_** (`RLS-TEST-01` da secao 2): e ajuste de branch
   protection, nao de codigo.


## 9. Os 12 achados sem veredito (27/12/2026)

A auditoria de 14/12 (`docs/auditoria-2026-12-14/detalhe/A2.md`) registrou que estes 12 IDs não eram citados neste
documento. Medidos na `main` (`415bb075`) e em produção, somente leitura.

| ID | Veredito | Evidência |
| --- | --- | --- |
| SLACK-01 | **Parcial** | `SLACK_WEBHOOK_URL`, `HERMES_API_KEY`, `HERMES_BASE_URL` e `OPENCLAW_WEBHOOK_SECRET` seguem fora dos secrets do Actions. Há aviso: `ci.yml` (job `notify-failure`) abre issue quando a CI falha e `edge-deploy.yml` avisa secret ausente. Secrets gravados direto no Supabase: não verificado |
| E2E-01 | **Corrigido em parte** | Proteção da `main` lida hoje: 14 checks obrigatórios, entre eles `E2E Tests`, `Edge Function Contract Tests` e `RLS Tests`, `strict=true`. Lighthouse e carga (k6) não são obrigatórios |
| WH-ORDER-01 | **Não se aplica** | A edge `bitrix24-webhook` foi removida (`docs/SUBSTITUICAO-BITRIX24.md`) |
| WH-PUB-01 | **Corrigido** | `webhook-receiver/index.ts` só aceita `hmac_sha256`, `bearer` ou `api_key` e responde 401 ao resto; `webhook_endpoints` tem 0 linhas em produção |
| SEC-07 | **Corrigido** | `_shared/validation.ts` (`excedeLimiteEmBytes`) mede os bytes recebidos, além do `content-length` |
| SEC-08 | **Corrigido** | `_shared/cors.ts` sem curingas de Lovable, Supabase ou Vercel; previews por `ALLOWED_DEV_ORIGINS` |
| SEC-09 | **Corrigido** | `isDevelopment()` devolve `false` quando `SUPABASE_URL` é o projeto de produção |
| RATE-01 | **Parcial** | Limite compartilhado no banco (`check_rate_limit_shared`) só em `cerebro-query`, `oracle-council` e `oracle-research`; as demais contam em memória por instância |
| CRON-02 | **Corrigido** | Em produção, `internal.dispatch_security_alert_to_slack` lê do vault, sem JWT literal no corpo |
| STOR-01 | **Corrigido** | `documentIngestionService.ts` envia com `upsert: false`; o bucket `knowledge-uploads` só tem policies de SELECT, INSERT e DELETE |
| RBAC-01 | **Corrigido** | `settings.api_keys` protege 1 rota (eram 26) |
| RBAC-02 | **Corrigido** | Rotas de governança, orçamento, deploy, browser-agent, computer-use, canary, code-interpreter e repasses exigem permissão própria; `src/test/rbac-route-permissions.test.tsx` passa (7/7) |
