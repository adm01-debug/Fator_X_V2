# Auditoria — frente 13: os 412 arquivos de teste

Todo `src/test`, `e2e` e `tests` lido na íntegra. O alvo aqui não é o código de produção:
é **o teste que mente** — o que passa verde sem cobrir nada.

- **413 caminhos no lote, 412 lidos, 1 sem declaração** — e esse 1 não é um teste:
  `e2e/__screenshots__/visual.spec.ts` é um **diretório** de snapshots do Playwright com 4 PNGs.
  O teste de verdade é `e2e/visual.spec.ts`. Cobertura real: 412 de 412.
- 169 achados brutos → **109 confirmados** (60 derrubados), 7 altos.
- 32 agentes, 0 erros. Cada achado teve de passar pela pergunta da mutação: _se eu quebrar o
  comportamento no código de produção, este teste ainda passa?_

## O pior caso: 1.011 linhas que testam uma cópia morta do gateway de LLM

`src/test/llm-gateway-providers.test.ts:6`

Confirmei eu mesmo: o único import do arquivo é `vitest`. As 1.011 linhas reimplementam
`normalizeOpenAIResponse`, `mapToLovableModel`, `HF_FREE_MODELS`, `validateRequest`, `redactPII` e
`detectInjection` **dentro do próprio teste** e afirmam sobre essas cópias. Nenhuma asserção toca
`supabase/functions/llm-gateway/`.

A cópia já divergiu, e ninguém percebeu:

|                                       | pool de fallback                                |
| ------------------------------------- | ----------------------------------------------- |
| teste `:41`                           | `mistralai/Mistral-Small-24B-Instruct-2501`     |
| produção `providers/huggingface.ts:9` | `mistralai/Mistral-Small-3.1-24B-Instruct-2503` |

Os casos `contém 5 modelos` e `não tem duplicatas` passam mesmo assim. Pior: os casos de
`validateRequest` descrevem código que foi **removido** — `llm-gateway/index.ts:45` diz
`Validation logic removed — now using parseBody with LLMGatewayContracts`.

Cinco desses casos afirmam o contrato **inverso** ao que a produção aplica. O mais caro:
o teste diz que `max_tokens` é limitado a 32000; `_shared/contracts.ts:87` aceita até 128000.
Quem lê o teste para estimar custo por chamada erra por 4x.

Fica descoberto exatamente o que o arquivo diz cobrir: validação de corpo, redação de PII e
detecção de injection do gateway de LLM em produção.

## P1 — alto

### cost-calculator.test.ts: o teste "returns cost calling edge function" nunca chama a edge — o mock nao tem `functions`

`src/test/cost-calculator.test.ts:33`

**Defeito.** O mock de `@/integrations/supabase/externalClient` (linhas 33-46) expoe SO `from`. O servico chama `supabaseExternal.functions.invoke('cost-calculator', ...)` em costCalculatorService.ts:113 — `.functions` e `undefined`, o acesso lanca TypeError dentro do `try`, e o `catch` da linha 136 cai no calculo LOCAL de fallback. Todas as 9 asserções de custo passam pelo fallback. O `functions.invoke` que o teste de fato mocka (linhas 77-94) esta no client de auth `@/integrations/supabase/client`, que o servico sequer importa (costCalculatorService.ts:13 importa apenas o externalClient).

**O que fica descoberto.** Mudar o contrato da resposta da edge (ex.: `data.breakdown.inputCost` -> `data.breakdown.input_cost`), quebrar o parse, ou apagar a edge `cost-calculator` inteira: a suite continua 100% verde. Fica descoberto todo o caminho real de custo — o valor em USD/BRL que o usuario ve ANTES de executar um workflow (estimateWorkflowCost -> calculateCost) e o mapeamento dos campos da edge. Em producao, se a edge falhar, o fallback usa preco default embutido (3.0/15.0 por 1M em costCalculatorService.ts:140-141) sem nenhum aviso.

**Evidência.** src/test/cost-calculator.test.ts:33-46 `vi.mock('@/integrations/supabase/externalClient', () => ({ supabaseExternal: { from: vi.fn(...) } }))` — sem `functions`. | src/services/costCalculatorService.ts:113 `const { data, error } = await supabaseExternal.functions.invoke('cost-calculator', {`. | Execucao medida (`npx vitest run src/test/cost-calculator.test.ts --reporter=verbose`): `[ERROR] Failed to call cost-calculator edge function in costCalculatorService | {"error":"Cannot read properties of undefined (reading 'invoke')","stack":"TypeError ... at Module.calculateCost (/home/user/Fator_X_V2/src/services/costCalculatorService.ts:113:62) at /home/user/Fator_X_V2/src/test/cost-calculator.test.ts:149:21"}` seguido de `✓ ... > returns cost calling edge function 1ms`. | O numero 0.018 que a linha 151 afirma vem do fallback: pricingRows 0.003/0.015 (test:26-29) -> getModelPricing x1000 (service:50-51) -> /1000 (service:140-141).

**Correção.** Mover o mock de `functions.invoke` para o `externalClient` (o client que o servico usa) e afirmar `expect(invoke).toHaveBeenCalledWith('cost-calculator', { body: { model: 'anthropic/claude-sonnet', inputTokens: 1000, outputTokens: 1000 } })`. Acrescentar um caso que prove o fallback de proposito (invoke rejeitando) separado do caso que prova a edge.

**Refutador.** Conferi os dois lados e executei. src/test/cost-calculator.test.ts:33-46 mocka `@/integrations/supabase/externalClient` com SO `from` (sem `functions`); o `functions.invoke` mockado esta em :77-94 no client de auth `@/integrations/supabase/client`. src/services/costCalculatorService.ts:13 importa apenas `supabaseExternal` e :113 chama `supabaseExternal.functions.invoke('cost-calculator', ...)`. `npx vitest run src/test/cost-calculator.test.ts --reporter=verbose` imprime, para TODO caso que passa por calculateCost: `[ERROR] Failed to call cost-calculator edge function ... TypeError: Cannot read properties of undefined (reading 'invoke') at Module.calculateCost (.../costCalculatorService.ts:113:62)` e em seguida `✓ ... returns cost calling edge function 1ms`. A aritmetica tambem fecha pelo fallback: pricingRows 0.003/0.015 (test:26-29) -> getModelPricing x1000 (service:47-49) -> /1000 (service:139-140) = 0.018, o numero que :151 afirma. Apagar a edge `cost-calculator` ou renomear `data.breakdown.inputCost` nao quebra nenhum dos 9 casos.

### Guard de ReferenceError nas edges está permanentemente pulado no CI e trata qualquer outra falha do `deno check` como sucesso

`src/test/edge-reference-errors.test.ts:52`

**Defeito.** Dois caminhos de verde falso. (1) `it.skipIf(!temDeno())`: o job que roda este arquivo é `unit-tests`, que instala só Node (`actions/setup-node`) e não tem passo `denoland/setup-deno` — ao contrário do job `edge-contracts`, que instala Deno explicitamente porque o runner não o traz. Sem o binário, `temDeno()` cai no `catch` e o guard inteiro é pulado, verde. (2) Mesmo com Deno presente, `verificar()` descarta o código de saída e devolve stdout+stderr; só linhas que casam com `/^TS(2304|2552|2448|2451) \[ERROR\]/` entram em `falhas`. Qualquer outro modo de falha do `deno check` — `error: Module not found`, falha de rede ao resolver import remoto, erro de permissão — produz `falhas = []` e o teste passa afirmando que checou as ~90 edges.

**O que fica descoberto.** Uma edge volta a usar um identificador não definido (`purpose`, `corsHeaders`, `requireEnv` — exatamente os casos citados no cabeçalho do arquivo). O CI fica verde, o deploy das edges acontece no merge (`.github/workflows/edge-deploy.yml`), e a requisição quebra em runtime com ReferenceError em produção. O mesmo acontece se o `deno check` parar de conseguir resolver os imports remotos: o guard reporta sucesso sem ter verificado uma linha.

**Evidência.** src/test/edge-reference-errors.test.ts:19-26 (`temDeno()` com `catch { return false }`), :40-47 (`execFile('deno', ['check', edge], ..., (erro, stdout, stderr) => { if (!erro) return resolve(stdout); resolve(\`${stdout}${stderr}\`) })`— o erro é engolido), :52`it.skipIf(!roda)`, :59 `if (CRITICOS.test(linha.trim())) falhas.push(...)`, :62 `expect(falhas).toEqual([])`. Do outro lado: vitest.config.ts:11 `include: ['src/**/*.{test,spec}.{ts,tsx}']`coloca o arquivo na suíte do job`unit-tests`; .github/workflows/ci.yml:148-166 mostra esse job com apenas `actions/setup-node@v7.2.0`+`npm ci`+`npx vitest run`, enquanto ci.yml:309-311 prova que quando o repositório quer Deno ele instala com `denoland/setup-deno@v2`.

**Correção.** Instalar Deno no job `unit-tests` (ou mover o guard para o job `edge-contracts`, que já tem Deno) e trocar o `skipIf` por falha quando Deno estiver ausente, no mesmo modelo de `tests/rls/setup.ts` (`RLS_TESTS_REQUIRED`). Além disso, reprovar quando `deno check` sair com erro e a saída não contiver nenhuma linha `TS...[ERROR]` reconhecida — hoje isso é silêncio.

**Refutador.** Conferi eu mesmo. src/test/edge-reference-errors.test.ts:19-26 (`temDeno()` com `catch { return false }`), :42-45 (`execFile('deno', ['check', edge], ...)` → `if (!erro) return resolve(stdout); resolve(stdout+stderr)`, código de saída descartado), :52 `it.skipIf(!roda)`, :59 só empilha linha que casa `^TS(2304|2552|2448|2451) \[ERROR\]`, :62 `expect(falhas).toEqual([])`. vitest.config.ts:11 `include: ['src/**/*.{test,spec}.{ts,tsx}']` põe o arquivo na suíte do job `unit-tests`, cujos passos (.github/workflows/ci.yml:149-166) são só actions/setup-node + npm ci + npx vitest run — nenhum setup-deno; o job `edge-contracts` instala Deno explicitamente (ci.yml:309-311). `grep -rn deno .github/workflows/*.yml` fora de ci.yml só devolve um filtro de path em dependency-review.yml:15 — nenhum outro workflow traz o binário, e `which deno` aqui não acha nada. Então o guard nunca roda no CI e, quando rodasse, uma falha de resolução de import do `deno check` produziria falhas=[] e verde. Gravidade mantida: as edges sobem no merge (.github/workflows/edge-deploy.yml), e este é o único guard de nome não definido nas edges.

### Guard de runtime das edges só vigia 4 nomes de variável; 9 nomes são usados em produção

`src/test/edge-runtime-contract.test.ts:69`

**Defeito.** O caso 'nunca lê `.success` do resultado de checkRateLimit' detecta `.success` apenas quando a variável se chama `rate`, `rateCheck`, `rateLimit` ou `limitCheck` (ou em destructuring direto da chamada). O levantamento dos nomes realmente usados mostra `rateResult` (4 ocorrências), `sharedCheck` (3), `rl` (1) e `result` (1) — nenhum coberto.

**O que fica descoberto.** Em `oracle-research`, `oracle-council`, `code-interpreter-execute`, `openclaw-webhook`, `browser-agent-run`, `cerebro-query`, `cerebro-brain` ou `agent-conversational-builder`, trocar `if (!rateResult.allowed)` por `if (!rateResult.success)`: como `!undefined === true`, a função passa a devolver 429 em 100% das requisições — exatamente o incidente descrito no cabeçalho do teste (41 funções inacessíveis) — e o guard segue verde.

**Evidência.** TESTE src/test/edge-runtime-contract.test.ts:69 `const dotted = /\b(rate|rateCheck|rateLimit|limitCheck)\s*\.\s*success\b/.test(code);`. PRODUÇÃO (contagem sobre supabase/functions/**): `const rateResult = checkRateLimit` ×4, `const sharedCheck = await checkRateLimit` ×3, `const rl = checkRateLimit` ×1, `const result = checkRateLimit` ×1; contrato real em supabase/functions/_shared/rate-limiter.ts:20 `allowed: boolean;`.

**Correção.** Trocar a lista de nomes por detecção do identificador atribuído: casar `(const|let)\s+(\w+)\s*=\s*(await\s+)?checkRateLimit\w*\(` e depois procurar `<ident>.success` — ou, mais simples, proibir `.success` em qualquer arquivo que importe `checkRateLimit`.

**Refutador.** Conferi src/test/edge-runtime-contract.test.ts:69 — a regex é literalmente `/\b(rate|rateCheck|rateLimit|limitCheck)\s*\.\s*success\b/`, e o segundo ramo (:70) só pega destructuring colado na chamada. Contei os nomes em supabase/functions/**: `const rate = await checkRateLimit(` ×37, `const rateCheck = checkRateLimit(` ×34, `const rate = checkRateLimit(` ×5, `const rateResult = checkRateLimit(` ×4, `const rateCheck = await` ×4, `const sharedCheck = await checkRateLimitShared(` ×3, `const rateLimit = await` ×2, `const rl = checkRateLimit(` ×1, `const result = checkRateLimitFromRequest(` ×1 — as contagens do achado batem. Confirmei também que as 3 variantes têm o MESMO contrato, então `.success` seria undefined em todas: _shared/rate-limiter.ts:20 `allowed: boolean` (checkRateLimit :75, checkRateLimitFromRequest :114) e _shared/rate-limiter-db.ts:50 `return { allowed: ... }` (checkRateLimitShared :30). O arquivo entra no laço (todos contêm a substring `checkRateLimit`), só o nome escapa. Mantive alto: é o guard do incidente das 41 funções em 429, e ele tem buraco justo nos nomes que existem hoje.

### notifications-drawer: mock inerte no caminho do client — provado porque falta `.eq` e o teste não lança

`src/test/notifications-drawer.test.tsx:6`

**Defeito.** O teste mocka `@/integrations/supabase/client`, mas `NotificationsDrawer.tsx:13` importa `supabaseExternal` de `externalClient`. Prova mecânica: o mock só expõe `select().in().order().limit()` (linhas 19-27) e não tem `.eq`; a segunda consulta do componente é `.select(...).eq('is_resolved', false).order(...).limit(20)`. Se o mock estivesse ativo o teste explodiria com `.eq is not a function` — ele passa, logo o mock nunca é usado.

**O que fica descoberto.** O "empty state" que o teste afirma (`Nenhuma notificação`) aparece porque `dbAlerts = []` é o default enquanto a requisição real contra o placeholder ainda está em voo, não porque o componente trate resultado vazio. O mapeamento de traces/alertas em notificação (título, severidade, dedup, `QueryErrorState`) e os 3 canais de realtime ficam sem cobertura nenhuma, e a suíte abre conexões de rede reais.

**Evidência.** TESTE src/test/notifications-drawer.test.tsx:6 `vi.mock("@/integrations/supabase/client", …)` e :19-27 `from: () => ({ select: () => ({ in: () => ({ order: () => ({ limit: …`. PRODUÇÃO src/components/shared/NotificationsDrawer.tsx:13 `import { supabaseExternal } from '@/integrations/supabase/externalClient';`; :71-76 `await supabaseExternal.from('alerts').select('id, title, message, severity, is_resolved, created_at').eq('is_resolved', false).order('created_at', { ascending: false }).limit(20)`. Executado: `npx vitest run src/test/notifications-drawer.test.tsx` → `Tests 4 passed (4)`.

**Correção.** Mockar `externalClient` com um builder que cubra as duas cadeias reais (`.in` e `.eq`) e asserir sobre linhas devolvidas: título, nível e contagem do badge; e mockar o retorno com `error` para cobrir o `QueryErrorState`.

**Refutador.** Prova mecânica confere. TESTE src/test/notifications-drawer.test.tsx:6 `vi.mock("@/integrations/supabase/client")` e :19-27 — a cadeia só tem `select().in().order().limit()`, sem `.eq`. PRODUÇÃO src/components/shared/NotificationsDrawer.tsx:13 importa `supabaseExternal`; a segunda consulta (:71-76) é `.select(...).eq('is_resolved', false).order(...).limit(20)`. Com o mock ativo o `queryFn` quebraria; passa (4 passed), logo o mock é morto. As asserções de :51-52 rodam sem `waitFor` com `enabled: open` e `dbAlerts = []` default, ou seja, estado inicial — o mapeamento de traces/alertas (:62-69, :77-85), o `QueryErrorState` e os 3 canais realtime (:94, :133, :173) ficam sem caso. Crítico → alto pelo mesmo motivo do item anterior (ausência de cobertura, não defeito de produção).

### query-error-state-guard.test.ts: o detector aceita qualquer palavra `error` solta — telas com useQuery e zero leitura de erro passam

`src/test/query-error-state-guard.test.ts:61`

**Defeito.** `TRATA_ERRO` (linha 61) casa `(?:^|[^.\w])error(?:[^.\w]|$)`, ou seja: a palavra `error` em QUALQUER posicao que nao seja precedida de ponto. O `semLogs()` (linha 68) so remove `logger/console/toast.error(`. Resultado: `onError: (error: Error) =>` de uma MUTATION, `const { data, error } = await supabase...` dentro da propria `queryFn`, `catch (error)`, e ate a string literal `'error'` num array de status satisfazem o guard. E exatamente a armadilha que o cabecalho (linhas 63-67) diz ter fechado.

**O que fica descoberto.** `src/components/agents/TemplateLinkedSkillsPanel.tsx` tem TRES `useQuery` (linhas 61, 69, 79) e nao le `isError` nem `.error` de nenhum deles; passa no guard so por causa dos `onError` das mutations. Quando `listTemplateSkillLinks` falha (RLS, rede), `persisted.data` fica `undefined`, `hasPersisted` vira false (linha 76) e a tela cai no catalogo de fallback (linhas 93-104): o usuario ve vinculos de catalogo — ou lista vazia — como se nao houvesse curadoria persistida, sem nenhum aviso de falha. Varredura completa: 39 dos 104 componentes com useQuery nao tem `isError` nem `<QueryErrorState>` e passam apenas pelo `error` solto (entre eles `knowledge/IngestionLogsPanel.tsx`, que passa unicamente pelo literal `['error', 'cancelled']` da linha 48).

**Evidência.** src/test/query-error-state-guard.test.ts:61 `const TRATA_ERRO = /\bisError\b|\bQueryErrorState\b|(?:^|[^.\w])error(?:[^.\w]|$)/;` | src/components/agents/TemplateLinkedSkillsPanel.tsx:61,69,79 (`useQuery`), :131 `onError: (error: Error) =>`, :143 idem — nenhum `isError`/`.error` de consulta no arquivo. | src/components/knowledge/IngestionLogsPanel.tsx:48 `const FALHOU: IngestionStatus[] = ['error', 'cancelled'];` e unico casamento (o `recentes.error` da linha 97 e excluido pelo `[^.\w]`).

**Correção.** Trocar o reconhecedor por leitura de erro DA CONSULTA: casar `isError`, `<QueryErrorState`, ou `<nome>.error`/`error:` vindo do destructure do `useQuery` (ex.: capturar o identificador do `const { ... } = useQuery(` e exigir seu `.error`), e descartar o corpo da `queryFn` e os `onError:` de mutation antes de medir.

**Refutador.** Linha 61 e exatamente `/\bisError\b|\bQueryErrorState\b|(?:^|[^.\w])error(?:[^.\w]|$)/` e `semLogs` (:68) so apaga `logger|console|toast.error(`. Reimplementei a varredura do teste: 104 componentes com useQuery, 29 passam no guard sem nenhum `isError`, `<QueryErrorState` ou `<algo>.error` no arquivo (nao 39, como o achado diz). TemplateLinkedSkillsPanel.tsx confirmado caso a caso: useQuery em :61, :69, :79; unicas ocorrencias de erro em :131 e :143 (`onError: (error: Error) =>` de mutation, que sobrevive ao semLogs e faz o arquivo passar); `hasPersisted` em :76 vem de `persisted.data?.length ?? 0`, e :93-103 monta o fallback do catalogo, entao falha de RLS/rede na leitura de `template_skill_links` vira 'nao ha curadoria persistida' sem aviso. CORRECAO AO ACHADO: o exemplo `knowledge/IngestionLogsPanel.tsx` esta errado — esse arquivo LE o erro da consulta em :97 (`const erro = recentes.error ?? eventos.error`) e o renderiza em :136; so a regex e que o ignora. O defeito do guard continua de pe pelos outros 29.

### real-time-cost-stream: o mock é inerte (mocka `client`, o componente usa `externalClient`) — toda a lógica de custo fica descoberta

`src/test/real-time-cost-stream.test.tsx:16`

**Defeito.** O teste faz `vi.mock('@/integrations/supabase/client', ...)`, mas `RealTimeCostStream.tsx:11` importa `supabaseExternal` de `@/integrations/supabase/externalClient`. O mock nunca é aplicado: `_capturedSubscribeCallback` permanece `null` para sempre (nada no arquivo o invoca, apesar do cabeçalho prometer "connection state badge transitions"), e o componente instancia o client REAL, que em teste aponta para o placeholder do `vitest.config.ts` e abre um WebSocket de realtime dentro do jsdom. As 5 asserções só olham o estado vazio.

**O que fica descoberto.** Qualquer quebra no handler de eventos — somar `tokens` em vez de `cost_usd` no total, perder o `pausedRef`, estourar o `MAX_EVENTS`, errar a agregação por `record_type` — passa verde. O painel de custo em tempo real (`$0.0000`, `Eventos`, `Tokens`, agregação por tipo) é 100% não coberto, e é a tela em que o dono lê quanto a plataforma está gastando agora. Além disso o teste depende de rede: a suíte dispara conexão real contra `placeholder.supabase.co`.

**Evidência.** TESTE src/test/real-time-cost-stream.test.tsx:16 `vi.mock('@/integrations/supabase/client', () => {` e :14 `let _capturedSubscribeCallback: ((status: string) => void) | null = null;` (nunca chamado em nenhum `it`). PRODUÇÃO src/components/billing/RealTimeCostStream.tsx:11 `import { supabaseExternal } from '@/integrations/supabase/externalClient';` e :51-78 `supabaseExternal.channel('billing-cost-stream').on('postgres_changes', …, (payload) => { if (pausedRef.current) return; … setEvents(...) }).subscribe(...)`; :91-99 `events.reduce((acc, e) => ({ cost: acc.cost + e.cost_usd, … }))`. Executado: `npx vitest run src/test/real-time-cost-stream.test.tsx` → `Tests 5 passed (5)`.

**Correção.** Mockar `@/integrations/supabase/externalClient` e exercitar o handler capturado de `.on(...)`: injetar um INSERT de `usage_records` e asserir o total em dólar, a contagem, a agregação por `record_type` e que com `paused` nenhum evento entra.

**Refutador.** Conferi os dois lados. TESTE src/test/real-time-cost-stream.test.tsx:16 `vi.mock('@/integrations/supabase/client', ...)`; PRODUÇÃO src/components/billing/RealTimeCostStream.tsx:11 `import { supabaseExternal } from '@/integrations/supabase/externalClient'` e :51 `supabaseExternal.channel('billing-cost-stream')`. externalClient.ts:41 cria o próprio `createClient`, só importando `supabase` para `syncExternalAuth` (:55) — o mock não alcança o canal. src/test/setup.ts não tem mock global de externalClient. `_capturedSubscribeCallback` (test:14) é atribuído dentro do mock morto e só lido em :47 (`= null`); nunca é invocado, logo o handler de :56-73 e as somas de :91-100/:102-110 (cost_usd, tokens, record_type, MAX_EVENTS, pausedRef) não têm nenhum caso. `npx vitest run` → 5 passed. Baixei de crítico para alto: é painel read-only de custo, nenhum código de produção está quebrado; a parte 'abre WebSocket contra placeholder.supabase.co' é plausível mas não medi.

### silent-error-guard.test.ts: o guard de `src/services` so enxerga `if (error)` — `if (algo.error)` que so loga passa, e ja existe um na arvore

`src/test/silent-error-guard.test.ts:85`

**Defeito.** `errorBranches` (linha 85) procura `/if\s*\(\s*\w*[Ee]rror\s*\)/` — so identificador simples. `if (alertsRes.error)`, `if (res.error)`, `if (!data || error)` ou `if (error && error.code !== 'PGRST116')` sao invisiveis. O teste da linha 132 ("nenhum ramo de erro só loga: precisa lançar ou sair") esta verde com o padrao proibido presente no proprio diretorio varrido.

**O que fica descoberto.** `src/services/agentsService.ts:174` e `:176`: `if (alertsRes.error) logger.error('Failed to fetch failure alerts', ...)` e `if (tracesRes.error) logger.error('Failed to fetch failure traces', ...)` — sem throw e sem return. Na sequencia, linhas 179 e 188, `(alertsRes.data ?? [])` e `(tracesRes.data ?? [])` transformam a falha em lista vazia. Efeito: a tabela de falhas do Agent Details mostra "nenhuma falha" quando a leitura de `alerts`/`agent_traces` foi negada pela RLS ou caiu — que e, palavra por palavra, o defeito descrito no cabecalho do teste ("um painel vazio é lido como saudável, exatamente o contrário da verdade durante um incidente").

**Evidência.** src/test/silent-error-guard.test.ts:85 `const re = /if\s*\(\s*\w*[Ee]rror\s*\)/g;` e :137 `if (text.includes('throw') || text.includes('return')) continue;` | src/services/agentsService.ts:174-177 `if (alertsRes.error)\n    logger.error('Failed to fetch failure alerts', { agentId, error: alertsRes.error.message });\n  if (tracesRes.error)\n    logger.error('Failed to fetch failure traces', { agentId, error: tracesRes.error.message });` | src/services/agentsService.ts:179 `const fromAlerts: FailureRecord[] = (alertsRes.data ?? []).map(...)`. | `npx vitest run src/test/silent-error-guard.test.ts` -> passou.

**Correção.** Ampliar o reconhecedor para `if (<expr que contenha .error ou error>)` (ex.: `/if\s*\(\s*[^)]*\berror\b[^)]*\)/i`) e, no mesmo passe, exigir `throw`/`return` no ramo. Corrigir `getAgentFailures` para propagar (ou devolver um campo de erro que a tela leia) em vez de mesclar `?? []`.

**Refutador.** src/test/silent-error-guard.test.ts:85 e `const re = /if\s*\(\s*\w*[Ee]rror\s*\)/g;` — identificador simples, o ponto de `alertsRes.error` nao casa. src/services/agentsService.ts:174-177 tem literalmente `if (alertsRes.error)\n    logger.error('Failed to fetch failure alerts', ...)` e `if (tracesRes.error)\n    logger.error('Failed to fetch failure traces', ...)`, sem throw e sem return; :179 e :187 fazem `(alertsRes.data ?? []).map(...)` e `(tracesRes.data ?? []).map(...)`. Ou seja: o padrao que o caso :132 diz proibir esta no proprio diretorio varrido e o teste fica verde. Gap extra que o achado nao cita e que reforca: `serviceFiles()` (:120) usa `readdirSync` nao-recursivo, entao nada em subpastas de `src/services/` e inspecionado. Comportamento descoberto: `getAgentFailures` devolve lista vazia quando a leitura de `alerts`/`agent_traces` e negada — painel de falhas do Agent Details lido como 'saudavel' durante incidente.

## P2 — médio

### Teste de CSP no e2e nunca pode falhar: o filtro não casa com a mensagem do Chromium

`e2e/agent-builder.spec.ts:25`

**Defeito.** O coletor só empilha mensagens que contenham a string hifenizada 'Content-Security-Policy' ou 'CSP'. A violação real do Chromium é emitida como "Refused to load ... because it violates the following Content Security Policy directive: ..." — sem hífens e sem a sigla. Nenhuma violação real entra no array, então `expect(cspErrors).toHaveLength(0)` é verdadeiro por construção. O projeto roda só em Chromium (playwright.config.ts não declara `projects`, então o default é chromium; só o Firefox prefixa a mensagem com 'Content-Security-Policy:').

**O que fica descoberto.** Alguém adiciona um `<script>` inline, um CDN novo ou remove uma diretiva do header e a página quebra em produção com recurso bloqueado pela CSP. O check 'has no CSP violation errors in console' continua verde no CI e o merge vai para a Vercel. A CSP é servida em dois lugares (index.html:14 via meta e vercel.json:16 via header), ou seja, há o que quebrar.

**Evidência.** e2e/agent-builder.spec.ts:25 — `if (msg.text().includes('Content-Security-Policy') || msg.text().includes('CSP')) {`; e2e/agent-builder.spec.ts:37 — `expect(cspErrors).toHaveLength(0);`. Outro lado: playwright.config.ts:3-33 não tem `projects` (só chromium, cuja mensagem é "...violates the following Content Security Policy directive"); index.html:14 `http-equiv="Content-Security-Policy"` e vercel.json:16 `"key": "Content-Security-Policy"` provam que existe CSP ativa.

**Correção.** Casar pelo texto que o Chromium emite de fato (`/content security policy/i` e `/Refused to (load|execute|connect|frame)/i`) e, de preferência, falhar também em `pageerror`; um teste de fumaça que carregue a home e conte violações com o filtro corrigido deve reprovar se a meta CSP for removida.

**Refutador.** Confirmei executando Chrome de verdade (playwright + /usr/bin/google-chrome) contra uma página com meta CSP `script-src 'self'`, um <script src> externo e um inline: as duas mensagens emitidas são `Loading the script 'https://cdn.example.com/x.js' violates the following Content Security Policy directive: "script-src 'self'"...` e `Executing inline script violates the following Content Security Policy directive 'script-src 'self''...` — sem hífens e sem a sigla 'CSP'. O filtro em e2e/agent-builder.spec.ts:25 (`msg.text().includes('Content-Security-Policy') || msg.text().includes('CSP')`) não casa com nenhuma das duas, nem o de :30 (`err.message.includes('CSP')`), então `expect(cspErrors).toHaveLength(0)` em :37 é verdadeiro por construção. Confirmei também que não há `projects` em playwright.config.ts:3-35 (só chromium), que a CSP existe em index.html:13-15 e vercel.json:16, e que o job `e2e-tests` roda mesmo (.github/workflows/ci.yml:241,271). Duas correções ao achado: (a) o MESMO furo existe em e2e/security.spec.ts:75-86 (`msg.text().includes('Content-Security-Policy')`), o achado citou só um dos dois; (b) remover uma diretiva do header NÃO fica descoberto — e2e/security.spec.ts:44-51 confere `default-src 'self'`, `object-src 'none'` e `frame-ancestors 'none'` no cabeçalho e :59-63 a meta. O que de fato fica descoberto é violação nova (script inline ou CDN novo bloqueado em runtime); por isso baixei de alto para medio.

### E2E de CSP: o filtro de violações procura string que o Chromium nunca emite — o caso não pode falhar

`e2e/security.spec.ts:78`

**Defeito.** O caso 'nenhuma violação de CSP no carregamento inicial' coleta erros de console filtrando por `msg.text().includes('Content-Security-Policy')` (com hífens). A mensagem do Chromium é 'Refused to … because it violates the following Content Security Policy directive: …' — sem hífens. O array `violations` fica sempre vazio e `expect(violations).toHaveLength(0)` é satisfeito por construção.

**O que fica descoberto.** Adicionar um `<script src="https://cdn-nao-permitido/x.js">` ou um `connect-src` para host fora da lista: o navegador bloqueia (recurso não carrega, tela quebra), o console grita, e o teste passa verde. Comportamento de produção descoberto: toda regressão de CSP que quebra carregamento de script/fetch no boot.

**Evidência.** e2e/security.spec.ts:77-81 `page.on('console', (msg) => { if (msg.type() === 'error' && msg.text().includes('Content-Security-Policy')) { violations.push(msg.text()); } });` — a diretiva real da CSP está em vercel.json (`"key": "Content-Security-Policy"`, cabeçalho) e em vite.config.ts:37 `'Content-Security-Policy': CSP`, mas a mensagem de console do navegador não repete o nome do cabeçalho com hífens.

**Correção.** Filtrar por `/Content[- ]Security[- ]Policy/i` (ou por `msg.text().includes('violates the following Content Security Policy')`) e provar o filtro com uma violação deliberada antes de confiar nele.

**Refutador.** Conferi e MEDI. e2e/security.spec.ts:78 é exatamente `msg.text().includes('Content-Security-Policy')`. Rodei o Chrome real desta máquina (/usr/bin/google-chrome via playwright-core) numa página com meta CSP `script-src 'self'` + script externo + inline + fetch bloqueados: as 4 mensagens de console tipo `error` são "Executing inline script violates the following Content Security Policy directive...", "Loading the script 'https://...' violates the following Content Security Policy directive..." e "The Content Security Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element" — nenhuma contém a forma com hífen (`includes('Content-Security-Policy')` = false nas 4). Logo `violations` fica sempre vazio e :85 passa por construção. A suíte roda no CI (.github/workflows/ci.yml:271). Baixei para medio: o guard mede zero, mas uma quebra de CSP no boot derruba a tela e reprovaria os outros casos do mesmo spec.

### reflectOnTraces: o teste só mede que as listas não estão vazias — qualquer agregação errada passa

`src/test/agent-evolution.test.ts:33`

**Defeito.** 'reflects on traces' afirma apenas `lessons_learned.length > 0` e `failure_patterns.length > 0`. Não verifica conteúdo, limiar nem qual ferramenta entrou em qual lista.

**O que fica descoberto.** Trocar o limiar `count >= 2` por `>= 1` (passa a recomendar como 'core skill' qualquer ferramenta usada uma vez), ou trocar `if (!t.success)` por `if (t.success)` em `toolFails` (passa a listar as ferramentas que funcionaram como 'falha, investigar confiabilidade'): os dois arrays continuam com comprimento > 0 e o teste passa. Comportamento de produção descoberto: o que o agente 'aprende' das próprias traces, que alimenta o skillbook injetado no prompt.

**Evidência.** TESTE src/test/agent-evolution.test.ts:33-34 `expect(result.lessons_learned.length).toBeGreaterThan(0); expect(result.failure_patterns.length).toBeGreaterThan(0);`. PRODUÇÃO src/services/agentEvolutionService.ts:227-232 `for (const [tool, count] of Object.entries(toolFreq)) { if (count >= 2) lessons.push(…) } for (const [tool, count] of Object.entries(toolFails)) { if (count >= 2) failures.push(…) }`.

**Correção.** Afirmar o conteúdo: `lessons_learned` contém `web_search` (2 usos) e NÃO contém `summarize`/`extract` (1 uso cada); `failure_patterns` contém `calculator` e nada mais.

**Refutador.** Conferi teste e produção. src/test/agent-evolution.test.ts:33-34 afirma só `length > 0` nas duas listas. src/services/agentEvolutionService.ts:227-232: `for (const [tool,count] of Object.entries(toolFreq)) if (count >= 2) lessons.push(...)` e o mesmo para `toolFails`, alimentado por :223 `if (!t.success) toolFails[tool] = ...`. Rodei a mutação na mão com as traces do teste (web_search×2, summarize×1, extract×1, calculator×2 todas falhando): com `>= 1` lessons vira 4 itens (ainda >0, passa); trocando `!t.success` por `t.success`, toolFails = {web_search:2, summarize:1, extract:1} e failures fica com web_search (ainda >0, passa). Os dois contra-exemplos do achado se sustentam. Observação de passagem: hoje `calculator` já entra em lessons_learned como "core skill" tendo falhado nas duas vezes, e nenhum teste nota.

### prepareHandoffContext: o único teste de corte aceita qualquer número ≤ maxMessages — trim que perde o contexto todo passa

`src/test/agent-handoff.test.ts:236`

**Defeito.** `expect(ctx.messages.length).toBeLessThanOrEqual(10)` é a única asserção sobre o tamanho da janela de contexto. Mutação verificada manualmente nos 7 casos do bloco: trocar `messages.slice(-maxMessages)` por `messages.slice(-1)` mantém TODOS verdes — o caso 'preserves first system message' só olha `messages[0].role`, o 'excludes system message' só compara o conteúdo com 'System prompt', e o 'does not trim' usa 1 mensagem (nem entra no ramo de corte).

**O que fica descoberto.** Uma regressão no corte (off-by-one, slice invertido, janela fixa de 1) faz o handoff entregar ao agente de destino 1 mensagem em vez das 20 últimas. O agente que recebe o atendimento perde o histórico e responde do zero; a suíte permanece verde.

**Evidência.** src/test/agent-handoff.test.ts:236-239 `const ctx = prepareHandoffContext(messages, {}, { maxMessages: 10 }); expect(ctx.messages.length).toBeLessThanOrEqual(10);` | outro lado: src/services/agentHandoffService.ts:320-329 `messages.length > maxMessages ? [ ...(messages[0]?.role === 'system' ... ? [messages[0]] : []), ...messages.slice(-maxMessages) ] : messages`

**Correção.** Afirmar o tamanho exato e a identidade das pontas: `expect(ctx.messages).toHaveLength(10)` e `expect(ctx.messages.at(-1)?.content).toBe('Message 29')`.

**Refutador.** Confirmado nos dois lados. src/test/agent-handoff.test.ts:236-239: `prepareHandoffContext(messages, {}, { maxMessages: 10 })` seguido só de `expect(ctx.messages.length).toBeLessThanOrEqual(10)`. Produção: src/services/agentHandoffService.ts:323-332 (`...messages.slice(-maxMessages)`). Refiz a mutação à mão nos 7 casos do bloco (:236-285) com `slice(-1)`: :243-247 só lê `messages[0].role`/`content` (com system preservado, continua 'system'); :249-259 só exige `messages[0].content !== 'System prompt'`; :282-285 usa 1 mensagem e nem entra no ramo de corte — todos seguem verdes. `grep -rn prepareHandoffContext src e2e tests` só devolve o serviço e este arquivo, então não há cobertura em outro lugar. Produção descoberta: tamanho real da janela de contexto entregue ao agente de destino.

### "skill matches weight 3x more than description matches" não prova peso nenhum

`src/test/agent-handoff.test.ts:320`

**Defeito.** Nos três agentes do fixture, só o agente vencedor pontua em cada caso — a comparação entre peso de skill e peso de descrição nunca acontece. Mutação verificada: trocar `skillMatches * 3` por `skillMatches * 1` mantém os 5 casos de triageHandoff verdes.

**O que fica descoberto.** O peso relativo entre match de skill e match de descrição pode ser alterado (ou zerado para 1) sem nenhum teste falhar; o roteamento de triagem passa a mandar o atendimento para o agente cuja DESCRIÇÃO casa por acaso em vez do que tem a skill, em qualquer missão onde os dois pontuem.

**Evidência.** src/test/agent-handoff.test.ts:320-325 `// "error" is a skill of tech agent` → só `expect(result!.targetAgentId).toBe('tech')` | outro lado: src/services/agentHandoffService.ts:359 `return { agent, score: skillMatches * 3 + descMatch };`. Reprodução: `node /tmp/claude-0/s/166833499375/scratchpad/mut/triage.mjs` → peso 3 e peso 1 devolvem o mesmo vencedor nos três casos do teste.

**Correção.** Montar um caso em que o peso decide: agente X com 1 skill casada e 0 na descrição vs. agente Y com 0 skills e 2 palavras da descrição casadas; afirmar que X vence (3 > 2) e comparar `result.context.state.triageScore`.

**Refutador.** Confirmado conferindo fixture e scoring. src/services/agentHandoffService.ts:349-359: `skillMatches * 3 + descMatch`, com `descMatch` contando palavras da descrição com mais de 3 letras contidas na mensagem. Para a mensagem 'I got an error' (src/test/agent-handoff.test.ts:320-325) nenhum dos três agentes do fixture (:308-330) pontua em descrição ('handle/billing/payments', 'technical/support/products', 'help/with/sales/pricing' não aparecem na frase) e só 'tech' casa a skill 'error': placar 3-0-0 com peso 3 e 1-0-0 com peso 1 — mesmo vencedor. Idem nos outros casos de triagem (:315-318 'billing invoice', :333-337, :339-343), onde só um agente pontua. Fica descoberto o peso relativo entre skill e descrição no roteamento de triagem.

### agent-templates-merge testa réplicas de funções que não existem mais no CreateAgentWizard

`src/test/agent-templates-merge.test.ts:9`

**Defeito.** O arquivo declara "Replicam exatamente as funções inline do componente (linhas 65-85, 35-41)" e define `norm`, `parseTools`, `mergeTemplates` e `categoryCount` dentro do próprio teste. Em `CreateAgentWizard.tsx` não existe mais nenhuma delas (exceto `categoryCount`, que virou useMemo): não há merge com os templates estáticos, não há dedupe por nome, não há `parseTools` e não há badge de verificado. O componente SUBSTITUI a lista estática pela do banco. As 124 linhas de teste não podem falhar por nenhuma mudança no componente.

**O que fica descoberto.** O comportamento real hoje — DB vence e APAGA os templates estáticos (`setAgentTemplates(data.map(enrichTemplate))`) — nunca foi testado; e o teste publica a garantia oposta ("dedupe: DB ganha sobre estático com mesmo nome", "preserva todos os estáticos quando DB está vazio"). Além disso o teste afirma que `tools` vindo como `[{name}]` é normalizado para `['x']`; produção faz `templateTools.map((toolName) => ({ name: toolName, enabled: true }))`, que num array de objetos gera `{ name: { name: 'x' }, enabled: true }` e leva lixo ao draft salvo. Hoje as 32 linhas de `agent_templates` têm `config.tools` como array de strings (medido em produção), então o defeito é latente — mas o teste finge cobri-lo.

**Evidência.** TESTE src/test/agent-templates-merge.test.ts:4-34 (réplicas locais `norm`/`parseTools`/`mergeTemplates`) e :52 `expect(parseTools([{ name: 'web_search' }, { name: 'calc' }])).toEqual(['web_search','calc'])`. PRODUÇÃO src/components/agents/CreateAgentWizard.tsx:100-113 `useEffect(... .from('agent_templates').select('*').eq('is_public', true).then(({data}) => { if (data && data.length > 0) setAgentTemplates(data.map((row) => enrichTemplate(row as unknown as AgentTemplateRaw))); }))` — sem merge e sem dedupe; :121 `const templateTools = Array.isArray(t.tools) ? t.tools : [];` e :141 `tools: templateTools.map((toolName) => ({ name: toolName, enabled: true }))`; src/data/agentTemplates.ts:37-47 `enrichTemplate` só repassa `tools: t.config.tools` (não normaliza). Nenhuma ocorrência de `norm`, `parseTools`, `mergeTemplates` ou badge "verificado" em CreateAgentWizard.tsx.

**Correção.** Exportar do componente (ou de um módulo) a função que de fato roda — hoje `enrichTemplate` + a substituição da lista — e testá-la; apagar as réplicas. Se o merge com estáticos ainda é o comportamento desejado, isso é bug de produção, não de teste.

**Refutador.** CONFIRMADO conferindo os dois lados. Teste: src/test/agent-templates-merge.test.ts:5-7 afirma "Replicam exatamente as funções inline do componente (linhas 65-85, 35-41)" e define `norm` (:10), `parseTools` (:12-20), `mergeTemplates` (:23-27) e `categoryCount` (:29-36) localmente — nenhum import do componente. Componente: `grep -n "norm\|parseTools\|mergeTemplates\|categoryCount" src/components/agents/CreateAgentWizard.tsx` devolve só :86 (`const categoryCount = useMemo`) e :475 — não existe `norm`, `parseTools`, `mergeTemplates` nem badge de verificado. O efeito real hoje é SUBSTITUIÇÃO, não merge: CreateAgentWizard.tsx:99-110 `.from('agent_templates').select('*').eq('is_public', true).then(({ data }) => { if (data && data.length > 0) setAgentTemplates(data.map((row) => enrichTemplate(...))) })` — o DB apaga os 32 estáticos, o oposto do que :82-86 do teste garante ("preserva todos os estáticos quando DB está vazio" / dedupe). As 124 linhas não podem falhar por nenhuma mudança no componente. Também confere a divergência de `tools`: src/data/agentTemplates.ts:37-46 `enrichTemplate` só repassa `tools: t.config.tools` (sem normalizar) e CreateAgentWizard.tsx:119 + :141/:152 fazem `templateTools.map((toolName) => ({ name: toolName, enabled: true }))` — num array de objetos isso gera `{ name: { name: 'x' } }`, defeito latente que o teste finge cobrir em :52. Baixei de alto para medio: o que fica descoberto é a substituição da lista e a normalização de tools, sem quebra em produção com os dados atuais.

### Arena A/B: o caso de erro usa um envelope que o client nunca devolve para erro de edge

`src/test/arena-ab-real.test.tsx:67`

**Defeito.** O caso "mostra o erro da edge em vez de uma resposta de mentira" injeta `{ data: { error: 'modelo indisponível' }, error: null }`. A edge só devolve `{ error }` com status não-2xx, e nesse caso o functions-js lança `FunctionsHttpError` e entrega `data: null` com mensagem genérica. O ramo testado (`payload.error`, linha 84 do componente) é inalcançável em produção; o ramo real (`error`, linha 81) fica sem teste.

**O que fica descoberto.** Modelo não suportado ou gateway fora do ar: a edge responde 400/502, o usuário vê "Edge Function returned a non-2xx status code" nas 10 células em vez de "Modelo não suportado: X" ou "Erro do gateway (502)". O teste continua verde afirmando que a tela mostra o erro da edge.

**Evidência.** TESTE: src/test/arena-ab-real.test.tsx:67 `invoke.mockResolvedValue({ data: { error: 'modelo indisponível' }, error: null });` e :72 `expect(screen.getAllByText('modelo indisponível').length).toBe(10)`. OUTRO LADO: supabase/functions/quick-agent-test/index.ts:105 `return json({ error: \`Modelo não suportado: ${model}\` }, 400);`e :160`return json({ error: \`Erro do gateway (${upstream.status})\` }, 502);`; node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:273-274 `if (!response.ok) { throw new types_1.FunctionsHttpError(response); }`e types.js:75`super('Edge Function returned a non-2xx status code', 'FunctionsHttpError', context)`; componente em src/components/agent-builder/modules/PromptABTestDialog.tsx:81 `if (error) throw new Error(error.message);`vs :84`if (payload.error) throw new Error(String(payload.error));`.

**Correção.** Acrescentar um caso com `{ data: null, error: new FunctionsHttpError-like }` e fazer o componente ler o corpo do erro (`error.context.json()`) antes de exibir, senão o texto da edge nunca chega à tela.

**Refutador.** Confirmado nos dois lados. TESTE: src/test/arena-ab-real.test.tsx:67 `invoke.mockResolvedValue({ data: { error: 'modelo indisponível' }, error: null })` e :72 espera o texto em 10 células. EDGE: em supabase/functions/quick-agent-test/index.ts TODO retorno com campo `error` leva status não-2xx — :81 (405), :106 (400), :138 (429), :144 (402), :155 (403), :160 (502), :189 (500); o único 200 (:173) não traz `error`. CLIENT: node_modules/@supabase/functions-js 2.120.1, dist/main/FunctionsClient.js:273-274 `if (!response.ok) { throw new FunctionsHttpError(response); }` e types.js:75 `super('Edge Function returned a non-2xx status code', ...)` — ou seja, em produção chega `data: null` + `error` genérico. COMPONENTE: src/components/agent-builder/modules/PromptABTestDialog.tsx:81 `if (error) throw new Error(error.message)` é o ramo que roda de verdade; :84 `if (payload.error) throw new Error(String(payload.error))` é inalcançável para esta edge. Comportamento descoberto: com modelo não suportado (400) ou gateway fora (502) o usuário vê "Edge Function returned a non-2xx status code" nas 10 células, e nenhum teste reprova — o ramo real de erro não tem caso.

### Aba "Regras" do Centro de Automação coberta só por substring de JSX — nenhum teste executa createRule/toggleRule/deleteRule/runRule

`src/test/automacao-uma-porta-de-entrada.test.tsx:40`

**Defeito.** O arquivo (apesar da extensão .tsx) não renderiza nada: só compara strings do fonte, inclusive handlers inteiros como `onClick={() => runRule(r.id)}`. É o ÚNICO arquivo de teste do repositório que menciona `AutomationRulesPanel`.

**O que fica descoberto.** Se `runRule`/`toggleRule`/`deleteRule` do hook virarem no-op (ou falharem por RLS em `automation_rules`), o botão "Executar agora" não faz nada e o interruptor não persiste — todos os quatro casos deste arquivo continuam verdes, porque o texto do JSX não mudou. Inversamente, o prettier quebrando o `onClick` em duas linhas derruba o CI sem nenhum defeito.

**Evidência.** src/test/automacao-uma-porta-de-entrada.test.tsx:47-54 `for (const handler of ['onClick={() => runRule(r.id)}', 'onCheckedChange={(v) => toggleRule(r.id, v)}', ...]) expect(PAINEL).toContain(handler)` | outro lado: src/components/automation/AutomationRulesPanel.tsx:46 `const { rules, logs, loading, createRule, toggleRule, deleteRule, runRule } = useAutomationRules(wsId);` e :164 `onClick={() => runRule(r.id)}`; `grep -rl AutomationRulesPanel src/test e2e tests` devolve só este arquivo

**Correção.** Renderizar o painel com `useAutomationRules` mockado e afirmar que clicar em "Executar agora" chama `runRule` com o id da linha — e tirar as asserções de substring de handler.

**Refutador.** Confirmado nos dois lados. src/test/automacao-uma-porta-de-entrada.test.tsx:10-20 só faz `readFileSync`; o caso :40-55 compara handlers inteiros como 'onClick={() => runRule(r.id)}' por `toContain` — nenhum `render` no arquivo. `grep -rln 'AutomationRulesPanel|useAutomationRules' src/test e2e tests` devolve apenas este arquivo, então o hook src/hooks/useAutomationRules.ts:79-99 (`toggleRule`, `runRule`, `deleteRule`) não tem nenhum teste de comportamento. Consequência dupla, as duas observáveis: os quatro casos continuam verdes se os handlers virarem no-op ou falharem por RLS em `automation_rules`, e uma reformatação do JSX derruba o CI sem defeito.

### Teste do cofre prende o contrato de uma migration que outra migration posterior já substituiu

`src/test/cofre-credencial-com-dono.test.ts:16`

**Defeito.** O teste lê UM único arquivo (`20261215020000_cofre_de_credencial_com_dono.sql`) e faz grep dos helpers de autorização. Mas `20261215100000_higiene_rpc_sem_dono.sql` — que ordena DEPOIS pelo nome e está registrado depois em `supabase_migrations.schema_migrations` — faz `CREATE OR REPLACE` nas TRÊS funções com corpos diferentes, sem nenhum dos helpers que o teste exige. Num replay limpo (Supabase Preview, `db reset`, ambiente novo) a versão que vale é a de 100000, e `vault_create_credential` passa a exigir só sessão autenticada, não administrador. O teste continua verde porque nunca lê esse arquivo nem o catálogo do banco.

**O que fica descoberto.** Qualquer ambiente recriado do zero (preview de PR, novo projeto Supabase, `supabase db reset`): qualquer usuário `authenticated`, sem ser admin de workspace nenhum, chama `vault_create_credential` e grava segredo no cofre. O guard de CI permanece verde, porque afirma o contrato do arquivo antigo.

**Evidência.** src/test/cofre-credencial-com-dono.test.ts:15-18 lê só `20261215020000_cofre_de_credencial_com_dono.sql`; linha 29 `expect(fnBody('vault_create_credential')).toContain('vault_caller_manages_a_workspace()')`. Do outro lado, supabase/migrations/20261215100000_higiene_rpc_sem_dono.sql:47-68 redefine a mesma função com `IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' AND auth.uid() IS NULL THEN RAISE EXCEPTION 'vault_create_credential exige sessao autenticada'` — sem `vault_caller_manages_a_workspace()`; e 20261215100000:72-108 / :111-143 redefinem read/update sem `vault_caller_can_read(_ref)` / `vault_caller_can_write(_ref)`. `git log -1` dos dois arquivos: 020000 = 2026-12-25 (dd191c12), 100000 = 2026-12-14 (dcaae23c) — o arquivo mais novo recebeu timestamp retroativo e por isso ordena ANTES. Produção (consulta read-only a `pg_get_functiondef`) ainda tem o corpo de 020000, com `IF NOT public.vault_caller_manages_a_workspace() THEN RAISE EXCEPTION 'somente administrador de workspace cria segredo'` — ou seja, hoje só está certo por acidente de ordem histórica de aplicação.

**Correção.** Renomear a migration 020000 para um timestamp posterior a 20261215110000 (ou acrescentar uma migration nova que reafirme os três corpos com os helpers) e trocar o teste: em vez de ler um arquivo fixo, ler a ÚLTIMA migration que define cada função (ou concatenar todas e checar a última ocorrência de cada `CREATE OR REPLACE FUNCTION public.vault_*`).

**Refutador.** Conferi eu mesmo. src/test/cofre-credencial-com-dono.test.ts:15-18 lê UM arquivo fixo (20261215020000) e :29 exige `vault_caller_manages_a_workspace()`. Do outro lado, supabase/migrations/20261215100000_higiene_rpc_sem_dono.sql:47-68 refaz `CREATE OR REPLACE FUNCTION public.vault_create_credential` sem helper nenhum, só com `auth.uid() IS NULL` → exceção (linhas 56-60). Ordem: '20261215020000' < '20261215100000' (byte 9: '0' vs '1'), logo num replay limpo vence a de 100000; `git log -1` confirma a inversão (020000 = 2026-12-25 dd191c12, 100000 = 2026-12-14 dcaae23c) e ambas estão em supabase_migrations.schema_migrations (consulta read-only). Produção hoje tem os corpos de 020000: pg_get_functiondef de vault_create_credential contém 'vault_caller_manages_a_workspace' = true, read/update contêm can_read/can_write = true — ou seja, o acerto é acidente de ordem histórica de aplicação, como o achado diz. Nenhum outro guard cobre isso (grep por 'vault_create_credential' em src/test, tests, scripts/ci → só este arquivo e src/test/credential-vault.test.ts:34, que apenas mocka o nome da RPC) e nada em docs/ registra o conflito de ordem. CORREÇÃO DE GRAVIDADE (critico→medio): o achado exagera o impacto de read/update. 20261215100000:91-101 e :125-136 mantêm checagem de posse equivalente (`cv.created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), cv.workspace_id)`); o único afrouxamento real no replay é o create exigir só sessão em vez de admin, e o segredo criado não fica legível por terceiros. É verde falso de guard, não brecha de leitura de segredo alheio.

### Guard de colunas tipadas checa só a coluna `id` e ignora o payload de insert — o defeito que ele diz travar passa de novo

`src/test/colunas-tipadas.test.ts:37`

**Defeito.** A regex de `colunasPorTabela` casa `.from('<tabela>')` seguido do PRIMEIRO `.eq|neq|order|lte|gte` dentro de 400 chars, e `matchAll` continua depois do fim do match — então só a primeira coluna de filtro de cada cadeia é coletada, e nenhuma chave de `insert()`/`update()` é olhada. Rodando a própria regex do teste sobre os dois arquivos do CASOS: `agentHandoffService.ts {"workflow_handoffs":["id","id","id","id"]}` — ou seja, o caso `$arquivo usa só colunas reais` valida uma única coluna (`id`) nesse arquivo, e os filtros reais (`target_agent_id`, `status`, `execution_id`, `created_at`, linhas 163-190) nem entram porque usam o helper `handoffs()`, sem `.from('...')` literal. O caso 'detecta coluna inventada (prova negativa do guard)' (linhas 68-73) só afirma que `reason_text`/`priority` não estão no types.ts: não exercita o guard contra o código.

**O que fica descoberto.** Para o dono: o guard foi escrito justamente porque `initiateHandoff` gravava `reason_text`/`priority` em `workflow_handoffs` (colunas inexistentes) e o erro só aparecia em runtime como PGRST204. Esse caminho continua descoberto — o payload de insert não é inspecionado por nenhum caso, e a tipagem também não protege: `WorkflowHandoffRow` é uma interface escrita à mão no próprio service (agentHandoffService.ts:35-47), não o types.ts gerado, e o insert ainda faz `insert(record as never)`. Prova de que a divergência já existe hoje e passa pelo guard: a interface declara `execution_id: string | null` e `initiateHandoff` grava `execution_id: request.executionId ?? null`, mas em produção (medido agora, somente leitura, projeto qdlnzopxrlsoljcrcmzv) `workflow_handoffs.execution_id` é `uuid, is_nullable: NO, column_default: null` — todo handoff sem execução estoura 23502 no banco, com a suíte verde.

**Evidência.** src/test/colunas-tipadas.test.ts:37 `const re = /\.from\(\s*['"`]([a-z0-9_]+)['"`][\s\S]{0,400}?\.(?:eq|neq|order|lte|gte)\(\s*(?:asColumn\()?['"`]([a-z0-9_]+)['"`]/g;` (coleta só filtros, só o primeiro de cada cadeia) · saída da própria regex rodada agora: `src/services/agentHandoffService.ts {"workflow_handoffs":["id","id","id","id"]}` · OUTRO LADO: src/services/agentHandoffService.ts:65-79 `const record: Partial<WorkflowHandoffRow> = { ... execution_id: request.executionId ?? null, ... }` + `.insert(record as never)`; src/services/agentHandoffService.ts:35-47 interface escrita à mão com `execution_id: string | null`; src/integrations/supabase/types.ts (Row de workflow_handoffs) `execution_id: string`; produção: `{"column_name":"execution_id","is_nullable":"NO","column_default":null}`

**Correção.** Coletar TODAS as colunas de cada cadeia (incluindo as que vêm de helpers como `handoffs()`) e, principalmente, extrair as chaves dos objetos passados a `.insert(...)`/`.update(...)` nos arquivos do CASOS, comparando-as com o `Row` do types.ts; fazer a 'prova negativa' injetando uma coluna fictícia no coletor e exigindo que `offenders` não fique vazio.

**Refutador.** Conferi rodando a própria regex de src/test/colunas-tipadas.test.ts:37 sobre os dois arquivos do CASOS: `agentHandoffService.ts {"workflow_handoffs":["id","id","id","id"]}` e `workflowCheckpointService.ts {"workflow_executions":["id","workflow_id",...],"workflow_checkpoints":["execution_id",...]}`. Os filtros reais do handoff (target_agent_id, status, execution_id, created_at) ficam de fora porque as linhas 161/174/187 usam o helper `handoffs()` (agentHandoffService.ts:50), sem `.from('...')` literal. Nenhum caso lê chave de `insert()`/`update()`, e a tipagem não cobre: interface escrita à mão em agentHandoffService.ts:36-48 com `execution_id: string | null` + `.insert(record as never)` na linha 79. Divergência confirmada no types.ts:15526/15544 (`execution_id: string`, obrigatório no Insert) e em produção, leitura somente (`execution_id`, is_nullable NO, sem default), e HandoffPanel.tsx:50-59 chama `initiateHandoff` sem `executionId` → grava null. Rebaixo de alto para medio por um motivo: essa consequência de produção já está documentada, com as mesmas linhas, em docs/auditoria-funcionalidades-2026-11/05-workflows-automacao-eval.md:54 item (a) — o verde falso do guard é real, mas não esconde nada novo.

### Guard de consumo de LLM aceita anotação de tipo como prova de que o workspace é passado ao registro

`src/test/consumo-llm-fora-do-gateway.test.ts:37`

**Defeito.** O caso '%s passa o workspace ao registro' só faz `toMatch(/workspaceId:\s*[a-zA-Z_]|\{\s*[^}]*\bworkspaceId\s*,/)` sobre o arquivo inteiro, sem amarrar a ocorrência à chamada de `registrarConsumoLlm`. Em `crm-enrich` e `skill-classify-llm` a regex já é satisfeita pela assinatura do parâmetro (`workspaceId: string`), muito antes da chamada real.

**O que fica descoberto.** Mutação: remover `workspaceId: consumo.workspaceId` do objeto passado a `registrarConsumoLlm` em crm-enrich/index.ts:284 (ou skill-classify-llm/index.ts:294). O caso continua verde por causa da anotação de tipo na linha 246/254, e em produção a gravação vira no-op silencioso — `if (!ctx.workspaceId || !usage) return;` (_shared/ai-provider.ts:181) — então o relatório de custo de LLM por inquilino perde o gasto dessas edges sem erro nenhum, que é exatamente o que a etapa 126 quis impedir.

**Evidência.** src/test/consumo-llm-fora-do-gateway.test.ts:34-38 `expect(fonte(edge)).toMatch(/workspaceId:\s*[a-zA-Z_]|\{\s*[^}]*\bworkspaceId\s*,/)` · OUTRO LADO: supabase/functions/crm-enrich/index.ts:246 `consumo: { supabase: ReturnType<typeof createAdminClient>; workspaceId: string; userId: string },` (casa a regex) vs :284-286 `await registrarConsumoLlm(... { caller: 'crm-enrich', workspaceId: consumo.workspaceId, ... })`; supabase/functions/skill-classify-llm/index.ts:254 (mesma anotação) vs :294-296; supabase/functions/_shared/ai-provider.ts:181 `if (!ctx.workspaceId || !usage) return;`

**Correção.** Recortar o trecho a partir de `registrarConsumoLlm(` (até o fecho da chamada) e exigir `workspaceId` dentro desse recorte; idem para o `.usage`, hoje casado em qualquer ponto do arquivo.

**Refutador.** Conferi a linha citada: crm-enrich/index.ts:246 é `consumo: { supabase: ...; workspaceId: string; userId: string },`, que casa a primeira alternativa da regex de src/test/consumo-llm-fora-do-gateway.test.ts:37. Apliquei a mutação em memória (remover `workspaceId: consumo.workspaceId` / `workspaceId,` do objeto passado a `registrarConsumoLlm`) nas 6 edges do INSTRUMENTADAS: 5 das 6 continuam casando a regex (só skill-describe-llm quebra). Nada mais pega: `ConsumoLlmContexto.workspaceId` é opcional (_shared/ai-provider.ts:152 `workspaceId?: string | null`), então não é erro de tipo; o tsconfig.app.json inclui só `src`; e o CI roda `deno test ... --no-check` (.github/workflows/ci.yml:319,330). Em produção a gravação vira no-op silencioso em _shared/ai-provider.ts:181, perdendo o custo de LLM por inquilino.

### Guard de CORS (SEC-08) não consegue detectar o curinga que ele existe para barrar

`src/test/cors-sem-curinga-subdominio.test.ts:43`

**Defeito.** A regex montada em runtime nunca casa com o texto que pretende proibir. `new RegExp(`\\^https:\\\\/\\\\/\\\\\\.\\*\\\\\\.${dominio}$`)` compila para o source `\^https:\\\/\\\/\\\.\*\\\.lovable\.app$`, que exige (a) a sequência literal `\.` logo depois de `\/\/` — o curinga real escreve `.*`, sem a contrabarra — e (b) que a ocorrência esteja no FIM da string, sendo que `compacto` é o arquivo inteiro colapsado em uma linha (linha 37, `replace(/\s+/g,' ')`), então `$` = fim do arquivo. Resultado: `not.toMatch` é verdadeiro para qualquer conteúdo de cors.ts.

**O que fica descoberto.** Alguém reintroduz `/^https:\/\/.*\.lovable\.app$/` em supabase/functions/_shared/cors.ts (foi exatamente assim que o front de produção subia antes da etapa 113). O guard passa verde e qualquer página hostil publicada em `<qualquer-coisa>.lovable.app` volta a ser origem permitida nas ~89 edges. Os outros 4 casos do arquivo (linhas 48-67, `linhas.toContain(...)`) continuam com dentes, mas nenhum deles olha para regex de curinga.

**Evidência.** TESTE src/test/cors-sem-curinga-subdominio.test.ts:43 `const curinga = new RegExp(\`\\\\^https:\\\\\\\\/\\\\\\\\/\\\\\\\\\\.\\\\_\\\\\\\\\\.${dominio}$\`);`+ :44`expect(compacto, ...).not.toMatch(curinga);`. OUTRO LADO: supabase/functions/_shared/cors.ts (lista exata, sem curinga hoje). PROVA DE MUTAÇÃO (node, só leitura, cópia em memória): injetei `const WILD = /^https:\/\/._\.lovable\.app$/;`no topo de cors.ts e reexecutei a lógica exata do teste — saída:`lovable\.app regex.source= \^https:\\\/\\\/\\\.\*\\\.lovable\.app$ | acusa? false` (idem lovable.dev, supabase.co, vercel.app).

**Correção.** Procurar o padrão no texto sem anchor de fim e sem exigir contrabarra antes do `.*`: p.ex. `expect(linhas.some((l) => /https:\\\\\/\\\\\/\\.\\*\\\\\\.(lovable|vercel|supabase)/.test(l))).toBe(false)` sobre `linhas` (que já filtra comentário), ou casar em `compacto` com `new RegExp(String.raw`\^https:\\/\\/\.\*\\.${dominio}\$`)` sem o `$` final da regex externa. Confirmar que a versão nova REPROVA com o curinga injetado antes de dar o fix por pronto.

**Refutador.** CONFIRMADO por execução própria. src/test/cors-sem-curinga-subdominio.test.ts:43 compila, para dominio='lovable\\.app', o source `\^https:\\\/\\\/\\\.\*\\\.lovable\.app\$` — ou seja, procura o TEXTO literal `^https:\/\/\.*\.lovable.app$`. O curinga real seria escrito `/^https:\/\/.*\.lovable\.app$/` (sem contrabarra antes do `.*`, e com `\.` antes de `app`). Rodei a lógica exata do teste contra essa linha: `acusa? false` para os 4 domínios (lovable.app, lovable.dev, supabase.co, vercel.app). Duas correções ao achado: (a) o `$` final é `\\$` no fonte, portanto `$` LITERAL, não âncora de fim — o raciocínio do item (b) do achado está errado; o que mata o guard é a contrabarra sobrando antes do `.*` e a faltando antes de `app`; (b) hoje não há violação viva — supabase/functions/_shared/cors.ts:12-26 tem lista exata e só o curinga de `*.promobrindes.com.br` (domínio próprio). Logo: guard morto sobre invariante de segurança, latente, não bug ativo. Não encontrei este defeito documentado (grep em docs/ e ESTADO-ATUAL.md: só 04-PLANO/05-PROGRESSO citam a etapa 113, não a fragilidade do teste). Produção descoberta: reintroduzir regex de subdomínio curinga em cors.ts passa a suíte verde nas ~89 edges.

### Guard de presets de rate limit lê além do literal RATE_LIMITS e aceita nomes que não são presets

`src/test/edge-runtime-contract.test.ts:102`

**Defeito.** O caso recorta o bloco com `block.slice(0, block.indexOf('};'))`, mas as entradas do objeto terminam em `} as RateLimitConfig,` e o literal fecha com `} as const;` — não existe `};` ali. O recorte só para no primeiro `};` do arquivo, ~2.800 caracteres adiante, já dentro de `checkRateLimit`, e a lista de presets 'conhecidos' absorve parâmetros de função.

**O que fica descoberto.** Simulado com o mesmo algoritmo do teste sobre `rate-limiter.ts`: o conjunto resultante é `['auth','config','datahub','heavy','identifier','light','llm','moderate','oracle','standard','webhook']` — `config` e `identifier` não são presets. `RATE_LIMITS.config` em qualquer edge passaria no guard e resolveria para `undefined` em produção, que é o defeito que o próprio caso documenta ('Preset inexistente cai silenciosamente em undefined').

**Evidência.** TESTE src/test/edge-runtime-contract.test.ts:102-107 `const block = limiterSrc.slice(limiterSrc.indexOf('export const RATE_LIMITS')); const known = new Set(Array.from(block.slice(0, block.indexOf('};')).matchAll(/^\s{2}(\w+)\s*:/gm))…)`. PRODUÇÃO supabase/functions/_shared/rate-limiter.ts:27-43 — entradas terminam em `} as RateLimitConfig,` e o literal fecha em `:43 } as const;`.

**Correção.** Recortar até `'} as const;'` (ou até o primeiro `\n}` na coluna 0) em vez de `'};'`, e afirmar `known.size === 9` para que uma mudança no recorte reprove.

**Refutador.** MEDI com o mesmo algoritmo do teste sobre o arquivo real: o recorte `block.slice(0, block.indexOf('};'))` pega 2.823 caracteres (o literal termina em `} as const;` na linha 43 e as entradas em `} as RateLimitConfig,`, então não há `};` dentro dele) e o `known` resultante é ['auth','config','datahub','heavy','identifier','light','llm','moderate','oracle','standard','webhook'] — 11 nomes, sendo `config` e `identifier` parâmetros de função capturados dentro de `checkRateLimit`, não presets. Os presets reais são 9 (_shared/rate-limiter.ts:27-43). Confirmei também que o pedaço final do recorte já está no corpo de `checkRateLimit` (termina em `retryAfterMs: Math.max(0, resetAt - now)`). Ou seja, `RATE_LIMITS.config` passaria no guard e resolveria para undefined — exatamente o defeito que a mensagem de :120 diz impedir. Subi de baixo para medio: já houve incidente desse tipo neste arquivo (o comentário de :36-39 registra `light`/`moderate` resolvendo para undefined e TypeError no primeiro request).

### Guard de símbolo em Edge Function trata o próprio uso como se fosse o import

`src/test/edge-symbol-guard.test.ts:54`

**Defeito.** A regex de `imported` é `import[\\s\\S]*?\\{[^}]*\\b<helper>\\b[^}]*\\}` — o `[\\s\\S]*?` atravessa o arquivo inteiro a partir de qualquer `import`, e o `{...}` que ela encontra pode ser um bloco de código, não a lista de import. Como toda edge começa com `import { serve } from ...`, qualquer uso do helper dentro de um bloco sem `}` intermediário satisfaz a condição. O teste 'não usa helper compartilhado sem import nem definição local' portanto nunca acusa nada.

**O que fica descoberto.** Reintroduz-se o bug original (`getCorsHeaders` usado sem constar da lista de import, que aconteceu em 7 functions): o guard continua verde e a edge quebra em runtime com `ReferenceError`, só no caminho de erro (rate limit atingido / catch), que é justamente onde o log importa. Hoje não há violação real no repo (varri os 155 .ts com checagem correta: 0 ocorrências), então o defeito é de cobertura, não um bug vivo.

**Evidência.** TESTE src/test/edge-symbol-guard.test.ts:54 `const imported = new RegExp(\`import[\\\\s\\\\S]_?\\\\{[^}]_\\\\b${helper}\\\\b[^}]*\\\\}\`).test(source);`e :57`if (!imported && !declared) offenders.push(...)`. PROVA DE MUTAÇÃO em arquivo real (node, em memória): removi `getCorsHeaders`da lista de import de supabase/functions/geo-code/index.ts:23-34 e o resultado foi`mutado used true imported true declared false`— o trecho que casou é o corpo do handler:`serve(handlerComTelemetria('geo-code', async (req) => { const corsHeaders = getCorsHeaders(req); const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' }`.

**Correção.** Casar só nas declarações de import: extrair `source.match(/^\\s*import[\\s\\S]*?from\\s+['\"][^'\"]+['\"];?/gm)` e procurar `\\b<helper>\\b` apenas nesse recorte (foi assim que medi as 0 violações reais). Validar com a mesma mutação em geo-code/index.ts: a versão corrigida tem de reprovar.

**Refutador.** CONFIRMADO por mutação própria. src/test/edge-symbol-guard.test.ts:54 usa `import[\\s\\S]*?\\{[^}]*\\bgetCorsHeaders\\b[^}]*\\}`. Removi `getCorsHeaders,` da lista de import de supabase/functions/geo-code/index.ts:23-34 (cópia em memória, nenhum arquivo alterado) e rodei a lógica de :51-57: `{used:true, imported:true, declared:false, acusa:false}` — o `[\s\S]*?` parte do primeiro `import` e encontra um `{...}` do corpo do handler, não a lista de import. Com a checagem correta (recorte só das declarações `^\s*import...from '...'`) varri os 155 .ts de supabase/functions: 0 violações reais hoje, então é cobertura morta, não bug vivo. docs/auditoria-estado-2026-08/10-testes-e-ci.md:67 cita este arquivo mas só aponta o teste meta (`files.length > 20`) e o classifica como 'Válido' — o defeito do regex não está documentado. Produção descoberta: helper compartilhado usado sem constar do import volta a passar verde e quebra com ReferenceError em runtime, no caminho de erro.

### Guard de arity do z.record pula justamente _shared/contracts.ts, onde ficam os schemas

`src/test/edge-zod-record-arity.test.ts:25`

**Defeito.** O filtro só considera arquivos que importam literalmente `from '../_shared/mod.ts'` ou que pinam `zod@4.`. Arquivos dentro do próprio `_shared` importam `z` de `'./mod.ts'` e por isso são descartados antes de qualquer verificação — inclusive `_shared/contracts.ts`, que concentra os contratos de várias edges. Além disso o regex só pega a forma de uma linha com `z.unknown()`/`z.any()`: `z.record(z.string())` (também inválido no zod 4) e formas quebradas em duas linhas passam.

**O que fica descoberto.** Alguém escreve `payload: z.record(z.unknown())` em `supabase/functions/_shared/contracts.ts`. O guard fica verde (o arquivo nem é lido), mas o builder do schema quebra no zod 4.6.6 e todas as edges que importam esse contrato passam a cair no caminho de erro com o body inteiro rejeitado — exatamente a falha descrita no cabeçalho do teste.

**Evidência.** Teste: src/test/edge-zod-record-arity.test.ts:25-29 — `const usaShared = /from ['"]\.\.\/_shared\/mod\.ts['"]/.test(src); const usaZod4 = /zod@[4-9]\./.test(src); if (!usaShared && !usaZod4) continue;`. Outro lado: supabase/functions/_shared/contracts.ts:1 — `import { z } from './mod.ts';` (não casa com `../_shared/mod.ts`) e sem `zod@`; esse arquivo usa `z.record` em :9, :14, :403, :418. Medido no repo: 37 arquivos .ts usam `z.`, e 8 deles ficam fora do filtro (`_shared/contracts.ts`, `_shared/cors.ts`, `_shared/promo-tarefas/eventos.ts`, `agent-invoke/contrato.ts`, mais 4 `*_test.ts`).

**Correção.** Trocar o filtro por "arquivo contém `z.` e não pina `zod@3.`" (ou aceitar também `from './mod.ts'`), e trocar o regex de linha por uma varredura de `z.record(` que conte os argumentos do primeiro nível, pegando `z.record(z.string())` e as formas multi-linha.

**Refutador.** Confirmado nos dois lados. src/test/edge-zod-record-arity.test.ts:25-27: `const usaShared = /from ['"]\.\.\/_shared\/mod\.ts['"]/.test(src); const usaZod4 = /zod@[4-9]\./.test(src); if (!usaShared && !usaZod4) continue;`. Outro lado: supabase/functions/_shared/contracts.ts:1 é `import { z } from './mod.ts';` — não casa com `../_shared/mod.ts` — e o arquivo não contém `zod@`, então é descartado antes de qualquer verificação. É justamente onde moram os schemas: `grep -n 'z\.record' supabase/functions/_shared/contracts.ts` devolve 40+ ocorrências (:9, :14, :117, :403, :418, :1304, :1801...). Hoje todas usam a forma correta de 2 argumentos (`z.record(z.string(), z.unknown())`), então não há infração viva — por isso mantenho medio e não alto: o defeito é o guard cego, não uma quebra atual. Mutação confirmada: inserir `z.record(z.unknown())` em contracts.ts deixa o guard verde porque o arquivo nem é lido.

### paginação de resolução de entidades: o mock entrega `count` sem que ninguém exija `{ count: 'exact' }`

`src/test/entity-resolution-logs-paginacao.test.tsx:30`

**Defeito.** O builder falso tem `b.select = (cols: string) => { state.selects.push(cols); return b; }` — o SEGUNDO argumento do `select` é descartado, e o resultado devolve `count: state.count` sempre. Nenhuma asserção verifica que a consulta de contagem passou `{ count: 'exact', head: true }`, que é a única forma de o PostgREST devolver `count` de verdade.

**O que fica descoberto.** Remover (ou trocar por `'planned'`/`'estimated'`) o `{ count: 'exact', head: true }` do `usePaginatedQuery` faz o PostgREST devolver `count: null` em produção → `total = 0` → o card volta a dizer "Total 0" e `PaginationControls` some, que é literalmente o bug da etapa 258 que este arquivo diz ter fechado. O teste continua mostrando `1–20 de 320` porque o mock inventa o `count`.

**Evidência.** TESTE src/test/entity-resolution-logs-paginacao.test.tsx:29-33 `const result = () => ({ data: state.rows, error: null, count: state.count }); b.select = (cols: string) => { state.selects.push(cols); return b; };` e :80-81 `expect(screen.getByText('320')).toBeTruthy(); expect(screen.getByText('1–20 de 320')).toBeTruthy();`. PRODUÇÃO src/hooks/use-paginated-query.ts:85-90 `let countQuery = countBuilder.select('*', { count: 'exact', head: true }); … const { count } = await countQuery; const total = count ?? 0;`.

**Correção.** Registrar também as opções (`state.selectOpts.push(options)`) e asserir `{ count: 'exact', head: true }` na consulta de contagem; acrescentar um caso com `count: null` afirmando que a tela diz "Total" e não inventa paginação.

**Refutador.** Confere nas duas pontas. TESTE src/test/entity-resolution-logs-paginacao.test.tsx:29-33: `result()` devolve `count: state.count` sempre e `b.select = (cols: string) => { state.selects.push(cols); return b; }` descarta o 2º argumento; nenhum dos 4 casos olha opções de select (só :103, que checa a string de colunas). PRODUÇÃO src/hooks/use-paginated-query.ts:85 `countBuilder.select('*', { count: 'exact', head: true })` e :90 `const total = count ?? 0`. Verifiquei que não há outro teste do hook: `grep -rn "usePaginatedQuery|count: 'exact'" src/test tests e2e` só acha asserções desse par em visibilidade-operacional.test.tsx:208, evaluations-scoring.test.ts:137 e monitoring-paginacao.test.ts:89 — todas de outros fluxos. Remover as opções deixa `count: null` em produção (Total 0, controles somem) com este teste verde em '1–20 de 320'.

### Guard do eval-engine sobrevive justamente à mutação que ele existe para pegar (persisted=true incondicional)

`src/test/eval-engine-gravacao-contrato.test.ts:35`

**Defeito.** O guard é textual e só exige a PRESENÇA dos tokens `let persisted = false;`, `persisted = true;` e `persisted,` no corpo da resposta. Não exige que `persisted = true` seja condicionado a `!evalErr`.

**O que fica descoberto.** Movendo `persisted = true;` para fora do `else` (ou apagando o `if (evalErr)`), uma recusa de RLS volta a virar `200 {persisted: true}` sem linha em `eval_runs` — que é o defeito 2 descrito no próprio cabeçalho do arquivo (linhas 11-13). Os quatro casos continuam verdes. Fica descoberto: o usuário vê 'avaliação gravada' e nada foi gravado. (Secundário: `not.toMatch(/catch\s*{\s*}/)` na linha 32 não pega `catch (e) {}`, que engole o erro do mesmo jeito.)

**Evidência.** teste src/test/eval-engine-gravacao-contrato.test.ts:36-41 `expect(src).toMatch(/let persisted = false;/); expect(src).toMatch(/persisted = true;/); ... expect(resposta).toMatch(/persisted,/)` · produção supabase/functions/eval-engine-v2/index.ts:300-305 `const { error: evalErr } = await supabase.from('eval_runs').insert({...}); if (evalErr) { console.error(...) } else { persisted = true; }`

**Correção.** Exigir a forma condicional no regex (`/if\s*\(evalErr\)[\s\S]{0,200}else\s*{\s*persisted = true;/`) ou, melhor, extrair o bloco de gravação para um módulo importável e testar com um duplo de `supabase` que devolve `{error}`.

**Refutador.** Confirmado. src/test/eval-engine-gravacao-contrato.test.ts:29-32 exige só o destructuring `const { error: evalErr } = await supabase.from('eval_runs').insert(` e a ausência de `catch {}`; :37-41 exige a presença de `let persisted = false;`, `persisted = true;` e `persisted,` no corpo da resposta. Produção: supabase/functions/eval-engine-v2/index.ts:296-305 `const { error: evalErr } = ... ; if (evalErr) { console.error(...) } else { persisted = true; }`. Mover `persisted = true;` para fora do else (ou apagar o `if (evalErr)`) mantém os 4 regexes casando → verde, com recusa de RLS voltando a virar 200 `{persisted:true}` — o defeito 2 do próprio cabeçalho (:11-13). O ponto secundário também confere: `/catch\s*{\s*}/` não casa `catch (e) {}`. Nada sobre isso em docs/ (grep por eval-engine-gravacao-contrato: zero).

### graph-executions-paginacao: o `count: 'exact'` que produz o total não é verificado

`src/test/graph-executions-paginacao.test.tsx:18`

**Defeito.** O mock registra as colunas do `select` em `state.selects` (linha 19) e ignora o segundo argumento — justamente onde vai `{ count: 'exact', head: true }`. `state.selects` é coletado nos três testes e nunca aparece em nenhum `expect`. O mock devolve `count: state.count` incondicionalmente, então o total 480 e as 24 páginas aparecem na tela mesmo que o código pare de pedir contagem exata.

**O que fica descoberto.** Mutação: trocar `src/hooks/use-paginated-query.ts:85` de `.select('*', { count: 'exact', head: true })` para `.select('*')`. Os três testes continuam verdes. Em produção o PostgREST devolve `count: null`, `total` vira 0 (`const total = count ?? 0`, :90), o rodapé mostra "1–20 de 0" e o controle de páginas some — a regressão que o arquivo existe para impedir (janela fixa de 200) volta sem alarme. O `head: true` também não é verificado: perdê-lo faz a consulta de contagem baixar todas as linhas da tabela.

**Evidência.** src/test/graph-executions-paginacao.test.tsx:18-21 `b.select = (cols: string) => { state.selects.push(cols); return b; };` — assinatura de 1 parâmetro; `state.selects` nunca é asserido (as asserções são só :84-87, :99, :109). Outro lado: src/hooks/use-paginated-query.ts:85 `let countQuery = countBuilder.select('*', { count: 'exact', head: true });` e :89-90 `const { count } = await countQuery; const total = count ?? 0;`.

**Correção.** Registrar o segundo argumento no mock e asserir: `expect(state.selects).toContainEqual(['*', { count: 'exact', head: true }])`.

**Refutador.** Li o arquivo inteiro (110 linhas). src/test/graph-executions-paginacao.test.tsx:18-21 define `b.select = (cols: string) => { state.selects.push(cols); return b; }` — assinatura de 1 parametro, o segundo argumento e descartado — e `state.selects` nao aparece em nenhuma asserção (as unicas sao :84-87, :99, :109). O mock devolve `count: state.count` em `result()` (:17) de forma incondicional, inclusive no `b.then` (:31) que e o que resolve a query de contagem. Outro lado confirmado: src/pages/GraphExecutionsPage.tsx:9,43 usa `usePaginatedQuery`, e src/hooks/use-paginated-query.ts:85 `countBuilder.select('*', { count: 'exact', head: true })` com :89-90 `const { count } = await countQuery; const total = count ?? 0;`. Mutando para `.select('*')` os tres casos seguem verdes e em producao `total` cai para 0 (rodape e paginador somem).

### guardrailsMLService: os casos afirmam sobre o retorno do mock, não sobre o que o serviço envia

`src/test/guardrails-ml-service.test.ts:20`

**Defeito.** `result.allowed` e `result.direction` vêm do próprio objeto fixado em `mockInvoke` (linha 3-6); o serviço só repassa `data`. Nenhum caso assere o nome da edge invocada nem o `body` — ou seja, nada prova que `checkInput` manda `direction: 'input'` e que a edge chamada é `guardrails-ml`.

**O que fica descoberto.** Trocar `direction: 'input'` por `'output'` em guardrailsMLService.ts:28 (ou o nome da edge para qualquer outro) mantém os 4 casos verdes. Em produção a verificação de entrada deixaria de rodar a camada de prompt-injection (a edge só a executa quando `direction === 'input'`) e passaria a rodar a de segredos — texto de usuário com injeção entraria sem ser barrado, e o painel continuaria exibindo 'allowed'.

**Evidência.** TESTE: src/test/guardrails-ml-service.test.ts:3-6 `const mockInvoke = vi.fn().mockResolvedValue({ data: { allowed: true, direction: 'input', ... } })` e :20-21 `expect(result.allowed).toBe(true); expect(result.direction).toBe('input');` — sem nenhum `expect(mockInvoke).toHaveBeenCalledWith(...)`. OUTRO LADO: src/services/guardrailsMLService.ts:27-28 `invoke('guardrails-ml', { body: { text, direction: 'input', agent_id, mode } })` e :34 `return data as GuardrailResponse` (sem validação); supabase/functions/guardrails-ml/index.ts:171-179 `if (direction === 'input') { results.push(detectPromptInjection(text)); ... } else { ... results.push(detectSecrets(text)); }`.

**Correção.** Assertar a chamada: `expect(mockInvoke).toHaveBeenCalledWith('guardrails-ml', { body: expect.objectContaining({ direction: 'input' }) })` em checkInput e `'output'` em checkOutput.

**Refutador.** Conferido linha a linha. src/test/guardrails-ml-service.test.ts:3-6 fixa `mockResolvedValue({ data: { allowed: true, direction: 'input', ... } })` e :20-21 afirma `result.allowed`/`result.direction` — valores do próprio mock; src/services/guardrailsMLService.ts:34 só faz `return data as GuardrailResponse`, sem validar. Nenhum `expect(mockInvoke).toHaveBeenCalledWith` no arquivo (grep: zero ocorrências), e nenhum outro teste do repo assere o body do invoke — `grep -rn direction src/test/*.ts*` com `invoke|toHaveBeenCalled` não devolve nada, e src/test/use-guardrails.test.ts mocka o serviço inteiro (só repete `direction: 'input'` em :32 como dado do mock). Mutação confirmada: trocar `direction: 'input'` por `'output'` em guardrailsMLService.ts:28 (ou o nome da edge em :27) mantém os 4 casos verdes. Outro lado confere: supabase/functions/guardrails-ml/index.ts ramifica em `if (direction === 'input')` empilhando `detectPromptInjection/detectPII/detectToxicity`, senão `detectPII/detectToxicity/detectSecrets` — a camada de prompt-injection (12 padrões em :45-58) só roda com `direction === 'input'`. Comportamento descoberto: verificação de entrada do runtime (src/hooks/useGuardrails.ts:62 -> checkInput) deixar de rodar a camada antiinjeção sem nenhum teste reprovar.

### healthAlertsService: nenhum alerta é verificado — o mock substitui justamente o efeito observável

`src/test/health-alerts-service.test.ts:3`

**Defeito.** Três problemas somados. (a) O mock do store devolve um `vi.fn()` NOVO a cada `getState()` (`useNotificationStore: { getState: () => ({ add: vi.fn() }) }`), então é impossível, por construção, afirmar que uma notificação foi emitida. (b) `expect(checkOnce()).resolves.not.toThrow()` (linha 30) não afirma nada sobre o comportamento: verificado nesta sessão que `.resolves.not.toThrow()` passa para qualquer valor resolvido — equivale a um `await` sozinho. (c) Os mocks devolvem tudo `healthy`, e `buildTransitionAlert(null, 'healthy', ...)` devolve `null` (healthAlertsService.ts:73-74) — o caminho de emissão nunca é sequer executado. Este é o único arquivo de teste do serviço.

**O que fica descoberto.** Troquei mentalmente o corpo inteiro de `buildTransitionAlert` por `return null` e apaguei as chamadas a `emit`: os 4 casos continuam verdes. Efeito em produção: as 6 regras de transição documentadas no cabeçalho do serviço (healthy→degraded, healthy→critical, degraded→critical, X→healthy, critical→degraded, mesmo estado→silêncio) e os alertas por banco (`Banco offline: X` / `Banco recuperado: X`) não têm nenhuma verificação. O dono deixa de receber o aviso de que um dos bancos do DataHub caiu e ninguém percebe pela CI.

**Evidência.** TESTE src/test/health-alerts-service.test.ts:3-5 (`getState: () => ({ add: vi.fn() })`), :28-31 (`await expect(checkOnce()).resolves.not.toThrow();` — única asserção do caso), :33-41 (só `toHaveProperty`, sem nenhum valor). PRODUÇÃO src/services/healthAlertsService.ts:133 (`useNotificationStore.getState().add({...})`), :159 (`const alert = buildTransitionAlert(STATE.systemStatus, overall, 'Sistema'); if (alert) emit(alert, '/monitoring');`), :181-190 (`emit({ title: \`Banco offline: ${proj.project}\`, ... })`). Único consumidor/teste: `grep -rln healthAlertsService src` → src/components/shared/HealthAlertsMounter.tsx e este arquivo de teste.

**Correção.** Criar o espião uma vez (`const add = vi.fn(); vi.mock(... () => ({ useNotificationStore: { getState: () => ({ add }) } }))`) e escrever casos por transição: mockar `getSystemHealth` com `down`/`degraded`, chamar `checkOnce()` duas vezes e afirmar `add` chamado com o título/priority esperados na transição e NÃO chamado quando o estado repete. Resetar `STATE` entre casos (hoje ele vaza de um teste para o outro).

**Refutador.** Confirmado nos três pontos, e este serviço roda mesmo em produção. (a) src/test/health-alerts-service.test.ts:3-5 — `useNotificationStore: { getState: () => ({ add: vi.fn() }) }`: vi.fn() novo a cada getState(), então o espião que o service usa em healthAlertsService.ts:133 nunca é o mesmo que o teste poderia inspecionar. (b) linha 30 `await expect(checkOnce()).resolves.not.toThrow()` — rodei `expect(Promise.resolve(42)).resolves.not.toThrow()` e `Promise.resolve(undefined)`: ambos passam; equivale a um await (e checkOnce tem try/catch interno em 153-165 e 168+, nunca lança). (c) os mocks devolvem tudo 'healthy' e reachable:true, e buildTransitionAlert(null,'healthy',...) devolve null em healthAlertsService.ts:73-74 — nenhuma das 6 transições (75-128) nem os alertas por banco (181-199) é executada. Checado o outro lado: `grep -rln healthAlertsService src` → só src/components/shared/HealthAlertsMounter.tsx e este teste, e o mounter está montado em src/App.tsx:210 com start(300_000). Ou seja, o laço roda de verdade e 'Banco offline: X' não tem nenhuma verificação. Baixei de alto para médio porque o alvo é código vivo mas o achado é, no fim, ausência de asserção sobre caminho nunca executado — não há mutação que torne o teste vermelho hoje, e também nenhuma que o torne verde indevidamente.

### Guard do limite de corpo testa uma reimplementação: mexer no atalho de performance da função real não quebra nada

`src/test/limite-corpo-em-bytes.test.ts:16`

**Defeito.** A função `excedeLimiteEmBytes` é reescrita no teste (`/** Mesma função que _shared/validation.ts aplica, reescrita aqui para ser exercida. */`) e os três primeiros casos exercitam só a cópia. O guard textual que sobra exige apenas que `if (excedeLimiteEmBytes(rawBody))` e `new TextEncoder().encode(rawBody).byteLength` apareçam no arquivo real.

**O que fica descoberto.** Trocar `MAX_BODY_SIZE / 3` por `MAX_BODY_SIZE` na linha 70 de validation.ts faz a medição em bytes nunca rodar para corpos entre MAX/3 e MAX unidades UTF-16 — volta exatamente a frouxidão de até 3x que o arquivo diz ter corrigido (10 MB declarados aceitando ~30 MB reais), em TODA edge function que usa `parseBody`. Os cinco casos seguem verdes: a cópia no teste não mudou e os dois regexes ainda casam.

**Evidência.** teste src/test/limite-corpo-em-bytes.test.ts:15-20 `/** Mesma função ... reescrita aqui */ function excedeLimiteEmBytes(rawBody: string, max = MAX) { ... if (rawBody.length <= max / 3) return false; ... }` e :70-77 (guard textual) · produção supabase/functions/_shared/validation.ts:68-72 `function excedeLimiteEmBytes(rawBody: string): boolean { if (rawBody.length > MAX_BODY_SIZE) return true; if (rawBody.length <= MAX_BODY_SIZE / 3) return false; return new TextEncoder().encode(rawBody).byteLength > MAX_BODY_SIZE; }`

**Correção.** Exportar `excedeLimiteEmBytes` de um módulo sem dependência de `Deno` (ou de `_shared/`), importá-lo no teste e apagar a cópia; os casos de aritmética passam a medir o código que roda.

**Refutador.** Confirmado. src/test/limite-corpo-em-bytes.test.ts:15-20 reimplementa `excedeLimiteEmBytes` com o comentário 'reescrita aqui para ser exercida', e os casos :31-58 exercitam só a cópia; o guard textual :70-77 exige apenas `if (excedeLimiteEmBytes(rawBody))` e `new TextEncoder().encode(rawBody).byteLength`. Produção: supabase/functions/_shared/validation.ts:68-72 (`if (rawBody.length > MAX_BODY_SIZE) return true; if (rawBody.length <= MAX_BODY_SIZE / 3) return false; return new TextEncoder()...`). Trocar `MAX_BODY_SIZE / 3` por `MAX_BODY_SIZE` faz a terceira linha virar código inalcançável (a primeira já cobriu o resto) e os dois regexes continuam casando → verde com a frouxidão de até 3x de volta em tudo que usa `parseBody`. Em docs/qa/05-PROGRESSO.md:625 o arquivo só aparece como artefato resgatado, não como achado.

### Cinco casos do gateway afirmam o contrato INVERSO ao que a produção aplica (role tool, clamp de temperature/max_tokens, stream string)

`src/test/llm-gateway-providers.test.ts:313`

**Defeito.** Os casos de `validateRequest` documentam um contrato que o schema real rejeita ou aceita ao contrário. Como a função testada é a cópia local, os testes passam enquanto a API real se comporta de outro jeito.

**O que fica descoberto.** Quem lê o teste conclui: (a) `role: 'tool'` é recusado — produção ACEITA (`z.enum([... 'tool'])`), então mensagem de ferramenta entra no prompt; (b) `temperature: 10` e `max_tokens: 0` são 'clampados' — produção devolve 400 e a requisição do usuário morre em vez de ser ajustada; (c) `max_tokens: 99999` vira 32000 — produção aceita 99999 (teto é 128000), ou seja o custo real por chamada pode ser 3x o que o teste afirma ser o teto; (d) `max_tokens: 100.7` vira 100 — `.int()` recusa com 400; (e) `stream: 'true'` (string) é válido com stream desligado — `z.boolean()` recusa com 400. Fica descoberto: todo o comportamento de borda do endpoint de LLM, inclusive o teto de tokens que governa custo.

**Evidência.** teste src/test/llm-gateway-providers.test.ts:313-317 `it('rejeita role inválido (tool)' ... .toBe(false))` e :332-337 `it('clamp max_tokens 1-32000' ... expect(r2.valid && r2.data.max_tokens).toBe(32000))` · produção supabase/functions/_shared/contracts.ts:79 `role: z.enum(['system', 'user', 'assistant', 'tool'])` e :87 `max_tokens: z.number().int().min(1).max(128000).default(4000)` e :86 `temperature: z.number().min(0).max(2).default(0.7)`

**Correção.** Trocar os casos por testes do `LLMGatewayContracts.v1`/`v2` reais (`schema.safeParse(body)`), que é o que `parseBody` executa em `index.ts:849`.

**Refutador.** Conferi os dois lados. Teste: src/test/llm-gateway-providers.test.ts:313 `it('rejeita role inválido (tool)')` → `.valid === false`; :332 `it('clamp max_tokens 1-32000')` → 0 vira 1 e 99999 vira 32000; :339 `max_tokens: 100.7` vira 100; :367 `stream: 'true'` aceito; e o clamp de temperature (10 → 2) logo acima. Produção: supabase/functions/_shared/contracts.ts:79 `role: z.enum(['system','user','assistant','tool'])`, :86 `temperature: z.number().min(0).max(2)`, :87 `max_tokens: z.number().int().min(1).max(128000)`, `stream: z.boolean()` — zod REJEITA (422) em vez de clampar, aceita role tool e recusa 100.7 e 'true'. É o schema que roda: index.ts:849 `await parseBody(req, LLMGatewayContracts, ...)`. Nenhum teste do repo importa `LLMGatewayContracts` (grep em src/test/*.ts: só menções textuais em guards de outros arquivos). Baixei de alto para medio: o efeito é documentação invertida do contrato + borda do endpoint sem cobertura, não quebra ativa. Não encontrei este ponto específico em docs/ (o que está lá, F1-53, é só 'teste-espelho').

### mcp-reconnect: o teste que diz travar `tools_discovered` nunca o verifica

`src/test/mcp-reconnect.test.ts:45`

**Defeito.** O caso se chama "grava connected e as tools quando o connect resolve" e o cabeçalho do arquivo declara que o defeito de produto era `tools_discovered: []` para sempre. A asserção usa `expect.objectContaining({ status: 'connected', error: null })` — `objectContaining` ignora qualquer chave não listada, e `tools_discovered` não está listada. A constante `tools` (linha 39) é injetada no mock do connect e nunca aparece em nenhum `expect`.

**O que fica descoberto.** Mutação: trocar `src/lib/mcp/mcpRegistry.ts:129` de `tools_discovered: asJson(tools ...)` para `tools_discovered: asJson([])` (ou remover a chave). Os dois testes do arquivo continuam verdes. Na tela, o servidor MCP volta a aparecer como `connected` com zero ferramentas descobertas — exatamente o defeito da etapa 274 — e nenhum teste acusa.

**Evidência.** src/test/mcp-reconnect.test.ts:39 `const tools = [{ name: 'buscar', description: 'Busca' }];` / :45-47 `expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'connected', error: null }))` — `tools` não é usado em nenhuma asserção. Outro lado: src/lib/mcp/mcpRegistry.ts:127-131 `.update({ status, tools_discovered: asJson(tools as unknown as Record<string, unknown>[]), error: errorMsg })`.

**Correção.** Trocar por `expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'connected', error: null, tools_discovered: tools }))`.

**Refutador.** Conferi os dois lados. src/test/mcp-reconnect.test.ts:39 declara `const tools = [{ name: 'buscar', ... }]` e :45-47 asserta so `expect.objectContaining({ status: 'connected', error: null })`; `tools` nao aparece em nenhum `expect` do arquivo (61 linhas lidas na integra). O outro lado grava a chave: src/lib/mcp/mcpRegistry.ts:126-131 `.update({ status, tools_discovered: asJson(tools as unknown as Record<string, unknown>[]), error: errorMsg })`. `objectContaining` ignora chaves nao listadas, entao trocar o valor por `asJson([])` deixa os dois casos verdes — e o cabecalho :5 diz que `tools_discovered: []` para sempre era justamente o defeito da etapa 274. Rebaixo de alto para medio: o status ainda e travado, so a lista de tools fica descoberta.

### Teste do NLP só checa presença de chave: trocar o mapeamento de campos passa verde

`src/test/nlp-pipeline-service.test.ts:141`

**Defeito.** `analyzeWhatsAppMessage returns structured result` afirma apenas `toHaveProperty('order' | 'sentiment' | 'entities')`. Como o serviço usa fallbacks (`|| {}`, `|| 'neutral'`, `|| []`), as três chaves existem para QUALQUER resposta da edge — inclusive `{}` — então a asserção é verdadeira por construção.

**O que fica descoberto.** Trocar `order: result.ner?.structured_order` por `order: result.ner?.entities` (ou por qualquer outro campo) mantém o teste verde, e a tela de WhatsApp passa a montar o pedido a partir da lista de entidades em vez do pedido estruturado. Também não há asserção de que `invoke` foi chamado com `'nlp-pipeline'` e `{ text, pipeline }` — renomear a edge invocada não quebra nada. Fica descoberto: o mapeamento edge→UI do pedido extraído da mensagem do cliente.

**Evidência.** teste src/test/nlp-pipeline-service.test.ts:141-147 `const result = await analyzeWhatsAppMessage('Quero 50 canecas personalizadas'); expect(result).toHaveProperty('order'); expect(result).toHaveProperty('sentiment'); expect(result).toHaveProperty('entities');` · produção src/services/nlpPipelineService.ts:56-63 `return { order: result.ner?.structured_order || {}, sentiment: result.sentiment?.label || 'neutral', entities: result.ner?.entities || [] };`

**Correção.** Afirmar os valores (`expect(result.order).toEqual({ product: 'caneca' })`, `expect(result.sentiment).toBe('positive')`, `expect(result.entities).toHaveLength(1)`) e o contrato da invocação (`expect(mockInvoke).toHaveBeenCalledWith('nlp-pipeline', { body: { text, pipeline: ['ner','sentiment'] } })`), além de um caso com `data: {}` para exercitar os fallbacks.

**Refutador.** Confirmado. src/test/nlp-pipeline-service.test.ts:36-42 só faz `toHaveProperty('order'|'sentiment'|'entities')`; produção src/services/nlpPipelineService.ts:56-60 `order: result.ner?.structured_order || {}, sentiment: result.sentiment?.label || 'neutral', entities: result.ner?.entities || []` — as três chaves existem para qualquer resposta, inclusive `{}`, então a asserção é verdadeira por construção e trocar `structured_order` por `entities` mantém verde. Também não há asserção sobre a invocação (`'nlp-pipeline'`, `{ text, pipeline }`) em nenhum dos três casos. Nada em docs/ sobre este arquivo.

### Mock de paginação não resolve o `.in()`: a hidratação de títulos dos backlinks nunca é verificada

`src/test/notebook-paginacao.test.ts:32`

**Defeito.** O builder do mock só vira Promise em `b.range` (linha 40-43). `b.in` devolve o próprio builder, que não tem `then`. Em `fetchTitles` o código faz `await ...in('id', batch)` e destrutura `{ data, error }` de um objeto comum: `data` é `undefined`, cai no `?? []` e o Map de títulos sai sempre vazio. O teste conta os lotes e nada mais — nenhuma asserção sobre `source_title` nas linhas devolvidas.

**O que fica descoberto.** Trocar `titles.set(r.id, r.title)` por chave errada, ou devolver Map vazio em `fetchTitles`, mantém os 5 testes verdes; na tela, todo backlink do Super Cérebro passa a exibir '(sem título)'. Fica descoberto o próprio resultado da hidratação que o caso diz exercitar ('fatia os ids da hidratação de títulos').

**Evidência.** src/test/notebook-paginacao.test.ts:32-35 `b.in = (_col, ids) => { state.calls.push(...); return b; }` (sem `then`, ao contrário de `b.range` na linha 40-43); teste em src/test/notebook-paginacao.test.ts:101-104 só afirma `lotes` e tamanho do array de ids. Outro lado: src/services/notesService.ts:265-271 `const { data, error } = await supabaseExternal.from(table).select('id,title').in('id', batch); ... titles.set(r.id, r.title)` e notesService.ts:306 `source_title: titles.get(r.source_id) ?? '(sem título)'`.

**Correção.** Fazer `b.in` resolver com linhas de título (ou dar `then` ao builder) e afirmar que `listBacklinks` devolve `source_title` preenchido para os ids hidratados e '(sem título)' só para os que faltaram.

**Refutador.** Conferi src/test/notebook-paginacao.test.ts:32-35: `b.in` registra a chamada e devolve `b`, sem `then` (contraste com `b.range`, linhas 40-43, que devolve Promise). Outro lado em src/services/notesService.ts:257-272: `const { data, error } = await supabaseExternal.from(table).select('id,title').in('id', batch)` — await em objeto não-thenable devolve o próprio builder, `data` fica undefined, cai no `?? []` (linha 269-271) e o Map sai vazio; `error` undefined não dispara o throw. As asserções dos casos 101-112 cobrem só quantidade de lotes e tamanho do array de ids; nada afirma `source_title`, que notesService.ts:305-306 resolve com `titles.get(r.source_id) ?? '(sem título)'`.

### oracle-comparison-aggregate reimplementa no teste a lógica do OracleComparisonPanel e não cobre nada

`src/test/oracle-comparison-aggregate.test.ts:29`

**Defeito.** `pickWinner` e `aggregate` são copiados para dentro do teste ("Pure functions extracted from OracleComparisonPanel — kept in sync"). A lógica real é inline no componente e não é exportada, então nenhum dos 9 casos toca o código de produção. O caso "export payload has expected fields" é ainda mais circular: o teste monta o objeto e afirma sobre o objeto que ele mesmo acabou de montar.

**O que fica descoberto.** Trocar `>` por `>=` no reduce do vencedor, somar latência sem dividir, ou incluir runs com status 'failed' no custo — tudo em OracleComparisonPanel.tsx — mantém a suíte 100% verde. Fica descoberto o número de custo em USD e o rótulo de "vencedor" mostrados ao usuário. O payload de exportação real também já diverge do testado: inclui `preset_id` e `error`, que o teste não conhece.

**Evidência.** TESTE src/test/oracle-comparison-aggregate.test.ts:29-50 (cópia de `pickWinner`/`aggregate`) e :149-161 (payload montado no próprio teste). PRODUÇÃO src/components/oracle/OracleComparisonPanel.tsx:146-164 `const successfulRuns = runs.filter(...); const winnerMode = ... reduce(...); const aggregate = successfulRuns.reduce(...)` — nada exportado; :171-185 payload real com `preset_id` e `error`.

**Correção.** Extrair `pickWinner`/`aggregate`/`buildExportPayload` para um módulo e importá-los no teste (o componente passa a consumir o mesmo módulo); remover as cópias.

**Refutador.** CONFIRMADO. Teste: src/test/oracle-comparison-aggregate.test.ts:28-49 traz as cópias (`// Pure functions extracted from OracleComparisonPanel — kept in sync.` + `function pickWinner` e `function aggregate`), sem nenhum import do componente. Produção: src/components/oracle/OracleComparisonPanel.tsx:146-164 tem a mesma lógica inline (`const successfulRuns = runs.filter(...)`, `reduce` do vencedor por `confidence_score`, `aggregate.avgLatency = aggregate.avgLatency / successfulRuns.length`) e `grep -n '^export' OracleComparisonPanel.tsx` devolve só :45 `export function OracleComparisonPanel()` — nada daquilo é exportado, então trocar `>` por `>=` ou remover a divisão da latência mantém a suíte verde. O caso do payload é circular de fato: :145-161 monta o objeto e :162-166 afirma sobre o objeto que acabou de montar; o payload real (:171-182 do componente) tem `preset_id` e `error`, ausentes do testado. Baixei para medio: é teste morto/circular, sem quebra observável de produção hoje.

### otel-genai chama a edge de verdade: o teste depende de rede e nunca exercita o caminho feliz

`src/test/otel-genai.test.ts:25`

**Defeito.** `estimateCost` invoca `supabaseExternal.functions.invoke('cost-calculator', ...)` e o teste não faz `vi.mock` de nenhum client; o setup global (src/test/setup.ts) também não mocka fetch. O vitest roda com `VITE_SUPABASE_URL: 'https://placeholder.supabase.co'`, então o teste dispara uma requisição HTTP real, que falha, cai no `catch` e mede o fallback local — enquanto o nome do caso diz "estimates cost for known models".

**O que fica descoberto.** O resultado do teste passa a depender do DNS/proxy da máquina: onde `placeholder.supabase.co` resolve (wildcard de provedor, proxy corporativo), a chamada pode demorar ou devolver um corpo inesperado, tornando o caso lento ou intermitente sem nenhuma mudança no código. E o caminho que o comentário de produção diz ter sido quebrado três vezes (chave errada, nome de campo `input_tokens` vs `inputTokens`, leitura de `cost_usd` vs `costUsd`) permanece sem nenhum teste — só o fallback `localCostUsd` é coberto.

**Evidência.** TESTE src/test/otel-genai.test.ts:22-32 (`await estimateCost('claude-sonnet-4-20250514', 1000, 500)` sem mock algum). PRODUÇÃO src/lib/otel-genai.ts:104-114 `const { data, error } = await supabaseExternal.functions.invoke('cost-calculator', { body: { model, inputTokens, outputTokens } }); if (!error && typeof data?.costUsd === 'number') return data.costUsd; ... catch (err) { logger.error('Failed to fetch from cost-calculator edge function, falling back to local estimation...') }` e :124 `const reserva = localCostUsd(...)`. CONFIG vitest.config.ts:23-26 env `VITE_SUPABASE_URL: 'https://placeholder.supabase.co'`; src/test/setup.ts não mocka fetch nem supabase. Execução nesta sessão: `npx vitest run src/test/otel-genai.test.ts` → 2 passed (947ms), ou seja passando pelo fallback.

**Correção.** Mockar `functions.invoke` nos dois sentidos: um caso devolvendo `{ costUsd }` (prova o caminho feliz e os nomes dos campos do payload) e outro com erro (prova o fallback), e testar `localCostUsd` diretamente.

**Refutador.** CONFIRMADO nos quatro pontos. Teste: src/test/otel-genai.test.ts tem 33 linhas, zero `vi.mock` — :21-31 chama `await estimateCost('claude-sonnet-4-20250514', 1000, 500)` direto. Produção: src/lib/otel-genai.ts:104-106 `await supabaseExternal.functions.invoke('cost-calculator', { body: { model, inputTokens, outputTokens } })`, com catch em :109-114 e `const reserva = localCostUsd(...)` em :122 — ou seja, o que o teste mede é o fallback. Config: vitest.config.ts:24-26 `VITE_SUPABASE_URL: 'https://placeholder.supabase.co'`. Setup: li src/test/setup.ts inteiro (34 linhas) — só jest-dom, cleanup/useRealTimers, matchMedia e scrollIntoView; nenhum mock de fetch ou de supabase. Logo o caso dispara requisição HTTP real a um host placeholder a cada execução (lento/intermitente conforme DNS e proxy) e o caminho feliz — justamente os três defeitos que o comentário de :96-103 diz já terem quebrado (chave, `inputTokens` vs `input_tokens`, `costUsd` vs `cost_usd`) — fica sem nenhuma prova.

### 'recency boost applies for recently-used skills' não afirma nada sobre o boost de recência

`src/test/progressive-skill-loader.test.ts:200`

**Defeito.** O caso define `skill.lastUsed = new Date().toISOString()` e depois afirma só `expect(emailMatch!.score).toBeGreaterThan(0)` — o que a própria correspondência por keyword já garante (o caso de linha 150 prova isso com o mesmo tipo de entrada).

**O que fica descoberto.** Apagar `recencyBoost` da soma do score (`progressiveSkillLoader.ts:174`) e o teste passa. Comportamento de produção descoberto: a ordenação que decide QUAIS skills entram no orçamento de tokens do prompt — skills recém-usadas deixariam de ser priorizadas sem nenhuma reprovação.

**Evidência.** TESTE src/test/progressive-skill-loader.test.ts:193-201 `skill.lastUsed = new Date().toISOString(); … expect(emailMatch!.score).toBeGreaterThan(0);`. PRODUÇÃO src/services/progressiveSkillLoader.ts:167-175 `const recencyBoost = skill.lastUsed ? Math.max(0, 0.1 - (Date.now() - new Date(skill.lastUsed).getTime()) / (86400000 * 7)) : 0; … keywordScore * 0.5 + nameScore * 0.2 + descScore * 0.15 + recencyBoost + priorityBoost`.

**Correção.** Comparar os dois scores: medir o score com `lastUsed` indefinido, depois com `lastUsed = agora`, e exigir que o segundo seja maior (a diferença esperada é ~0.1).

**Refutador.** Conferi src/test/progressive-skill-loader.test.ts:193-201: define `skill.lastUsed = new Date().toISOString()` e afirma só `expect(emailMatch!.score).toBeGreaterThan(0)`. Conferi o setup do describe (:122-129): `email-sender` tem `keywords: ['email','send','notification']` e `priority: 5`. Com a consulta 'send email notification' do caso, src/services/progressiveSkillLoader.ts:163 dá keywordScore = 3/3 → score ≈ 0.5·1 + priorityBoost 0.05 ≈ 0.55 mesmo com `recencyBoost` (:167-171) removido da soma de :175. Logo a asserção sobrevive à mutação exata que o título promete cobrir. Confirmado.

### Asserção dentro de `if` e casos de minScore que não exercitam a opção minScore

`src/test/progressive-skill-loader.test.ts:315`

**Defeito.** Três casos se autoanulam: (a) 'strategy is semantic…' põe a única asserção dentro de `if (result.loaded.length > 0)`; (b) 'minScore filters low-scoring skills' só itera sobre o que sobrou (`nonCore.forEach(...)`) — com a consulta usada, `nonCore` é vazio e zero asserções rodam; (c) 'uses higher minScore (0.2) and maxSkills (3)' só afirma `length <= 3`, nada sobre o minScore citado no título.

**O que fica descoberto.** (a) Se `loadSkillsForTask` passar a devolver `loaded: []` (ex.: budget mal calculado), o `if` não entra e o caso passa sem afirmar nada. (b)+(c) Ignorar `options.minScore` e usar sempre o default 0.1 em `matchSkills` mantém os dois casos verdes — com MAX de 3 skills, o hot-load passa a admitir skills de score 0.05 (as 10 skills `filler-*` do próprio teste) dentro do orçamento de tokens da conversa.

**Evidência.** src/test/progressive-skill-loader.test.ts:315-317 `if (result.loaded.length > 0) { expect(result.strategy).toBe('semantic'); }`; :182-183 `const nonCore = matches.filter((m) => !m.skill.alwaysLoad); nonCore.forEach((m) => expect(m.score).toBeGreaterThanOrEqual(0.5));`; :369-370 `const result = hotLoadSkills([], 'fresh topic', 10000); expect(result.loaded.length).toBeLessThanOrEqual(3);`. PRODUÇÃO src/services/progressiveSkillLoader.ts:103 `const minScore = options?.minScore ?? 0.1;` e :325 `minScore: 0.2, // Higher threshold for hot-loading`.

**Correção.** Tirar as asserções do `if`; em (b) afirmar explicitamente quais ids sobrevivem com `minScore: 0.5` e quais sobrevivem com o default; em (c) registrar uma skill de score conhecido entre 0.1 e 0.2 e exigir que o hot-load a descarte.

**Refutador.** Os três sub-itens conferem. (a) :315-317 é literalmente `if (result.loaded.length > 0) { expect(result.strategy).toBe('semantic'); }` — zero asserção se a lista vier vazia. (b) :182-184 só itera `nonCore`; refiz a conta de score com os skills do setup (:112-129) e a consulta 'completely unrelated topic xyz': data-analysis sem keyword/nome/descrição batendo fica em priorityBoost 8/100 = 0.08 e email-sender em 0.05 — ambos abaixo do minScore 0.5 E abaixo do default 0.1 de progressiveSkillLoader.ts:103, então `nonCore` é vazio nos dois casos e o forEach não roda nenhuma vez. (c) :369-370 afirma só `length <= 3`, nada sobre o minScore 0.2 de progressiveSkillLoader.ts:325 que o título cita. Confirmado.

### rate-limiter.test.ts não importa nada do projeto: testa `Array.filter`, não o rate limiter

`src/test/rate-limiter.test.ts:1`

**Defeito.** O arquivo inteiro não tem um único `import` de código do repositório. Os três casos reimplementam um filtro de timestamps dentro do próprio teste e afirmam sobre os arrays que o próprio teste montou. `expect(timestamps.length).toBeGreaterThan(maxRequests)` depois de dar `push` em `maxRequests + 2` itens é aritmética, não comportamento.

**O que fica descoberto.** O rate limiter de verdade (`checkRateLimit`, janela deslizante, `RATE_LIMITS`, identificador por IP/usuário, e o compartilhado em banco) pode ser apagado, invertido (`<` por `>`) ou passar a liberar tudo que a suíte segue verde com o nome "Rate Limiter Logic" — dá a aparência de que o limitador tem teste quando não tem. Efeito em produção: abuso de endpoint pago sem teto, exatamente o que o módulo existe para impedir.

**Evidência.** TESTE src/test/rate-limiter.test.ts:1-3 `import { describe, it, expect } from 'vitest';` + `// Simplified test for rate limiter logic` (nenhum outro import); :24-28 `for (let i = 0; i < maxRequests + 2; i++) { timestamps.push(now); } expect(timestamps.length).toBeGreaterThan(maxRequests);`. PRODUÇÃO existe e não é tocada: supabase/functions/_shared/rate-limiter.ts:75 `export function checkRateLimit(` e :27 `export const RATE_LIMITS = {`; supabase/functions/_shared/rate-limiter-db.ts:30 `export async function checkRateLimitShared(`.

**Correção.** Importar `checkRateLimit`/`getRateLimitIdentifier` de `_shared/rate-limiter.ts` com relógio injetado e asserir: N-ésima chamada dentro da janela é recusada, a janela expira, e o identificador separa usuários distintos. Enquanto isso não existir, o arquivo mente mais do que ajuda.

**Refutador.** Li o arquivo inteiro (43 linhas): o único import é `vitest` (src/test/rate-limiter.test.ts:1) e os 3 casos afirmam sobre arrays montados no próprio teste (:24-28 é aritmética pura). Produção existe e não é importada por nenhum teste: `grep -rn checkRateLimit src/test tests e2e` devolve só src/test/rate-limit-compartilhado.test.ts, edge-rate-limit-guard.test.ts e edge-runtime-contract.test.ts, e todos leem o FONTE com readFileSync (grep de texto: rate-limit-compartilhado.test.ts:18-25, edge-rate-limit-guard.test.ts:19-30) — nenhum executa supabase/functions/_shared/rate-limiter.ts:75 `checkRateLimit`. Logo a janela deslizante pode ser invertida sem derrubar nada. Baixei de alto: a existência da chamada nas edges caras está travada pelo guard da etapa 203, então o risco é a lógica interna, não o endpoint sem freio.

### rbac-route-permissions.test.tsx: o caso "nenhuma tela que escreve fica atrás de permissão de visualização" nao pode falhar

`src/test/rbac-route-permissions.test.tsx:317`

**Defeito.** O filtro usa `SOMENTE_LEITURA_NO_BANCO = ['monitoring.audit','monitoring.read','monitoring.traces']`, mas NENHUMA das 45 rotas guardadas usa permissao `monitoring.*` — `suspeitas` e sempre `[]`, qualquer que seja o codigo. O proprio comentario do caso (linhas 311-316) lista cinco permissoes de categoria `view` no banco e deixa duas de fora do array: `settings.billing` e `oracle.history`.

**O que fica descoberto.** Mover uma tela de escrita de /security para tras de `settings.billing` (permissao de categoria view) e atualizar o MAPA_ESPERADO: todos os 8 casos do arquivo passam, inclusive este. Fica descoberto o cenario que o caso existe para pegar — quem so tem permissao de visualizacao alcancando tela que escreve (ex.: `/security/risks`, `/security/ir`, `/security/assets`). Medido: `/security/secrets-rotation` ja esta atras de `settings.api_keys` e `/settings/budget` atras de `settings.billing`.

**Evidência.** src/test/rbac-route-permissions.test.tsx:317 `const SOMENTE_LEITURA_NO_BANCO = ['monitoring.audit', 'monitoring.read', 'monitoring.traces'];` vs. comentario :311-316 "As permissoes de categoria `view` ... sao `monitoring.audit`, `monitoring.read`, `monitoring.traces`, `settings.billing` e `oracle.history`". | MAPA_ESPERADO :26-70 — nenhum valor `monitoring.*`; valores usados: governance.write, agents.deploy, settings.billing, tools.write, code.execute, compliance.read/manage, security.read/write, team.read/roles, settings.read/write/billing/api_keys. | Parser rodado sobre src/App.tsx: 153 rotas, 45 guardadas, zero com `monitoring.*`.

**Correção.** Trocar o criterio de "lista fixa de permissoes" por "categoria da permissao no seed": ler a categoria de cada chave nas migrations de `public.permissions` e reprovar qualquer rota de escrita atras de chave com categoria `view` — incluindo `settings.billing` e `oracle.history`.

**Refutador.** Linha 317 e `const SOMENTE_LEITURA_NO_BANCO = ['monitoring.audit', 'monitoring.read', 'monitoring.traces'];` e o filtro (:321-324) ainda restringe a `p.startsWith('/security')`. Contei o MAPA_ESPERADO (:24-70) por script: 45 entradas, ZERO com `monitoring.*`; valores usados sao governance.write, agents.deploy, settings.billing, tools.write, code.execute, compliance.read/manage, security.write/read, team.roles/read, settings.api_keys/read/write. Como o caso :204 (`expect(real).toEqual(MAPA_ESPERADO)`) amarra App.tsx ao mapa, `suspeitas` e [] hoje e so deixaria de ser se alguem puser `monitoring.*` numa rota /security. Confirmei no banco de producao (somente leitura, `select key, category from public.permissions where category='view'`): as cinco sao monitoring.audit/read/traces, oracle.history e settings.billing — ou seja, as duas que o proprio comentario :311-316 lista e o array omite sao de fato categoria view, e settings.billing ja guarda /billing, /budgets, /settings/budget e /creator-payouts, telas que escrevem. O caso nao cobre o cenario que documenta.

### Teste diz 'remove tags comuns do texto colado' mas a fixture contém <iframe>, que é o único gatilho do strip

`src/test/sanitizacao-tags-e-esquemas.test.ts:18`

**Defeito.** `sanitizePromptInput` só aplica `STRIP_ALL_TAGS_RE` dentro de `if (removedTags > 0)`, e `removedTags` conta apenas `DANGEROUS_TAGS_RE` (script|iframe|object|embed|style|link|meta) e `JS_URI_RE`. Toda fixture do teste carrega `<script>` ou `<iframe>` junto, então o caminho em que NÃO há tag da lista nunca é exercitado. O mesmo vale para `fixInvisibleChars` (test:43-46), que tem o mesmo portão (`if (total === 0) return emptyResult(...)`).

**O que fica descoberto.** Medido executando a própria função (esbuild + node, sem alterar o repo): `sanitizePromptInput('<img src=x onerror=alert(1)>')` devolve `clean = '<img src=x onerror=alert(1)>'`, `removedTags = 0`, `warnings = []`; idem `'<svg onload=alert(1)>'` e `'use <b>negrito</b> apenas'`. Só quando o texto também tem `<iframe>` é que tudo é limpo (`'<b>oi</b> e <iframe src=x></iframe>'` → `' oi  e   '`). Comportamento de produção descoberto: prompt colado com `<img onerror=…>`/`<svg onload=…>` é gravado inteiro e sem aviso ao usuário; o teste cujo título promete a limpeza passa.

**Evidência.** TESTE src/test/sanitizacao-tags-e-esquemas.test.ts:19 `sanitizePromptInput('use <b>negrito</b> e <iframe src="x"></iframe>')` + :21 `expect(clean).not.toContain('<')`. PRODUÇÃO src/lib/validations/promptSanitizer.ts:65-73 `const tagMatches = clean.match(DANGEROUS_TAGS_RE); … if (removedTags > 0) { clean = clean.replace(STRIP_ALL_TAGS_RE, ' ')… }` com :21 `const DANGEROUS_TAGS_RE = /<\/?\s*(script|iframe|object|embed|style|link|meta)\b[^>]*>/gi`; mesmo portão em src/lib/promptAutoFixers.ts:50-55.

**Correção.** Acrescentar caso com tag fora da lista e sem `javascript:` (`'<img src=x onerror=alert(1)>'`) — ele reprova hoje — e mover o strip para fora do `if`, contando as tags depois da remoção.

**Refutador.** Conferi o portão em produção: src/lib/validations/promptSanitizer.ts:21 `DANGEROUS_TAGS_RE = /<\/?\s*(script|iframe|object|embed|style|link|meta)\b[^>]*>/gi` e o strip só dentro de `if (removedTags > 0)`; mesmo portão em src/lib/promptAutoFixers.ts:49-55 (`if (total === 0) return emptyResult(...)`). EXECUTEI a função (vitest, teste temporário fora do repo, já removido): `sanitizePromptInput('<img src=x onerror=alert(1)>')` devolve clean idêntico à entrada, removedTags=0 e warnings=[]; idem `'<svg onload=alert(1)>'` e `'use <b>negrito</b> apenas'` — os 3 asserts passaram. A fixture de :19 carrega `<iframe>`, então o caminho sem tag da lista nunca é exercitado. Ressalva que baixa de alto para medio: o caso citado NÃO é verde falso para a própria entrada (trocar STRIP_ALL_TAGS_RE por um strip só das tags perigosas faria `<b>` sobrar e :21 reprovar); o que está provado é o caminho descoberto + o título que promete mais do que a função faz, e o texto é prompt armazenado, não HTML renderizado.

### Painel de segurança: o teste de 'lista vazia' não distingue ausência de evento de falha de consulta, e o estado de erro é inalcançável

`src/test/security-events-panel.test.tsx:81`

**Defeito.** O caso 'explica a lista vazia de admin sem eventos' mocka `getSecurityEvents` resolvendo `[]`. O serviço real engole qualquer erro e também devolve `[]`, então o componente renderiza a mesma frase nos dois casos e o ramo `<QueryErrorState>` do painel nunca é atingido em produção. Nenhum caso do arquivo cobre falha de consulta.

**O que fica descoberto.** RLS nega `security_events` (ou a tabela some): `getSecurityEvents` cai no `catch`, loga e devolve `[]`; o painel exibe 'Nenhum evento de segurança registrado para este workspace' para um admin. O operador conclui que não houve evento de segurança quando na verdade a trilha está ilegível. Toda a suíte passa.

**Evidência.** TESTE src/test/security-events-panel.test.tsx:82-84 `mockGetSecurityEvents.mockResolvedValue([]); … findByText(/Nenhum evento de segurança registrado/i)`. PRODUÇÃO src/services/securityService.ts:140-143 `} catch (err) { logger.error('getSecurityEvents failed', …); return []; }` e src/components/security/SecurityEventsPanel.tsx:88 `<QueryErrorState error={erroConsulta} onRetry={recarregar} />` vs :96 `'Nenhum evento de segurança registrado para este workspace.'`.

**Correção.** Fazer `getSecurityEvents` relançar (ou devolver um resultado com erro) e acrescentar um caso que mocke a rejeição e exija `QueryErrorState` na tela — hoje esse ramo é código morto.

**Refutador.** Conferi as duas pontas: src/test/security-events-panel.test.tsx:82-84 mocka `[]` e espera /Nenhum evento de segurança registrado/; src/services/securityService.ts:141-143 `} catch (err) { logger.error('getSecurityEvents failed', ...); return []; }` — a promise nunca rejeita. No componente, SecurityEventsPanel.tsx:40 pega `error` do useQuery e :46 `const erroConsulta = error;`, consumido em :88 `<QueryErrorState error={erroConsulta} onRetry={recarregar} />`: como o fetcher nunca lança, esse ramo é inalcançável, e nenhum dos 5 casos do arquivo mocka rejeição. Reforço que NÃO derruba o achado: o repo tem convenção escrita contra isso (src/test/servicos-nao-engolem-erro.test.ts:1-11, etapas 208-210 — "leitura consumida por useQuery lança em caso de erro"), e `securityService` não aparece nesse arquivo (grep sem resultado). Atenuante parcial: o painel separa admin de não-admin (:94-97), então a negação de RLS a um não-admin tem mensagem própria; o buraco é o admin cuja consulta falha por outro motivo.

### services.test.ts: 20 dos 23 casos só checam `typeof === 'function'` — a camada de serviço não é testada

`src/test/services.test.ts:68`

**Defeito.** A suíte se chama "Service Layer" e monta um mock encadeável completo de `supabase`/`supabaseExternal` (linhas 5-60), mas 20 dos 23 casos apenas importam a função e afirmam que ela é uma função. O mock é montado e nunca interrogado nesses casos — nem `mockFrom`, nem tabela, nem filtro, nem retorno. Só os três casos de `logSecurityEvent` (146-189) e a asserção de caminho de `getApiEndpoint` (116) afirmam comportamento.

**O que fica descoberto.** Qualquer regressão dentro de `listKnowledgeBases`, `listVectorIndexes`, `getChunkEmbeddingStats`, `listEvaluationRuns`, `listTestCases`, `listDeployedAgents`, `listApiKeys`, `createApiKey`, `revokeApiKey`, `getAuditLog`, `getAgentUsage`, `listBudgets`, `getModelPricing`, `getAgentTraces`, `getSessions`, `getDashboardMetrics` — tabela errada, filtro de workspace removido, `select` sem a coluna, erro engolido — passa verde. `createApiKey`, por exemplo, resolve o workspace canônico e grava hash da chave (securityService.ts:47-84) sem um único caso que verifique o que vai para `api_keys`.

**Evidência.** TESTE src/test/services.test.ts:68-71 `it('exports listKnowledgeBases', async () => { const { listKnowledgeBases } = await import('@/services/knowledgeService'); expect(typeof listKnowledgeBases).toBe('function'); });` — mesmo padrão em :73,78,83,90,95,100,107,121,126,131,136,141,193,198,203,210,215,220. PRODUÇÃO com lógica real e descoberta: src/services/securityService.ts:66-73 `await supabaseExternal.from('api_keys').insert({ user_id: user.id, workspace_id: workspaceId, name, key_prefix: keyPrefix, key_hash: keyHash, scopes })`.

**Correção.** Trocar cada `typeof` por uma asserção de contrato usando o mock que já existe: tabela consultada (`expect(mockFrom).toHaveBeenCalledWith('api_keys')`), filtro aplicado, forma do payload gravado e propagação de `error`. Checagem de export é trabalho do `tsc`, não de teste.

**Refutador.** Li as 225 linhas. São 19 casos puramente `typeof ... toBe('function')` (src/test/services.test.ts:68,73,78,83,90,95,100,107,121,126,131,136,141,193,198,203,210,215,220) + o de getApiEndpoint (:112-117), que tem typeof e uma asserção de caminho — a contagem '20 de 23' é aproximada, o resto do achado confere. O mock encadeável (:5-39) nunca é interrogado nesses casos: `mockFrom` só aparece na definição. Confirmei o alvo citado: src/services/securityService.ts:66-73 `supabaseExternal.from('api_keys').insert({ user_id, workspace_id, name, key_prefix, key_hash, scopes })`, sem nenhum caso que verifique tabela ou payload. Alto → medio: `tsc` já garante os exports, então o dano é a suíte se chamar 'Service Layer' sem exercer serviço, não um defeito de produção conhecido.

### A regressão das 72 skills não é coberta: o teste de promoção não chama promoteCandidate

`src/test/skill-department-provenance-chain.test.ts:180`

**Defeito.** O describe 'promoção candidato → registro' declara espelhar o payload de `promoteCandidate`, mas `promote()` apenas chama `normalizeProvenance`, uma réplica em TypeScript da trigger escrita dentro do próprio arquivo de teste. Nenhuma linha do arquivo importa ou executa `promoteCandidate`. O que é testado é a réplica, não o código que produziu o bug (o payload que descartava `department_source`/`department_confidence`).

**O que fica descoberto.** Se alguém remover de novo as duas linhas de procedência do payload de promoção, toda a suíte continua verde. O efeito em produção é o original: a trigger `trg_skill_registry_department_provenance` (confirmada ativa em skill_registry) converte `unknown` em `import` com confiança 0, e a skill promovida nasce com `departmentNeedsReview = true` — volta a entrar permanentemente na fila de 'revisar departamento'.

**Evidência.** Teste: src/test/skill-department-provenance-chain.test.ts:179-190 — `/** Espelha o payload de promoteCandidate após a correção. */ function promote(c) { return normalizeProvenance({...}); }` e :25-40 (a réplica). Nenhuma ocorrência de `promoteCandidate` fora dos comentários (`grep -rln promoteCandidate src/test/` retorna só este arquivo). Outro lado: src/services/skillHarvestService.ts:746-748 — `department_confidence: candidate.department_confidence, department_source: candidate.department_source,` são exatamente as linhas que o teste deveria travar; src/lib/skills/skillDemand.ts:234-237 — `departmentNeedsReview: Boolean(department) && ... source !== 'human' && ...`.

**Correção.** Testar `promoteCandidate` de verdade com o supabaseMock compartilhado e afirmar sobre o payload enviado ao `insert` em `skill_registry` (que contém `department_source` e `department_confidence` do candidato), mantendo a réplica da trigger apenas para o invariante de normalização.

**Refutador.** Confirmei lendo o arquivo inteiro: src/test/skill-department-provenance-chain.test.ts:178-190 define `promote()` chamando só `normalizeProvenance` (a réplica da trigger escrita em :25-40), e o import em :12-17 traz apenas DEPARTMENT_SOURCES/normalizeDepartmentSource/buildSkillDemandRows de '@/lib/skills/skillDemand' — nada de skillHarvestService. `grep -rn promoteCandidate src/` devolve: definição em src/services/skillHarvestService.ts:736, chamadores reais em src/pages/SkillHarvestPage.tsx:59 e :354, e no diretório de testes só as duas menções em comentário (:5 e :179) deste arquivo — nenhum teste importa a função. Logo a mutação proposta vale: apagar src/services/skillHarvestService.ts:748-749 (`department_confidence: candidate.department_confidence, department_source: candidate.department_source,`) mantém a suíte verde. O efeito em produção confere: trigger `trg_skill_registry_department_provenance` existe e está ligada em skill_registry (pg_trigger.tgenabled = 'O', leitura minha hoje), e src/lib/skills/skillDemand.ts:235-238 marca `departmentNeedsReview` para source != 'human' com confiança abaixo do limiar. Baixei de alto para medio porque o achado é, no fundo, guarda de regressão ausente: a réplica da trigger e os invariantes que o arquivo testa são declarados como deliberados no cabeçalho (:20-24, 'Duplicar a regra é deliberado'); o que é enganoso é só o rótulo do describe de :177 e o comentário de :179 prometerem o payload de `promoteCandidate`.

### Helper `row()` do ledger de cap descarta os metadados-padrão, e `summary.crossings` (exibido na tela) não é afirmado por nenhum teste

`src/test/skill-install-cap-ledger.test.ts:31`

**Defeito.** No helper, `metadata:` é montado com merge (`...(over.metadata ?? {})`) mas o `...over` vem DEPOIS e sobrescreve a chave `metadata` inteira. Toda chamada `row({ metadata: {...} })` — 11 das 13 do arquivo — produz um registro com metadata contendo APENAS os campos sobrescritos. Os defaults `crosses_cap: true`, `severity: 'estourou_o_teto'`, `dropped_names`, `cap` nunca entram junto com uma variação. Consequência medida: `summary.crossings` e `summary.degrading` não são afirmados em nenhum teste do arquivo (as asserções cobrem total, agents, droppedSkillsNow, degradedAgents, unacknowledged, topDropped), e o fixture que alimentaria `crossesCap` é justamente o que o bug joga fora.

**O que fica descoberto.** Remover `if (e.crossesCap) crossings += 1;` (installCapLedger.ts:218) deixa os 13 testes verdes, e o card passa a informar permanentemente '0 operação(ões) cruzaram o teto pela primeira vez' mesmo com a trilha cheia de estouros — o dono deixa de ver o único indicador de 'quem foi pego de surpresa'.

**Evidência.** src/test/skill-install-cap-ledger.test.ts:21-33 (`crosses_cap: true, severity: 'estourou_o_teto'` nos defaults) e linha 33 `...over,` depois de `metadata:`; reproduzido em node: `row({metadata:{severity:'catastrofe'}})` devolve `metadata:{"severity":"catastrofe"}` — todos os defaults sumiram. Outro lado: src/lib/skills/installCapLedger.ts:218 `if (e.crossesCap) crossings += 1;` e src/components/skills/SkillInstallCapLedgerCard.tsx:142 `{resumo.crossings} operação(ões) cruzaram o teto pela primeira vez`.

**Correção.** Desestruturar como o helper irmão já faz (src/test/skill-classification-efficacy.test.ts:19-21: `const { meta, ...rest } = over;` e espalhar `rest`), e acrescentar asserção sobre `crossings`/`lastAt` em `summarizeInstallCapLedger`.

**Refutador.** Conferi src/test/skill-install-cap-ledger.test.ts:12-34: `metadata:` faz merge nas linhas 16-32 mas `...over` vem na linha 33, depois, e sobrescreve a chave inteira. Reproduzi em node com o mesmo formato do helper: `row({metadata:{severity:'catastrofe'}})` devolve `metadata:{"severity":"catastrofe"}` — defaults todos perdidos. Li o arquivo inteiro: nenhuma asserção cita `crossings` (só total, agents, droppedSkillsNow, degradedAgents, unacknowledged, topDropped). Outro lado conferido por grep: `crossings` só aparece em src/lib/skills/installCapLedger.ts:67,190,209,218,264 e em src/components/skills/SkillInstallCapLedgerCard.tsx:142 — nenhum teste do repo o afirma, então remover installCapLedger.ts:218 mantém os 13 casos verdes e o card passa a mostrar 0 permanentemente.

### Regra de coletânea é testada numa cópia desatualizada — as duas pontas já divergiram e o teste segue verde

`src/test/skill-meta-collection.test.ts:114`

**Defeito.** O bloco `detecção de coletânea na coleta` (6 casos, incluindo a regressão RuView) exercita `isMeta`, uma reimplementação local da regra, não `isMetaRepository` do harvester. O comentário justifica a duplicação com duas afirmações falsas: (a) "O harvester roda em Deno e não é importável daqui" — `src/test/skill-classifier-parity.test.ts:27` importa exatamente esse arquivo (`from '../../supabase/functions/skill-harvester/lib'`) no mesmo Vitest; (b) "duplicar a regra faz o teste quebrar se as duas pontas divergirem" — uma cópia não quebra quando o original muda, e elas JÁ divergiram: a cópia tem 8 padrões, a produção tem 21; a cópia tem 5 tags fortes, a produção tem 6; a produção ainda normaliza NFD e inclui `slug` + os primeiros 400 chars do README no haystack, a cópia não.

**O que fica descoberto.** Mutação: apague `/\bawesome\b/` de META_REPO_PATTERNS (lib.ts:516) ou esvazie META_TAGS_FORTES (lib.ts:543). Os 6 casos continuam verdes, inclusive o que diz "tópico forte sozinho basta". Produção descoberta: `isMetaRepository` deixa de marcar `isMeta`, a penalidade de 45 pontos (`META_PENALTY`) não é aplicada em `computeQualityScore` (lib.ts:657), e as coletâneas (`awesome-go`, `awesome-mac`) voltam a entrar no `skill_registry` acima do `MIN_QUALITY_SCORE` e a ocupar a fila de curadoria — o bug original que o arquivo diz trancar.

**Evidência.** src/test/skill-meta-collection.test.ts:109-112 `Réplica da regra corrigida em \`skill-harvester/lib.ts::isMetaRepository\`. O harvester roda em Deno e não é importável daqui; duplicar a regra faz o teste quebrar se as duas pontas divergirem`; :114-123 `const PADROES = [ /\bawesome\b/, /\bawesome[-_]/, /\bcurated\b/, /\bcollection\b/, /\blist of\b/, /\broadmap\b/, /\bcourse\b/, /\bfor[-_ ]beginners\b/ ];`(8 itens); :124`const FORTES = new Set(['awesome-list','awesome-lists','curated-list','roadmap','cheatsheet']);`(5 itens). Outro lado: supabase/functions/skill-harvester/lib.ts:515-537`const META_REPO_PATTERNS: RegExp[] = [...]`com 21 padrões (inclui`/[-_]awesome\b/`, `/\bcollective\b/`, `/\bcheat[-_ ]?sheets?\b/`, `/\bfrom[-_ ]scratch\b/`, `/\bcurriculum\b/`, `/\bhandbook\b/`, `/\binterview[-_ ]questions\b/`); :543-550 `META_TAGS_FORTES`com 6 itens (inclui`'cheatsheets'`); :585-594 haystack com `input.slug`e`(input.content ?? '').slice(0, 400)`+`.normalize('NFD')`. Prova de que é importável: src/test/skill-classifier-parity.test.ts:25-28 `import { classifyDepartment as classifyDeno, PLATFORM_STOPWORDS as DENO_STOPWORDS } from '../../supabase/functions/skill-harvester/lib';`.

**Correção.** Importar `isMetaRepository` de `../../supabase/functions/skill-harvester/lib` (como faz skill-classifier-parity.test.ts) e apagar `PADROES`/`FORTES`/`FRACAS`/`isMeta` do teste.

**Refutador.** Contei as duas pontas. src/test/skill-meta-collection.test.ts:114-123 tem 8 padrões e :124 tem 5 tags fortes; supabase/functions/skill-harvester/lib.ts:515-537 tem 21 padrões (inclui `/[-_]awesome\b/`, `/\btutorials?\b/`, `/\bcollective\b/`, `/\bhandbook\b/`) e :543-550 tem 6 tags fortes (`cheatsheets` a mais); lib.ts:585-594 monta o haystack com `input.slug` e `(input.content ?? '').slice(0,400)` + `.normalize('NFD')`, a cópia não. A justificativa do comentário :109-112 é falsa no próprio repo: src/test/skill-classifier-parity.test.ts:25-28 importa `from '../../supabase/functions/skill-harvester/lib'` dentro do mesmo Vitest. Grep confirma que `isMetaRepository` só é consumido em supabase/functions/skill-harvester/index.ts:35/:382 e nenhum teste o importa — a função de produção tem zero cobertura. Efeito real confirmado: lib.ts:657 aplica `(s.isMeta ? META_PENALTY : 0)` com META_PENALTY = -45 (:663) contra MIN_QUALITY_SCORE = 35 (:665). Ajusto a gravidade para médio: o estrago é fila de curadoria poluída, não perda de dado nem vazamento.

### loadAgentSkillbook: o teste grava os argumentos da RPC e nunca os afirma — piso de confiança e agent_id ficam livres

`src/test/skillbook-ciclo-execucao.test.ts:87`

**Defeito.** O fake de `rpc` empurra `{ fn, args }` para `calls`, mas a única asserção é `calls[0].fn === 'read_skillbook'`. `p_agent_id`, `p_min_confidence` (o piso 0.5 que o próprio arquivo diz ser 'aplicado pela RPC', linha 36) e `p_limit` não são verificados aqui nem em nenhum outro teste do repo (grep por `read_skillbook`/`p_min_confidence` em src/test, tests, e2e: só este arquivo cita a RPC pelo nome).

**O que fica descoberto.** Trocar `p_min_confidence: SKILLBOOK_MIN_CONFIDENCE` por 0, ou `p_agent_id: agentId` por um id fixo, mantém os testes verdes. No primeiro caso entram no system prompt habilidades 'aprendidas' com 20% de confiança (o próprio fixture tem uma, marcada como 'não deve aparecer'); no segundo, o agente recebe o skillbook de outro agente. Fica descoberto o filtro de qualidade e o escopo por agente da leitura do skillbook.

**Evidência.** src/test/skillbook-ciclo-execucao.test.ts:88-96 `const calls: Array<{ fn: string; args: unknown }> = []; ... expect(calls[0].fn).toBe('read_skillbook');` — `calls[0].args` nunca é lido; fixture em linha 32 `{ skill_name: 'baixa_confianca', pattern: 'não deve aparecer', confidence: 0.2 }`. Outro lado: supabase/functions/_shared/skills.ts:172-176 `await supa.rpc('read_skillbook', { p_agent_id: agentId, p_min_confidence: SKILLBOOK_MIN_CONFIDENCE, p_limit: MAX_SKILLBOOK_LINES })` e skills.ts:130 `export const SKILLBOOK_MIN_CONFIDENCE = 0.5;`.

**Correção.** Afirmar `calls[0].args` com `toEqual({ p_agent_id: 'ag-1', p_min_confidence: 0.5, p_limit: MAX_SKILLBOOK_LINES })`.

**Refutador.** Conferi src/test/skillbook-ciclo-execucao.test.ts:87-99: `calls.push({ fn, args })` e a única asserção é `expect(calls[0].fn).toBe('read_skillbook')`; `calls[0].args` nunca é lido. Outro lado em supabase/functions/_shared/skills.ts:170-176 (`p_agent_id`, `p_min_confidence: SKILLBOOK_MIN_CONFIDENCE`, `p_limit`). Grep em src/test e tests: `read_skillbook` só aparece nesse arquivo (linha 96) e `p_agent_id` só em src/test/agent-evolucao-aprende.test.ts:41 e skillbook-ciclo-execucao.test.ts:125 — ambos no caminho de ESCRITA (describe 186), não na leitura. O fixture de 20% existe mesmo (linha 32) e o primeiro caso (linhas 36-41) usa `learned.slice(0,1)`, ou seja, não exercita o piso.

### span-tree-view não afirma nada sobre hierarquia, ordenação nem barra de tempo — só que o texto aparece

`src/test/span-tree-view.test.tsx:49`

**Defeito.** O cabeçalho promete verificar que "the tree builder uses parent_span_id correctly, sorts by start_time at each level, computes timing bar bounds". Todos os casos só checam `screen.getByText(...)`. Como cada nó renderiza nome, badge, duração e `status_message` independentemente da profundidade, achatar a árvore (tratar todo span como raiz) mantém todos os textos no DOM.

**O que fica descoberto.** Se `buildTree` parar de aninhar por `parent_span_id` (ou perder o `sortRecursive` por `start_time`), o trace passa a ser exibido como lista plana e fora da ordem de execução — e os 8 casos continuam passando. Fica descoberto: o aninhamento (`paddingLeft: node.depth * 16 + 8`), a ordenação por nível e os limites `traceStart`/`traceEnd` da barra.

**Evidência.** TESTE src/test/span-tree-view.test.tsx:49-58 ("renders nested spans hierarchically" → só `expect(screen.getByText('parent-span')).toBeInTheDocument()` e o mesmo para 'child-span') e :75-81 (órfão promovido a raiz → mesma asserção). PRODUÇÃO src/components/monitoring/SpanTreeView.tsx:61-66 (aninhamento por `parent_span_id`), :71-81 `sortRecursive` com `nodes.sort((a,b) => a.start_time - b.start_time)`, :118 `style={{ paddingLeft: ... node.depth * 16 + 8 ... }}`, :180-185 `status_message` renderizado por nó em qualquer profundidade, :237-245 cálculo de `traceStart`/`traceEnd`.

**Correção.** Exportar `buildTree` e afirmar a forma da árvore (ids por nível, `depth`, ordem) além de um caso de DOM que confirme o recuo/ordem visual.

**Refutador.** CONFIRMADO. Cabeçalho do teste (src/test/span-tree-view.test.tsx:1-6) promete "the tree builder uses parent_span_id correctly, sorts by start_time at each level, computes timing bar bounds"; todos os 8 casos usam apenas `screen.getByText(...)` (:49-58 "renders nested spans hierarchically" afirma só `getByText('parent-span')` e `getByText('child-span')`; :75-81 o mesmo para o órfão). Confirmei no componente que nada disso prende o aninhamento: SpanTreeView.tsx:54-82 (`if (node.parent_span_id && byId.has(...)) { node.depth = parent.depth + 1; parent.children.push(node) } else roots.push(node)` e `sortRecursive` com `nodes.sort((a,b) => a.start_time - b.start_time)`), :118 `style={{ paddingLeft: ${node.depth * 16 + 8}px }}`, :179-187 `status_message` renderizado em qualquer profundidade, :232-248 cálculo de `computedStart`/`computedDuration`. Mutação: fazer `buildTree` devolver todos como raiz (achatar) mantém nome, badge, duração e mensagem de erro no DOM — os 8 casos continuam verdes. Fica descoberto o aninhamento, a ordem por start_time e os limites da barra de tempo.

### Mock de restauração de vínculos descarta tabela e coluna: remover o filtro `skill_id` apaga todos os vínculos do template e o teste segue verde

`src/test/template-skill-links-restore.test.ts:25`

**Defeito.** O duplo do `supabaseExternal` ignora o nome da tabela (`from: () => ({...})`, sem parâmetro) e ignora o nome da coluna em `eq`/`in`/`not` (`eq: (_col: string, val: string)`). Nenhuma asserção verifica em qual tabela ou por qual coluna a mutação filtra.

**O que fica descoberto.** Apagando `.eq('skill_id', skillId)` de `removeTemplateSkillLink` (templateSkillLinkService.ts:269), o UPDATE passa a marcar `deleted_at` em TODOS os vínculos do template, não só no da skill escolhida — o curador clica em remover uma skill e perde as seis. Os dois casos de `removeTemplateSkillLink` (linhas 114-125) continuam passando, porque só conferem `calls.length === 1` e que `payload.deleted_at` é uma data. O mesmo vale para trocar `from('template_skill_links')` por qualquer outra tabela.

**Evidência.** teste src/test/template-skill-links-restore.test.ts:20-34 `from: () => ({ update: (payload) => { ... eq: (_col: string, val: string) => { call.templateId = val; return chain; }, in: (_col: string, vals: string[]) => ...` · produção src/services/templateSkillLinkService.ts:265-270 `.from('template_skill_links').update({ deleted_at: new Date().toISOString() }).eq('template_id', templateId).eq('skill_id', skillId).is('deleted_at', null)`

**Correção.** Registrar tabela e coluna no duplo (`from: (t) => { call.table = t; ...}`, `eq: (col, val) => { call.filtros.push([col, val]); ...}`) e afirmar `['template_id','tpl']` e `['skill_id','s1']` em cada caso.

**Refutador.** Confirmado nas duas pontas. Mock: src/test/template-skill-links-restore.test.ts:20-34 — `from: () => ({...})` sem parâmetro e `eq: (_col: string, val: string) => { call.templateId = val; ... }` (a coluna é descartada; o segundo `.eq` ainda sobrescreve `call.templateId` com o skillId). Produção: src/services/templateSkillLinkService.ts:258-270 `.from('template_skill_links').update({deleted_at}).eq('template_id', templateId).eq('skill_id', skillId).is('deleted_at', null)`. Os casos de :109-125 só afirmam `calls).toHaveLength(1)` e que `payload.deleted_at` é data parseável, então apagar `.eq('skill_id', skillId)` mantém tudo verde; único chamador é src/components/agents/TemplateLinkedSkillsPanel.tsx:138 e não há outro teste de `removeTemplateSkillLink` (grep em src/, e2e/, tests/). Baixei de alto para medio: o nome do caso ('marca deleted_at com timestamp ISO') não promete conferir o filtro, e o dano só aparece se alguém mutar a produção.

### Testes de coletânea (awesome-list) do template↔skill nunca executam a asserção: 0 de 41 templates chegam a ver a skill genérica

`src/test/template-skill-links.test.ts:70`

**Defeito.** O caso 'nunca marca coletâneas como vínculo forte' põe o assert dentro de `if (generica)`; medido agora (probe rodando o mesmo registry curado + o mesmo `genericSkill` do teste, 41 templates), `linkSkillsToTemplate(t, com, 6)` NUNCA devolve a coletânea: `{"total":41,"apareceu":0}` — zero asserções executadas nos 41 laços. O caso seguinte, 'mantém a coletânea fora do topo do ranking', é igualmente vazio: na lista completa a genérica fica em rank ≥52 (`ranks: [-1,-1,52,...]`, -1 = nem passa do LINK_THRESHOLD) e cada template tem ≥7 vínculos fortes (`fortes: [20,20,20,10,...]`, mínimo 7), enquanto o comparador põe todo vínculo forte acima de qualquer não-forte e o `slice` é 6 — logo ela não pode entrar no topo, com ou sem penalidade.

**O que fica descoberto.** Para o dono: o par de casos existe para impedir que uma coletânea ('awesome list', que não é instalável como skill) seja recomendada a um template, mas não detecta regressão nenhuma nessa lógica. Probe com a mesma skill descaracterizada (sem a tag `awesome` e sem 'curated list' na descrição — equivalente a `isGenericCatalogSkill` parar de reconhecer o padrão, ou a `GENERIC_PENALTY` virar 1): `{"total":41,"apareceu":0}`, rank mínimo 17. Ou seja, podem remover a penalidade e o detector de coletânea inteiros que os dois casos seguem verdes; o que sobra é a lista de recomendação passando a oferecer repositório de links como skill instalável.

**Evidência.** src/test/template-skill-links.test.ts:70-77 `const generica = links.find((l) => l.skill.id === genericSkill.id); if (generica) expect(generica.isStrongMatch).toBe(false);` e :79-85 `expect(links[0]?.skill.id).not.toBe(genericSkill.id)` · OUTRO LADO: src/services/templateSkillRegistry.ts:352 `isStrongMatch: !isGenericCatalog && (departmentMatch || affinities.length > 0)`, :356-364 `.filter((l) => l.isStrongMatch || l.score >= LINK_THRESHOLD).sort(... if (a.isStrongMatch !== b.isStrongMatch) return a.isStrongMatch ? -1 : 1 ...).slice(0, limit)` · medição (probe em /tmp/claude-0/s/166833499375/scratchpad/probe): apareceu=0/41, ranks ≥52, fortes ≥7

**Correção.** Testar `linkSkillsToTemplate` sem limite (ou com registry reduzido a poucas skills) e assertar diretamente `isStrongMatch === false` e a penalidade no `score` da coletânea — nunca condicionado a ela aparecer no top-N; e exigir `expect(generica).toBeDefined()` antes do assert.

**Refutador.** Reproduzi com probe própria (bundle esbuild do registry curado + o mesmo `genericSkill` do teste): 41 templates, a coletânea aparece em 0 dos top-6, rank na lista completa -1 ou >=52, e o mínimo de vínculos fortes por template é 7 — maior que o `slice(0, limit)` de 6 com fortes sempre à frente (templateSkillRegistry.ts:357-363). Logo o `if (generica)` de src/test/template-skill-links.test.ts:74-75 nunca roda (zero asserções nos 41 laços) e o `links[0]` da linha 83 nunca pode ser a genérica. Mutei o código de produção no bundle, duas vezes: (a) `isGenericCatalogSkill` → `return false` (department-bridge.ts:86) e (b) `GENERIC_PENALTY = 0.25` → `1` (templateSkillRegistry.ts:230). Nos dois casos APARECEU_TOP6 = 0 e a genérica continua não-forte (department 'ia' não casa, zero afinidades): detector e penalidade podem sumir inteiros com os dois casos verdes. Fica descoberta a exclusão de coletânea da lista de skills instaláveis.

### Teste antivíes dos códigos de recuperação não reprova o viés que diz reprovar

`src/test/use2fa.test.ts:193`

**Defeito.** A faixa aceita é ±35% da média (0,65×–1,35×). O viés documentado (`byte % 31` sem rejeição: 8 símbolos com 9/256 e 23 com 8/256) desloca a contagem em no máximo ~+9% sobre o esperado — muito dentro da tolerância. O comentário afirma que a faixa 'ainda reprova o viés antigo', o que é falso.

**O que fica descoberto.** Se alguém remover a linha de rejeição de bytes em `generateBackupCodes`, os códigos de recuperação do 2FA voltam a ter distribuição enviesada (entropia menor nos 8 primeiros símbolos do alfabeto) e nenhum teste acusa. Simulei o gerador enviesado com 1.000 códigos (10.000 símbolos): razão máxima observada 1,209 e 1,166 em duas execuções, zero violações da faixa 0,65–1,35 — ou seja, passa.

**Evidência.** Teste: src/test/use2fa.test.ts:193-194 — `expect(n).toBeGreaterThan(esperado * 0.65); expect(n).toBeLessThan(esperado * 1.35);` com o comentário em :188-190 ('±35% ... ainda reprova o viés antigo'). Produção: src/hooks/use2FA.ts:73 — `if (byte >= limite) continue; // descarta para não enviesar`, e :46-50 descreve o viés 9/256 vs 8/256. Simulação determinística do gerador sem a linha 73: maxRatio 1,209 / 1,166 (dentro da faixa).

**Correção.** Trocar o teste de proporção por um que ataque o mecanismo: ou um qui-quadrado com amostra grande (p.ex. 20.000 códigos e faixa ±5%), ou injetar/espiar `crypto.getRandomValues` devolvendo a sequência 0..255 e afirmar que bytes ≥ 248 foram descartados (nenhum símbolo repetido na varredura).

**Refutador.** Confirmei por conta própria, sem usar a simulação do achado. Matemática: alfabeto de 31 símbolos, 256 = 8×31 + 8, então sem rejeição os 8 primeiros símbolos saem com 9/256 contra 8/256 dos outros 23 — desvio máximo de 279/256 = +8,98%, enquanto a faixa do teste é ±35%. Rodei o gerador enviesado (crypto.randomBytes, sem o `if (byte >= 248) continue`) 10 vezes com 1.000 códigos × 10 símbolos: razão máxima observada 1,094–1,246, mínima 0,800–0,911 — nenhuma execução cruzou 0,65/1,35. Teste: src/test/use2fa.test.ts:193-194 `expect(n).toBeGreaterThan(esperado * 0.65); expect(n).toBeLessThan(esperado * 1.35);`, com o comentário de :188-190 afirmando que a faixa 'ainda reprova o viés antigo' — afirmação falsa. Produção: src/hooks/use2FA.ts:74 `if (byte >= limite) continue; // descarta para não enviesar` (limite = 248 por :53). Fica descoberta a remoção dessa linha: os códigos de recuperação do 2FA voltariam a ter distribuição enviesada sem nenhum teste acusar. Mantida a gravidade medio.

### Teste de WhatsApp replica detectProvider/HMAC dentro do próprio arquivo; a edge real nunca é importada

`src/test/whatsapp-webhook.test.ts:190`

**Defeito.** Os describes 'detectProvider' (226-251) e 'HMAC SHA-256 hex validation pattern' (253-282) exercitam cópias escritas no próprio teste, não o código da Edge Function. `detectProvider` é redefinido em test:190-200 como clone de `supabase/functions/whatsapp-webhook/index.ts:151-165`; os três casos de HMAC não chamam função nenhuma — fazem XOR sobre literais do próprio teste (`expect(diff !== 0).toBe(true)`, `expect(a.length === b.length).toBe(false)`), que é verdade por construção em qualquer runtime JS.

**O que fica descoberto.** Trocar a ordem das checagens em index.ts (p.ex. `evolution` antes de `zapi`), apagar `if (headers.get('x-twilio-signature'))` ou fazer `validateSignature` devolver `true` sempre: os 9 casos continuam verdes. Efeito: webhook aceita payload forjado (assinatura inválida) ou roteia a mensagem do cliente para o provedor errado, sem nenhum teste reprovando. `grep -rln 'validateSignature|constantTimeEqual' src/test tests e2e` não devolve nenhum arquivo — a validação de assinatura do WhatsApp não tem cobertura em lugar algum do repositório.

**Evidência.** TESTE src/test/whatsapp-webhook.test.ts:190 `function detectProvider(headers: Record<string, string>, parsed: DbRow): Provider {` e :253-282 (blocos que só fazem `diff |= sig.charCodeAt(i) ^ sig.charCodeAt(i)`). PRODUÇÃO supabase/functions/whatsapp-webhook/index.ts:151 `function detectProvider(headers: Headers, parsed: unknown): Provider {` e :307-355 `async function validateSignature(provider, rawBody, headers, requestUrl)` com `constantTimeEqual(computed, provided)` — nenhum dos dois é importado pelo teste (os imports do arquivo vão só até `@/services/whatsappWebhookService`, linha 51).

**Correção.** Extrair `detectProvider`/`validateSignature`/`constantTimeEqual` para `supabase/functions/_shared/` (como já foi feito com `webhookHeaders.ts`) e importar no teste, como `src/test/webhook-headers.test.ts:19` faz. Enquanto não extrair, apagar os describes de cópia: eles medem zero e dão a impressão contrária.

**Refutador.** Conferi: src/test/whatsapp-webhook.test.ts:190 `function detectProvider(headers: Record<string,string>, parsed: DbRow)` é cópia local; os imports do arquivo param em :51 (`@/services/whatsappWebhookService`) — nada da edge é importado. Os 3 casos de :253-282 são tautologias de runtime (`diff |= sig.charCodeAt(i) ^ sig.charCodeAt(i)` → 0; `'short'.length === 'much-longer-signature'.length` → false). Do outro lado: supabase/functions/whatsapp-webhook/index.ts:151 `function detectProvider(headers: Headers, parsed: unknown)` e :271 `async function validateSignature(` (o achado citou 307-355, que é só o corpo — citação de linha imprecisa, substância intacta), usada em :471. Meu grep `validateSignature|constantTimeEqual` em src/test, tests e e2e: zero arquivos; o único teste de HMAC do repo é src/test/webhook-trigger.test.ts:8, de outro módulo (`@/services/webhookTriggerService`). Baixei de alto para medio: o código de produção está CORRETO (lê `allowed`, compara em tempo constante), então não há defeito em produção — o dano é só falsa confiança, e a replicação está declarada no comentário do próprio teste (:175-179, "Replicated inline because the Edge Function lives in Deno-land").

### Widget Builder: o teste cobre o escape mas não o snippet; cor é campo de texto livre interpolado cru

`src/test/widget-builder-escape-embed.test.ts:4`

**Defeito.** O arquivo prova `escapeJsString` isoladamente e o comentário de topo afirma que isso protege o embed. O gerador do embed aplica o escape em 3 dos 6 valores interpolados; `fromColor`, `toColor` e `buttonEmoji` entram crus na string JS, e as cores têm `<Input>` de texto livre (sem `type="color"`, sem validação) ligado ao mesmo state.

**O que fica descoberto.** Digitar `#fff"; alert(document.cookie); x="` no campo 'Cor inicial' (o input de texto, não o seletor) produz um embed com JS executável; o operador copia e cola esse bloco no site do cliente. Nenhum teste observa o snippet gerado, então a suíte fica verde. Comportamento de produção descoberto: a montagem de `embedCode` — justamente o artefato que sai do produto para a página de terceiros.

**Evidência.** TESTE src/test/widget-builder-escape-embed.test.ts:2 importa só `escapeJsString`; não há import de `WidgetBuilderPage`. PRODUÇÃO src/pages/WidgetBuilderPage.tsx:58-63 `title: "${escapeJsString(title)}", … theme: { from: "${fromColor}", to: "${toColor}" }, position: "${position}", emoji: "${buttonEmoji}"` e :203-207 `<Input value={fromColor} onChange={(e) => setFromColor(e.target.value)} className="font-mono text-meta" />` (texto livre).

**Correção.** Testar o `embedCode` gerado (extrair a montagem para uma função pura) com cor adversária, e aplicar `escapeJsString` — ou validar `/^#[0-9a-f]{3,8}$/i` — em `fromColor`, `toColor` e `buttonEmoji`.

**Refutador.** Conferi as duas pontas. src/test/widget-builder-escape-embed.test.ts importa só `escapeJsString` (:2) e nenhum caso observa o `embedCode`. src/pages/WidgetBuilderPage.tsx:55-66: `title`, `subtitle` e `greeting` passam por `escapeJsString`, mas `theme: { from: "${fromColor}", to: "${toColor}" }` (:61) e `emoji: "${buttonEmoji}"` (:63) entram crus. E existe mesmo o campo de texto livre: :203-207 e :217-221 trazem um segundo `<Input value={fromColor}/{toColor}>` SEM `type="color"` ao lado do seletor, ligado ao mesmo state, sem validação — então o valor adversário que o achado descreve é digitável. Mantive medio: o vetor exige que o próprio operador digite o payload, mas o artefato sai do produto para a página do cliente.

### workflow-steps-salvamento: o espião de `insert` está pendurado num módulo que o serviço não usa

`src/test/workflow-steps-salvamento.test.ts:108`

**Defeito.** O caso "sem etapas nenhuma, o insert não é chamado" instala o espião via `fromTable.mockImplementation(() => ({ ...tabela, insert }))`. Mas `workflowsService.ts` não importa nem chama `fromTable` em lugar nenhum — `grep -n fromTable src/services/workflowsService.ts` não retorna nada. Todo o acesso a `workflow_steps` passa por `supabaseExternal.from(...)`, que no teste é o mock `externalFrom` do `beforeEach`, cujo `insert` é uma função anônima sem espião. Logo `expect(insert).not.toHaveBeenCalled()` é verdadeiro por construção.

**O que fica descoberto.** Mutação: remover `if (nodes.length === 0) return;` de `syncWorkflowSteps` (src/services/workflowsService.ts:457). O serviço passa a chamar `supabaseExternal.from('workflow_steps').insert([])` em todo save sem nós; o teste continua verde porque observa o `insert` errado. Em produção, salvar um workflow vazio passa a disparar um INSERT inútil (ou um erro de RLS) sem cobertura.

**Evidência.** src/test/workflow-steps-salvamento.test.ts:107-111 `const insert = vi.fn(...); fromTable.mockImplementation(() => ({ ...tabela, insert })); ... expect(insert).not.toHaveBeenCalled();`. Outro lado: src/services/workflowsService.ts:452-472 usa só `supabaseExternal.from('workflow_steps')` (delete na :452-455, insert na :471); `fromTable` não ocorre no arquivo. O mesmo setup morto aparece na :115 (`fromTable.mockImplementation(() => stepsTable())`).

**Correção.** Pendurar o espião no mock que o código realmente usa: `externalFrom.mockImplementation((t) => t === 'workflow_steps' ? { ...stepsTable(), insert } : workflowsUpsertOk())`.

**Refutador.** `grep -n fromTable src/services/workflowsService.ts` nao retorna nada — o servico nao importa nem chama `fromTable`; todo o acesso e `supabaseExternal.from('workflow_steps')` (delete em :452-455, `if (nodes.length === 0) return;` em :457 conferido por grep, insert em :471). No teste, src/test/workflow-steps-salvamento.test.ts:107-109 pendura o espiao em `fromTable.mockImplementation(() => ({ ...tabela, insert }))` e :111 asserta `expect(insert).not.toHaveBeenCalled()` — verdadeiro por construcao, porque o insert exercitado e o anonimo de `stepsTable()` instalado no `externalFrom` do beforeEach (:68-70). Simulei a mutacao: removido o early-return, o caso continua resolvendo `{ id: 'wf-1' }` e o espiao segue sem chamada. Mesma montagem morta na :115. Rebaixo de alto para medio: so a metade 'insert nao e chamado' e vazia; o 'salvamento conclui' ainda roda o servico de verdade.

### 'nao renderiza nada sem workspace' afirma durante o loading — não distingue lista vazia de dado não chegado

`src/test/workspace-switcher-ui.test.tsx:50`

**Defeito.** O caso renderiza e afirma `expect(container).toBeEmptyDOMElement()` depois de um único `await Promise.resolve()` (um microtask), antes de o React Query entregar os dados. O componente devolve `null` tanto enquanto carrega quanto com a lista vazia — a mesma linha (`if (!active) return null`), então a asserção não consegue separar os dois estados.

**O que fica descoberto.** Mudei mentalmente o componente para renderizar `<div>Nenhum workspace</div>` quando a lista chega vazia: o caso continua verde, porque no instante da asserção o componente ainda está em loading. Efeito em produção: o comportamento do seletor para um usuário sem vínculo de workspace não está coberto. Colateral já presente e também não coberto: o ramo de erro de WorkspaceSwitcher.tsx:68 (`if (workspacesQuery.isError) return (... AlertTriangle ...)`, com o comentário 'avisa em vez de sumir da tela') é inalcançável — em erro `workspacesQuery.data` é `undefined`, logo `active` é `undefined` e a linha 41 já devolveu `null`. O componente some da tela, ao contrário do que o código promete.

**Evidência.** TESTE src/test/workspace-switcher-ui.test.tsx:50-54 — `const { container } = renderSwitcher(); await Promise.resolve(); expect(container).toBeEmptyDOMElement();`. PRODUÇÃO src/components/shared/WorkspaceSwitcher.tsx:39-41 — `const workspaces = workspacesQuery.data ?? []; const active = workspaces.find((w) => w.id === activeQuery.data) ?? workspaces[0]; if (!active) return null;`; e src/components/shared/WorkspaceSwitcher.tsx:68 — `if (workspacesQuery.isError) {` (depois do return da linha 41).

**Correção.** Trocar por uma espera real do fim do carregamento (`await waitFor(() => expect(listUserWorkspaces).toHaveBeenCalled())` seguido de `await waitFor(() => expect(container).toBeEmptyDOMElement())`) e somar um caso com `listUserWorkspaces` rejeitando, que vai expor o ramo morto da linha 68.

**Refutador.** Confirmado por experimento, nos dois pontos. Montei o mesmo render do teste (mesmos mocks de @/lib/agentService e use-toast) COM um workspace na lista e, após o único `await Promise.resolve()` da linha 52, `container.innerHTML` = "" — ou seja, a asserção da linha 53 é verdadeira mesmo quando há workspace, logo não separa 'lista vazia' de 'ainda carregando'; um componente que renderizasse 'Nenhum workspace' na lista vazia manteria o caso verde. Segundo ponto também verificado: com `listUserWorkspaces` rejeitando no primeiro carregamento, o rótulo 'Falha ao carregar workspaces. Tentar novamente' NÃO aparece e o container fica vazio — src/components/shared/WorkspaceSwitcher.tsx:39-41 (`workspaces = data ?? []`, `if (!active) return null`) devolve antes do ramo de erro da linha 68, que promete 'avisa em vez de sumir da tela' (comentário da linha 69). O ramo só é alcançável em refetch com dado anterior em cache. Comportamento de produção descoberto: usuário sem vínculo de workspace e falha de carga — em ambos o seletor desaparece sem aviso.

### k6 do llm-gateway aceita qualquer 4xx como sucesso: carga verde com a edge fora do ar

`tests/load/llm-gateway.k6.js:97`

**Defeito.** O check trata 200 e TODO 4xx como sucesso e alimenta `llm_gateway_success` com esse resultado. Um 401 (service role recusada) ou um 404 (function inexistente) é resposta instantânea: passa no check, mantém `rate>0.95`, e a latência p(95) fica em dezenas de ms, abaixo dos 2000 ms. Resultado: os cinco thresholds passam sem que uma única chamada tenha chegado ao provedor de LLM. O segundo modo degenerado é pior: sem os três segredos o script só imprime um warning (linhas 28-32) e cada VU faz `sleep(1)` sem request (linhas 69-72) — thresholds sem amostra não falham no k6, então o job fecha verde com zero requisições.

**O que fica descoberto.** CI roda `k6 run --vus 1 --duration 30s` em toda PR (.github/workflows/ci.yml:403, job `load-test`). Se alguém quebrar o deploy do llm-gateway (404) ou revogar a service role (401), o job continua verde e reporta 'Checks passed 100%'. Fica descoberto exatamente o que o arquivo diz medir: latência e capacidade do caminho crítico llm-gateway sob 20 VUs, e até a existência da function.

**Evidência.** tests/load/llm-gateway.k6.js:98-99 `"status is 200 or 4xx (auth-only test)": (r) => r.status === 200 || (r.status >= 400 && r.status < 500)`; linha 103 `llmSuccess.add(ok)`; linha 37 `http.setResponseCallback(http.expectedStatuses({ min: 200, max: 499 }))` tira o 4xx também de `http_req_failed`. Outro lado: .github/workflows/ci.yml:402-403 `- name: Smoke test (always)` / `run: k6 run --vus 1 --duration 30s tests/load/llm-gateway.k6.js`.

**Correção.** Separar os casos: aceitar 401/403 só como 'skip explícito' (e então não contar no `llm_gateway_success`), e exigir 200 com corpo contendo a resposta do modelo quando a service role for válida; falhar o job quando o número de requisições for zero.

**Refutador.** Conferi tests/load/llm-gateway.k6.js:97-103: o check é `r.status === 200 || (r.status >= 400 && r.status < 500)` e alimenta `llmSuccess.add(ok)`; a linha 37 (`http.setResponseCallback(http.expectedStatuses({min:200,max:499}))`) tira 4xx de http_req_failed, então 401/404 passam nos 5 thresholds (linhas 55-61). Conferi o outro lado em .github/workflows/ci.yml:400-403: `k6 run --vus 1 --duration 30s tests/load/llm-gateway.k6.js` em toda PR não-docs. O modo sem segredos também é real (linhas 28-32 e 69-72: `sleep(1); return` sem request). Baixei de alto para médio por dois motivos que o achado omite: (a) as linhas 34-36 declaram o escopo 'auth-only' como decisão explícita, com histórico datado; (b) o modo skip não é silencioso — ci.yml:408-412 emite `::warning::SUPABASE_SERVICE_ROLE_KEY not set — k6 ran in skip mode`. O que sobra de verdade é só o 404/5xx-ausente passando como sucesso.

### Teste de RLS de workspace_secrets passa porque a tabela está vazia, e afirma um contrato que o schema não tem

`tests/rls/personas.test.ts:120`

**Defeito.** Dois defeitos no mesmo bloco. (1) Nenhum segredo é inserido antes das asserções: `select('*').limit(1)` devolve `[]` para qualquer política, porque `public.workspace_secrets` tem 0 linhas em produção — logo a asserção é vazia. (2) O título afirma `direct SELECT is blocked for everyone`, mas existe a policy `Owners can view workspace secrets` (SELECT) liberando o dono do workspace; a Alice É dona do workspace dela. O teste só não reprova por causa da tabela vazia. O mesmo vale para `get_masked_secrets`: `aliceMasked` é checado apenas com `Array.isArray(...)` (verdadeiro para `[]`) e `bobMasked` compara com `[]` num workspace que não tem segredo nenhum.

**O que fica descoberto.** Alguém afrouxa a policy de SELECT de `workspace_secrets` para `USING (true)`, ou quebra `get_masked_secrets` fazendo-a devolver segredo de qualquer workspace: a suíte de RLS — o único teste de fronteira entre clientes do repositório, e check obrigatório da main — continua verde, porque não há linha nenhuma para vazar no momento do teste. No dia em que a primeira credencial de workspace for gravada, o vazamento vai para produção sem nenhum sinal de CI.

**Evidência.** tests/rls/personas.test.ts:120-125 (`workspace_secrets — direct SELECT is blocked for everyone`: só `expect(aliceData ?? []).toHaveLength(0)` / `expect(bobData ?? []).toHaveLength(0)`, sem nenhum INSERT prévio) e :127-138 (`expect(Array.isArray(aliceMasked)).toBe(true)`). Do outro lado, consulta read-only em produção: `select count(*) from public.workspace_secrets` → 0; e `pg_policy` sobre `public.workspace_secrets` devolve a policy de SELECT `Owners can view workspace secrets` com `USING (workspace_id IN (SELECT ws.id FROM workspaces ws WHERE ws.owner_id = auth.uid()))` — o dono lê, ao contrário do que o título afirma. O job roda de fato (`.github/workflows/ci.yml:219-228`, `RLS_TESTS_REQUIRED: '1'` + `npm run test:rls`), então não é teste pulado: é teste que roda e não mede nada.

**Correção.** Inserir, via `getServiceClient()`, um segredo no workspace da Alice e outro no do Bob no `beforeAll`; então afirmar que o Bob não lê o da Alice, que a Alice lê (ou não, conforme a política pretendida) o dela, e que `get_masked_secrets` devolve a linha mascarada para a dona e nada para o Bob. Corrigir o título para o contrato real (`só o dono lê`).

**Refutador.** Conferi eu mesmo. tests/rls/personas.test.ts:120-125 não faz INSERT nenhum antes de `select('*').limit(1)` e só afirma `toHaveLength(0)` para Alice e Bob; :127-138 checa `Array.isArray(aliceMasked)` (verdadeiro para []) e `bobMasked` contra workspace sem segredo. Contraste no mesmo arquivo: :157-177 (api_keys) insere via service_client antes de afirmar — logo o padrão correto existe e aqui não foi usado. Do outro lado, consulta read-only em produção: `count(*) from public.workspace_secrets` = 0 e pg_policy devolve a policy SELECT 'Owners can view workspace secrets' com `workspace_id IN (SELECT ws.id FROM workspaces ws WHERE ws.owner_id = auth.uid())`; a Alice é dona (personas.test.ts:42-56 usa/insere workspace com `owner_id = alice.id`), então o título 'blocked for everyone' é contrato errado e só não reprova por falta de linha. CORREÇÕES DE EVIDÊNCIA: (a) o job de RLS NÃO é check obrigatório da main — o próprio ci.yml:229-231 diz 'Fica fora do unit-tests: ... unit-tests é check obrigatório da main', e a lista de checks obrigatórios do AGENTS.md não inclui RLS; (b) não é 'o único teste de fronteira entre clientes do repositório': agents (:84-118), api_keys (:157-177) e workspace_members (:179-185) medem isolamento com dado real. Por isso critico/alto → medio: é verde falso restrito a workspace_secrets, sem dado exposto hoje.

## P3 — baixo

### E2E com asserção tautológica: 'body visível' não prova nada sobre a rota

`e2e/agent-builder.spec.ts:10`

**Defeito.** O teste chamado 'redirects to auth when not logged in' não verifica redirecionamento nenhum; verifica que `body` está visível e que a URL continua em /agent-builder. O próprio comentário declara que 'a garantia real aqui é que a rota não vaza tela de aplicação' — e essa garantia não é afirmada em lugar nenhum. O mesmo vale para 'renders the landing page', que só afirma `body` visível: qualquer documento HTML, inclusive uma tela de erro em branco, satisfaz.

**O que fica descoberto.** Se a rota coringa passar a renderizar a aplicação autenticada (um layout com dados do workspace) para visitante anônimo, ou se a landing page quebrar e renderizar apenas o fallback vazio, os dois testes permanecem verdes. Fica descoberto justamente o vazamento de tela de aplicação que o comentário diz cobrir.

**Evidência.** e2e/agent-builder.spec.ts:4-12 — nome 'redirects to auth when not logged in', comentário :6-9 ('não vaza tela de aplicação') e as únicas asserções `await expect(page.locator('body')).toBeVisible();` (:10) e `await expect(page).toHaveURL(/\/agent-builder$/);` (:11). e2e/agent-builder.spec.ts:16-20 — 'renders the landing page' com `await expect(page.locator('body')).toBeVisible();` como única asserção.

**Correção.** Afirmar conteúdo: na rota inexistente, esperar o texto de 404 (como já faz o teste de :42-45) e a ausência de elementos de app autenticado (sidebar/menu de workspace); na landing, esperar um texto/heading real da página. E renomear o primeiro teste, que hoje promete um redirecionamento que não existe.

**Refutador.** Confirmado em parte, e por isso rebaixado de medio para baixo. O que derrubei: (a) a linha 11 `await expect(page).toHaveURL(/\/agent-builder$/)` NÃO é tautológica — reprovaria se a rota passasse a redirecionar; (b) a ausência de redirecionamento é deliberada e está escrita no próprio arquivo (e2e/agent-builder.spec.ts:6-9: '/agent-builder não existe: cai na rota coringa, que é pública'), ou seja, 'não implementado de propósito', e pedir o rename é nomenclatura; (c) o conteúdo da rota coringa está coberto duas vezes por outro caso — e2e/agent-builder.spec.ts:42-45 e e2e/navigation.spec.ts:33-36 exigem o texto /404|não encontrada|not found/ em rota inexistente. O que sobrou e confere: 'renders the landing page' (e2e/agent-builder.spec.ts:16-20) tem como única asserção `await expect(page.locator('body')).toBeVisible();`, e grep por `goto('/')` em e2e/ mostra que nenhum outro spec afirma conteúdo da home (e2e/security.spec.ts só confere cabeçalhos e metas) — uma home que renderize tela branca passa no CI.

### E2E do indicador de força de senha afirma rótulos que são renderizados sempre

`e2e/auth.spec.ts:41`

**Defeito.** `PasswordStrength` renderiza os quatro rótulos ("Mínimo 8 caracteres", "Letra maiúscula", "Letra minúscula", "Número") para qualquer senha não vazia — o estado de cada regra aparece só no ícone (Check/X) e na cor. O teste preenche `Abc12345` e afirma a visibilidade dos quatro rótulos, o que é verdade para qualquer senha.

**O que fica descoberto.** Inverter a avaliação das regras (ex.: `ok: /[A-Z]/.test(password)` virar sempre `false`) mantém o teste verde: o usuário veria todos os requisitos marcados como não atendidos e a barra de força errada, sem nenhum sinal na suíte. Fica descoberto: a avaliação das 4 regras e o nível da barra.

**Evidência.** TESTE e2e/auth.spec.ts:41-48 (`fill('Abc12345')` seguido de `expect(page.getByText('Mínimo 8 caracteres')).toBeVisible()` e os outros três). PRODUÇÃO src/components/auth/PasswordStrength.tsx:15 `if (!password) return null;` e :24-30 `{checks.map(c => (<span ...>{c.ok ? <Check .../> : <X .../>}{c.label}</span>))}` — o rótulo sai do DOM só quando a senha é vazia.

**Correção.** Afirmar o estado por regra (ícone/atributo acessível ou classe de cor) comparando uma senha fraca com uma forte, em vez da mera presença dos rótulos.

**Refutador.** CONFIRMADO nos dois lados. Teste: e2e/auth.spec.ts:41-48 preenche 'Abc12345' e afirma só `getByText('Mínimo 8 caracteres')`, 'Letra maiúscula', 'Letra minúscula', 'Número'. Produção: src/components/auth/PasswordStrength.tsx:15 `if (!password) return null;` e :24-30 `{checks.map(c => (<span className={... c.ok ? 'text-nexus-emerald' : 'text-muted-foreground'}>{c.ok ? <Check/> : <X/>}{c.label}</span>))}` — os quatro rótulos saem do DOM para QUALQUER senha não vazia; o estado de cada regra vive só no ícone e na cor, e a barra em :19-23 depende de `strength`. Mutação: forçar `ok: false` nas quatro regras de :6-9 mantém o teste verde e o usuário vê todos os requisitos marcados como não atendidos. Coberto: que o indicador aparece no cadastro. Descoberto: a avaliação das 4 regras e o nível da barra.

### e2e/navigation: "no JavaScript errors" depende de relógio real

`e2e/navigation.spec.ts:51`

**Defeito.** O caso registra o listener de `pageerror`, espera 2000 ms de relógio real e afirma `expect(errors).toHaveLength(0)`. A janela é arbitrária: erro lançado por carregamento assíncrono (chunk lazy, consulta do Supabase, hidratação tardia) depois dos 2 s não é visto, e o mesmo caso fica sujeito a falhar por lentidão do runner — com `retries: 2` no CI (playwright.config.ts:7) a falha some na reexecução.

**O que fica descoberto.** Um `TypeError` disparado por um chunk lazy da página de auth (import dinâmico que resolve em ~2,5 s em runner carregado) não aparece em `errors` e o teste passa; o mesmo erro quebra a tela de login em produção. No sentido inverso, um runner lento faz a suíte vermelha sem relação com o código.

**Evidência.** e2e/navigation.spec.ts:47-53 `page.on('pageerror', (err) => errors.push(err.message)); await page.goto('/auth'); await page.waitForTimeout(2000); expect(errors).toHaveLength(0);`.

**Correção.** Trocar o `waitForTimeout` por uma condição observável — `await page.waitForLoadState('networkidle')` e/ou `await expect(page.getByRole('button', { name: /entrar/i })).toBeVisible()` — antes de afirmar sobre `errors`.

**Refutador.** Conferido em e2e/navigation.spec.ts:47-53: `page.on('pageerror', ...)`, `await page.goto('/auth')`, `await page.waitForTimeout(2000)`, `expect(errors).toHaveLength(0)` — nenhuma condicao observavel entre o goto e a asserção (o caso nem verifica que a tela de login renderizou, ao contrario de :59-62, que usa `getByLabel('E-mail')`). `retries: process.env.CI ? 2 : 0` conferido em playwright.config.ts:7, entao uma falha por lentidao some na reexecucao. Erro lancado apos a janela de 2 s passa verde. Mantenho baixo.

### Nada prova que a config salva chega ao SandboxExecutionPanel: o stub do painel descarta initialConfig

`src/test/agent-sandbox-tab.test.tsx:32`

**Defeito.** O teste cujo título é "entrega a config salva ao painel" só verifica o atributo `data-agent`. O mock do painel (linhas 33-41) desestrutura apenas `agentId`, `onConfigChange` e `onExecute` — `initialConfig` é jogado fora, então nenhum caso do arquivo observa esse prop.

**O que fica descoberto.** Se `initialConfig={configSalva ?? undefined}` sumir ou passar a mandar o objeto errado, o painel monta em `DEFAULT_CONFIG` (runtime docker, cpuLimit 1) enquanto `agent_sandbox_configs` guarda wasm/cpu 4/timeout 60; o operador vê limites que não são os do agente e, ao mexer num slider, grava esses padrões por cima da config real. Os 7 casos do arquivo seguem verdes.

**Evidência.** src/test/agent-sandbox-tab.test.tsx:87-99 (`expect(painel).toHaveAttribute('data-agent', 'ag-1')` é tudo o que se afirma) e 33-41 (stub sem `initialConfig`) | outro lado: src/components/agents/detail/AgentSandboxTab.tsx:202-208 `<SandboxExecutionPanel key={agentId} agentId={agentId} initialConfig={configSalva ?? undefined} ...>` e src/components/workflows/SandboxExecutionPanel.tsx:56 `useState<SandboxConfig>({ ...DEFAULT_CONFIG, ...initialConfig })`

**Correção.** Expor o prop no stub (ex.: `data-config={JSON.stringify(initialConfig)}`) e afirmar que ele é a CONFIG_SALVA.

**Refutador.** Confirmado. O stub em src/test/agent-sandbox-tab.test.tsx:32-41 desestrutura só `agentId`, `onConfigChange` e `onExecute`; o caso de título 'entrega a config salva ao painel' (:86-98) afirma apenas `toHaveAttribute('data-agent','ag-1')` e `getMock` chamado com 'ag-1'. Nenhum caso do repositório observa `initialConfig`: `grep -rln SandboxExecutionPanel src/test e2e tests` devolve este arquivo e src/test/sandbox-rotulos.test.tsx, e esse segundo só usa a string do caminho (:22) — não renderiza o painel. O outro lado existe como descrito: AgentSandboxTab.tsx:202-208 passa `initialConfig={configSalva ?? undefined}` e SandboxExecutionPanel.tsx:56 faz `useState({ ...DEFAULT_CONFIG, ...initialConfig })`. Ressalva: a asserção :131 (`toMatchObject({ runtime:'wasm', cpuLimit:2, timeoutSeconds:60 })`) prova que a config lida é mesclada na GRAVAÇÃO (AgentSandboxTab.tsx:94), então o que fica descoberto é só o prop de montagem do painel.

### "bash e recusado com explicacao" não verifica explicação nenhuma — e no painel real a explicação fica numa aba que não abre

`src/test/agent-sandbox-tab.test.tsx:183`

**Defeito.** O caso só afirma `expect(executeMock).not.toHaveBeenCalled()`. A "explicacao" do título nunca é verificada porque o `SandboxExecutionPanel` está mockado por um stub que engole a rejeição (`.catch(() => {})`, linha 49). No painel real, o catch empilha a execução falha mas NÃO chama `setActiveTab('output')` — só o caminho de sucesso chama.

**O que fica descoberto.** Usuário escolhe bash e clica em executar: `aoExecutar` lança a mensagem explicativa, o painel cria uma execução 'failed' dentro de `TabsContent value="output"`, mas a aba ativa continua 'execute'. A tela não muda nada e o usuário conclui que o botão está quebrado — com o teste verde dizendo que há explicação.

**Evidência.** src/test/agent-sandbox-tab.test.tsx:183-190 `it('bash e recusado com explicacao, sem chamar a edge', ...)` → única asserção `expect(executeMock).not.toHaveBeenCalled()` | outro lado: src/components/agents/detail/AgentSandboxTab.tsx:122-126 `throw new Error('O executor remoto roda python, javascript e typescript...')` e src/components/workflows/SandboxExecutionPanel.tsx:76-78 `const result = await onExecute(...); setExecutions(...); setActiveTab('output');` vs. catch 79-95 (empilha a falha, sem setActiveTab) com a lista renderizada só em SandboxExecutionPanel.tsx:319-331 `<TabsContent value="output">`

**Correção.** Renderizar o painel real nesse caso (ou estender o stub para expor o resultado) e afirmar a mensagem na tela; na produção, mover `setActiveTab('output')` para depois do try/catch.

**Refutador.** Parcialmente confirmado, com duas correções que baixam a gravidade. Verdade: src/test/agent-sandbox-tab.test.tsx:181-189 tem só `expect(executeMock).not.toHaveBeenCalled()`, e o stub (:49) engole a rejeição com `.catch(() => {})`. Verdade também o outro lado: src/components/workflows/SandboxExecutionPanel.tsx:76-78 chama `setActiveTab('output')` só no sucesso; o catch :79-94 empilha a execução 'failed' sem trocar de aba, e a lista fica em `<TabsContent value="output">` (:319). Correções: (a) a guarda em si ESTÁ coberta — se o `throw` de src/components/agents/detail/AgentSandboxTab.tsx:122-126 sumir, `RUNTIME_POR_LINGUAGEM['bash']` é undefined e `codeInterpreterService.execute` é chamado, derrubando a asserção; (b) 'a tela não muda nada' é exagero: SandboxExecutionPanel.tsx:143-150 põe um Badge com `executions.length` no TabsTrigger 'Saída'. O descoberto é só a mensagem explicativa, que de fato exige um clique na aba.

### Ordem cronológica do fórum não é verificada: o mock descarta a direção do order()

`src/test/ajuda-forum-paginacao.test.ts:87`

**Defeito.** O stub de `order` registra só a coluna (`${table}.order:${col}`) e ignora o segundo argumento, onde mora `{ ascending: true }`. A asserção do teste compara exatamente essa string, então a direção da ordenação fica fora da cobertura.

**O que fica descoberto.** Trocar `{ ascending: true }` por `false` em `listPosts` inverte a conversa do tópico (o tópico passa a abrir pela última resposta) e o teste 'listPosts mantém a ordem cronológica da conversa' continua passando.

**Evidência.** Teste: src/test/ajuda-forum-paginacao.test.ts:30-34 — `b.order = (col: string) => { state.queries.push(`${table}.order:${col}`); return b; };` e :87 `expect(state.queries[0]).toBe('forum_posts_safe.order:created_at');`. Produção: src/services/knowledgeManagementService.ts:368 — `.order('created_at', { ascending: true })`.

**Correção.** Registrar também as opções no stub (`b.order = (col, opts) => { state.queries.push(`${table}.order:${col}:${opts?.ascending}`); ... }`) e afirmar `ascending: true`.

**Refutador.** Confirmado, lendo os dois lados. Teste src/test/ajuda-forum-paginacao.test.ts:30-33 — `b.order = (col: string) => { state.queries.push(`${table}.order:${col}`); return b; };` ignora o segundo argumento, e :84-88 afirma só `expect(state.queries[0]).toBe('forum_posts_safe.order:created_at')`. Produção src/services/knowledgeManagementService.ts:368 `.order('created_at', { ascending: true })` (seguido de `.order('id')` em :369). Confirmei que a direção não é restabelecida depois: src/pages/PublicForumPage.tsx:216-219 consome `listPosts(threadId)` direto no useQuery e `grep -n 'sort\|reverse'` nesse arquivo não retorna nada; nenhum outro teste cobre a ordem (src/test/knowledge-management-service.test.ts só toca 'forum_posts' para erro/RLS nas linhas 50-72). Logo trocar `ascending: true` por `false` inverte a conversa do tópico e o caso 'listPosts mantém a ordem cronológica da conversa' continua verde.

### 'renders workspace info' afirma só o rótulo estático do card, nunca o dado do workspace

`src/test/app-sidebar.test.tsx:88`

**Defeito.** O caso mocka `getWorkspaceInfo` devolvendo nome, plano, 2 de 5 agentes — e depois afirma apenas que existe o texto fixo 'Vazão do Workspace' e um elemento com `role="progressbar"`. Os dois são markup estático, renderizado antes e independentemente da resposta.

**O que fica descoberto.** Fazer `getWorkspaceInfo` rejeitar, devolver `agentCount` acima de `maxAgents` ou quebrar o cálculo de `usage`: o card continua na tela com o rótulo e a barra, e o teste passa. Comportamento de produção descoberto: o medidor de consumo de agentes do workspace (plano e cota) que o dono lê no rodapé do menu.

**Evidência.** TESTE src/test/app-sidebar.test.tsx:92-93 `expect(screen.getByText('Vazão do Workspace')).toBeInTheDocument(); expect(screen.getByRole('progressbar')).toBeInTheDocument();` (nenhuma asserção sobre 'Test WS', 'free' ou '2'). PRODUÇÃO src/components/layout/AppSidebar.tsx:451 `Vazão do Workspace` e :460-463 `<div className="h-1.5 …" role="progressbar" aria-valuenow={usage}` — ambos fora de qualquer condicional de dados.

**Correção.** Afirmar `aria-valuenow` do progressbar e o badge do plano (`free`) com `findBy*`, para que o caso dependa da resposta de `getWorkspaceInfo`.

**Refutador.** Conferi src/test/app-sidebar.test.tsx:92-93: `getByText('Vazão do Workspace')` e `getByRole('progressbar')`, síncronos, sem nenhum `findBy*` e sem citar 'Test WS', 'free' ou '2' do mock de :31-39. Do outro lado, src/components/layout/AppSidebar.tsx:450-466: o card inteiro está sob `{!collapsed && (...)}` apenas — o rótulo (:451) e a barra com `role="progressbar"` (:460-463) renderizam antes e independentemente de `getWorkspaceInfo`. Mutação: rejeitar a promessa ou zerar `usage` mantém os dois alvos na tela e o caso verde. Confirmado em gravidade baixo, como veio.

### Guard de componente órfão compara só a contagem e ignora a lista de arquivos que o próprio baseline guarda

`src/test/architecture-components-orphans.test.ts:215`

**Defeito.** O caso 'orfaos de grau 1 ficam exatamente no baseline' afirma `medicao.grau1.length === BASELINE.grau1` (um número). O baseline tem a lista nominal (`grau1Arquivos`, 14 caminhos), e o teste nunca a lê — a lista só é usada na mensagem de erro, via um `slice` sobre nomes ordenados que nem corresponde aos novos.

**O que fica descoberto.** Limpar um órfão e criar outro no mesmo PR mantém a contagem em 14 e passa verde, com o baseline nominal virando ficção silenciosa — ou seja, componente novo sem consumidor entra no repositório sem ninguém notar, que é precisamente o que o guard existe para impedir (o mesmo vale para `naoUi.grau1`). O terceiro describe, de alcançabilidade, faz certo: compara o array (`toEqual(esperado)`).

**Evidência.** teste src/test/architecture-components-orphans.test.ts:215-226 `const nomes = medicao.grau1.map((o) => o.arquivo).sort(); expect(medicao.grau1.length, ...).toBe(BASELINE.grau1);` · scripts/components-orphans-baseline.json:3-18 `"grau1": 14, "grau1Arquivos": [ "src/components/shared/LoadingSpinner.tsx", ... ]` (14 entradas, nunca lidas pelo teste — a interface declarada em :194-198 nem inclui o campo)

**Correção.** Comparar a lista: `expect(medicao.grau1.map(o => o.arquivo).sort()).toEqual(BASELINE.grau1Arquivos.sort())`, como já é feito para `alcancabilidade.arquivos`.

**Refutador.** Substância confirmada, CITAÇÃO ERRADA: o arquivo tem 117 linhas — o caso está em src/test/architecture-components-orphans.test.ts:54-65 (`const nomes = medicao.grau1.map(o => o.arquivo).sort(); ... .toBe(BASELINE.grau1)`), e a interface do baseline em :33-37 (sem `grau1Arquivos`), não em :215-226/:194-198. De fato a lista nominal existe em scripts/components-orphans-baseline.json:4-18 (14 caminhos) e o teste nunca a lê; o terceiro describe (:104-115) compara array (`toEqual(esperado)`). Baixei de medio para baixo: o ratchet pega aumento E diminuição de contagem (docs/qa/07-AUDITORIA-DESCARTADO.md:350-356 mostra o guard reprovando 'Baseline diz 6, a medicao viu 5'); o buraco é só a TROCA 1-por-1 no mesmo PR.

### Guard com limiar invertido: limpar exports mortos reprova o teste

`src/test/architecture-services-orphans.test.ts:45`

**Defeito.** A asserção `expect(medicao.total).toBeGreaterThan(100)` é descrita como "a medição viu services (se der zero, o guard virou decoração)", mas `total` não é o número de services/exports varridos — é o número de exports SEM consumidor. Exigir que ele seja > 100 é exigir que exista um mínimo de código morto.

**O que fica descoberto.** Medição de hoje: total 338 (i 88, ii 87, iii 163) e baseline categoriaI = 90. Se uma faxina derrubar o total para 100 ou menos — que é justamente o objetivo declarado do guard — o teste falha com a mensagem errada ("se der zero, o guard virou decoração"), e o caminho mais curto para destravar a PR vira baixar o número do `expect`.

**Evidência.** TESTE src/test/architecture-services-orphans.test.ts:44-46 `it('a medição viu services (se der zero, o guard virou decoração)', () => { expect(medicao.total).toBeGreaterThan(100); })`. FONTE scripts/services-dead-exports.mjs:126-129 (`total` = soma dos mortos). Medição executada nesta sessão: `node scripts/services-dead-exports.mjs --json` → total 338, i 88, ii 87, iii 163; scripts/services-dead-exports-baseline.json → `"categoriaI": 90`.

**Correção.** Afirmar sanidade sobre a varredura (ex.: quantidade de arquivos de service lidos ou de exports encontrados, expondo esse número no retorno do script), não sobre a quantidade de exports mortos.

**Refutador.** CONFIRMADO parcialmente. src/test/architecture-services-orphans.test.ts:44-46 é mesmo `it('a medição viu services (se der zero, o guard virou decoração)', () => { expect(medicao.total).toBeGreaterThan(100); })` e `total` é, em scripts/services-dead-exports.mjs:127, a soma dos exports SEM consumidor — não o número de exports varridos. Então o efeito apontado é real: uma faxina que derrube o total para ≤100, que é o objetivo declarado do guard, reprova o teste com mensagem errada. Corrijo um ponto do achado: a asserção não é inútil, ela cumpre em parte o que o nome diz — se a varredura quebrasse e não achasse export nenhum, `total` daria 0 e o caso falharia. Por isso mantenho em baixo, e não confirmei os números de medição citados (338 / i 88 / ii 87 / iii 163): não rodei o script nesta sessão.

### Asserção tautológica: `i + ii + iii === total` é a própria definição de `total`

`src/test/architecture-services-orphans.test.ts:70`

**Defeito.** `medirExportsMortos` devolve `total` calculado como a soma das três categorias. A asserção compara essa soma com ela mesma: não existe mudança no script ou no repositório capaz de fazê-la falhar.

**O que fica descoberto.** A linha é apresentada como "a soma por categoria é o número travado" e passa a sensação de que a classificação está sob guarda. Se o script passar a perder exports (ex.: regex que não casa `export const` com generics), as três listas encolhem juntas, `total` encolhe junto e a asserção continua verde — o guard de baseline fica frouxo sem ninguém notar.

**Evidência.** TESTE src/test/architecture-services-orphans.test.ts:70 `expect(medicao.i.length + medicao.ii.length + medicao.iii.length).toBe(medicao.total);`. FONTE scripts/services-dead-exports.mjs:126-129 `return { total: categorias.i.length + categorias.ii.length + categorias.iii.length, ...categorias };`.

**Correção.** Trocar por uma invariante independente: comparar o total com a contagem de exports varridos (hoje não devolvida) ou afirmar que nenhum nome aparece em duas categorias ao mesmo tempo.

**Refutador.** CONFIRMADO ao pé da letra, nos dois lados. Teste: src/test/architecture-services-orphans.test.ts:70 `expect(medicao.i.length + medicao.ii.length + medicao.iii.length).toBe(medicao.total);`. Fonte: scripts/services-dead-exports.mjs:126-129 `return { total: categorias.i.length + categorias.ii.length + categorias.iii.length, ...categorias };` — os dois lados da igualdade são a mesma expressão, nenhuma mudança no script ou no repo pode fazê-la falhar. Baixei para baixo: o arquivo tem guards reais ao lado (:49-61 o baseline de categoria i; :66-69 os nomes conhecidos), então a tautologia é asserção morta, não guard frouxo que esconda regressão sozinho.

### Teto de traces da evolução é 'coberto' só por uma igualdade de constante

`src/test/avaliacao-prompt-paginacao.test.ts:82`

**Defeito.** O único caso da etapa 258 que trata do 'insumo de cálculo' afirma `TRACES_WINDOW_CAP === 5000` — a constante contra o literal. Não há asserção de que o teto seja aplicado na consulta nem de que o sinal `parcial` seja calculado; nenhum outro teste do repositório cobre isso (`grep -rn 'parcial|range(' src/test/agent-evolution*.test.ts` não retorna nada).

**O que fica descoberto.** Remover `.range(0, TRACES_WINDOW_CAP - 1)` de `reflectAndEvolve`, ou inverter o cálculo de `parcial`, mantém a suíte verde. O efeito é o que o próprio cabeçalho do arquivo proíbe: relatório de evolução truncado (ou ilimitado) em silêncio, com 'contagem de erro' apresentada como total.

**Evidência.** Teste: src/test/avaliacao-prompt-paginacao.test.ts:80-83 — `expect(TRACES_WINDOW_CAP).toBe(5000);`. Produção não exercitada: src/services/agentEvolutionService.ts:119-125 (`.select('id, level, event, created_at', { count: 'exact' }) ... .range(0, TRACES_WINDOW_CAP - 1)`) e :194 `parcial: (totalTraces ?? tracos.length) > tracos.length,`.

**Correção.** Acrescentar um caso que chame `reflectAndEvolve` com o builder já mockado no arquivo, afirmando `range(0, 4999)` e `parcial === true` quando `count` excede o teto (e `false` quando não excede), como o próprio arquivo já faz para `getTemporalSnapshot` em context-tiers-lotes.

**Refutador.** Confirmado no essencial, com uma correção. Teste src/test/avaliacao-prompt-paginacao.test.ts:80-83 — único caso sobre o 'insumo de cálculo' é `expect(TRACES_WINDOW_CAP).toBe(5000)`, constante contra literal; o mock de :20-40 nem captura o `order()` e só registra `range`. A evidência negativa do achado usou um glob errado (`src/test/agent-evolution*.test.ts` não casa com o arquivo real), mas conferi o arquivo certo: src/test/agent-evolucao-aprende.test.ts:14 define `range: () => Promise.resolve({ data: traces, error: null, count: traces.length })` — não guarda os argumentos e `count` é sempre igual ao tamanho de `data`, então `parcial` é sempre false e nunca é afirmado em nenhum dos três casos (:62-92). Produção não exercitada: src/services/agentEvolutionService.ts:118-125 (`.select('id, level, event, created_at', { count: 'exact' }) ... .range(0, TRACES_WINDOW_CAP - 1)`) e :194 `parcial: (totalTraces ?? tracos.length) > tracos.length`. Correção: a mutação citada ('remover `.range(...)`') na verdade QUEBRA src/test/agent-evolucao-aprende.test.ts, porque a cadeia do mock termina em `.order()` e o await deixaria de devolver `data`; a mutação que de fato passa verde é trocar o número do teto (p.ex. `.range(0, 49)`) ou inverter o cálculo de `parcial`.

### batch-processor: o pareamento item↔índice não é verificado (o `.sort()` apaga a ordem)

`src/test/batch-processor.test.ts:113`

**Defeito.** O caso "processor receives the correct index for each item" coleta os índices vistos e compara `seenIndices.sort()` com `[0,1,2,3]`. O `sort()` descarta a informação que o nome do caso promete: qual índice foi entregue com qual item. Só uma colisão de índices (índice local em vez de global) é detectada; qualquer permutação passa.

**O que fica descoberto.** Mutação: trocar `src/services/batchProcessorService.ts:246` de `const itemIndex = localIndex + chunkIdx;` para `const itemIndex = items.length - 1 - (localIndex + chunkIdx);`. O conjunto ordenado continua `[0,1,2,3]` e o teste passa, mas todo `BatchItemResult.index` e todo `BatchError.item_index` apontam para o item errado — o relatório de erros de um lote grande acusa a linha errada do arquivo do usuário.

**Evidência.** src/test/batch-processor.test.ts:107-113 `async (item, idx) => { seenIndices.push(idx); return item; } ... expect(seenIndices.sort()).toEqual([0, 1, 2, 3]);`. Outro lado: src/services/batchProcessorService.ts:245-251 `chunk.map(async (item, chunkIdx) => { const itemIndex = localIndex + chunkIdx; ... return { index: itemIndex, ... } })`.

**Correção.** Coletar pares e afirmar o pareamento: `seen.push([item, idx])` e `expect(seen).toEqual([['a',0],['b',1],['c',2],['d',3]])`.

**Refutador.** src/test/batch-processor.test.ts:100-114 conferido: o processor so faz `seenIndices.push(idx)` e a unica asserção e `expect(seenIndices.sort()).toEqual([0, 1, 2, 3])` — conjunto, nao pareamento, apesar do nome 'processor receives the correct index for each item'. Simulei a mutacao proposta sobre src/services/batchProcessorService.ts:245-246 (`const itemIndex = localIndex + chunkIdx;`): com batchSize 2 e concurrency 3, invertendo para `items.length - 1 - (localIndex + chunkIdx)` saem os indices 3,2 no lote 1 e 1,0 no lote 2 — o conjunto ordenado continua [0,1,2,3] e o teste passa. O indice vaza para `index` do BatchItemResult (:247/:255) e para `item_index` de BatchError (reportBatchResults, :136-141), entao o relatorio de erro apontaria o item errado. Mantenho baixo.

### cerebro-service.test.ts: arquivo inteiro sem asserção sobre comportamento, com dois casos que não podem falhar

`src/test/cerebro-service.test.ts:33`

**Defeito.** Os quatro casos só verificam `typeof === 'function'` sobre os exports. "all exported functions are named" itera `Object.entries(mod)` e afirma `expect(name.length).toBeGreaterThan(0)` — chave de export nunca é string vazia, o caso é logicamente infalsificável. "KnowledgeAreaStats interface shape is consistent" promete conferir a forma do retorno e afirma apenas que `getKnowledgeAreaStats` é função. "exports at least 6 functions" repete o caso anterior. Nenhuma função é chamada; o mock de `supabase` (linhas 6-12) existe só para o módulo importar.

**O que fica descoberto.** Mutação: fazer `queryBrain` devolver `null` sempre, ou `getHealthScore` devolver um número fixo inventado. Os quatro casos continuam verdes. `src/services/**` está no `coverage.include` do vitest (vitest.config.ts:33), então este arquivo soma cobertura de linhas de import sobre um serviço cujo comportamento é 100% descoberto — o padrão que `ESTADO-ATUAL.md` chama de "o código existe" valendo por "funciona".

**Evidência.** src/test/cerebro-service.test.ts:33-39 `it('all exported functions are named', ... for (const [name] of fns) { expect(name.length).toBeGreaterThan(0); })`; :41-45 `it('KnowledgeAreaStats interface shape is consistent', ... expect(typeof mod.getKnowledgeAreaStats).toBe('function'))`. Nenhuma chamada a `mod.queryBrain(...)`/`mod.getHealthScore(...)` em todo o arquivo.

**Correção.** Trocar os quatro casos por pelo menos um que invoque `getHealthScore`/`queryBrain` com o mock de PostgREST de `src/test/utils/supabaseMock.ts` e afirme o resultado e a política de erro, como faz `cost-anomaly-service.test.ts`.

**Refutador.** Arquivo lido na integra (46 linhas): os quatro casos so fazem `typeof ... === 'function'`; :33-39 itera `Object.entries(mod)` e asserta `expect(name.length).toBeGreaterThan(0)` sobre a CHAVE do export, que nunca e string vazia — infalsificavel; :41-45, batizado 'KnowledgeAreaStats interface shape is consistent', asserta apenas `typeof mod.getKnowledgeAreaStats === 'function'`. Nenhuma chamada a `queryBrain`/`getHealthScore` no arquivo. Confirmo os dois casos tautologicos e o nome que promete conferir forma de retorno; rebaixo de medio para baixo porque a consequencia pratica e cobertura zero de `cerebroService` (vizinha de 'falta de teste'), nao um contrato errado. `coverage.include: ['src/services/**', ...]` conferido em vitest.config.ts:33.

### Testes de XSS do MessageBubble passam sem nenhuma sanitização: react-markdown 10 já não renderiza HTML cru

`src/test/chat-message-bubble.test.tsx:6`

**Defeito.** Os dois casos ('não executa <script>' e 'bloqueia <iframe>') atribuem o resultado às props `skipHtml` e `disallowedElements={MARKDOWN_DISALLOWED}`, mas o projeto não usa `rehype-raw` (ausente do package.json), então o react-markdown 10.1.0 escapa HTML cru por padrão. Probe rodado agora com `<ReactMarkdown>` SEM `skipHtml` e SEM `disallowedElements`, mesmo payload do teste: `{"script":"null","pwn":"undefined","iframe":"null","html":"&lt;script&gt;window.__pwn=1&lt;/script&gt;texto seguro"}` — as três asserções continuam passando. (O `window.__pwn` também nunca seria definido: innerHTML não executa script nem em navegador.)

**O que fica descoberto.** Mutação: apagar `skipHtml` e `disallowedElements` de MessageBubble.tsx:117. A suíte fica verde e o chat perde a única barreira declarada contra `script/iframe/style/object/embed/link/meta` — a proteção só volta a importar quando alguém habilitar `rehype-raw` para 'renderizar HTML no chat', e aí não haverá teste pinando as props que foram removidas.

**Evidência.** src/test/chat-message-bubble.test.tsx:6-19 e :21-33 (`expect(container.querySelector('script')).toBeNull()`, `expect(window.__pwn).toBeUndefined()`) · OUTRO LADO: src/components/chat/MessageBubble.tsx:45 `const MARKDOWN_DISALLOWED = ['script','iframe','style','object','embed','link','meta'];` e :117 `<ReactMarkdown skipHtml disallowedElements={MARKDOWN_DISALLOWED}>`; react-markdown 10.1.0, sem rehype-raw no package.json · probe: render sem as props → script null, iframe null, HTML escapado

**Correção.** Assertar as props de fato: ou renderizar com `rehype-raw` ligado no teste e exigir que `skipHtml`/`disallowedElements` continuem neutralizando as tags, ou verificar o texto escapado esperado (`&lt;script&gt;`) e cobrir cada elemento de `MARKDOWN_DISALLOWED` por um caso que falharia se a lista encolhesse.

**Refutador.** Probe própria com `<ReactMarkdown>` SEM `skipHtml` e SEM `disallowedElements`, mesmo payload dos casos: script null, window.__pwn undefined, iframe null, innerHTML `&lt;script&gt;window.__pwn=1&lt;/script&gt;texto seguro`. Sem `rehype-raw` no package.json (só `react-markdown ^10.1.0`, linha 135), e grep confirma que `skipHtml`/`MARKDOWN_DISALLOWED`/`disallowedElements` só aparecem em MessageBubble.tsx:45 e :117 — nenhum teste pina as props. Rebaixo de medio para baixo: hoje o comportamento de produção é o mesmo com ou sem as props, então não há efeito observável agora; o verde falso só cobra preço se alguém ligar `rehype-raw`.

### cron-rag-embed-backfill: o guard de período lê só o comentário da edge, nunca o cron da migration

`src/test/cron-rag-embed-backfill.test.ts:59`

**Defeito.** O caso se chama "o comentario do periodo diz o que a migration agenda" mas as duas asserções batem apenas no texto do arquivo da edge (`EDGE`). A expressão cron da migration (`'*/15 * * * *'`) não é lida em nenhum ponto do arquivo — `migrationsComAgendamento()` só é usado nos casos de credencial e token.

**O que fica descoberto.** Mutação: trocar `supabase/migrations/20261204020000_cron_rag_embed_backfill.sql:43` de `'*/15 * * * *'` para `'*/5 * * * *'` (ou `'0 * * * *'`). Todos os cinco casos continuam verdes, inclusive o que diz conferir a paridade. O backfill passa a rodar 3x mais (ou 4x menos) do que o cabeçalho da edge promete e do que a justificativa de custo da migration (linhas 16-19) declara — exatamente a classe de drift que o arquivo existe para travar.

**Evidência.** src/test/cron-rag-embed-backfill.test.ts:59-62 `it('o comentario do periodo diz o que a migration agenda', () => { expect(EDGE).toMatch(/cron a cada 15 min/); expect(EDGE).not.toMatch(/cron a cada 5 min/); })` — `EDGE` é `supabase/functions/rag-embed-backfill/index.ts` (:19-22). Outro lado, não lido pelo teste: supabase/migrations/20261204020000_cron_rag_embed_backfill.sql:41-43 `PERFORM cron.schedule('rag-embed-backfill', '*/15 * * * *', ...)`.

**Correção.** Acrescentar ao caso: `const { sql } = migrationsComAgendamento()[0]; expect(sql).toContain("'*/15 * * * *'");` — assim os dois lados ficam presos ao mesmo número.

**Refutador.** Arquivo lido na integra (63 linhas). src/test/cron-rag-embed-backfill.test.ts:59-62, batizado 'o comentario do periodo diz o que a migration agenda', asserta so sobre `EDGE` (`toMatch(/cron a cada 15 min/)` e `not.toMatch(/cron a cada 5 min/)`); `migrationsComAgendamento()` so e chamado nos casos :40, :50. Os dois lados existem: supabase/functions/rag-embed-backfill/index.ts:3 `// ... Executada via cron a cada 15 min` e supabase/migrations/20261204020000_cron_rag_embed_backfill.sql:41 `PERFORM cron.schedule(`. A expressao cron da migration nunca e lida pelo teste, entao trocar o periodo na migration mantem os cinco casos verdes. Mantenho em baixo: o descoberto e drift entre comentario e agendamento (custo/frequencia), nao quebra funcional.

### Teste de realtime afirma um payload que o Supabase não emite para esta tabela

`src/test/curation-realtime.test.ts:64`

**Defeito.** Os casos fabricam um `old` completo (origin, template_id, skill_id, deleted_at). Com REPLICA IDENTITY DEFAULT o Realtime manda em `old` apenas a chave primária — e em produção `template_skill_links.relreplident = 'd'`: a migration que põe FULL existe no repo mas não foi aplicada. Com `old = { id }`, `shouldRefreshCurationFeed` devolve false no DELETE físico (origin indefinido ⇒ `manual` false) e devolve false no filtro 'unlinked' da restauração (nenhum lado com `deleted_at`). O teste afirma `true` nos dois.

**O que fica descoberto.** Curador remove fisicamente um vínculo, ou restaura um vínculo removido: em produção o feed/badge de 'Remoções' não é marcado e a tela fica desatualizada, enquanto a suíte garante o contrário. Pior: a mesma medição mostra que `template_skill_links` não está na publication `supabase_realtime`, então nenhum evento chega — os 600 cenários aleatórios do arquivo não dizem nada sobre o feed vivo.

**Evidência.** Teste: src/test/curation-realtime.test.ts:63-66 `const e: CurationRealtimeEvent = { eventType: 'DELETE', old: linha() }; expect(shouldRefreshCurationFeed(e, 'all')).toBe(true);` e :78-86 (restauração esperando `unlinked` true). Produção: src/hooks/useCurationRealtime.ts:52 `const manual = lados.some((lado) => lado.origin === 'manual'); if (!manual) return false;` e :58 `if (filtro === 'unlinked') return lados.some((lado) => Boolean(lado.deleted_at));`. Banco (leitura em 27/12/2026, projeto qdlnzopxrlsoljcrcmzv): `pg_class.relreplident = 'd'` para `template_skill_links` e a tabela não aparece em `pg_publication_tables` de `supabase_realtime`, embora supabase/migrations/20260727223419_1abc05f8-a86a-4917-9caf-0a4693fc5b74.sql:1 traga `ALTER TABLE public.template_skill_links REPLICA IDENTITY FULL;`.

**Correção.** Nos casos de DELETE e de restauração, usar o `old` que o Realtime realmente entrega com REPLICA IDENTITY DEFAULT (`{ id }`) e decidir o comportamento desejado: ou aplicar a migration de REPLICA IDENTITY FULL + ADD TABLE na publication e manter as asserções, ou mudar o predicado para tolerar `old` sem colunas. Hoje teste e banco discordam.

**Refutador.** Os fatos conferem. Teste src/test/curation-realtime.test.ts:63-66 (`{ eventType: 'DELETE', old: linha() }` → espera true) e :78-86 (restauração esperando `unlinked` true), com `linha()` em :17-19 devolvendo origin/template_id/skill_id/deleted_at completos. Predicado src/hooks/useCurationRealtime.ts:51-53 (`manual` → `if (!manual) return false`) e :58 (`if (filtro === 'unlinked') return lados.some((lado) => Boolean(lado.deleted_at))`): com `old = { id }` ambos devolvem false. Banco (leitura minha hoje, qdlnzopxrlsoljcrcmzv): `pg_class.relreplident` de template_skill_links = 'd' e `count(*) FROM pg_publication_tables WHERE pubname='supabase_realtime' AND tablename='template_skill_links'` = 0, embora supabase/migrations/20260727223419_1abc05f8-a86a-4917-9caf-0a4693fc5b74.sql:1 e :11 tragam REPLICA IDENTITY FULL + ADD TABLE. Duas razões para derrubar a gravidade de alto para baixo: (1) o teste é coerente com o esquema que o REPO declara (a migration existe); o defeito é a migration não aplicada, não o teste; (2) esse drift JÁ ESTÁ DOCUMENTADO em docs/auditoria-front-2026-12/07-MIGRATIONS.md:1148-1156, inclusive com refutador que o rebaixou de alto para medio ('o que se perde é só a atualização ao vivo'). Sobra do achado apenas o fato — real — de que os casos de DELETE e de restauração fabricam um `old` que hoje não chega.

### Teste que diz 'prender a montagem' dos widgets de orçamento não monta nada: só renderiza o widget isolado

`src/test/dashboard-widgets-orcamento.test.tsx:38`

**Defeito.** O cabeçalho do arquivo afirma que os três casos travam a MONTAGEM dos widgets (o defeito original era 'widget completo que nunca foi montado em lugar nenhum'), mas os três renderizam `<BudgetWidget />` e `<CostAnomalyWidget />` diretamente. Nenhuma asserção toca `DashboardPage`, que é onde eles são montados. Nenhum outro teste do repo cobre isso: `src/test/design-improvements.test.tsx` renderiza `DashboardPage` (linhas 302, 438, 712) mas só verifica saudação e estado vazio, e não há e2e de orçamento.

**O que fica descoberto.** Apagar as linhas 273-274 de src/pages/DashboardPage.tsx reproduz exatamente o bug que o arquivo nasceu para impedir: widgets invisíveis para o usuário, suíte 100% verde. Fica descoberta a presença de orçamento e anomalia de custo no dashboard.

**Evidência.** src/test/dashboard-widgets-orcamento.test.tsx:1-6 ('nunca foram montados em lugar nenhum ... Estes três testes prendem a montagem e o conteúdo') contra as linhas 41, 53 e 60 (`renderizar(<BudgetWidget />)` etc.). Outro lado: src/pages/DashboardPage.tsx:273-274 `<BudgetWidget />` / `<CostAnomalyWidget />` — única montagem no repo (grep em src/**/*.tsx fora de src/test).

**Correção.** Acrescentar um caso que renderiza `DashboardPage` (com os mesmos mocks de serviço) e afirma a presença dos dois widgets; ou, no mínimo, um guard estático de que `DashboardPage.tsx` importa e monta os dois.

**Refutador.** Conferi src/test/dashboard-widgets-orcamento.test.tsx:1-6 (cabeçalho: 'Estes três testes prendem a montagem e o conteúdo') contra as linhas 41, 53 e 60, que renderizam `<BudgetWidget />` / `<CostAnomalyWidget />` soltos; nenhuma asserção cita DashboardPage. Grep fora de src/test: só src/pages/DashboardPage.tsx:42-43 (imports) e :273-274 (montagem). Baixei de médio para baixo porque há cobertura indireta que o achado ignora: scripts/components-orphans.mjs:32-34 exclui arquivos de teste da lista de consumidores, então remover import+JSX torna os dois componentes órfãos de grau 1 e reprova src/test/architecture-components-orphans.test.ts (baseline). A mutação do achado (apagar só as linhas 273-274) de fato passa no Vitest, mas deixa import não usado — eslint.config.js:28 marca `@typescript-eslint/no-unused-vars` como `warn`, não erro, então o buraco existe, só é mais estreito do que o relatado.

### Bloco 'datahubService types' não testa produção: afirma os literais escritos no próprio teste

`src/test/datahub-service.test.ts:161`

**Defeito.** Os três casos constroem objetos literais e afirmam os valores que acabaram de escrever (`expect(report.overall_status).toBe('healthy')`, `expect(health.reachable).toBe(true)`) ou o comprimento de um array literal (`expect(statuses).toHaveLength(3)`). Nenhuma função do serviço é chamada.

**O que fica descoberto.** Acrescentar um quarto valor a `DatahubHealthReport['overall_status']`, ou mudar a forma que `getDatahubHealth` devolve de fato: os três casos passam igual — eles só verificam que o TypeScript compila o literal, o que `npx tsc --noEmit` já faz. Nada do relatório de saúde do DataHub (os projetos externos alcançáveis) fica coberto por eles.

**Evidência.** src/test/datahub-service.test.ts:169 `expect(report.overall_status).toBe('healthy');`, :182 `expect(health.reachable).toBe(true);`, :185-187 `const statuses: DatahubHealthReport['overall_status'][] = ['healthy','degraded','critical']; expect(statuses).toHaveLength(3);`.

**Correção.** Apagar o describe (o tipo já é verificado pelo typecheck) ou substituí-lo por um teste de `getDatahubHealth` com resposta de edge mockada, afirmando `reachable_count`/`overall_status` calculados.

**Refutador.** Conferi src/test/datahub-service.test.ts:160-188: os três casos montam objetos literais e afirmam o que acabaram de escrever — :169 `expect(report.overall_status).toBe('healthy')` sobre o literal de :163-168, :182 `expect(health.reachable).toBe(true)` sobre o de :174-181, e :185-187 `expect(statuses).toHaveLength(3)` sobre um array de 3 itens escrito na linha acima. Nenhuma função do serviço é chamada nesse describe. Confirmado; gravidade baixo também porque o describe anterior (:150-157) ao menos trava a superfície de exports, então o dano é tempo de CI e falsa impressão de cobertura do relatório de saúde, não um comportamento quebrado.

### Persistência do colapso de seção confere a chave, não o valor

`src/test/design-improvements.test.tsx:296`

**Defeito.** O caso `persists collapsed state to localStorage on toggle` clica no botão da seção "Geral" e afirma só `expect(stored).toHaveProperty('geral')`. O valor gravado (colapsado ou expandido) não é verificado, e o estado visível depois do clique também não.

**O que fica descoberto.** Um bug inverte o valor gravado (grava `{ geral: false }` quando a seção foi fechada, ou grava sempre o estado anterior). Ao recarregar, a seção reabre contra a vontade do usuário — e o teste continua verde porque a chave existe.

**Evidência.** src/test/design-improvements.test.tsx:293-297 — `fireEvent.click(geralBtn); const stored = JSON.parse(localStorage.getItem('nexus-sidebar-sections') || '{}'); expect(stored).toHaveProperty('geral');`. Outro lado: src/components/layout/AppSidebar.tsx:253 define `COLLAPSED_KEY = 'nexus-sidebar-sections'`, cujo valor é o mapa de seções colapsadas.

**Correção.** Afirmar `expect(stored.geral).toBe(true)` após o clique e `expect(geralBtn.getAttribute('aria-expanded')).toBe('false')`, mais um segundo clique voltando para `false`/`'true'`.

**Refutador.** Confirmado em src/test/design-improvements.test.tsx:291-297: `fireEvent.click(geralBtn); const stored = JSON.parse(localStorage.getItem('nexus-sidebar-sections') || '{}'); expect(stored).toHaveProperty('geral');` — nem o valor gravado nem o `aria-expanded` pós-clique são verificados (o caso anterior, :288, só afirma que o atributo é truthy). Outro lado: src/components/layout/AppSidebar.tsx:253 define `COLLAPSED_KEY = 'nexus-sidebar-sections'`. Inverter o valor gravado mantém o caso verde. Gravidade baixo mantida.

### Asserção tautológica esconde o item #12 (botão de busca mobile)

`src/test/design-improvements.test.tsx:336`

**Defeito.** O caso `#12 Mobile Search Icon / renders mobile search button with aria-label` termina em `expect(searchBtn || buttons.length > 0).toBeTruthy()`. Como o `AppLayout` sempre renderiza vários botões, o lado direito do `||` é sempre verdadeiro e o `searchBtn` encontrado (ou não) é irrelevante.

**O que fica descoberto.** O botão de busca mobile perde o `aria-label` (ou some do layout). O teste que leva o nome dele continua verde porque o header ainda tem outros botões; usuário de leitor de tela no celular fica sem a entrada de busca e o CI diz que o item #12 está verificado.

**Evidência.** src/test/design-improvements.test.tsx:329-339 — `const buttons = screen.getAllByRole('button'); const searchBtn = buttons.find((b) => b.getAttribute('aria-label')?.includes('busca') || b.textContent?.includes('Buscar')); expect(searchBtn || buttons.length > 0).toBeTruthy();`. O comentário em :327-328 ("Mobile search button may not render in jsdom") reconhece que a condição foi afrouxada até não afirmar nada.

**Correção.** Forçar o viewport mobile pelo mock já existente (`vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }))` em um describe próprio) e afirmar `expect(searchBtn).toBeTruthy()` sem o `||`; se o botão realmente não existir no jsdom, o caso deve ir para o E2E, não virar tautologia.

**Refutador.** Confirmado em src/test/design-improvements.test.tsx:329-338: `const buttons = screen.getAllByRole('button'); const searchBtn = buttons.find(...); expect(searchBtn || buttons.length > 0).toBeTruthy();`, com o comentário em :327-328 ("Mobile search button may not render in jsdom") admitindo o afrouxamento. O outro lado garante o lado direito do `||`: src/components/layout/AppLayout.tsx:203-205 renderiza `SidebarTrigger` com `aria-label="Alternar sidebar"`, além de :270 ("Menu do usuário"). Remover o `aria-label` de :224/:236 ("Abrir busca rápida") mantém o caso verde. Rebaixo de medio para baixo: `getAllByRole` lança se não houver botão nenhum, então o caso ainda prova que o header renderiza; e a classe (blocos simbólicos neste arquivo) já está registrada em docs/auditoria-estado-2026-08/10-testes-e-ci.md:64.

### Teste de tokens do Tailwind afirma sobre o próprio array literal, nunca sobre tailwind.config.ts

`src/test/design-improvements.test.tsx:769`

**Defeito.** O caso `#27 Design Token Migration / tailwind config includes all 13 nexus color tokens` monta um array de 13 strings dentro do próprio teste e afirma `expect(expectedTokens.length).toBe(13)`. O arquivo `tailwind.config.ts` nunca é importado nem lido. A asserção é sobre o literal do teste.

**O que fica descoberto.** Alguém remove `nexus.gold`, `nexus.teal` e `nexus.rose` de `tailwind.config.ts` num refactor de tema. Todas as classes `text-nexus-gold`, `bg-nexus-teal` etc. param de gerar CSS (elementos ficam sem cor), e este teste continua verde porque só conta os itens do array que ele mesmo escreveu.

**Evidência.** src/test/design-improvements.test.tsx:753-770 — `it('tailwind config includes all 13 nexus color tokens', () => { const expectedTokens = ['blue', ... 'rose']; expect(expectedTokens.length).toBe(13); });`. Outro lado: tailwind.config.ts:80-93 define de fato `nexus: { glow, cyan, emerald, amber, rose, blue, green, yellow, red, purple, orange, gold, teal }` — nada disso é consultado pelo teste.

**Correção.** Importar `tailwind.config.ts` (ou lê-lo com `readFileSync`) e afirmar `expect(Object.keys(config.theme.extend.colors.nexus)).toEqual(expect.arrayContaining(expectedTokens))`.

**Refutador.** Conferi src/test/design-improvements.test.tsx:753-770: o corpo monta `const expectedTokens = ['blue',...,'rose']` e a única asserção é `expect(expectedTokens.length).toBe(13)`. O outro lado confere: tailwind.config.ts:80-93 define `nexus: { glow, cyan, emerald, amber, rose, blue, green, yellow, red, purple, orange, gold, teal, surface-1..3 }` e o arquivo de teste não tem `readFileSync`, `import` de tailwind.config nem referência a `tailwind.config` (grep sem resultado). Mutação: apagar `gold`/`teal`/`rose` do config mantém o teste verde. Rebaixo de alto para baixo por duas razões: (a) o efeito é cosmético, não quebra de comportamento; (b) a CLASSE do defeito neste arquivo já está registrada em docs/auditoria-estado-2026-08/10-testes-e-ci.md:64 ("≥8 blocos simbólicos ou sem asserção real"), embora este bloco específico não seja nomeado lá.

### 'Sidebar Persistence' testa a API do localStorage, não a sidebar

`src/test/design-improvements.test.tsx:972`

**Defeito.** Os dois casos do describe `Cross-cutting: Sidebar Persistence` não renderizam nenhum componente: o primeiro escreve e lê o próprio `localStorage`, o segundo afirma `expect(result).toBeNull()` e `expect(result !== 'false').toBe(true)` — a segunda linha é consequência lógica da primeira, nunca pode falhar.

**O que fica descoberto.** A sidebar deixa de ler/gravar `nexus-sidebar-state` (ou passa a usar outra chave). O estado aberto/fechado deixa de sobreviver ao reload e os dois casos continuam verdes, porque só exercitam o `localStorage` do jsdom.

**Evidência.** src/test/design-improvements.test.tsx:961-974 — `it('stores sidebar open state in localStorage', () => { localStorage.setItem('nexus-sidebar-state', 'false'); expect(localStorage.getItem('nexus-sidebar-state')).toBe('false'); });` e `it('default is open (true) when no stored value', () => { const result = localStorage.getItem('nexus-sidebar-state'); expect(result).toBeNull(); expect(result !== 'false').toBe(true); });`. Nenhum `render(...)` nos dois casos; a chave real do colapso de seções está em src/components/layout/AppSidebar.tsx:253 (`const COLLAPSED_KEY = 'nexus-sidebar-sections'`).

**Correção.** Montar o `SidebarProvider`/`AppSidebar` com `nexus-sidebar-state` pré-gravado e afirmar o estado renderizado (atributo `data-state` ou largura), ou apagar o describe — hoje ele só prova que o jsdom implementa localStorage.

**Refutador.** Confirmado em src/test/design-improvements.test.tsx:961-974: o primeiro caso faz `localStorage.setItem('nexus-sidebar-state','false')` e lê de volta; o segundo afirma `expect(result).toBeNull()` e, em seguida, `expect(result !== 'false').toBe(true)` — consequência lógica da linha anterior, não pode falhar. Nenhum `render(...)` nos dois casos. A chave existe mesmo em produção (src/components/layout/AppLayout.tsx:77 `const SIDEBAR_KEY = 'nexus-sidebar-state'`), então o cenário é possível. Rebaixo de medio para baixo: o mesmo bloco está duplicado em src/test/sidebar-persistence.test.ts:11-27, e esse arquivo já aparece como bloco vazio em docs/auditoria-estado-2026-08/10-testes-e-ci.md:164.

### A volta de retryIngestion para 'parsing' só é "testada" por regex no texto do fonte

`src/test/document-ingestion-service.test.ts:124`

**Defeito.** O bloco 'transições de estado da ingestão não são silenciosas' não executa nada: lê o arquivo com `readFileSync` e procura `/if \(erro\w+\) throw erro/` até 260 caracteres depois de cada `status: 'parsing'`. O próprio teste de comportamento acima (linhas 114-121) admite em comentário que o erro observado vem da LEITURA, não da escrita.

**O que fica descoberto.** Mutação que mantém o texto e quebra o comportamento: trocar `.eq('id', id)` por outro identificador no UPDATE de retryIngestion. O regex continua casando, a suíte fica verde, e o retry marca a linha errada como 'parsing' — a ingestão do usuário segue travada em 'error' e outra volta a processar sozinha.

**Evidência.** src/test/document-ingestion-service.test.ts:132-139 `const ocorrencias = [...src.matchAll(/status: 'parsing'/g)]; ... expect(depois, 'gravação de status sem checagem de erro').toMatch(/if \(erro\w+\) throw erro/)` | outro lado: src/services/documentIngestionService.ts:297-301 `const { error: erroReiniciarEstado } = await supabaseExternal.from('document_ingestions').update({ status: 'parsing', progress_pct: 10, error_message: null }).eq('id', id); if (erroReiniciarEstado) throw erroReiniciarEstado;`

**Correção.** Testar o comportamento: `setTableResult('document_ingestions')` com `data` válido na leitura e erro só na escrita (sequência de resultados) e afirmar a rejeição + `expect(db.calls.eq).toHaveBeenCalledWith('id','i1')`.

**Refutador.** Confirmado. src/test/document-ingestion-service.test.ts:124-140 lê o fonte com `readFileSync` e só casa `/if \(erro\w+\) throw erro/` dentro de 260 caracteres depois de cada `status: 'parsing'` — nenhuma execução. O comentário :115-117 admite que o caso de comportamento acima observa o erro na LEITURA e remete a escrita 'ao teste de estado abaixo', que é justamente o regex. Produção conferida: src/services/documentIngestionService.ts:297-301 (`.update({ status:'parsing', ... }).eq('id', id)` + `if (erroReiniciarEstado) throw erroReiniciarEstado`). A mutação citada vale: trocar o `.eq('id', id)` mantém o texto que o regex procura. Fica descoberto o alvo do UPDATE do retry (qual linha volta para 'parsing').

### Asserção que não pode falhar: ciphertext base64 nunca conteria "Olá"

`src/test/e2ee-service.test.ts:51`

**Defeito.** `expect(bundle.cipher.data_b64).not.toContain("Olá")` está comentada como `O ciphertext não pode conter texto pleno`, mas `data_b64` é base64 — o alfabeto base64 não tem `Á`/`á` acentuado nem qualquer caractere não-ASCII, então a asserção é verdadeira por construção, cifrando ou não.

**O que fica descoberto.** Se `encryptBundle` degradasse para um `btoa(JSON.stringify(payload))` (sem AES-GCM), esta asserção específica continuaria passando — o conteúdo pleno estaria lá, apenas codificado. A invariante só não vaza hoje porque os outros casos do arquivo (IV/salt distintos, falha com passphrase errada) pegariam esse caso; a asserção que carrega o nome da propriedade não pega nada.

**Evidência.** src/test/e2ee-service.test.ts:50-51 `// O ciphertext não pode conter texto pleno` + `expect(bundle.cipher.data_b64).not.toContain("Olá")`, contra o payload de :24 `body_md: "# Olá\n\nAção, conexão e ✨ emojis."`.

**Correção.** Decodificar antes de afirmar: `expect(atob(bundle.cipher.data_b64)).not.toContain('Ol')` com a comparação feita sobre os bytes decodificados (ou comparar o base64 do plaintext com `data_b64`, afirmando que não é prefixo nem igual).

**Refutador.** Conferi eu mesmo. src/test/e2ee-service.test.ts:50-51 é `// O ciphertext não pode conter texto pleno` + `expect(bundle.cipher.data_b64).not.toContain("Olá")`, e o payload em :24 é `body_md: "# Olá\n\nAção, conexão e ✨ emojis."`. `data_b64` é base64 (alfabeto A-Za-z0-9+/=), que não contém 'á' acentuado, então a asserção é verdadeira por construção — passaria até com `btoa(JSON.stringify(payload))` no lugar do AES-GCM. É asserção que não pode falhar, categoria 2. Gravidade baixo mantida: os casos :57-62 (IV/salt distintos a cada cifragem) e :67+ (falha com passphrase errada) pegariam a degradação real, então a invariante não fica descoberta na prática — descoberto fica apenas 'o ciphertext não contém o texto pleno' como propriedade medida.

### Loop com `continue` deixa o expect inalcançável por construção no guard de update_field

`src/test/edge-datahub-body-schema.test.ts:36`

**Defeito.** `if (!trecho.includes('Invalid value: expected')) continue; expect(trecho).toContain('Invalid value: expected');` — a asserção repete a condição que acabou de filtrar o bloco, então o corpo do loop nunca pode falhar. A única verificação viva do caso é a contagem global `=== 2`, que não diz NADA sobre onde as duas ocorrências estão.

**O que fica descoberto.** Mover um dos dois guards (por exemplo, trocar o `else { return 400 }` do batch_update por um log com a mesma frase, ou duplicar a frase no handler de list_entities e remover o guard do update_field) mantém a contagem em 2 e o teste verde — e o PostgREST volta a receber objeto/array como valor de coluna no caminho que perdeu o guard. Fica descoberta a associação guard↔caminho de escrita.

**Evidência.** src/test/edge-datahub-body-schema.test.ts:37-42 `for (const bloco of fonte.split('let parsedValue').slice(1)) { const trecho = bloco.slice(0, 1200); if (!trecho.includes('Invalid value: expected')) continue; expect(trecho).toContain('Invalid value: expected'); }`. Outro lado (hoje correto, por isso o teste não acusa): supabase/functions/datahub-query/index.ts:829-832 e 912-915, um guard em cada um dos dois `let parsedValue` (linhas 820 e 903).

**Correção.** Tirar o `continue` e afirmar que TODO bloco iniciado por `let parsedValue` contém o guard, em vez de contar ocorrências.

**Refutador.** Conferi src/test/edge-datahub-body-schema.test.ts:37-42: `if (!trecho.includes('Invalid value: expected')) continue;` seguido de `expect(trecho).toContain('Invalid value: expected')` — o corpo do loop é código morto, remover o loop inteiro não muda nada. A asserção viva é a contagem da linha 43 (`=== 2`). Mantive confirmado porque 'expect que não pode falhar' é defeito verificável, mas em baixo: a contagem final ainda reprova a remoção simples de um dos dois guards (cai para 1); o cenário do achado precisa de mutação dupla (remover um guard e duplicar a frase noutro ponto), que é contrived.

### Exceção de rate limit para jobs de cron: o teste afirma uma coisa e verifica outra

`src/test/edge-rate-limit-guard.test.ts:57`

**Defeito.** O caso 'a exceção de cron é só a declarada, e ela realmente não tem freio por IP' só executa `expect(edges()).toContain(name)` — ou seja, confere que a pasta da edge existe. Não confere a ausência de `checkRateLimit`, que é a metade substantiva do nome, nem que a lista de exceções seja mínima. Além disso o cabeçalho (linha 15) declara UMA exceção (`crm-cadence-runner`) enquanto `CRON_JOBS` (linha 23) tem duas — `eventos-despachante` entrou sem registro.

**O que fica descoberto.** Alguém 'padroniza' os jobs agendados e acrescenta `checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.light)` em crm-cadence-runner ou eventos-despachante. O primeiro caso do arquivo pula essas duas edges (linha 50, `if (CRON_JOBS.has(name)) return false;`) e o segundo continua verde, então a suíte não acusa. Em produção o job passa a falhar em rajada quando o agendador dispara várias execuções do mesmo IP — exatamente o cenário que o comentário do arquivo diz querer evitar (cadências de CRM não enviadas, eventos não despachados).

**Evidência.** TESTE src/test/edge-rate-limit-guard.test.ts:57-61 `it('a exceção de cron é só a declarada, e ela realmente não tem freio por IP', () => { for (const name of CRON_JOBS) { expect(edges()).toContain(name); } });`; lista em :23 `const CRON_JOBS = new Set(['crm-cadence-runner', 'eventos-despachante']);` contra o comentário :15 'Exceção declarada: `crm-cadence-runner` é job agendado'. OUTRO LADO: `grep -n 'checkRateLimit|RATE_LIMITS' supabase/functions/eventos-despachante/index.ts` e `.../crm-cadence-runner/index.ts` → nenhuma linha (hoje de fato sem freio).

**Correção.** Trocar a asserção por uma que meça o invariante: para cada nome de CRON_JOBS, ler o index.ts e `expect(src).not.toMatch(/checkRateLimit(Shared)?\\s*\\(/)`. E alinhar o comentário do cabeçalho com as duas entradas da lista.

**Refutador.** CONFIRMADO na leitura. src/test/edge-rate-limit-guard.test.ts:57-61 — o caso cujo nome promete 'ela realmente não tem freio por IP' só roda `expect(edges()).toContain(name)`, que afirma apenas que a pasta da edge existe; e :50 (`if (CRON_JOBS.has(name)) return false;`) tira as duas do primeiro caso. Confirmei o outro lado: `grep -c 'checkRateLimit|RATE_LIMITS'` em supabase/functions/crm-cadence-runner/index.ts e .../eventos-despachante/index.ts → 0 em ambas. Rebaixo de 'medio' para 'baixo': o cenário de dano (job falhando em rajada ao ganhar freio por IP) não é demonstrável aqui — depende de como o agendador invoca — e a divergência comentário (1 exceção, :15) × lista (2, :23) é documentação, fora do escopo. Vale só pelo buraco de asserção; docs/auditoria-2026-12-14/detalhe/A3.md:93 registra a exceção de cron, não a asserção vazia. Produção descoberta: um job de cron ganhar limitador por IP (ou outra edge entrar na lista de exceção) não é acusado por nenhum dos casos.

### evaluations-service.test.ts não afirma comportamento nenhum e tem uma asserção que não pode falhar

`src/test/evaluations-service.test.ts:47`

**Defeito.** Os quatro casos verificam apenas `typeof x === 'function'`, que o módulo exporta ao menos 10 funções, e que os nomes das exportações têm comprimento > 0 — este último é tautológico (chave de `Object.entries` nunca é string vazia). O caso 'CLEARScore and EvalResult types exist in module' não checa tipo nenhum: reafirma `typeof mod.runEvaluation === 'function'`.

**O que fica descoberto.** Qualquer das 11 funções pode passar a devolver dado errado, consultar a tabela errada ou engolir erro, que o arquivo continua verde — ele só prova que o módulo carrega. O duplo de supabase (`from: vi.fn()`, que devolve `undefined`) comprova que nenhum caminho de dado é executado. O comportamento real (scoring e acesso a dados) só está coberto em `src/test/evaluations-scoring.test.ts`; este arquivo é peso morto que infla a contagem de testes verdes de um serviço de 468 linhas.

**Evidência.** src/test/evaluations-service.test.ts:47-53 `it('all exported functions are named', ... for (const [name] of fns) { expect(name.length).toBeGreaterThan(0); })` e :41-45 `it('CLEARScore and EvalResult types exist in module', ... expect(typeof mod.runEvaluation).toBe('function'))` · src/test/evaluations-scoring.test.ts:35,70,113 (`scoreDeterministic`, `scoreStatistical`, `evaluationsService — acesso a dados`) é onde há asserção de comportamento

**Correção.** Apagar o arquivo (a superfície pública já é garantida pelo typecheck e pelos imports de `evaluations-scoring.test.ts`) ou substituí-lo por casos com asserção de resultado.

**Refutador.** Confirmado literalmente. src/test/evaluations-service.test.ts:47-53 itera `Object.entries(mod)` e afirma `expect(name.length).toBeGreaterThan(0)` — chave de módulo nunca é string vazia, logo não pode falhar; :41-45 'CLEARScore and EvalResult types exist in module' só reafirma `typeof mod.runEvaluation === 'function'`; o duplo é `from: vi.fn()` (:8), que devolve undefined, então nenhum caminho de dado roda. Baixei de medio para baixo: o comportamento real está coberto em src/test/evaluations-scoring.test.ts (describes em :35 scoreDeterministic, :70 scoreStatistical, :113 'evaluationsService — acesso a dados'), então nada de produção fica descoberto por causa deste arquivo — o defeito é só a asserção tautológica e o nome que mente sobre checar tipos.

### gate de prontidão: o caso "classifica como production_ready" nunca afirma production_ready (toContain sobre o enum inteiro)

`src/test/gate-prontidao-publicacao.test.tsx:36`

**Defeito.** O único caso de score "completo" afirma `readiness.total > 0` e `['prototype','tested','staging','production_ready']` contém `readiness.maturity_level`. Essa lista é EXATAMENTE o conjunto dos quatro valores que `computeReadiness` pode produzir — a asserção não tem como falhar. O agente montado no teste nem sequer tem `test_cases`, `alerting_enabled` ou guardrails, então o nome do caso afirma uma classificação que o próprio dado não produz.

**O que fica descoberto.** Trocar os cortes de maturidade (80/60/40), zerar pesos de categoria ou quebrar a soma de `categories` deixa o gate classificando agente pronto como `prototype` (ou o contrário) e a suíte continua verde. Em produção isso é o botão de publicar liberando ou travando agente pelo critério errado — e `PRODUCTION_READY_THRESHOLD` é o mesmo número usado no gate.

**Evidência.** TESTE src/test/gate-prontidao-publicacao.test.tsx:25-39 `it('score completo classifica como production_ready', …) expect(readiness.total).toBeGreaterThan(0); expect(['prototype', 'tested', 'staging', 'production_ready']).toContain(readiness.maturity_level);`. PRODUÇÃO src/lib/agentReadinessScore.ts:272-275 `let maturity_level … = 'prototype'; if (pct >= 80) maturity_level = 'production_ready'; else if (pct >= 60) … 'staging'; else if (pct >= 40) … 'tested';` — os quatro, e só eles.

**Correção.** Montar um agente que realmente satura as categorias (incluindo `test_cases.length >= 3`, `logging_enabled`, `alerting_enabled`) e asserir `expect(readiness.maturity_level).toBe('production_ready')` e `readiness.total >= PRODUCTION_READY_THRESHOLD`; mais um caso logo abaixo do corte afirmando `staging` e `blockers` não vazio.

**Refutador.** A asserção vazia é real: src/test/gate-prontidao-publicacao.test.tsx:36-38 afirma `toContain` sobre os quatro valores e src/lib/agentReadinessScore.ts:272-275 produz exatamente esses quatro — não pode falhar. Mas o cenário está superdimensionado e eu o derrubo em duas partes: (a) o gate de publicação NÃO usa `maturity_level` — src/components/agent-builder/modules/DeployModule.tsx:153 usa `readiness.total < PRODUCTION_READY_THRESHOLD`, e o limiar está pinado em :22 (`toBe(80)`) e em :18 (agente vazio < limiar); `maturity_level` só pinta o selo em ReadinessModule.tsx:47-59; (b) 'zerar pesos de categoria' faria `total` cair/virar NaN e derrubaria :35 (`toBeGreaterThan(0)`). O que de fato fica descoberto é só a faixa de classificação (cortes 80/60/40) exibida no selo. Daí alto → baixo.

### Contrato do invoke verificado como `expect.any(Object)`: traceparent e body ficam sem teste

`src/test/llm-gateway-service.test.ts:47`

**Defeito.** Os quatro casos de wrapper afirmam `toHaveBeenCalledWith('<nome-da-edge>', expect.any(Object))`. O segundo argumento é o que carrega `body` e o header `traceparent` do W3C, e `expect.any(Object)` aceita qualquer coisa — inclusive `{}`. Nenhum caso afirma o formato do traceparent nem que o `model` escolhido pelo self-healing chega no body.

**O que fica descoberto.** O header `traceparent` deixa de ser enviado (ou sai malformado, com menos de 32 hex no traceId). As edges param de continuar o mesmo trace e a correlação de spans entre front e edge some do Langfuse/Supabase; os seis casos do arquivo continuam verdes.

**Evidência.** Teste: src/test/llm-gateway-service.test.ts:47 — `expect(mockInvoke).toHaveBeenCalledWith('llm-gateway', expect.any(Object));` (mesma forma em :53, :59, :65). Outro lado: src/services/llmGatewayService.ts:57-61 — `const traceparent = \`00-${traceId.padEnd(32,'0').slice(0,32)}-${spanId.padEnd(16,'0').slice(0,16)}-01\`; const { data, error } = await supabaseExternal.functions.invoke(functionName, { body: body as Record<string, unknown>, headers: { traceparent } });`.

**Correção.** Trocar por `expect.objectContaining({ body: expect.objectContaining({ model: 'test' }), headers: { traceparent: expect.stringMatching(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/) } })`.

**Refutador.** Confirmado: src/test/llm-gateway-service.test.ts:47 `expect(mockInvoke).toHaveBeenCalledWith('llm-gateway', expect.any(Object))`, repetido em :53, :59 e :65 — aceita `{}`. Outro lado: src/services/llmGatewayService.ts:56-60 constrói `const traceparent = \`00-${traceId.padEnd(32,'0').slice(0,32)}-${spanId.padEnd(16,'0').slice(0,16)}-01\``e passa`{ body, headers: { traceparent } }`ao`functions.invoke`. Nenhuma asserção sobre o formato nem sobre o `model` do self-healing. Gravidade baixo mantida.

### 'getMaskedSecrets calls RPC' não confere qual RPC foi chamada

`src/test/llm-gateway-service.test.ts:71`

**Defeito.** O caso que leva o nome "calls RPC" só afirma `expect(Array.isArray(result)).toBe(true)`. O mock de `rpc` é um `vi.fn()` que resolve `{ data: [], error: null }` para qualquer nome e qualquer parâmetro, então a asserção é sobre o mock, não sobre o serviço. O nome `get_masked_secrets` e o parâmetro `p_workspace_id` nunca são verificados.

**O que fica descoberto.** Alguém renomeia a RPC para `get_masked_secrets_v2` no banco e esquece do front, ou troca `p_workspace_id` por `workspace_id`. Em produção o PostgREST devolve `42883 function does not exist` e a tela de segredos fica vazia; o teste continua verde porque `[]` ainda é um array.

**Evidência.** Teste: src/test/llm-gateway-service.test.ts:68-72 — `const result = await getMaskedSecrets('ws-1'); expect(Array.isArray(result)).toBe(true);`, com o mock em :19 `rpc: vi.fn().mockResolvedValue({ data: [], error: null })`. Outro lado: src/services/llmGatewayService.ts:222-230 — `const { data, error } = await supabaseExternal.rpc('get_masked_secrets', { p_workspace_id: wsId }); ... return data ?? [];`.

**Correção.** Afirmar `expect(rpcMock).toHaveBeenCalledWith('get_masked_secrets', { p_workspace_id: 'ws-1' })` e acrescentar o caso de erro (`error` preenchido → `rejects`), que hoje também não existe.

**Refutador.** Confirmado literalmente: src/test/llm-gateway-service.test.ts:68-72 só tem `expect(Array.isArray(result)).toBe(true)`, e o mock em :19 é `rpc: vi.fn().mockResolvedValue({ data: [], error: null })` — resolve para qualquer nome e qualquer parâmetro, logo a asserção é sobre o mock. Outro lado: src/services/llmGatewayService.ts:222-224 `supabaseExternal.rpc('get_masked_secrets', { p_workspace_id: wsId })`, com `throw error` em :226-228 (caminho de erro também não testado). Rebaixo de medio para baixo: o nome do caso promete mais do que entrega, mas o efeito é só ausência de detecção de rename — não há comportamento quebrado hoje.

### Teste de retry dorme 3s de relógio real em vez de usar timers falsos

`src/test/llm-gateway-service.test.ts:79`

**Defeito.** `invokeLLMGateway` faz backoff com `setTimeout` real (1000 ms + 2000 ms entre as três tentativas). O caso `throws on invoke error` não usa `vi.useFakeTimers()` e compensa com `timeout: 20000` — o teste gasta ~3 s de parede e fica refém do relógio e da carga da máquina de CI.

**O que fica descoberto.** Se o backoff crescer (ex.: `Math.pow(3, attempt) * 1000`), o caso passa a estourar os 20 s e falha por timeout, sem que nada do comportamento testado tenha mudado — falha vermelha sem relação com o defeito. E hoje cada execução da suíte paga 3 s parados.

**Evidência.** Teste: src/test/llm-gateway-service.test.ts:74-81 — `await expect(invokeLLMGateway({ model: 'x', messages: [] })).rejects.toBeTruthy(); ... }, 20000);` sem `vi.useFakeTimers()`. Outro lado: src/services/llmGatewayService.ts:135-141 — `const backoff = Math.pow(2, attempt) * 500; ... await new Promise((r) => setTimeout(r, backoff));` dentro do laço de `retryLimit = 2`.

**Correção.** Usar `vi.useFakeTimers()` com `vi.runAllTimersAsync()` (ou avançar o relógio) e remover o timeout de 20 s; de quebra, afirmar que houve 3 chamadas a `invoke`, uma por modelo de fallback — hoje o número de tentativas não é verificado.

**Refutador.** Confirmado nos dois lados, incluindo a aritmética. src/test/llm-gateway-service.test.ts:74-81: `await expect(invokeLLMGateway(...)).rejects.toBeTruthy()` com `}, 20000);` e sem `vi.useFakeTimers()` em nenhum ponto do arquivo. Outro lado: src/services/llmGatewayService.ts:101 `const retryLimit = 2`, :135-141 `const backoff = Math.pow(2, attempt) * 500; ... await new Promise((r) => setTimeout(r, backoff))` com `attempt` já incrementado em :133 — logo 1000 ms + 2000 ms = ~3 s de relógio real por execução, como o achado diz. Gravidade baixo mantida.

### "respeita cap visual de 25 nós" passa mesmo se o grafo mostrar 1 de 100 links

`src/test/local-graph-view.test.tsx:70`

**Defeito.** Com 100 backlinks a asserção é `expect(circles.length).toBeLessThanOrEqual(26)` — satisfeita por qualquer valor, inclusive 2. O outro caso que conta círculos usa 1 backlink só, então não estabelece piso para o caso de muitos links.

**O que fica descoberto.** Reduzir `filtered.slice(0, 25)` para `slice(0, 1)` (ou um filtro que derrube quase tudo) deixa os 5 casos verdes enquanto o grafo local esconde 99 dos 100 vínculos da nota — a tela cujo propósito é mostrar vínculos passa a mentir.

**Evidência.** src/test/local-graph-view.test.tsx:70-84 `const circles = container.querySelectorAll("circle"); expect(circles.length).toBeLessThanOrEqual(26);` | outro lado: src/components/super-cerebro/notebook/LocalGraphView.tsx:83 `return filtered.slice(0, 25);`

**Correção.** Afirmar o valor exato: `expect(circles.length).toBe(26)` (25 periféricos + central).

**Refutador.** Confirmado, com a correção proposta errada. src/test/local-graph-view.test.tsx:70-84 usa 100 backlinks e afirma `expect(circles.length).toBeLessThanOrEqual(26)` — satisfeito por 2. O outro caso que conta círculos (:58-68) usa 1 backlink e `circle.cursor-pointer`, então também sobrevive a `slice(0,1)`. Produção: src/components/super-cerebro/notebook/LocalGraphView.tsx:83 `return filtered.slice(0, 25)`. Correção ao achado: o número exato não é 26 — `allNodes` já inclui o nó 'self' (:51-53), `peripherals = nodes.slice(1)` (:170) dá 24 círculos periféricos mais o central de :238, total 25; a asserção sugerida `toBe(26)` falharia. Fica descoberto quantos vínculos a tela realmente mostra.

### Teste do marketplace prova o split no arquivo de migration, não na função que roda em produção

`src/test/marketplace-cobranca-simulada.test.ts:89`

**Defeito.** O caso 'a RPC continua gravando o split no servidor (preço não vem do cliente)' lê o texto de uma migration específica e fixa (`20261126230000_recuperar_funcoes_e_triggers.sql`) para afirmar `SECURITY DEFINER` e `v_meta.price_cents`. Neste repositório migration registrada ≠ aplicada (AGENTS.md / ESTADO-ATUAL.md §3), e nada no teste amarra o arquivo à função viva.

**O que fica descoberto.** Um `CREATE OR REPLACE FUNCTION public.purchase_skill` aplicado direto em produção (ou numa migration nova) que passasse a aceitar o preço por parâmetro deixaria o comprador escolher quanto paga — e o teste continuaria verde, porque o arquivo de 26/11 não muda. Hoje a produção está de acordo (verificado), então o risco é de regressão futura, não defeito ativo.

**Evidência.** teste src/test/marketplace-cobranca-simulada.test.ts:90-103 `const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql'), 'utf8'); ... expect(corpo).toContain('SECURITY DEFINER'); expect(corpo).toContain('v_meta.price_cents');` · banco qdlnzopxrlsoljcrcmzv (leitura em 27/12/2026): `purchase_skill(p_skill_id uuid)`, `prosecdef = true`, corpo contém `v_meta.price_cents` — confere hoje; só duas migrations mencionam `purchase_skill`, sendo essa a mais recente

**Correção.** Mover a verificação para `tests/rls/` ou um guard que consulte `pg_get_functiondef('public.purchase_skill'::regproc)` no banco alvo, em vez de ler o texto de uma migration.

**Refutador.** Confirmado. src/test/marketplace-cobranca-simulada.test.ts:35-50 lê o texto de supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql e afirma `SECURITY DEFINER`, `'mock'` e `v_meta.price_cents` sobre o ARQUIVO. Medi a função viva em qdlnzopxrlsoljcrcmzv (leitura): `purchase_skill(p_skill_id uuid)`, `prosecdef = true`, `pg_get_functiondef` contém `v_meta.price_cents` — confere hoje, e só duas migrations citam `purchase_skill` (20260417003407 e a de 26/11). Sem defeito ativo: é guard que não vigia o objeto certo (regressão futura por CREATE OR REPLACE direto não seria pega), coerente com a regra de AGENTS.md de que migration registrada ≠ aplicada.

### Teste de `_skipExecution` passa por ReferenceError (TDZ), não pela flag

`src/test/middleware-pipeline.test.ts:232`

**Defeito.** O middleware do caso lê `ctx.request._skipExecution = true`, mas `ctx` é o `const ctx = await pipeline.execute(...)` declarado 6 linhas abaixo (linha 238). O middleware roda durante o `await` da linha 238, antes de o binding ser inicializado → `ReferenceError: Cannot access 'ctx' before initialization`. O erro é engolido por `execute()` (middlewarePipelineService.ts:116-120), o executor nunca é chamado e `ctx.response` fica `undefined` — exatamente o que o teste afirma. A flag `_skipExecution` nunca chega a ser escrita no contexto real.

**O que fica descoberto.** Removi mentalmente a checagem `ctx.request._skipExecution` do chain interno (middlewarePipelineService.ts:129): o teste continua verde, porque o executor já não era chamado por causa do ReferenceError. Efeito em produção: o atalho que permite a um middleware abortar a chamada ao LLM (usado para kill-switch/guardrail antes de gastar token) não tem cobertura nenhuma. Verificado empiricamente: réplica exata do caso devolveu `executor chamado: 0`, `ctx.error = "Cannot access 'ctx2' before initialization"`, `_skipExecution real: undefined`.

**Evidência.** TESTE src/test/middleware-pipeline.test.ts:231-238 — `fn: async (_ctx, next) => { ctx.request._skipExecution = true; return next(); },` ... `const ctx = await pipeline.execute(makeRequest(), executor);` (note o `ctx` em vez de `_ctx`). O caso análogo correto está na linha 361 do mesmo arquivo: `_ctx.request._skipExecution = true;`. PRODUÇÃO src/services/middlewarePipelineService.ts:129 — `if (ctx.aborted || ctx.request._skipExecution) return ctx;`.

**Correção.** Trocar `ctx.request._skipExecution` por `_ctx.request._skipExecution` na linha 232 e acrescentar `expect(ctx.error).toBeUndefined()` para que o caso não volte a passar por exceção.

**Refutador.** O TDZ é real e eu reproduzi; a conclusão 'não tem cobertura nenhuma' é falsa. src/test/middleware-pipeline.test.ts:232 usa `ctx.request._skipExecution` com `ctx` só declarado na linha 238 (parâmetro é `_ctx`). Réplica exata rodada contra o service real: executor chamado 0 vezes, ctx.error = "Cannot access 'ctx' before initialization", `_skipExecution` real = undefined, response = undefined — o teste passa pela exceção, não pela flag. Mas o mesmo arquivo cobre o atalho corretamente em 355-368: `_ctx.request._skipExecution = true` + `expect(onCount).not.toHaveBeenCalled()`, que só vale se o executor foi pulado (sem skip, ctx.response fica definido e o token-counter chamaria onCount, middlewarePipelineService.ts:129 e 335+). Removida a checagem da linha 129, esse caso quebra. Somado a isso, o 'kill-switch/guardrail antes de gastar token' não existe neste caminho: ninguém em produção chama o pipeline (ADR-009, docs/adr/009-middleware-pipeline-desligado.md; guard em src/test/middleware-pipeline-desligado.test.ts:30-34) e o kill switch real está no `llm-gateway`, como o cabeçalho do service diz (linhas 19-21).

### Os 6 testes de redação de PII não têm asserção efetiva — execute() engole o AssertionError

`src/test/middleware-pipeline.test.ts:372`

**Defeito.** Em `describe('createPiiRedactionMiddleware')` (linhas 372-469) as únicas asserções de cada caso estão DENTRO do callback do executor (`const executor = vi.fn(async (req) => { expect(req.messages[0].content).toContain('[CPF_REDACTED]'); ... })`). `MiddlewarePipeline.execute` chama o executor dentro de um try/catch que converte qualquer exceção em `ctx.error` e retorna normalmente (middlewarePipelineService.ts:113-121). O AssertionError do vitest nunca chega ao runner. Quatro dos seis casos ('redacts CNPJ' 390, 'redacts email' 405, 'redacts phone' 421, 'redacts card' 436, 'redacts multiple' 451) não têm nenhuma asserção de nível superior; os dois restantes ('redacts CPF' 373) só têm `expect(executor).toHaveBeenCalled()` — e o espião registra a chamada ANTES de o corpo lançar, então essa asserção é verdadeira mesmo com a redação quebrada. Nenhum caso usa `expect.assertions(n)`.

**O que fica descoberto.** Apaguei mentalmente o corpo de `redact()` em middlewarePipelineService.ts:377-383 (passa a devolver o texto cru): os 6 casos continuam verdes. Efeito em produção: CPF, CNPJ, e-mail, telefone e cartão seguem em texto claro no prompt enviado ao provedor externo de LLM, e o único teste que deveria travar isso é cego. Verificado empiricamente nesta sessão: com um executor que lança, `execute()` devolveu `ctx.error = 'ASSERTION-FAILED-SIMULADA'` sem relançar.

**Evidência.** TESTE src/test/middleware-pipeline.test.ts:394-403 — `const executor = vi.fn(async (req: LLMRequest) => { expect(req.messages[0].content).toContain('[CNPJ_REDACTED]'); return makeResponse(); }); await pipeline.execute(makeRequest({...}), executor);` (nenhum expect depois). PRODUÇÃO src/services/middlewarePipelineService.ts:113-120 — `try { const result = await chain(ctx); return result; } catch (error) { ctx.error = error instanceof Error ? error : new Error(String(error)); ctx.aborted = true; return ctx; }`. Executor é chamado em src/services/middlewarePipelineService.ts:138 (`ctx.response = await executor(ctx.request);`), dentro desse try.

**Correção.** Tirar as asserções de dentro do executor: capturar o request recebido (`const visto = vi.fn(async (req) => { capturado = req; return makeResponse(); })`) e afirmar sobre `capturado` depois do `await pipeline.execute(...)`. Como rede de segurança geral, somar `expect(ctx.error).toBeUndefined()` em todo caso que use `execute`.

**Refutador.** Mecânica confirmada, impacto derrubado. Conferi o teste: src/test/middleware-pipeline.test.ts:394-403, 409-418, 425-433, 440-448, 455-460 — nenhum expect depois do `await pipeline.execute(...)`; só 'redacts CPF' tem `expect(executor).toHaveBeenCalled()` (linha 387). (O achado diz "os dois restantes" e nomeia um só — é um caso, não dois.) E src/services/middlewarePipelineService.ts:113-120 converte qualquer throw em ctx.error. Rodei os dois contra o código real (config em /tmp/claude-0/s/166833499375/scratchpad/ref/vitest.ref.config.mjs): executor que lança → ctx.error = 'ASSERTION-FAILED-SIMULADA', aborted=true, sem relançar; e executor.mock.calls.length = 1 mesmo lançando, logo toHaveBeenCalled() é verdadeiro com a redação quebrada. O que derrubo é o cenário: 'CPF em texto claro no prompt enviado ao provedor externo' é impossível — nada em produção chama o pipeline. `grep -rn "createDefaultPipeline\|MiddlewarePipeline" src` fora do service e dos testes devolve só src/components/monitoring/MiddlewarePipelinePanel.tsx (catálogo com selo 'simulado' e o texto 'não aplicada ao tráfego', linhas 44-51) e MonitoringPage.tsx:736. Já está documentado: docs/adr/009-middleware-pipeline-desligado.md (04/12/2026, 'nenhuma requisição do produto passa por ele'), o cabeçalho do próprio service (middlewarePipelineService.ts:18-29) e o guard src/test/middleware-pipeline-desligado.test.ts:30-34. Defeito de teste real; comportamento de produção descoberto: nenhum.

### 'respects preferred provider' passa mesmo se a lógica de provider preferido for apagada

`src/test/model-router-service.test.ts:39`

**Defeito.** O caso afirma `expect(result.recommended_model).toContain('claude')` depois de pedir `routeQuery('test', 'claude')`. Acontece que os três modelos da tabela `MODEL_TIERS` contêm 'claude' no nome, então a asserção é satisfeita por qualquer rota — inclusive pela rota padrão que ignora o provider.

**O que fica descoberto.** Apague o bloco `if (preferredProvider) { ... }` de `routeLocally` (modelRouterService.ts:100-119) e o teste continua verde. Em produção, um workspace que escolheu um provider específico passa a receber o modelo do tier padrão, com preço e latência diferentes do contratado, sem nenhum teste vermelho.

**Evidência.** src/test/model-router-service.test.ts:36-40 — `const result = await routeQuery('test', 'claude'); expect(result.recommended_model).toContain('claude');`. Outro lado: src/services/modelRouterService.ts:41-43 — `{ model: 'claude-haiku-4-5-20251001' ... }, { model: 'claude-sonnet-4-6' ... }, { model: 'claude-opus-4-6' ... }` — todos contêm 'claude'; e :100-108 é o ramo que o teste deveria exercitar.

**Correção.** Afirmar contra um provider que distingue os ramos: pedir um provider ausente da tabela (ex.: `'gpt'`) e verificar que cai no padrão, e pedir `'opus'`/`'haiku'` verificando o `tier` exato devolvido, em vez de um substring comum aos três modelos.

**Refutador.** A tautologia é real: src/test/model-router-service.test.ts:36-40 pede `routeQuery('test','claude')` e afirma `expect(result.recommended_model).toContain('claude')`; src/services/modelRouterService.ts:39-43 tem os três tiers `claude-haiku-4-5-20251001`, `claude-sonnet-4-6`, `claude-opus-4-6` — a asserção não pode falhar. MAS o cenário de negócio do achado é FALSO e eu o corrijo: apagar o bloco `if (preferredProvider)` (modelRouterService.ts:105-119) não muda nada em produção, porque esse bloco é no-op por construção — `preferred` é o primeiro tier cujo `model.includes(preferredProvider)` e `score <= maxComplexity`, e como todos os modelos contêm 'claude', para provider='claude' `preferred` é sempre idêntico a `selected` (:102-103); para qualquer outro provider `preferred` é `undefined` e já cai no padrão. Logo não existe "workspace recebe modelo do tier padrão com preço diferente do contratado": o heurístico local só tem modelos Claude. Rebaixo de alto para baixo: o verde falso existe, o dano de produção não.

### modelo-canonico: o 'catálogo do seletor' é uma cópia manual de 5 dos 9 modelos reais

`src/test/modelo-canonico.test.ts:6`

**Defeito.** `catalogoDoSeletor` (linhas 6-12) é um array literal com 5 ids, escrito à mão no próprio teste. O seletor real é o `MODELS` de src/components/agent-builder/modules/BrainModule.tsx:38, que tem 9 opções e NÃO é exportado — por isso o teste não lê o outro lado do contrato. Os casos 'todo template de agente nasce com modelo que o seletor reconhece' (29-34) e 'o valor gravado pelo seletor e valido para a UI' (36-42) afirmam, portanto, contra a cópia, não contra o seletor.

**O que fica descoberto.** Removi mentalmente `gemini-2.5-pro` de BrainModule.tsx:72 (ou renomeei `claude-haiku-4.5`): o teste continua verde, porque ele compara com a lista local. Um template cujo `config.model` canônico deixou de existir no seletor faz o BrainModule abrir sem modelo selecionado, e a CI não acusa. No sentido inverso, o teste dá falso vermelho: um template que use `llama-4` — opção legítima do seletor (BrainModule.tsx:80) — reprova por não estar nos 5 ids copiados.

**Evidência.** TESTE src/test/modelo-canonico.test.ts:6-12 — `const catalogoDoSeletor: string[] = ['claude-opus-4.6','claude-sonnet-4.6','claude-haiku-4.5','gpt-4o','gemini-2.5-pro'];` e :30-33 — `const fora = AGENT_TEMPLATES.map((t) => t.config.model).filter((m) => !catalogoDoSeletor.includes(modeloCanonico(m))); expect(fora).toEqual([]);`. PRODUÇÃO src/components/agent-builder/modules/BrainModule.tsx:38 — `const MODELS = [` (sem `export`), com os ids das linhas 40, 48, 56, 64, 72, 80, 88, 96 e 104 (`llama-4`, `huggingface/Qwen/Qwen3-30B-A3B`, `huggingface/mistralai/Mistral-Small-24B-Instruct-2501`, `huggingface/meta-llama/Llama-4-Scout-17B-16E-Instruct` ficaram de fora da cópia).

**Correção.** Exportar `MODELS` (ou extrair os ids para um módulo de configuração) e derivar o catálogo do teste dele: `const catalogoDoSeletor = MODELS.map((m) => m.id);`. Assim a divergência template↔seletor passa a ser detectada de verdade.

**Refutador.** Confirmado nos dois lados. src/test/modelo-canonico.test.ts:6-12 é literal local com 5 ids; o seletor real é `const MODELS = [` em src/components/agent-builder/modules/BrainModule.tsx:38, sem `export` (usado só internamente nas linhas 153, 169 e 252), com 9 ids — os quatro de fora da cópia são 'llama-4' (80), 'huggingface/Qwen/Qwen3-30B-A3B' (88), 'huggingface/mistralai/Mistral-Small-24B-Instruct-2501' (96) e 'huggingface/meta-llama/Llama-4-Scout-17B-16E-Instruct' (104). Conferi o tipo: src/types/agentTypes.ts:7 admite exatamente esses 9 + 'custom', então um template com `config.model: 'llama-4'` é legítimo e typecheck passa, mas reprovaria no caso da linha 29-34 — falso vermelho real. E remover um modelo de BrainModule não quebra nem o teste nem `tsc` (MODELS não é derivado de LLMModel) — falso verde real. Baixei para baixo porque nenhum dos dois cenários existe hoje: todo `config.model` dos AGENT_TEMPLATES está nos 5 ids, e a divergência exige edição manual do BrainModule. Paridade de catálogo parecida já é cobrada, para o wizard, em src/test/catalogo-modelos.test.ts:24-30 (ali o MODELS é exportado de wizardConstants) — o BrainModule é o que ficou sem.

### monitoring-service.test.ts é cobertura simbólica inteira: só `typeof === 'function'` e tautologias

`src/test/monitoring-service.test.ts:52`

**Defeito.** Os 4 casos do arquivo não executam nenhuma função do serviço. 'all exported functions are named' afirma `name.length > 0` sobre chaves do objeto de módulo (sempre verdade); 'exports at least 9 functions' repete o caso anterior; 'TraceEvent type is exported' afirma `typeof mod.getRecentTraceEvents === 'function'`, que não tem relação com o título. Além disso o mock de `fromTable` encerra a cadeia em `maybeSingle: { data: null }` — sem a chave `error`, nenhum caminho de erro do serviço é testável com esse mock.

**O que fica descoberto.** Reescrever o corpo de `getDashboardMetrics`/`getAlerts`/`getAgentTraces` para devolver zeros, trocar a tabela consultada ou inverter o filtro de severidade: a suíte passa igual. Comportamento de produção descoberto: todas as métricas e alertas da tela de observabilidade, inclusive o caminho em que a consulta falha.

**Evidência.** src/test/monitoring-service.test.ts:52-58 `it('all exported functions are named', … for (const [name] of fns) { expect(name.length).toBeGreaterThan(0); })`; :60-63 `it('TraceEvent type is exported', … expect(typeof mod.getRecentTraceEvents).toBe('function'))`; mock em :14-24 com `maybeSingle: vi.fn().mockResolvedValue({ data: null })` (sem `error`).

**Correção.** Migrar para `getSharedSupabaseMock` (como `src/test/agents-service.test.ts:12` e `src/test/whatsapp-webhook.test.ts:12` já fazem) e afirmar tabela, filtro, ordenação e propagação de erro de pelo menos `getDashboardMetrics` e `getAlerts`.

**Refutador.** Conferi as linhas: :52-58 `for (const [name] of fns) expect(name.length).toBeGreaterThan(0)` é tautologia (chave de objeto nunca é string vazia); :60-63 'TraceEvent type is exported' afirma `typeof mod.getRecentTraceEvents === 'function'`, sem relação com o título e duplicando :41; :46-50 só conta funções. Nenhuma função do serviço é executada em nenhum dos 4 casos, e o mock de :14-24 encerra em `maybeSingle: mockResolvedValue({ data: null })` sem a chave `error`, confirmado na leitura. Correção que reduz a gravidade de medio para baixo: "inteira" é exagero — o primeiro caso (:31-42) checa nome a nome 9 exports e REPROVA se algum sumir ou for renomeado, que é contrato real, ainda que fraco. O que está provado é cobertura zero de comportamento (métricas, filtros e caminho de erro), não um arquivo 100% vazio.

### Caso "placeholders válidos" dos presets de notificação é tautológico: não pode reprovar

`src/test/notification-engine.test.ts:105`

**Defeito.** O caso extrai os placeholders com `preset.body.match(/\{\{(\w+)\}\}/g)` e depois assere que cada resultado casa com `/^\{\{\w+\}\}$/`. Todo elemento do array é, por construção, uma string que já casou com o mesmo padrão — a asserção é verdadeira para qualquer entrada, inclusive um preset com `body` vazio ou todo malformado. O comentário diz "All {{var}} should be resolvable", mas resolubilidade nunca é verificada: só o `agent_error` (linha 138) tem `not.toContain('{{')`.

**O que fica descoberto.** Mutação: escreva em qualquer preset um placeholder que o motor não resolve — `{{ client_name }}` (com espaços), `{{client-name}}` (hífen) ou `{{client_name}` (chave faltando). O `match` não captura nenhum deles, `vars` fica vazio, o laço não roda e o caso passa. Produção descoberta: `renderTemplate` (src/services/notificationEngineService.ts:42) só substitui `/\{\{(\w+(?:\.\w+)*)\}\}/g`, então o texto literal `{{ client_name }}` é enviado ao cliente no corpo do e-mail/WhatsApp da notificação.

**Evidência.** src/test/notification-engine.test.ts:102-110 `const vars = preset.body.match(/\{\{(\w+)\}\}/g) ?? []; for (const v of vars) { expect(v).toMatch(/^\{\{\w+\}\}$/); }`. Outro lado: src/services/notificationEngineService.ts:42 `return template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (_match, path: string) => {` e :49 `return \`{{${path}}}\`;` (devolve o placeholder cru quando a variável não existe).

**Correção.** Substituir pelo teste que realmente mede o efeito: para cada preset, renderizar com todas as variáveis esperadas e exigir `expect(rendered).not.toContain('{{')` — e varrer `body` com `/\{\{[^}]*\}\}/g` (padrão permissivo) para flagrar sintaxe que o motor não resolve.

**Refutador.** Confirmado na linha: src/test/notification-engine.test.ts:102-106 extrai com `preset.body.match(/\{\{(\w+)\}\}/g) ?? []` e assere `expect(v).toMatch(/^\{\{\w+\}\}$/)` sobre o próprio resultado do match — verdadeiro para qualquer entrada, inclusive `vars` vazio. Outro lado conferido: src/services/notificationEngineService.ts:42 `template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, ...)` e :49 `return \`{{${path}}}\``devolve o placeholder cru. Só src/test/notification-engine.test.ts:138 tem`not.toContain('{{')`, e apenas para `agent_error`. Derrubo a gravidade para baixo: varri src/services/presets/notificationPresets.ts:8-51 e todos os 16 placeholders atuais são `\w+` bem formados — não há defeito hoje; o caso só deixa de pegar um erro futuro de redação, e dois presets já têm render real (:112-121, :124-139).

### Teste trava a ordem dos imports do lucide em vez do comportamento

`src/test/portas-de-entrada-slack-e-busca.test.tsx:65`

**Defeito.** `expect(fonte).toMatch(/ServerCog,\s*Search,/)` afirma que `Search` vem logo depois de `ServerCog` na lista de imports. O risco real citado no comentário (o identificador `Search` resolver para o global do DOM) não é verificado em execução.

**O que fica descoberto.** Qualquer reordenação da lista de imports (manual, eslint ou prettier) derruba o CI sem defeito algum; e se alguém remover o import mantendo a ordem do texto em outro ponto do arquivo, o regex pode continuar casando. Nenhuma das duas situações tem a ver com o comando "Busca avançada" funcionar.

**Evidência.** src/test/portas-de-entrada-slack-e-busca.test.tsx:57-66 (`readFileSync` de CommandPalette.tsx + `toMatch(/ServerCog,\s*Search,/)` e `match(/name: 'Busca avançada'[^}]*href: '\/search'/)`) — nenhum render, ao contrário do primeiro caso do mesmo arquivo, que renderiza SettingsPage e navega de verdade

**Correção.** Renderizar o CommandPalette, procurar o item "Busca avançada" e afirmar que selecioná-lo navega para /search — como o caso do Slack já faz com a sonda de rota.

**Refutador.** Confirmado. src/test/portas-de-entrada-slack-e-busca.test.tsx:57-66 não renderiza nada: lê CommandPalette.tsx com `readFileSync` e afirma `toMatch(/ServerCog,\s*Search,/)` — isto é, que `Search` vem logo depois de `ServerCog` na lista de imports. Qualquer reordenação dos imports derruba o CI sem defeito, e o risco escrito no próprio comentário (:64, `Search` resolver para o global do DOM) nunca é exercitado. O contraste está no mesmo arquivo: o primeiro caso (:31-55) renderiza SettingsPage, clica e verifica a rota com a sonda, provando o comportamento. Fica descoberto o comando 'Busca avançada' navegar para /search.

### provedor-ia-deepseek.test.ts: a asserção de "chave da plataforma na OpenRouter" verifica um literal que o repositorio nao usa

`src/test/provedor-ia-deepseek.test.ts:81`

**Defeito.** O caso so afirma `expect(gateway).not.toContain("Deno.env.get('OPENROUTER_API_KEY')")`. A convencao do proprio repositorio e ler a env por constante (`OPENROUTER_API_KEY_ENV`, em `_shared/ai-provider.ts:35`), e aspas duplas/backtick tambem escapam do `toContain`. A asserção e vacua: nao ha, nem haveria, essa forma exata no gateway.

**O que fica descoberto.** Alguem adiciona `const orKey = Deno.env.get(OPENROUTER_API_KEY_ENV)` (ou com aspas duplas) no llm-gateway como fallback quando o workspace nao tem chave propria: o teste passa. Efeito de negocio: requisicoes de workspace passam a queimar credito da plataforma na OpenRouter — exatamente o controle de custo que o arquivo existe para travar. Hoje o gateway busca a chave do workspace (`providerKey(supabase, workspaceId, 'openrouter_api_key')`, llm-gateway/index.ts:660), entao nao ha defeito atual, so ausencia de guarda.

**Evidência.** src/test/provedor-ia-deepseek.test.ts:79-82 `it('o gateway não usa a chave da plataforma na OpenRouter', () => { const gateway = readFileSync(join(FUNCTIONS, 'llm-gateway/index.ts'), 'utf8'); expect(gateway).not.toContain("Deno.env.get('OPENROUTER_API_KEY')"); });` | supabase/functions/_shared/ai-provider.ts:35 `export const OPENROUTER_API_KEY_ENV = 'OPENROUTER_API_KEY';` | supabase/functions/llm-gateway/index.ts:660 `const orKey = await providerKey(supabase, workspaceId, 'openrouter_api_key');` — a busca e por chave do workspace, nao por env.

**Correção.** Trocar por uma asserção sobre a forma real: `expect(gateway).not.toMatch(/Deno\.env\.get\(\s*(['\"`]OPENROUTER_API_KEY['\"`]|OPENROUTER_API_KEY_ENV)\s*\)/)`, e estender a varredura a todas as edges, nao so ao index do gateway.

**Refutador.** src/test/provedor-ia-deepseek.test.ts:79-82 e exatamente `expect(gateway).not.toContain("Deno.env.get('OPENROUTER_API_KEY')")`. Conferi a convencao do repositorio: `supabase/functions/_shared/ai-provider.ts:35` exporta `OPENROUTER_API_KEY_ENV = 'OPENROUTER_API_KEY'` e os dois unicos consumidores a usam por constante — `notebook-podcast-generate/index.ts:54` e `voice-transcribe/index.ts:61`, ambos `requireEnv(OPENROUTER_API_KEY_ENV)`. O literal exato existe em UM lugar da arvore (`rag-embed-v2/index.ts:249`), que o teste nem le, porque a varredura e so `llm-gateway/index.ts`. O gateway busca chave de workspace (`providerKey(supabase, workspaceId, 'openrouter_api_key')`, llm-gateway/index.ts:660). Conclusao: a asserção nao impede a forma que o repositorio de fato escreveria (`requireEnv(OPENROUTER_API_KEY_ENV)`). Rebaixado para baixo porque nao ha defeito atual, so guarda vacua.

### Guard de rotas sem entrada aceita qualquer menção à string e não cobre rota nova

`src/test/rotas-por-url-ganham-entrada.test.tsx:43`

**Defeito.** `temEntrada` considera a rota alcançável se qualquer arquivo de `src/` contiver `'<rota>'` entre aspas simples — não precisa ser `to=`, `navigate(` nem catálogo. E a lista `TELAS_INTERNAS` é fixa com três rotas, então o propósito declarado no cabeçalho ("impede que a próxima rota nasça sem entrada") não é cumprido: uma rota nova sem link nenhum não é examinada por caso algum.

**O que fica descoberto.** Nasce `/docs/retencao` registrada em App.tsx sem link em lugar nenhum. A suíte passa (a rota não está em TELAS_INTERNAS) e a tela fica inalcançável sem decorar a URL — o mesmo achado que o arquivo diz prevenir. Variante: alguém tira o link de `/docs/typography` do catálogo mas deixa a string numa constante de breadcrumb; o primeiro caso continua verde pelo ramo `f.texto.includes("'" + rota + "'")`.

**Evidência.** src/test/rotas-por-url-ganham-entrada.test.tsx:35-45 — `return CONTEUDO.some((f) => f.arquivo !== path.join('src','App.tsx') && (f.texto.includes(\`to="${rota}"\`) || ... || f.texto.includes(\`'${rota}'\`)));`— o último ramo anula os anteriores. E :47-52 —`const TELAS_INTERNAS = ['/super-cerebro/e2ee-simulacao', '/docs/typography', '/docs/partitioning']; it.each(TELAS_INTERNAS)('%s alcancavel sem decorar a URL', (rota) => expect(temEntrada(rota)).toBe(true));`— lista estática, nenhuma varredura de`App.tsx` para descobrir rotas novas.

**Correção.** Derivar a lista de rotas do próprio `src/App.tsx` (as `path=` dos `<Route>`, descontando redirects) e exigir, para cada uma, uma entrada de verdade — `to=`, `navigate(` ou presença em `FERRAMENTAS_INTERNAS` —, retirando o ramo que aceita qualquer menção entre aspas.

**Refutador.** As duas linhas citadas conferem: src/test/rotas-por-url-ganham-entrada.test.tsx:35-44 termina em `f.texto.includes(\`'${rota}'\`)`, que anula os ramos `to=`/`navigate(`; e :47 `const TELAS_INTERNAS = ['/super-cerebro/e2ee-simulacao','/docs/typography','/docs/partitioning']`é lista estática — nada lê os`path=`de src/App.tsx, então a promessa do cabeçalho (:11-13, "O guarda abaixo impede que a proxima rota nasça sem entrada") não é cumprida. DERRUBO a "variante" do achado: tirar o link do catálogo e deixar a string num breadcrumb NÃO fica verde — o segundo caso, :54-61, afirma`expect(catalogo!.texto).toContain(rota)` contra src/components/super-cerebro/FerramentasInternas.tsx para cada uma das três rotas, e falharia. Sobra só a lista estática (o guard não examina rota nova). Rebaixo de medio para baixo.

### Guards de maquete somem sozinhos: `if (!existsSync(...)) return` torna os dois casos vazios quando o componente é renomeado

`src/test/sem-maquete-conhecimento.test.tsx:160`

**Defeito.** Cada um dos dois casos começa com um early-return silencioso se o arquivo do componente não existir. Um teste que passa sem executar asserção nenhuma é indistinguível de um teste que passou de verdade.

**O que fica descoberto.** Renomear ou mover `RagVersionControl.tsx` (refator trivial) zera o guard inteiro, inclusive a asserção POSITIVA `expect(componente).toMatch(/getRagIndexVersions/)` que garante que o painel lê dado real. A partir daí é possível reintroduzir histórico de versão inventado (autor, data, `Pinecone`, `v2.4.0`) na tela de conhecimento sem nenhuma falha de CI — que é exatamente o achado UI-MOCK-01 que o arquivo diz travar.

**Evidência.** src/test/sem-maquete-conhecimento.test.tsx:159-161 `const cam = resolve(raiz, 'components/knowledge/RealtimeVectorCharts.tsx'); if (!existsSync(cam)) return;` e :171-173 (mesmo padrão para `RagVersionControl.tsx`) · os arquivos existem hoje (`src/components/knowledge/RagVersionControl.tsx`, importado em `src/pages/KnowledgePage.tsx:53`)

**Correção.** Trocar o early-return por `expect(existsSync(cam), 'componente renomeado: atualize o guard').toBe(true)`, ou varrer `src/components/knowledge/` inteira em vez de apontar para dois caminhos fixos.

**Refutador.** Substância confirmada, CITAÇÃO ERRADA: o arquivo tem 54 linhas, não 173 — os early-returns estão em src/test/sem-maquete-conhecimento.test.tsx:25 (`if (!existsSync(cam)) return;` após :24 RealtimeVectorCharts.tsx) e :37 (RagVersionControl.tsx), não em :159-161/:171-173. Com o arquivo aberto: renomear o componente zera o caso inteiro, inclusive a asserção positiva :43 `expect(componente).toMatch(/getRagIndexVersions/)` e as checagens de `pagina` que vivem dentro do mesmo caso (:39 Pinecone). Os dois componentes existem hoje (src/components/knowledge/RagVersionControl.tsx e RealtimeVectorCharts.tsx). Baixei para baixo: depende de um rename futuro, e os casos :46-53 (que varrem KnowledgePage) continuam valendo. docs/auditoria-2026-12-14/detalhe/B3a.md:194 registra o componente como refeito com dado real, mas não registra esta fragilidade do guard.

### Teste de sidebar não importa nenhum código de produção — assere sobre uma expressão escrita no próprio teste

`src/test/sidebar-persistence.test.ts:14`

**Defeito.** O arquivo inteiro (3 casos) não tem um único import de `src/`. Ele grava no localStorage e então reimplementa a regra dentro do teste (`const defaultOpen = result !== "false"`) e assere sobre essa variável local. O `describe` diz "getDefaultOpen logic", mas `getDefaultOpen` nunca é chamado — e nem poderia: a função não é exportada (`function getDefaultOpen()` em AppLayout.tsx:79). O teste só prova que o localStorage do jsdom funciona.

**O que fica descoberto.** Mutação: inverta a regra em AppLayout.tsx:82 para `return stored === 'false'`, ou troque a chave `SIDEBAR_KEY` (AppLayout.tsx:77) por outra. Os 3 casos continuam verdes. Produção descoberta: a sidebar passa a abrir fechada (ou a ignorar a preferência salva) para todo usuário a cada carregamento, sem nenhum teste reprovando.

**Evidência.** src/test/sidebar-persistence.test.ts:1-2 — o arquivo começa em `import { describe, it, expect, beforeEach } from "vitest";` e não há mais nenhum import; :14 `const defaultOpen = result !== "false";` seguido de :15 `expect(defaultOpen).toBe(true);`. Outro lado: src/components/layout/AppLayout.tsx:77 `const SIDEBAR_KEY = 'nexus-sidebar-state';`, :79 `function getDefaultOpen() {` (sem `export`), :82 `return stored !== 'false';`.

**Correção.** Exportar `getDefaultOpen` (ou extraí-la para `src/lib/`) e chamá-la no teste, deixando o localStorage como única entrada: `localStorage.setItem(SIDEBAR_KEY,'false'); expect(getDefaultOpen()).toBe(false)`.

**Refutador.** Conferi o arquivo inteiro: src/test/sidebar-persistence.test.ts:1 é o único import (`from "vitest"`), e :14 `const defaultOpen = result !== "false"` é regra reescrita no teste, asserida em :15. Outro lado conferido: src/components/layout/AppLayout.tsx:77 `const SIDEBAR_KEY = 'nexus-sidebar-state'`, :79 `function getDefaultOpen() {` sem `export`, :82 `return stored !== 'false'`. `grep -rn getDefaultOpen src/` devolve só AppLayout.tsx:79/:90 e comentários do próprio teste — nenhum teste chama a função, e src/test/design-improvements.test.tsx:965-970 repete o mesmo padrão sem importar nada. A mutação descrita (inverter :82 ou trocar a chave) de fato não reprova nenhum dos 3 casos. Derrubo só a gravidade: o comportamento descoberto é o estado inicial da sidebar (preferência visual), sem efeito em dado, permissão ou dinheiro — não é 'alto'.

### silent-error-guard.test.ts: "não usa bloco catch vazio" e burlado por um comentario — e ja ha um na arvore

`src/test/silent-error-guard.test.ts:40`

**Defeito.** `EMPTY_CATCH_BLOCK = /catch\s*(\([^)]*\))?\s*\{\s*\}/` exige o bloco literalmente vazio. `catch { /* ignore */ }` nao casa, embora descarte a rejeicao do mesmo jeito — o cabecalho (linhas 15-17) diz que a regra e "o handler precisa fazer alguma coisa observavel".

**O que fica descoberto.** Qualquer engolida nova passa pelo guard bastando acrescentar um comentario dentro das chaves. Ja existe uma ocorrencia produtiva: `supabase/functions/_shared/retry.ts:81`, usada pelo caminho de retry de todas as edges que a importam — se o `cancel()` do corpo da resposta falhar, nada chega ao log, e o guard continua verde.

**Evidência.** src/test/silent-error-guard.test.ts:40 `const EMPTY_CATCH_BLOCK = /catch\s*(\([^)]*\))?\s*\{\s*\}/;` e :60-66 o caso que o usa. | supabase/functions/_shared/retry.ts:81 `try { await result.body?.cancel(); } catch { /* ignore */ }` — unico resultado de `grep -rEn "catch\s*(\([^)]*\))?\s*\{\s*(//|/\*)" supabase/functions --include=*.ts`.

**Correção.** Tornar o padrao tolerante a comentarios: `/catch\s*(\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*\s*|\/\*[\s\S]*?\*\/\s*)*\}/`, e registrar a excecao de `retry.ts` em lista com justificativa, como o arquivo ja faz para outros casos.

**Refutador.** Linha 40 e `const EMPTY_CATCH_BLOCK = /catch\s*(\([^)]*\))?\s*\{\s*\}/;` — exige bloco literalmente vazio. Repeti o grep do achado sobre supabase/functions: unico resultado e `supabase/functions/_shared/retry.ts:81  try { await result.body?.cancel(); } catch { /* ignore */ }`, dentro do laco de retry (confirmei lendo :74-95), e retry.ts e importado por dezenas de edges (semantic-search, llm-gateway/providers/*, a2a-server, etc.). O fato e verdadeiro: um comentario dentro das chaves escapa do guard. Mantido em baixo porque o unico caso existente e um descarte deliberado e anotado, cujo efeito maximo e um body nao drenado sem log — o risco e a proxima engolida, nao esta.

### Paridade de departamentos: o caso diz 'exatamente os mesmos' mas só checa que cada um existe no espelho

`src/test/skill-departments-parity.test.ts:64`

**Defeito.** O teste percorre apenas `SKILL_DEPARTMENTS` do front e verifica `mirrorSource.toContain(`${dept}:`)`. A direção inversa não é checada em lugar nenhum: o espelho do harvester exporta o próprio `SKILL_DEPARTMENTS` (departments.ts:8-20) e esse array nunca é comparado com o do front — só o espelho do `skill-classify-llm` é comparado por igualdade (linha 71). A comparação de léxico da linha 84 também itera só os departamentos do front, então uma chave extra no espelho é invisível para ela.

**O que fica descoberto.** Alguém acrescenta `suprimentos` em supabase/functions/skill-harvester/departments.ts com léxico próprio: a suíte segue verde (o skill-classifier-parity só pegaria se algum dos 400 cenários gerados caísse naquele léxico). O harvester grava `department: 'suprimentos'` no registry; `isDepartment()` do front rejeita, a skill aparece sem departamento na UI e o plano de reclassificação a trata como `from: null`. Fica descoberta a direção espelho→front da taxonomia, que é justamente a que contamina o registry em silêncio.

**Evidência.** src/test/skill-departments-parity.test.ts:64-68 `for (const dept of SKILL_DEPARTMENTS) { expect(mirrorSource, ...).toContain(`${dept}:`) }` (título: 'o espelho declara exatamente os mesmos departamentos'); linha 85 do mesmo arquivo itera de novo só o front. Outro lado: supabase/functions/skill-harvester/departments.ts:8-20 `export const SKILL_DEPARTMENTS = [ ... ] as const;` — nunca importado por teste nenhum (src/test/skill-classifier-parity.test.ts:30 importa só `DEPARTMENT_LEXICON`).

**Correção.** Importar `SKILL_DEPARTMENTS` do espelho do harvester e comparar com `toEqual([...SKILL_DEPARTMENTS])`, como já é feito com o espelho do classificador LLM.

**Refutador.** Conferi src/test/skill-departments-parity.test.ts:64-68: itera `SKILL_DEPARTMENTS` do front e só faz `expect(mirrorSource).toContain(`${dept}:`)`; o caso de léxico (linhas 84-91) itera o front de novo. O espelho do classificador LLM é o único comparado por igualdade (linha 71). Conferi o outro lado: supabase/functions/skill-harvester/departments.ts:8-20 exporta o próprio `SKILL_DEPARTMENTS`, e o grep por 'skill-harvester/departments' mostra que só src/test/skill-classifier-parity.test.ts:30 o importa — e apenas `DEPARTMENT_LEXICON`, iterado por `SKILL_DEPARTMENTS` do front (linhas 128-130). Logo a direção espelho→front não é verificada. Baixei para baixo: o cenário exige editar só o espelho (cujo próprio cabeçalho, linhas 3-5, manda sincronizar) e o efeito é degradação na UI, não corrupção silenciosa de dado existente.

### "tie-break usa install_count decrescente" passa com o desempate removido

`src/test/skill-recommender.test.ts:80`

**Defeito.** Os ids escolhidos ('low' e 'high') fazem o desempate seguinte — `a.skill.id.localeCompare(b.skill.id)` — produzir exatamente a mesma ordem. O teste não distingue o desempate por install_count do desempate alfabético por id.

**O que fica descoberto.** Removendo/invertendo `(b.skill.install_count ?? 0) - (a.skill.install_count ?? 0)` o teste continua verde, e o recomendador passa a ordenar empates por UUID — a skill com 5 instalações aparece à frente da com 900 na mesma pontuação, no painel de recomendação do builder.

**Evidência.** src/test/skill-recommender.test.ts:80-99 (ids 'low'/'high', mesma pontuação, `expect(recs[0].skill.id).toBe('high')`) | outro lado: src/services/skillRecommenderService.ts:253-258 `if (b.score !== a.score) return b.score - a.score; const installDiff = (b.skill.install_count ?? 0) - (a.skill.install_count ?? 0); if (installDiff !== 0) return installDiff; return a.skill.id.localeCompare(b.skill.id);`. Reprodução: `node /tmp/claude-0/s/166833499375/scratchpad/mut/tiebreak.mjs` → sem o desempate por install_count a ordem continua ['high','low'].

**Correção.** Usar ids em que a ordem alfabética contradiga a de instalações (ex.: id 'aaa' com install_count 10 e id 'zzz' com 999) e afirmar que 'zzz' vem primeiro.

**Refutador.** Confirmado. src/test/skill-recommender.test.ts:80-99 usa ids 'low' (install_count 10) e 'high' (999) e afirma `expect(recs[0].skill.id).toBe('high')`. O comparador em src/services/skillRecommenderService.ts:253-258 cai, em empate de score, para `a.skill.id.localeCompare(b.skill.id)` — e 'high' < 'low' alfabeticamente, então remover a linha de `install_count` devolve a mesma ordem. O teste não distingue um desempate do outro; fica descoberta a ordenação por instalações no painel de recomendação.

### slack: o guard do `id` no payload conta a desestruturação, não o payload

`src/test/slack-upsert-chave-natural.test.ts:134`

**Defeito.** A mensagem de falha diz "alguma gravação voltou a espalhar o id no payload", mas a asserção conta ocorrências de `{ id: idDoFormulario, ...` — que é a LINHA QUE REMOVE o id do input, não o payload. O guard afirma o oposto do que anuncia.

**O que fica descoberto.** Escrever `const payload = { ...camposDaRota, workspace_id: workspaceId, id: idDoFormulario }` mantém as 3 desestruturações, o contador segue 3, o teste passa — e volta o defeito: num `insert` o `id` colide com a primary key da linha que o usuário estava editando (ou cria linha com id forçado), que é o cenário que a etapa 143 fechou.

**Evidência.** TESTE src/test/slack-upsert-chave-natural.test.ts:134-135 `const retiradas = compacto.match(/\{ id: idDoFormulario, \.\.\./g) ?? []; expect(retiradas.length, 'alguma gravação voltou a espalhar o id no payload').toBe(3);`. PRODUÇÃO src/hooks/useSlackConfig.ts:149-154 `const { id: idDoFormulario, ...camposDaRota } = input; const payload = { ...camposDaRota, workspace_id: workspaceId, mention_users: input.mention_users ?? [] };` (o payload é o que precisa ser medido, e não é).

**Correção.** Extrair o bloco `const payload = { … };` de cada uma das três gravações e asserir que ele NÃO contém `id:` — medindo o payload, não a desestruturação.

**Refutador.** Confere literalmente. TESTE src/test/slack-upsert-chave-natural.test.ts:134-135 conta `/\{ id: idDoFormulario, \.\.\./g` e exige 3, com a mensagem 'alguma gravação voltou a espalhar o id no payload'. PRODUÇÃO src/hooks/useSlackConfig.ts:149 `const { id: idDoFormulario, ...camposDaRota } = input;` — é exatamente essa linha (a que TIRA o id) que o regex casa; o payload é montado logo abaixo em :150-154 e nenhuma asserção do arquivo o inspeciona (as outras travam `idDoFormulario ?? (await acharIdPorChaveNatural(` em :126-129 e a propagação de erro em :139-145). Acrescentar `id: idDoFormulario` ao payload mantém as 3 desestruturações e o contador em 3. Mantida a gravidade baixa.

### Teste do SLO horário passa janela de 1000 h para exercitar o teto e não afirma nada sobre a janela

`src/test/slo-horaria-e-uso-diario.test.tsx:94`

**Defeito.** O caso 'filtra pela janela e respeita o teto de buckets' chama `lerSerieHoraria(1000)` — valor escolhido para estourar o teto — mas a única asserção sobre a janela é `gte('bucket_hour', expect.any(String))`, que qualquer data satisfaz.

**O que fica descoberto.** Apagando o `Math.min(..., MAX_BUCKETS)` da linha 42 do serviço, uma janela de 1000 horas (41 dias) passa a ser consultada na view de SLO sem travar o CI: a tela puxa o intervalo inteiro e a consulta degrada, embora o nome do caso prometa que o teto é respeitado. O teto de LINHAS (`limit`) está coberto; o teto de JANELA não.

**Evidência.** teste src/test/slo-horaria-e-uso-diario.test.tsx:97-101 `await lerSerieHoraria(1000); ... expect(mocks.builder.gte).toHaveBeenCalledWith('bucket_hour', expect.any(String)); expect(mocks.builder.limit).toHaveBeenCalledWith(MAX_BUCKETS);` · produção src/services/sloHourlyService.ts:42-43 `const limite = Math.min(Math.max(horas, 1), MAX_BUCKETS); const desde = new Date(Date.now() - limite * 3_600_000).toISOString();`

**Correção.** Congelar o relógio (`vi.setSystemTime`) e afirmar a data exata: `expect(gte).toHaveBeenCalledWith('bucket_hour', new Date(agora - MAX_BUCKETS * 3_600_000).toISOString())`.

**Refutador.** Confirmado, linhas certas. src/test/slo-horaria-e-uso-diario.test.tsx:97-101 chama `lerSerieHoraria(1000)` e só afirma `gte('bucket_hour', expect.any(String))` e `limit(MAX_BUCKETS)`. Produção src/services/sloHourlyService.ts:42-43 `const limite = Math.min(Math.max(horas,1), MAX_BUCKETS); const desde = new Date(Date.now() - limite*3_600_000)`, com `.limit(MAX_BUCKETS)` hardcoded em :52 — logo apagar o `Math.min` não afeta a asserção de `limit` e a de `gte` aceita qualquer data: janela de 1000 h passa verde. MAX_BUCKETS = 168 (:13).

### Paginação do rebuild de vínculos é declarada como exercitada, mas o mock só tem 1 skill (uma página)

`src/test/template-skill-links-rebuild.test.ts:49`

**Defeito.** O comentário do mock afirma 'O rebuild pagina até o fim: o mock recorta pelo `range()` recebido, senão devolveria sempre o catálogo inteiro e a paginação passaria no teste sem nunca ter sido exercitada'. Mas `registryRows` tem exatamente 1 elemento e a página do service é 500: a primeira chamada devolve 1 linha, `lote.length < PAGINA` é verdadeiro e o laço quebra na primeira volta. O recorte por `range` nunca é exercido com mais de uma página, e o próprio `for (let offset = 0; ; offset += PAGINA)` nunca itera.

**O que fica descoberto.** Se o laço de paginação regredir (p.ex. `break` incondicional, `offset` que não avança, ou `.limit(500)` no lugar do `range`), os 6 casos continuam verdes. Em produção, quando `skill_registry` passar de 500 linhas públicas, o rebuild lê só as 500 primeiras, o DELETE apaga todos os vínculos `origin='auto'` e o UPSERT só regrava os das skills vistas — templates perdem skills vinculadas na galeria e no wizard, sem erro. Hoje a tabela tem 72 linhas (medido em produção, somente leitura), então é latente, não ativo.

**Evidência.** TESTE src/test/template-skill-links-rebuild.test.ts:24-43 (`registryRows` com um único objeto) + :56-60 `range: (from, to) => Promise.resolve({ data: registryRows.slice(from, to + 1), error: null })` e o comentário :49-51. OUTRO LADO: src/services/templateSkillLinkService.ts:851-869 `const PAGINA = 500; for (let offset = 0; ; offset += PAGINA) { ... if (lote.length < PAGINA) break; }`. MEDIÇÃO: mcp SUPABASE FATOR X V2 `supabase_db_count(skill_registry)` → 72.

**Correção.** Gerar `registryRows` com mais de 500 entradas sintéticas (ou parametrizar o tamanho de página do service e usar um valor pequeno no teste) e afirmar que `range` foi chamado com ao menos dois offsets distintos, e que o número de skills consideradas é o total do catálogo.

**Refutador.** CONFIRMADO na leitura dos dois lados. src/test/template-skill-links-rebuild.test.ts:24-43 — `registryRows` tem exatamente 1 objeto; :49-51 o comentário afirma 'O rebuild pagina até o fim: o mock recorta pelo range() recebido... senão a paginação passaria no teste sem nunca ter sido exercitada'. Outro lado: src/services/templateSkillLinkService.ts:851-868 `const PAGINA = 500; for (let offset = 0; ; offset += PAGINA) { ... if (lote.length < PAGINA) break; }` — com 1 linha a primeira volta já quebra o laço, então `range` nunca é chamado com segundo offset e o comentário mente. Mutação: `break` incondicional (ou `.limit(500)` no lugar do `range`) mantém os 6 casos verdes. Não achei isto documentado em docs/. Produção descoberta: regressão na paginação de `skill_registry` — passando de 500 skills públicas, o DELETE apaga todos os vínculos origin='auto' e o UPSERT só regrava os das skills lidas; templates perdem skills na galeria/wizard sem erro. Não verifiquei por conta própria a contagem de 72 linhas em produção citada pelo relator.

### test-runner-dataset-e-persistencia.test.ts: "o CHECK cobre os quatro valores" conta strings do comentario da migration

`src/test/test-runner-dataset-e-persistencia.test.ts:57`

**Defeito.** O caso extrai TODA string entre aspas simples do arquivo .sql inteiro (`[...sql.matchAll(/'([a-z]+)'/g)]`) e so verifica que os quatro valores aparecem em algum lugar. Nao verifica que estao DENTRO do `CHECK (...)`. Os comentarios da migration ja contem dois deles.

**O que fica descoberto.** Reduzir o CHECK para `status IN ('queued','completed')` deixando os comentarios como estao: `'queued'` continua na linha 3 (`DEFAULT 'queued'`) e `'running'` na linha 24 (`where status = 'running'`), e os outros dois bastam aparecer em qualquer comentario novo — o teste fica verde. Em producao o front grava `status: 'running'` (CreateEvaluationDialog, afirmado na linha 51 do proprio teste) e o UPDATE passa a violar a constraint: a avaliacao com dataset nunca sai de `queued`. Estado atual medido em producao: a constraint esta aplicada e completa (`chk_evaluation_runs_status ... status = ANY (ARRAY['queued','running','completed','failed'])`, convalidated=false/NOT VALID), entao hoje nao ha defeito — o risco e a regressao futura ficar invisivel.

**Evidência.** src/test/test-runner-dataset-e-persistencia.test.ts:56-62 `const sql = migration('20261204131000'); const valores = [...sql.matchAll(/'([a-z]+)'/g)].map((m) => m[1]); for (const v of ['queued','running','completed','failed']) expect(valores).toContain(v);` | supabase/migrations/20261204131000_chk_evaluation_runs_status.sql:3 `-- ... (\`DEFAULT 'queued'\`, sem CHECK) ...`e :24`-- where status = 'running' and created_at < now() - interval '1 day';`(ambos comentarios). | Producao (pg_constraint, somente leitura):`CHECK (((status IS NULL) OR (status = ANY (ARRAY['queued'::text, 'running'::text, 'completed'::text, 'failed'::text])))) NOT VALID`.

**Correção.** Recortar so o trecho do `CHECK (` ate o fecha-parenteses correspondente antes de extrair as strings, ou — melhor — ler a definicao real de `pg_constraint` quando houver MCP do banco, ja que arquivo de migration nao prova aplicacao.

**Refutador.** O mecanismo e real: :57-61 faz `[...sql.matchAll(/'([a-z]+)'/g)]` sobre o arquivo .sql INTEIRO, e a migration 20261204131000_chk_evaluation_runs_status.sql tem `'queued'` em comentario (:3) e `'running'` em comentario (:24), fora do CHECK (:28). Producao confere com o achado (pg_constraint, somente leitura): `CHECK (((status IS NULL) OR (status = ANY (ARRAY['queued','running','completed','failed'])))) NOT VALID`, convalidated=false. CORRECAO AO ACHADO E MOTIVO DO REBAIXAMENTO: o cenario descrito nao funciona — reduzir o CHECK a `('queued','completed')` FALHARIA o teste, porque 'failed' nao aparece em nenhum comentario. O buraco real e estreito: so 'queued' e 'running' podem sumir do CHECK sem o teste notar (cada um sobrevive num comentario). Alem disso o proprio achado admite que nao ha defeito em producao hoje.

### Teste "base64-encodes blob" não assere o áudio enviado; teste "with limit" não assere o limite

`src/test/voice-agents-service.test.ts:46`

**Defeito.** Dois casos prometem no nome o que não asserem. (a) `transcribeAudio base64-encodes blob and forwards` usa `expect.objectContaining({ session_id, mime_type })` — o campo `audio_base64`, único conteúdo que importa, fica fora da asserção. (b) `listSessions queries voice_sessions with limit` assere só `from('voice_sessions')`; o `limit` do mock é um `vi.fn()` cujos argumentos nunca são inspecionados.

**O que fica descoberto.** Mutação (a): troque `const audio_base64 = await blobToBase64(blob)` por `const audio_base64 = ''` em voiceAgentService.ts:46. O caso passa. Produção descoberta: a edge `voice-transcribe` recebe `data:audio/webm;base64,` vazio (index.ts:78), devolve transcrição vazia e ainda grava `approxBytes = 0` (index.ts:127) na sessão — a gravação do usuário some sem erro. Mutação (b): fixe `.limit(50)` ignorando o parâmetro em voiceAgentService.ts:67; o caso passa e a paginação da tela de sessões quebra silenciosamente.

**Evidência.** src/test/voice-agents-service.test.ts:46-48 `expect(invokeMock).toHaveBeenCalledWith('voice-transcribe', expect.objectContaining({ body: expect.objectContaining({ session_id: 'sess', mime_type: 'audio/webm' }) }));` — sem `audio_base64`; :57-65 o caso do `limit` termina em `expect(fromMock).toHaveBeenCalledWith('voice_sessions'); expect(r).toEqual([{ id: 'a' }]);`. Outro lado: src/services/voiceAgentService.ts:46-49 `const audio_base64 = await blobToBase64(blob); ... body: { audio_base64, mime_type: blob.type || "audio/webm", session_id: sessionId }` e :62-67 `.order("started_at", { ascending: false }).limit(limit)`; supabase/functions/voice-transcribe/index.ts:59 `const { audio_base64, mime_type, session_id } = parsed!;`.

**Correção.** No caso (a), asserir o valor: `expect(body.audio_base64).toBe('aGVsbG8=')` (base64 de 'hello', o blob do próprio teste). No (b), capturar o `limit` do mock e asserir `expect(limitFn).toHaveBeenCalledWith(10)`.

**Refutador.** (a) Confirmado: src/test/voice-agents-service.test.ts:46-48 assere `expect.objectContaining({ session_id: 'sess', mime_type: 'audio/webm' })` e :49 `expect(r.text).toBe('hi')` vem do mock; `audio_base64` nunca é inspecionado, então zerar src/services/voiceAgentService.ts:46 `const audio_base64 = await blobToBase64(blob)` mantém o caso verde, e supabase/functions/voice-transcribe/index.ts:59 consome esse campo (:80 monta `data:${mime_type};base64,${audio_base64}`; :127 `const approxBytes = (audio_base64.length * 3) / 4`). (b) Confirmado só em parte: :57-65 assere apenas `from('voice_sessions')`, o `limit` é `vi.fn()` com argumento nunca lido. Mas o cenário está inflado: o único chamador é src/pages/VoiceAgentsPage.tsx:69 `listSessions(20)` e o default do service é 50 (voiceAgentService.ts:62) — fixar `.limit(50)` mostraria 20→50 linhas, não quebra paginação alguma (não há paginação nessa tela). Por isso corrijo a gravidade para baixo: só (a) tem efeito observável.

### webhook-receiver: a lista branca é verificada por grep no texto-fonte, não por comportamento

`src/test/webhook-receiver-lista-branca.test.ts:42`

**Defeito.** Os 4 casos só leem o arquivo com `readFileSync` e procuram substrings. O handler nunca é invocado. Em particular, o caso 'o ramo final nega sempre, sem consultar is_public' (linha 39) recorta `compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'"))` — ou seja, só olha o texto DEPOIS do último elo da cadeia. Qualquer bypass inserido ANTES da cadeia de auth (que começa em index.ts:101) é invisível aos 4 casos. Além disso o caso 'a recusa acontece antes do dedupe/gravacao do evento' (linha 57) compara `indexOf` de duas strings — posição no texto, não ordem de execução.

**O que fica descoberto.** Inseri mentalmente `if (webhook.is_public) { /* pula auth */ }` logo antes da linha 101 de supabase/functions/webhook-receiver/index.ts: os 4 casos continuam verdes (o `is_public` novo fica fora do recorte da linha 42, e os 401 e a ordem textual não mudam). Efeito em produção: webhook público volta a aceitar payload sem assinatura — exatamente o defeito que o cabeçalho do arquivo diz estar trancado. Segundo ponto: a invariante anunciada no caso da linha 57 já é falsa hoje — o ramo de recusa chama `logEvent(...)` antes do `return 401`, e `logEvent` grava o corpo inteiro não autenticado em `webhook_events`; o teste passa só porque a primeira ocorrência textual da string 'webhook_events' (index.ts:203) vem depois de 'Unsupported auth_type' (index.ts:187), enquanto a gravação real do caminho de recusa está em index.ts:253.

**Evidência.** TESTE src/test/webhook-receiver-lista-branca.test.ts:23-28 (`const fonte = readFileSync(resolve(process.cwd(), 'supabase/functions/webhook-receiver/index.ts'), 'utf-8'); ... const compacto = semComentario.replace(/\s+/g, ' ');`), :42-43 (`const aposUltimoIf = compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'")); expect(aposUltimoIf, ...).not.toContain('is_public');`), :58-64 (`const idxRecusa = compacto.indexOf('Unsupported auth_type'); const idxDedupe = compacto.indexOf('webhook_events'); expect(idxRecusa).toBeLessThan(idxDedupe);`). PRODUÇÃO supabase/functions/webhook-receiver/index.ts:100-101 (início da cadeia: `// Auth verification ...` / `if (webhook.auth_type === 'hmac_sha256') {`), :176-187 (`await logEvent(supabase, webhook.id, req.method, headers, queryParams, body, sourceIp, 'rejected', 401); return errorResponse(req, \`Unsupported auth_type: ${String(webhook.auth_type)}\`, 401);`), :253 (`await supabase.from('webhook_events').insert({ webhook_id: webhookId, ... body, ... })`dentro de`logEvent`). Nenhum teste invoca o handler: `grep -rl webhook-receiver src/test`→ só este arquivo e src/test/webhook-headers.test.ts (que testa`pickSafeHeaders`, não o handler).

**Correção.** Extrair a decisão de auth para uma função pura em `supabase/functions/_shared/` (`decideWebhookAuth(webhook, headers, rawBody) → { ok } | { reject: 401 }`) e testar essa função com `auth_type` em ('none','header','basic','hmac_sha256','bearer','api_key', valor novo) × `is_public` em (true,false). Corrigir o nome do caso da linha 57 ou trocá-lo por uma asserção de que `logEvent` foi chamado com `status: 'rejected'` antes do insert de processamento.

**Refutador.** A limitação é real, o impacto e o segundo ponto não. Confirmei o teste: src/test/webhook-receiver-lista-branca.test.ts:23-28 só lê o arquivo; linha 42 recorta `compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'"))`, logo um bypass antes de supabase/functions/webhook-receiver/index.ts:101 fica fora do recorte e os 4 casos seguem verdes; linhas 58-64 comparam `indexOf`, posição textual. Derrubo o cenário: medi hoje no banco oficial (qdlnzopxrlsoljcrcmzv, somente leitura) `select count(*) ... from public.webhook_endpoints` → total 0, is_public=true 0, auth_type fora de (hmac_sha256,bearer,api_key) 0 — igual ao que o cabeçalho do teste já declara nas linhas 6-9 ('a porta estava fechada por falta de linha... a correção é preventiva'). Não há webhook público para aceitar payload sem assinatura. Derrubo também o segundo ponto: o `logEvent` antes do 401 (index.ts:176-187) é auditoria deliberada, o mesmo padrão da recusa por IP em 85-96, com redação no ponto de gravação (index.ts:256-258, `pickSafeHeaders`); a 'gravacao do evento' que o caso da linha 57 nomeia é o insert com `status: 'processed'` em index.ts:203, e esse de fato vem depois da recusa — a invariante anunciada não é falsa. Fica de pé só isto: o guard é textual e não cobre bypass inserido antes da cadeia.

### workflow-canvas-autosave-sem-laco.test.ts: o caso "a série de valores é estável" so afirma sobre JSON.stringify

`src/test/workflow-canvas-autosave-sem-laco.test.ts:35`

**Defeito.** O caso constroi dois objetos literais no proprio teste, chama `JSON.stringify` nos dois e compara. Nao importa `WorkflowCanvasTab`, nao renderiza nada, nao toca `useWorkflowAutosave`. E uma asserção sobre a biblioteca padrao do JavaScript, nao sobre o codigo de producao.

**O que fica descoberto.** Apagar o `useMemo`/`JSON.stringify` de WorkflowCanvasTab.tsx:81-84 e voltar a passar um literal de objeto ao hook: este caso continua verde (so o caso da linha 22 pegaria). Pior: o laco de autosave tambem pode voltar por outra dependencia do efeito (`useWorkflowAutosave.ts:63` tem deps `[watchValue, enabled]` com `react-hooks/exhaustive-deps` desligado na linha 62) e nenhum dos tres casos deste arquivo mede o rearme — os outros dois sao regex sobre o fonte, e o segundo (`toMatch(/silencioso:\s*true/)`) so confere que a string existe em algum lugar do arquivo, nao que ela e passada ao autosave.

**Evidência.** src/test/workflow-canvas-autosave-sem-laco.test.ts:35-43 — `const a = JSON.stringify({ nodes, edges, name: 'X' }); const b = JSON.stringify({ nodes: [{ id: 'n1' }], edges: [], name: 'X' }); expect(a).toBe(b);` (nenhum import de producao no arquivo alem do `readFileSync` da linha 16). | src/hooks/useWorkflowAutosave.ts:62-63 `// eslint-disable-next-line react-hooks/exhaustive-deps\n  }, [watchValue, enabled]);`.

**Correção.** Renderizar `useWorkflowAutosave` com `vi.useFakeTimers()`, re-renderizar com nodes/edges de identidade nova e mesmo conteudo, avancar 3s e afirmar que `onSave` foi chamado uma unica vez — isso mede o rearme de verdade, que e o que o arquivo se propoe a travar.

**Refutador.** Li o arquivo inteiro (44 linhas): o unico import e `readFileSync` (:13); :35-43 monta dois literais no proprio teste e compara `JSON.stringify` — nao importa WorkflowCanvasTab, nao renderiza, nao toca useWorkflowAutosave. Asserção sobre a biblioteca padrao, confirmada. CORRECAO AO ACHADO: o cenario secundario esta invertido. `useWorkflowAutosave.ts:62-63` tem deps `[watchValue, enabled]` com `exhaustive-deps` DESLIGADO justamente para que a troca de identidade de `onSave` NAO rearme o efeito — logo o laco nao pode 'voltar por outra dependencia do efeito'. E a parte util do arquivo funciona: :23-26 exige o `useMemo` + a chamada exata `JSON.stringify({ nodes: canvasNodes, edges: canvasEdges, name: canvasName })`, que confere com WorkflowCanvasTab.tsx:81-84, e :28 barra a forma antiga. Sobra um caso morto entre tres, nao um comportamento descoberto — por isso baixo.
