# Auditoria — frente 12: os 97 scripts de automação

Todo `scripts/` lido na íntegra, guards de CI e deploy de edges incluídos.

- **97 arquivos esperados, 97 lidos, 0 sem declaração.**
- 70 achados brutos → **46 confirmados** (24 derrubados), 0 críticos, 5 altos.
- 18 agentes, 0 erros. Vários achados foram provados por mutação: o agente introduziu a violação
  que o guard diz procurar e mediu se ele reprovava.

## O tema: três guards que o dono lê como garantia e que não enxergam o que prometem

Confirmei as três linhas eu mesmo.

**1. O alerta de automação morta nunca aponta nada.** `scripts/ai-context/gerar.mjs:621` trata como
"uso" qualquer arquivo de texto do repositório que contenha o nome do script — e `docs/` entra no
corpus. Como todo script é citado em algum relatório de auditoria, `scripts_orfaos` volta sempre
vazio. O agente mediu 0 de 67 marcados, com 27 sem nenhum workflow nem npm script. O caso mais
irônico: `scripts/lint-gate.mjs` escapa de ser marcado órfão por causa do documento que o declara
morto.

**2. O detector de segredo não lê migration, shell, JSON nem YAML.** `gerar.mjs:799` varre só
`FILE` e `PY`, e `FILE` é filtrado por `CODE_EXT` (`gerar.mjs:148`): TypeScript, JavaScript, Vue,
Svelte, Astro e Python. Um `service_role` colado em `.sql`, em `scripts/*.sh` ou num `.json` sai com
`possiveis_segredos_no_codigo: []` — justamente o campo que o dono lê para decidir se precisa
rotacionar chave. E o texto varrido já passou por `stripComments`, então segredo em comentário
também escapa. O agente encontrou 4 ocorrências fora da cobertura; conferiu que os JWT achados são
`anon` (públicos), então não há vazamento hoje — mas o repositório comprovadamente embute JWT em
migration, e o detector não olha ali.

**3. O parser de SQL joga fora o DDL literal e ainda o conta como dinâmico.** `gerar.mjs:471` apaga
os dollar-quotes aninhados, que é exatamente onde o DDL mora (`EXECUTE $s$CREATE POLICY ...$s$`).
Medido sobre o arquivo-raiz: 281 blocos, 281 contados como "DDL dinâmico", **0 statements
extraídos** — num arquivo com 48 `CREATE POLICY` em texto literal. O `banco.json`, que o `AGENTS.md`
manda ler antes de qualquer SQL, subestima as policies e superestima o quanto não dá para saber.

É a mesma família do defeito que esta sessão já tinha encontrado em `check-edge-error-exposure` e no
`lint-ratchet`: o guard existe, roda, passa verde, e não cobre o que o nome promete.

## P1 — alto

### Ratchet ADR-006 conta `supabaseExternal.functions.invoke` como invoke no client errado e deixa o `data` ficar negativo

`scripts/ci/adr006-ratchet.mjs:259`

**Defeito.** `markCalls()` substitui só a BINDING pelo marcador, deixando `.functions.invoke(` no texto. A recontagem por tipo (`countMatches(marked, /\.functions\.invoke\(/g)`) é aplicada ao arquivo INTEIRO, não às posições marcadas: toda invocação de edge do arquivo entra na conta, inclusive as corretas via `supabaseExternal`. Depois `data += hits - invokes` (linha 261) subtrai essas invocações alheias do número de `from()/rpc()`, que pode ficar NEGATIVO. Como os dois baselines são separados (`baseline`/`baselineExtended` x `baselineInvoke`), erra nas duas direções.

**O que acontece.** (a) Falso positivo: um dev adiciona uma chamada CORRETA `supabaseExternal.functions.invoke('x')` num arquivo que já tinha um `supabase.from()` do client de auth. O job `Ratchets` reprova com "1 invocacao(oes) de edge nova(s) no client errado" apontando para código certo — e o remédio óbvio (migrar o `from()`) é o que de fato resolve, sem a mensagem dizer isso. (b) Falso negativo: um arquivo com 1 `from()` no client de auth e 2 invokes corretos pontua data = -1; esse -1 abate uma violação real de outro arquivo e o ratchet segue verde com 2 violações de ADR-006 no repo.

**Evidência.** MUTAÇÃO EXECUTADA contra o módulo real (`countByKind` importado de scripts/ci/adr006-ratchet.mjs):
A) só `supabase.from('agents')` (auth client)        -> {"data":1,"invoke":0,"total":1}
B) + 1 `supabaseExternal.functions.invoke` CORRETO    -> {"data":0,"invoke":1,"total":1}
C) + 2 invokes CORRETOS                              -> {"data":-1,"invoke":2,"total":1}

MASCARAMENTO (scanAll em raiz temporária, 2 arquivos, 2 violações reais de from() no client de auth):
[{"file":"src/pages/Masker.tsx","count":1,"data":-1,"invoke":2},
 {"file":"src/pages/Nova.tsx","count":1,"data":1,"invoke":0}]
data total = 0 | invoke total = 2   <- o número de from()/rpc() lê ZERO com duas violações presentes

scripts/ci/adr006-ratchet.mjs:221-222 `out += source.slice(last, hit) + CALL_MARKER; last = hit + binding.length;` (só a binding vira marcador)
scripts/ci/adr006-ratchet.mjs:259     `const invokes = countMatches(marked, /\.functions\.invoke\(/g);`
scripts/ci/adr006-ratchet.mjs:261     `data += hits - invokes;`
scripts/ci/adr006-ratchet.mjs:317-320 `sum(items,'data')` / `sum(items,'invoke')` somam direto, sem piso em 0
Baseline em vigor (scripts/ci/adr006-baseline.json): baseline 0, baselineExtended 74, baselineInvoke 0 — qualquer invoke contado indevidamente reprova na hora.
OUTRO LADO (chamador): .github/workflows/guards.yml:155 `- run: node scripts/ci/adr006-ratchet.mjs` no job `ratchets`.
Estado atual medido: `node scripts/ci/adr006-ratchet.mjs` -> legacy 0/0, extended 73/74, invoke 0/0, EXIT=0.

**Correção.** Classificar no momento da marcação, dentro de `markCalls`: quando `rest.startsWith('.functions.invoke(')` incrementar um contador `invoke`, senão `data`, e devolver os dois números — em vez de recontar por regex no texto todo. Elimina também o `data` negativo.

**Refutador.** Mutação executada contra o módulo real (`countByKind` importado de scripts/ci/adr006-ratchet.mjs), arquivo `src/pages/Teste.tsx` com os dois imports reais: (A) só `supabase.from('agents')` -> {"data":1,"invoke":0}; (B) + 1 `supabaseExternal.functions.invoke('x')` CORRETO -> {"data":0,"invoke":1}; (C) + 2 invokes corretos -> {"data":-1,"invoke":2}. A causa está onde o achado aponta: :221-222 o marcador substitui só a binding (`out += source.slice(last, hit) + CALL_MARKER; last = hit + binding.length;`) e :259 `countMatches(marked, /\.functions\.invoke\(/g)` varre o TEXTO INTEIRO, :261 `data += hits - invokes`. Conferi o outro lado do contrato: `authClientBindings` (:93-116) só vincula identificadores importados de `integrations/supabase/client` e exclui explicitamente `externalClient`, então `supabaseExternal` nunca é binding mas suas invocações entram na recontagem. Sem piso em 0 nas somas (:317-320 `sum(items,'data')`), o negativo de um arquivo abate violação real de outro. Baseline em vigor scripts/ci/adr006-baseline.json: baseline 0, baselineExtended 74, baselineInvoke 0 — com invokeBaseline 0 (:380-384 `if (invokeCount > invokeBaseline) ... return 1`) qualquer invoke correto contado reprova o job `ratchets` (.github/workflows/guards.yml:155).

### Security Audit sai 0 sem medir: npm audit sem registro vira "nenhuma vulnerabilidade"

`scripts/ci/audit-gate.mjs:118`

**Defeito.** `medir()` só devolve null quando o stdout está vazio ou não é JSON. Quando o `npm audit` não alcança o registro ele imprime JSON VÁLIDO sem a chave `vulnerabilities` (`{"message":"request to ... failed ...","error":{...}}`). Esse objeto passa pelo `JSON.parse`, `achatar()` lê `relatorio?.vulnerabilities ?? {}` e devolve lista vazia, a guarda `if (!runtimeBruto || !todosBruto)` (linha 137) nunca dispara e o gate imprime "OK: nenhuma vulnerabilidade high/critical de runtime fora do baseline" com exit 0. O cabeçalho do próprio arquivo diz o contrário: "Nunca sai 0 sem medir" (linha 16) e "O gate não pode sair 0 sem medir" (linha 139).

**O que acontece.** Em qualquer run em que o registro npm responda 429/500/ENOTFOUND/ECONNREFUSED (o `npm ci` do passo anterior pode ter vindo do cache e passar), o check obrigatório `Security Audit` fica verde sem ter medido nada. Uma HIGH/CRITICAL de runtime nova entra na main por merge normal — exatamente o defeito que a etapa 058 foi criada para fechar (o zod GHSA-mrhx-c7xc-m3w5 que o limiar antigo deixava passar).

**Evidência.** PROVA EXECUTADA (somente leitura, nada alterado):
$ npm_config_registry=http://127.0.0.1:9/ node scripts/ci/audit-gate.mjs
OK: nenhuma vulnerabilidade high/critical de runtime fora do baseline (runtime: 0 achado(s); 0 aviso(s) de dev).
EXIT=0

Formato real da resposta (mesmo comando com o registro morto):
$ npm audit --json --registry=http://127.0.0.1:9/
{
  "message": "request to http://127.0.0.1:9/-/npm/v1/security/audits/quick failed, reason: connect ECONNREFUSED 127.0.0.1:9",
  "error": { "summary": "", "detail": "" }
}

scripts/ci/audit-gate.mjs:115-121  `const texto = r.stdout?.trim(); if (!texto) return null; try { return JSON.parse(texto); } catch { return null; }`
scripts/ci/audit-gate.mjs:39       `for (const [pacote, v] of Object.entries(relatorio?.vulnerabilities ?? {}))`
scripts/ci/audit-gate.mjs:137      `if (!runtimeBruto || !todosBruto) { ... process.exit(1); }`  <- nunca alcançado
OUTRO LADO (chamador): .github/workflows/ci.yml:71 `- run: node scripts/ci/audit-gate.mjs` / :72 `continue-on-error: false`, no job `security-audit` / name `Security Audit` (ci.yml:53-54) — check obrigatório da main segundo AGENTS.md.

**Correção.** Em `medir()`, tratar como "não mediu" qualquer resposta sem a prova de medição: `if (!r.stdout || obj.error || obj.message || !obj.vulnerabilities || !obj.metadata?.vulnerabilities) return null;` (e opcionalmente exigir `r.status === 0 || r.status === 1`, os dois códigos legítimos do `npm audit`).

**Refutador.** Reproduzi eu mesmo (somente leitura): `npm audit --json --registry=http://127.0.0.1:9/` devolve JSON VÁLIDO `{"message":"request to ... ECONNREFUSED","error":{...}}` sem a chave `vulnerabilities`; e `npm_config_registry=http://127.0.0.1:9/ node scripts/ci/audit-gate.mjs` imprimiu "OK: nenhuma vulnerabilidade high/critical de runtime fora do baseline (runtime: 0 achado(s))" com EXIT=0. Linhas citadas conferem: scripts/ci/audit-gate.mjs:115-121 `const texto = r.stdout?.trim(); if (!texto) return null; try { return JSON.parse(texto); }` — não olha `r.status` nem a presença de `vulnerabilities`/`metadata`; :39 `Object.entries(relatorio?.vulnerabilities ?? {})` devolve lista vazia; :137 `if (!runtimeBruto || !todosBruto)` nunca dispara. Contradiz o próprio cabeçalho :16 "Nunca sai 0 sem medir" e :139 "O gate não pode sair 0 sem medir". Outro lado conferido: .github/workflows/ci.yml:53-54 job `security-audit` / name `Security Audit`, :71-72 `- run: node scripts/ci/audit-gate.mjs` + `continue-on-error: false`, e os passos anteriores são só checkout + setup-node(cache npm) + `npm ci` — nenhuma trava que exija registro alcançável antes do gate, nem mitigação em outro ponto do arquivo.

### check-edge-error-exposure é cego para jsonResponse(req, corpo, 5xx) — a assinatura real do repo

`scripts/ci/check-edge-error-exposure.mjs:220`

**Defeito.** O guard assume que `jsonResponse` é `(corpo, status, req)`: corpo = args[0] e status = args[1]. A assinatura real do helper compartilhado é `jsonResponse(req, data, status)` (supabase/functions/_shared/cors.ts:153). Resultado: para toda chamada ao helper compartilhado, o guard testa `.message`/`.stack` no argumento `req` (nunca contém) e procura `5xx` no argumento do CORPO (nunca é um número). É exatamente o bug que o comentário R2-INF-018 (linhas 52-57) diz ter corrigido para `errorResponse` — o conserto não foi aplicado ao `jsonResponse`, e `jsonResponse` é o único dos dois que NÃO sanitiza (serializa o que receber; `errorResponse` troca por `erroGenerico` quando status>=500, cors.ts:283-285).

**O que acontece.** Um catch novo em qualquer edge que faça `return jsonResponse(req, { erro: (e as Error).message }, 500)` — ou até `{ stack: e.stack }` — publica mensagem interna/stack trace para o cliente e o guard imprime "OK: nenhuma exposicao". É a reabertura silenciosa do alerta de Code Scanning #13 (js/stack-trace-exposure) que esta guarda existe para travar. Prova por mutação (SOMENTE em /tmp, nada tocado no repo): `acharExposicoes` devolveu [] para os dois casos, e devolveu 1 achado para `errorResponse(req, e.message, 500)` — que, ironicamente, é o caminho que já sanitiza sozinho.

**Evidência.** scripts/ci/check-edge-error-exposure.mjs:217-226 — `const ehJsonResponse = chamada[0].startsWith("jsonResponse");` ... `const cincoXX = ehJsonResponse ? /^\s*5\d\d\b/u.test(args[1] ?? "") : ...` e `const vazaMensagem = ehErrorResponse ? args.some(...) : /\.message\b/u.test(corpo)` (corpo = args[0]); comentário contraditório em :42-43 ("No `jsonResponse` o status é o SEGUNDO argumento (`jsonResponse(corpo, 503, req)`)"). OUTRO LADO: supabase/functions/_shared/cors.ts:153 `export function jsonResponse(req: Request, data: unknown, status = 200): Response`. Chamadas reais com essa ordem: supabase/functions/whatsapp-webhook/index.ts:504, doc-parse/index.ts:501, workflow-engine-v2/index.ts:533, skill-harvester/index.ts:516, whatsapp-outbound/index.ts:367. (A forma antiga `(data,status)` só sobrevive em helpers LOCAIS: product-mockup/index.ts:46 e smolagent-runtime/index.ts:17 — é só essa que o guard entende.)

**Correção.** Tratar `jsonResponse` como o `errorResponse` já é tratado: varrer todos os argumentos para `.message`/`.stack` e para `\b5\d\d\b` sem assumir posição (ou detectar a ordem pelo primeiro argumento ser `req`). Manter a exceção ENVELOPES_DOCUMENTADOS olhando args[1] quando o primeiro argumento for `req`. Acrescentar ao .unit.mjs um caso com `jsonResponse(req, { erro: e.message }, 500)` para a regressão não voltar.

**Refutador.** Confirmei linha a linha e por mutação. scripts/ci/check-edge-error-exposure.mjs:217-226: `const ehJsonResponse = chamada[0].startsWith("jsonResponse")` e `cincoXX = ehJsonResponse ? /^\s*5\d\d\b/u.test(args[1] ?? "")`, `vazaMensagem = ... : /\.message\b/u.test(corpo)` com `corpo = args[0]` (:210). OUTRO LADO: supabase/functions/_shared/cors.ts:153 `export function jsonResponse(req: Request, data: unknown, status = 200)` — req primeiro; docs/pendencias/_regras-de-negocio.md:21 (RN-10) registra essa ordem como obrigatória; 97 call sites `jsonResponse(req,` nas edges (whatsapp-webhook/index.ts:495,504,509 conferidas). Mutação que eu mesmo rodei importando `acharExposicoes`: `jsonResponse(req, { erro: (e as Error).message }, 500)` → [] ; `jsonResponse(req, { stack: e.stack }, 500)` → [] ; `errorResponse(req, e.message, 500)` → 1 achado ; `jsonResponse({erro: e.message}, 500, req)` (ordem antiga) → 1 achado. Logo o guard só enxerga a ordem que o repo NÃO usa. Agravante real: docs/qa/05-PROGRESSO.md:124 usa o 'OK em 138 arquivos' desse guard como prova de que não há vazamento. CORREÇÃO DE GRAVIDADE: de critico para alto — varri as 89 edges com regex `jsonResponse\(\s*req,` procurando `.message`/`.stack` junto de 5xx no mesmo bloco: 0 ocorrências hoje. É falso-negativo latente do guard, não exposição ativa em produção.

### Guard de policy por inquilino: `IN\b` case-insensitive e `=` solto fazem o padrão INT-01 passar como "separada"

`scripts/ci/db-policy-tenant.mjs:53`

**Defeito.** `UID_COMPARADO = /auth\.uid\(\)\s*(=|<>|!=|IN\b)|(?:=|<>|!=|IN\b)[^\n]*auth\.uid\(\)/i` tenta exigir que `auth.uid()` seja COMPARADO a alguma coluna (o comentário das linhas 48-50 diz explicitamente que `auth.uid() IS NOT NULL` sozinho não separa, pois é o achado INT-01). Mas a 2a alternativa casa QUALQUER `=` que apareça antes de `auth.uid()` na mesma linha — e `pg_get_expr` devolve o predicado inteiro numa linha só. Pior: com a flag `i`, `IN\b` casa o final de identificadores comuns (`admin(`, `domain `, `origin `, `join `, `min `). Resultado: predicado cujo único controle é "estou logado" é classificado como `separada` e nunca vira violação.

**O que acontece.** Alguém cria `CREATE POLICY ... FOR SELECT USING ((is_published = true) AND (auth.uid() IS NOT NULL))` em tabela com dado de cliente. O job `DB Drift Check` (que importa `avaliar` em scripts/db-drift-check.mjs:39 e o executa em :262) classifica a policy como "com dono", imprime "✅ toda policy de leitura separa inquilino" e passa verde. Todo usuário autenticado lê as linhas de todos os clientes — exatamente o cenário INT-01 que a etapa 071 existe para impedir. Hoje 5 policies de produção (`ia_credito_colaborador/lancamento/pedido_extra/regra_admin` e `semantic_dictionary.admin_read_dictionary`, expr `is_workspace_admin(auth.uid())`) só não são acusadas porque o "in" de `admin(` casa `IN\b` — elas são legítimas, mas o guard não está verificando nada nelas.

**Evidência.** scripts/ci/db-policy-tenant.mjs:53 `const UID_COMPARADO = /auth\.uid\(\)\s*(=|<>|!=|IN\b)|(?:=|<>|!=|IN\b)[^\n]*auth\.uid\(\)/i;` vs. o contrato declarado em :48-50 ("`auth.uid() IS NOT NULL` sozinho NÃO separa — é o achado INT-01"). Mutação executada (node, importando o próprio módulo): `(auth.uid() IS NOT NULL)` -> VIOLACAO (correto); `((is_published = true) AND (auth.uid() IS NOT NULL))` -> separada (passa); `((status = 'ativo') AND (auth.uid() IS NOT NULL))` -> separada (passa); `(public_domain AND auth.uid() IS NOT NULL)` -> separada (passa, pelo "in" de `domain`); `is_workspace_admin(auth.uid())` -> separada (passa, pelo "in" de `admin`); `(created_by IS NOT NULL)` -> separada (passa, por COLUNA_DE_DONO em :52 só exigir a presença do nome). Outro lado do contrato: scripts/db-drift-check.mjs:262 `const polic = avaliar(policyRows, policyBaseline);` e :276-278 `if (failures.length) ... process.exit(1)`. Consulta read-only em produção (qdlnzopxrlsoljcrcmzv, pg_policy) confirmou as 5 policies `is_workspace_admin(auth.uid())` e que `scripts/ci/policy-tenant-baseline.json` tem `legado: []` — ou seja, nada ali as cobre.

**Correção.** Exigir que `auth.uid()` esteja em um dos lados de uma comparação, e não que exista um comparador em algum lugar da expressão: casar `auth\.uid\(\)\s*\)?\s*(=|<>|!=|\bIN\b)` ou `(=|<>|!=|\bIN\b)\s*\(?\s*(?:\(\s*SELECT\s+)?auth\.uid\(\)` (com `\b` nos dois lados de IN e sem depender da flag `i` para o `IN`), e tratar `auth.uid() IS NOT NULL` como não-separador mesmo quando há outros predicados. Para `COLUNA_DE_DONO` (:52), exigir a coluna em comparação (`\b(workspace_id|user_id|...)\s*(=|<>|!=|\bIN\b|=\s*ANY)`), não só a presença do nome. Acrescentar ao scripts/ci/db-policy-tenant.unit.mjs os casos `((x = true) AND (auth.uid() IS NOT NULL))`, `is_workspace_admin(auth.uid())` e `(created_by IS NOT NULL)` — o arquivo de teste hoje só cobre o INT-01 puro (:44-48), que é o único que o regex pega.

**Refutador.** Confere. Li scripts/ci/db-policy-tenant.mjs:53 `const UID_COMPARADO = /auth\.uid\(\)\s*(=|<>|!=|IN\b)|(?:=|<>|!=|IN\b)[^\n]*auth\.uid\(\)/i;` contra o contrato que o próprio arquivo declara em :48-50 ("`auth.uid() IS NOT NULL` sozinho NÃO separa — é o achado INT-01"). Rodei minha própria mutação importando `classificar` do módulo (baseline vazio, polcmd='r'): `(auth.uid() IS NOT NULL)` -> violacao; `((is_published = true) AND (auth.uid() IS NOT NULL))` -> separada; `((status = 'ativo') AND (auth.uid() IS NOT NULL))` -> separada; `(public_domain AND auth.uid() IS NOT NULL)` -> separada; `is_workspace_admin(auth.uid())` -> separada; `(created_by IS NOT NULL)` -> separada. Ou seja: basta um `=` qualquer na mesma linha do predicado (e `pg_get_expr` devolve tudo numa linha) para o único controle "estou logado" ser classificado como com dono. O outro lado do contrato bate: scripts/db-drift-check.mjs:39 importa `avaliar`, :262 `const polic = avaliar(policyRows, policyBaseline);` e :276-278 `if (failures.length) ... process.exit(1)` — então a classificação errada vira CI verde no check obrigatório `DB Drift Check`. Consulta read-only em produção (qdlnzopxrlsoljcrcmzv, pg_policy) devolveu as 5 policies `is_workspace_admin(auth.uid())` (`ia_credito_colaborador/lancamento/pedido_extra/regra` e `semantic_dictionary.admin_read_dictionary`) e scripts/ci/policy-tenant-baseline.json:4 tem `"legado": []` — nada ali as cobre. O teste scripts/ci/db-policy-tenant.unit.mjs só cobre o INT-01 puro (`'(auth.uid() IS NOT NULL)'`), o único caso que o regex pega.

### Ratchet de consulta sem limite não olha src/pages nem src/components — 24 consultas sem teto medidas hoje fora do escopo

`scripts/ci/unbounded-select-ratchet.mjs:29`

**Defeito.** SCAN_DIRS cobre só src/services, src/hooks e src/lib, com o comentário da linha 28 afirmando que "componente de tela nao fala com o banco". No repo isso é falso: páginas e componentes chamam supabase.from(...).select(...) direto. Rodando o próprio countUnbounded exportado pelo guard contra src/pages e src/components, dá 24 consultas de leitura sem limit/range/single. Nenhuma delas está no baseline (as 55 entradas / 96 consultas de scripts/ci/unbounded-select-baseline.json são todas de services/hooks/lib), então o ratchet nunca as congelou e uma listagem nova sem teto numa página passa verde.

**O que acontece.** Alguém adiciona `supabase.from('audit_log_v2').select('*')` numa página nova. O job `ratchets` (guards.yml:157) fica verde, a tela puxa a tabela inteira em produção e o guard que existe exatamente para isso não vê nada. Hoje já há 24 consultas nesse estado, invisíveis ao número que o guard imprime.

**Evidência.** scripts/ci/unbounded-select-ratchet.mjs:28-29 `// Consulta nasce em service, hook e lib; componente de tela nao fala com o banco.` / `const SCAN_DIRS = [join("src","services"), join("src","hooks"), join("src","lib")];`. Outro lado, medido com o próprio countUnbounded sobre src/pages+src/components: total 24, p.ex. src/pages/AgentInstalledSkillsPage.tsx=3, src/pages/PentestPage.tsx=2, src/pages/PostmortemsPage.tsx=2, src/components/evaluations/RAGASMetricsPanel.tsx=2. São chamadas reais do Supabase: src/pages/PentestPage.tsx:111 `.from('pentest_engagements')`, src/pages/BudgetsPage.tsx:83 `.from('budgets')`. Baseline: `Object.keys(baseline.arquivos).filter(k=>!/^src\/(services|hooks|lib)\//.test(k))` → []. Os testes do lote (scripts/ci/unbounded-select-ratchet.unit.mjs:79, 89) só criam fixtura em src/services, então a lacuna de escopo não aparece na suíte.

**Correção.** Acrescentar src/pages e src/components a SCAN_DIRS e regerar o baseline com --update-baseline no mesmo PR, para congelar as 24 que já existem sem barrar PR alheia.

**Refutador.** CONFERI tudo. scripts/ci/unbounded-select-ratchet.mjs:28-29: o comentário afirma `componente de tela nao fala com o banco` e SCAN_DIRS = services/hooks/lib. Rodei o próprio countUnbounded exportado pelo guard sobre src/pages+src/components: TOTAL 24, batendo com os números relatados (AgentInstalledSkillsPage.tsx=3, PentestPage.tsx=2, PostmortemsPage.tsx=2, RAGASMetricsPanel.tsx=2). São chamadas reais do Supabase, não `Array.from`: src/pages/PentestPage.tsx:109-112 `supabase.from('pentest_engagements').select('*').order(...)` sem limit/range. Baseline conferido: 55 entradas / 96 consultas, `Object.keys(...).filter(k=>!/^src\/(services|hooks|lib)\//.test(k))` → [] (nenhuma das 24 está congelada). Chamador conferido: .github/workflows/guards.yml:157. Não está documentado como decisão: docs/qa/05-PROGRESSO.md:739 e docs/auditoria-2026-12-14/detalhe/A4.md:66 descrevem a dívida só em services/hooks/lib, nunca mencionam que pages/components não são varridos.

## P2 — médio

### Deploy de edges passa valor de secret por argumento de linha de comando e esconde a falha com `|| echo`

`.github/workflows/edge-deploy.yml:72`

**Defeito.** O passo que antecede `bash scripts/deploy-edge-functions.sh` aplica 14 secrets de runtime com `npx --yes supabase secrets set "${name}=${value}"`: o valor vai no argv do processo, visível em `ps`/`/proc/<pid>/cmdline` para qualquer outro processo do runner (e para qualquer action de terceiros no mesmo job). Além disso o `|| echo "::warning::falha ao setar secret ${name}"` converte falha em aviso: o deploy segue e as edges sobem apontando para o valor antigo (ou nenhum), com o job verde. O script do lote (deploy-edge-functions.sh) está correto nesse ponto — lê SUPABASE_ACCESS_TOKEN do env e usa `set -euo pipefail` com contagem de FAILED e exit 1.

**O que acontece.** Token/secret rotacionado: `supabase secrets set OPENROUTER_API_KEY=...` falha (rede, token sem escopo), o passo registra só um `::warning::`, o deploy continua e as ~89 edges sobem com o secret desatualizado. O run fica verde e o sintoma só aparece em runtime (foi o padrão da etapa 104, citada no próprio comentário acima).

**Evidência.** .github/workflows/edge-deploy.yml:72-73 `npx --yes supabase secrets set "${name}=${value}" --remote=qdlnzopxrlsoljcrcmzv --yes \` + `|| echo "::warning::falha ao setar secret ${name}"` · chamado logo antes de :101 `run: bash scripts/deploy-edge-functions.sh` · contraste no script do lote: scripts/deploy-edge-functions.sh:4 `# Usage: SUPABASE_ACCESS_TOKEN=sbp_xxx bash ...` (segredo por env), :6 `set -euo pipefail`, :46-52 checa o exit do deploy por função e :60-62 `if [ "$FAILED" -gt 0 ]; then exit 1`

**Correção.** Passar o valor por stdin/env da CLI em vez de argv e trocar o `|| echo` por acumulação de falha com exit não-zero ao fim do passo (o mesmo padrão de FAILED que o deploy-edge-functions.sh já usa).

**Refutador.** Linhas conferidas verbatim: .github/workflows/edge-deploy.yml:72-73 `npx --yes supabase secrets set "${name}=${value}" --remote=qdlnzopxrlsoljcrcmzv --yes \` + `|| echo "::warning::falha ao setar secret ${name}"`, e :101 `run: bash scripts/deploy-edge-functions.sh` logo depois — 14 chamadas de apply_secret entre :82 e :99. O valor vai no argv do processo (legível em /proc/<pid>/cmdline), e a falha vira aviso sem exit não-zero. O contraste com o script do lote é verdadeiro: scripts/deploy-edge-functions.sh:6 `set -euo pipefail`, :46-52 checa o exit por função, :60-62 `if [ "$FAILED" -gt 0 ]; then exit 1`, e :4 documenta o token por env. DUAS RESSALVAS: (1) o achado é sobre um workflow, não sobre scripts/ — fora do escopo do lote, embora seja o chamador direto; (2) docs/qa/04-PLANO.md:8694 (etapa 104) já documenta e já corrigiu o ramo `else` (secret ausente pulado em silêncio), mas NÃO cobre o `|| echo` no ramo de FALHA nem a exposição no argv — essa parte é nova. Observação adicional minha: o valor já é interpolado no texto do script do passo (`apply_secret X "${{ secrets.X }}"`, :82-99), então o argv é uma de duas exposições, não a única.

### Ratchet de a11y não vê botão de ícone com `size` em expressão nem com filho `{...}`

`scripts/ci/a11y-button-name-ratchet.mjs:88`

**Defeito.** Duas condições erram o padrão real do repo: (1) `/size\s*=\s*["']icon["']/` exige aspas logo depois do `=`, então `size={cond ? 'icon' : 'sm'}` nunca é reconhecido como botão de ícone; (2) `hasVisibleText = innerContent.replace(/<[^>]+>/gu, "").trim().length > 0` (linha 106) conta as chaves de uma expressão JSX como "texto visível", então `<Button size="icon">{icone}</Button>` e `<Button size="icon">{loading ? <Spinner/> : <Trash/>}</Button>` são tratados como se tivessem rótulo. O mesmo teste de texto vale para SelectTrigger (linha 147) e TabsTrigger (linha 188).

**O que acontece.** Um dev escreve um botão de ícone sem `aria-label` em qualquer uma dessas três formas (as duas últimas são as mais comuns em React: o ícone vem por variável ou ternário) e o job `Ratchets` fica verde — o número de 274 violações não sobe e o botão vira mais um controle sem nome acessível, que é justamente a classe de defeito que o ratchet existe para travar. O padrão (1) já está no repo e serve de modelo de cópia.

**Evidência.** MUTAÇÃO EXECUTADA com `scanFile` importado de scripts/ci/a11y-button-name-ratchet.mjs:
`<Button size="icon" onClick={x}><Trash2 className="h-4 w-4" /></Button>`              -> DETECTADO (button-icon-no-accessible-name)
`<Button size={compact ? 'icon' : 'sm'} onClick={x}><Trash2 .../></Button>`            -> NAO DETECTADO
`<Button size="icon" onClick={x}>{icone}</Button>`                                     -> NAO DETECTADO
`<Button size="icon" onClick={x}>{carregando ? <Spinner /> : <Trash2 />}</Button>`     -> NAO DETECTADO
`<SelectTrigger>{valor}</SelectTrigger>`                                               -> NAO DETECTADO

scripts/ci/a11y-button-name-ratchet.mjs:88  `if (!/size\s*=\s*["']icon["']/u.test(tag)) continue;`
scripts/ci/a11y-button-name-ratchet.mjs:106 `const hasVisibleText = innerContent.replace(/<[^>]+>/gu, "").trim().length > 0;`
OUTRO LADO (padrão real no front): src/components/agents/traces/BookmarkButton.tsx:70 `size={variant === 'icon' ? 'icon' : 'sm'}` — esse tem `aria-label` (linha 76), então hoje não há violação escondida; o buraco é a próxima cópia.
OUTRO LADO (chamador): .github/workflows/guards.yml:151 `- run: node scripts/ci/a11y-button-name-ratchet.mjs`; baseline atual scripts/ci/a11y-button-name-baseline.json = 277, contagem medida agora = 274.

**Correção.** Em (1), aceitar também `size={...}` contendo `'icon'`/"icon" (`/size\s*=\s*(?:["']icon["']|\{[^}]*["']icon["'][^}]*\})/u`). Em (2), antes de medir "texto visível", remover as expressões JSX do conteúdo (`innerContent.replace(/\{[^{}]*\}/gu, '')`) além das tags, para que só texto literal conte como nome acessível.

**Refutador.** Mutação executada com `scanFile` importado de scripts/ci/a11y-button-name-ratchet.mjs, em raiz temporária: `<Button size="icon"><Trash2 /></Button>` -> DETECTADO; `<Button size={compact ? 'icon' : 'sm'}><Trash2 /></Button>` -> NÃO DETECTADO; `<Button size="icon">{icone}</Button>` -> NÃO DETECTADO; `<Button size="icon">{carregando ? <Spinner /> : <Trash2 />}</Button>` -> NÃO DETECTADO; `<SelectTrigger>{valor}</SelectTrigger>` -> NÃO DETECTADO. As linhas citadas conferem: :88 `if (!/size\s*=\s*["']icon["']/u.test(tag)) continue;` e :106 `const hasVisibleText = innerContent.replace(/<[^>]+>/gu, "").trim().length > 0;` (as chaves da expressão JSX sobram e contam como texto). Confirmei que hoje não há violação escondida: o único `size={...'icon'...}` do front é src/components/agents/traces/BookmarkButton.tsx:70, e ele tem `aria-label` na linha 76 — gap latente, não falso verde atual. Contraprova de que o detector funciona no padrão real: `<SelectTrigger><SelectValue /></SelectTrigger>` -> DETECTADO. Chamador: .github/workflows/guards.yml:151.

### Guard da trilha audit_log só enxerga funções `public.`: 31 definições (28 em `internal`) ficam fora, e INSERT sem lista de colunas escapa

`scripts/ci/audit-log-trilha-particionada.unit.mjs:27`

**Defeito.** `DEF_FUNCAO` exige literalmente `FUNCTION\s+public\.(\w+)`: função criada em outro schema (ou sem schema) não entra em `definicoes()` e nenhum dos dois testes a examina. E `INSERT_LOG_LEGADO` exige `audit_log\s*\(`, ou seja, lista de colunas explícita: `INSERT INTO public.audit_log VALUES (...)` passa batido. O comentário do arquivo (linhas 19-20) promete o contrário: "funcao que grave em `audit_log` nao pode existir".

**O que acontece.** Uma função nova `internal.<nome>` (há 28 delas nas migrations, várias chamadas por pg_cron) que registre auditoria em `public.audit_log` é mergeada verde. Em produção o INSERT bate no trigger `trg_audit_log_partition`, que roda DDL e aborta com 55006 quando vem de dentro de função/RPC — a falha que a etapa 061 documentou e este teste existe para impedir. Mesmo efeito para qualquer função `public.` que escreva sem lista de colunas.

**Evidência.** MUTAÇÃO EXECUTADA com as regexes copiadas tal e qual de scripts/ci/audit-log-trilha-particionada.unit.mjs:25 e :27:
REPROVA   public + lista de colunas (caso coberto)        (funcoes vistas: 1)
PASSA     public SEM lista de colunas                     (funcoes vistas: 1)
PASSA     schema internal                                 (funcoes vistas: 0)
PASSA     sem schema                                      (funcoes vistas: 0)

Superfície real medida nas migrations (mesmo parse, com o schema liberado):
- funções vistas pelo guard (`public.<nome>`): 240
- funções vistas com qualquer schema: 271  -> 31 nomes fora do alcance
- destes: 28 em `internal.` (ex.: internal.dispatch_security_alert_to_slack, internal.detect_slo_breach_and_alert), 2 sem schema (`check_rate_limit`, `cleanup_rate_limit_entries`), 1 `pg_temp.wrap_auth`
- hoje nenhuma delas grava em audit_log legado, então o teste passa (6/6) — o buraco é latente, não um falso verde atual

scripts/ci/audit-log-trilha-particionada.unit.mjs:25 `const INSERT_LOG_LEGADO = /INSERT\s+INTO\s+(?:public\.)?audit_log\s*\(/i;`
scripts/ci/audit-log-trilha-particionada.unit.mjs:27 `const DEF_FUNCAO = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.(\w+)\s*\(...`
OUTRO LADO (chamador): .github/workflows/guards.yml:129 `run: node --test scripts/ci/*.unit.mjs ...` (job `testes-dos-guards`).

**Correção.** Em `DEF_FUNCAO`, aceitar schema opcional e qualificado: `FUNCTION\s+(?:(\w+)\.)?(\w+)` (guardando o schema na chave do Map, para que `internal.f` e `public.f` não colidam). Em `INSERT_LOG_LEGADO`, trocar `\s*\(` por `\b(?!_)` para pegar também o INSERT sem lista de colunas, mantendo a exclusão de `audit_log_v2`.

**Refutador.** Mutação executada com as regexes copiadas de scripts/ci/audit-log-trilha-particionada.unit.mjs:25 e :27: `public` + lista de colunas -> REPROVA (1 função vista); `public` SEM lista de colunas (`INSERT INTO public.audit_log VALUES (...)`) -> PASSA; schema `internal` -> PASSA (0 funções vistas); sem schema -> PASSA (0 vistas). As linhas citadas dizem o que o achado afirma: :27 `FUNCTION\s+public\.(\w+)` e :25 `audit_log\s*\(`. Medi a superfície real nas migrations com o mesmo parse: 240 funções vistas pelo guard contra 271 com schema livre — 31 fora do alcance, sendo 28 `internal.` (ex.: internal.ensure_monthly_partitions, internal.capture_perf_snapshot), 2 sem schema (check_rate_limit, cleanup_rate_limit_entries) e 1 pg_temp. Também confirmei que hoje NENHUMA delas grava em `audit_log` legado (filtro por INSERT no corpo das 31 = lista vazia), então não há falso verde atual: o buraco é latente, e o comentário :19-20 do próprio arquivo promete cobertura maior do que entrega. Chamador conferido: .github/workflows/guards.yml:129 `node --test scripts/ci/*.unit.mjs ...`.

### Guard do bundle: o único incidente que ele cita (variável de ambiente errada) é indetectável no build do CI

`scripts/ci/check-bundle-secrets.mjs:2`

**Defeito.** O guard existe por causa de um incidente de injeção de `service_role` pela variável de ambiente errada (linhas 2-4). Mas o job que o executa builda o `dist/` deliberadamente SEM nenhum `VITE_*`. Sem as variáveis, o Vite substitui `import.meta.env.VITE_*` por undefined: nenhuma chave pode entrar no bundle, qualquer que seja a fiação. A varredura do CI só consegue pegar chave escrita literalmente no fonte (que gitleaks e o check-supabase-url-import-meta já cobrem), nunca a classe de falha nomeada. E o bundle de produção quem builda é a Vercel, com as variáveis reais e sem este guard.

**O que acontece.** Alguém troca `VITE_SUPABASE_PUBLISHABLE_KEY` por uma variável que carrega a service_role no painel da Vercel. O CI buildaria sem variável nenhuma, varreria o dist sem chave e imprimiria 'OK: nenhum JWT service_role no bundle'; o merge publica em produção um bundle com a chave servida ao navegador — exatamente o incidente de 20/08 citado no cabeçalho.

**Evidência.** scripts/ci/check-bundle-secrets.mjs:2-4 `// Guarda que o bundle publicado (dist/) nao expoe o JWT service_role ... a variavel de ambiente errada / injetou a chave service_role no bundle`; .github/workflows/guards.yml:172-178 `# Sem secret nenhum: o guard procura JWT de service_role no dist/, e um build sem / # VITE_* produz o mesmo bundle para esse efeito.` + `run: npm run build` + `run: node scripts/ci/check-bundle-secrets.mjs`; o próprio script admite a lacuna em :24-25 `Pós-deploy (opcional no cartao): rodar a mesma varredura no site publicado. / Nao implementado aqui de proposito`

**Correção.** Rodar a varredura contra o artefato que vai ao ar: ou um passo pós-deploy que baixa os .js do domínio publicado e passa pelo mesmo `varrer()`, ou um build no CI com as mesmas variáveis do projeto da Vercel. Sem isso, o passo prova apenas que ninguém colou a chave no fonte, e a mensagem de OK deveria dizer só isso.

**Refutador.** Confirmado nos dois lados. check-bundle-secrets.mjs:2-4 nomeia o incidente ('a variavel de ambiente errada injetou a chave service_role no bundle'); .github/workflows/guards.yml:172-178 (job `segredos`) roda `npm run build` sem nenhum `VITE_*` no env do job — o comentário :172-174 afirma que 'um build sem VITE_* produz o mesmo bundle para esse efeito', o que é falso justamente para a classe de falha citada: sem a variável definida o Vite substitui import.meta.env.VITE_* por undefined, então nenhuma chave vinda de env entra no dist varrido. O bundle de produção é o da Vercel (AGENTS.md §Serviços: 'merge em `main` publica produção na Vercel'), que não passa por este guard; o único build do CI com as variáveis reais é o job `build` do ci.yml:338-340, que roda `npm run check:bundle` (tamanho), não este script. Baixei de 'alto' para 'medio': o guard não é inútil — ainda pega chave literal que chegue ao dist por fonte ou dependência, onde gitleaks/check-supabase-url-import-meta não olham o artefato — e não há evidência de exposição ativa hoje.

### Guard de validação das edges: o portão 'sem baseline' é satisfeito por um z.object decorativo e escapa com req.clone().json()/arrayBuffer()

`scripts/ci/check-edge-validation.mjs:48`

**Defeito.** O BLOQUEIO duro ('nenhum endpoint fica sem validação', sem baseline) decide `temSchema` por qualquer ocorrência de `/\.safeParse\s*\(/`, `/\bz\.object\s*\(/` ou `/Contracts\./` no arquivo inteiro (linha 48) — inclusive um schema que valida só a RESPOSTA. E `leCorpo` (linhas 36-45) só reconhece `req.json(`/`req.text(`/`req.formData(` grudados em `req`/`request`: quem lê o corpo por `req.clone().json()` ou `req.arrayBuffer()` não é nem classificado como endpoint que lê corpo, logo não entra em nenhum dos dois portões.

**O que acontece.** Mutação executada com o `scan()` real contra uma árvore sintética (4 edges): `await req.json()` cru → BLOQUEIO (correto); `await req.clone().json()` com `document_id` indo direto para `.eq()` → `leCorpo:false`, passa verde; `await req.arrayBuffer()` + `JSON.parse` → `leCorpo:false`, passa verde; `await req.json()` sem validação + um `z.object` de resposta + um `validationErrorResponse(req, ...)` → `temSchema:true, canonico:true`, verde nos dois portões. Ou seja: a regressão exata que originou o guard (`rag-embed-backfill`, `document_id` do corpo sem checar uuid, citado nas linhas 9-10) volta a passar se escrita em qualquer dessas formas. Hoje nenhuma edge usa esses padrões (as 6 que leem corpo usam `parseBody`), então é brecha latente, não dívida ativa.

**Evidência.** scripts/ci/check-edge-validation.mjs:48 `const TEM_SCHEMA = [/\bparseBody\s*\(/, /\.safeParse\s*\(/, /\bz\.object\s*\(/, /Contracts\./];` e :36-45 `LE_CORPO` (só `\breq(?:uest)?\.json\s*\(` etc.); saída da mutação via `scan('/tmp/.../fx')`: `evasao-clone → leCorpo:false`, `evasao-arraybuffer → leCorpo:false`, `canonico-decorativo → temSchema:true, canonico:true`, `BLOQUEIOS: ['baseline']` (só o caso trivial); lado real: `grep -rln "req.json()" --include=index.ts supabase/functions/` → 6 edges, todas com `parseBody(` exceto datahub-mcp-server (safeParse)

**Correção.** Casar o padrão real de leitura (`\breq(?:uest)?\b[^;\n]*\.(json|text|formData|arrayBuffer|blob)\s*\(`, cobrindo `.clone()`) e exigir que a marca de schema esteja ligada ao corpo (`parseBody(`/`safeParse(` sobre a variável do corpo), não qualquer `z.object` do arquivo. Mesma classe do bug já corrigido no check-edge-error-exposure (guards.yml:224-225).

**Refutador.** Reproduzi a mutação eu mesmo, importando o `scan()` real de scripts/ci/check-edge-validation.mjs sobre uma árvore sintética em /tmp/claude-0/s/166833499375/scratchpad/fx (4 edges): `cru` (await req.json() sem schema) → leCorpo:true, temSchema:false, BLOQUEIOS:['cru'] (correto); `evasao-clone` (await req.clone().json() com b.document_id indo direto para .eq()) → leCorpo:false, passa; `evasao-arraybuffer` (await req.arrayBuffer() + JSON.parse) → leCorpo:false, passa; `canonico-decorativo` (await req.json() cru + um z.object só de resposta + validationErrorResponse) → temSchema:true, canonico:true, passa nos dois portões. Saída final: BLOQUEIOS ['cru'], FORA []. Bate com o código: :36-45 exige `.json/.text/.formData` grudados em `req`/`request` (`\breq(?:uest)?\.json\s*\(`), sem cobrir `.clone()` nem `arrayBuffer`; :48 aceita qualquer `z.object(` do arquivo como marca de schema; :104-105 combinam essas marcas no arquivo inteiro. Mantenho 'medio': é brecha latente — hoje nenhuma edge usa esses padrões — e o portão duro ainda pega a forma trivial.

### Guard do pin do zod só enxerga esm.sh/zod@ — npm:zod@, deno.land e esm.sh/v135 passam verdes (o próprio repo documenta o furo)

`scripts/ci/check-edge-zod-pin.mjs:41`

**Defeito.** scan() procura literalmente a substring 'esm.sh/zod@'. Qualquer outra forma de importar zod numa edge Deno é invisível: `npm:zod@3.23.8`, `https://deno.land/x/zod@v3.23.8/mod.ts`, `https://esm.sh/v135/zod@3.23.8`, `jsr:@zod/zod`. Como check() só itera o que scan() achou, zero achados = zero violações = exit 0 anunciando "zod pinado uma vez só". O repo já sofreu exatamente isso e corrigiu a edge, mas não o guard.

**O que acontece.** Uma edge nova escreve `import { z } from 'npm:zod@3.23.8'` (versão dentro da faixa do GHSA-mrhx-c7xc-m3w5). O passo `node scripts/ci/check-edge-zod-pin.mjs` do job `segredos` passa verde e a edge sobe no merge com a versão vulnerável. Mutação executada: criei 4 arquivos .ts (npm:, deno.land, esm.sh/v135 e esm.sh/zod@) e chamei scan()+check() do guard — só o último apareceu; os três primeiros deram achados: [] e violacoes: [].

**Evidência.** scripts/ci/check-edge-zod-pin.mjs:41 `const i = texto.indexOf('esm.sh/zod@', pos);`. Outro lado, o repo descrevendo o mesmo furo: supabase/functions/slack-agent-notify/index.ts:68-70 `// e importando o zod por \`npm:\` na versão 3.23.8 — dentro da faixa do / GHSA-mrhx-c7xc-m3w5, que o guard check-edge-zod-pin.mjs não pegava porque só / olhava import por URL do esm.sh.` A edge foi corrigida; o guard continua com o mesmo indexOf. Chamador: .github/workflows/guards.yml:192 `node scripts/ci/check-edge-zod-pin.mjs`. Os testes do lote (scripts/ci/check-edge-zod-pin.unit.mjs) só alimentam check() com objetos {arquivo,versao} prontos, nunca exercitam scan(), então o furo não é testável pela suíte atual.

**Correção.** Trocar o indexOf por um regex que cubra as formas de especificador do Deno (`(?:esm\.sh(?:/v\d+)?/|npm:|jsr:@?zod/|deno\.land/x/)zod@v?([0-9][0-9.]*)`) e exigir que _shared/validation.ts tenha pelo menos um pin (hoje, se ele deixar de pinar, o guard imprime "nenhum" e sai 0).

**Refutador.** CONFERI e reproduzi a mutação. scripts/ci/check-edge-zod-pin.mjs:41 `texto.indexOf('esm.sh/zod@', pos)`. Criei 4 arquivos .ts no scratchpad e chamei scan()+check() do próprio guard, um por vez: `npm:zod@3.23.8` → achados [] / violacoes []; `deno.land/x/zod@v3.23.8` → [] / []; `esm.sh/v135/zod@3.23.8` → [] / []; `esm.sh/zod@3.23.8` → 2 violações. Outro lado conferido: supabase/functions/slack-agent-notify/index.ts:66-70 documenta o mesmo furo já ocorrido ('importando o zod por npm: na versão 3.23.8 ... que o guard check-edge-zod-pin.mjs não pegava'); supabase/functions/_shared/validation.ts:1 pina `https://esm.sh/zod@4.6.6`, então hoje o guard mede 1 achado e sai 0 legitimamente. Chamador: .github/workflows/guards.yml:192. Nenhum outro especificador hoje (grep por npm:zod|deno.land/x/zod|jsr:.*zod|esm.sh/v[0-9]*/zod em supabase/functions/ → vazio), logo é furo latente, mas é exatamente a violação que o guard existe para pegar.

### check-env-vars não enxerga import.meta.env['VITE_X'] — a forma que o próprio repo usa

`scripts/ci/check-env-vars.mjs:136`

**Defeito.** O guard só procura a string literal `import.meta.env.` (acesso por ponto) e lê o nome caractere a caractere a partir dali (linhas 136-146). Acesso por colchete — `import.meta.env['VITE_X']` / `import.meta.env["VITE_X"]` — e acesso por chave dinâmica (`import.meta.env[key]`) nunca produzem ocorrência, então `encontrarNaoDeclaradas` não tem o que comparar com o .env.example e o passo de CI sai verde.

**O que acontece.** Alguém escreve `import.meta.env['VITE_SUPABASE_ANON_KEY']` (exatamente o bug ENV-01 que motivou o guard, citado no cabeçalho do arquivo linhas 83-88). O build fica verde, `Guards / Segredos` passa, o bundle sai com `apikey: void 0` e a tela manda requisição sem credencial em produção. A forma por colchete não é hipotética: src/config/env.ts já a usa em três pontos, inclusive para a variável que decide qual projeto Supabase o front aponta.

**Evidência.** GUARD — scripts/ci/check-env-vars.mjs:136 `let idx = linha.indexOf('import.meta.env.');` (e :150 `idx = linha.indexOf('import.meta.env.', idx + 1);`). OUTRO LADO — src/config/env.ts:90 `(import.meta.env['VITE_SUPABASE_PROJECT_ID'] as string | undefined) || 'qdlnzopxrlsoljcrcmzv'`; src/config/env.ts:17 `const value = import.meta.env[key] as string | undefined;`; src/config/env.ts:33 `return OBRIGATORIAS.filter((chave) => !import.meta.env[chave]);`. WIRING — .github/workflows/guards.yml:196 `run: node scripts/ci/check-env-vars.mjs`. MUTAÇÃO (raiz temporária, .env.example só com VITE_SUPABASE_URL): com `import.meta.env['VITE_NAO_DECLARADA']` + `import.meta.env["VITE_OUTRA_NAO_DECLARADA"]` → saída `[check-env-vars] OK: todas as 1 variaveis VITE_* lidas em src/ estao no .env.example`, exit=0; trocando só para a forma com ponto `import.meta.env.VITE_NAO_DECLARADA` → `[check-env-vars] FALHOU`, exit=1. Mesmo arquivo, mesma variável: a reprovação depende só da sintaxe de acesso.

**Correção.** Em `usoVarEnv`, casar também `import.meta.env` seguido de `['NOME']`/["NOME"] (regex única cobrindo `import\.meta\.env(?:\.([A-Za-z0-9_]+)|\[\s*['\"]([A-Za-z0-9_]+)['\"]\s*\])`) e reportar como NÃO VERIFICADO (exit 2) o acesso por chave dinâmica `import.meta.env[<identificador>]`, que nenhum casamento textual resolve — hoje ele some sem aviso.

**Refutador.** Conferi a linha citada e reproduzi a mutação eu mesmo. scripts/ci/check-env-vars.mjs:56 `let idx = linha.indexOf('import.meta.env.');` e :70 `idx = linha.indexOf('import.meta.env.', idx + 1);` (o achado cita 136/150, numeração errada, mas o código é esse e diz o que o achado afirma) — a varredura de nome em :60-66 parte só da forma com ponto. Mutação minha, raiz temporária com .env.example só com VITE_SUPABASE_URL: com `import.meta.env['VITE_NAO_DECLARADA']` + `import.meta.env["VITE_OUTRA"]`, usoVarEnv devolveu [] e encontrarNaoDeclaradas [] (verde); trocando a MESMA variável para `import.meta.env.VITE_NAO_DECLARADA`, devolveu [{nome:VITE_NAO_DECLARADA, usos:['src/a.ts:1']}] (reprova). Outro lado confirmado: src/config/env.ts:90 usa `import.meta.env['VITE_SUPABASE_PROJECT_ID']` e :17/:33 usam chave dinâmica. Wiring confirmado: .github/workflows/guards.yml:196 `run: node scripts/ci/check-env-vars.mjs`. Baixei a gravidade de alto para medio: hoje não há violação escondida — VITE_SUPABASE_PROJECT_ID está declarada em .env.example:12, e as chaves dinâmicas de env.ts:33 vêm de OBRIGATORIAS (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY), ambas em .env.example:10-11. É furo de cobertura latente do guard, não quebra em produção agora.

### check-pr-workflow-secrets não reconhece gatilho de PR indentado com 4 espaços nem on: entre aspas

`scripts/ci/check-pr-workflow-secrets.mjs:23`

**Defeito.** hasPullRequestTrigger só considera o bloco quando a linha é exatamente `on:` (regex `^on:\s*(?:#.*)?$`, linha 14) e a chave está com exatamente 2 espaços (`^\s{2}pull_request`, linha 23). YAML aceita 4 espaços e aceita `'on':`/`"on":` (forma comum justamente porque YAML 1.1 lê `on` como booleano). Em ambos os casos a função devolve false e findPullRequestSecretLeaks sai de cara com [] (linha 139) — o workflow inteiro deixa de ser inspecionado, com secret privilegiado e tudo.

**O que acontece.** Alguém cria um workflow novo com `on:` e `    pull_request:` em 4 espaços e um `${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}` num step. O guard devolve zero violações. Mutação executada: `hasPullRequestTrigger('on:\n    pull_request:\n...')` → false e `findPullRequestSecretLeaks(...)` → []; com `'on':` em vez de `on:` o resultado é o mesmo.

**Evidência.** scripts/ci/check-pr-workflow-secrets.mjs:14 `const onIndex = lines.findIndex((line) => /^on:\s*(?:#.*)?$/u.test(line));`, linha 23 `if (/^\s{2}pull_request(?:_target)?:/u.test(line)) return true;`, linha 139 `if (!hasPullRequestTrigger(source)) return [];`. Os testes do lote só cobrem a forma de 2 espaços e a inline (scripts/ci/check-pr-workflow-secrets.unit.mjs:14-16). Os 7 workflows atuais usam 2 espaços (ci.yml:16, guards.yml:18, codeql.yml:10, dependency-review.yml:9, automation-local.yml:9, release-drafter.yml:14), então o furo é latente, não uma violação de hoje.

**Correção.** Aceitar `^\s+pull_request...` dentro do bloco (qualquer indentação consistente) e reconhecer `on:` entre aspas; ou parsear o YAML de verdade (o repo já tem dependência capaz disso no CI).

**Refutador.** CONFERI e reproduzi a mutação. scripts/ci/check-pr-workflow-secrets.mjs:14 `/^on:\s*(?:#.*)?$/u` e :23 `/^\s{2}pull_request(?:_target)?:/u` (sem âncora de fim, então 4 espaços não casam); :139 `if (!hasPullRequestTrigger(source)) return []`. Montei um workflow com `on:` + `    pull_request:` (4 espaços) e `${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}` num step: hasPullRequestTrigger=false, findPullRequestSecretLeaks=[] e também findPushSecretLeaks=[] (nenhuma das duas rotas pega); a mesma coisa com 2 espaços → 1 violação na linha 9; com `'on':` → false/[]. Chamador: .github/workflows/guards.yml:241. Ajuste factual no achado: ele diz '7 workflows atuais', eu contei pelo menos 11 .yml em .github/workflows/ — todos com 2 espaços (conferido um a um), então o furo é latente, como o próprio achado admite.

### Guard de VITE_SUPABASE_* escreve violação só em stderr; o workflow captura stdout, então o relatório de achados herdados fica vazio justamente quando há dívida

`scripts/ci/check-supabase-url-import-meta.mjs:159`

**Defeito.** Quando há violações o script imprime tudo com `console.error` (:159-163) e sai 1; quando está limpo imprime a linha de OK com `console.log` (:166). O step do workflow redireciona apenas stdout para o arquivo de relatório (`| tee relatorio-env.txt`), e o step "Resumo" publica esse arquivo no summary do run. O job é informativo por desenho (`continue-on-error: true`), então o exit 1 é irrelevante — o único produto do step é o relatório, e ele sai vazio.

**O que acontece.** O job `achados-herdados` existe para que o número de leituras de `VITE_SUPABASE_*` em src/ "seja visível e caia" (guards.yml:220-221, que registra 52 leituras medidas em 09/11). Com 58 linhas de violação hoje, `relatorio-env.txt` é criado com 0 bytes e o summary do run mostra um `<details>` vazio. O dono olha o resumo, não vê nada, e conclui que não há dívida — o inverso do que o job promete. Se a dívida for zerada, aí sim o relatório ganha conteúdo (a linha de OK).

**Evidência.** scripts/ci/check-supabase-url-import-meta.mjs:158-166: `if (violacoes.length > 0) { console.error('VIOLACAO: ...'); for (const v of violacoes) console.error(...); console.error(...); process.exit(1); } console.log('OK: ...')`. Outro lado: .github/workflows/guards.yml:237 `run: node scripts/ci/check-supabase-url-import-meta.mjs | tee relatorio-env.txt` e :242-250 (step `Resumo`, `for f in relatorio-env.txt relatorio-secrets.txt; do [ -f "$f" ] || continue; echo "<details><summary>$f</summary>"`). Execução no repo: `node scripts/ci/check-supabase-url-import-meta.mjs >out 2>err` -> exit 1, stdout 0 bytes, stderr 58 linhas (a 1a: `VIOLACAO: src/ lê VITE_SUPABASE_URL ou VITE_SUPABASE_PUBLISHABLE_KEY via import.meta.env`; a 2a violação listada: `src/components/agent-builder/AgentPlayground.tsx:86`).

**Correção.** Trocar os `console.error` do bloco de violação (:159-163) por `console.log` (o exit 1 continua marcando a falha para quem usa o código de saída), ou mudar o step do workflow para `... 2>&1 | tee relatorio-env.txt`. A primeira opção é o diff mínimo e mantém o guard utilizável nos dois modos.

**Refutador.** Confere nos dois lados. scripts/ci/check-supabase-url-import-meta.mjs:158-166: o bloco de violação usa `console.error` (cabeçalho, cada violação e o total) e `process.exit(1)`; só a linha de OK (:166) vai para `console.log`. Executei eu mesmo com os fluxos separados: exit 1, stdout 0 bytes, stderr 58 linhas (1a: `VIOLACAO: src/ lê VITE_SUPABASE_URL ou VITE_SUPABASE_PUBLISHABLE_KEY via import.meta.env`). .github/workflows/guards.yml:237 `run: node scripts/ci/check-supabase-url-import-meta.mjs | tee relatorio-env.txt` redireciona só stdout, então `relatorio-env.txt` nasce com 0 bytes; o step `Resumo` (:242-250) faz `[ -f "$f" ] || continue` e `head -60 "$f"`, publicando um `<details>` vazio no summary. O job é `continue-on-error: true` (guards.yml:226) e o step também (:236), então o exit 1 não marca nada — o relatório é o único produto. Confirmei que nada mais consome a saída do CLI: a única referência em workflow é guards.yml:237 (o .unit.mjs importa as funções, não o stdout).

### O guard de cobertura de UI nunca roda no CI — e a config afirma que roda

`scripts/ci/check-ui-coverage.mjs:312`

**Defeito.** Nenhum workflow executa `node scripts/ci/check-ui-coverage.mjs`. O unico lugar que o cita em CI e o glob `node --test scripts/ci/*.unit.mjs` (guards.yml:129), que roda apenas o arquivo de testes — e esse teste NAO exercita a comparacao real: o caso "repo real" (check-ui-coverage.unit.mjs:230-250) so confere que toda chave da baseline ainda existe no inventario, que `meta.max_gaps_conhecidos` bate com a contagem de gaps e que gaps<=1. A funcao `check()` com os objetos realmente citados por modulo alcancavel (o que reprova objeto novo sem tela) nunca e chamada em CI.

**O que acontece.** Sobe uma edge nova em supabase/functions/ (ou uma tabela nova entra no types.ts) sem nenhuma pagina que a chame e sem entrada na baseline. O objeto entra no inventario; todas as chaves ja existentes continuam existindo; gaps continua 1. Resultado: `Testes dos proprios guards` fica verde, nenhum job reprova, e o repo volta exatamente ao modo que o cabecalho do guard diz ter vindo corrigir ("o arquivo existe" passando por "esta entregue"). Rodei o guard a mao agora: 524 objetos, 93 sem tela — ninguem ve esse numero no CI.

**Evidência.** scripts/ci/check-ui-coverage.mjs:312 `if (process.argv[1] && process.argv[1].endsWith('check-ui-coverage.mjs')) main();` — main() so roda por invocacao direta. | `grep -rn "ui-coverage" .github/` => nenhum resultado (os unicos hits do repo sao scripts/automation.config.json, o proprio .mjs, o .unit.mjs e a baseline). | guards.yml:129 `run: node --test scripts/ci/*.unit.mjs scripts/edge-deploy/*.unit.mjs scripts/sync-dependabot-findings.unit.mjs`. | ci.yml nao tem nenhum `run: node scripts/ci/check-ui-coverage.mjs` (grep de todos os `run:` do arquivo). | Mentira registrada: scripts/automation.config.json:803 `"reason": "... Executado no job de guards do ci.yml. ..."`. | check-ui-coverage.unit.mjs:230-250 — o teste de repo real nao chama `objetosCitados`/`modulosAlcancaveis` contra a baseline.

**Correção.** Adicionar ao job `segredos` (ou `ratchets`) de .github/workflows/guards.yml um passo `- name: Cobertura de UI sobre o backend / run: node scripts/ci/check-ui-coverage.mjs`, e corrigir o `reason` do registro legacy-5c1f0a7e9b2d4a83 em scripts/automation.config.json para apontar o job que de fato o executa.

**Refutador.** Conferi os dois lados. scripts/ci/check-ui-coverage.mjs:312 `if (process.argv[1] && process.argv[1].endsWith('check-ui-coverage.mjs')) main();` — main() só por invocação direta. `grep -rn "ui-coverage" .github/` => rc=1, nenhum resultado; os únicos hits do repo são scripts/automation.config.json, o .mjs, o .unit.mjs, a baseline e graphify-out/. guards.yml:129 roda só `node --test scripts/ci/*.unit.mjs ...`. O reason mentiroso existe: automation.config.json registrations[95].reason = "... Executado no job de guards do ci.yml. ...". Rodei o guard: "Cobertura de UI: 431/524 ... 93 sem tela — 1 gap(s) (teto 1)", exit=0. Corrijo a gravidade de critico para medio: o teste que roda no CI (check-ui-coverage.unit.mjs:238-249) ainda trava parte do ratchet — baseline citando objeto inexistente, teto≠gaps e gaps>1 reprovam; o que escapa é só objeto NOVO sem tela e sem entrada (check()/objetosCitados nunca são chamados contra o repo real), e o efeito é dívida de cobertura invisível, não falha de produção.

### O guard de resolucao de workspace so ve `from('workspace_members')` com aspas simples e numa linha so

`scripts/ci/check-workspace-resolution.mjs:30`

**Defeito.** `ALVO` e a string literal `from('workspace_members')`. Uma copia com aspas duplas, com crase, ou com a chamada quebrada em varias linhas (formato que o proprio Prettier produz com printWidth 100, e que o proprio teste unitario usa no fixture da linha 5) nao casa — e a quebra de linha so casa porque ali o `.from('workspace_members')` cai inteiro numa linha.

**O que acontece.** A 11a copia do bloco entra como `await supabaseExternal.from("workspace_members").select('workspace_id').eq('user_id', id).limit(1)`. O guard passa verde, o `.limit(1)` sem `order()` volta a ser nao-deterministico entre multiplos workspaces, e o usuario de dois workspaces ve dados do workspace errado. Nao e hipotese de estilo: nao ha gate de formatacao no CI (prettier so existe no lint-staged do pre-commit local, `grep -rn prettier .github/workflows/` => nada) e ja existe string de tabela com aspas duplas versionada em src/services.

**Evidência.** scripts/ci/check-workspace-resolution.mjs:30 `const ALVO = "from('workspace_members')";` e :59 `if (!linha.includes(ALVO)) return;`. | Mutacao executada contra `linhasProibidas`: aspas simples => [1]; aspas duplas => []; crase => []; `.from(\n  'workspace_members',\n)` => []. | Prova de que aspas duplas chegam na main: src/services/drDrillService.ts:62 `target_tables: ["agents", "agent_traces", "workspaces", "workspace_members"],`. | package.json:48-52 prettier so em lint-staged (hook local); nenhum workflow roda prettier --check. | O guard irmao tem o mesmo limite: src/test/workspace-sem-filtro-usuario.test.ts:35 `/from\( ?'workspace_members' ?\)/`.

**Correção.** Trocar o `includes` por regex tolerante a aspas e quebra, ex. `/\.from\(\s*['"\`]workspace_members['"\`]\s*\)/u`, aplicada ao conteudo inteiro (mapeando offset para linha) em vez de linha a linha.

**Refutador.** Mutação rodada contra a função exportada (/tmp/claude-0/s/166833499375/scratchpad/mut2.mjs): aspas simples => [1]; aspas duplas => []; crase => []; `.from(\n  'workspace_members',\n)` => []. Linhas conferem: :30 `const ALVO = "from('workspace_members')";` e :59 `if (!linha.includes(ALVO)) return;`. O contra-argumento "prettier normaliza" não salva: .prettierrc tem singleQuote=true mas `grep -rn prettier .github/workflows/` não devolve nada (prettier só em lint-staged, hook local, e a escrita neste repo é por MCP github_push_files), e aspas duplas versionadas na main existem — src/services/drDrillService.ts:62 `target_tables: ["agents", "agent_traces", "workspaces", "workspace_members"],`. Este guard é bloqueante (guards.yml:193-194), então a perda é real.

### typecheck-ratchet acusa erro ANTIGO como novo quando uma linha vizinha muda — reprova o check obrigatório Ratchets

`scripts/ci/typecheck-ratchet.mjs:205`

**Defeito.** O match roda em duas fases. A fase 1 exige chave + contextHash igual; a fase 2 (multiset puro, que o comentário das linhas 141-144 diz existir justamente para o erro continuar sendo "o mesmo" quando outra edição desloca a linha) é desligada para toda ocorrência que TENHA contextHash: `matchPhase(..., (issue) => issue.contextHash ? null : issueKey(issue))`. O contextHash é hash da linha + vizinhas NÃO-VAZIAS, então inserir/alterar qualquer linha adjacente muda a âncora dos dois lados e o erro conhecido sai como `added`. As 14 entradas do baseline têm contextHash (nenhuma cai no fallback), e 13 delas estão em src/components/knowledge/RichEditor.tsx.

**O que acontece.** PR que toca src/components/knowledge/RichEditor.tsx (ex.: insere uma linha acima de uma das 13 chamadas `editor.chain()...` com erro conhecido) sem introduzir nenhum erro novo. O job `ratchets` do guards.yml fica vermelho com "FALHA: novos erros de tipo detectados"; como `Ratchets` é required_status_check da main, a PR trava. A única saída aparente é regravar o baseline — exatamente o que o próprio script (linha 367) e o AGENTS.md proíbem sem aprovação.

**Evidência.** scripts/ci/typecheck-ratchet.mjs:205-207 `matchPhase(baselineIssues, currentIssues, baselineMatched, currentMatched, (issue) => issue.contextHash ? null : issueKey(issue));` · contradiz o comentário em :141-144 "Chave de correspondencia deliberadamente SEM linha/coluna: um erro identico ... continua sendo o 'mesmo' erro conhecido mesmo que outra edicao no arquivo desloque a linha" · scripts/ci/typecheck-baseline.json: 14 ocorrências, todas com contextHash, 13 em src/components/knowledge/RichEditor.tsx · chamador: .github/workflows/guards.yml:147 `run: node scripts/ci/typecheck-ratchet.mjs` (job `ratchets`) · mutação executada (createBaseline/compareBaseline sobre raiz sintética): sem mexer no arquivo → novas 0, removidas 0; após inserir UMA linha vizinha sem tocar na linha do erro → novas 1, removidas 1, `added[0] = src/a.ts TS2339`

**Correção.** Na fase 2, deixar o fallback por multiset valer para ocorrências cuja âncora não casou em nenhum dos lados (em vez de descartar toda ocorrência que tenha contextHash), ou netar `added` contra `removed` de mesma chave antes de reprovar.

**Refutador.** Mecanismo confirmado por mutação minha. scripts/ci/typecheck-ratchet.mjs:202-207: fase 1 casa `issueKey::contextHash`, fase 2 usa `(issue) => issue.contextHash ? null : issueKey(issue)` — ocorrência com âncora que não casou é descartada da fase 2 e sai como `added`. Rodei createBaseline/compareBaseline sobre raiz sintética: sem mexer no arquivo → added 0/removed 0; inserindo UMA linha não-vazia acima da linha do erro (erro 2→3) → added 1 / removed 1, `src/a.ts TS2339`. contextHash = sha256(linha anterior não-vazia + linha + próxima não-vazia) (:69-87), então editar vizinho muda a âncora dos dois lados. Baseline real: 14 ocorrências, TODAS com contextHash, 13 em src/components/knowledge/RichEditor.tsx nas linhas 53,54,55,56,58,59,60,62,63,65,76,77 — adjacentes entre si, logo mexer em um botão quebra a âncora do vizinho. Chamador confirmado: .github/workflows/guards.yml:147. CORREÇÃO AO ACHADO: a alegada contradição com o comentário :141-144 é falsa — aquele comentário descreve `issueKey`, que de fato não tem linha/coluna e é insensível a deslocamento; a fase ancorada é outra coisa e está documentada como deliberada em :193-197 ("SO para ocorrencias sem contexto calculavel ... sem mascarar uma troca real quando a ancora esta disponivel dos dois lados"). É trade-off consciente fail-closed, não descuido — por isso baixei para médio. Não está documentado em docs/ (grep por "contextHash" em docs/ e ESTADO-ATUAL.md: zero ocorrências).

### unbounded-select-ratchet fica verde e comemora "96 consultas corrigidas" quando as pastas varridas somem/mudam de nome

`scripts/ci/unbounded-select-ratchet.mjs:49`

**Defeito.** `listFiles` devolve [] em silêncio quando a pasta não existe (`if (!existsSync(base)) return []`), e `comparar()` só percorre `Object.entries(porArquivo)` — o que está no baseline e sumiu nunca é cobrado. Com porArquivo vazio não há regressão, o total cai para 0 e `runRatchet` retorna 0. Não existe nenhuma asserção de que os 55 arquivos do baseline ainda existem nem de que a varredura encontrou algo.

**O que acontece.** Refatoração que move/renomeia `src/services`, `src/hooks` ou `src/lib` (a faixa 239-261 citada no cabeçalho é exatamente movimentação de consulta): as 96 consultas sem limite continuam no repositório, em outra pasta, e o guard imprime "Great: 96 consulta(s) corrigida(s)" e sai 0. O mesmo vale para um `git mv` de um único arquivo do baseline.

**Evidência.** scripts/ci/unbounded-select-ratchet.mjs:48-49 `const base = join(root, dir); if (!existsSync(base)) return [];` · :149-156 `for (const [arquivo, n] of Object.entries(porArquivo))` (só o lado atual) · :175-178 `if (total < totalBaseline) console.log('\nGreat: ...')` sem reprovar · mutação executada: raiz sintética com o baseline REAL copiado e o código em `src/features/` em vez de `src/services/` → saída `consultas sem limite: 0 (baseline: 96)` / `Great: 96 consulta(s) corrigida(s)` / exit=0 · baseline real: 96 ocorrências em 55 arquivos (scripts/ci/unbounded-select-baseline.json)

**Correção.** Antes de comparar, exigir que todo arquivo do baseline exista (ou que a soma varrida não caia a zero com baseline > 0) e reprovar/exit 2 quando não existir — como o próprio script já faz para o TypeScript ausente em `loadTs` (:38-43).

**Refutador.** Confirmado com mutação minha usando o BASELINE REAL: raiz sintética com `src/features/x.ts` contendo `supabase.from('agents').select('*')` e baselinePath = cópia de scripts/ci/unbounded-select-baseline.json → saída `consultas sem limite: 0 (baseline: 96)` / `Great: 96 consulta(s) corrigida(s).` / exit=0. Linhas conferem: :48-49 `const base = join(root, dir); if (!existsSync(base)) return [];`; :151 `for (const [arquivo, n] of Object.entries(porArquivo))` (só o lado atual, nunca cobra arquivo do baseline que sumiu); :175-178 imprime "Great" sem reprovar. Contraste interno real: :38-43 `loadTs` FALHA explícito quando o TypeScript some, mas a ausência da pasta varrida não falha. Baixei para médio: o gatilho é uma renomeação/movimentação de src/services|hooks|lib, e o efeito é medição perdida, não quebra em produção.

### Senha do banco vai no argv do psql e vaza no texto do erro não tratado (log do CI em repo público)

`scripts/db-drift-check.mjs:140`

**Defeito.** sqlViaPsql passa a URL de conexão completa (com a senha) como primeiro argumento do psql, em vez de usar PGPASSWORD/PGSERVICE. Isso a torna visível em `ps` para qualquer processo do runner e, pior, o Node embute o argv inteiro na mensagem de erro do execFileSync. Qualquer falha de psql que não case /syntax error|missing FROM/ (linha 155) é relançada, o catch externo (linha 279) só converte McpIndisponivel e o erro sai não tratado — imprimindo a URL com a senha. A senha é montada com encodeURIComponent(DB_URL.trim()) na linha 115, ou seja, não é o valor literal do secret: se o secret tiver espaço/quebra de linha em volta ou qualquer caractere que percent-encode, o mascaramento de secrets do GitHub Actions não casa e o valor aparece em claro no log de um repositório público.

**O que acontece.** O pooler recusa conexão (senha trocada, IP bloqueado, timeout, manutenção). O job `DB Drift Check` de qualquer PR termina imprimindo `Error: Command failed: psql postgresql://postgres.qdlnzopxrlsoljcrcmzv:<senha>@aws-1-us-west-2.pooler.supabase.com:5432/postgres ...`. Reproduzido aqui com URL falsa: `SUPABASE_DB_URL='postgresql://postgres.fake:SENHA_FALSA_12345@127.0.0.1:1/postgres' GITHUB_ACTIONS=true node scripts/db-drift-check.mjs` → a mensagem traz o argv inteiro.

**Evidência.** scripts/db-drift-check.mjs:140 `'psql',[DB_CONN, '-tA', '-q', '-v', 'ON_ERROR_STOP=1', '-c', ...]`; linha 115-116 `const senha = encodeURIComponent(DB_URL.trim()); return \`postgresql://postgres.${ref}:${senha}@aws-1-${REGIAO}...\``; linha 155 `if (!/syntax error|missing FROM/i.test(String(e.message))) throw e;`; linha 279-280 `if (e instanceof McpIndisponivel) sairSemMedir(e); throw e;`. Outro lado: .github/workflows/ci.yml:95-101 injeta `SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}` e roda `node scripts/db-drift-check.mjs` sem redirecionar saída; AGENTS.md declara o repo `adm01-debug/Fator_X_V2` público. Prova de que o argv entra na mensagem: `node -e "try{execFileSync('/bin/sh',['-c','exit 3','postgresql://u:SENHA_SECRETA@host/db'])}catch(e){console.log(e.message)}"` → `Command failed: /bin/sh -c exit 3 postgresql://u:SENHA_SECRETA@host/db`.

**Correção.** Passar a senha por PGPASSWORD no env do execFileSync (ou por arquivo .pgpass) e dar ao psql só host/porta/usuário/base; e envolver sqlViaPsql num catch que relança um McpIndisponivel com mensagem própria, nunca o Error do execFileSync.

**Refutador.** CONFERI: scripts/db-drift-check.mjs:138-143 passa DB_CONN (URL com senha) como argv[0] do psql; linha 155 só reengole erro de sintaxe; linha 279-280 só converte McpIndisponivel. Reproduzi: `SUPABASE_DB_URL='postgresql://postgres.fake:SENHA_FALSA_12345@127.0.0.1:1/postgres' GITHUB_ACTIONS=true node scripts/db-drift-check.mjs` → stack não tratado com o argv completo (grep -c 'SENHA_FALSA_12345' na saída = 1). Outro lado conferido: .github/workflows/ci.yml:95-101 injeta `SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}` e roda o script sem redirecionar. Nenhum PGPASSWORD em scripts/ ou .github/ (grep vazio) e nada em docs/ sobre isso. CORRIJO A GRAVIDADE de alto para medio: o vazamento em log público é condicional, não o caso normal — o secret guarda só a senha hex-64 (comentário linha 103-105), e encodeURIComponent+trim de um hex-64 devolve o mesmo texto, então o mascaramento do GitHub Actions casa; se o secret for a URL inteira (linha 110), o texto impresso também é o valor do secret e é mascarado. O que resta confirmado sem condição é a exposição em `ps`/ /proc/<pid>/cmdline no runner (item 5 do checklist) e o rethrow sem tratamento.

### db-drift-check sai 1 ("invariante violada") em falha de conectividade, contra o próprio contrato de códigos de saída

`scripts/db-drift-check.mjs:278`

**Defeito.** O cabeçalho (linhas 22-33) e o comentário da linha 59-60 estabelecem que 1 = problema real do banco e 3 = não consegui medir, e que um erro de comunicação "nunca pode sair como 1". Isso só vale para o caminho MCP: no caminho psql — que o próprio script chama de primário (linha 11-13, 120-122) — nenhum erro vira McpIndisponivel. Qualquer falha de psql, JSON.parse da saída, ou destructuring de resultado vazio (linha 235) escapa do catch da linha 278 e sai como exceção não tratada, que o Node reporta com exit 1.

**O que acontece.** O pooler está fora do ar durante uma PR. O check obrigatório `DB Drift Check` fica vermelho com exit 1, que por contrato significa "migration faltando / RLS incompleto / grant de escrita pro anon" — um alarme falso de problema de banco quando o que houve foi rede. Reproduzido: `SUPABASE_DB_URL='postgresql://postgres.fake:x@127.0.0.1:1/postgres' GITHUB_ACTIONS=true node scripts/db-drift-check.mjs` → EXIT=1.

**Evidência.** scripts/db-drift-check.mjs:22-27 `0 mediu e está tudo certo / 1 invariante de drift violada (problema real do banco) / 2 secret ... ausente / 3 não foi possível falar com o MCP`; linha 59-60 `// Um erro ao falar com o MCP nunca pode sair como 1 (invariante violada)`; linha 278-280 `} catch (e) { if (e instanceof McpIndisponivel) sairSemMedir(e); throw e; }` — sqlViaPsql (linha 135-145) nunca lança McpIndisponivel.

**Correção.** Envolver sqlViaPsql e o JSON.parse num catch que relança McpIndisponivel (sem o argv), para que toda falha de medição caia em sairSemMedir (exit 3).

**Refutador.** CONFERI o contrato e reproduzi. scripts/db-drift-check.mjs:22-27 declara `1 invariante de drift violada (problema real do banco)` e `3 não foi possível falar com o MCP`; linha 59-60 reforça que erro de comunicação nunca pode sair 1; linha 279-280 só trata McpIndisponivel e sqlViaPsql (135-145) nunca lança essa classe. Rodei `SUPABASE_DB_URL='postgresql://postgres.fake:x@127.0.0.1:1/postgres' GITHUB_ACTIONS=true node scripts/db-drift-check.mjs` com psql presente (/usr/bin/psql) → exceção não tratada e EXIT=1. O check é obrigatório na main (AGENTS.md) e roda em ci.yml:101, então rede fora do ar vira alarme de 'problema de banco'.

### scripts/graphify-local.mjs falha em TODA ação: `.tools/graphify/.venv` não está no .gitignore

`scripts/graphify-local.mjs:832`

**Defeito.** `main()` monta o contexto com `envRoot: await confined(root, config.environment, { ignored: true })`, e `confined()` exige que o diretório esteja ignorado pelo Git (`git check-ignore --quiet <alvo>/probe`, linhas 356-373). O `graphify.local.json` define `"environment": ".tools/graphify/.venv"`, mas o `.gitignore` só ignora `/.tools/repo-automation/` e `/.tools/graphify/local-state/` — não `.tools/graphify/.venv`. Como `envRoot` é a primeira propriedade avaliada do literal, todo comando (install/status/mark/ensure/query/path/explain) morre antes de qualquer trabalho.

**O que acontece.** Qualquer uso do grafo local — `node scripts/automation.mjs graph`, os aliases `automation:graph` e `automation:status`, o entrypoint `"graph": ["node", "scripts/graphify-local.mjs"]` — sai 1 com uma mensagem que parece configuração do usuário ("Diretório local precisa estar ignorado pelo Git"). Nunca instala o ambiente, nunca gera nem valida grafo; o agente/dono conclui que é problema de máquina.

**Evidência.** PROVA EXECUTADA (nada escrito — a falha é antes do `mkdir` do state; `git status --porcelain` ficou vazio):
$ node scripts/graphify-local.mjs status
{"version":1,...,"status":"failed","action":"status","root":"/home/user/Fator_X_V2","project":"Fator_X_V2","message":"Diretório local precisa estar ignorado pelo Git",...}
EXIT=1

$ git check-ignore -q .tools/graphify/.venv/probe      -> NAO IGNORADO (rc=1)
$ git check-ignore -q .tools/graphify/local-state/probe -> IGNORADO (rc=0)
$ git check-ignore -q graphify-out/probe                -> IGNORADO (rc=0)

scripts/graphify-local.mjs:832 `envRoot: await confined(root, config.environment, { ignored: true }),`
scripts/graphify-local.mjs:372 `if (r.code !== 0) fail('Diretório local precisa estar ignorado pelo Git');`
OUTRO LADO: graphify.local.json:4 `"environment": ".tools/graphify/.venv"`
OUTRO LADO: .gitignore:55-56 `/.tools/repo-automation/` e `/.tools/graphify/local-state/` (sem `.venv`)
OUTRO LADO (chamador): scripts/automation.config.json:14 `"graph": ["node", "scripts/graphify-local.mjs"]` e :22-24 aliases `automation:graph`/`automation:status`.

**Correção.** Trocar as duas linhas do .gitignore por `/.tools/graphify/` (cobre `.venv`, `local-state` e qualquer subpasta futura do runtime local), mantendo `/.tools/repo-automation/`.

**Refutador.** Executei: `node scripts/graphify-local.mjs status` -> {"status":"failed",...,"message":"Diretório local precisa estar ignorado pelo Git"}, EXIT=1, `git status --porcelain` vazio (nada escrito). Causa conferida linha a linha: :832 `envRoot: await confined(root, config.environment, { ignored: true })` é a primeira propriedade do literal de `ctx`, e `confined` (:347-373) termina em `if (r.code !== 0) fail('Diretório local precisa estar ignorado pelo Git')`. Outro lado: graphify.local.json:4 `"environment": ".tools/graphify/.venv"`; `git check-ignore -q .tools/graphify/.venv/probe` -> rc=1 (NÃO ignorado), enquanto `local-state/probe` -> rc=0; .gitignore só tem `/.tools/repo-automation/` e `/.tools/graphify/local-state/`. Baixei a gravidade de alto para medio porque conferi os chamadores e NENHUM workflow executa este script: `grep -rn graphify-local --include=*.yml .github/` não retorna nada; as únicas referências são scripts/automation.config.json:14 (`"graph": ["node","scripts/graphify-local.mjs"]`), os aliases npm `automation:graph`/`automation:status` (package.json:43-44) e a suíte scripts/graphify-local.unit.mjs (que usa fixtures com .gitignore próprio, por isso passa). O caminho de grafo documentado no AGENTS.md é outro (`scripts/graphify/setup.sh` + `graphify query`). Efeito real, mas limitado a comando local manual — não quebra CI nem produção.

### ufw --force reset apaga todas as regras do firewall de produção sem nenhuma confirmação

`scripts/openclaw-remediation.sh:127`

**Defeito.** A seção 4 roda `ufw --force reset` incondicionalmente e depois reabre só 22/80/443/8080. Toda regra pré-existente (porta de banco, VPN, porta de SSH não padrão, allow por IP de origem) é descartada em silêncio, com a saída mandada para /dev/null. O script define um helper ask_confirm (linha 37-40) mas só o usa na rotação de token (linha 231): nenhuma das demais escritas destrutivas pergunta nada. O próprio cabeçalho vende o script como "idempotente, pode ser executado várias vezes sem quebrar nada".

**O que acontece.** O dono cola o script no PuTTY como root num VPS que já tem o firewall configurado (por exemplo SSH em porta alternativa ou allow-from-IP para o dashboard). O reset derruba essas regras, o deny incoming entra em vigor e o acesso é perdido — ou um serviço legítimo fica inalcançável — sem nenhum aviso e sem rollback (o backup da linha 66-70 só salva openclaw.json e sshd_config, não o estado do ufw).

**Evidência.** scripts/openclaw-remediation.sh:127-135 `ufw --force reset >/dev/null` / `ufw default deny incoming` / `ufw allow 22/tcp` ... `ufw --force enable >/dev/null`; helper não usado aqui: linha 37 `ask_confirm() { read -r -p ... }`, único uso na linha 231 `if ask_confirm "Aplicar novo token?"; then`; cabeçalho linha 6-7 `Aplica os 20 itens ... em UM script idempotente. / Pode ser executado várias vezes sem quebrar nada.`; backup limitado: linha 68-69.

**Correção.** Salvar `ufw status numbered` e /etc/ufw/*.rules no BACKUP_DIR antes, e trocar o reset por adições idempotentes (`ufw allow ...`, que já é idempotente) ou protegê-lo com ask_confirm e um SKIP_UFW.

**Refutador.** CONFERI o arquivo inteiro. scripts/openclaw-remediation.sh:127 `ufw --force reset >/dev/null` é incondicional (sem `SKIP_UFW`, ao contrário da seção 1 que tem `SKIP_UPDATES` na linha 76); 128-135 reabrem só 22/80/443/8080; ask_confirm é definido na linha 37-40 e usado uma única vez, na linha 231; o cabeçalho (linha 6-7) vende idempotência; o backup das linhas 66-70 salva só openclaw.json e sshd_config. CORRIJO de alto para medio por contexto de alcance que o achado não mencionou: o script não tem chamador nenhum no repo — a única referência é scripts/automation.config.json:155-161, que o classifica como `legacy` com `triggers: ["manual"]` e `reason: Legado sem chamador literal no inventário; execução manual controlada após revisar parâmetros e ambiente. O dispatcher não executa esta operação`. Não roda em CI nem em deploy e atua num VPS de outro produto; o efeito só existe quando o dono cola o script, o que o cabeçalho de fato instrui.

### Backup diário grava .env e openclaw.json em /var/backups com permissão padrão e engole o erro do tar

`scripts/openclaw-remediation.sh:262`

**Defeito.** O script de backup gerado empacota /docker/openclaw-sbem/data/.openclaw (que guarda o token do gateway) e /docker/openclaw-sbem/.env (chaves de API) num tar.gz dentro de /var/backups/openclaw criado por `mkdir -p` sem chmod. Com umask padrão 022 o diretório fica 0755 e o tar.gz 0644: qualquer usuário local lê os segredos de todos os backups retidos (30 arquivos). Além disso `tar czf ... 2>/dev/null` descarta a razão de uma falha — com `set -euo pipefail` no topo do script gerado, um tar que sai != 0 (arquivo mudou durante a leitura, disco cheio) aborta antes do echo e deixa /var/log/openclaw-backup.log sem nenhuma pista.

**O que acontece.** Rodando diariamente às 03:00 pelo cron instalado na linha 279-281, o VPS acumula 30 tarballs 0644 com token do gateway e chaves de API legíveis por qualquer conta local — inclusive a conta opadmin criada na seção 3 e qualquer processo de container que monte o host. Quando um backup falha, o log fica mudo e ninguém percebe que não há backup.

**Evidência.** scripts/openclaw-remediation.sh:260-271 `BACKUP_ROOT="/var/backups/openclaw"` / `mkdir -p "$BACKUP_ROOT"` / `SOURCES=( /docker/openclaw-sbem/data/.openclaw /docker/openclaw-sbem/docker-compose.yml /docker/openclaw-sbem/.env )` / `tar czf "$BACKUP_ROOT/openclaw_$DATE.tar.gz" "${EXISTING[@]}" 2>/dev/null`; comparação: o backup do estado inicial em /root (linha 66-70) fica protegido só porque /root é 0700. O conteúdo sensível do openclaw.json é o mesmo que a seção 9 rotaciona (linha 237-240).

**Correção.** `install -d -m 700 "$BACKUP_ROOT"`, `umask 077` antes do tar, e trocar `2>/dev/null` por redirecionamento do stderr do tar para o log do backup.

**Refutador.** CONFERI o heredoc inteiro: scripts/openclaw-remediation.sh:258 `set -euo pipefail` no script gerado, 260-261 `BACKUP_ROOT="/var/backups/openclaw"` + `mkdir -p` sem chmod/umask, 262-266 SOURCES incluindo `/docker/openclaw-sbem/.env` e `data/.openclaw`, 270 `tar czf ... 2>/dev/null`, 273 retenção de 30, e o cron das linhas 279-282 (`0 3 * * *` com `>> /var/log/openclaw-backup.log 2>&1`). Com umask 022 o diretório sai 0755 e o tar.gz 0644, logo 30 tarballs com segredo legíveis por qualquer conta local — inclusive o opadmin criado na seção 3 (linhas 108-121). O `2>/dev/null` com `set -e` realmente aborta antes do echo da linha 274, deixando o log mudo. Este é o único dos achados do openclaw que deixa efeito persistente (instala cron), por isso mantenho medio apesar de o script ser legado e manual.

## P3 — baixo

### Suíte de 400+ cenários do gerador de contexto não é executada por nenhum workflow

`scripts/ai-context/cenarios.mjs:156`

**Defeito.** `cenarios.mjs` é a bateria pesada do `gerar.mjs` (cenários de SQL, rotas, menus, edges, monorepo, robustez e 120 fuzz). Nenhum workflow a chama: o `contexto.yml` roda só `node --test scripts/ai-context/gerar.unit.mjs` (linha 136) e depois `gerar.mjs` (linha 159). Além disso o runner sai 0 quando a lista filtrada fica vazia: `--only <trecho>` sem correspondência imprime 'cenários: 0 · pass: 0 · fail: 0' e `process.exitCode = 0` (linhas 156-172), sem distinguir 'tudo passou' de 'nada rodou'.

**O que acontece.** Uma regressão no extrator de SQL, de rotas ou de policies do gerar.mjs só aparece se alguém lembrar de rodar a bateria à mão; o CI de contexto continua verde com o gerar.unit.mjs. E quem rodar com um `--only` escrito errado recebe um verde que não executou cenário nenhum.

**Evidência.** `grep -rn cenarios.mjs .github/` → nenhum resultado; .github/workflows/contexto.yml:136 `run: node --test scripts/ai-context/gerar.unit.mjs` e :159 `node scripts/ai-context/gerar.mjs --out "$CONTEXTO_DIR/codigo"`; docs/qa/01-INVENTARIO.md:6383 lista `cenarios.mjs` como coberto por `contexto.yml` job `codigo` (não é); scripts/ai-context/cenarios.mjs:156 `const toRun = scenarios.filter((s) => !ONLY || s.nome.includes(ONLY));` + :172 `process.exitCode = fails.length ? 1 : 0;`

**Correção.** Acrescentar um passo (ainda que semanal/manual, pelo custo) no contexto.yml rodando `node scripts/ai-context/cenarios.mjs`, e fazer `toRun.length === 0` sair 1 ('nenhum cenário casou com --only'). Corrigir também a linha 6383 do docs/qa/01-INVENTARIO.md, que afirma cobertura inexistente.

**Refutador.** Confirmado. `grep -rn cenarios .github/ package.json` → nenhum resultado (nenhum workflow e nenhum script npm); contexto.yml:136 roda só `node --test scripts/ai-context/gerar.unit.mjs` e :158-159 roda `node scripts/ai-context/gerar.mjs --out "$CONTEXTO_DIR/codigo"`. O exit 0 com lista vazia também confere: cenarios.mjs:156 `const toRun = scenarios.filter((s) => !ONLY || s.nome.includes(ONLY));` e :172 `process.exitCode = fails.length ? 1 : 0` — um `--only` sem correspondência imprime 'cenários: 0 · pass: 0 · fail: 0' e sai 0. Ressalva sobre a evidência: docs/qa/01-INVENTARIO.md:6383 é uma tabela por DIRETÓRIO (linha `scripts/ai-context/` listando os 4 arquivos e, na coluna seguinte, 'contexto.yml job codigo'), não uma afirmação por arquivo — a imprecisão é menor do que o achado sugere. Mantenho 'baixo': é bateria de teste órfã (item 7 do escopo), sem efeito em produção.

### check-bundle-size: sem total_gzip_kb o teto total some em silêncio

`scripts/check-bundle-size.mjs:117`

**Defeito.** `const totalLimit = budget.total_gzip_kb;` sem validação. Se a chave for removida ou renomeada em bundle-budget.json, `totalGzipKb > undefined` é `false`, nenhuma violação de total é empilhada e o único sinal é a linha `TOTAL: 1234.5 KB / undefined KB (NaN%)`. O guard continua saindo 0.

**O que acontece.** Alguém edita bundle-budget.json e tira/renomeia `total_gzip_kb` (o próprio `$comment` do arquivo diz que remover limite exige PR dedicada): o teto por chunk continua valendo, mas o teto agregado — a trava do PERF-01 — deixa de existir e o job Build fica verde. Hoje a chave existe (valor 2700), então o defeito é latente.

**Evidência.** scripts/check-bundle-size.mjs:117-128 (`const totalLimit = budget.total_gzip_kb; const totalPct = (totalGzipKb / totalLimit) * 100; const totalOver = totalGzipKb > totalLimit;` ... `if (totalOver) { violations.push(...) }`). Compare com :70-75, onde a ausência de bundle-budget.json e de dist/assets chama `fail()`. OUTRO LADO: bundle-budget.json tem `"total_gzip_kb": 2700`; .github/workflows/ci.yml:352 `run: npm run check:bundle` → package.json:15.

**Correção.** Validar o orçamento ao ler: `if (typeof budget.total_gzip_kb !== 'number' || !(budget.total_gzip_kb > 0)) fail('bundle-budget.json sem total_gzip_kb numérico');`.

**Refutador.** Linhas confirmadas: scripts/check-bundle-size.mjs:117-128 `const totalLimit = budget.total_gzip_kb; const totalPct = (totalGzipKb/totalLimit)*100; const totalOver = totalGzipKb > totalLimit;` sem validação — `> undefined` é false e só `if (totalOver)` empilha violação; compare com :69-74 e :78-81, onde ausência de bundle-budget.json, de dist/assets e de .js chama `fail()`. OUTRO LADO: bundle-budget.json tem `"total_gzip_kb": 2700` e .github/workflows/ci.yml:351-352 roda `npm run check:bundle`. Mantenho a gravidade baixa que o próprio achado atribuiu: é latente, depende de alguém remover a chave — ato que o `$comment` do arquivo já marca como exigindo PR dedicada.

### Metade do guard (.env.production) nunca executa no CI, e a mensagem de OK afirma que executou

`scripts/ci/check-bundle-secrets.mjs:97`

**Defeito.** O cabeçalho descreve o segundo portão como 'le .env.production (versionado) e reprova qualquer JWT cujo role NAO seja anon' (linhas 15-16). O arquivo não é versionado: `.gitignore:30` lista `.env.production`. No checkout do CI ele nunca existe, então `varrerEnv` retorna `[]` na primeira linha (linha 97) e `main` ainda assim imprime 'OK: ... e .env.production so com chave anon' (linha 168). Diferente da metade do dist, que é fail-closed de propósito (linhas 146-156), esta é fail-open silenciosa.

**O que acontece.** O passo 'Nenhum JWT service_role no bundle' fica verde e o log do run afirma que o .env.production só tem a chave anon — sem que arquivo nenhum tenha sido aberto. Quem lê o resumo do run (o dono, que não é dev) recebe uma garantia que o CI não produziu; um .env.production com chave privilegiada numa máquina ou num ambiente de build nunca é barrado por aqui.

**Evidência.** scripts/ci/check-bundle-secrets.mjs:16 `//   2. le .env.production (versionado) e reprova qualquer JWT cujo role NAO`; :97 `if (!existsSync(caminhoEnv) || !statSync(caminhoEnv).isFile()) return [];`; :168 `OK: nenhum JWT service_role no bundle (...) e .env.production so com chave anon.`; .gitignore:30 `.env.production`; `ls -la .env.production` → No such file or directory

**Correção.** Separar as duas afirmações: quando o arquivo não existe, dizer 'nao verificado (.env.production ausente)' em vez de afirmar que está limpo. Se a intenção era que ele fosse versionado, o cabeçalho está errado — corrigir o texto no mesmo PR.

**Refutador.** Confirmado linha a linha: cabeçalho :15-16 diz 'le .env.production (versionado)'; .gitignore:30 lista `.env.production` (bloco '# Environment variables — NEVER commit real credentials'); `ls -la .env.production` → No such file or directory; varrerEnv retorna [] na primeira linha (:97 `if (!existsSync(caminhoEnv) || !statSync(caminhoEnv).isFile()) return [];`) e main() chama avaliar([...varrer, ...varrerEnv]) em :158 e imprime em :167-169 'OK: ... e .env.production so com chave anon' sem distinguir ausente de limpo — contraste com o fail-closed deliberado do dist em :146-156. É fail-open com afirmação falsa no log, mas o efeito prático é só o texto: em checkout de CI o arquivo nunca existe por desenho, então nada deixa de ser barrado ali. Daí 'baixo' e não 'medio'.

### check-e2e-artifact-secrets chaveia pelo NOME DO SECRET, não pela variável que o Playwright lê — e o teste do lote congela esse contrato errado

`scripts/ci/check-e2e-artifact-secrets.unit.mjs:66`

**Defeito.** `usaCredencial` só considera o workflow "com credencial" quando casa o literal `secrets.E2E_TEST_EMAIL`/`secrets.E2E_TEST_PASSWORD`. O vazamento descrito no cabeçalho da guarda depende da VARIÁVEL DE AMBIENTE que o teste digita no formulário, não do nome do secret que a alimenta. Trocar a fonte (`E2E_TEST_PASSWORD: ${{ secrets.PLAYWRIGHT_PW }}`) ou usar a sintaxe indexada (`secrets['E2E_TEST_PASSWORD']`) desliga a guarda inteira. O teste deste lote fixa o comportamento em `usaCredencial(...) === false/true` por nome de secret (:66, :75) e ainda afirma que o ci.yml "não tem credencial" (:70) — o ci.yml roda o Playwright com `SUPABASE_SERVICE_ROLE_KEY` no env do job e publica `playwright-report/` com `if: always()`.

**O que acontece.** Workflow de E2E passa a logar com credencial guardada em um secret de outro nome e mantém o `upload-artifact` de `playwright-report/`. `node scripts/ci/check-e2e-artifact-secrets.mjs` imprime "OK: nenhum workflow publica o report..." e o artifact do repositório público sai com o error-context contendo o valor digitado no campo de senha.

**Evidência.** scripts/ci/check-e2e-artifact-secrets.mjs:51-56 `VARIAVEIS_CREDENCIAL.some((variavel) => new RegExp(`secrets\\.${variavel}\\b`, 'u').test(limpo))` · scripts/ci/check-e2e-artifact-secrets.unit.mjs:66 `assert.equal(usaCredencial(CREDENCIAL_SO_EM_COMENTARIO), false);` e :70 `test('aprova: report publicado por workflow sem credencial (o caso do ci.yml)'...)` · .github/workflows/ci.yml:254 `SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}` (env do job e2e-tests) + :285-289 `uses: actions/upload-artifact@v7` / `if: always()` / `path: playwright-report/` · mutação executada: mesmo `env: E2E_TEST_PASSWORD` + upload de playwright-report/ → com `secrets.E2E_TEST_PASSWORD` 1 violação; com `secrets.PLAYWRIGHT_PW` 0 violações; com `secrets['E2E_TEST_PASSWORD']` 0 violações

**Correção.** Casar o NOME DA VARIÁVEL em posição de `env:` (`^\s*E2E_TEST_(EMAIL|PASSWORD)\s*:`) em vez de `secrets.<nome>`, e corrigir o teste para exercitar secret de outro nome.

**Refutador.** Mecanismo confirmado por mutação minha sobre `usaCredencial`/`avaliarWorkflow`: mesmo workflow com `env: E2E_TEST_PASSWORD` + upload de playwright-report/ → com `secrets.E2E_TEST_PASSWORD` 1 violação; com `secrets.PLAYWRIGHT_PW` usaCredencial=false, 0 violações; com `secrets['E2E_TEST_PASSWORD']` também 0. Linha confere: check-e2e-artifact-secrets.mjs:53-54 `new RegExp('secrets\\.'+variavel+'\\b')`. DUAS CORREÇÕES ao achado, que baixam a gravidade: (1) nenhum workflow do repo usa E2E_TEST_EMAIL/E2E_TEST_PASSWORD (grep em *.yml: só o próprio guard e seu unit test), e a suíte E2E não lê essas variáveis — ela autentica com usuário sintético via service_role (e2e/helpers/auth-fixtures.ts:18-30), ou seja, hoje nenhuma senha é DIGITADA em formulário a partir de secret; o bypass é latente, não ativo. (2) A acusação contra o teste :70 é falsa: o ci.yml realmente não tem credencial no sentido do guard (E2E_TEST_*). O `SUPABASE_SERVICE_ROLE_KEY: ${{ secrets... }}` em .github/workflows/ci.yml:254 e o upload de playwright-report/ com `if: always()` em :285-289 existem, mas service_role não é digitada em campo de senha, logo não entra no error-context.md — o vazamento que o cabeçalho da guarda (:6-11) descreve é o valor digitado, não o env do job.

### check-e2e-artifact-secrets perde o `path:` quando o passo declara `with:` antes de `uses:` — contradiz o próprio comentário do arquivo

`scripts/ci/check-e2e-artifact-secrets.unit.mjs:81`

**Defeito.** `uploads()` acha a linha do `uses: actions/upload-artifact@` e varre só PARA FRENTE atrás de `path:`, parando no próximo `uses:`. Em YAML a ordem das chaves do passo é livre; com `with:`/`path:` escritas antes do `uses:`, `caminho` fica `''`, e `''.includes('playwright-report')` é falso, então `avaliarWorkflow` não acusa nada. O arquivo já reconhece esse problema de ordem nas linhas 87-91 e o resolveu apenas em `blocoDoUpload` (que delimita o passo pelos dois lados); `uploads()` ficou unilateral. O teste do lote só exercita a ordem `uses:` antes de `with:` (:81).

**O que acontece.** Workflow com credencial de E2E em que o passo de upload é escrito com `with:` antes de `uses:` (ordem perfeitamente válida e produzida por vários formatadores/geradores): o guard sai "OK" e o report cru é publicado.

**Evidência.** scripts/ci/check-e2e-artifact-secrets.mjs:63-75 `if (!/uses:\s*actions\/upload-artifact@/u.test(linhas[i])) continue;` + `for (let j = i + 1; j < Math.min(i + 20, linhas.length); j += 1)` · comentário em :87-91 "Em YAML a ordem das chaves do passo nao e garantida ... entao o bloco e delimitado pelo item da lista (a linha que comeca com `- `), para tras e para frente" — aplicado só a `blocoDoUpload` · scripts/ci/check-e2e-artifact-secrets.unit.mjs:81 `assert.deepEqual(uploads(CREDENCIAL_SO_EM_COMENTARIO).map((u) => u.caminho), ['playwright-report/']);` (só a ordem direta) · mutação executada: passo com `with:`/`path: playwright-report/` antes de `uses: actions/upload-artifact@v4`, com `secrets.E2E_TEST_PASSWORD` no env → `uploads()` devolve `[{"linha":14,"caminho":""}]` e `avaliarWorkflow` 0 violações

**Correção.** Procurar o `path:` dentro do bloco do item da lista (o mesmo delimitador de `blocoDoUpload`), para trás e para frente, em vez da janela de 20 linhas só para frente.

**Refutador.** Confirmado por mutação minha: o MESMO workflow (com `secrets.E2E_TEST_PASSWORD` no env) escrito nas duas ordens → `uses:` antes de `with:` devolve `uploads()=[{"linha":11,"caminho":"playwright-report/"}]` e 1 violação; `with:`/`path:` antes de `uses:` devolve `[{"linha":15,"caminho":""}]` e 0 violações. Linhas conferem: check-e2e-artifact-secrets.mjs:64-73 acha `uses: actions/upload-artifact@` e varre só `j = i+1` até `i+20`, parando no próximo `uses:`; :130 `CAMINHOS_SENSIVEIS.find(alvo => envio.caminho.includes(alvo))` com caminho vazio nunca casa. O comentário :87-91 reconhece a liberdade de ordem no YAML e só foi aplicado a `blocoDoUpload` (:93-100, delimitado pelos dois lados). Gravidade baixa pela mesma razão do achado anterior: a guarda só é exercitada por workflow que use E2E_TEST_*, e nenhum usa hoje.

### hasPullRequestTrigger nao reconhece `'on':` entre aspas nem pull_request com indentacao diferente de 2 espacos

`scripts/ci/check-pr-workflow-secrets.mjs:14`

**Defeito.** O detector de gatilho exige literalmente uma linha `on:` sem aspas (`/^on:\s*(?:#.*)?$/`) e, dentro do bloco, `/^\s{2}pull_request(?:_target)?:/` — exatamente dois caracteres de espaco antes da chave. YAML 1.1 trata `on` como booleano, por isso a forma `'on':` / `"on":` e comum; e 4 espacos de indentacao e YAML valido. Em qualquer um dos dois casos o guard devolve `false` e pula o arquivo inteiro sem olhar um unico `${{ secrets.* }}`.

**O que acontece.** Alguem cria `.github/workflows/novo.yml` com `'on':` (ou indentando o bloco com 4 espacos) e um passo `run: ... ${{ secrets.SUPABASE_ACCESS_TOKEN }}`. O guard nao detecta gatilho de PR, retorna lista vazia, imprime "OK" e sai 0 — o token privilegiado num workflow disparado por pull_request (de fork, no caso de pull_request_target) passa sem registro algum.

**Evidência.** scripts/ci/check-pr-workflow-secrets.mjs:14 `const onIndex = lines.findIndex((line) => /^on:\s*(?:#.*)?$/u.test(line));` e :23 `if (/^\s{2}pull_request(?:_target)?:/u.test(line)) return true;`. | Mutacao executada contra o proprio modulo: `'on':\n  pull_request:` => hasPullRequestTrigger=false, leaks=[]; `on:\n    pull_request:` (4 espacos) => false, leaks=[]; a forma do repo `on:\n  pull_request_target:` => true, leaks=["SUPABASE_ACCESS_TOKEN"]. | Efeito colateral oposto em hasPushTriggerUnrestricted:79 — `branches:` so e aceito na forma inline `[main]`; `on:\n  push:\n    branches:\n      - main` devolve pushIrrestrito=true (falso positivo), medido na mesma mutacao.

**Correção.** Aceitar a chave citada no findIndex (`/^(?:on|'on'|"on"):\s*(?:#.*)?$/`) e trocar `^\s{2}` por `^\s+` nas duas deteccoes; em hasPushTriggerUnrestricted, reconhecer tambem `branches:` em lista de bloco (`- main` nas linhas seguintes).

**Refutador.** Reproduzi a mutação importando o próprio módulo (/tmp/claude-0/s/166833499375/scratchpad/mut.mjs): `'on':\n  pull_request:` => prTrigger=false, leaks=0; `"on":` => false, 0; `on:\n    pull_request:` (4 espaços) => false, 0; a forma do repo `on:\n  pull_request:` e `pull_request_target:` => true, 1 leak. O efeito colateral também bate: `on:\n  push:\n    branches:\n      - main` => pushIrrestrito=true (falso positivo), enquanto `branches: [main]` => false. Linhas conferem (:14 regex `^on:`, :23 `^\s{2}pull_request`, :79 só a forma inline). Derrubo a gravidade para baixo pelo mesmo motivo do achado anterior: este guard não bloqueia nada (continue-on-error em guards.yml:226) e nenhum workflow do repo usa hoje as formas que ele perde — o dano é o contador de dívida errar, não um merge passar.

### check-pr-workflow-secrets imprime as violacoes em stderr; o relatorio e o resumo do CI capturam so stdout (ficam vazios)

`scripts/ci/check-pr-workflow-secrets.mjs:175`

**Defeito.** main() manda cada violacao e a linha final de orientacao para `console.error` (stderr) e so o caso de sucesso para `console.log`. O workflow captura o passo com `| tee relatorio-secrets.txt`, que redireciona apenas stdout. Quando ha achados, o arquivo fica com 0 byte; quando nao ha, fica com a linha "OK". O resumo do run e o artefato — que sao a prova declarada do job — mostram exatamente nada justo no caso que importa.

**O que acontece.** Hoje mesmo: rodei o guard no repo e ele acusa 13 violacoes (ci.yml:4 SLACK_WEBHOOK_URL, ci.yml:95 SUPABASE_DB_URL, ci.yml:96 DB_MCP_URL, ci.yml:217 SUPABASE_URL, ...) e sai com codigo 1, mas `relatorio-secrets.txt` sai com 0 byte. O passo `Resumo` faz `head -60 relatorio-secrets.txt` e imprime um `<details>` vazio no GITHUB_STEP_SUMMARY, e o `upload-artifact` sobe um arquivo vazio. O job e `continue-on-error: true` de proposito (divida herdada), entao o unico canal pelo qual o numero deveria "ser visivel e cair" — o comentario do workflow diz 8 secrets, ja sao 13 — e justamente o que esta mudo.

**Evidência.** scripts/ci/check-pr-workflow-secrets.mjs:175-179 `console.error(\`ERRO: ${violation.file}:${violation.line} referencia ...\`)` e `console.error('Mova operacoes privilegiadas ...')`; linha 184 `console.log('OK: workflows de PR e push irrestrito nao recebem secrets privilegiados.')`. | .github/workflows/guards.yml:241 `run: node scripts/ci/check-pr-workflow-secrets.mjs | tee relatorio-secrets.txt`. | .github/workflows/guards.yml:244-258 passo `Resumo`: `head -60 "$f"` sobre relatorio-secrets.txt. | Medido agora: `node scripts/ci/check-pr-workflow-secrets.mjs > rel.txt 2> err.txt` => exit=1, `wc -c rel.txt` = 0, `wc -l err.txt` = 15.

**Correção.** Trocar os `console.error` de main() por `console.log` (o exit code 1 ja sinaliza a falha), ou mudar guards.yml:241 para `node scripts/ci/check-pr-workflow-secrets.mjs 2>&1 | tee relatorio-secrets.txt`. O mesmo vale para o passo irmao da linha 237 (check-supabase-url-import-meta.mjs), fora deste lote.

**Refutador.** Medi eu mesmo: `node scripts/ci/check-pr-workflow-secrets.mjs > rel.txt 2> err.txt` => exit=1, rel.txt com 0 byte, err.txt com 15 linhas (1a: "ERRO: ci.yml:4 referencia SLACK_WEBHOOK_URL..."). Linhas conferem: :175-179 console.error das violações, :184 console.log só do caso OK. guards.yml:241 `node scripts/ci/check-pr-workflow-secrets.mjs | tee relatorio-secrets.txt` e :242-256 o passo Resumo com `head -60 "$f"`. Baixo em vez de alto: o job achados-herdados é `continue-on-error: true` (guards.yml:226) e declaradamente informativo, e as 15 linhas continuam aparecendo no log do job (stderr vai para o log do Actions) — o que fica mudo é só o GITHUB_STEP_SUMMARY e o artefato.

### AGENTS.md afirma que não existe hook commit-msg, mas ele existe e está ativo

`scripts/ci/commit-msg-lint.mjs:4`

**Defeito.** A regra do dono em AGENTS.md:74-75 diz textualmente "**Não existe hook `commit-msg`** aqui (só `pre-commit` → `npx lint-staged`): a convenção é cobrada na revisão, não pelo git". O hook existe, está em uso e reprova o commit: `.husky/commit-msg` chama este script, `git config core.hooksPath` = `.husky/_`, e o shim `.husky/_/h` executa o arquivo com `sh -e` (o bit de execução nem é necessário). O comentário do próprio script (linhas 4-5) descreve a realidade correta; quem está errado é o AGENTS.md.

**O que acontece.** Um agente que segue o AGENTS.md assume que a convenção de commit não é cobrada pelo git, escreve `chore: wip` e o commit é recusado localmente por este gate (assunto com menos de 10 caracteres) — ou pior, conclui que o hook está quebrado e mexe na configuração de hooks para contornar. É o tipo de divergência que o próprio AGENTS.md manda corrigir no mesmo PR do fix.

**Evidência.** AGENTS.md:74-75 ("**Não existe hook `commit-msg`** aqui"). OUTRO LADO: `.husky/commit-msg:4` → `node scripts/ci/commit-msg-lint.mjs "$1"` (modo -rwxr-xr-x); `.husky/_/commit-msg` → `. "$(dirname "$0")/h"`; `.husky/_/h` → `sh -e "$s" "$@"`; `git config core.hooksPath` → `.husky/_`; package.json:37 `"prepare": "husky"`. scripts/ci/commit-msg-lint.mjs:4-5 ("O hook .husky/commit-msg chama este arquivo com o caminho do arquivo de mensagem que o git passa em $1").

**Correção.** Corrigir a linha do AGENTS.md para "existe `commit-msg` (`.husky/commit-msg` → `scripts/ci/commit-msg-lint.mjs`): tipo, escopo minúsculo, assunto >= 10 caracteres e sem ponto final são cobrados pelo git".

**Refutador.** Conferi os dois lados e executei o gate. AGENTS.md:74-75 diz textualmente '**Não existe hook `commit-msg`** aqui (só `pre-commit` → `npx lint-staged`)'. Realidade: `.husky/commit-msg` existe com modo -rwxr-xr-x e conteúdo `node scripts/ci/commit-msg-lint.mjs "$1"`; `git config core.hooksPath` = `.husky/_`; `.husky/_/commit-msg` faz `. "$(dirname "$0")/h"` e `.husky/_/h` termina em `sh -e "$s" "$@"` (li o arquivo). Prova de comportamento: `printf 'chore: wip' > msg && node scripts/ci/commit-msg-lint.mjs msg` → exit 1 ('assunto com 3 caractere(s): o minimo e 10'); mensagem válida → exit 0. O hook bloqueia de verdade. Gravidade baixa mantida.

### AGENTS.md afirma que nao existe hook commit-msg; ele existe e reprova commit

`scripts/ci/commit-msg-lint.unit.mjs:118`

**Defeito.** O AGENTS.md (regra do dono, que vence docs/) diz textualmente "**Nao existe hook `commit-msg`** aqui (so `pre-commit` -> `npx lint-staged`): a convencao e cobrada na revisao, nao pelo git". O hook existe, e executavel, chama scripts/ci/commit-msg-lint.mjs, e o teste deste lote prova o canal real (shebang, $1, exit code) e passa.

**O que acontece.** Um agente que segue o AGENTS.md assume que a mensagem nao e barrada pelo git e escreve um commit fora do Conventional Commits; o `git commit` falha com "fora do padrao", e como a instrucao diz que o hook nao existe, o agente procura a causa no lugar errado (ou pior, desabilita o hook achando que e residuo). O inverso tambem vale: o dono acha que nao ha gate local e nao conta com ele.

**Evidência.** scripts/ci/commit-msg-lint.unit.mjs:117-132 — teste "o hook real recusa a mensagem fora do padrao": `assert.ok(existsSync(HOOK))` com HOOK = `.husky/commit-msg` (linha 12), depois `spawnSync('sh',[HOOK,arquivo])` esperando status 1 e stderr /fora do padrao/. Rodei a suite: 23 testes, 23 pass, 0 fail. | `ls -la .husky/` => `-rwxr-xr-x commit-msg`. | `.husky/commit-msg` conteudo: `node scripts/ci/commit-msg-lint.mjs "$1"`. | AGENTS.md, secao "Fluxo Git": "**Nao existe hook `commit-msg`** aqui (so `pre-commit` -> `npx lint-staged`)".

**Correção.** Corrigir a linha do AGENTS.md para descrever o hook que existe (`.husky/commit-msg` -> `node scripts/ci/commit-msg-lint.mjs`), citando os 12 tipos aceitos de scripts/ci/commit-msg-lint.mjs.

**Refutador.** Confirmei o canal inteiro: `ls -la .husky/` mostra `-rwxr-xr-x commit-msg`; o conteúdo é `node scripts/ci/commit-msg-lint.mjs "$1"`; `git ls-files .husky/` lista commit-msg e pre-commit (versionados); `git config core.hooksPath` = `.husky/_` e `.husky/_/commit-msg` despacha para ele, com `"prepare": "husky"` em package.json:37 — ou seja, o hook está ativo após npm ci, não é resíduo. AGENTS.md:75 diz o contrário ("Não existe hook `commit-msg`** aqui (só `pre-commit` → `npx lint-staged`)"). O teste citado existe mesmo em scripts/ci/commit-msg-lint.unit.mjs:117-132 com HOOK definido em :12. Um erro na evidência do achado: a suíte tem 9 testes, não 23 — rodei `node --test scripts/ci/commit-msg-lint.unit.mjs` => "# tests 9 # pass 9 # fail 0".

### implicit-any-ratchet sai verde com erros TS7 quando a chave `baseline` do JSON some ou muda de nome

`scripts/ci/implicit-any-ratchet.mjs:110`

**Defeito.** `const { baseline } = JSON.parse(...)` não valida nada. Com a chave ausente, `baseline` é `undefined` e as duas comparações numéricas (`count > baseline`, `count < baseline`) são falsas, então `runRatchet` retorna 0. É a mesma classe de "falso zero" que o cabeçalho do arquivo (:5-17) gasta 13 linhas blindando do lado do compilador, deixada aberta do lado do baseline. Os irmãos validam: typecheck-ratchet.mjs:219-223 tem `validateBaseline` e unbounded-select-ratchet.mjs:160-163 estoura no `Object.values(undefined)` (fail-closed, exit 2).

**O que acontece.** Alguém aperta a ratchet e grava o baseline com outro nome de campo (ou um merge resolve o conflito do JSON errado). A partir daí qualquer quantidade de `any` implícito passa: o job imprime "implicit-any errors: N (baseline: undefined)" e sai 0, e ninguém lê a palavra undefined num log verde.

**Evidência.** scripts/ci/implicit-any-ratchet.mjs:110 `const { baseline } = JSON.parse(readFileSync(baselinePath, "utf8"));` · :113-124 `console.log(...)` + `if (count > baseline)` / `if (count < baseline)` sem validação · chamador: .github/workflows/guards.yml:149 · mutação executada (raiz sintética, tsc falso emitindo 3 × TS7006): com `{"baseline": 0}` → `implicit-any errors: 3 (baseline: 0)` + exit=1; com `{"implicitAnyBaseline": 0}` → `implicit-any errors: 3 (baseline: undefined)` + exit=0

**Correção.** Validar o baseline carregado (`Number.isInteger(baseline) && baseline >= 0`) e lançar — o catch já converte em exit 2.

**Refutador.** Confirmado por mutação minha (raiz sintética com tsc falso emitindo 2× TS7006 + 1× TS7031, exit 2): com `{"baseline":0}` → `implicit-any errors: 3 (baseline: 0)` + exit=1; com `{"implicitAnyBaseline":0}` → `implicit-any errors: 3 (baseline: undefined)` + exit=0. Linhas conferem: scripts/ci/implicit-any-ratchet.mjs:110 `const { baseline } = JSON.parse(...)` sem validação; :115/:121 comparam contra `undefined` (ambas falsas) e cai no `return 0` de :126. O irmão valida de fato: typecheck-ratchet.mjs:219-223 `validateBaseline`. Baixei para baixo: a pré-condição exige alguém editar um JSON versionado para outro NOME de chave; JSON inválido ainda cai no catch (exit 2). O arquivo de hoje é `{ "baseline": 0 }`, correto.

### unbounded-select-ratchet não mede src/components, src/pages e src/stores — 26 consultas sem limite ficam fora do congelamento

`scripts/ci/unbounded-select-ratchet.mjs:29`

**Defeito.** `SCAN_DIRS` cobre só `src/services`, `src/hooks` e `src/lib`, com a premissa escrita na linha 28 ("componente de tela nao fala com o banco"). A premissa é falsa neste repositório: rodando o próprio `countUnbounded` do guard sobre o resto de `src/`, há 26 leituras sem limite em 19 arquivos de `src/components/`, `src/pages/` e `src/stores/`. Consulta nova nessas pastas não entra no baseline nem é reprovada.

**O que acontece.** Dev move a consulta de um service para dentro do componente (ou escreve direto na página, como já acontece em src/pages/AgentInstalledSkillsPage.tsx, 3 ocorrências): a listagem sem `.limit()` sobe para produção com o job `ratchets` verde.

**Evidência.** scripts/ci/unbounded-select-ratchet.mjs:28-29 `// Consulta nasce em service, hook e lib; componente de tela nao fala com o banco.` + `const SCAN_DIRS = [join("src", "services"), join("src", "hooks"), join("src", "lib")];` · medição com o countUnbounded do próprio guard sobre src/ fora dessas três pastas: 26 ocorrências em 19 arquivos — src/pages/AgentInstalledSkillsPage.tsx:3, src/pages/AgentWorkflowsPage.tsx:2, src/components/evaluations/RAGASMetricsPanel.tsx:2, src/components/security/SecurityMonitoringPanel.tsx:1, src/components/billing/CostOptimizationPanel.tsx:1, entre outros · mutação executada: a MESMA violação `supabase.from('agents').select('*')` em `src/pages/Nova.tsx` → `consultas sem limite: 0 (baseline: 0)`, exit=0; copiada para `src/services/nova.ts` → exit=1

**Correção.** Acrescentar `src/components`, `src/pages` e `src/stores` a SCAN_DIRS e semear o baseline com as 26 ocorrências medidas hoje (o ratchet é por arquivo, então entra sem barrar PR).

**Refutador.** Medi eu mesmo, com o `countUnbounded` do próprio guard, sobre src/components + src/pages + src/stores: 26 ocorrências em 19 arquivos (src/pages/AgentInstalledSkillsPage.tsx 3, src/components/evaluations/RAGASMetricsPanel.tsx 2, src/pages/AgentWorkflowsPage.tsx 2, src/pages/PentestPage.tsx 2, src/pages/PostmortemsPage.tsx 2, src/stores/agentBuilderStore.ts 2, resto 1 cada). Então a premissa escrita em :28 ("componente de tela nao fala com o banco") é factualmente falsa neste repo, e SCAN_DIRS (:29) cobre só services/hooks/lib. Baixei para baixo: é limitação de escopo declarada no código, e o próprio cabeçalho (:8-9) diz "Nao e gate absoluto de proposito" — o guard faz exatamente o que o código diz, só que sobre uma premissa errada. Detalhe do achado que não confirmei: o PentestPage e o PostmortemsPage não constam da lista dele, mas o total (26/19) bate.

### Medidor de órfãos: `transitivos` é sempre vazio — a cadeia de código morto (grau N) nunca é reportada

`scripts/components-orphans.mjs:115`

**Defeito.** O laço do fecho transitivo zera `onda` no começo de cada iteração (:100) e só sai pelo `break` quando a onda é vazia (:108). Logo, ao sair do laço `onda` é SEMPRE `[]`, e `const transitivos = ordenar(onda)` (:115) devolve lista vazia qualquer que seja o resultado das ondas 2..N. Os órfãos de grau N são adicionados a `conjuntoOrfao` (:109) e descartados: não aparecem em `transitivos` nem entram em `linhasTotais` (:121-122).

**O que acontece.** Uma página órfã importa um helper que só ela usa. O helper é código morto de grau 2. O teste `src/test/architecture-components-orphans.test.ts` que deveria acusar isso ("nenhum componente e orfao por transicao (cadeia de codigo morto)", :67-72) compara `medicao.transitivos` com `[]` — e como a função sempre devolve `[]`, o teste passa verde por construção, para sempre. A funcionalidade descrita em scripts/components-orphans.mjs:13-17 ("Grau N... o fecho é calculado por iteração", "sem isso... o número real fica subestimado") não existe na prática.

**Evidência.** scripts/components-orphans.mjs:99-115: `while (onda.length > 0 || pendentes === restantes) {` / `onda = [];` (:100) / `if (onda.length === 0) break;` (:108) / `const transitivos = ordenar(onda);` (:115). Mutação executada: árvore mínima em /tmp/claude-0/s/166833499375/scratchpad/prova/raiz com `src/pages/PaginaOrfa.tsx` (órfã) importando `src/components/HelperSoDaOrfa.tsx` (consumido só por ela). `medirOrfaosEm(raiz, ['src/components','src/pages'])` devolveu `{grau1:[src/pages/PaginaOrfa.tsx], transitivos: [], linhasTotais: 3}` — o helper sumiu. Com uma cópia do arquivo em que acumulo as ondas (/tmp/claude-0/s/166833499375/scratchpad/corrigido.mjs) o mesmo fixture devolve o helper em `transitivos`. Outro lado: src/test/architecture-components-orphans.test.ts:28 importa de `../../scripts/components-orphans.mjs` e :67-72 assere `.toEqual([])`. No repo real hoje o fecho corrigido dá 0 transitivos (UI 14 de grau 1, não-UI 1), então nada está sendo escondido agora — o guard é que está inerte.

**Correção.** Acumular as ondas: criar `const acumulado = []` antes do laço, fazer `acumulado.push(...onda)` logo depois do `if (onda.length === 0) break;` e devolver `ordenar(acumulado)` em `transitivos`. Com isso o teste de cadeia morta passa a medir de verdade (e `linhasTotais` volta a somar grau 1 + grau N).

**Refutador.** O defeito confere, mas o efeito é menor do que o achado sugere. Código: scripts/components-orphans.mjs:99-115 — `while (onda.length > 0 || pendentes === restantes) { onda = []; ... if (onda.length === 0) break; ... }` e `const transitivos = ordenar(onda);`. A única saída do laço é o `break` em :108, que só ocorre com `onda.length === 0`; a condição do `while` é sempre verdadeira depois de uma onda não vazia (:99). Logo `transitivos` é sempre `[]`. Reproduzi com fixture própria em /tmp/claude-0/s/166833499375/scratchpad/p (`src/pages/PaginaOrfa.tsx` órfã importando `src/components/HelperSoDaOrfa.tsx`, consumido só por ela): `medirOrfaosEm` devolveu `{"grau1":["src/pages/PaginaOrfa.tsx"],"transitivos":[],"linhasTotais":3}` — o helper de grau 2 some. E src/test/architecture-components-orphans.test.ts:67-72 assere `expect(medicao.transitivos.map(...)).toEqual([])`, ou seja, verde por construção. Rebaixo de medio para baixo porque o mesmo arquivo tem tratamento noutro ponto: `medirInalcancaveis` (scripts/components-orphans.mjs:161-257) mede alcançabilidade real a partir de `src/main.tsx` pelo compilador do TS, e um helper importado só por página inalcançável cai lá — o teste de alcançabilidade cobre a cadeia morta. O efeito observável restante é um assert inerte e `linhasTotais` (:121-122) subestimado.

### Nome de edge com underscore descarta em silêncio o verify_jwt=false do config.toml e o deploy sobe a função exigindo JWT

`scripts/edge-deploy/manifest-lib.mjs:96`

**Defeito.** O regex de seção aceita só `[a-z0-9-]` no nome da função. Um slug com `_` (válido no Supabase) não casa, cai na linha 104 (`line.startsWith('[')` → `currentFunction = null`), e o `verify_jwt = false` seguinte é descartado sem erro. Na montagem, `settings.get(name)?.verifyJwt ?? true` (linha 204) devolve `true`. A checagem de coerência da linha 177-181 também não pega: a chave nunca entrou em `settings`, então não há 'configured but missing entrypoint'. Falha aberta e muda — a configuração é ignorada em vez de recusada.

**O que acontece.** Alguém cria `supabase/functions/openclaw_webhook/` (ou qualquer slug com `_`) e declara `verify_jwt = false` no config.toml, como todo webhook público faz. O manifesto registra `verify_jwt: true`, o deploy lê esse valor como fonte de verdade e publica a função exigindo JWT: todo chamador externo (webhook do provedor, request sem sessão) passa a tomar 401, sem nenhuma mensagem de erro em CI ou no deploy. É exatamente o estrago que o comentário das linhas 168-175 do próprio arquivo diz que a tolerância de legacy existe para evitar.

**Evidência.** PARSER — scripts/edge-deploy/manifest-lib.mjs:96 `const section = line.match(/^\[functions\.([a-z0-9-]+)]$/);`, :104-106 `if (line.startsWith('[')) { currentFunction = null; continue; }`, :110 `if (verifyJwt && currentFunction) {...}`, :204 `const verifyJwt = settings.get(name)?.verifyJwt ?? true;`. CONSUMIDOR — scripts/deploy-edge-functions.sh:23 '# verify_jwt por edge, lido do manifesto (fonte de verdade)' e :37 `process.stdout.write(e.verify_jwt === true ? "true" : "false");`. MUTAÇÃO (árvore temporária com `supabase/functions/minha_fn/index.ts` e config.toml contendo `[functions.minha_fn]` + `verify_jwt = false`): `buildDeploymentManifest` devolveu `[{"name":"minha_fn","verify_jwt":true}]` — sem exceção, sem aviso. ESTADO HOJE: `ls supabase/functions | grep _` devolve só `_shared` (ignorado na linha 158) e `grep -nE '^\[functions\.[a-z0-9-]*_' supabase/config.toml` não casa nada, então o defeito é latente: ele dispara no próximo slug com underscore.

**Correção.** Ampliar o regex para `^\[functions\.([A-Za-z0-9_-]+)\]$` (os slugs que o Supabase aceita) e, no lugar de ignorar o que não casar, lançar erro para qualquer linha que comece com `[functions.` e não seja reconhecida — assim um nome fora do padrão quebra a geração do manifesto em vez de virar `verify_jwt=true` silencioso.

**Refutador.** Defeito confirmado por mutação minha: manifest-lib.mjs:96 `const section = line.match(/^\[functions\.([a-z0-9-]+)]$/)`, :104-106 zera currentFunction em qualquer '[' e :204 `settings.get(name)?.verifyJwt ?? true`. Árvore temporária com supabase/functions/minha_fn/index.ts e config.toml contendo `[functions.minha_fn]` + `verify_jwt = false`: buildDeploymentManifest devolveu [{"name":"minha_fn","verify_jwt":true}], sem exceção e sem aviso — contradição muda entre config.toml e o manifesto que scripts/deploy-edge-functions.sh:23 chama de 'fonte de verdade'. Latente confirmado: `ls supabase/functions | grep -E '[^a-z0-9-]'` só devolve _shared (ignorado em :158). Baixei de medio para baixo porque o cenário de estrago está exagerado e não verifiquei nada que o sustente: (1) o deploy real roda `npx --yes supabase ... deploy` sem versão pinada (não há 'supabase' em package.json nem node_modules/supabase), e a CLI atual lê `[functions.x] verify_jwt` do próprio config.toml — nesse ramo a função sobe com false (comportamento correto para o webhook) e quem diverge é o manifesto; (2) nos dois ramos a falha não é muda: .github/workflows/edge-deploy.yml:108 roda `node scripts/ci/check-remote-deploy.mjs` com `if: always()`, que em :64-68 compara o verify_jwt publicado com o do manifesto e sai 1 nomeando a divergência. O 'todo chamador externo toma 401 sem nenhuma mensagem em CI' não está provado; o que está provado é a perda silenciosa da declaração na geração do manifesto.

### generate-openapi.ts não ordena o readdirSync, e o CI exige diff byte a byte do arquivo gerado

`scripts/generate-openapi.ts:8`

**Defeito.** A ordem dos `paths:` do openapi.yaml é a ordem de `readdirSync`, que é a ordem do diretório no sistema de arquivos — não há `.sort()`. O job OpenAPI Sync regenera e exige `git diff --exit-code` zero. Os outros geradores do repo ordenam de propósito (gerar-matriz-edge-tabela.mjs:33 `.map(e => e.name).sort()`).

**O que acontece.** O dev cria `supabase/functions/agent-novo/` (entrada criada por último no diretório local), roda `npm run openapi:generate` e commita: o path sai no FIM do yaml. No runner o checkout do git cria as entradas em ordem de índice (ordenada), a regeneração põe `agent-novo` na posição alfabética, o diff não é zero e o job falha com "docs/api/openapi.yaml esta desatualizado. Rode 'npm run openapi:generate'" — exatamente o comando que o dev acabou de rodar. Hoje o arquivo está por acaso em ordem alfabética (89 paths, verificado), o que mostra que a ordem ordenada é a que o CI vai exigir.

**Evidência.** scripts/generate-openapi.ts:8-10 (`const functions = readdirSync(FUNCTIONS_DIR).filter((f) => !f.startsWith('_') && !f.includes('.'));` — sem sort) e :23 (`for (const func of functions)`). OUTRO LADO: .github/workflows/ci.yml:435-438 (`npm run openapi:generate` seguido de `if ! git diff --exit-code -- docs/api/openapi.yaml; then ... exit 1`). Comparação: scripts/ci/gerar-matriz-edge-tabela.mjs:30-33 usa `withFileTypes` + `.sort()`.

**Correção.** `readdirSync(FUNCTIONS_DIR, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('_')).map(e => e.name).sort()` — resolve a ordem e, de quebra, para de depender de `!f.includes('.')` para adivinhar o que é diretório.

**Refutador.** Os dois lados conferem: scripts/generate-openapi.ts:8-10 `readdirSync(FUNCTIONS_DIR).filter(...)` sem `.sort()` e :23 `for (const func of functions)`; .github/workflows/ci.yml:434-439 roda `npm run openapi:generate` e `git diff --exit-code -- docs/api/openapi.yaml` com `exit 1`. Mas a cadeia causal do achado eu não consegui provar: rodei `readdirSync('supabase/functions')` nesta máquina e a ordem JÁ sai alfabética (89 entradas, `JSON.stringify(f)===JSON.stringify([...f].sort())` → true), e os 89 `paths:` do docs/api/openapi.yaml também estão ordenados e casam. A afirmação de que 'no runner o checkout do git cria as entradas em ordem de índice (ordenada)' é suposição — não tenho runner para medir. Fica confirmado como fragilidade latente (a ordem depende do sistema de arquivos e o CI exige byte a byte), não como quebra observável: de medio para baixo.

### Mensagem de erro do inventário manda o agente consultar o banco de OUTRO produto

`scripts/inventario/gerar-banco.mjs:113`

**Defeito.** O script fixa o projeto oficial `qdlnzopxrlsoljcrcmzv` (linha 33) e recusa outro ref sem opt-in (linhas 237-241), mas as duas mensagens da conferência de origem instruem: 'Confira se o MCP usado e o SUPABASE - ZAPP WEB V2 - MCP' (linhas 113 e 127). Esse MCP aponta para `tnnnlkbymytvtqngbbqh`, outro produto — o AGENTS.md é explícito que nele não se escreve. É o texto que o operador lê justamente no momento em que o script diz que a resposta não parece ser do banco oficial.

**O que acontece.** Sessão sem token roda o `banco.sql` pelo MCP, erra o MCP, recebe o erro 'a resposta nao parece ser do banco oficial' e segue a instrução ao pé da letra: vai ao MCP do ZAPP WEB V2 e roda lá o SQL de inventário do Fator X. Na melhor hipótese o erro se repete; na pior o agente passa a tratar o banco do ZAPP como fonte do estado do Fator X.

**Evidência.** scripts/inventario/gerar-banco.mjs:113 `+ 'Confira se o MCP usado e o SUPABASE - ZAPP WEB V2 - MCP.');` e :127 (idêntico); contraste com :33 `export const PROJETO_OFICIAL = 'qdlnzopxrlsoljcrcmzv';` e :15-16 do cabeçalho, que dizem o certo ('rodar banco.sql no MCP oficial (MCP do Supabase do Fator X, db_query)'); AGENTS.md §Banco: "`SUPABASE - ZAPP WEB V2 - MCP` é `tnnnlkbymytvtqngbbqh` (outro produto): **não escrever**"

**Correção.** Trocar as duas ocorrências por 'SUPABASE FATOR X V2 - MCP (qdlnzopxrlsoljcrcmzv)'. É resíduo do port do Zapp Web V2 (o cabeçalho do workflow confirma: 'Portado do Zapp Web V2').

**Refutador.** Texto conferido nas duas linhas: gerar-banco.mjs:113 e :127 terminam com 'Confira se o MCP usado e o SUPABASE - ZAPP WEB V2 - MCP.', enquanto :33 fixa `PROJETO_OFICIAL = 'qdlnzopxrlsoljcrcmzv'` e o cabeçalho :15-16 diz o certo ('rodar banco.sql no MCP oficial (MCP do Supabase do Fator X, db_query)'). AGENTS.md §Banco: '`SUPABASE - ZAPP WEB V2 - MCP` é `tnnnlkbymytvtqngbbqh` (outro produto): não escrever'. O resíduo de port é real (inventario-estado-semanal.yml:11 'Portado do Zapp Web V2'). Baixei de 'medio' para 'baixo': o pior cenário descrito não se materializa — conferirOrigem (:110-114) recusaria também a resposta do ZAPP (tabelas não batem com o manifesto), o SQL de inventário é leitura e o script nunca grava no banco; o dano fica em mandar o operador ao MCP errado e perder uma rodada.

### lint-gate: `--gravar` sobe o baseline sem catraca e o gate não roda em workflow nenhum

`scripts/lint-gate.mjs:70`

**Defeito.** Dois problemas somados. (1) `--gravar` regrava o baseline direto (linhas 70-77), sem comparar com o valor guardado — o oposto do irmão `check-edge-validation.mjs:169-177`, que recusa gravar quando o número sobe ('A catraca só desce'). Aqui a regra é só um comentário (linhas 19-20). (2) Nenhum workflow executa `scripts/lint-gate.mjs` nem `scripts/lint-gate.unit.mjs` — o passo do `node --test` de guards.yml:129 cobre `scripts/ci/*.unit.mjs`, `scripts/edge-deploy/*.unit.mjs` e `scripts/sync-dependabot-findings.unit.mjs`, e o unit do lint-gate está em `scripts/`, fora dos três.

**O que acontece.** A catraca de supressões de ESLint por par (regra, arquivo) é inerte: ninguém a executa e o baseline que ela guarda já está defasado (o cabeçalho fala em 124 supressões, o arquivo registra 205) e aponta um comando que não é o do CI. Quem rodar `--gravar` depois de adicionar supressões grava o número maior sem aviso e transforma a regressão no novo piso. A cobertura real hoje vem do `lint-ratchet.mjs`, que soma `messages + suppressedMessages` (linha 203) e esse sim roda no job Ratchets.

**Evidência.** scripts/lint-gate.mjs:70-77 `if (flags.includes('--gravar')) { writeFileSync(BASELINE, ...` (sem nenhuma comparação com o baseline atual); contraste scripts/ci/check-edge-validation.mjs:169-177 `if (atual > teto) { console.error('ERRO: baseline não sobe...'); process.exit(1); }`; `grep -rn lint-gate .github/ package.json` → nenhum resultado (só scripts/automation.config.json:467-473, que admite: 'e o passo a ligar no ci.yml'); scripts/ci/lint-suppressions-baseline.json → `total: 205`, `comando: 'npx eslint src supabase/functions scripts e2e tests --ext .ts,.tsx -f json'` vs scripts/lint-gate.mjs:7-8 ('124 violacoes suprimidas'); scripts/ci/lint-ratchet.mjs:203 `for (const message of [...result.messages, ...(result.suppressedMessages ?? [])])`

**Correção.** Decidir entre as duas: se o lint-ratchet já cobre as supressões, apagar lint-gate.mjs + lint-gate.unit.mjs + lint-suppressions-baseline.json (código morto que finge ser trava); se for para ligar, acrescentar o `if (atual > teto) exit 1` antes do writeFileSync e um passo no guards.yml.

**Refutador.** As duas metades conferem. (1) scripts/lint-gate.mjs:70-77 faz `writeFileSync(BASELINE, ...)` direto com o `total`/`atual` do relatório, sem ler nem comparar com o baseline guardado — a regra 'so use ao BAIXAR o numero' é só comentário em :19-20; o irmão check-edge-validation.mjs:163-177 realmente compara e sai 1 ('ERRO: baseline não sobe'). (2) `grep -rn lint-gate .github/ package.json` → nenhum resultado; só scripts/automation.config.json:467-473, que classifica como `kind: legacy`, `triggers: ['manual']` e admite 'e o passo a ligar no ci.yml'; guards.yml:129 roda `node --test scripts/ci/*.unit.mjs scripts/edge-deploy/*.unit.mjs scripts/sync-dependabot-findings.unit.mjs` — scripts/lint-gate.unit.mjs está em scripts/, fora dos três globs. Defasagem também confere: cabeçalho :7-8 fala em 124 supressões, scripts/ci/lint-suppressions-baseline.json traz `total: 205`. Cobertura real existe em scripts/ci/lint-ratchet.mjs:203 (`[...result.messages, ...(result.suppressedMessages ?? [])]`), que roda no job Ratchets (guards.yml:145-146) — por isso 'baixo' e não 'medio': é código morto que parece trava, não uma trava quebrada em uso.

### llm-price-table --check fica verde com modelo faltando: o regex de extração só aceita chave com aspas simples e número decimal simples

`scripts/llm-price-table.mjs:25`

**Defeito.** A extração usa `/^\s*'([^']+)':\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/` e o `--check` (gate do job `artefatos-gerados`) só compara o arquivo gerado com o que esse mesmo regex extraiu — nunca com o conjunto real de chaves do bloco. Entrada com aspas duplas ou preço em notação científica é descartada em silêncio dos DOIS lados, então o guard confirma "em dia" com a tabela incompleta. O `throw` da linha 28 só protege o caso de ZERO extrações.

**O que acontece.** Alguém acrescenta `"openai/gpt-6": [3.0, 12.0]` em PRICES_PER_1M (aspas duplas, aceitas pelo TS e pelo ESLint do repo). `node scripts/llm-price-table.mjs --check` passa; o front fica sem o preço desse id e `aiEstimateCost` devolve null na reserva local quando a edge cost-calculator está fora — que é exatamente a divergência de preço que o cabeçalho do arquivo (:3-7) diz existir para impedir.

**Evidência.** scripts/llm-price-table.mjs:25 `const m = /^\s*'([^']+)':\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/.exec(linha);` · :53-58 modo `--check` compara `atual !== saida` (gerado contra gerado) · chamador: .github/workflows/guards.yml:213-214 `node scripts/llm-price-table.mjs --check` · fonte: supabase/functions/_shared/ai-provider.ts:58 `const PRICES_PER_1M: Record<string, [number, number]> = {` (hoje 30 chaves, todas com aspas simples — 30 extraídas, 30 no arquivo gerado: sem divergência no HEAD) · mutação executada (árvore sintética): bloco com `'openai/gpt-5': [2.5, 10.0]`, `"openai/gpt-6": [3.0, 12.0]` e `'novo-modelo': [1e-2, 4.0]` → gerado "com 1 modelos" e `--check` exit=0

**Correção.** Casar chave com aspas simples OU duplas e número com expoente, e fazer o --check comparar a contagem de chaves do bloco (`/^\s*["'][^"']+["']\s*:/`) com a contagem extraída, falhando na diferença.

**Refutador.** Confirmado por mutação minha em árvore sintética com as três formas no bloco (`'openai/gpt-5': [2.5, 10.0]`, `"openai/gpt-6": [3.0, 12.0]`, `'novo-modelo': [1e-2, 4.0]`): o gerador imprimiu "Gerado ... com 1 modelos" e `--check` imprimiu "Tabela de preco do front em dia: 1 modelos." com exit=0 — duas chaves sumiram em silêncio dos DOIS lados. Linhas conferem: scripts/llm-price-table.mjs:25 (regex só com aspas simples e `[\d.]+`), :54 `if (atual !== saida)` compara gerado contra gerado, :28 só protege o caso de ZERO extrações. Chamador confere: .github/workflows/guards.yml:214. No HEAD não há divergência: contei 30 chaves no bloco de supabase/functions/_shared/ai-provider.ts:58 e 30 extraídas. RESSALVA que o achado não cita e que reduz o alcance: .prettierrc tem `"singleQuote": true` e o lint-staged (package.json:49-52) roda `prettier --write` em *.{ts,tsx} no pre-commit, então aspas duplas seriam reescritas num commit local — mas push pelo MCP do GitHub (caminho de escrita exigido pelo AGENTS.md) não roda hook, e a notação científica não é tocada pelo prettier. Não verifiquei a afirmação sobre `aiEstimateCost` devolver null.

### Procedimento de instalação do script aponta para outro repositório e, em 404, executa um arquivo vazio em silêncio

`scripts/openclaw-remediation.sh:10`

**Defeito.** O cabeçalho manda baixar o script de `raw.githubusercontent.com/adm01-debug/fator-x-super-agentes-de-ia/main/scripts/openclaw-remediation.sh` — repositório diferente do oficial deste projeto (`adm01-debug/Fator_X_V2`, AGENTS.md). Como `wget -O` trunca/cria o destino mesmo em erro HTTP e não grava o corpo da resposta, um 404 deixa /tmp/remediate.sh vazio; `chmod +x` e `bash /tmp/remediate.sh` então saem 0 sem fazer nada.

**O que acontece.** O dono segue as três linhas do cabeçalho no PuTTY. O wget falha (repo renomeado/privado/inexistente), o bash roda um arquivo vazio, nada é impresso e ele conclui que a remediação rodou — firewall, fail2ban, backup e rotação de token continuam sem aplicar. A URL responde 404 sem autenticação daqui; não dá para distinguir "não existe" de "privado", então classifico como não confirmado qual dos dois é.

**Evidência.** scripts/openclaw-remediation.sh:9-12 `#   wget -O /tmp/remediate.sh https://raw.githubusercontent.com/adm01-debug/fator-x-super-agentes-de-ia/main/scripts/openclaw-remediation.sh` / `#   chmod +x /tmp/remediate.sh` / `#   bash /tmp/remediate.sh` e linha 18 `# Repo: github.com/adm01-debug/fator-x-super-agentes-de-ia`; AGENTS.md: `Repo adm01-debug/Fator_X_V2`. `curl -s -o /dev/null -w '%{http_code}'` nessa URL → 404.

**Correção.** Corrigir a URL para o repositório oficial e usar `wget --content-on-error -O- | bash -s` ou `set -o pipefail` com verificação de exit do wget antes do bash.

**Refutador.** CONFIRMADO em parte, com correção do cenário. Fatos que conferi: scripts/openclaw-remediation.sh:10 e :18 apontam para `adm01-debug/fator-x-super-agentes-de-ia`, diferente do repo oficial `adm01-debug/Fator_X_V2` (AGENTS.md); `curl -s -o /dev/null -w '%{http_code}'` na raw URL → 404 e na API do repo → 403 (não dá para distinguir inexistente de privado, como o achado já ressalva). Testei o comportamento do wget num servidor local: `wget -O out.sh http://127.0.0.1:8731/naoexiste.sh` cria o destino com 0 bytes, e `bash out.sh` sai 0. MAS o cenário está exagerado num ponto material: o achado diz 'nada é impresso' — o wget imprime `ERROR 404: File not found.` bem visível no terminal, então o dono não fica sem sinal nenhum; ele teria de ignorar o erro na tela. Por isso rebaixo de baixo/efeito-silencioso para baixo, e vale o mesmo contexto dos outros: script legado sem chamador (scripts/automation.config.json:155-161).

### Hardening do SSH decidido por wc -l do authorized_keys: arquivo só com linha em branco desliga root login e senha

`scripts/openclaw-remediation.sh:144`

**Defeito.** A decisão de endurecer o SSH usa `KEY_COUNT=$(wc -l < authorized_keys)` e aceita qualquer KEY_COUNT > 0 como "chave SSH detectada". wc -l conta linhas, não chaves válidas: uma linha em branco, um comentário, ou uma chave truncada/colada errado já satisfazem a condição, e aí o sed desativa PermitRootLogin e PasswordAuthentication e recarrega o sshd. O caminho inverso também erra: uma chave válida sem quebra de linha final dá wc -l = 0 e o hardening é pulado (esse lado falha seguro).

**O que acontece.** O dono cria /home/opadmin/.ssh/authorized_keys e cola a chave com um ENTER a mais, ou cola um comentário antes de ter a chave de fato. KEY_COUNT = 1, o script endurece o sshd, `systemctl reload sshd` aplica, root login e autenticação por senha somem e não há chave utilizável — lockout permanente do VPS, com a única saída sendo console de recuperação do provedor.

**Evidência.** scripts/openclaw-remediation.sh:144-154 `KEY_COUNT=$(wc -l < "/home/$NEW_USER/.ssh/authorized_keys" 2>/dev/null || echo 0)` / `if [[ "$KEY_COUNT" -gt 0 ]]; then` ... `-e 's/^#*PermitRootLogin.*/PermitRootLogin no/'` `-e 's/^#*PasswordAuthentication.*/PasswordAuthentication no/'` / `systemctl reload sshd`. O comentário da linha 140 (`cuidado: só desabilita root se opadmin tiver chave`) descreve uma checagem que o código não faz.

**Correção.** Contar chaves de verdade — `ssh-keygen -l -f authorized_keys | wc -l` (ou grep -c '^\(ssh-\|ecdsa-\|sk-\)') — e exigir >0, além de testar `sshd -t` antes do reload.

**Refutador.** CONFERI as linhas citadas: scripts/openclaw-remediation.sh:144 `KEY_COUNT=$(wc -l < "/home/$NEW_USER/.ssh/authorized_keys" 2>/dev/null || echo 0)`, 145 `if [[ "$KEY_COUNT" -gt 0 ]]`, 147-152 o sed com `PermitRootLogin no` e `PasswordAuthentication no`, 153 `systemctl reload sshd`, e o comentário da linha 140 prometendo checagem de chave que o código não faz. A crítica ao wc -l está correta (conta linhas, não chaves válidas) e não há `sshd -t` antes do reload. REBAIXO de medio para baixo: o cenário de lockout depende de o dono criar um authorized_keys malformado E de o sshd da imagem não ter override em /etc/ssh/sshd_config.d/ (comum em VPS cloud-init, onde PasswordAuthentication do .d vence o arquivo principal) — não verifiquei a imagem do VPS, logo o travamento é plausível, não certo. Soma-se o contexto do item anterior: script legado sem chamador (scripts/automation.config.json:155-161).

### HOSTINGER_TOKEN passado como argumento de linha de comando do curl (visível em ps)

`scripts/openclaw-remediation.sh:359`

**Defeito.** O token da API da Hostinger entra no argv do curl via `-H "Authorization: Bearer $HOSTINGER_TOKEN"`. Enquanto o curl roda, qualquer usuário local do VPS lê o token em /proc/<pid>/cmdline (`ps auxww`). O próprio script instrui o dono a exportar o token e reexecutar (linha 364-368), então o valor também fica no histórico do shell.

**O que acontece.** O script é rodado num VPS multiusuário (ou com um container/processo comprometido). Um `ps auxww` durante a chamada entrega um token de API capaz de mexer em firewall e VPS da conta Hostinger inteira. O item 6 das ações manuais (linha 395) fala justamente em "revogar e regerar API keys expostas".

**Evidência.** scripts/openclaw-remediation.sh:358-361 `curl -fsS -X POST \\` / `-H "Authorization: Bearer $HOSTINGER_TOKEN" \\` / `"https://developers.hostinger.com/api/vps/v1/firewall/$HOSTINGER_FIREWALL_ID/sync/$HOSTINGER_VPS_ID"`; instrução de export em linha 364-368.

**Correção.** Mandar o header por stdin: `printf 'Authorization: Bearer %s\\n' "$HOSTINGER_TOKEN" | curl -fsS -H @- ...` (curl aceita `-H @arquivo`/`@-`), que não aparece no argv.

**Refutador.** CONFERI scripts/openclaw-remediation.sh:358-361: `curl -fsS -X POST -H "Authorization: Bearer $HOSTINGER_TOKEN" ...` — o token entra no argv, visível em /proc/<pid>/cmdline enquanto o curl roda; a instrução de `export HOSTINGER_TOKEN='...'` está nas linhas 364-368 e o item 6 das ações manuais (linha 395) fala em revogar chaves expostas. É literalmente o item 5 do checklist. REBAIXO de medio para baixo: a janela é um único curl dentro de um script legado sem chamador (scripts/automation.config.json:155-161, `triggers: ["manual"]`), que não roda em CI nem em deploy, e o passo 14 só executa se as três variáveis estiverem exportadas (linha 356).

### services-dead-exports não enxerga export na forma `export { nome }` — o gate de exports órfãos não pode crescer por esse caminho

`scripts/services-dead-exports.mjs:41`

**Defeito.** `EXPORT_RE` só casa `^export [async] function`, `^export const|let|var` e `^export class`. A forma `export { nome };` (declaração separada da exportação) não é coberta, então um export sem consumidor escrito assim nunca entra em nenhuma das três categorias. O resultado alimenta um gate de verdade — `src/test/architecture-services-orphans.test.ts` importa `medirExportsMortos` e reprova quando a categoria (i) sobe —, apesar do cabeçalho do script (:29) ainda dizer "Nao e gate". Hoje há 7 arquivos de src/services com essa forma, entre eles um export de valor local (src/services/dbPostureService.ts:34 `export { classificarErro };`).

**O que acontece.** Dev adiciona um helper morto em src/services escrito como `function helper(){}` + `export { helper };`. A medição não muda, o teste de arquitetura continua verde e o export órfão entra no bundle sem aparecer em nenhuma das três listas.

**Evidência.** scripts/services-dead-exports.mjs:41-45 `const EXPORT_RE = [/^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm, /^export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm, /^export\s+class\s+([A-Za-z_$][\w$]*)/gm];` · consumidor do contrato: src/test/architecture-services-orphans.test.ts:25 `import { medirExportsMortos } from '../../scripts/services-dead-exports.mjs';` · src/services/dbPostureService.ts:34 `export { classificarErro };` (7 arquivos de src/services com a forma, fora do barril) · mutação executada: raiz sintética com `export { morto };` e `export const mortoTambem = 3;` → medição devolve total 1, só `mortoTambem`

**Correção.** Acrescentar um regex para `^export\s*\{([^}]*)\}\s*;` (sem `from`) e expandir os nomes da lista, mantendo a exclusão de re-export de types/ e presets/.

**Refutador.** Mecanismo confirmado por mutação minha: raiz sintética com `function morto(){}` + `export { morto };` + `export const mortoTambem = 3;` + `export function mortoFn(){}` → `medirExportsMortos` devolveu total 2, só mortoTambem e mortoFn; `morto` não aparece em nenhuma categoria. Linhas conferem: scripts/services-dead-exports.mjs:41-45 (três regexes: `export function`, `export const|let|var`, `export class`). Consumidor confere: src/test/architecture-services-orphans.test.ts:25 importa `medirExportsMortos` e :48-60 reprova quando a categoria (i) passa do baseline. DUAS CORREÇÕES ao achado: (1) "7 arquivos de src/services com essa forma, fora do barril" é FALSO — grep por `^\s*export\s*{[^}]*};?$` sem `from` em src/services acha 2: src/services/alertRulesService.ts:297 `export { METRIC_CATALOG };` e src/services/dbPostureService.ts:34 `export { classificarErro };` (as 5 ocorrências restantes são blocos multi-linha do barril src/services/index.ts). (2) O achado chama dbPostureService.ts:34 de "export de valor local": não é — :28-32 importa `classificarErro` de '@/lib/postgrestAvailability' e :34 só re-exporta, e esse nome tem consumidores reais (src/services/deliveryFailuresService.ts:15,69,109 e dataDeletionRequestsService.ts:12,47). O buraco de medição existe; a amostragem que o achado usou para dimensioná-lo está errada.

### services-dead-exports.unit.mjs nao e executado por nenhum workflow, mas o registro afirma que sim

`scripts/services-dead-exports.unit.mjs:1`

**Defeito.** O registro no automation.config.json diz "Roda no CI pelo glob scripts/*.unit.mjs". Esse glob nao existe em workflow nenhum: o unico `node --test` com glob e `scripts/ci/*.unit.mjs scripts/edge-deploy/*.unit.mjs scripts/sync-dependabot-findings.unit.mjs`, e a suite tambem nao esta nos `testSuites` do automation.config.json (que cobrem automation.unit.mjs, maintenance.unit.mjs, graphify-local.unit.mjs e sync-dependabot-findings.unit.mjs). Logo nem o medidor nem o teste dele rodam em CI.

**O que acontece.** Uma mudanca em scripts/services-dead-exports.mjs que volte a contar export do barril como morto (a regressao de 342 -> 594 documentada no proprio teste, linha 43-45) passa pela PR sem nenhum sinal: `node --test scripts/ci/*.unit.mjs` nao alcanca o arquivo e `node scripts/automation.mjs test` tambem nao. O `doctor` continua healthy porque so confere que o `reason` tem 12 caracteres, nunca se ele e verdade.

**Evidência.** scripts/automation.config.json, registro legacy-8b6ebe1b4fc7504b: `"reason": "Testes unitarios do medidor de exports mortos. Roda no CI pelo glob scripts/*.unit.mjs."`. | `grep -rn "unit.mjs" .github/workflows/` => guards.yml:129/180/182/186, contexto.yml:136, codeql.yml:47 — nenhum com `scripts/*.unit.mjs`. | automation.config.json `testSuites`: scripts/automation.unit.mjs, scripts/maintenance/maintenance.unit.mjs, scripts/graphify-local.unit.mjs, scripts/sync-dependabot-findings.unit.mjs. | scripts/automation.mjs:274-288 (validateConfig) e :497-529 (doctor) nunca validam o conteudo de `reason`.

**Correção.** Incluir `scripts/services-dead-exports.unit.mjs` em `testSuites` do scripts/automation.config.json (assim entra por automation-local.yml) ou acrescentar o arquivo ao comando de guards.yml:129; e corrigir o texto do registro.

**Refutador.** A parte factual confere e eu medi: automation.config.json registrations[93] (id legacy-8b6ebe1b4fc7504b) reason = "Testes unitarios do medidor de exports mortos. Roda no CI pelo glob scripts/*.unit.mjs."; `grep -rn "unit.mjs" .github/workflows/` devolve guards.yml:129/180/182/186, contexto.yml:136 e codeql.yml:47 — nenhum glob `scripts/*.unit.mjs`; testSuites do config lista só automation.unit.mjs, maintenance/maintenance.unit.mjs, graphify-local.unit.mjs e sync-dependabot-findings.unit.mjs; e vitest.config.ts:11 inclui apenas `src/**/*.{test,spec}.{ts,tsx}`, logo o vitest também não pega. O que NÃO sustento é o cenário: o medidor nunca foi gate — registrations[92] tem `"triggers": ["manual"]` e reason "Diagnostico por demanda", ou seja é manual de propósito. O defeito restante é só a frase falsa no registro.

### set-secrets.sh passa o valor do segredo na linha de comando e sobrescreve com vazio a chave opcional

`scripts/set-secrets.sh:18`

**Defeito.** Dois problemas no mesmo trecho: (1) o valor do segredo vai como argumento de `npx supabase secrets set NOME=valor`, portanto fica visível em `ps auxww` / `/proc/<pid>/cmdline` para qualquer processo da máquina enquanto o comando roda (e em history de shell); (2) as chaves são expandidas com `${VAR:-}`, então quando só a URL está exportada o comando envia `WHATSAPP_API_KEY=` (vazio) junto, em vez de não mexer nela.

**O que acontece.** (1) Rodar o script numa máquina compartilhada/runner expõe WHATSAPP_API_KEY, SLACK_BOT_TOKEN e OPENCLAW_API_TOKEN a qualquer coisa que liste processos. (2) Quem exporta só `WHATSAPP_API_URL` para corrigir a URL grava `WHATSAPP_API_KEY=''` no projeto de produção qdlnzopxrlsoljcrcmzv e derruba o envio de WhatsApp das edges — o script ainda imprime "✅ WhatsApp secrets set" e "✅ Secrets configuration complete!". O mesmo vale para OPENCLAW_API_TOKEN. (O efeito exato do CLI com valor vazio — apagar vs. gravar string vazia — NÃO FOI VERIFICADO: não há CLI do supabase instalado nesta sessão; o que está provado é que o script manda a chave com valor vazio.)

**Evidência.** scripts/set-secrets.sh:18-21 (`npx supabase secrets set \\\n WHATSAPP_API_URL="$WHATSAPP_API_URL" \\\n WHATSAPP_API_KEY="${WHATSAPP_API_KEY:-}" \\\n WHATSAPP_INSTANCE="${WHATSAPP_INSTANCE:-promo-brindes}"`), :29 (`SLACK_BOT_TOKEN="$SLACK_BOT_TOKEN"`), :37-39 (`OPENCLAW_API_TOKEN="${OPENCLAW_API_TOKEN:-}"`). Alvo correto e fixo em :8 (`PROJECT_ID="qdlnzopxrlsoljcrcmzv"`) e `set -euo pipefail` em :6 — essa parte está certa.

**Correção.** Usar `npx supabase secrets set --env-file <arquivo>` (arquivo temporário com `umask 077`, removido em `trap`), e só incluir cada chave quando a variável estiver realmente definida (`[ -n "${WHATSAPP_API_KEY:-}" ]` por chave, não só pela URL).

**Refutador.** As duas afirmações batem com o arquivo: scripts/set-secrets.sh:18-21 `npx supabase secrets set WHATSAPP_API_URL="$WHATSAPP_API_URL" WHATSAPP_API_KEY="${WHATSAPP_API_KEY:-}" ...` (valor como argv, e a chave entra expandida vazia quando só a URL está exportada — a guarda do `if` é só sobre WHATSAPP_API_URL em :17), :29 e :37-39 iguais; alvo fixo em :8 e `set -euo pipefail` em :6, como o achado reconhece. CORREÇÃO DE GRAVIDADE: de medio para baixo — não há chamador automatizado (grep em .github/, package.json, .husky/: só scripts/automation.config.json:165-166 como `manual`, e docs/AUTOMACAO_LOCAL.md:56 registra 'Sem chamador literal; manter manual'), então o `ps` visível é de uma execução manual do dono na própria máquina; e o efeito do CLI com valor vazio (apagar vs. gravar string vazia) segue NÃO VERIFICADO, como o próprio achado admite.

