# Auditoria front-end — Fator X V2 (Nexus Agents Studio)

Medido em 26/12/2026 sobre o HEAD `e0dae1b` da branch `claude_05/busy-dijkstra-q5l9mv`
(idêntico à `main` em todo `src/`). Quatro frentes paralelas: acessibilidade,
performance, segurança no browser/SEO, integração ponta a ponta.

**Como foi medido.** 141 páginas + 546 componentes + 166 services varridos por script
em todas as frentes; 148 arquivos abertos e lidos de fato; `npx vite build` executado
(368 chunks medidos com `gzip -c | wc -c`); volumes de tabela lidos de
`pg_stat_user_tables` em `qdlnzopxrlsoljcrcmzv` (só leitura); contraste WCAG calculado
dos tokens HSL reais de `src/index.css`; `npx eslint` executado nos arquivos citados.

**O que NÃO foi medido** — nenhum achado abaixo é observação de tela. Não rodamos a
aplicação, nem Playwright, nem leitor de tela real, nem `axe`, nem Lighthouse em
navegador. Três itens estão marcados `NÃO VERIFICADO` no corpo. ~110 das 141 páginas
passaram só pelos scripts, então uma fachada bem escrita sem marcador `mock` escaparia.

---

## Veredito

O front não tem um problema de qualidade difuso: tem **telas inteiras que não fecham o
fluxo** e **erro que o app apresenta como vazio**. Os dois padrões se repetem em todas as
quatro frentes e são o que custa confiança do usuário.

Três fatos que mudam prioridade:

1. **O builder visual de workflow não liga nós.** A tela instrui a conectar pelo ponto
   azul; o ponto azul não tem handler. É a função central de um produto de agentes.
2. **Falha do motor de workflow é apresentada como sucesso, e cobra LLM de verdade** a
   cada tentativa — custo proporcional ao número de nós, sem nada no log.
3. **Arrastar um nó no canvas de orquestração grava no banco a cada frame**, sem
   debounce e sem ordem garantida: a posição salva pode não ser onde o usuário soltou.

E um de método: **o gate de lint não cobre nada de acessibilidade**. 14 arquivos com
defeito confirmado foram passados por `npx eslint` sem `--fix` e saíram com **0
achados** — as regras que pegariam isso estão rebaixadas a `warn` em
`eslint.config.js:44-51`, ou não existem. Então nada aqui vai ser pego sozinho.

---

## P0 — quebrado em produção agora

### 1. Canvas de workflow: não existe caminho para criar nem remover conexão

`src/stores/workflowStore.ts:87,90` · `src/components/workflows/WorkflowCanvas.tsx:65,71,75,80,297,314`

`addEdge`/`removeEdge` existem no store e **nenhum componente os chama**. Os quatro
"pontos de conexão" do nó são `<div className="cursor-pointer hover:bg-primary">` sem
handler. A camada SVG das arestas é `pointer-events-none` e o `<path>` não tem `onClick`.
A própria tela instrui: _"conecte-os pelo ponto azul à direita. Clique numa linha para
removê-la."_ (`WorkflowCanvasTab.tsx:118`). As únicas arestas que aparecem são as 5 fixas
de `defaultCanvasEdges`.

```tsx
// WorkflowCanvas.tsx — handle de saída
const [pendente, setPendente] = useState<string | null>(null);
onClick={(e) => { e.stopPropagation(); setPendente(data.id); }}
// handle de entrada
onClick={(e) => { e.stopPropagation();
  if (pendente && pendente !== data.id)
    store.addEdge({ id: `e_${crypto.randomUUID().slice(0,8)}`, source: pendente, target: data.id });
  setPendente(null); }}
// no <path> da aresta: pointer-events-auto + onClick={() => store.removeEdge(edge.id)}
```

### 2. "Workflow executado: N steps concluídos" aparece mesmo quando o motor cai — e cobra LLM real

`src/services/workflowsService.ts:347-399` · `src/components/workflows/WorkflowCanvas.tsx:237,239`

Qualquer falha de `workflow-engine-v2` cai num `} catch {` **sem log e sem aviso** que
percorre os nós e chama `llm-gateway` uma vez por nó, com modelo fixo
`claude-sonnet-4.6` e prompt improvisado. Devolve `stepsExecuted` e o canvas mostra
`toast.success`. Os `config` dos nós nunca são enviados — só o `label`.

```ts
} catch (erroMotor) {
  logger.warn('workflow-engine-v2 falhou; usando fallback LLM', { workflowId, erro: String(erroMotor) });
  // ...
  return { stepsExecuted: executed, cost: totalCost, viaFallback: true };
// canvas: result.viaFallback
//   ? toast.warning(`Motor indisponível — modo degradado (${n} steps, US$ ${c})`)
//   : toast.success(...)
```

### 3. Arrastar nó na orquestração grava no banco a cada frame

`src/pages/AgentOrchestrationPage.tsx:103-107` · `src/components/orchestration/GraphCanvas.tsx:90-105`

`handleNodesChange` sobe cada change de `position` (um por `pointermove`) para
`handleGraphChange`, que faz `await agentGraphService.updateGraph(...)` — UPDATE em
`agent_graphs` por frame, sem debounce e sem guarda de ordem. A contagem de writes por
arrasto **NÃO FOI VERIFICADA** em navegador; a leitura do código é inequívoca.
Correção: `useRef` de timeout com debounce de ~400 ms + descartar resposta de requisição
mais antiga que a última emitida.

### 4. Erro de login não é anunciado por leitor de tela

`src/pages/AuthPage.tsx:231,244,281`

O `<p>` do erro tem `id="email-error"` e **nada referencia esse id**; o
`<Input id="auth-email">` não tem `aria-invalid` nem `aria-describedby`; o `<p>` não tem
`role="alert"`. O erro de senha (`:281`) nem id tem. A tela irmã
`src/pages/ResetPasswordPage.tsx:205-206,218` já faz certo — é copiar de lá.
Efeito: quem usa leitor de tela não consegue entrar e não sabe por quê.

### 5. Botão "Salvar" do canvas grava 5 nós fixos, não o que está na tela

`src/components/workflows/WorkflowCanvasTab.tsx:36-50,53-54,217` · `WorkflowCanvas.tsx:222-224`

Já consta em `docs/auditoria-funcionalidades-2026-11/05-workflows-automacao-eval.md:37`.
Reverificado no HEAD: idêntico. `<WorkflowCanvas />` é renderizado **sem props** e lê o
store; `handleSave` é só `store.markClean()`. O autosave de 3 s e o badge "Salvo no
banco" (`:182`) confirmam gravação do dado fixo. Fica aqui porque é **perda de trabalho
do usuário**, não cosmético.

### 6. Aba "Mockup de Produto" devolve 400 em 100% dos cliques

`src/pages/AIStudioPage.tsx:455-459` · `supabase/functions/product-mockup/index.ts:88,182,225,264`

Já consta em `docs/auditoria-2026-12-14/detalhe/E05.md:86`. A tela manda `image_url`; as
quatro ações da edge exigem base64. O tradutor existe e está morto:
`pedidoMockup`/`baixarComoBase64` (`src/lib/aiStudio/contratoEdge.ts:105,52`) só é
importado por teste.

```ts
const { base64 } = await baixarComoBase64(imageUrl);
const { fn, body } = pedidoMockup(action, base64, { prompt });
invoke(fn, body);
```

### 7. Dois contratos de edge que o front já viola hoje

- `src/pages/SmolagentPage.tsx:324` monta o corpo **sem `action`** (obrigatório no schema
  desde sempre) e com `agent_id: 'default'`, que não é uuid e vai direto para INSERT em
  `agent_traces.agent_id`. O modo stream do agente está quebrado.
- `src/services/voiceAgentService.ts:54-57` manda `agent_id: string | null` e o schema é
  `.uuid().optional()` sem `.nullable()`: sessão de voz sem agente é recusada.

---

## P1 — alto

### Segurança no browser

**`href` montado com valor do banco, sem checagem de esquema** — `src/pages/VendorsPage.tsx:720`
`<a href={vendor.website}>` com o campo vindo de um `<Input>` sem validação (`:532`) e
submit em `:443`. React 18 **não bloqueia** `javascript:` em `href` — só avisa, e só em
dev. **14 pontos** com o mesmo padrão: `VendorsPage.tsx:720,1070`,
`ChangeManagementPage.tsx:761`, `SearchPage.tsx:159`, `SkillHarvestPage.tsx:841`,
`OpenclawTemplatesPage.tsx:199`, `SBOMPage.tsx:243`, `VulnerabilitiesPage.tsx:148`,
`FineTuningPage.tsx:610`, `knowledge/VectorSearchResults.tsx:166`,
`slo/DrilldownAuditPanel.tsx:194`, `skills/SkillAttributionBadge.tsx:58`.
`src/lib/sanitize.ts` cobre HTML mas **não tem helper de URL**.

```ts
// src/lib/sanitize.ts
const PROTOCOLOS_OK = new Set(['http:', 'https:', 'mailto:']);
export function safeHref(valor?: string | null): string | undefined {
  if (!valor) return undefined;
  try {
    return PROTOCOLOS_OK.has(new URL(valor, location.origin).protocol) ? valor : undefined;
  } catch {
    return undefined;
  }
}
```

Exige escrita autenticada, por isso Alto e não Crítico. O repo já tem plugin próprio
(`eslint-plugins/nexus-design.js`), então uma regra contra `href={}` dinâmico é barata.

**`DbRow = any` fura o gate de CI mais forte do repo, em 54 arquivos** — `src/types/dbRow.ts:19`
Um `eslint-disable` (`:18`) publica `any` como tipo nomeado. O próprio arquivo afirma em
`:10-12` que os campos críticos "devem ser validadas via Zod nas fronteiras" — **medido:
zero dos 54 importa `zod`**. É o mecanismo que deixa nascer de novo o bug de
`securityService.ts:371-398`, já registrado em `ESTADO-ATUAL.md` §5.3.
Correção que cabe numa PR: pôr o arquivo no ratchet
`scripts/ci/implicit-any-ratchet.mjs` com baseline 54.

**Exportador Langfuse: selo "ATIVO" sem verificação, destino fora do `connect-src`** — `src/lib/tracing/tracingExporters.ts:43`
`fetch(`${langfuseConfig.url}/api/public/ingestion`)`, padrão `https://cloud.langfuse.com`;
o `connect-src` de `vercel.json` não lista nenhum host Langfuse. O erro cai num `catch`
que só faz `logger.error` (`:67-68`) e o badge vem só de `cfg.enabled && !!cfg.publicKey`
(`:87`). **NÃO VERIFICADO em navegador** — o bloqueio é inferência do header medido.
`docs/auditoria-estado-2026-08/09-integracoes.md:54` registra _outra_ causa (401 por
secret vazia); a barreira de CSP vem antes e não consta.

**`VITE_LANGFUSE_SECRET_KEY` em `.env.example:62`** — nenhum código lê a variável (0
ocorrências de `LANGFUSE` em `src/`), então hoje é armadilha. Nenhum guard pega:
`check-bundle-secrets.mjs` só decodifica JWT e reprova `role=service_role` (um `sk_…`
passa) e `check-env-vars.mjs` só checa `src/` → `.env.example`, nunca o inverso.

### Performance

**198 KB gzip de recharts+reactflow no bundle inicial de toda rota, inclusive `/auth`** — `vite.config.ts:111-116`
Causa-raiz achada e **correção verificada por build**: o helper
`@oxc-project+runtime/helpers/esm/defineProperty.js` (exigido por `ErrorBoundary`, classe
com campo de classe, `src/components/shared/ErrorBoundary.tsx:51`) foi alocado dentro do
chunk `vendor-charts`; o grupo `vendor-boot` cobre `vite/preload-helper` mas não o runtime
do oxc. Adicionar `id.includes('@oxc-project')` ao `test` derruba o payload inicial de
**529.469 → 331.143 B gzip (−37,5%)**, com total do bundle inalterado.
`node scripts/check-bundle-size.mjs` passa verde porque `bundle-budget.json` mede teto
por chunk, não quem está no grafo inicial.

**`/security` baixa `security_alerts` sem `.limit()` e renderiza tudo** — `src/components/security/SecurityMonitoringPanel.tsx:70-80,176`
**5.998 linhas medidas em produção**. O caminho correto já existe e não é usado:
`src/services/securityService.ts:146-152`, com `.limit(50)`.

**`SLODashboard` re-renderiza árvore de 2.768 linhas 1×/s** — `src/pages/SLODashboard.tsx:672,720`
`setInterval(setNowTick, 1000)` com **zero `useMemo` e zero `memo`** no arquivo;
`chartData` (`:720`) é array novo a cada render, o que invalida o `useMemo` interno de
`LightAreaChart` e reconstrói o SVG por segundo.

**18 services de GRC drenam a tabela em páginas de 50, em série, sem teto** — `for (let from=0;;from+=GRC_PAGE_SIZE)` com `await` no laço; **15 de 19** páginas com `<TableBody>` não paginam. Latente hoje (`vulnerability_findings` = 166 linhas), linear com o volume.

**`AssetInventoryPage.tsx:258-260` busca a lista completa duas vezes em série** após registrar uma auditoria, só para achar um registro que já estava em memória.

### Acessibilidade

**Toggles de sandbox não expõem estado nenhum** — `src/components/workflows/sandbox/SandboxFields.tsx:42`
`ToggleField` é `<div role="button">` sem `role="switch"`/`aria-checked`: "Acesso à Rede",
"Escrita em Disco" e "Acesso ao Shell" (`SandboxExecutionPanel.tsx:409,416,423`) não dizem
se estão ligados. A etapa 298 corrigiu Runtime/Linguagem/Limites no mesmo painel e deixou
os toggles de fora porque moram no helper extraído. São permissões de execução de código.

**33 interruptores sem nome no Agent Builder** — `src/components/agent-builder/ui/ToggleField.tsx:13,17,20`
Rótulo é `<span>` solto e o `<Switch>` Radix vai sem `id`/`aria-label`/`aria-labelledby`.
**Um arquivo resolve os 33.**

**Outros oito** — `ui/command.tsx:26` (busca global Ctrl+K é `DialogContent` sem
`DialogTitle`, único diálogo nessa situação); `shared/OnboardingTour.tsx:143` (sem
`aria-modal`, foco inicial, armadilha ou retorno — montado em toda página);
`shared/KeyboardShortcutsDialog.tsx:55` (backdrop `role="button"` sem nome no Tab);
`datahub/DataHubExplorerTab.tsx:374` (card do modal é `role="button"` com `<Button>`
dentro); `ui/table.tsx:44` (**0 de 171** `TableHead` com `scope`, 182 de 200 `<th>` à mão
sem `scope`, **0** `<TableCaption>`); `knowledge/IngestionConfigPanel.tsx:72` (Slider,
Switch e Textarea sem nome); `workflows/WorkflowListTab.tsx:90` (botão de **excluir**
invisível até o hover e sem nome — 33 `opacity-0 group-hover` no repo, só 4 com
equivalente de foco); `agents/AgentCard.tsx:160` (**47** `<button>` nativos só-ícone sem
nome, que a catraca de CI não vê: ela cobre só `<Button size="icon">`, `<SelectTrigger>`
e `<TabsTrigger>`).

### SEO e títulos

**101 das 152 rotas abrem a aba com o mesmo nome; rotas públicas nunca passam pelo hook** — `src/hooks/use-document-title.ts:4-25,47`
`routeTitles` tem 22 entradas para 152 `path=`; cruzamento programático → **101
caminhos** no fallback `document.title = APP_NAME`. E `useDocumentTitle()` só é chamado em
`AppLayout.tsx:97`, que só monta dentro de `AuthGuardLayout` (`App.tsx:214`) — as 7 rotas
públicas (`/auth`, `/reset-password`, `/share/n`, `/help/:slug`) ficam com o `<title>`
estático. Prova de que é bug: `use-document-title.ts:23` tem `"/auth": "Login"`,
mapeamento que nunca dispara.

### Integração

**Três galerias que parecem clicáveis e não têm handler** — `QueueMonitorPanel.tsx:66`,
`CronSchedulerPanel.tsx:288`, `WebhookManagerPanel.tsx:177`. Dos 54 `cursor-pointer` sem
handler do front, as outras 51 são `<label>`/`<summary>`/`Slider`/`CommandItem`,
legítimas — estas três são as únicas que prometem ação.

**Fila, webhook e agendamento não podem ser criados nem pausados por nenhuma tela** —
`queueManagerService.ts:34,75,83,91,133` · `webhookTriggerService.ts:152,226,235,241,284` ·
`cronSchedulerService.ts:314,317`. `createQueue`, `pauseQueue`, `resumeQueue`,
`deleteQueue`, `enqueueBatch`, `createWebhook`, `revokeWebhook`, `regenerateSecret`,
`deleteWebhook`, `testWebhook`, `pauseSchedule`, `resumeSchedule` só têm chamador em
`src/test/servicos-nao-engolem-erro.test.ts`. Por isso as três abas ficam
permanentemente em "Nenhum webhook configurado" / fila vazia.

**Erro virando "está vazio"** — `SyntheticMonitoringPage.tsx:149`
(`getWorkspaceId().catch(() => {})` → `workspaceId` nulo → query `enabled: false` →
EmptyState falso; e o botão "Criar" não é guardado por `workspaceId`, manda
`workspace_id: workspaceId!` em `:162`) e `VoiceAgentsPage.tsx:63,71` (lista de agentes e
histórico engolidos; o KPI "Sessões" vira 0 em vez de "indisponível").
São 5 `catch` vazios em todo o front: estes 3 e 2 descartes legítimos de `audioCtx.close()`.

**Ingestão de RAG duplicada e cruzando projetos** — `src/components/knowledge/KnowledgeBaseDetail.tsx:117-153`
Insere em `documents` pelo client de **auth** (import dinâmico dentro do handler) e chama
`rag-ingest` por `fetch` cru em `VITE_SUPABASE_URL`, enquanto o caminho oficial
`createDocumentWithIngest` (`knowledgeService.ts:394`, com `supabaseExternal` + trace)
está morto. Hoje funciona porque as duas env apontam para o mesmo projeto; no dia em que
divergirem, o documento nasce num banco e a indexação roda no outro.

---

## P2 — médio

- **511 `<Label>` órfãos de 694** (só 178 com `htmlFor`); piores: `BCPPage` 20,
  `IRPlaybooksPage` 19, `ExecutionBuilder` 16.
- **Selo "Verified" verde fixo em toda linha de trace** — `DashboardPage.tsx:471` —
  inclusive quando `level === 'error'` pinta a bolinha de vermelho.
- **28 `aria-label` em elemento genérico**, ignorados pela tecnologia assistiva, incl.
  `AppSidebar.tsx:348` (`Sidebar` rende `<div>`).
- **Força de senha só por cor** — `auth/PasswordStrength.tsx:19`, sem `progressbar` nem
  `aria-live`.
- **Todo diálogo fecha com botão chamado "Close"** num app PT-BR —
  `ui/dialog.tsx:47`, `ui/sheet.tsx:62`.
- **`<tr onClick>` sem equivalente de teclado** — `SLODashboard.tsx:2673`: selecionar
  agente no ranking só com mouse.
- **`return` inalcançável no hook central do AI Studio** — `AIStudioPage.tsx:73-74`; duas
  linhas de `return` seguidas. `npx eslint` sai limpo: `no-unreachable` não está ligado.
- **131 funções exportadas de `src/services/` sem nenhum chamador** — concentrações:
  `agentHandoffService` (8 de 10), `postmortemService` (7), `notificationEngineService` (5),
  `credentialVaultService` (4), `deploymentsService` (4), `retryEngineService` (4),
  `rbacService` (`assignRole:197`, `removeRole:221`). `ESTADO-ATUAL.md` §8 conta 5
  _services_ inteiros órfãos — no HEAD só `middlewarePipelineService` segue assim; o
  problema migrou para função solta.
- **`inviteMember` e `insertWorkspaceMember` são a mesma RPC duplicada** —
  `teamsService.ts:79` vs `:214`; só a segunda é usada, e o toast "Convite enviado"
  (`InviteMemberDialog.tsx:44`) não dispara e-mail nenhum.
- **`DataStoragePage.tsx:9-14,33`** — latências literais (12ms/5ms/45ms/1ms/8ms/3ms) sob
  "Latência típica" e `status:'active'` fixo inclusive para Object Storage (0 buckets);
  `{stats && ...}` esconde erro da query sem loading nem erro.
- **ADR-006: 32 arquivos de produção fazem `from()`/`rpc()` pelo client de auth**
  (~85 chamadas; topo: `PentestPage` 7, `AgentWorkflowsPage` 6,
  `AgentInstalledSkillsPage` 6). `docs/auditoria-2026-12-14/detalhe/B3a.md:110` registra
  "~16"; o ratchet `scripts/ci/adr006-baseline.json` não barra nenhum.
- **CSP não barra script injetado** — `vercel.json`: `script-src 'self' 'unsafe-inline'
'unsafe-eval'`. Três origens de terceiro ainda podem executar script:
  `cdn.gpteng.co`, `*.lovable.app`, `*.lovable.dev` — e **nada** em `index.html` nem em
  `src/` carrega `gpteng`; `componentTagger` é dev-only (`vite.config.ts:60`).
- **`og:image` em bucket de terceiro** — `index.html:65,76` apontam para um screenshot do
  pipeline de preview do Lovable em `pub-…r2.dev`; `public/` não tem imagem de OG.
  Reachability **NÃO VERIFICADA** (host recusado pelo proxy desta sessão, 403).
- **5 formatadores de dólar divergentes para a mesma métrica** — `BudgetsPage.tsx:67`
  (`$1,234.50`), `CostOptimizerPage.tsx:22` (`$1234.50`),
  `AgentExperimentsPage.tsx:64` (`$1234.5000`), `BrainModule.tsx:29` (`$1234.5`),
  `CostEstimateCard.tsx:14`. Não há módulo de moeda em `src/lib/`.
- **`SLODashboard` é um componente único de 2.506 linhas** (`:262` a `:2768`), 9
  `useEffect`, três responsabilidades. 39 das 141 páginas e 71 componentes passam de 500
  linhas. Primeiro corte barato: mover as 8 funções puras `readStored*`/`parse*Param`
  (`:73-165`) para `src/lib/slo/`.
- **`public/robots.txt` libera tudo**; o que vale aqui é `Disallow: /auth` e
  `Disallow: /share/`. Sitemap **não** resolveria: `vercel.json` reescreve tudo para
  `index.html` e, sem SSR, entregaria ao crawler o shell vazio.

---

## Riscos

1. **O gate de CI não vê nada desta auditoria.** `npx eslint` rodado sem `--fix` em 14
   arquivos com defeito confirmado: **0 achados**. Lighthouse não barra nada
   (`ci.yml:363` com `continue-on-error: true`, todas as assertions de
   `lighthouserc.json` em `warn`, medindo só `/` e `/auth` — nunca `/help/:slug`, a
   única rota que precisa de SEO). Supressões de ESLint **já são** barradas
   (`lint-ratchet.mjs:203` lê `suppressedMessages` contra baseline) — isso não é gap.
2. **Custo.** Cada falha do motor de workflow cobra LLM por nó, em silêncio (P0 nº 2), e
   cada arrasto de nó gera uma rajada de UPDATE (P0 nº 3).
3. **Perda de trabalho.** O canvas de workflow salva dado fixo sobre o desenho do
   usuário (P0 nº 5).
4. **Divergência de ambiente.** A ingestão de RAG só funciona porque
   `VITE_SUPABASE_*` e `VITE_EXTERNAL_SUPABASE_*` apontam para o mesmo projeto.
5. **Documento desatualizado.** `docs/auditoria-design/AUDITORIA.md:540` afirma que "só
   `form.tsx` põe `aria-invalid`, e ninguém o importa" — não vale mais: 13 arquivos usam
   `aria-invalid` hoje. Corrigir no mesmo PR de qualquer item de a11y.

---

## Verificado e correto (para não gastar etapa)

**Arquitetura e fiação** — 141 páginas × 141 `lazy()`, nenhuma órfã nem caminho quebrado;
**zero** `<Button>` sem ação (26 candidatos, todos `trigger=` de dialog); zero TODO/FIXME/
"em breve" em comentário; zero import nomeado não usado; os 6 `<form>` têm `onSubmit` com
`preventDefault`; nenhum filtro declarado e não aplicado; as 70 edges invocadas por nome
existem; as 206 tabelas/views de `from()` existem nas migrations; nenhum hook órfão;
nenhuma mutation anuncia sucesso sem atualizar estado; as 22 peças criadas depois de
14/12 estão todas montadas, com rota e entrada de menu.

**Segurança** — os 4 `dangerouslySetInnerHTML` estão cobertos (`toSafeHtml`,
`sanitizeDocumentHtml`, escape antes de markdown); `sanitize.ts` é DOMPurify com 3 perfis;
zero `innerHTML`/`eval`/`new Function`/`document.write`; `react-markdown@10` sem
`rehype-raw` nos 4 usos; `postMessage` só em `BroadcastChannel` same-origin; zero open
redirect; **todas** as 20 ocorrências de `target="_blank"` têm `rel`, e os 5 `window.open`
passam `noopener,noreferrer`; nenhum token de auth em storage (exceção consciente e
documentada: passphrase E2EE em `sessionStorage`, `e2eeService.ts:71`); `service_role` só
em comentário; zero `@ts-ignore`; `public/sw.js` não cacheia nada autenticado;
`index.html` tem `lang`, `title`, `description`, `canonical`, favicon, manifest, OG,
Twitter card e JSON-LD válidos.

**Performance** — code splitting de rota completo; shim do `lucide-react` (vendor-icons
27.888 B contra teto de 154 KB); tree-shaking de `date-fns` (vendor-date 7.758 B);
defaults do React Query (`staleTime` 5 min, `refetchOnWindowFocus: false`); prefetch de
rota no hover do `NavLink` + idle; fontes com `display=swap` e preload; `AuthContext`
memoizado; **zero** avisos de `exhaustive-deps`. A nota de `docs/qa/04-PLANO.md` sobre
"as 18 chaves de `routePrefetch` apontam para caminhos antigos" **está desatualizada**:
hoje são 65 chaves, com teste de consistência em
`src/test/route-prefetch-consistency.test.tsx`.

---

## Já documentado, reconferido no HEAD

Contraste por opacidade e textos de 8–11px (`docs/auditoria-design/AUDITORIA.md:351,325,897`)
— reconferido com os tokens de `src/index.css:31,95`: `/60` = 4,28:1 escuro e 3,02:1 claro;
`/40` = 2,56:1 e 1,99:1. Botões só-ícone sem nome (`AUDITORIA.md:1079`).
`AgentCard` hover/nome/bolinha/métricas inventadas (`AUDITORIA.md:156`) — as métricas de
fallback seguem no HEAD: `AgentCard.tsx:194,202,210` exibe `{metrics.calls || '1.2k'}`,
`|| '98'`%, `|| '240'`ms. `ui/form.tsx` órfão (`docs/qa/01-INVENTARIO.md:1309`).
`VoiceTelephonyPage`, `ObservabilityOTelPage:107`, `SkillsMarketplacePage:231`,
`ConnectorRegistryPanel`.

## Frente 5 — leitura integral das páginas que as 4 frentes anteriores não abriram

Detalhe em `01-PAGINAS-RESTANTES.md`: 42 páginas lidas na íntegra, 67 achados brutos,
**51 confirmados** por refutador independente (1 P0, 8 P1, 42 P2).

O P0: **a Arena nunca funcionou** — `src/pages/AgentArenaPage.tsx:79` lê `judgement.text`
e o `llm-gateway` responde `content` (`supabase/functions/llm-gateway/index.ts:1764`), então
toda batalha termina em `TypeError` depois de pagar 3 chamadas de LLM.

Os P1 em uma linha cada:

- `AgentBuilder.tsx:164` — falha ao carregar um agente mantém o anterior na tela e o save grava por cima dele.
- `BudgetsPage.tsx:274` — orçamento diário e semanal nunca registra consumo: o trigger só soma em `monthly`.
- `MCPServersPage.tsx:73` — KPI de ferramentas sempre 0: a tela lê `tools`, o registro grava `tools_discovered`.
- `DashboardPage.tsx:65` — falha de leitura vira "você ainda não tem agentes".
- `ChatWithAgentPage.tsx:153` — no celular, voltar para a lista cai de volta na conversa.
- `AgentEvalsPage.tsx:305` — detalhe de execução recém-disparada fica em spinner para sempre.
- `FineTuningPage.tsx:261` — "Dataset preparado" com toast de sucesso mesmo quando a edge diz que falhou.
- `AgentTemplatesPage.tsx:81` — skills do template anterior vão para o agente errado.

**Limite desta frente, registrado:** a lista de entrada tinha 99 nomes e **59 não existem**
no repositório (foi montada por nome de rota, não por `ls src/pages/`). Das 141 páginas reais,
102 seguem sem leitura integral.

## Achado da revisão adversarial das correções desta sessão

Dois mundos paralelos na mesma tela de workflows, medido em 26/12/2026:
`WorkflowCanvasTab.tsx:53-54` guarda `canvasNodes`/`canvasEdges` em `useState` e é
isso que `saveCanvas` (`:66`) e o autosave de 3s persistem; `<WorkflowCanvas />`
(`:218`) é renderizado **sem props** e lê/escreve só o zustand `useWorkflowStore`.
Os dois estados nunca se encontram.

Consequência: o que o usuário desenha no canvas — agora que ligar blocos funciona —
**não chega ao banco**. Salvar grava os 5 nós e 5 arestas fixos de
`WorkflowCanvasTab.tsx:36-50`.

Pior: esses 5 nós são dos tipos `planner`, `researcher`, `retriever`, `critic` e
`executor`, e **nenhum deles existe em `NODE_TYPES`** (`src/components/workflows/nodes/index.ts:10-31`).
Ou seja, o que está gravado hoje em `workflows`/`workflow_steps` por esta tela é de
tipos que o próprio canvas não sabe desenhar — carregar um desses workflows no canvas
quebra em `NODE_TYPES[data.type].icon`. Ligar os dois estados exige, antes, decidir o
vocabulário de tipos; não é fiação de dez linhas.

## Frente 6 — segunda leva de páginas

Detalhe em `02-SEGUNDA-LEVA.md`: 107 achados brutos, **79 confirmados** por refutador
(4 P0, 22 P1, 28 P2, 25 P3).

Os quatro P0:

- `src/pages/SLODashboard.tsx:465` — abrir `/observability/slo` sem query string, com preferência salva, entra em re-render perpétuo: dois efeitos de sincronismo URL⇄estado usam defaults diferentes. A tela nunca sai do skeleton.
- `src/pages/SkillHarvestPage.tsx:266` — varredura que falhou em todos os lotes é anunciada como concluída **e apaga o ponto de retomada**.
- `src/pages/AgentsPage.tsx:188` — arquivar ou excluir agentes em lote avisa sucesso mesmo quando a RLS não deixou tocar em nada.
- `src/services/skillbookAuditService.ts:96` — embed sem FK quebra três abas e a tela mostra "sem dados".

**Cobertura real, medida pelos caminhos que os próprios agentes declararam:** 54 das 141
páginas lidas na íntegra somando as frentes 5 e 6. As duas frentes tiveram a lista de entrada
digitada à mão no script; a frente seguinte recebe a lista por `args`, calculada em disco.

## Frente 7 — as 87 páginas que faltavam, e o fechamento da cobertura

Detalhe em `03-ULTIMAS-87-PAGINAS.md`: 169 achados brutos, **140 confirmados** por refutador
(5 P0, 46 P1, 61 P2, 28 P3). Lista de entrada vinda por `args`, calculada em disco.

**Cobertura final, medida pelos caminhos que os próprios agentes declararam: 141 das 141
páginas de `src/pages` lidas na íntegra** (frentes 5, 6 e 7). Nesta frente: 87 esperadas,
87 lidas, 0 não lidas.

Total confirmado nas três frentes: **270 defeitos** (10 P0, 76 P1, 131 P2, 53 P3).

### O P0 que não estava numa página: todo 200 das edges chegava como texto

`supabase/functions/_shared/cors.ts:158-160` serializava o corpo **duas vezes** no caminho de
sucesso: `JSON.stringify(data)` e, logo depois, `JSON.stringify` do resultado. O
`response.json()` do supabase-js faz **um** parse
(`node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:284`), então toda chamada
de sucesso devolvia a string `"{...}"` no lugar do objeto — `data.campo` é `undefined`.
Alcance medido: **37 edges, 85 pontos de retorno de sucesso**.

Era anterior a esta sessão: o código é idêntico em `origin/main` e nasceu no commit `cc9550f`
(PR #476). Corrigido aqui porque está no mesmo módulo do contrato de erro e porque "payload
válido produz resposta consistente" era justamente o pedido. Seis casos novos em
`contract-schemas_test.ts` cobrem 200/201/202/400/422/500; repondo a serialização dupla, três
deles falham.

## Frente 8 — camada de dados e bibliotecas: a causa de o banco estar vazio

Detalhe em `04-CAMADA-DE-DADOS.md`: 371 arquivos lidos na íntegra (`services`, `hooks`,
`stores`, `contexts`, `lib`, `types`, raiz de `src`, clients), 218 achados brutos,
**141 confirmados** (17 P0, 33 P1, 55 P2, 36 P3).

### A escrita do front nunca passou pela RLS

Dezenas de `insert` montam o payload **sem `workspace_id`** (muitos também sem `user_id`),
enquanto a policy de INSERT exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))`.
A coluna é nullable, **sem default**, e em geral sem trigger que a preencha: `42501` em toda
chamada. **47 arquivos** confirmados nessa classe.

Medido por mim no banco de produção (somente leitura), não herdado dos agentes: **30 das 31
tabelas citadas** têm policy de INSERT que cita `workspace_id`; em **todas as 31** a coluna não
tem default; **27 das 30** estão vazias em `pg_stat_user_tables` (as exceções:
`collections` 2, `document_ingestions` 2, `chat_threads` 1).

Isto é a causa mecânica do que o `ESTADO-ATUAL.md` §2.2 registra como sintoma — 210 de 215
tabelas vazias. Não é falta de uso: é que o caminho de escrita é recusado desde sempre, e as
telas anunciam sucesso por cima.

A correção não é espalhar `workspace_id` por 47 arquivos: é escolher entre trigger
`BEFORE INSERT` por tabela, `default` na coluna, ou um wrapper único no client. Mudança de
arquitetura de dados — decisão do dono, por isso não foi feita aqui.

## Frente 9 — os 574 componentes, e o fechamento da auditoria

Detalhe em `05-COMPONENTES.md`: 574 esperados, 574 lidos, 0 sem declaração. 378 achados
brutos, **266 confirmados** (9 P0, 48 P1, 109 P2, 100 P3). A classe de escrita barrada pela
RLS reaparece em **46 componentes** que gravam direto, sem passar por service.

## Cobertura total e placar final

| Camada                                        | Arquivos  | Lidos     | Confirmados |
| --------------------------------------------- | --------- | --------- | ----------- |
| `src/pages`                                   | 141       | 141       | 270         |
| `src/services`, `hooks`, `stores`, `contexts` | 245       | 245       | 114         |
| `src/lib`, `types`, raiz, clients             | 126       | 126       | 27          |
| `src/components`                              | 574       | 574       | 266         |
| **Total**                                     | **1.086** | **1.086** | **677**     |

São todos os arquivos `.ts`/`.tsx` de `src` fora de `src/test`. Nenhuma camada ficou de fora,
e nenhuma lista de entrada foi digitada à mão depois da frente 6.

**677 defeitos confirmados** por refutador independente: **35 P0**, 150 P1, 251 P2, 190 P3.
1.192 achados brutos, 515 derrubados na refutação (43%). 157 agentes de leitura e refutação,
0 erros de agente.

### Os três fatos que decidem o que fazer primeiro

1. **A escrita do front nunca passou pela RLS** (93 arquivos entre services e componentes).
   Medido no banco: 30 de 31 tabelas exigem `workspace_id` no INSERT, nenhuma tem default,
   27 de 30 estão vazias. Enquanto isso não mudar, nenhuma correção de tela produz dado.
2. **Erro tratado como vazio é o padrão da casa, não exceção.** Dezenas de `useQuery` sem
   `isError` e de `catch` que devolvem `[]` fazem falha de RLS virar "você ainda não tem X" e
   KPI zerado virar medição. Vários `QueryErrorState` já montados na tela são código morto
   porque a `queryFn` engole o `error`.
3. **Número inventado aparece como métrica em pelo menos uma dúzia de telas** (Chaos Lab,
   Rate Limiting, Prompt Editor, Maturity Score e outras), sem nenhuma fonte de dados por trás.

---

## Fechamento: o repositório inteiro, lido

As frentes 10 a 13 fecharam a leitura do que faltava depois de `src/`. Nenhum arquivo amostrado:
cada lote declarou o que leu e o que não leu, e os números abaixo são a soma dessas declarações.

| Camada                                    | Arquivos  | Lidos     | Confirmados | Documento        |
| ----------------------------------------- | --------- | --------- | ----------- | ---------------- |
| `src/pages`                               | 141       | 141       | 270         | `01`, `02`, `03` |
| `services`, `hooks`, `stores`, `contexts` | 245       | 245       | 114         | `04`             |
| `lib`, `types`, raiz, clients             | 126       | 126       | 27          | `04`             |
| `src/components`                          | 574       | 574       | 266         | `05`             |
| `supabase/functions` (89 edges)           | 154       | 154       | 101         | `06`             |
| `supabase/migrations`                     | 446       | 446       | 121         | `07`             |
| `scripts/`                                | 97        | 97        | 46          | `08`             |
| `src/test`, `e2e`, `tests`                | 412       | 412       | 109         | `09`             |
| **Total**                                 | **2.195** | **2.195** | **1.054**   |                  |

1.054 defeitos confirmados de 1.929 brutos: 875 derrubados pelos refutadores (45%). 295 agentes, 0 erros.

### O que a leitura completa mudou no diagnóstico

Antes das frentes 10 a 13, a hipótese era "o front grava sem `workspace_id` e por isso o banco está
vazio". As três camadas de baixo mostraram que o problema é mais fundo e tem **três andares que se
escondem um atrás do outro**:

1. **A migration não prova que o objeto existe.** `20261126234500_objetos_raiz_tipos_e_colunas.sql:20`
   engole qualquer erro de DDL e registra a migration como aplicada. Daí a FK de
   `agent_installed_skills` apontar para `skill_registry_old` enquanto o arquivo declara
   `skill_registry` — e o embed do front levar PGRST200.
2. **O guard não prova que o guard funciona.** `scripts/ai-context/gerar.mjs` nunca marca automação
   morta, não varre `.sql`/`.sh` atrás de segredo, e conta 281 blocos de DDL literal como "dinâmico".
   O `banco.json` que o `AGENTS.md` manda ler antes de qualquer SQL subestima as policies.
3. **O teste não prova que o código funciona.** 1.011 linhas de teste do gateway de LLM não importam
   nada de produção e afirmam sobre uma cópia já desatualizada — inclusive sobre uma função que foi
   removida do código real.

Os três andares têm a mesma forma: **um registro de que algo foi verificado, sem a verificação.**
É o que o `ESTADO-ATUAL.md` §2.2 mede como sintoma (210 de 215 tabelas vazias) e não explicava como
causa.
