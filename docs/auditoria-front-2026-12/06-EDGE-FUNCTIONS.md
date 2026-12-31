# Auditoria — frente 10: as 89 edge functions

Todo `supabase/functions` lido na íntegra: as 89 edges em Deno e os módulos de `_shared`.

- **154 arquivos esperados, 154 lidos, 0 sem declaração.**
- 174 achados brutos → **101 confirmados** (73 derrubados).
- 28 agentes, 1.541 chamadas de ferramenta, 0 erros.

## O P0 que contamina todo o produto: erro do provedor vira resposta do modelo

`supabase/functions/llm-gateway/utils.ts:16`

```ts
let content = choices?.[0]?.message?.content || error?.message || '';
```

Quando o provedor responde com erro, `choices` é `undefined` e o **texto do erro vira o
conteúdo da resposta**, com `finish_reason: 'stop'` (`utils.ts:28`) — indistinguível de uma
resposta real. Conferido por mim nos dois adaptadores que chamam o normalizador:
`providers/openai.ts:50-51` e `providers/openrouter.ts:31-32` fazem
`const result = await response.json(); return normalizeOpenAIResponse(result);` **sem checar
`response.ok`**. O gateway então devolve HTTP 200.

Efeito: estouro de cota, chave inválida, modelo inexistente ou filtro de conteúdo chegam ao
usuário como se o agente tivesse dito aquilo — no chat, na Arena, nas avaliações, nos
workflows, em tudo que passa pelo gateway. E a chamada é registrada como sucesso com 0
tokens, então a telemetria de custo e a taxa de erro por agente também mentem.

Não corrigido aqui: é o adaptador de provedor do gateway, fora do escopo do contrato 422
desta PR. É o item 1 dos próximos passos — correção de poucas linhas, em PR própria.

## P0 — quebrado agora

### doc-parse grava `documents` e `chunks` sem workspace_id/user_id — o documento some da tela sob RLS

`supabase/functions/doc-parse/index.ts:596`

**Defeito.** O insert em `documents` (596-617) e o de `chunks` (648-666) são feitos com service_role e NÃO preenchem `workspace_id` nem `user_id`. As duas tabelas têm RLS ligada e a policy de SELECT exige `workspace_id IN get_user_workspace_ids(auth.uid()) OR user_id = auth.uid()`. Como o front lê `documents`/`chunks` com o client do usuário (RLS), nenhuma das duas condições casa e a linha gravada é invisível para quem subiu o arquivo. Não há trigger que preencha esses campos.

**O que acontece.** Usuário sobe um PDF/DOCX pelo painel de conhecimento: doc-parse responde `{status:'ok', document_id, chunks:N}`, a ingestão vai para `ready` 100%, e o documento NÃO aparece na lista de fontes do notebook nem entra em busca/RAG — as estatísticas da coleção contam 0 documentos e 0 chunks. Medido em produção (qdlnzopxrlsoljcrcmzv, somente leitura): `documents` 2 linhas / 0 com workspace_id / 0 com user_id; `chunks` 2 linhas / 0 / 0.

**Evidência.** EDGE: supabase/functions/doc-parse/index.ts:596 `.insert({ collection_id: body.collection_id, title: body.filename, ... })` (sem workspace_id/user_id) e :648 `const chunkRows = chunks.map((content, i) => ({ document_id: doc.id, content, chunk_index: i, ... }))` + :666 `await supabase.from('chunks').insert(chunkRows)`. BANCO (pg_policies, produção): documents_member_select qual = `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`; chunks_member_select idêntica; pg_class.relrowsecurity = true nas duas. CHAMADOR: src/components/super-cerebro/notebook/SourcesPanel.tsx:46 `await supabaseExternal.from('documents').select('id,title', { count: 'exact' }).eq('collection_id', collectionId)` e src/services/knowledgeService.ts:53 `.from('documents')` / :107 `.from('chunks')` — todos pelo client do usuário.

**Correção.** Resolver o workspace do dono da ingestão (já disponível: `document_ingestions.workspace_id`/`user_id`, ou via collections→knowledge_bases.workspace_id) e incluir `workspace_id` + `user_id` nos dois inserts; o mesmo vale para os `audit_events` de `ocr.page` (:551), que também vão sem workspace_id.

**Refutador.** Conferi os três lados. EDGE: doc-parse/index.ts:245-247 usa `SUPABASE_SERVICE_ROLE_KEY`; :594-617 o insert em `documents` lista collection_id, title, source_type, source_url, mime_type, size_bytes, status, content_hash, chunk_*, parsed_text, metadata — sem workspace_id nem user_id; :648-666 `chunks.insert(chunkRows)` idem. BANCO (produção, só leitura): pg_policies → documents_member_select e chunks_member_select ambas `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`; pg_class.relrowsecurity=true nas duas; information_schema.columns: as 4 colunas existem, nullable, `column_default` NULL; pg_trigger: só trg_chunks_bm25, trg_chunks_fill_context_tiers e trg_chunks_search_vector em `chunks`, nenhum em `documents` — nenhum preenche os campos. Contagem conferida por mim: documents 2/0/0 e chunks 2/0/0 (total/com workspace_id/com user_id). CHAMADOR: SourcesPanel.tsx:46 e knowledgeService.ts:53,107 usam `supabaseExternal`, que recebe o access_token do usuário (externalClient.ts:41-61 `syncExternalAuth` → `setSession`), logo sob RLS. Não achei o defeito registrado em docs/ para doc-parse.

### RAGAS nunca roda: a tela manda answer vazio e o contrato exige min(1)

`supabase/functions/eval-engine-v2/index.ts:42`

**Defeito.** O schema `TestCase` exige `answer: z.string().min(1)`. O ÚNICO caminho de UI que chama a edge monta os casos de teste com `answer: ''` e `contexts: []`. Todo clique em "Executar RAGAS" cai no 422 do `parseBody` antes de qualquer avaliação.

**O que acontece.** Usuário abre Métricas RAGAS, escolhe um agente, digita as perguntas e clica em executar. Sempre recebe o toast `Erro ao executar RAGAS. Verifique o edge function eval-engine-v2.`; nenhuma linha em `eval_runs`, nenhuma métrica. A funcionalidade inteira é inalcançável pela UI.

**Evidência.** supabase/functions/eval-engine-v2/index.ts:40-45 `const TestCase = z.object({ query: ..., answer: z.string().min(1).max(8000), contexts: ... })` · src/components/evaluations/RAGASMetricsPanel.tsx:112-116 `.map((line) => ({ query: line.trim(), answer: '', contexts: [] }))` · src/components/evaluations/RAGASMetricsPanel.tsx:123 `toast.error('Erro ao executar RAGAS...')` · único chamador confirmado: `grep -rn "runRAGASEvaluation" src/ | grep -v test` devolve só RAGASMetricsPanel.tsx:12 e evalEngineService.ts:25

**Correção.** Decidir o contrato de verdade: ou a tela coleta/consulta a resposta e os contextos do agente antes de chamar, ou `answer` e `contexts` viram opcionais no schema e o motor usa só as métricas computáveis (context_precision não precisa de answer). Hoje as duas pontas discordam e nenhuma funciona.

**Refutador.** Conferi as duas pontas. supabase/functions/eval-engine-v2/index.ts:42 `answer: z.string().min(1).max(8000)` dentro de `TestCase`, usado em `test_cases` (:50) e passado a `parseBody(req, EvalInput)` (:194) — schema único, então cai no `safeParse` de supabase/functions/_shared/validation.ts:185-195, que devolve o envelope de validação (4xx) antes de qualquer avaliação. O chamador monta `answer: ''` em src/components/evaluations/RAGASMetricsPanel.tsx:112-116 e o único caminho é esse: `grep -rn "runRAGASEvaluation" src/` devolve só RAGASMetricsPanel.tsx:12,120 e evalEngineService.ts:25 (inventario/estado/edges.json registra `eval-engine-v2` com chamada só em src). A tela está roteada (src/App.tsx:53,553 → EvaluationsPage.tsx:69). Não há default nem preenchimento de `answer` em nenhum ponto. Nada em docs/ marca isso como conhecido — docs/auditoria-estado-2026-08/07-componentes-b.md:149 ainda classifica o painel como IMPLEMENTADO_TOTAL.

### llm-gateway devolve a mensagem de erro do provedor como se fosse resposta do modelo, com HTTP 200

`supabase/functions/llm-gateway/utils.ts:16`

**Defeito.** `normalizeOpenAIResponse` faz `content = choices?.[0]?.message?.content || error?.message || ''`. Nenhum dos três provedores OpenAI-compatíveis confere `response.ok` antes de chamar `response.json()`, e `withRetry` DEVOLVE a Response mesmo quando não-ok (retorna direto em 400/401/402/403, e devolve a última em 429/5xx após esgotar as tentativas). Resultado: o corpo de erro do provedor vira `content`, o loop de fallback registra `breaker.recordSuccess()` e para de tentar os outros provedores, e o gateway responde 200 com esse texto no campo `content`.

**O que acontece.** A chave do provedor expira ou os créditos acabam (401/402): o usuário vê no chat, como se fosse o agente falando, "Insufficient credits" / "Invalid API key"; `tokens` = 0 e `cost_usd` = 0, então nada indica falha. O fallback para o próximo provedor nunca acontece, porque o circuit breaker marcou sucesso. Via `agent-invoke` o mesmo texto é gravado em `agent_traces.output.resposta` como execução bem-sucedida (agent-invoke/index.ts:267 lê exatamente `gw.content`).

**Evidência.** supabase/functions/llm-gateway/utils.ts:16 `let content = choices?.[0]?.message?.content || error?.message || '';`. OUTRO LADO (produtores): providers/openrouter.ts:31-32 `const result = await response.json(); return normalizeOpenAIResponse(result);` (sem `if (!response.ok)`), idêntico em providers/openai.ts:50-51 e providers/lovable.ts:36-37. _shared/retry.ts:85 `return result;` devolve a Response não-ok (só 408/425/429/500/502/503/504 são retentados, e mesmo esses voltam após o último attempt). llm-gateway/index.ts:786 `breaker.recordSuccess();` logo após a chamada, e :1764-1765 `return new Response(JSON.stringify({ content: result.content, ...}))` com status 200. CONSUMIDOR: supabase/functions/agent-invoke/index.ts:267 `const resposta = typeof gw.content === 'string' ? gw.content : '';`.

**Correção.** Nos três provedores, checar `if (!response.ok) throw new Error(...)` antes do `json()` (como `withRetryJson` já faz em retry.ts:105), e tirar o `|| error?.message` do fallback de `content` em utils.ts:16 — erro de provedor tem de virar exceção, não conteúdo.

**Refutador.** utils.ts:16 é literalmente `let content = choices?.[0]?.message?.content || error?.message || '';`. Os três provedores OpenAI-compatíveis chamam `response.json()` sem `response.ok`: openrouter.ts:31-32, openai.ts:50-51, lovable.ts:36-37. retry.ts:85 `return result;` devolve a Response não-ok (RETRYABLE_STATUS :30 só cobre 408/425/429/500/502/503/504, e mesmo esses voltam na última tentativa por :77 `attempt < attempts - 1`); o helper que valida `ok` é outro (`withRetryJson` :105), não usado aqui. llm-gateway/index.ts:786 `breaker.recordSuccess()` vem logo após a chamada e o loop retorna em :788, então não há fallback para o próximo provedor. A resposta sai 200 com `content: result.content` (index.ts:1763-1765). CONSUMIDOR: agent-invoke/index.ts:267 `const resposta = typeof gw.content === 'string' ? gw.content : '';` — texto de erro não-vazio passa pelo guard de :268 e é gravado como execução boa.

### openclaw-webhook: INSERT em webhook_events viola NOT NULL em produção — todo evento assinado volta 500

`supabase/functions/openclaw-webhook/index.ts:146`

**Defeito.** O insert de dedupe manda apenas source, external_event_id, method, headers, body, status e response_code. Em produção (qdlnzopxrlsoljcrcmzv) as colunas webhook_id e workspace_id de public.webhook_events são NOT NULL e não têm default. O insert falha sempre com 23502 (not_null_violation), que não é 23505, então cai no ramo de erro e devolve 500 persist_failed antes de qualquer processamento. Nenhuma mensagem inbound de WhatsApp chega a ser gravada.

**O que acontece.** O runtime OpenClaw manda um evento message.inbound com HMAC e timestamp válidos. A edge responde 500 {error:'persist_failed'}, grava openclaw_events kind=webhook_persist_error e descarta a mensagem. O OpenClaw reentrega, recebe 500 de novo, e a conversa do cliente no WhatsApp nunca aparece no sistema.

**Evidência.** supabase/functions/openclaw-webhook/index.ts:146-158 → `.from('webhook_events').insert({ source: 'openclaw', external_event_id: event_id, method: 'POST', headers: {}, body: ..., status: 'received', response_code: 200 })`; :160-181 → `const code = (insertErr as {code?:string}).code; if (code === '23505') {...} ... return json(500, { error: 'persist_failed' })`. Produção (information_schema.columns, somente leitura): webhook_id uuid is_nullable=NO column_default=null; workspace_id uuid is_nullable=NO column_default=null. `select source, count(*) from public.webhook_events group by 1` devolve 0 linhas (tabela vazia).

**Correção.** Incluir webhook_id e workspace_id no insert (ou criar o registro de webhook e usar o workspace_id já validado do payload), e checar o erro antes de responder 200.

**Refutador.** Conferi os dois lados. Código: supabase/functions/openclaw-webhook/index.ts:146-158 insere só {source, external_event_id, method, headers, body, status, response_code}; :160-163 trata apenas 23505; :180 `return json(500, { error: 'persist_failed' })`. Produção (qdlnzopxrlsoljcrcmzv, information_schema.columns, somente leitura): webhook_id uuid is_nullable=NO column_default=null e workspace_id uuid is_nullable=NO column_default=null — confirmado na minha própria query. Checei também pg_trigger de public.webhook_events: 0 triggers não-internos, então não há BEFORE INSERT preenchendo as colunas. 23502 não é 23505 → cai no ramo genérico e devolve 500 antes de qualquer processamento. select count(*) from public.webhook_events = 0, coerente com nunca ter gravado.

### product-mockup: encode base64 estoura a pilha em qualquer imagem real e o erro vira 200 com a imagem original

`supabase/functions/product-mockup/index.ts:143`

**Defeito.** As 4 conversões para base64 usam `btoa(String.fromCharCode(...new Uint8Array(buffer)))`. O spread de um Uint8Array acima de ~64 mil elementos estoura `Maximum call stack size exceeded` no V8 (medido: RangeError com 200 KB). Pior: no `generate_mockup` o RangeError é engolido pelo `catch` que só empilha um step, e a função devolve 200 com `product_clean` = a imagem ORIGINAL que o usuário enviou.

**O que acontece.** Usuário sobe a foto de um produto (qualquer JPG de celular, centenas de KB), digita um prompt de background e clica em gerar. O RMBG e o FLUX respondem OK, o encode estoura, a edge responde 200 e a tela mostra `toast.success("Mockup gerado")` exibindo a foto original sem nada feito. O usuário acredita que o mockup foi gerado.

**Evidência.** supabase/functions/product-mockup/index.ts:143 `const bgBase64 = btoa(String.fromCharCode(...new Uint8Array(bgBuffer)));` (idem :102, :193, :238) · :157-163 `catch (e) { steps.push({ step: 'background_generation', status: 'error', ... }) }` · :166-170 `return jsonResponse({ product_clean: cleanProductBase64, steps, cost_usd: 0 })` com `cleanProductBase64 = product_image_base64` (:88) · src/components/tools/mockup/MockupTab.tsx:37-39 `setResultUrl(base64ToDataUrl(data.product_clean)); setSteps(data.steps); toast.success("Mockup gerado")` · medido: `node -e` com Uint8Array(200000) → `RangeError: Maximum call stack size exceeded`

**Correção.** Converter em blocos (`for (let i=0;i<bytes.length;i+=0x8000) bin += String.fromCharCode(...bytes.subarray(i,i+0x8000))`) ou usar um encoder de base64 em streaming; e no `generate_mockup` deixar de devolver 200 quando nenhum passo produziu imagem nova — step com `status: 'error'` tem de virar 502.

**Refutador.** Linhas conferidas uma a uma: supabase/functions/product-mockup/index.ts:102, :143, :193 e :238 usam `btoa(String.fromCharCode(...new Uint8Array(buffer)))`. Reproduzi no mesmo motor (V8): `Uint8Array(200000)` → `RangeError: Maximum call stack size exceeded`; com 60000 passa. O encode de :143 está dentro do `try` aberto em :131 e o `catch` de :157-163 só empilha `{ step: 'background_generation', status: 'error' }`, caindo no `return jsonResponse({ product_clean: cleanProductBase64, steps, cost_usd: 0 })` de :166-170, com `cleanProductBase64 = product_image_base64` (:88). O outro lado confirma a leitura enganosa: src/components/tools/mockup/MockupTab.tsx:37-39 faz `setResultUrl(base64ToDataUrl(data.product_clean))` e `toast.success("Mockup gerado")`. O guard de corpo não barra antes: MAX_BODY_SIZE é 10 MB (_shared/validation.ts:12) e src/services/productMockupService.ts:148 aceita até 10 MB de imagem. Ressalva única: o caminho exige `HF_API_TOKEN` setado (:89, :130) — não consigo ler os secrets de produção, então o estouro é certo no código e condicionado ao token em runtime.

## P1 — alto

### edgeTelemetry grava edge_invocations sem user_id: o painel de SLO continua vazio com 35.838 invocações registradas

`supabase/functions/_shared/edgeTelemetry.ts:34`

**Defeito.** `gravarInvocacao` insere só function_name/ok/status_code/latency_ms/error_message. A RPC que o front usa, `get_edge_slo_summary` (SECURITY DEFINER), filtra `WHERE user_id = auth.uid()`, e a view `edge_function_slo` é `security_invoker=true` sobre `edge_invocations`, cuja única policy de SELECT para `authenticated` é `user_id = (SELECT auth.uid())`. Como todas as linhas têm user_id NULL, a RPC devolve `disponivel: false` e a view devolve zero linhas — o mesmo 'em breve para sempre' que o cabeçalho do módulo (:3-7) diz ter corrigido.

**O que acontece.** Dono abre /slo depois de meses de tráfego: 'sem dados'. Em produção `select count(*) from edge_invocations` = 35838 e `count(*) filter (where user_id is null)` = 35838 — nenhuma linha é legível por usuário autenticado.

**Evidência.** EDGE supabase/functions/_shared/edgeTelemetry.ts:34-40 `.from('edge_invocations').insert({ function_name, ok, status_code, latency_ms, error_message })` — sem user_id/workspace_id (colunas existem, information_schema). BANCO: `get_edge_slo_summary` → `FROM public.edge_invocations WHERE user_id = v_user_id AND created_at >= v_since` e retorno `'disponivel', v_total > 0`; view `edge_function_slo` reloptions `{security_invoker=true}`; policy `edge_invocations do proprio usuario` SELECT USING `(user_id = ( SELECT auth.uid()))`. FRONT src/lib/slo/sloService.ts:139 `client.rpc('get_edge_slo_summary', { p_window_hours })` e :151 `.from('edge_function_slo')`.

**Correção.** Propagar o user_id (e workspace_id) do chamador para gravarInvocacao, ou trocar o filtro da RPC/policy por escopo de workspace — hoje a métrica existe e é inalcançável.

**Refutador.** Confirmado dos dois lados. _shared/edgeTelemetry.ts:34-40 insere só function_name/ok/status_code/latency_ms/error_message, com client de service_role (:14-23). É o ÚNICO escritor da tabela (grep 'edge_invocations' em supabase/functions e scripts só retorna esse arquivo), e 84 arquivos usam o wrapper. Em produção: count(*)=35892 e count(*) filter (where user_id is null)=35892. pg_get_functiondef de get_edge_slo_summary: `WHERE user_id = v_user_id AND created_at >= v_since` com `'disponivel', v_total > 0`; policy única de SELECT em edge_invocations para authenticated é `(user_id = (SELECT auth.uid()))`. Front: src/lib/slo/sloService.ts:139 `client.rpc('get_edge_slo_summary', ...)` e :150-152 `.from('edge_function_slo').select(...)`. Colunas user_id/workspace_id existem (information_schema) e sem DEFAULT. Nada em ESTADO-ATUAL.md/docs documenta isso.

### Rate limit cai no header `apikey`, que é a anon key compartilhada: um usuário consome a cota de todos

`supabase/functions/_shared/rate-limiter.ts:65`

**Defeito.** Sem `userId`, `getRateLimitIdentifier` usa `x-api-key` ou `apikey` como identificador. O `supabase-js` injeta `apikey: <anon key>` em TODA requisição do navegador, e a anon key é a mesma para o projeto inteiro. O balde vira global: `key:eyJhbGciOiJIUzI1` para todos.

**O que acontece.** Dois colaboradores usando o Mockup ao mesmo tempo: `product-mockup` usa `RATE_LIMITS.heavy` (5/min). O quinto clique do dia de qualquer um deles devolve 429 para o próximo usuário, que nunca usou a função. Mesmo efeito em `kb-translate-article` (heavy, 5/min) e `slack-verify-connection` (standard, 30/min). O IP nunca é alcançado, porque o header `apikey` sempre existe.

**Evidência.** supabase/functions/_shared/rate-limiter.ts:65-66 `const apiKey = req.headers.get('x-api-key') || req.headers.get('apikey'); if (apiKey) return \`key:${apiKey.substring(0, 16)}\`;` · node_modules/@supabase/supabase-js/dist/index.mjs:352 `if (!headers.has("apikey")) headers.set("apikey", supabaseKey);` · chamadores sem userId: supabase/functions/product-mockup/index.ts:52 `checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.heavy)`, supabase/functions/kb-translate-article/index.ts:29-30, supabase/functions/slack-verify-connection/index.ts:30-31 · contraste correto: supabase/functions/skill-classify-llm/index.ts:345 `getRateLimitIdentifier(req, userId)`

**Correção.** Ignorar `apikey` (é chave pública de projeto, não identidade) e manter só `x-api-key` + IP; e nas três edges acima mover o `checkRateLimit` para depois da autenticação, passando o `user.id` — é o que `skill-classify-llm` já faz.

**Refutador.** supabase/functions/_shared/rate-limiter.ts:65-66 confere: sem `userId`, o identificador vira `key:${apiKey.substring(0,16)}` a partir de `x-api-key` ou `apikey`. Verifiquei no cliente que o header sempre existe: node_modules/@supabase/supabase-js/dist/index.mjs:352 `if (!headers.has("apikey")) headers.set("apikey", supabaseKey)` dentro de `fetchWithAuth`, usado também pelo FunctionsClient — ou seja, toda chamada do navegador leva a MESMA chave de projeto, e o ramo de IP (:67-69) nunca é alcançado. Os três chamadores citados batem: product-mockup/index.ts:52 `checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.heavy)` (heavy = 5/min, :30), kb-translate-article/index.ts:29-30 (heavy) e slack-verify-connection/index.ts:30-31 (standard, 30/min); o contraste citado também é real (skill-classify-llm/index.ts:345 passa `userId`). Não está documentado: docs/qa/04-PLANO.md:1854,1865 só registram o RATE-01 (contador por isolate) e chegam a afirmar que o identificador "cai para IP", o que esta medição contradiz.

### Agendamento de workflow pelo cron sempre falha: o runner exige JWT de usuário final e o cron manda service_role

`supabase/functions/agent-workflow-runner/index.ts:394`

**Defeito.** O runner resolve o usuário com `userClient.auth.getUser()` e lança `Unauthorized` quando não há usuário. A chave service_role não representa um usuário (sem claim `sub`), então a invocação do cron cai no catch e vira 500.

**O que acontece.** Um agendamento com `target_type = 'workflow'` dispara: `cron-executor` chama a edge com `Authorization: Bearer <service_role>`, `getUser()` não devolve usuário, o handler lança e responde 500 `{"error":"Internal server error"}`; o cron grava a execução como `failed` com "Workflow runner returned 500". Nenhum workflow agendado roda, apesar do comentário no cron afirmar que agora "dispara a edge que executa de fato".

**Evidência.** supabase/functions/agent-workflow-runner/index.ts:394-401 `const userClient = createClient(..., requireEnv('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } }); const { data: { user } } = await userClient.auth.getUser(); if (!user) throw new Error('Unauthorized');` e 512-517 (catch → 500). Outro lado: supabase/functions/cron-executor/index.ts:170-172 (comentário "Agora disparam a edge que executa de fato"), 176-182 `Authorization: Bearer ${serviceRoleKey}`, 188-190 `if (!resp.ok) { execStatus = 'failed'; execError = \`Workflow runner returned ${resp.status}\` }`.

**Correção.** Aceitar invocação de serviço: se o Authorization for a service_role (ou um header interno assinado), pular o `getUser()` e usar `created_by = null`/um ator de sistema, mantendo a checagem de workspace do workflow.

**Refutador.** Conferido nos dois lados e na biblioteca. Runner: :394-401 cria userClient anon com `Authorization` do chamador e `if (!user) throw new Error('Unauthorized')`; :512-517 catch → 500 `{"error":"Internal server error"}`. Cron: cron-executor/index.ts:176-182 chama a edge com `Authorization: Bearer ${serviceRoleKey}` e :188-190 marca `failed` com `Workflow runner returned ${resp.status}`. Caminho de auth verificado em node_modules/@supabase/auth-js/dist/module/GoTrueClient.js:2704-2719: com header Authorization customizado ele faz GET /user com esse JWT — token service_role não tem `sub` de usuário, então `data.user` vem null. Ressalva: produção tem 0 linhas em `cron_schedules`, mas a UI cria esse agendamento (WorkflowSchedulerTab.tsx:59 `target_type: 'workflow'`), então falha no primeiro uso.

### Runner carrega o workflow com service_role sem checar workspace: qualquer autenticado executa e grava em workspace alheio

`supabase/functions/agent-workflow-runner/index.ts:420`

**Defeito.** O workflow é buscado pelo client service_role apenas por `id`, sem nenhuma validação de membership. O mesmo vale para `agents` (linha 314). As policies de `agent_workflows` existem no banco mas são contornadas justamente porque o client é service_role.

**O que acontece.** Usuário do workspace A descobre (ou adivinha) o UUID de um workflow do workspace B e chama a edge com `accept: text/event-stream`. O runner executa os nós desse workflow; um nó `crm_action` grava com `workspace_id` vindo de `wf.workspace_id` (linha 462 → executeCrmAction linha 119/148), inserindo deal/contato/empresa dentro do CRM do workspace B e disparando os eventos `deal.created`/`contact.created` nele.

**Evidência.** supabase/functions/agent-workflow-runner/index.ts:420-425 `await supa.from('agent_workflows').select('*').eq('id', workflow_id).single()` (sem `.eq('workspace_id', ...)`), com `supa` = service_role (linha 393); linha 462 `executeNode(node, ctx, supa, lovableKey, wf.workspace_id ?? null)`; linha 148 `workspace_id: workspace`. Outro lado (banco, produção `qdlnzopxrlsoljcrcmzv`): policy `agent_workflows_member_select` = `workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) OR user_id = auth.uid()` — proteção que o service_role ignora.

**Correção.** Ler o workflow com o client do usuário (anon + JWT do chamador), ou manter o service_role e validar antes com `validateWorkspaceMembership(admin, user.id, wf.workspace_id)` retornando 403.

**Refutador.** Conferido linha a linha: index.ts:420-425 `supa.from('agent_workflows').select('*').eq('id', workflow_id).single()` sem filtro de workspace, com `supa` = service_role (:393); :313 faz o mesmo em `agents`; :462 passa `wf.workspace_id` adiante e :148 grava `workspace_id: workspace` no insert de `crm_deals`. Não há `validateWorkspaceMembership` em lugar nenhum do arquivo (grep no arquivo: 0 ocorrências). Em produção a policy `agent_workflows_member_select` restringe por workspace — e o service_role a ignora. Rebaixado de crítico para alto: exige adivinhar/descobrir um UUID v4 de workflow alheio (produção tem 0 linhas em `agent_workflows`), e quem consegue executar nós já obtém a chave pelo nó `transform`.

### Caminho síncrono do workflow runner não executa nada, mas a UI diz "Execução concluída"

`supabase/functions/agent-workflow-runner/index.ts:507`

**Defeito.** Só o ramo SSE (`accept: text/event-stream`) executa os nós. O ramo síncrono insere a linha de run com `status: 'running'` e responde `{ run_id, status: 'queued' }` sem orquestrar nada, e não existe worker que consuma `agent_workflow_runs`.

**O que acontece.** O usuário clica em Executar no Orquestrador. `supabaseExternal.functions.invoke` não manda o header `accept`, então cai no ramo síncrono: nenhum nó roda, nenhuma chamada de LLM, nenhum `crm_action`; a linha fica `running` para sempre (a tela de workflows calcula taxa de sucesso em cima dela) e o usuário vê o toast verde "Execução concluída".

**Evidência.** supabase/functions/agent-workflow-runner/index.ts:385 `const isStream = req.headers.get('accept') === 'text/event-stream';`; 427-434 insert com `status: 'running'`; 506-509 `// Sync fallback` → `return new Response(JSON.stringify({ run_id: run.id, status: 'queued' }))`. Outro lado: src/hooks/useAgentWorkflows.ts:149-152 `functions.invoke('agent-workflow-runner', { body: { workflow_id, input } })` (sem `accept`), src/components/agent-builder/modules/OrchestratorModule.tsx:90-91 `const result = await runWorkflow(active.id, parsed); toast.success('Execução concluída');`. Consumidores de `agent_workflow_runs` no repo: só leitura (src/hooks/useAgentWorkflows.ts:138, src/pages/AgentWorkflowsPage.tsx:113) — nenhum worker. Produção: 0 linhas em `agent_workflow_runs`.

**Correção.** No ramo síncrono, executar o `topoSort`/`executeNode` e devolver o resultado final (ou enfileirar de verdade em `queue-worker` e marcar `status: 'queued'`). Enquanto isso, o front deve mandar `accept: text/event-stream` e consumir o SSE.

**Refutador.** Confirmado nos dois lados. Edge: :385 `const isStream = req.headers.get('accept') === 'text/event-stream'`, :438 `if (isStream)` envolve todo o `topoSort`/`executeNode`, :506-509 `// Sync fallback` → responde `{ run_id, status: 'queued' }` sem executar nada. Front: useAgentWorkflows.ts:149-151 `functions.invoke('agent-workflow-runner', { body: {...} })` e node_modules/@supabase/functions-js/dist/module/FunctionsClient.js:198-221 só injeta Content-Type — nenhum `accept` — logo cai sempre no ramo síncrono; OrchestratorModule.tsx:90-91 dá `toast.success('Execução concluída')`. Nenhum worker lê `agent_workflow_runs` (grep em src/ e supabase/: só os selects de useAgentWorkflows.ts:138 e AgentWorkflowsPage.tsx:113); produção tem 0 runs. CORREÇÃO no cenário: a parte "a tela de workflows calcula taxa de sucesso em cima dela" está errada — o insert de :427-434 não preenche `workspace_id` nem `user_id`, e a policy `agent_workflow_runs_member_select` exige um dos dois, então a linha `running` fica invisível para o front.

### browser-agent-run busca qualquer URL sem validação de destino (SSRF autenticado)

`supabase/functions/browser-agent-run/index.ts:37`

**Defeito.** `fetchAndSimplify` faz `fetch` do `start_url` do payload com `redirect: 'follow'` e nenhuma checagem de esquema, host ou faixa de IP; a edge roda com a v1 do contrato, que o próprio contrato documenta como aceitando "qualquer esquema de URL". Pior: a ação `navigate` usa uma URL escolhida pelo LLM (`decision.text`) sem validação alguma. O conteúdo buscado volta ao chamador em `final_result`/`steps`.

**O que acontece.** Qualquer usuário autenticado chama com `start_url: 'http://169.254.169.254/latest/meta-data/'` ou um host interno: a edge busca, o texto da resposta entra no DOM simplificado, vai para o LLM e é persistido em `browser_sessions.steps`, de onde o usuário lê (browserAgentService.getSession). Injeção de prompt na página também consegue redirecionar o agente para hosts internos via `navigate`.

**Evidência.** browser-agent-run/index.ts:37-42 `const resp = await fetchWithTimeout(url, { headers: {...}, redirect: 'follow' })` (nenhuma validação antes); :236-240 `parseBody(req, BrowserAgentRunContracts, { defaultVersion: 'v1' })`; :283 `const dom = await fetchAndSimplify(currentUrl)`; :302-303 `else if (decision.action === 'navigate') { if (decision.text) currentUrl = decision.text; }`. Outro lado do contrato: supabase/functions/_shared/contracts.ts:698-711 — "v1 reproduz exatamente o schema inline ... e `start_url` aceitando qualquer esquema de URL", `start_url: z.string().url()` sem refine (o refine http/https só existe na v2, :715-720, que a edge não usa). Padrão já existente no repo para o mesmo risco: notification-sender/index.ts:287-302 (`PRIVATE_IP_PATTERN` + `isValidWebhookUrl`).

**Correção.** Aplicar o mesmo guarda de `isValidWebhookUrl` (https/http, bloqueio de localhost/10./172.16-31./192.168./169.254./::1/fc00:/fe80: e IP nu) ao `start_url` e a cada `navigate`, e subir o default do contrato para v2.

**Refutador.** Conferido. browser-agent-run/index.ts:37-41 `fetchWithTimeout(url, { headers: {...}, redirect: 'follow' })` sem nenhuma checagem de esquema/host/IP antes; :236-241 `parseBody(..., { defaultVersion: 'v1' })`; :283 `const dom = await fetchAndSimplify(currentUrl)`; :302-303 `else if (decision.action === 'navigate') { if (decision.text) currentUrl = decision.text; }` — URL escolhida pelo LLM, sem validação. Contrato: _shared/contracts.ts:704-709 v1 com `start_url: z.string().url()` puro e o comentário :697-701 dizendo em letras que a v1 aceita "qualquer esquema de URL"; o refine http/https só existe na v2 (:713-721). A v2 não é alcançada: _shared/validation.ts:95 lê a versão de `x-api-version` e src/services/browserAgentService.ts:43 invoca sem esse header. O guard análogo existe no repo, como o achado diz: notification-sender/index.ts:288-302. NÃO VERIFICADO: se 169.254.169.254 ou hosts internos respondem de dentro do isolate da Supabase — não dá para medir em leitura; o defeito confirmado é a ausência de validação de destino, não a exploração.

### cerebro-query: SSE cru do llm-gateway repassado ao front, que nao decodifica frame nenhum

`supabase/functions/cerebro-query/index.ts:286`

**Defeito.** cerebro-query faz `resp.body.pipeThrough(...)` do corpo do llm-gateway sem traduzir nada, e o llm-gateway emite frames SSE (`data: {"token":...}\n\n`, `data: [DONE]\n\n`). O consumidor unico desse stream (SearchTab) concatena os bytes brutos em `fullText` e so corta o sentinel de citacoes — nunca filtra linhas `data: ` nem extrai `.token`. Outros consumidores de stream do repo fazem isso (src/hooks/useStreamingResponse.ts:185, src/services/workflowsService.ts:299); este nao.

**O que acontece.** Na aba Busca do Super Cerebro, a resposta exibida e o SSE literal: dezenas de linhas `data: {"token":"Ola","model":"claude-sonnet-4.6","provider":"anthropic"}` seguidas de `data: [DONE]`, em vez do texto da resposta. As citacoes ainda aparecem (o sentinel e cortado), mas o corpo e ilegivel.

**Evidência.** supabase/functions/cerebro-query/index.ts:286-296 `const transformed = resp.body.pipeThrough(new TransformStream({ flush(controller) { controller.enqueue(tail); } }));` (sem transform por chunk) ; supabase/functions/llm-gateway/index.ts:1383 `controller.enqueue(encoder.encode(\n  \`data: ${JSON.stringify({ token, model: opt.model, provider: opt.provider })}\n\n\`,\n));` e :1411 `controller.enqueue(encoder.encode('data: [DONE]\n\n'));` ; src/components/super-cerebro/SearchTab.tsx:131-137 `const chunkValue = decoder.decode(value, { stream: !done }); fullText += chunkValue; const { text } = splitCitationsSentinel(fullText); setSearchResults(text);` ; src/types/cerebroCitations.ts:22-33 `splitCitationsSentinel` so faz `lastIndexOf(CITATIONS_SENTINEL)` e `JSON.parse` do rabo

**Correção.** Decodificar o SSE de um dos dois lados: ou cerebro-query converte cada frame em texto puro antes de repassar, ou SearchTab filtra `data: ` e concatena `parsed.token` (como useStreamingResponse.ts ja faz).

**Refutador.** Confirmado nos dois lados. Produtor: llm-gateway/index.ts:1235 entra no ramo stream, :1381-1384 enfileira `data: ${JSON.stringify({token, model, provider})}\n\n`, :1407-1411 o evento final e `data: [DONE]\n\n`, :1475 responde text/event-stream. Repasse: cerebro-query/index.ts:286-296 faz `resp.body.pipeThrough(new TransformStream({ flush(...) }))` — so `flush`, nenhum `transform` por chunk, nada traduz. Consumidor: SearchTab.tsx:128-137 `fullText += decoder.decode(value,...)` e so `splitCitationsSentinel(fullText)`; src/types/cerebroCitations.ts:22-33 so corta o sentinel — nao filtra `data: ` nem le `.token`. Contraste real no repo: src/hooks/useStreamingResponse.ts e src/services/workflowsService.ts fazem o parse. NAO esta documentado — ao contrario, docs/auditoria-2026-12-14/itens.csv:769 (CQ-07) afirma 'Caminho stream ok', entao este achado corrige o registro.

### Sonda do CRM legado manda `entities: []` e o schema exige 1 item: a tela sempre mostra Bitrix24 desconectado

`supabase/functions/crm-bitrix-sync/index.ts:44`

**Defeito.** O schema declara `entities` com `.min(1)`, e `.default([...])` só vale para `undefined`. O front chama a edge de propósito com array vazio para usar a função como sonda de conexão, então o corpo é rejeitado com 422 antes de autenticar/ler o token.

**O que acontece.** Workspace com token do Bitrix24 válido em `workspace_secrets`. A tela "CRM legado" chama a sonda, recebe 422 (`FunctionsHttpError` com mensagem genérica que não casa com /conectado|configurado/), cai no `catch` e devolve `{ connected: false }`. O badge fica sempre "desconectado" e o botão de teste reporta falha, mesmo com a migração funcionando.

**Evidência.** supabase/functions/crm-bitrix-sync/index.ts:44-49 `entities: z.array(z.enum([...])).min(1).max(4).optional().default(['company','contact','deal'])` e 130-131 `const parsed = await parseBody(req, SyncInput); if (parsed.error) return parsed.error;`; supabase/functions/_shared/validation.ts:186-195 (falha de schema → `validationErrorResponse`, 422). Outro lado: src/services/crmService.ts:670-672 (comentário "usamos a própria edge de migração com `entities: []`: ela autentica, valida o vínculo com o workspace e lê o token, mas não pagina nenhuma entidade") e 683-686 `functions.invoke('crm-bitrix-sync', { body: { workspace_id: wsId, entities: [] } })`; consumo em src/components/integrations/MigracaoCrmLegado.tsx:32 e :45.

**Correção.** Remover o `.min(1)` (array vazio = sonda, nenhuma entidade paginada) ou dar à sonda um campo próprio, por exemplo `probe: true`, tratado antes do laço de entidades.

**Refutador.** Confirmado nos dois lados. crm-bitrix-sync/index.ts:43-48 `entities: z.array(z.enum([...])).min(1).max(4).optional().default([...])` — `.default` só cobre `undefined`, então `[]` reprova no `.min(1)`; :129-131 `parseBody` roda antes de tudo (antes até do 503 de BITRIX24_DOMAIN) e _shared/cors.ts:490-496 `validationErrorResponse` responde 422 por padrão. Front: crmService.ts:683-685 invoca com `entities: []` de propósito (comentário :664-667) e :686-692 só trata mensagem que case com /conectado|configurado/ — a de FunctionsHttpError não casa → cai no catch → `{connected:false}` (MigracaoCrmLegado.tsx:32,45). Não é duplicata: docs/auditoria-front-2026-12/05-COMPONENTES.md (seção "Falha da edge vira CRM legado Disconnected") registra só o lado do front engolindo o erro, partindo da premissa de que a edge funcionaria; a causa no servidor (a sonda nunca passa da validação) é nova.

### dr-orchestrator inventa o RPO com Math.random() e grava em dr_drills; a tela mostra o número como métrica medida contra o SLA

`supabase/functions/dr-orchestrator/index.ts:168`

**Defeito.** rpoActual não mede nada: é `30 + Math.floor(Math.random() * 60)`. Esse valor vai para complete_dr_drill(p_actual_rpo_seconds) e fica em public.dr_drills.actual_rpo_seconds, de onde a tela de DR Drills o lê e desenha uma barra de progresso contra rpo_target_seconds. É dado sintético gravado em tabela de produção e apresentado como evidência de drill — justamente o que o AGENTS.md proíbe.

**O que acontece.** O dono roda um drill de disaster recovery para ter evidência de GRC. A tela mostra 'RPO 47s / 300s' com barra verde. O número foi sorteado; se o RPO real estivesse estourado, a tela mostraria verde do mesmo jeito. O relatório de conformidade fica apoiado num valor aleatório.

**Evidência.** supabase/functions/dr-orchestrator/index.ts:167-176 → `// RPO = ... (simulated as small)` / `const rpoActual = 30 + Math.floor(Math.random() * 60);` / `await userClient.rpc('complete_dr_drill', { ..., p_actual_rpo_seconds: rpoActual, ... })`; :190 devolve `rpo_actual: rpoActual`. Outro lado: src/services/drDrillService.ts:148-153 (`executeDrill` devolve rpo_actual) e src/pages/DRDrillsPage.tsx:320-322 → `{fmtDuration(d.actual_rpo_seconds)} / {fmtDuration(d.rpo_target_seconds)}` + `<Progress value={Math.min((d.actual_rpo_seconds / d.rpo_target_seconds) * 100, 150)} />`.

**Correção.** Ou medir o RPO de verdade (diferença entre o início do drill e o captured_at mais recente em dr_snapshots, que já existe), ou gravar NULL e marcar o drill como simulado, para a tela não exibir um número medido que não foi medido.

**Refutador.** Linhas batem exatamente. supabase/functions/dr-orchestrator/index.ts:167-168 `// RPO = ... (simulated as small)` / `const rpoActual = 30 + Math.floor(Math.random() * 60);`; :170-173 passa p_actual_rpo_seconds: rpoActual para complete_dr_drill via userClient; :190 devolve rpo_actual. Outro lado conferido: src/services/drDrillService.ts:148-153 (executeDrill) e src/pages/DRDrillsPage.tsx:315-324 → label 'RPO (atual / meta)', `{fmtDuration(d.actual_rpo_seconds)} / {fmtDuration(d.rpo_target_seconds)}` e `<Progress value={Math.min((d.actual_rpo_seconds / d.rpo_target_seconds) * 100, 150)} />` — nada na tela marca o valor como simulado, embora os passos isolate/restore digam 'simulated' no código (:93, :108). Não está em ESTADO-ATUAL.md: o §5.1 que grep encontrou é sobre PromptExperimentsPage, outro caso.

### hf-autotrain responde "repo_created" sem conferir se o repositório foi mesmo criado no Hugging Face

`supabase/functions/hf-autotrain/index.ts:124`

**Defeito.** Em `start_training`, as respostas de `whoami-v2` (:121-123) e de `repos/create` (:124-127) são descartadas sem checar status: o retorno de `fetchWithTimeout` do create nem é atribuído. Se o token for inválido ou o nome já existir, a função ainda devolve 200 com `status:'repo_created'`, `repo_id`/`job_id`/`repo_url` montados a partir de `whoami.name` (que vira `undefined` quando o whoami falha) e grava um trace `finetune_started` dizendo `status:'repo_created'`.

**O que acontece.** HF_API_TOKEN sem permissão de escrita (ou repo homônimo já existente): a tela mostra o toast "Treinamento iniciado: <usuario>/<repo>" ou "undefined/fatorx-finetune-172...", grava a linha em fine_tune_jobs com esse hf_repo_id, e o link do modelo leva a um 404 no Hugging Face. Ninguém — nem o usuário nem o trace — tem como saber que a criação falhou.

**Evidência.** supabase/functions/hf-autotrain/index.ts:121 `const whoResp = await fetchWithTimeout('https://huggingface.co/api/whoami-v2', ...)` / :123 `const hfUsername = (whoami as Record<string,string>).name;` (sem `whoResp.ok`); :124 `await fetchWithTimeout('https://huggingface.co/api/repos/create', { method:'POST', ... })` — resultado não atribuído nem verificado; :139-141 `return hfJsonResponse(req, { status: 'repo_created', repo_id: `${hfUsername}/${repoName}`, ... })`. CHAMADOR: src/pages/FineTuningPage.tsx:219 `toast.success(result.job_id ? `Treinamento iniciado: ${result.job_id}` : ...)` e :225 `hfRepoId: result.repo_url?.replace('https://huggingface.co/','') ?? repoName`.

**Correção.** Checar `whoResp.ok` e o status do `repos/create` (aceitando 409 como "já existe") e devolver erro explícito quando qualquer um falhar, antes de gravar o trace e de responder `repo_created`.

**Refutador.** hf-autotrain/index.ts:121-123: `const whoResp = await fetchWithTimeout('https://huggingface.co/api/whoami-v2', ...)`, `const whoami = await whoResp.json()`, `const hfUsername = (whoami as Record<string,string>).name;` — `whoResp.ok` nunca é lido, então token inválido vira `hfUsername === undefined`. :124-127 o `fetchWithTimeout` de `repos/create` não tem o retorno sequer atribuído. :139-145 devolve 200 com `status:'repo_created'`, `repo_id`/`job_id`/`repo_url` montados com esse `hfUsername`, e :131-137 grava o trace `finetune_started` com `output.status:'repo_created'`. Contraste no mesmo arquivo: `check_status` :169 confere `if (!repoResp.ok) return ... 404` — ou seja, o padrão existe e falta só aqui. CHAMADOR: FineTuningPage.tsx:219 `toast.success(result.job_id ? ...)` e :225 `hfRepoId: result.repo_url?.replace('https://huggingface.co/','') ?? repoName` grava em fine_tune_jobs sem conferir nada.

### kb-analyze-gaps grava kb_query_gaps sem workspace_id/user_id: o front nunca consegue ler as lacunas que acabou de mandar criar

`supabase/functions/kb-analyze-gaps/index.ts:92`

**Defeito.** O upsert usa `supabaseAdmin` (service_role, que ignora RLS na escrita) e grava sem `workspace_id` e sem `user_id`. A leitura do front é com o client autenticado e a policy `kb_query_gaps_member_select` exige `workspace_id IN get_user_workspace_ids(auth.uid()) OR user_id = auth.uid()`. Com as duas colunas NULL, nenhuma linha é visível para ninguém — a análise grava num buraco.

**O que acontece.** Usuário clica 'Analisar Lacunas': o toast informa 'N lacunas encontradas, M sugestões geradas' e a lista logo abaixo continua 'Nenhuma lacuna. Execute uma análise.' — para sempre, inclusive para o dono do workspace.

**Evidência.** EDGE supabase/functions/kb-analyze-gaps/index.ts:92-101 `.from('kb_query_gaps').upsert({ knowledge_base_id, query, query_normalized, best_match_score, last_seen_at }, { onConflict: 'knowledge_base_id,query_normalized' })` (colunas workspace_id e user_id existem na tabela). BANCO: policy `kb_query_gaps_member_select` USING `((workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid())))) OR (user_id = ( SELECT auth.uid())))`. FRONT src/services/knowledgeManagementService.ts:262-271 `supabaseExternal.from('kb_query_gaps').select('*').eq('knowledge_base_id', ...)` e src/pages/KnowledgeManagementPage.tsx:338-344 (toast com res.gaps_recorded) + :351 ('Nenhuma lacuna').

**Correção.** Incluir `workspace_id: baseWorkspaceId` (já resolvido em :53) e `user_id: auth.user!.id` no upsert.

**Refutador.** Confirmado dos dois lados. kb-analyze-gaps/index.ts:38 `const supabase = supabaseAdmin` (service_role, ignora RLS na escrita) e :92-101 upsert com knowledge_base_id/query/query_normalized/best_match_score/last_seen_at — sem workspace_id e sem user_id (ambas as colunas existem e sem DEFAULT, information_schema). Leitura do front é com client de usuário: src/services/knowledgeManagementService.ts:261-266 `supabaseExternal.from('kb_query_gaps').select('*').eq('knowledge_base_id', ...)`; policy `kb_query_gaps_member_select` USING `((workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid())))) OR (user_id = (SELECT auth.uid())))` → com as duas NULL, zero linhas para qualquer um. UI bate com o cenário: src/pages/KnowledgeManagementPage.tsx:338-341 (toast com res.gaps_recorded) e :352-354 ('Nenhuma lacuna. Execute uma análise.'). baseWorkspaceId já está resolvido em :53, então a correção proposta é aplicável.

### Tradução de artigo é gravada com workspace_id e user_id nulos, então a RLS esconde a linha do próprio usuário

`supabase/functions/kb-translate-article/index.ts:151`

**Defeito.** O insert em `kb_translations` é feito com service_role e não preenche `workspace_id` nem `user_id`, que são justamente as duas colunas que a policy de SELECT usa. A linha entra no banco e fica invisível para qualquer usuário autenticado.

**O que acontece.** Usuário traduz um artigo da base de conhecimento: a edge gasta a chamada de LLM, grava a linha e devolve a tradução no corpo da resposta (aparece uma vez na tela). Ao recarregar, `listTranslations` não traz nada — a policy exige `workspace_id IN get_user_workspace_ids(auth.uid()) OR user_id = auth.uid()` e as duas são NULL. `markTranslationReviewed` também nunca casa nenhuma linha (UPDATE com 0 linhas e sem erro). A tradução paga some.

**Evidência.** supabase/functions/kb-translate-article/index.ts:151-163 `.from('kb_translations').insert({ article_id, source_language, target_language, source_hash, translated_title, translated_content_json, translation_method: 'ai' })` — sem workspace_id/user_id · policy medida em produção (02/12/2026, somente leitura): `kb_translations_member_select USING ((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))` · colunas existem: src/integrations/supabase/types.ts:8782,8784 `user_id: string | null`, `workspace_id: string | null` · src/services/knowledgeManagementService.ts:237-244 `listTranslations` lê com o client do usuário

**Correção.** Preencher `workspace_id: articleWorkspaceId` e `user_id: auth.user.id` no insert — os dois valores já estão em escopo nas linhas 71-75.

**Refutador.** Insert conferido em supabase/functions/kb-translate-article/index.ts:151-163 (com client de service_role, :52-55): não manda `workspace_id` nem `user_id`. Medi em produção (somente leitura): `kb_translations` tem RLS ligada, as duas colunas são nullable e sem default, o único trigger é `tr_kb_translations_updated->update_updated_at_column` (não preenche nada), e a policy de SELECT é `kb_translations_member_select`: `workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) OR user_id = auth.uid()` — com ambas NULL, nenhuma linha casa. O UPDATE (`kb_translations_member_update`: `user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id)`) também não casa, logo markTranslationReviewed (src/services/knowledgeManagementService.ts:255-257, client do usuário) afeta 0 linhas sem erro. Os dois valores estão mesmo em escopo (:71-72 `articleWorkspaceId`, :75 `auth.user.id`). Correção ao cenário descrito: `listTranslations` (:236-243) não "não traz nada" — ela ordena por `.order('language')` e `kb_translations` não tem coluna `language` (medido: id, agent_id, workspace_id, user_id, created_at, updated_at, version, reviewed, source_hash, source_language, target_language, translated_content_json, translated_title, translation_method, article_id), então essa consulta falha por outro motivo; o defeito do insert segue de pé.

### lgpd-manager exporta/apaga/anonimiza dados de QUALQUER usuário por uuid, sem amarrar o titular ao workspace

`supabase/functions/lgpd-manager/index.ts:62`

**Defeito.** Quando `target_user_id !== user.id`, o guard só confere se o CHAMADOR é owner/admin do próprio workspace. Não confere que o titular alvo pertence a esse workspace. Em seguida todas as consultas usam `supabaseAdmin` (service_role, sem RLS) filtrando apenas por `user_id`, nunca por `workspace_id` — e as seis tabelas envolvidas TÊM a coluna `workspace_id` (medido no schema de produção).

**O que acontece.** Qualquer pessoa que seja owner/admin de um workspace (criar um workspace já dá o papel) envia `{action:'delete_data', scope:'all', target_user_id:'<uuid de outro cliente>'}` e apaga memórias, sessões, traces e avaliações daquele usuário em TODOS os workspaces, sem volta; com `action:'export_data'` baixa o conteúdo integral (até 1000 linhas por tabela) do titular alheio. Há 12 workspaces em produção. O front nunca envia `target_user_id` (src/services/lgpdService.ts), então o caminho só existe para uso indevido — e não há segunda barreira.

**Evidência.** supabase/functions/lgpd-manager/index.ts:62-77 `if (targetId !== user.id) { ... .from('workspace_members').select('role').eq('workspace_id', workspaceId).eq('user_id', user.id) ... }` (confere o papel do chamador, não a filiação do alvo); :94-98 `supabaseAdmin.from('agent_memories').select('*').eq('user_id', targetId).limit(1000)`; :139-142 `supabaseAdmin.from('agent_memories').delete({count:'exact'}).eq('user_id', targetId)`; outro lado: src/services/lgpdService.ts:59-66/84-98 nunca manda `target_user_id`; schema de produção: `agent_memories`, `sessions`, `traces`, `agent_eval_runs`, `data_deletion_requests`, `security_events` todas com `workspace_id` (information_schema, 26/12/2026).

**Correção.** Exigir que o alvo seja membro do mesmo `workspaceId` (consulta em `workspace_members` com `user_id = targetId`) e acrescentar `.eq('workspace_id', workspaceId)` a toda leitura/escrita de `export_data`, `delete_data` e `anonymize`.

**Refutador.** Conferi as linhas: lgpd-manager/index.ts:62-77 consulta `workspace_members` por `.eq('workspace_id', workspaceId).eq('user_id', user.id)` — papel do CHAMADOR, nunca filiação do alvo; :93-131 e :138-164 filtram só `.eq('user_id', targetId)` com `supabaseAdmin` (service_role). Pré-condição do cenário confirmada por mim: o trigger `handle_new_user` (migrations/20260331110311...sql:25-39) cria um workspace para cada cadastro e insere o membro com role 'admin', e em produção `workspace_members` tem 11 linhas 'admin' + 1 'workspace_admin' — ou seja, qualquer conta passa pelo guard no próprio workspace. As seis tabelas citadas têm mesmo `workspace_id` (information_schema, leitura agora). Raio de dano real: `traces` = 2300 linhas (agent_memories/sessions/agent_eval_runs = 0). Ressalva: NÃO é achado novo — docs/auditoria-funcionalidades-2026-11/07-seguranca-compliance.md:37 e 00-RESUMO.md:52 já registram o IDOR ('aceita target_user_id arbitrário com supabaseAdmin e sem escopo de workspace'); o guard de :62-77 estreitou o texto mas não o efeito.

### llm-gateway grava sessions/session_traces sem workspace_id: RLS recusa e toda a cadeia de sessão nunca registra

`supabase/functions/llm-gateway/index.ts:457`

**Defeito.** O client usado em recordTrace é anon+JWT do usuário (role `authenticated`, index.ts:820-824), não service_role. Os inserts em `sessions` (:457-459) e `session_traces` (:463-476) não enviam `workspace_id` (e o de session_traces também não envia `user_id`), mas as policies de INSERT dessas tabelas em produção exigem `workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))`. Com workspace_id NULL o predicado vira NULL → linha recusada (42501) para QUALQUER usuário, inclusive admin. Como `strace` volta nulo, o insert em `trace_events` (:481-488) também nunca acontece — exatamente o sintoma que o comentário :479-480 diz ter corrigido.

**O que acontece.** Qualquer chamada ao llm-gateway com session_id: os logs recebem 'Telemetry session insert failed' / 'Telemetry session_trace failed' e as telas de replay/timeline de sessão (src/components/agents/traces/ReplayDialog.tsx, ExecutionTimeline.tsx) ficam permanentemente sem dados. Produção confirma: sessions=0, session_traces=0, trace_events=0 linhas.

**Evidência.** EDGE supabase/functions/llm-gateway/index.ts:457 `.from('sessions').insert({ id: p.sessionId, agent_id: agentId, user_id: p.userId, status: 'active' })` e :463-474 `.from('session_traces').insert({ session_id, trace_type, input, output, latency_ms, tokens_used, cost_usd, metadata })` — nenhum workspace_id. BANCO (pg_policies, qdlnzopxrlsoljcrcmzv, leitura): policy `sessions_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `session_traces_member_insert` idêntica. Colunas existem (information_schema: sessions → id, agent_id, workspace_id, user_id...; session_traces → ... workspace_id, user_id ...). Sem trigger BEFORE INSERT que preencha (pg_trigger: nenhum em sessions/session_traces).

**Correção.** Enviar `workspace_id: p.workspaceId` (já resolvido e validado no handler, :878-900) nos dois inserts e `user_id: p.userId` em session_traces.

**Refutador.** Confirmado no código e no banco. index.ts:818-822 cria o client com SUPABASE_ANON_KEY + header Authorization do usuário (role authenticated, sem service_role) e é esse client que chega em recordTrace. index.ts:458-460 `.from('sessions').insert({ id, agent_id, user_id, status })` e :464-474 `.from('session_traces').insert({ session_id, trace_type, input, output, latency_ms, tokens_used, cost_usd, metadata })` — nenhum dos dois manda workspace_id, e session_traces também não manda user_id. pg_policies (qdlnzopxrlsoljcrcmzv, leitura): `sessions_member_insert` e `session_traces_member_insert` com WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; o termo do workspace é ANDed, então nem admin escapa com workspace_id NULL. relrowsecurity=true nas duas tabelas; information_schema não mostra DEFAULT em workspace_id/user_id e pg_trigger não tem nenhum trigger (nem BEFORE INSERT) em sessions/session_traces. Com strace nulo, o insert em trace_events (:481-488) também não roda. DUAS CORREÇÕES ao achado: (a) a 'confirmação de produção' não prova nada — agent_traces, cujo insert a policy `Users can insert own traces` (user_id = auth.uid()) ACEITA, também está com 0 linhas, ou seja a edge nunca gravou nada em produção; (b) as telas citadas estão erradas: src/components/agents/traces/ReplayDialog.tsx e ExecutionTimeline.tsx são alimentadas por agent_traces (AgentTracesPage.tsx:17-25 + agentTracesService.ts:57); quem lê sessions/session_traces/trace_events é src/services/monitoringService.ts:35,55,77 (MonitoringPage, ObservabilityOTelPage, TracingPanel). Rebaixo de critico para alto: perda é de observabilidade, não de dinheiro nem de segurança.

### Stream SSE pode ficar aberto para sempre: streamSuccess=true antes de ler o corpo e o catch não fecha o controller

`supabase/functions/llm-gateway/index.ts:1334`

**Defeito.** `streamSuccess = true` é marcado logo após o fetch retornar ok (:1334), ANTES de ler o corpo. Se a leitura falhar depois disso (abort do timeout de 90s em :1318-1319, queda de conexão, erro do provedor no meio do stream), o catch (:1445) só fecha o controller quando `ci === chain.length - 1`. Em cadeia com mais de um provedor e falha no primeiro, o laço sai (condição `!streamSuccess` já é falsa), o `if (!streamSuccess)` de :1462 não roda, e o ReadableStream nunca recebe `[DONE]`, evento de erro nem `close()`.

**O que acontece.** Resposta que passa de 90s no primeiro provedor da cadeia (BYO key do workspace + deepseek default = 2 elos): o AbortController dispara, o reader estoura, e o navegador fica pendurado em `reader.read()` — o hook useStreamingResponse (src/hooks/useStreamingResponse.ts:176-339) nunca chama onComplete nem onError; o Playground fica com o balão vazio e isStreaming=true até o runtime da edge matar a requisição, e então entrega texto truncado como se fosse a resposta completa.

**Evidência.** supabase/functions/llm-gateway/index.ts:1242 `for (let ci = 0; ci < chain.length && !streamSuccess; ci++)`; :1334 `streamSuccess = true;` (antes de `resp.body.getReader()` em :1335); :1450 `if (ci === chain.length - 1) { ... controller.close(); }`; :1462 `if (!streamSuccess) { ... controller.close(); }`. Consumidor: src/hooks/useStreamingResponse.ts:176 `while (true) { const { done, value } = await reader.read(); ... }` — só sai em `done`, `[DONE]` ou evento `{error}`.

**Correção.** Marcar sucesso só depois do stream terminar (ou guardar `streamStarted`) e, no catch, sempre emitir `data: {error}` + `controller.close()` quando o corpo já começou a ser consumido.

**Refutador.** Confirmado linha a linha. index.ts:1242 `for (let ci = 0; ci < chain.length && !streamSuccess; ci++)`; :1334 `streamSuccess = true;` vem ANTES de :1335 `const reader = resp.body.getReader()`; o AbortController de 90s é armado em :1316-1317 e só é limpo em :1392, depois do laço de leitura, então o abort atinge reader.read(). No catch (:1445) o evento de erro + `controller.close()` só saem sob `if (ci === chain.length - 1)` (:1450-1457) e o `if (!streamSuccess)` de :1462 já não roda porque streamSuccess ficou true — com chain de 2+ elos e falha no primeiro, o ReadableStream nunca fecha. A cadeia com 2+ elos é alcançável: resolveFallbackChain empilha BYO key / HF_API_TOKEN (:644-656) e depois o default deepseek (:684-692). Consumidor confirmado: src/hooks/useStreamingResponse.ts:176-178 `while (true) { const { done, value } = await reader.read(); if (done) break; }` — `data: [DONE]` só faz `continue` (:187), e grep por AbortController/setTimeout no arquivo mostra que não há timeout de cliente (só o abort manual de :112).

### Erro do provedor vira resposta do modelo: nenhuma checagem de response.ok antes de normalizeOpenAIResponse

`supabase/functions/llm-gateway/providers/lovable.ts:36`

**Defeito.** `withRetry` devolve a Response mesmo com status não-retentável (401/400/403) e, depois de esgotar as tentativas, também com 429/5xx. O arquivo chama `response.json()` sem olhar `response.ok`, e `normalizeOpenAIResponse` usa `error?.message` como `content` e fixa `finish_reason: 'stop'`. Com isso a falha do provedor volta como resposta bem-sucedida: `callWithFallback` chama `breaker.recordSuccess()` e para a cadeia.

**O que acontece.** Chave inválida ou crédito esgotado no provedor: o usuário recebe no chat o texto do erro do fornecedor ("Invalid API key", "Insufficient credits") como se fosse a resposta do agente, com 0 tokens e custo 0; o circuit breaker registra sucesso e nenhum provedor seguinte é tentado. Se o corpo do erro não tiver `error.message` (HTML de 404, por exemplo), o usuário recebe resposta vazia. O mesmo padrão está vivo nos provedores que realmente rodam.

**Evidência.** providers/lovable.ts:22-37 (`const response = await withRetry(() => fetchWithTimeout(...)); const result = await response.json(); return normalizeOpenAIResponse(result);` — sem `if (!response.ok)`). _shared/retry.ts:77-85 retorna o `result` quando o status não é retentável e :88-89 só relança exceção. llm-gateway/utils.ts:14-28 `const error = result.error as {message?: string}; let content = choices?.[0]?.message?.content || error?.message || ''; ... finish_reason: choices?.[0]?.finish_reason || 'stop'`. llm-gateway/index.ts:786-788 `breaker.recordSuccess(); return { result, provider, ... }`. Mesma forma nos provedores vivos: providers/openai.ts:50-51 e providers/anthropic.ts:28-30 (contraste: providers/huggingface.ts:72-77 confere `!response.ok` e devolve erro).

**Correção.** Conferir `response.ok` antes do `json()` nos três arquivos (`throw new Error('http_' + status + ...)`) para o fallback e o breaker verem a falha; alternativamente fazer `normalizeOpenAIResponse` lançar quando `result.error` existir.

**Refutador.** O arquivo/linha citado está certo quanto ao texto (providers/lovable.ts:22-37 faz `const result = await response.json(); return normalizeOpenAIResponse(result)` sem `if (!response.ok)`) mas ali não produz efeito: callLovable nunca executa (achado anterior). O defeito só é real no caminho vivo, que eu conferi: providers/openai.ts:49-51 tem exatamente o mesmo par, e é o ramo `else` de index.ts:782 (`await callOpenAICompatible(params, opt.apiKey, opt.provider)`), alcançado pelo elo 'deepseek' que :714-721 sempre empurra quando DEEPSEEK_API_KEY existe. _shared/retry.ts:76-86 devolve a Response quando o status não é retentável. llm-gateway/utils.ts:24 `content = choices?.[0]?.message?.content || error?.message || ''` e :27 `finish_reason: ... || 'stop'`; index.ts:784-786 `breaker.recordSuccess(); ... return` — a falha do fornecedor volta como resposta bem-sucedida e corta o fallback. providers/anthropic.ts:29-39 é a mesma classe com efeito diferente: `content?.[0]?.text || ''` devolve resposta vazia, não a mensagem de erro.

### llm-gateway/providers/openai.ts não checa response.ok: erro do provedor vira resposta de sucesso e desarma o fallback

`supabase/functions/llm-gateway/providers/openai.ts:119`

**Defeito.** `callOpenAICompatible` faz `response.json()` sem verificar `response.ok`. O normalizador usa `error.message` como conteúdo quando não há `choices`, devolvendo `finish_reason: 'stop'`. Como nada é lançado, o gateway chama `breaker.recordSuccess()` e retorna 200 — a cadeia de fallback para outro provedor nunca é acionada para openai/google/deepseek/hermes.

**O que acontece.** Chave da OpenAI inválida ou modelo inexistente (401/400, status não-retriable): o usuário recebe como resposta do agente o texto de erro do provedor (ex.: "Incorrect API key provided: sk-..."), com tokens 0 e custo 0; o circuit breaker é marcado como saudável e o provedor seguinte da cadeia não é tentado.

**Evidência.** PRODUTOR supabase/functions/llm-gateway/providers/openai.ts:119-120 `const result = await response.json(); return normalizeOpenAIResponse(result);` (nenhum `if (!response.ok)`). NORMALIZADOR supabase/functions/llm-gateway/utils.ts:16 `let content = choices?.[0]?.message?.content || error?.message || '';` e :28 `finish_reason: choices?.[0]?.finish_reason || 'stop'`. CONSUMIDOR supabase/functions/llm-gateway/index.ts:784-787 `: await callOpenAICompatible(params, opt.apiKey, opt.provider); breaker.recordSuccess(); ... return { result, provider, ... }` e :1765 `content: result.content`. Contraste: providers/huggingface.ts:72 `if (!response.ok) {` é o único que trata.

**Correção.** Antes do `json()`, lançar quando `!response.ok` (como huggingface.ts:72) ou usar `withRetryJson`, que já valida `ok` — assim o `catch` do index.ts:789 registra a falha no breaker e passa ao próximo provedor.

**Refutador.** Conferido linha a linha e no outro lado. providers/openai.ts:50-51 'const result = await response.json(); return normalizeOpenAIResponse(result);' sem nenhum if(!response.ok). _shared/retry.ts:77-85 prova que withRetry DEVOLVE a Response ruim (só retenta 408/425/429/5xx e, esgotadas as tentativas, faz 'return result'); fetchWithTimeout:113-123 não valida status. utils.ts:16 usa error?.message como content e :28 força finish_reason 'stop'. index.ts:784 chama callOpenAICompatible, :786 breaker.recordSuccess() e retorna; grep de 'result.content' em index.ts (linhas 1535,1568,1595,1765) mostra que nenhum ponto entre o retorno e a resposta valida conteúdo vazio — o corpo sai em :1765. Sem throw, o catch de :789 não roda e a cadeia não passa ao próximo provedor. Nada disso aparece em docs/ (grep por 'response.ok|recordSuccess|normalizeOpenAI' só acha testes-espelho). Acréscimo meu: o defeito não é só do openai.ts — anthropic.ts:28, lovable.ts:36 e openrouter.ts:31 também fazem json() sem checar status; huggingface.ts:72 segue sendo o único que trata.

### notification-sender resolve template com service_role e sem escopo de workspace

`supabase/functions/notification-sender/index.ts:91`

**Defeito.** A autorização da edge só confirma que o chamador é um usuário válido (linhas 21-52); depois disso, o `template_id` do payload é lido com o client de service_role filtrando apenas por `id`, sem nenhum vínculo com o workspace do chamador. `notification_templates` tem `workspace_id`, e a RLS que protegeria isso é contornada pelo service_role.

**O que acontece.** Usuário autenticado do workspace B passa o uuid de um template do workspace A e um `recipient` à escolha dele: o conteúdo do template de A (assunto e corpo renderizados, que costumam trazer dados do inquilino) é enviado para o endereço que ele indicou. Vazamento entre inquilinos por id adivinhado/vazado, sem rastro legível (ver achado do insert sem workspace_id).

**Evidência.** notification-sender/index.ts:21-52 (gate: só `authHeader` service_role OU qualquer `user` válido — nenhuma checagem de papel/workspace); :81-84 client com `SUPABASE_SERVICE_ROLE_KEY`; :90-95 `.from('notification_templates').select('*').eq('id', template_id).single()` — só por id. Lado do banco: src/integrations/supabase/types.ts, Row de `notification_templates` tem `workspace_id: string | null`. Contrato: _shared/contracts.ts:1360 `template_id: z.string().uuid().optional()` (vem do cliente).

**Correção.** Exigir workspace no contrato e filtrar `.eq('workspace_id', <workspace do chamador>)` na busca do template (ou ler o template com o client do usuário, respeitando a RLS).

**Refutador.** Conferido. index.ts:21-52 é todo o portão: exige `Bearer`, aceita o service_role OU qualquer `user` válido (`if (user) authorized = true`, :45) — nenhuma checagem de papel ou workspace. :81-84 client com SUPABASE_SERVICE_ROLE_KEY; :90-95 busca o template só por `.eq('id', template_id)`. Contrato: _shared/contracts.ts:1360 `template_id: z.string().uuid().optional()`, vindo do cliente. Banco: `notification_templates.workspace_id` existe (nullable) e a policy `notification_templates_member_select` é `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))` — barreira que o service_role contorna. Subo de medio para alto: não é só leitura cruzada, o conteúdo renderizado do inquilino alheio sai por e-mail/WhatsApp/webhook para o destinatário que o chamador escolher, e a linha gravada é ilegível (achado do insert sem workspace_id).

### notification-sender estoura 500 quando o template tem subject_template/body_template nulo

`supabase/functions/notification-sender/index.ts:99`

**Defeito.** `notification_templates.subject_template` e `body_template` são nullable no banco, e `renderTemplate(template, vars)` faz `template.replace(...)` sem tratar null. Um template salvo só com corpo (ou só com `body_html_template`) derruba a edge no `TypeError`, que cai no catch genérico e vira 500 `{error: 'Internal server error'}`.

**O que acontece.** Operador cria um template sem assunto (canal WhatsApp/Slack não usa assunto) e dispara por `template_id`: nada é enviado, nenhuma linha é gravada, e a tela mostra apenas "Erro desconhecido" — sem indicar que o problema é o template. Reproduzível com qualquer linha de `notification_templates` com uma das duas colunas nula.

**Evidência.** notification-sender/index.ts:90-101 `const { data: tpl } = await supabase.from('notification_templates').select('*')...; if (tpl) { finalSubject = renderTemplate(tpl.subject_template, vars); finalMessage = renderTemplate(tpl.body_template, vars); }`; :183-184 `function renderTemplate(template: string, vars) { return template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, ...) }`; :174-180 catch → 500 opaco. Lado do banco: src/integrations/supabase/types.ts, Row de `notification_templates` — `body_template: string | null`, `subject_template: string | null`. Lado do front, mesmo ponto já protegido parcialmente: src/services/notificationEngineService.ts:78-81 guarda `if (template.body_html_template)` mas também chama renderTemplate direto nos outros dois.

**Correção.** `renderTemplate(tpl.subject_template ?? '', vars)` / `?? ''` no body, e devolver 422 nomeando o template quando ele não for encontrado (hoje o `if (tpl)` segue silenciosamente com assunto/mensagem vazios).

**Refutador.** Conferido e mais forte do que o relatado. index.ts:90-101 `.from('notification_templates').select('*').eq('id', template_id).single()` e `finalSubject = renderTemplate(tpl.subject_template, vars)`; :183-184 `function renderTemplate(template: string, vars) { return template.replace(...) }` sem tratar null; :174-180 catch → 500 `{error:'Internal server error'}`. Banco: `subject_template` é nullable e SEM default; `body_template` é nullable mas tem default `''::text` (então só o assunto é o gatilho, não os dois). Medição: `notification_templates` tem 1 linha e essa linha tem `subject_template` NULL — ou seja, qualquer envio por `template_id` com o único template existente em produção quebra hoje. Por isso subo de medio para alto.

### notification-sender grava `notifications` sem workspace_id nem user_id — linha que nenhuma policy deixa ler

`supabase/functions/notification-sender/index.ts:140`

**Defeito.** O insert usa o client de service_role (passa pela RLS) e não preenche `workspace_id`, `user_id` nem `recipient_id`. A policy de SELECT de `notifications` exige `workspace_id IN get_user_workspace_ids(auth.uid())` OU `user_id = auth.uid()`; com os três nulos, nenhum usuário autenticado consegue ler a linha. A notificação é enviada mas some do produto.

**O que acontece.** Usuário dispara um envio pelo painel (NotificationCenterPanel), o e-mail/WhatsApp sai, a linha é gravada, e a lista/estatística de notificações (src/services/notificationEngineService.ts:86,260) nunca mostra o registro — nem o status, nem a tentativa, nem o erro. Para o dono: histórico de notificação permanentemente vazio mesmo com envio acontecendo.

**Evidência.** notification-sender/index.ts:81-84 cria o client com `SUPABASE_SERVICE_ROLE_KEY`; :138-156 `.from('notifications').insert({ channel, priority, status, recipient_address, subject, body, template_id, template_vars, metadata, sent_at, failed_at, error, source_type: 'system', max_retries, retry_count })` — sem workspace_id/user_id. Lado do banco (produção, leitura): policy `notifications_member_select` USING `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`; a coluna `workspace_id` existe (src/integrations/supabase/types.ts, Row de `notifications`). Medição hoje: `select count(*) from public.notifications` = 0, então o defeito ainda não produziu linha órfã — é estrutural, não histórico.

**Correção.** Exigir `workspace_id` no contrato (ou derivá-lo do JWT do chamador) e gravá-lo junto com `user_id` do chamador no insert.

**Refutador.** Conferido. notification-sender/index.ts:81-84 client com SERVICE_ROLE_KEY; :138-156 o insert lista channel/priority/status/recipient_address/subject/body/template_id/template_vars/metadata/sent_at/failed_at/error/source_type/max_retries/retry_count e nenhum de workspace_id, user_id ou recipient_id. Banco: `notifications_member_select` USING `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`; `workspace_id` e `user_id` existem, ambos nullable e sem default; `select ... from pg_trigger where tgrelid='public.notifications'::regclass and not tgisinternal` devolve 0 linhas — não há trigger que preencha nada. O caminho de leitura existe mesmo: src/services/notificationEngineService.ts:258-262 `.from('notifications').select('channel, priority, status, sent_at, delivered_at')` pelo client do usuário. `count(*) notifications` = 0 hoje, então é estrutural, não histórico — como o próprio achado diz.

### Aba Mockup do AI Studio manda image_url; a edge só aceita base64

`supabase/functions/product-mockup/index.ts:82`

**Defeito.** `ProductMockupTab` do AI Studio envia `{ action, image_url, background_prompt }`. O contrato v1 é `.passthrough()` com só `action` obrigatório, então o corpo passa na validação e a edge barra depois por falta de `product_image_base64`/`image_base64`. As 4 ações morrem em 400.

**O que acontece.** Usuário vai em AI Studio → aba Mockup, cola a URL de uma imagem, escolhe qualquer das quatro ações e clica em processar. Recebe 400 `product_image_base64 required` (ou `image_base64 required`) em 100% das tentativas. Existe um helper que monta o corpo certo (`pedidoMockup`), mas essa tela não o usa.

**Evidência.** supabase/functions/product-mockup/index.ts:81-83 `const { product_image_base64, ... } = body; if (!product_image_base64) return jsonResponse({ error: 'product_image_base64 required' }, 400);` (idem :176, :219, :258) · src/pages/AIStudioPage.tsx:455-459 `invoke('product-mockup', { action, image_url: imageUrl, ...(prompt && { background_prompt: prompt }) })`, renderizada em :588 `<ProductMockupTab />` · helper correto não usado: src/lib/aiStudio/contratoEdge.ts:111 `const body = { action: acaoEdge, product_image_base64: imageBase64 }` · contrato permissivo: supabase/functions/_shared/contracts.ts:1480-1484 `v1: z.object({ action: ... }).passthrough()`

**Correção.** Ou a tela passa a usar `pedidoMockup` (upload de arquivo → base64), ou a edge aceita `image_url` e baixa a imagem. Trocar o `defaultVersion` para `v2` (`.strict()`) ao menos faria o erro aparecer como 422 nomeando o campo em vez de um 400 genérico.

**Refutador.** Chamador conferido: src/pages/AIStudioPage.tsx:455-459 em `ProductMockupTab` envia `{ action, image_url, background_prompt }` (campo de URL em :466-472, ações generate_mockup/upscale/inpaint/segment em :481-484), renderizada em :588 e a página está roteada (src/App.tsx:79,799); o `invoke` é `supabaseExternal.functions.invoke` (:39-57). O contrato aceita: supabase/functions/_shared/contracts.ts:1480-1484 `v1: z.object({ action }).passthrough()` e a edge usa `defaultVersion: 'v1'` (product-mockup/index.ts:70-74). Aí as quatro ações barram: :82-83, :176, :219-221 e :258 exigem `product_image_base64`/`image_base64` e devolvem 400. O helper correto existe e não é usado fora de teste: src/lib/aiStudio/contratoEdge.ts:105-115 `pedidoMockup` só aparece em src/test/ai-studio-contrato-edge.test.ts.

### rag-ingest: falha no meio do stream chega ao front como sucesso

`supabase/functions/rag-ingest/index.ts:213`

**Defeito.** A resposta SSE já saiu com 200, e o erro é publicado como um evento `{ type: 'error' }`. O consumidor só trata 'status' e 'progress' e, ao fim do stream, dá toast.success incondicional. Também não há buffer de linha parcial no front: um JSON cortado entre dois chunks TCP joga o parse no catch externo.

**O que acontece.** O embedder cai (ou o insert é recusado) no meio da ingestão: a edge manda `data: {"type":"error",...}`, fecha o stream, e a tela anuncia "Documento indexado com sucesso!" com o documento marcado como 'failed' no banco. O usuário só descobre quando a busca não acha nada.

**Evidência.** supabase/functions/rag-ingest/index.ts:212-216 `} catch (err: any) { await send('error', err.message); await writer.close(); }`. Front: src/components/knowledge/KnowledgeBaseDetail.tsx:166-175 — `if (event.type === 'status') ... if (event.type === 'progress') ...` (nenhum ramo para 'error') seguido de `toast.success('Documento indexado com sucesso!')`.

**Correção.** Tratar `event.type === 'error'` no consumidor (lançar antes do toast) e usar os eventos `stage: 'complete'`/`embedded` para decidir sucesso; no front, acumular buffer entre chunks antes de dar split em '\n'.

**Refutador.** Confirmado nos dois lados, abrindo cada linha. Edge: rag-ingest/index.ts:212-216 `catch (err) { await send('error', err.message); await writer.close(); }`, dentro do IIFE que já devolveu 200 com text/event-stream (:219-225). Front: src/components/knowledge/KnowledgeBaseDetail.tsx:168-170 trata apenas `event.type === 'status'` e `'progress'` (nenhum ramo para 'error'), e :175 chama `toast.success('Documento indexado com sucesso!')` incondicionalmente ao fim do laço de leitura — o `if (!response.ok) throw` de :156 não ajuda, porque o status é 200. Chamador vivo e único da edge (é o próprio que manda `Accept: text/event-stream`, :139-145). Também confirmei a falta de buffer de linha: :161-171 dá `split('\n')` por chunk TCP, sem acumular resto. É o que faz a ingestão quebrada (03-P24) passar por boa na tela.

### Cache em memória da semantic-search não é por inquilino: resposta de um workspace é servida a outro

`supabase/functions/semantic-search/index.ts:57`

**Defeito.** A chave do cache é `${kb ?? '*'}::${k}::${query}` — sem user_id e sem workspace_id. Os resultados guardados vêm de consultas que respeitam a RLS do chamador (`chunks` tem policy `chunks_member_select` por workspace, medida em produção), mas o cache é global por isolate: a primeira busca grava e qualquer outro usuário que repita a mesma query/top_k nos 5 minutos seguintes recebe os chunks do workspace alheio, com `cached: true`.

**O que acontece.** Usuário do workspace A busca "tabela de comissão" (top_k default 10, knowledge_base_id null, enviado assim por src/services/searchService.ts:39). Dentro de 5 min um usuário do workspace B busca a mesma frase: recebe conteúdo da base de conhecimento de A (content, document_title, source_url), que a RLS jamais devolveria a ele. Vazamento entre inquilinos de conteúdo de KB.

**Evidência.** semantic-search/index.ts:56-58 `function cacheKey(q, kb, k) { return `${kb ?? '*'}::${k}::${q.toLowerCase().trim()}`; }`; :102-109 devolve `cached.data` sem reconferir dono; :238 `cache.set(key, { ts: Date.now(), data: results })`. Lado do banco (produção qdlnzopxrlsoljcrcmzv, leitura): policy `chunks_member_select` = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`; `match_documents` é SECURITY INVOKER (`prosecdef=false`), ou seja a única barreira entre workspaces é a RLS que o cache contorna. Lado do front: src/services/searchService.ts:35-46 manda só query/knowledge_base_id/top_k e consome `results` direto.

**Correção.** Incluir o escopo do chamador na chave (`${user.id}` ou, melhor, o workspace resolvido) em `cacheKey`, e invalidar as entradas existentes no deploy.

**Refutador.** Conferido. semantic-search/index.ts:56-58 `return `${kb ?? '*'}::${k}::${q.toLowerCase().trim()}`` — sem user/workspace; :102-109 devolve `cached.data` com `cached: true` sem reconferir dono; :238 `cache.set(key, ...)`; Map é de módulo (:43), compartilhado pelo isolate. A premissa de que a leitura respeita RLS também se sustenta: :73-79 cria o client com SERVICE_ROLE_KEY mas sobrescreve `global.headers.Authorization` com o JWT do chamador, então o PostgREST resolve o papel pelo JWT (`authenticated`) e a policy vale. Banco (qdlnzopxrlsoljcrcmzv, leitura): `chunks_member_select` = `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`; `match_documents` com `prosecdef=false`; 12 workspaces existem. Front: src/services/searchService.ts:35-46 manda só query/knowledge_base_id/top_k. Baixei de crítico para alto: exige mesma query normalizada + mesmo top_k dentro de 5 min no mesmo isolate, e hoje `select count(*) from public.chunks` = 2, ou seja quase não há conteúdo para vazar.

### slack-rag-sync descarta o backlog: o teto de 500 mensagens avança oldest_ts para a mensagem mais nova

`supabase/functions/slack-rag-sync/index.ts:197`

**Defeito.** `conversations.history` devolve do mais novo para o mais antigo. O laço para em 500 mensagens por execução, mas `newestSeen` é o maior `ts` já visto (a mensagem mais nova do canal) e vira o novo `oldest_ts` da fonte. Tudo que ficou entre o `oldest_ts` anterior e a 500ª mensagem mais recente nunca mais é lido — o comentário do cabeçalho diz que o teto "evita timeout", dando a entender que o resto entra na próxima execução.

**O que acontece.** Canal com 3.000 mensagens novas desde a última sincronização: a execução ingere as 500 mais recentes e grava `oldest_ts` = ts da mais nova. As 2.500 anteriores ficam fora da base RAG para sempre, e a tela mostra `last_sync_status: 'ok'` e `message_count` somando só 500. O agente responde com buraco de contexto sem ninguém saber.

**Evidência.** slack-rag-sync/index.ts:17 (comentário: "Limite de segurança: 500 mensagens por canal por execução"), :40 `MAX_MESSAGES_PER_RUN = 500`, :127 `pageLoop: while (ingested < MAX_MESSAGES_PER_RUN)`, :128-132 (`oldest: src.oldest_ts ?? '0'`, paginação por `cursor` para trás no tempo), :170 `if (m.ts > newestSeen) newestSeen = m.ts`, :197-206 `.update({ oldest_ts: newestSeen, last_sync_status: 'ok', message_count: (src.message_count ?? 0) + ingested })`. Lado do front: src/hooks/useSlackConfig.ts:419-431 só dispara e dá `toast.success('Sincronização iniciada')`.

**Correção.** Avançar `oldest_ts` apenas até o `ts` mais antigo efetivamente processado na execução (ou só quando `has_more` for falso), mantendo o ponteiro no backlog restante.

**Refutador.** Conferido linha a linha. index.ts:40 `MAX_MESSAGES_PER_RUN = 500`; :127 `pageLoop: while (ingested < MAX_MESSAGES_PER_RUN)`; :128-133 fixa `oldest: src.oldest_ts ?? '0'` e pagina por `cursor` (conversations.history anda do mais novo para o mais antigo); :170 `if (m.ts > newestSeen) newestSeen = m.ts`; :197-206 `.update({ oldest_ts: newestSeen, last_sync_status: 'ok', message_count: (src.message_count ?? 0) + ingested })`. Quando o teto corta antes de `has_more` virar falso (:194), o trecho entre o `oldest_ts` anterior e a 500ª mensagem mais recente sai da janela para sempre — o ponteiro não volta. Front: src/hooks/useSlackConfig.ts:419-433 só dispara e dá `toast.success`. Ressalva factual: `select count(*) from public.slack_rag_sources` = 0 hoje, então o defeito ainda não queimou backlog nenhum.

### text-to-speech devolve audio/wav binário, mas os dois chamadores leem audio_base64 — player e download do AI Studio nunca funcionam

`supabase/functions/text-to-speech/index.ts:76`

**Defeito.** A edge responde o ArrayBuffer cru com Content-Type audio/wav. O supabase-js só faz response.json() quando o Content-Type é application/json e blob() em application/octet-stream ou application/pdf; audio/wav cai no default e vira response.text(). O front lê result.audio_base64/data.audio_base64, que nunca existe. O chamador servidor (smolagent-runtime) é pior: faz resp.json() sobre WAV, o que estoura SyntaxError.

**O que acontece.** Usuário digita o texto na aba TTS do AI Studio e clica em sintetizar: a chamada volta 200, nenhum toast de sucesso aparece (`if (result?.audio_base64)` é falso) e os botões de ouvir/baixar não fazem nada — sem erro na tela. Pela ferramenta text_to_speech do smolagent-runtime, a tool quebra em resp.json().

**Evidência.** supabase/functions/text-to-speech/index.ts:76-82 → `return new Response(audioBuffer, { headers: { ...cors, 'Content-Type': 'audio/wav', ... } })`. Outro lado: src/pages/AIStudioPage.tsx:199-216 → `const result = await invoke('text-to-speech', { action:'synthesize', text, language, return_format:'base64' }); if (result?.audio_base64) ...` e `new Audio(\`data:audio/wav;base64,${data.audio_base64}\`)`; src/pages/AIStudioPage.tsx:46 → `supabaseExternal.functions.invoke(fnName, { body })`; node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:283-299 → json só para 'application/json', blob só para octet-stream/pdf, `else { data = yield response.text(); }`. Segundo chamador: supabase/functions/smolagent-runtime/index.ts:285-299 → `const result = await resp.json(); ... result.audio_base64?.length`. (src/services/audioService.ts:105-120 usa fetch cru + blob e por isso funciona.)

**Correção.** Escolher um lado: ou a edge passa a devolver `{ audio_base64 }` em application/json quando o corpo pedir return_format='base64' (e o schema TTSInput passa a declarar esse campo), ou AIStudioPage e smolagent-runtime passam a tratar a resposta como binário, como o audioService já faz.

**Refutador.** Confirmado, e com evidência extra contra a edge. supabase/functions/text-to-speech/index.ts:76-82 devolve o ArrayBuffer com 'Content-Type': 'audio/wav'; o schema TTSInput (:24-27) nem declara return_format. node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:283-299: json só para 'application/json', blob só para octet-stream/pdf, `else { data = yield response.text(); }` — audio/wav vira string. src/pages/AIStudioPage.tsx:39-47 (useEdgeFunction usa supabaseExternal.functions.invoke) e :199-216 leem result.audio_base64 / data.audio_base64, que não existe → nenhum toast, play e download no-op. supabase/functions/smolagent-runtime/index.ts:285-299 faz `await resp.json()` sobre WAV. Reforço que o achado não citou: src/lib/aiStudio/contratoEdge.ts:80-82 já documenta 'a edge devolve o áudio binário, não JSON com audio_base64' e expõe pedidoTts(); grep mostra que pedidoTts só é usado por src/test/ai-studio-contrato-edge.test.ts:51 — a página monta o body à mão e contraria o contrato do próprio repo.

### webhook-receiver grava em webhook_events sem workspace_id (NOT NULL) — toda entrega devolve 500 e nada e registrado

`supabase/functions/webhook-receiver/index.ts:203`

**Defeito.** Os dois pontos de INSERT em `webhook_events` (caminho de sucesso :203-213 e `logEvent` :253-265) nao enviam `workspace_id`, e a coluna e NOT NULL sem default e sem trigger de preenchimento. O INSERT falha sempre com 23502 (not_null_violation). No caminho de sucesso o codigo so trata 23505 (:217), entao cai no `throw new Error(insertError.message)` de :220 -> catch :234 -> 500 'Internal server error'. Nos caminhos de recusa o erro do `logEvent` e ignorado (a funcao nao verifica retorno), entao o 401/403 ainda sai, mas sem registro nenhum.

**O que acontece.** Qualquer provedor externo (GitHub, Bitrix, etc.) que POSTa num webhook ativo com assinatura valida recebe HTTP 500 e reenviara pra sempre; nenhum evento aparece na tela de Webhook Events. A funcionalidade inteira de webhooks de entrada esta morta.

**Evidência.** EDGE: webhook-receiver/index.ts:203 `const { error: insertError } = await supabase.from('webhook_events').insert({ webhook_id: webhook.id, method: req.method, headers: pickSafeHeaders(headers), query_params: queryParams, body, source_ip: sourceIp, status: 'processed', response_code: 200, external_event_id: externalEventId });` (sem workspace_id) e :253 `await supabase.from('webhook_events').insert({ webhook_id: webhookId, method, ... })` (idem). BANCO (producao qdlnzopxrlsoljcrcmzv, somente leitura): information_schema.columns -> webhook_events.workspace_id is_nullable='NO', column_default=null; pg_trigger sobre public.webhook_events -> 0 linhas; `select count(*) from webhook_events` -> 0. TIPO GERADO: src/integrations/supabase/types.ts:15248 `workspace_id: string` (obrigatorio no bloco Insert de webhook_events).

**Correção.** Resolver o workspace do endpoint (`webhook_endpoints.workspace_id`, ja lido em `select('*')` na linha 39-44) e passa-lo nos dois INSERTs, inclusive em `logEvent` (adicionar parametro).

**Refutador.** Confirmei os dois lados. webhook-receiver/index.ts:203-213 insere em webhook_events sem workspace_id e logEvent :253-265 idem (e o retorno de logEvent nunca e verificado nos 6 chamadores :85,104,123,140,156,176). Banco (qdlnzopxrlsoljcrcmzv, so leitura): information_schema.columns -> webhook_events.workspace_id is_nullable='NO', column_default=null; pg_trigger sobre public.webhook_events (sem tgisinternal) -> 0 linhas; webhook_events=0. O caminho de erro e o descrito: :215-221 so trata 23505, 23502 cai no throw :220 -> catch :234 -> 500. Nao achei isso documentado para esta edge (o que docs/auditoria-2026-12-14/detalhe/E05.md:61 'OCW-c' documenta e o mesmo defeito em openclaw-webhook; L804.md:107 'P11' cita webhook-receiver por outro motivo, 'grava processed sem despachar'). Rebaixei critico->alto porque hoje nao ha efeito observavel: webhook_endpoints=0 no banco, entao toda requisicao real para no 404 de :46-48 antes do INSERT; o 500 so aparece quando o dono cadastrar o primeiro endpoint ativo.

### whatsapp-router: resposta automática morta — ou a secret falta e dá 500, ou o trigger manda token vazio e leva 401

`supabase/functions/whatsapp-router/index.ts:44`

**Defeito.** `requireEnv('WHATSAPP_ROUTER_TOKEN')` lança quando a variável não existe ou é vazia (requireEnv.ts:38-49), então o `if (expectedToken)` da linha 45 é inalcançável e o token nunca é opcional como o cabeçalho afirma. O trigger que chama a edge monta `X-Router-Token` a partir da GUC `app.whatsapp_router_token`, que não está definida no banco de produção.

**O que acontece.** Chega uma mensagem inbound no WhatsApp com `auto_reply=true`. Se a secret não estiver configurada, o handler lança antes de qualquer validação e o pg_net recebe 500 (sem CORS); se estiver configurada, o trigger envia `X-Router-Token: ''` e a edge responde 401 `invalid_router_token`. Nos dois casos o cliente nunca é respondido e nada é registrado em `openclaw_events`.

**Evidência.** supabase/functions/whatsapp-router/index.ts:9-10 ("Também aceita `X-Router-Token` quando `WHATSAPP_ROUTER_TOKEN` estiver configurada") e 44-50 `const expectedToken = requireEnv('WHATSAPP_ROUTER_TOKEN').trim(); if (expectedToken) { ... return json(401, { error: 'invalid_router_token' }) }`; supabase/functions/_shared/requireEnv.ts:38-49 (lança quando `undefined` ou `''`); supabase/functions/_shared/edgeTelemetry.ts:63-65 (rethrow → 500). Outro lado: supabase/migrations/20261120162913_fix_exfil_trigger_urls.sql:78-85 `v_token := current_setting('app.whatsapp_router_token', true); ... 'X-Router-Token', COALESCE(v_token, '')`; em produção `current_setting('app.whatsapp_router_token', true)` volta NULL e `openclaw_events` com `source='router'` tem 0 linhas. A variável também não aparece em `.env.example`, em `docs/` nem no inventário (`inventario/estado/edges.json` lista `"whatsapp-router":{..."segredos_lidos":[]}`).

**Correção.** Trocar por `requireEnvDefault('WHATSAPP_ROUTER_TOKEN', '')` (mantendo o 401 só quando houver token configurado) e, ao configurar a secret, setar a GUC correspondente no banco (`ALTER DATABASE ... SET app.whatsapp_router_token`) para o trigger mandar o mesmo valor.

**Refutador.** Confirmado. whatsapp-router/index.ts:44-50 `requireEnv('WHATSAPP_ROUTER_TOKEN').trim()` antes do `if (expectedToken)`; _shared/requireEnv.ts:38-50 lança quando `undefined` ou `''` — logo o token nunca é opcional como o cabeçalho :9-10 afirma; _shared/edgeTelemetry.ts:58-61 relança no catch → 500. Outro lado conferido: migration 20261120162913_fix_exfil_trigger_urls.sql:78-85 monta `'X-Router-Token', COALESCE(v_token, '')` a partir de `current_setting('app.whatsapp_router_token', true)`, e em produção essa GUC volta NULL (consultei) → header vazio → 401 `invalid_router_token` se a secret existir. Corroboração em produção: `openclaw_events` com `source='router'` = 0 linhas; inventario/estado/edges.json registra `"whatsapp-router": {"segredos_lidos": []}` e deployment-manifest.json dá `verify_jwt: false` para ela. Trigger único confirmado em produção (`openclaw_whatsapp_autoreply_ai` AFTER INSERT).

## P2 — médio

### slack-alert-dispatcher: porta do gatilho inalcancavel (verify_jwt=true sem Authorization)

`(sem arquivo)`

**Defeito.** None

**O que acontece.** None

**Evidência.** None

**Refutador.** Mecanismo conferido por request real que eu mesmo fiz (26/12, sem Authorization): POST https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/slack-alert-dispatcher → 401 {"code":"UNAUTHORIZED_NO_AUTH_HEADER"}, enquanto slack-agent-notify (verify_jwt=false em config.toml:48-49) → 400 do próprio handler. Isso também desmente a medição antiga de docs/qa/04-PLANO.md:5424-5431 ('o gateway não está aplicando verify_jwt'), hoje vencida. Confirmei config.toml sem [functions.slack-alert-dispatcher] (só 12 entradas) e scripts/edge-deploy/manifest-lib.mjs:204 `verifyJwt ?? true`; o gatilho manda só Content-Type + x-slack-dispatch-secret (migrations/20261223182000_dispatch_alerta_colunas_reais.sql:99-102). DUAS correções ao achado: (a) as linhas citadas (275, 333-336) não existem — o arquivo tem 215 linhas; o segredo é lido em :69-72 e documentado em :11; (b) o cenário está errado: hoje nenhum INSERT chega ao http_post, porque public.slack_channel_routes tem 0 linhas (medido) e o gatilho retorna antes, em :69-75 da migration — a própria migration avisa disso em :48-50. O defeito é latente: vira falha real no minuto em que o dono cadastrar a primeira rota. Por isso 'medio', não 'critico'.

### memory_save nao grava user_id: a RLS so deixa passar o dono do workspace

`(sem arquivo)`

**Defeito.** None

**O que acontece.** None

**Evidência.** None

**Refutador.** Confiro os dois lados. Edge: index.ts:97-105 insere agent_id/workspace_id/memory_type/content/relevance_score/source/metadata — sem user_id — e :108 `if (error) throw`, caindo no catch :260-262 que devolve 500 'Internal server error'. Banco (qdlnzopxrlsoljcrcmzv, somente leitura): policy ws_agent_memories_all WITH CHECK = `((user_id = auth.uid()) AND (...)) OR (workspace_id IN (select id from workspaces where owner_id = auth.uid()))`; information_schema.columns: agent_memories.user_id sem default; pg_trigger sem trigger não-interno na tabela. Logo, com user_id NULL só o dono do workspace insere. Cenário é alcançável: workspace_members = 12, e 1 dessas filiações é de quem não é dono do workspace. Baixo para 'medio' porque atinge 1 de 12 filiações hoje (tabela com 0 linhas, coerente).

### oracle-council: resposta sincrona nao traz confidence_score nem total_tokens

`(sem arquivo)`

**Defeito.** None

**O que acontece.** None

**Evidência.** None

**Refutador.** Conferido nos dois lados. Edge: o corpo síncrono em oracle-council/index.ts:450-462 tem só final_response, stage1_results, degraded e metrics{total_latency_ms,total_cost_usd,models_used,models_failed} — sem confidence_score, consensus_degree, consensus_points ou total_tokens, todos presentes apenas no evento `final` do SSE (:342-361). O caminho síncrono é o do painel: src/components/oracle/OracleComparisonPanel.tsx:94-110 chama invokeTracedFunction, que usa supabaseExternal.functions.invoke sem Accept (src/services/llmGatewayService.ts:58-61), e a edge só entra no SSE com `accept === 'text/event-stream'` (:145). O painel lê justamente confidence_score (:149-151) e metrics.total_tokens (:157). Uma correção ao achado: enable_thinking NÃO é ignorado no caminho síncrono — buildSystemPrompt (:122-139) é usado também em :392; só enable_peer_review é.

### otel.ts grava traces/spans sem workspace_id e sem user_id, em tabelas que nenhuma tela le

`supabase/functions/_shared/otel.ts:294`

**Defeito.** O exportador insere em `traces` e `spans` com service_role sem preencher `workspace_id`, e as linhas de `spans` nao levam nem `user_id` (o map de :310-322 nao inclui o campo). As policies de SELECT das duas tabelas exigem `workspace_id IN get_user_workspace_ids(uid) OR user_id = uid`, entao nenhuma linha e visivel para usuario nenhum. Alem disso, o docblock afirma exportar 'para as mesmas tabelas do src/lib/tracing.ts' — o tracer do front grava em `trace_events`, e nenhum arquivo de src/ le `traces` ou `spans`.

**O que acontece.** Telemetria de edge e write-only: enche a tabela e nunca aparece na UI, e a correlacao cliente->edge prometida no cabecalho nao existe (lados diferentes gravam em tabelas diferentes). Medido em producao (26/12/2026, somente leitura): traces = 2.298 linhas, todas source='edge', count(user_id)=0 e count(workspace_id)=0; spans = 4.594 linhas, idem; trace_events (a tabela que a tela le) = 0 linhas; nenhuma funcao/view do schema public referencia public.traces.

**Evidência.** supabase/functions/_shared/otel.ts:294-306 `supa.from('traces').insert({ trace_id, root_name, user_id: record.user_id ?? null, agent_id, session_id, workflow_id, start_time, end_time, status, source, span_count })` — sem workspace_id; :310-322 rows de spans sem user_id e sem workspace_id; :5-7 `exports to the same Supabase tables (traces, spans)`. Chamadores nao passam userId: supabase/functions/llm-gateway/index.ts:806 `startEdgeTrace(req, { rootName: 'llm-gateway.handle' })` e supabase/functions/agent-workflow-runner/index.ts:386 (idem). FRONT src/lib/tracing/tracingExporters.ts:31 `await supabaseExternal.from('trace_events').insert(asJson(insertData));` e src/pages/TracesTimelinePage.tsx:101 `.from('trace_events')`. BANCO: policies traces_member_select/spans_member_select = `((workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid())))) OR (user_id = (SELECT auth.uid())))`.

**Correção.** Aceitar e gravar workspace_id (e user_id tambem nos spans) no `EdgeTraceOptions`, e decidir uma tabela so: ou a edge passa a gravar em `trace_events`, ou a tela passa a ler `traces`/`spans`.

**Refutador.** Conferido linha a linha: _shared/otel.ts:294-306 insere em traces sem workspace_id; :310-323 monta as linhas de spans sem user_id e sem workspace_id; o docblock :5 promete 'exports to the same Supabase tables (traces, spans)'. Os dois chamadores não passam userId (llm-gateway/index.ts:806 e agent-workflow-runner/index.ts:386 — `startEdgeTrace(req, { rootName: ... })` apenas). Banco (somente leitura): traces = 2.298 linhas com count(user_id)=0 e count(workspace_id)=0; spans = 4.594, idem; policies traces_member_select/spans_member_select exigem `workspace_id IN get_user_workspace_ids(auth.uid()) OR user_id = auth.uid()` → nenhuma linha visível a usuário nenhum. E o front lê outra tabela: grep `from('traces')`/`from('spans')` em src/ não devolve nada, enquanto trace_events aparece em 12 arquivos (TracesTimelinePage.tsx, tracingExporters.ts etc.), com trace_events = 0 linhas. Corrijo a gravidade para 'medio': é telemetria write-only sem leitor, não há dado de usuário perdido nem tela quebrada por isso (a tela vazia já está documentada em docs/auditoria-funcionalidades-2026-11/06-observabilidade-resiliencia.md:34).

### webhookSender dorme o Retry-After do destino sem teto e sem guarda de NaN

`supabase/functions/_shared/webhookSender.ts:112`

**Defeito.** No ramo 429 o cap de 60s só vale quando NÃO há `Retry-After`. Com o cabeçalho presente, o valor é usado cru (`parseInt(retryAfter,10)*1000`); se vier no formato de data HTTP, `parseInt` dá NaN e `setTimeout(resolve, NaN)` dispara imediatamente.

**O que acontece.** Destino do nó de webhook responde `Retry-After: 3600`: a edge fica dormindo 1h dentro do passo do workflow (o `timeoutMs` só limita o fetch, não o sleep) até o runtime matar a função, e o run fica pendurado em 'running'. Com `Retry-After: Wed, 21 Oct 2015 07:28:00 GMT`, as tentativas saem todas sem espera nenhuma.

**Evidência.** webhookSender.ts:110-116 `const retryAfter = response.headers.get('Retry-After'); const waitMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : Math.min(60_000, 2 ** attempts * 1000); if (attempts < retries + 1) { await sleep(waitMs); continue; }`; `sleep` é `setTimeout(resolve, ms)` em :205-207; chamador em workflow-engine-v2/index.ts:266-275 passa `timeoutMs: STEP_TIMEOUT_MS` (vale só para o fetch, :94-99).

**Correção.** `const parsed = Number.parseInt(retryAfter ?? '', 10); const waitMs = Math.min(60_000, Number.isFinite(parsed) ? parsed * 1000 : 2 ** attempts * 1000);`

**Refutador.** CONFIRMADO. _shared/webhookSender.ts:110-116 exatamente como citado: `const retryAfter = response.headers.get('Retry-After'); const waitMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : Math.min(60_000, 2 ** attempts * 1000); if (attempts < retries + 1) { await sleep(waitMs); continue; }` — o `Math.min(60_000, ...)` só está no ramo SEM o cabeçalho; e `sleep` é `new Promise(resolve => setTimeout(resolve, ms))` (:205-207), então `Retry-After` em formato de data HTTP vira NaN e dispara na hora. Chamador único (grep `deliverWebhook` em supabase/ e src/: só _shared/mod.ts:118 e workflow-engine-v2/index.ts:10,266): workflow-engine-v2/index.ts:275-276 passa `timeoutMs: STEP_TIMEOUT_MS, retries: 2`, e o timeout vale só para o fetch (:91-99, AbortController), não para o sleep. Não encontrei o defeito em docs/: as menções a webhookSender.ts:110-118 (docs/qa/01-INVENTARIO.md:5889, itens.csv:1118) tratam o Retry-After como recurso existente / falta de jitter, não do sleep sem teto nem do NaN. Ressalva: o pedaço 'o run fica pendurado em running' eu NÃO verifiquei (depende de como o runtime mata a invocação).

### workspaceSecret() exige service_role, mas rag-ingest e eval-judge passam cliente anon — chave BYO do cliente é ignorada em silêncio e a conta cai na chave da plataforma

`supabase/functions/_shared/workspaceSecrets.ts:25`

**Defeito.** O helper documenta e depende de cliente service_role (a RPC workspace_secret_value só tem EXECUTE para postgres e service_role em produção). Dois chamadores constroem o cliente com SUPABASE_ANON_KEY e o JWT do usuário (role=authenticated), então a RPC devolve permission denied, a linha 30 (`if (error) return null`) engole o erro e a função devolve null. O chamador interpreta null como 'workspace não cadastrou chave' e usa a chave da plataforma. É exatamente o bug descrito no cabeçalho do próprio arquivo (linhas 3-7), só que com outra causa.

**O que acontece.** O workspace cadastrou openai_api_key/openrouter_api_key em workspace_secrets. Ao rodar o eval-judge, a RPC é recusada, workspaceSecret devolve null para as três chaves e o resolveKey cai no HF_API_TOKEN da plataforma — o consumo do cliente é cobrado na chave da plataforma, sem erro em tela nem em log.

**Evidência.** supabase/functions/_shared/workspaceSecrets.ts:23-31 → comentário 'O cliente usado aqui precisa ser o de `service_role`: a função recusa `anon` e `authenticated` no próprio banco' + `if (error) return null;`. Outro lado: supabase/functions/eval-judge/index.ts:42-43 → `const supabaseKey = requireEnv('SUPABASE_ANON_KEY'); const supabase = createClient(supabaseUrl, supabaseKey, {...})` e :93-104 → `await workspaceSecret(supabase, wsId, 'openrouter_api_key')` ... `const hfEnv = requireEnv('HF_API_TOKEN'); if (hfEnv) return { key: hfEnv, provider: 'huggingface' }`. Idem supabase/functions/rag-ingest/index.ts:41-42 e :90. Produção: `select proacl from pg_proc` em workspace_secret_value → `{postgres=X/postgres,service_role=X/postgres}` (anon e authenticated sem EXECUTE).

**Correção.** Nesses dois handlers, criar um segundo client com SUPABASE_SERVICE_ROLE_KEY só para a chamada de workspaceSecret/workspaceSecrets, e distinguir 'sem chave' de 'erro ao ler' (propagar o erro em vez de devolver null).

**Refutador.** Mecanismo confirmado linha a linha. pg_proc em produção: workspace_secret_value(p_workspace_id uuid, p_key_name text) prosecdef=true, proacl={postgres=X/postgres,service_role=X/postgres} — anon e authenticated sem EXECUTE (query minha). supabase/functions/eval-judge/index.ts:41-43 `requireEnv('SUPABASE_ANON_KEY')` + Authorization do usuário; :93-104 chama workspaceSecret com esse cliente e :103-104 cai em `requireEnv('HF_API_TOKEN')`. Idem supabase/functions/rag-ingest/index.ts:41-43 e :90, com fallback para rag-embed-v2 em :136-144. `grep SERVICE_ROLE` nos dois arquivos: 0 ocorrências. supabase/functions/_shared/workspaceSecrets.ts:30 `if (error) return null` engole o permission denied. Baixei a gravidade de alto para médio por um fato que o achado não mediu: public.workspace_secrets tem 0 linhas em produção, então hoje nenhum cliente tem chave BYO para ser ignorada — o defeito é real e latente, não um prejuízo em curso. Não conferi os outros três chamadores (rag-embed-v2, rag-rerank, rag-rerank-v2).

### automation-pipeline executa regra de qualquer inquilino: lê `automation_rules` por id com service_role sem condição de workspace

`supabase/functions/automation-pipeline/index.ts:53`

**Defeito.** A edge autentica o usuário e depois busca a regra por `id` com a chave de serviço, sem nenhum filtro de inquilino — é exatamente o padrão que a etapa 074 (TEN-03) fechou em `graph-execute`, e que aqui nunca foi fechado. Executa a ação, grava `automation_logs` no workspace DA REGRA e incrementa `run_count` da regra alheia.

**O que acontece.** Um usuário autenticado de qualquer workspace envia `{rule_id:'<uuid da regra de outro cliente>'}`: a regra do outro inquilino roda, o log entra no workspace dele (poluindo o painel de automações que ele lê por `workspace_id`) e, se a ação for `webhook`, o servidor dispara o POST configurado por ele. Hoje `automation_rules` está vazia em produção (0 linhas), então é falha latente — passa a explorável na primeira regra criada.

**Evidência.** supabase/functions/automation-pipeline/index.ts:38 `const admin = createClient(supabaseUrl, serviceKey);`; :53-58 `await admin.from('automation_rules').select('*').eq('id', body.rule_id).maybeSingle(); if (ruleErr || !rule) return json(req, { error: 'rule not found' }, 404);`; :111-125 grava log e atualiza `run_count` com `rule.workspace_id`. Outro lado (o front SEMPRE filtra): src/hooks/useAutomationRules.ts:53 `.from('automation_rules').select('*').eq('workspace_id', workspaceId)`. Comparação: graph-execute/index.ts:157-170 faz a checagem de `workspace_members` que falta aqui.

**Correção.** Depois de ler a regra, confirmar com o client do USUÁRIO que existe linha em `workspace_members` para `rule.workspace_id` e devolver 404 caso contrário (mesmo desenho de graph-execute:157-170).

**Refutador.** Linhas conferidas: automation-pipeline/index.ts:38 `const admin = createClient(supabaseUrl, serviceKey)`, :53-58 `.from('automation_rules').select('*').eq('id', body.rule_id)` sem filtro de inquilino, :111-125 grava log e run_count com `rule.workspace_id`. O contraste citado existe: graph-execute/index.ts:157-170 faz a checagem em `workspace_members` com o client do usuário. Não encontrei o caso documentado (grep 'automation-pipeline' em docs/qa/04-PLANO.md, 03-ACHADOS.md e 06-REVALIDACAO.md = 0; os itens AP-01/AP-07 de docs/auditoria-2026-12-14 tratam de CORS e de log, não de inquilino). Baixei de alto para medio: `automation_rules` = 0 linhas em produção (medido agora), então é latente até existir a primeira regra.

### automation-pipeline faz POST para URL arbitrária vinda de `action_config` (SSRF com retorno de status)

`supabase/functions/automation-pipeline/index.ts:99`

**Defeito.** A ação `webhook` lê `action_config.url` — JSON livre que o próprio usuário grava em `automation_rules` — e faz `fetch` sem validar esquema nem host. O contrato da edge valida só `rule_id`/`payload`, e o insert do front não valida nada. O status e o `ok` voltam no corpo da resposta, o que transforma a edge num sondador da rede interna.

**O que acontece.** Um usuário autenticado cria uma regra com `action_type:'webhook'` e `action_config:{url:'http://169.254.169.254/latest/meta-data/'}` (ou qualquer host interno/porta), chama `runRule` e recebe `{webhook_status, ok}` — usando a rede da edge function e com o corpo do POST sob controle dele (`payload`).

**Evidência.** supabase/functions/automation-pipeline/index.ts:98-107 `const url = (rule.action_config as { url?: string })?.url; if (!url) throw ...; const res = await fetchWithTimeout(url, { method: 'POST', ... }); result = { webhook_status: res.status, ok: res.ok };`; contrato sem URL: supabase/functions/_shared/contracts.ts:683-694 `AutomationPipelineContracts` só tem `rule_id` e `payload`; insert livre no front: src/hooks/useAutomationRules.ts:73 `.from('automation_rules').insert(row)`. Precedente no mesmo repo: contracts.ts:704-713 restringe `start_url` a http/https justamente por isso.

**Correção.** Validar a URL antes do fetch: só `https:`, host resolvido fora de faixas privadas/link-local (ou allowlist por workspace), e não devolver o status bruto ao chamador.

**Refutador.** Conferi :98-107 (`const url = (rule.action_config as {url?:string})?.url` → `fetchWithTimeout(url, {method:'POST'})` → `result = { webhook_status: res.status, ok: res.ok }`) e que `fetchWithTimeout` (_shared/retry.ts:113-123) não valida esquema, host nem faixa de IP. O contrato de fato não carrega URL (_shared/contracts.ts: AutomationPipelineContracts só rule_id/payload — conferido pela leitura do import em :15 e do uso em :46-51) e a UI grava a URL livre: AutomationRulesPanel.tsx:65 `action_config: form.action_type === 'webhook' ? { url: form.webhook_url } : {}` → useAutomationRules.ts:73 insert. Não documentado (docs só registram SSRF em cron-executor e _shared/webhookSender — docs/qa/01-INVENTARIO.md:6067). Rebaixado para medio: exige que o próprio atacante crie a regra (RLS de automation_rules exige owner/admin do workspace) e `automation_rules` = 0 hoje.

### cerebro-brain: auto_extract e brain_sandbox nao checam resp.ok do llm-gateway e devolvem 200 com corpo de erro

`supabase/functions/cerebro-brain/index.ts:393`

**Defeito.** Nos dois ramos o codigo faz `await resp.json()` sem olhar `resp.ok` e devolve 200 com `extracted: result.content || result.error` / `response: result.content || result.error`. Quando o llm-gateway responde 4xx/5xx (orcamento estourado, guardrail, provedor caido), o chamador recebe HTTP 200 e nao tem como distinguir falha de resultado. Pior: `errorResponse` zera o corpo de 4xx em producao (comentario em _shared/cors.ts:113-115), entao nem a string de erro sobra — `extracted` sai undefined.

**O que acontece.** Na aba Auto-Extracao, uma falha do gateway produz toast.success('Extracao concluida') e o painel mostra 'Nenhuma extracao' (ou o texto do erro) como se fosse o resultado da extracao. O mesmo no Brain Sandbox: a linha entra na comparacao com 'Sem resposta' e custo 0, como se o modelo tivesse respondido.

**Evidência.** supabase/functions/cerebro-brain/index.ts:392-405 `const result = await resp.json(); return new Response(JSON.stringify({ extracted: result.content || result.error, type: extract_type, method: 'llm', ... }), { headers: {...} });` (sem status, logo 200; sem `if (!resp.ok)`) ; idem :524-535 `response: result.content || result.error` ; consumidor src/components/super-cerebro/AutoExtractionTab.tsx:51-58 `const data = await invokeCerebroBrain({ action: 'auto_extract', ... }); setResult(data?.extracted || 'Nenhuma extração'); ... toast.success('Extração concluída');`

**Correção.** Checar `if (!resp.ok)` e propagar o status (502/402 conforme o caso) em vez de embrulhar o erro num 200.

**Refutador.** Confirmado linha a linha: cerebro-brain/index.ts:392-405 faz `const result = await resp.json()` e devolve `new Response(JSON.stringify({ extracted: result.content || result.error, ... }), { headers: ... })` — sem `if (!resp.ok)` e sem status, logo 200; identico em :523-535 (`response: result.content || result.error`). Agravante confirmado: _shared/cors.ts:283-289 — para `ehProjetoDeProducao()` qualquer status >= 400 tem o corpo trocado por `{error:'Erro na requisicao',code:'INTERNAL_ERROR'}`, entao `result.error` sai undefined e `extracted` vira undefined. Consumidor: AutoExtractionTab.tsx:51-58 mostra `data?.extracted || 'Nenhuma extracao'` e da toast.success. NAO esta documentado: as linhas CB-03 e CB-10 (itens.csv:753,760) tratam de outra coisa (nao gravar no grafo; qualidade do RAG), nenhuma fala de 200 com corpo de erro.

### crm-cadence-runner: attempts é incrementado no claim e só zerado no envio — inscrições de outros workspaces e inscrições represadas pelo teto queimam tentativas

`supabase/functions/crm-cadence-runner/index.ts:155`

**Defeito.** `claim_due_cadence_enrollments` incrementa `attempts` de TODA inscrição reivindicada (sem filtro de workspace, porque o claim é global), mas `attempts` só volta a zero quando um passo é de fato enviado. Nos caminhos em que nada é enviado — inscrição de outro workspace descartada pelo filtro pós-claim (linha 164) e inscrição adiada pelo teto diário/cadência pausada (linhas 252-262) — o contador fica inflado.

**O que acontece.** O usuário do workspace A roda a fila manualmente 5 vezes (único jeito de rodar hoje): inscrições do workspace B são reivindicadas e descartadas, chegando a `attempts = 5`. Na primeira falha real de envio do workspace B, a inscrição vai direto para `status = 'failed'` com `stop_reason: 'max_attempts'` e dispara o alerta de falha no Slack, sem nunca ter sido tentada de verdade. O mesmo ocorre com cadências represadas pelo teto diário por vários dias.

**Evidência.** EDGE supabase/functions/crm-cadence-runner/index.ts:155-164 `const { data: claimedData } = await admin.rpc('claim_due_cadence_enrollments', { p_limit: batch_size, p_lease_minutes: 10 }); ... if (workspace_id) claimed = claimed.filter((e) => e.workspace_id === workspace_id);`, :252-262 (caminho `capped`, só mexe em `next_run_at`), :376-379 `attempts: 0` apenas no avanço de passo, :400-404 `if (enrollment.attempts >= MAX_ATTEMPTS) ... status: 'failed', stop_reason: 'max_attempts'`. BANCO supabase/migrations/20260726202014_612509e6-18c1-4b63-9f38-70c79cd5916b.sql:44-46 `UPDATE public.crm_cadence_enrollments AS e SET next_run_at = now() + make_interval(...), attempts = e.attempts + 1`.

**Correção.** Passar `p_workspace_id` ao claim (filtro dentro do statement atômico) e devolver `attempts` ao valor anterior nos caminhos que não enviam (descartado por workspace e capped).

**Refutador.** Conferi o arquivo inteiro (480 linhas) e a função no banco. pg_get_functiondef de claim_due_cadence_enrollments em produção: 'SET next_run_at = now() + make_interval(...), attempts = e.attempts + 1' e RETURNING e.attempts — sem parâmetro de workspace, logo o claim é global (índice: a assinatura só tem p_limit e p_lease_minutes); mesma coisa na migration 20260726202014_...sql:44-46. No código: :155-158 chama o RPC, :164 filtra por workspace DEPOIS do claim; o caminho capped :253-262 só mexe em next_run_at; attempts só volta a 0 em :377 (avanço de passo); :400-404 marca status 'failed' + stop_reason 'max_attempts' quando enrollment.attempts >= 5, e esse valor é o já incrementado pelo claim. O próprio comentário de :376 ('um passo saudável zera a dívida do anterior') mostra que attempts deveria contar falha de envio, não reivindicação sem envio. O comentário de :161-163 só justifica o atraso do lease, não o contador. Não está em docs/ (grep por 'max_attempts|claim_due_cadence' em docs/ só acha o inventário da função e um item de jitter). Ressalva honesta: crm_cadence_enrollments = 0 em produção hoje, então o efeito é dedução sobre o código, não observação.

### cron-executor grava cron_schedule_executions sem workspace_id, que a policy exige para leitura

`supabase/functions/cron-executor/index.ts:230`

**Defeito.** O insert do historico roda com service_role (RLS ignorada no write) e nao preenche `workspace_id` — nem `started_at`. A unica policy da tabela, para `authenticated`, exige `workspace_id IN (workspaces do usuario)` tanto no USING quanto no WITH CHECK. Linha com `workspace_id` NULL nunca satisfaz o USING, entao o front nunca enxerga a execucao. O `schedule` lido na mesma iteracao tem `workspace_id` disponivel (select '*' na linha 73) e nao e usado.

**O que acontece.** O dono abre o historico de um agendamento ou o painel de estatisticas e ve lista vazia e taxa de sucesso/duracao media zeradas, mesmo com o cron tendo rodado e gravado as linhas. Diagnostico de 'o cron nao roda' vira impossivel pela tela.

**Evidência.** supabase/functions/cron-executor/index.ts:230-236 `await supabase.from('cron_schedule_executions').insert({ schedule_id: schedule.id, status: execStatus, error: execError ?? null, duration_ms: durationMs, completed_at: new Date().toISOString() });` (sem workspace_id, sem started_at; retorno nao conferido) ; policy medida em producao: `cron_exec_all`, cmd ALL, roles {authenticated}, USING `(workspace_id IN ( SELECT workspaces.id FROM workspaces WHERE (workspaces.owner_id = ( SELECT auth.uid()))))` ; leitores no front: src/services/cronSchedulerService.ts:384-389 `.from('cron_schedule_executions').select('*').eq('schedule_id', scheduleId).order('started_at', { ascending: false })` e :398-402 `.select('status, duration_ms').order('started_at'...)` ; supabase/functions/cron-executor/index.ts:71-73 `supabase.from('cron_schedules').select('*')` ja traz o workspace_id da linha

**Correção.** Incluir `workspace_id: schedule.workspace_id` e `started_at: new Date(startTime).toISOString()` no insert, e conferir o erro do insert em vez de descarta-lo.

**Refutador.** Confirmado nos dois lados. Edge: cron-executor/index.ts:230-236 insere schedule_id/status/error/duration_ms/completed_at — sem workspace_id e sem started_at, e o retorno nao e conferido; o `schedule` lido em :71-73 (`select('*')`) traz workspace_id. Banco (medido, somente leitura): a UNICA policy e cron_exec_all, cmd ALL, role authenticated, USING e WITH CHECK `(workspace_id IN (SELECT workspaces.id FROM workspaces WHERE owner_id = auth.uid()))` — linha com NULL nunca satisfaz o USING; information_schema confirma que as colunas workspace_id e started_at existem na tabela. Leitores: cronSchedulerService.ts:384-389 e :398-402 ordenam por started_at. REBAIXADO de alto para medio: cron_schedules=0 e cron_schedule_executions=0 em producao, entao nao ha historico escondido hoje. Nao esta documentado (nenhuma linha CX de itens.csv fala de workspace_id na tabela de execucoes).

### read_config e os 3 contadores institucionais dependem de uma RPC que não existe no banco do Singu

`supabase/functions/datahub-query/index.ts:93`

**Defeito.** `buscarResumoSingu` chama `fator_x_resumo_institucional` no projeto `bancodadosclientes`. Essa função não existe lá (medido). Consequência: read_config devolve sempre 502 e list_entities devolve count -1 para cliente, fornecedor e transportadora, que são exatamente as três entidades desviadas para o resumo.

**O que acontece.** A aba Fatos abre: as três entidades principais aparecem com -1/"Função fator_x_resumo_institucional ausente no Singu" e a leitura de regras de negócio responde 502 "Singu indisponível". O recurso de fatos automáticos nunca funcionou em produção.

**Evidência.** supabase/functions/datahub-query/index.ts:86-103 `resp = await client.rpc('fator_x_resumo_institucional')` e :489-501/:545-554 que desviam cliente/fornecedor/transportadora para esse resumo (ENTIDADES_DO_RESUMO, :59-61); :1441-1449 devolve 502. Outro lado (projeto pgxfvjmuubtbowutlide, que o próprio PROJECT_REF_MAP da edge em :1375 mapeia para 'bancodadosclientes', só leitura): `select proname from pg_proc where proname ilike '%resumo%' or proname ilike '%fator_x%'` → apenas carteira_sem_dono_resumo e eventos_painel_resumo; `fator_x_resumo_institucional` não existe em nenhum schema.

**Correção.** Aplicar a migration da RPC no projeto do Singu (com GRANT EXECUTE para a chave usada pelo DataHub) ou voltar os três contadores para a contagem direta com filtro, que já está implementada no mesmo laço.

**Refutador.** Medido no projeto do Singu (pgxfvjmuubtbowutlide, MCP SUPABASE - GESTÃO DE CLIENTES, só leitura): `select count(*) from pg_proc where proname='fator_x_resumo_institucional'` = 0 — a função não existe em schema nenhum. Código conferido: index.ts:93 `resp = await client.rpc('fator_x_resumo_institucional')` sobre a conexão `bancodadosclientes` (:87-88), com os desvios de cliente/fornecedor/transportadora para o resumo em :490-501 (streaming) e :546-554 (JSON), via ENTIDADES_DO_RESUMO (:59-61), e o 502 em :1441-1449. Caminho vivo: src/components/super-cerebro/AutoFactsTab.tsx:21 → src/services/autoFactsService.ts → src/services/datahubService.ts:174 (`action: 'read_config'`). Baixei para medio por um motivo que o achado omite: a edge não engole a falha — devolve -1 com `motivo` e 502 com a causa, então a tela mostra o porquê em vez de fingir medição.

### datahub-query expõe escrita e deleção nos bancos de outros sistemas sem nenhuma checagem de papel — e a trava que o front documenta no servidor não existe

`supabase/functions/datahub-query/index.ts:785`

**Defeito.** As ações update_field, batch_update, create_record e delete_record só exigem um JWT válido (:361-368 `if (!user)`); não há checagem de papel, de workspace, nem de entidade travada. O front afirma que a edge recusa essas 4 ações para as 6 entidades espelhadas, citando um `WRITE_LOCKED_ENTITIES` que não existe em lugar nenhum da edge (`grep -rn "WRITE_LOCKED" supabase/` → nada). A trava é só de interface.

**O que acontece.** Qualquer usuário autenticado do Fator X — inclusive o de menor privilégio — monta um POST para datahub-query com action=delete_record, entity=cliente, record_id=<uuid> e tenta apagar cadastro no banco do Singu, sem passar por nenhuma tela. O resultado depende só do papel da chave em DATAHUB_ANON_KEY_BANCODADOSCLIENTES: medi no projeto do Singu que o role `anon` não tem nem SELECT/UPDATE/DELETE em public.companies (has_table_privilege anon = false), então com chave anon a chamada falha (e o Explorer também não lê nada); se a variável guardar, apesar do nome, uma service_role, a deleção acontece sem RLS e sem auditoria.

**Evidência.** supabase/functions/datahub-query/index.ts:785-860 (update_field), :863-950 (batch_update), :953-998 (create_record), :1001-1030 (delete_record) — nenhuma chamada a is_workspace_admin/RBAC em todo o arquivo. Front: src/config/datahub-write-lock.ts:3-4 "Espelho de WRITE_LOCKED_ENTITIES em supabase/functions/datahub-query/index.ts, que recusa as 4 ações de escrita". Produção (Singu, só leitura): `select has_table_privilege('anon','public.companies','DELETE')` → false; todas as policies de companies são para authenticated/service_role.

**Correção.** Implementar WRITE_LOCKED_ENTITIES na edge (recusar as 4 ações para cliente, fornecedor, transportadora, produto, colaborador, conversa_whatsapp) e exigir papel de admin do workspace para qualquer escrita restante.

**Refutador.** Conferido linha a linha: datahub-query/index.ts:785-860 (update_field), :863-950 (batch_update), :953-998 (create_record), :1001-1030 (delete_record) — a única barreira é o `if (!user)` de :364-368; em todo o arquivo não há chamada a is_workspace_admin nem leitura de papel. `grep -rn "WRITE_LOCKED" supabase/ src/` → só src/config/datahub-write-lock.ts e seu teste; o comentário desse arquivo (linhas 1-5) afirma ser "Espelho de WRITE_LOCKED_ENTITIES em supabase/functions/datahub-query/index.ts, que recusa as 4 ações de escrita" — espelho de algo inexistente. A edge não está em supabase/config.toml (só slack-agent-notify, com verify_jwt=false), logo exige JWT: qualquer usuário autenticado alcança as 4 ações. Baixei de alto para medio porque medi no projeto do Singu (pgxfvjmuubtbowutlide, só leitura): has_table_privilege('anon','public.companies', ...) = false para SELECT, UPDATE e DELETE, então com chave anon a escrita falha; o dano real depende de a variável guardar service_role, o que não dá para verificar daqui. Não achei registro disso em docs/ (grep por "write lock", "trava de escrita", "delete_record", "update_field" → nada).

### list_rls_policies chama exec_sql com o argumento errado: a aba de permissões nunca mostra política nenhuma

`supabase/functions/datahub-query/index.ts:1337`

**Defeito.** A edge chama `client.rpc('exec_sql', { sql })`, mas a função nos projetos remotos é `exec_sql(query text)` — o PostgREST não acha a assinatura e devolve PGRST202. Some-se que a chave usada é a anon, que não tem EXECUTE nessa função no Singu.

**O que acontece.** A PermissionsTab pede o contrato de RLS vivo e recebe `ok:false` para as quatro conexões, com a mensagem "deploy exec_sql RPC SECURITY DEFINER on this project to enable" — que aponta para a causa errada e manda republicar uma função que já existe.

**Evidência.** supabase/functions/datahub-query/index.ts:1337-1343 `const { data, error } = await client.rpc('exec_sql', { sql });` (a variável `sql` vira a chave `sql` no corpo da RPC). Outro lado (projeto pgxfvjmuubtbowutlide, só leitura): `exec_sql(query text)` com `has_function_privilege('anon', oid, 'EXECUTE')` = false. Consumidor: src/services/datahubService.ts:257-270.

**Correção.** Chamar `rpc('exec_sql', { query: sql })` e conceder EXECUTE à chave que o DataHub usa (ou uma RPC própria que só leia pg_policies).

**Refutador.** As duas pontas conferem. Edge: index.ts:1337 `await client.rpc('exec_sql', { sql })` — a chave do objeto vira o nome do parâmetro no corpo da RPC. Banco do Singu (só leitura): `select proname, proargnames, prosecdef from pg_proc where proname='exec_sql'` → proargnames = {query}, assinatura `exec_sql(text)`, SECURITY DEFINER; e `has_function_privilege('anon', oid, 'EXECUTE')` = false (authenticated também false). Logo os dois problemas são reais: nome de argumento errado (PGRST202) e, mesmo corrigido, sem EXECUTE para a chave anon. A mensagem de :1341 manda republicar uma função que já existe. Consumidor vivo: src/services/datahubService.ts:264-272 → src/components/datahub/LiveRlsView.tsx:10 → src/components/datahub/DataHubPermissionsTab.tsx:320 → src/pages/DataHubPage.tsx:586.

### smolagent-runtime chama doc-ocr com action fora do enum: a ferramenta extract_document falha sempre

`supabase/functions/doc-ocr/index.ts:15`

**Defeito.** O schema aceita apenas 'ocr' | 'describe' | 'extract_table' | 'extract_fields'. A ferramenta extract_document do runtime de agentes envia `action: 'extract_text'`, que o parseBody recusa com o 422 canônico.

**O que acontece.** Um agente usa a ferramenta extract_document para ler um documento: recebe o corpo de validação 422 serializado como resultado da ferramenta e segue raciocinando sobre uma falha que não entende; a extração nunca acontece.

**Evidência.** supabase/functions/doc-ocr/index.ts:14-15 `const OcrInput = z.object({ action: z.enum(['ocr', 'describe', 'extract_table', 'extract_fields']).default('ocr'), ... })`. Outro lado: supabase/functions/smolagent-runtime/index.ts:272 `body: JSON.stringify({ action: 'extract_text', image_url: params.image_url })`. O front, por contraste, já mapeia só valores válidos (src/lib/aiStudio/contratoEdge.ts:17-24).

**Correção.** Trocar 'extract_text' por 'ocr' no smolagent-runtime (ou aceitar 'extract_text' como alias no enum).

**Refutador.** Conferido nos dois arquivos. doc-ocr/index.ts:15 `action: z.enum(['ocr','describe','extract_table','extract_fields']).default('ocr')`; smolagent-runtime/index.ts:258-275 registra a ferramenta `extract_document` e envia em :272 `body: JSON.stringify({ action: 'extract_text', image_url: params.image_url })`. O 422 sai no parseBody (doc-ocr:36-37), que roda ANTES da checagem de HF_API_TOKEN (:40-41) — ou seja, falha mesmo no estado atual de segredos, e o resultado da ferramenta é o corpo de validação serializado (`JSON.stringify(await resp.json())`, :274). Contraste correto no front: src/lib/aiStudio/contratoEdge.ts:17-24 só mapeia valores do enum. Não achei isso em docs/ (`grep -rn "extract_text" docs/ ESTADO-ATUAL.md src/` → nada).

### doc-rechunk recria os chunks sem workspace_id/user_id — o rechunk apaga os visíveis e grava invisíveis

`supabase/functions/doc-rechunk/index.ts:151`

**Defeito.** O rechunk arquiva os chunks ativos (`is_active = false`, :133-137) e insere os novos (:151-171) com service_role sem `workspace_id` nem `user_id`, que a policy `chunks_member_select` exige. O `audit_events` desta mesma função preenche `workspace_id` (:199), o que mostra que o campo era conhecido e ficou de fora no insert que importa.

**O que acontece.** Operador muda estratégia/tamanho de chunk de um documento pelo diálogo de chunking: a edge responde `{status:'ok', chunks_created:N}`, o documento fica em `status:'processing'`, e a contagem de chunks na tela cai para 0 — os antigos foram desativados e os novos não passam na RLS de leitura do usuário. Medido em produção: `chunks` 2 linhas, 0 com workspace_id, 0 com user_id.

**Evidência.** supabase/functions/doc-rechunk/index.ts:151 `const rows = newChunks.map((content, i) => ({ document_id: doc.id, content, chunk_index: i, embedding_status: 'pending', ... }))` (sem workspace_id/user_id) + :171 `await supabase.from('chunks').insert(rows)`; compare com :195-199 `.from('audit_events').insert({ user_id: user.id, workspace_id: wsId, ... })` — o `wsId` já está resolvido em :91-93. BANCO: policy chunks_member_select `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) OR (user_id = auth.uid()))`. CHAMADOR: src/components/super-cerebro/DocumentChunkingDialog.tsx:103 `supabaseExternal.functions.invoke('doc-rechunk', ...)`, e a leitura dos chunks em src/services/knowledgeService.ts:107 pelo client do usuário.

**Correção.** Incluir `workspace_id: wsId` e `user_id: user.id` nas linhas montadas em :151 (o mesmo par já usado no audit_events :198-199).

**Refutador.** O defeito é real: doc-rechunk/index.ts:64-67 usa service_role; :151-169 monta as linhas com document_id, content, chunk_index, embedding_status, token_count, chunk_version, is_active, metadata — sem workspace_id/user_id — e :171 insere; :195-199 do mesmo arquivo grava `audit_events` com `user_id: user.id, workspace_id: wsId`, com o `wsId` já resolvido em :91-93, confirmando que o par estava à mão. A policy chunks_member_select que conferi em produção exige um dos dois. Mas o CENÁRIO está errado e por isso baixei a gravidade: `grep "from('chunks')" ... | grep insert` devolve exatamente dois pontos no repo (doc-parse:666 e doc-rechunk:171) e nenhum dos dois preenche os campos — logo a contagem na tela não "cai para 0", ela já era 0 (medi: chunks 2 linhas, 0 com workspace_id, 0 com user_id). É a mesma causa-raiz do achado nº 1, em outro arquivo, sem efeito observável adicional.

### eval-judge nao confere agentResp.ok — orcamento estourado vira nota 0 e run 'completed'

`supabase/functions/eval-judge/index.ts:140`

**Defeito.** A resposta do `llm-gateway` e lida sem checar o status. Quando o gateway devolve 402 (orcamento) ou 403 (guardrail), o corpo e `{ error: ... }` sem `content`, entao `agentOutput` vira a string literal '[no response]' e ela e enviada ao juiz como se fosse a resposta do agente.

**O que acontece.** O orcamento do workspace acaba no meio de uma avaliacao: todos os casos restantes recebem nota 0, `evaluation_runs` e atualizada para `status: 'completed'` com `pass_rate` proximo de 0, e nem a resposta HTTP nem a linha no banco indicam que a causa foi orcamento/guardrail. O dono conclui que o agente piorou.

**Evidência.** EDGE: eval-judge/index.ts:140 `const agentData = await agentResp.json();` :141 `const agentOutput = (agentData as Record<string, unknown>).content || '[no response]';` (nenhum `if (!agentResp.ok)`), e :267-279 `await (supabase as any).from('evaluation_runs').update({ status: 'completed', ..., pass_rate: avgScore / 5, ... })`. OUTRO LADO: llm-gateway/index.ts:1218-1219 `return new Response(JSON.stringify({ error: 'Budget exceeded', reason: budget.reason }), { status: 402, ... })` e :1210-1211 `JSON.stringify({ error: 'Blocked by guardrails', guardrails_triggered: gr.triggered })` com `status: 403`; o corpo de sucesso com `content` esta em :1763-1765.

**Correção.** Checar `agentResp.ok` antes de ler o corpo; em 402/403 abortar o run (status 'failed' + motivo em `evaluation_runs`) em vez de pontuar o caso.

**Refutador.** Confirmei o contrato nos dois lados: eval-judge/index.ts:140-141 `const agentData = await agentResp.json(); const agentOutput = (agentData as Record<string, unknown>).content || '[no response]';` sem nenhum `if (!agentResp.ok)`; llm-gateway/index.ts:1217-1221 devolve 402 `{error:'Budget exceeded', reason}` e :1209-1212 devolve 403 `{error:'Blocked by guardrails', guardrails_triggered}`, nenhum com `content`; o corpo de sucesso com `content` esta em :1763-1766. Logo a string '[no response]' e mesmo enviada ao juiz e pontuada como se fosse a resposta do agente, e a resposta HTTP de :282-289 traz average_score baixo sem dizer a causa. Rebaixei alto->medio porque a parte de banco do cenario nao acontece: judge_model e judge_scores nao existem em evaluation_runs (information_schema em producao), entao o UPDATE de :267-279 falha e o erro nao e lido — nada e marcado como 'completed' (ja documentado como EJ-02 em docs/auditoria-2026-12-14/detalhe/E03.md:101). O engano fica so na resposta HTTP.

### O nível de autenticação por X-API-Key documentado em geo-code e agent-invoke é inalcançável: o gateway barra antes

`supabase/functions/geo-code/index.ts:15`

**Defeito.** Os dois cabeçalhos afirmam que "o deploy passa --no-verify-jwt para todas as edges" e que por isso `verify_jwt = true` não barra nada, sustentando um nível 1 de auth só com `X-API-Key`. O script de deploy hoje lê o `verify_jwt` por função do manifesto (config.toml) e só passa `--no-verify-jwt` para quem está declarado lá; nenhuma destas duas functions está. Medido em produção: o gateway recusa a chamada sem `Authorization` antes de o handler rodar.

**O que acontece.** Um sistema do ecossistema (zapp-web, Singu etc.) integra como a documentação da porta manda — só com `X-API-Key` do sistema — e recebe 401 do gateway, não a resposta nem o erro da cascata de auth. Em geo-code isso elimina o caminho de API key inteiro (que é o único sem JWT de usuário); em agent-invoke o nível 1 nunca é exercitado sozinho.

**Evidência.** COMENTÁRIO: supabase/functions/geo-code/index.ts:15-18 "Autenticacao feita AQUI, nao no gateway: o deploy passa --no-verify-jwt para as 89 functions (scripts/deploy-edge-functions.sh), entao verify_jwt=true no manifesto nao barra nada" e agent-invoke/index.ts:29-32 (mesmo texto). REALIDADE: scripts/deploy-edge-functions.sh:23-41 lê o modo do manifesto (`process.stdout.write(e.verify_jwt === true ? "true" : "false")`, `JWT_FLAG="--no-verify-jwt"` só quando false) e supabase/config.toml (66 linhas) não tem `[functions.geo-code]` nem `[functions.agent-invoke]`. MEDIDO em 26/12/2026 (produção, só leitura): `POST https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/geo-code` com `x-api-key` e sem Authorization → HTTP 401 com `sb-error-code: UNAUTHORIZED_NO_AUTH_HEADER`, `sb-gateway-version: 1`; mesmo resultado em agent-invoke, openclaw-proxy e audio-transcribe.

**Correção.** Decidir e alinhar: ou declarar `verify_jwt = false` no config.toml para as portas que precisam aceitar X-API-Key sem JWT (a checagem já existe no handler), ou corrigir os dois cabeçalhos e remover a promessa do nível 1 sem Authorization.

**Refutador.** Conclusão confirmada, com duas correções na evidência. Os cabeçalhos estão lá (geo-code/index.ts:15-18 e agent-invoke/index.ts:29-32, mesmo texto sobre `--no-verify-jwt` para as 89 functions). O manifesto que o deploy lê NÃO é o config.toml citado: scripts/deploy-edge-functions.sh:33-38 faz `require("./supabase/deployment-manifest.json")` e só passa `--no-verify-jwt` quando `verify_jwt !== true`. Fui ver esse arquivo: `geo-code` e `agent-invoke` constam com `"verify_jwt": true` (77 das 89 entradas são true), então sobem COM verificação. Medi eu mesmo em produção, só leitura: `POST https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/geo-code` com `x-api-key` e sem `Authorization` → HTTP 401, `sb-error-code: UNAUTHORIZED_NO_AUTH_HEADER`, `sb-gateway-version: 1`. Segunda correção: em agent-invoke o nível 1 sozinho já é barrado pelo próprio código, não pelo gateway — index.ts:122-127 `if (!colaboradorEmail) return fail(req, 401, 'colaborador_obrigatorio')` exige sempre o JWT do colaborador. O achado real, então, é só geo-code (único caminho sem JWT de usuário) mais dois cabeçalhos mentindo.

### Editor de guardrails le 'confidence' e o motor devolve 'score' — o teste mostra 0% sempre

`supabase/functions/guardrails-engine/index.ts:85`

**Defeito.** O motor renomeou o campo de `confidence` para `score` (documentado no proprio cabecalho da interface), mas o painel de teste do editor continua lendo `r.confidence`, com fallback 0.

**O que acontece.** O usuario escreve um texto com injecao obvia, clica em 'Testar' e ve o badge do rail prompt_injection como 'block · 0%'. O numero exibido nunca muda, independentemente do que foi medido.

**Evidência.** EDGE: guardrails-engine/index.ts:85-87 `/** Pontuacao medida em 0-1. Antes isto era \`confidence\` com valor literal. */ score: number;` e :196-203 `return { rail: regra.rail, layer: CAMADA[regra.rail], action: ..., score, threshold: regra.threshold, reason: ... };`. CHAMADOR: src/components/agent-builder/GuardrailsPolicyEditor.tsx:266 `const conf = typeof r.confidence === 'number' ? r.confidence : 0;` e :275 `{action || 'ok'} · {Math.round(conf * 100)}%`.

**Correção.** Ler `r.score` no editor (manter `?? r.confidence` so se houver cliente antigo em producao).

**Refutador.** Contrato conferido ponta a ponta. Motor: guardrails-engine/index.ts:85-86 declara `score: number` com o comentario 'Antes isto era confidence', :193-205 `decidir` devolve { rail, layer, action, score, threshold, reason } e :317-326 responde { action, results, ... } — nenhum campo `confidence` em lugar nenhum do arquivo. Tela: src/components/agent-builder/GuardrailsPolicyEditor.tsx:133-138 chama check_full e guarda `data.results`, :266 `const conf = typeof r.confidence === 'number' ? r.confidence : 0;` e :275 renderiza `{action} · {Math.round(conf * 100)}%`. Logo o badge mostra sempre 0%, mesmo com action 'block'. Nao achei isso em docs/ (os registros de GuardrailsPolicyEditor em docs/ tratam da gravacao da policy e de quem le guardrail_policies). Mantive medio: engana o numero, nao a decisao.

### prepare_dataset devolve `dataset_size`; a tela lê `samples_count` e mostra sempre 0

`supabase/functions/hf-autotrain/index.ts:110`

**Defeito.** A ação `prepare_dataset` responde `{ status, dataset_size, task_type, format, issues, sample, dataset }`. O tipo do serviço e a tela leem `samples_count`, campo que a edge nunca devolve. Na mesma tela a ação `export_traces` lê o nome certo (`dataset_size`), o que mostra que o descasamento é só neste caminho.

**O que acontece.** O operador clica em "Preparar dataset" na tela de Fine-Tuning: o toast diz "Dataset preparado a partir das traces do agente" e o painel mostra "0 exemplos prontos a partir das traces" mesmo quando a edge extraiu 500 amostras — e mostra o mesmo 0 quando de fato não há trace nenhuma, então o operador não distingue sucesso de dataset vazio.

**Evidência.** EDGE: supabase/functions/hf-autotrain/index.ts:110 `return hfJsonResponse(req, { status: ..., dataset_size: dataset.length, task_type: taskType, format: ..., issues, sample: dataset.slice(0,3), dataset });`. TELA: src/pages/FineTuningPage.tsx:266 `setSamplesCount(result.samples_count ?? 0);` e :435-437 `${samplesCount} exemplos prontos a partir das traces`; tipo em src/services/fineTuningService.ts:42 `samples_count?: number;`. Contraste no mesmo arquivo: FineTuningPage.tsx:311 `setSamplesCount(result.dataset_size);` (export_traces, campo correto).

**Correção.** Ler `dataset_size` em FineTuningPage.tsx:266 e trocar o campo em `PrepareDatasetResult` (fineTuningService.ts:42) — ou devolver os dois nomes na edge; `dataset_id`/`preview`, também declarados no tipo, igualmente não existem na resposta.

**Refutador.** Descasamento real e conferido nos dois lados: hf-autotrain/index.ts:110 devolve `{ status, dataset_size, task_type, format, issues, sample, dataset }` — nenhum `samples_count`, `dataset_id` ou `preview`; FineTuningPage.tsx:266 `setSamplesCount(result.samples_count ?? 0)` e :436-437 `${samplesCount} exemplos prontos a partir das traces`; o tipo em fineTuningService.ts:40-44 declara `samples_count?`, `dataset_id?`, `preview?`, e prepareDataset (:75-84) não transforma nada — devolve o corpo cru. Contraste confirmado: :311 do mesmo arquivo usa `result.dataset_size` (export_traces), e export_traces de fato devolve `dataset_size` (index.ts:77). Baixei de alto para medio: o efeito é um número sempre 0 na tela (não distingue sucesso de dataset vazio); nada do dataset nem do treino é corrompido.

### image-analysis estoura a pilha ao converter imagem vinda por URL — 500 em toda analise por link

`supabase/functions/image-analysis/index.ts:117`

**Defeito.** No caminho padrao (`analyze`/`mockup`/`compare`), quando o cliente manda `image_url` em vez de `image_base64`, o codigo faz `btoa(String.fromCharCode(...imageBytes))`. O spread passa um argumento por byte para `String.fromCharCode`; acima de ~100 mil bytes o V8 lanca RangeError 'Maximum call stack size exceeded', capturado pelo catch de :132 e devolvido como 500 'Internal server error'.

**O que acontece.** O usuario cola a URL de uma foto de produto (qualquer JPEG acima de ~100 KB) na aba de analise de imagem do AI Studio e escolhe 'analyze' (ou detect_objects / remove_bg, que o front remapeia para analyze): a tela mostra erro interno. Com `classify` e `nsfw_check` funciona, porque esses ramos mandam os bytes crus.

**Evidência.** EDGE: image-analysis/index.ts:67-70 `} else if (image_url) { const resp = await fetchWithTimeout(image_url); ... imageBytes = new Uint8Array(await resp.arrayBuffer()); }` e :117 `{ type: 'image_url', image_url: { url: \`data:image/jpeg;base64,${image_base64 || btoa(String.fromCharCode(...imageBytes))}\` } },`. CHAMADOR: src/pages/AIStudioPage.tsx:356-359 `invoke('image-analysis', { action: (ACAO_IMAGEM as readonly string[]).includes(action) ? action : 'analyze', image_url: imageUrl, });`; src/lib/aiStudio/contratoEdge.ts:31 `export const ACAO_IMAGEM = ['analyze', 'classify', 'nsfw_check', 'mockup', 'compare'] as const;` e :36,38 mapeiam `detect_objects`/`remove_bg` para 'analyze'.

**Correção.** Converter em blocos (`for` sobre fatias de 8 KB com `String.fromCharCode.apply`) ou usar um encoder base64 por streaming.

**Refutador.** Confirmei o codigo e o chamador. image-analysis/index.ts:67-70 preenche imageBytes do arrayBuffer e :117 faz `btoa(String.fromCharCode(...imageBytes))` no ramo default (analyze/mockup/compare); o catch de :132-135 transforma o RangeError em 500 'Internal server error'. Chamador: src/pages/AIStudioPage.tsx:356-359 manda image_url, e das 4 opcoes do select (:381-384: classify, detect_objects, nsfw_check, remove_bg) duas caem no ramo default, porque src/lib/aiStudio/contratoEdge.ts:31 nao inclui detect_objects/remove_bg e a propria pagina remapeia para 'analyze'. Dois acertos de precisao: medi o limiar com node (Uint8Array + spread) e ele fica entre 125.000 e 150.000 bytes, nao '~100 mil' — 125 KB passou; e o ramo so e alcancado com HF_API_TOKEN configurado, senao :59-60 devolve 503 antes. Nao achei registro disso em docs/ (os itens de image-analysis, B1.md:83 e E04.md:95, tratam de outra coisa).

### lgpd-manager ignora o erro das consultas de exportação: falha vira 'você não tem dados'

`supabase/functions/lgpd-manager/index.ts:94`

**Defeito.** Nos quatro blocos de `export_data` (e nos dois de listagem) só o `data` é desestruturado; o `error` do PostgREST é descartado. Com erro, `data` é `null`, `data || []` vira lista vazia e `counts.<tabela> = 0`, e a edge responde 200.

**O que acontece.** Uma falha de consulta (timeout, coluna/permissão) faz o titular receber um relatório LGPD dizendo 0 memórias, 0 sessões, 0 traces e 0 avaliações — resposta de direito de acesso formalmente entregue e materialmente vazia, sem nenhum sinal de erro para o chamador nem no corpo da resposta.

**Evidência.** supabase/functions/lgpd-manager/index.ts:93-101 `const { data } = await supabaseAdmin.from('agent_memories').select('*').eq('user_id', targetId).limit(1000); exportData.memories = data || []; counts.memories = (data || []).length;` (idem :103-131 para sessions/traces/agent_eval_runs e :214-230 para as listagens) e :133 `return jsonResponse(req, { action, user_id: targetId, data: exportData, counts });`; contraste no mesmo arquivo: :202-205 e :247-250 verificam `error` e devolvem 500; outro lado: src/services/lgpdService.ts:59-66 `exportMyData` só trata `error` do invoke, então 200 com contagens zeradas é exibido como exportação bem-sucedida.

**Correção.** Verificar `error` em cada consulta e devolver 500 (`errorResponse`) em vez de lista vazia — ou marcar a seção como indisponível no corpo.

**Refutador.** Conferi linha a linha: :93-131 (memories/sessions/traces/evaluations) e :214-230 (list_consents/list_deletion_requests) desestruturam só `data`, com `data || []` e `.length`, e :133 responde 200 com `counts`; o contraste no mesmo arquivo existe (:202-205, :247-250, :301-304, :311-314 checam `error` e devolvem 500). Outro lado confere: src/services/lgpdService.ts só trata o `error` do invoke, então 200 com zeros é exibido como exportação bem-sucedida. Mantenho medio e não alto: `traces` tem 2300 linhas (único alvo com dado — agent_memories, sessions, agent_eval_runs e consent_records estão em 0), e o defeito só aparece quando a consulta falha.

### llm-gateway grava usage_records sem user_id: RLS recusa para membro não-admin e o consumo/custo some

`supabase/functions/llm-gateway/index.ts:534`

**Defeito.** O insert em `usage_records` (recordUsage) manda workspace_id mas não `user_id`. A policy de INSERT exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))`. Com user_id NULL, o segundo termo só é verdadeiro para dono/admin do workspace (is_workspace_admin confere workspaces.owner_id ou workspace_members.role IN ('owner','admin')). Para membro comum a linha é recusada: não há registro de consumo, o painel de custo por chamador (view `llm_cost_by_caller`) não vê a chamada, e o trigger `trg_usage_update_budget` — que soma em `budgets.current_usd` — nunca dispara, então o orçamento legado conferido em :357-364 nunca enxerga esse gasto.

**O que acontece.** Usuário com role 'member' no workspace faz chamadas de LLM: o dinheiro é gasto no provedor, o log mostra 'Telemetry usage_records failed', e nem o relatório de custo nem o orçamento legado registram um centavo.

**Evidência.** EDGE supabase/functions/llm-gateway/index.ts:534-541 `.from('usage_records').insert({ workspace_id: p.workspaceId, agent_id: ..., record_type: 'llm_call', tokens, cost_usd, metadata })` — sem user_id. BANCO: policy `usage_records_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `is_workspace_admin(_user_id,_workspace_id)` = owner_id OU workspace_members.role IN ('owner','admin'); trigger `trg_usage_update_budget AFTER INSERT ON public.usage_records EXECUTE FUNCTION update_budget_on_usage()`. Coluna `user_id` existe em usage_records.

**Correção.** Passar `user_id: p.userId` no insert de usage_records (o valor já está em recordUsage).

**Refutador.** Confirmado. index.ts:534-541 `.from('usage_records').insert({ workspace_id, agent_id, record_type, tokens, cost_usd, metadata })` — sem user_id, com o client anon+JWT de :818-822. Policy `usage_records_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `is_workspace_admin(_user_id,_workspace_id)` (pg_get_functiondef) = workspaces.owner_id OU workspace_members.role IN ('owner','admin'). Logo passa para owner/admin e é recusado para membro comum. Trigger `trg_usage_update_budget AFTER INSERT ON public.usage_records EXECUTE FUNCTION update_budget_on_usage()` existe e soma em budgets.current_usd (confirmado no corpo da função). Rebaixo para medio por dois fatos medidos: só 1 de 12 linhas de workspace_members tem role fora de ('owner','admin'), e as duas tabelas de orçamento estão vazias (workspace_budgets=0, budgets=0), então a consequência financeira descrita é latente, não corrente.

### PII detectada por ML não é redigida e volta no corpo da resposta com trecho do dado

`supabase/functions/llm-gateway/index.ts:1102`

**Defeito.** A camada ML (Piiranha) só roda quando o regex NÃO achou nada (:1087). Ela adiciona itens a `pii.detected`, mas não altera `pii.redacted` — que, sem match de regex, é igual ao texto original. O `safeMessages` (:1121-1126) então 'redige' substituindo a mensagem por ela mesma: o provedor de LLM recebe a PII intacta. Pior, cada item carrega até 20 caracteres do dado detectado e esse array é devolvido ao cliente em `pii_detected` (:1777) e gravado na trace.

**O que acontece.** Usuário cola um nome completo/endereço que o regex brasileiro não cobre: a resposta informa `pii_detected: ["ML:PERSON: Maria Apareci***"]` (vazando o dado numa resposta e numa trace que antes não o continha) enquanto o texto original, sem máscara, foi enviado ao provedor externo.

**Evidência.** supabase/functions/llm-gateway/index.ts:1087 `if (hfPiiToken && ... && pii.detected.length === 0)`; :1107-1110 `.map((e) => `${e.entity_group}: ${String(e.word || '').substring(0, 20)}***`)`; :1112 `pii.detected.push(...mlPii.map((p) => `ML:${p}`))`; :1121-1126 `pii.detected.length > 0 ? messages.map((m) => ... { ...m, content: pii.redacted } ...)`; :1777 `pii_detected: pii.detected.length > 0 ? pii.detected : undefined`.

**Correção.** Usar os offsets devolvidos pelo Piiranha para mascarar de fato o texto antes de montar safeMessages, e reportar só o tipo da entidade (sem trecho) ao cliente.

**Refutador.** Núcleo confirmado. A camada ML só roda quando o regex não achou nada (index.ts:1087 `... && pii.detected.length === 0`) e o redactPII local (:109-120) devolve `redacted = text` quando nenhum padrão casa; a ML só faz `pii.detected.push(...)` (:1112), sem tocar em pii.redacted. Então safeMessages (:1121-1126) substitui a mensagem por ela mesma e o provedor externo recebe a PII intacta. Cada item leva até 20 caracteres do dado (:1105-1109 `${e.entity_group}: ${String(e.word||'').substring(0,20)}***`) e o array volta ao cliente em :1777 `pii_detected`. CORREÇÃO ao achado: a parte 'numa trace que antes não o continha' é falsa — recordTrace grava `input: { user_message: p.userInput }` (:433) com a mensagem original sem máscara em toda chamada, com ou sem PII detectada; o vazamento novo é só o do corpo da resposta.

### Stream corta a resposta a partir do primeiro <tool_call>: insideThinkBlock nunca volta a false

`supabase/functions/llm-gateway/index.ts:1371`

**Defeito.** O filtro usa o MESMO marcador para abrir e fechar o bloco: entra em `insideThinkBlock` quando o token contém `<tool_call>` e só sairia se um token contivesse `<tool_call>` de novo. Logo, a partir do primeiro `<tool_call>` todo token seguinte cai no `continue` e nunca é enviado ao cliente. A limpeza final também mistura tags (`/<tool_call>[\s\S]*?<\/think>\s*/g`), então o texto gravado na trace mantém a marcação.

**O que acontece.** Modelos Qwen3/DeepSeek (o pool gratuito do HuggingFace, providers/huggingface.ts:5-11) emitem <tool_call>: o usuário vê a resposta parar no meio do raciocínio e nunca recebe o restante, enquanto `fullContent`/a trace têm o texto inteiro — divergência entre o que a tela mostra e o que foi cobrado/registrado.

**Evidência.** supabase/functions/llm-gateway/index.ts:1371-1380 `if (token.includes('<tool_call>')) { insideThinkBlock = true; continue; } if (insideThinkBlock) { if (token.includes('<tool_call>')) { insideThinkBlock = false; } continue; }` e :1394-1396 `fullContent.replace(/<tool_call>[\s\S]*?<\/think>\s*/g, '')`. Consumidor: src/hooks/useStreamingResponse.ts:193-224 só concatena `parsed.token`.

**Correção.** Fechar o bloco em `</tool_call>` (e casar a regex de limpeza com a mesma tag).

**Refutador.** Confirmado: index.ts:1371-1380 abre o bloco com `if (token.includes('<tool_call>')) { insideThinkBlock = true; continue; }` e o reset interno `if (insideThinkBlock) { if (token.includes('<tool_call>')) { insideThinkBlock = false; } continue; }` é ramo morto — qualquer token com '<tool_call>' já foi capturado e descartado pelo if anterior, então insideThinkBlock nunca volta a false e todo token seguinte cai no continue sem ser enviado. A limpeza final em :1394-1396 realmente mistura tags (`/<tool_call>[\s\S]*?<\/think>\s*/g`), então o texto gravado na trace mantém a marcação enquanto a tela para no meio. Consumidor só concatena parsed.token (src/hooks/useStreamingResponse.ts:192-199). Ressalva que mantenho explícita: o corte depende de o provedor emitir '<tool_call>' inteiro num único delta (nos tokenizers Qwen é token especial, então é o caso comum, mas não garantido); se vier fatiado, o filtro simplesmente nunca dispara. Por isso medio, não alto. O `enable_thinking:false` de :1301-1306 não cobre isso (é sobre <think>).

### Enriquecimento sobrescreve agent_traces.metadata inteiro e apaga tokens/guardrails/caller da trace

`supabase/functions/llm-gateway/index.ts:1750`

**Defeito.** O bloco de enriquecimento faz `.update({ metadata })` com um objeto montado do zero (idioma, emoção, categoria, keyphrases). `metadata` é jsonb e o update substitui a coluna inteira, jogando fora `prompt_tokens`, `completion_tokens`, `guardrails` e `caller` que recordTrace gravou em :435-440. Além disso o alvo é 'a linha mais recente do par agent_id+user_id' (`.order('created_at', desc).limit(1)`), não a linha desta chamada — com duas chamadas simultâneas do mesmo usuário o enriquecimento de uma cai na outra. A policy `Users can update own traces` (UPDATE USING user_id = auth.uid()) permite a escrita, então a perda acontece de fato.

**O que acontece.** Toda chamada bem-sucedida com HF_API_TOKEN configurado: o painel Metadata da trace (src/components/agents/traces/ExecutionTimeline.tsx:821 e ReplayDialog.tsx:895) passa a mostrar só o enriquecimento, sem os tokens por etapa, sem os guardrails disparados e sem o chamador.

**Evidência.** supabase/functions/llm-gateway/index.ts:1751-1758 `supabase.from('agent_traces').update({ metadata }).eq('agent_id', agent_id || '0000...').eq('user_id', user.id).order('created_at', { ascending: false }).limit(1).then(() => {})` contra :435-440 `metadata: { prompt_tokens, completion_tokens, guardrails: p.guardrailsTriggered, caller }`. BANCO: policy `Users can update own traces` UPDATE USING/WITH CHECK `(user_id = ( SELECT auth.uid()))`.

**Correção.** Fazer merge (ler o metadata atual ou usar jsonb_set/rpc) e mirar o id exato da trace recém-inserida em vez de order+limit.

**Refutador.** Confirmado. index.ts:1628 declara `const metadata: Record<string, unknown> = {}` e só recebe chaves de enriquecimento (idioma, toxicidade, emoção, keyphrases, agentic_risk); :1750-1757 faz `.from('agent_traces').update({ metadata }).eq('agent_id', ...).eq('user_id', user.id).order('created_at', {ascending:false}).limit(1)` — update de coluna jsonb inteira, descartando o que recordTrace gravou em :435-440 (`prompt_tokens`, `completion_tokens`, `guardrails`, `caller`). Policy `Users can update own traces` UPDATE USING/WITH CHECK `(user_id = (SELECT auth.uid()))` permite a escrita. O alvo por order+limit também não é a trace desta chamada, e sim a mais recente do par agent_id+user_id. Consumidor existe e é alcançável: ExecutionTimeline.tsx:820-821 e ReplayDialog renderizam `trace.metadata`, ambos importados por src/pages/AgentTracesPage.tsx:19-20, que lê agent_traces (agentTracesService.ts:57). Correção ao achado: não é 'toda chamada bem-sucedida com HF_API_TOKEN' — o update está sob `if (Object.keys(metadata).length > 0)` (:1749), então só nas chamadas em que ao menos um enriquecimento devolveu valor.

### Podcast só narra os primeiros 4000 caracteres do roteiro

`supabase/functions/notebook-podcast-generate/index.ts:280`

**Defeito.** O TTS recebe `scriptMd.slice(0, 4000)` numa única chamada, enquanto o roteiro é pedido com 5-8 minutos de leitura (bem mais que 4000 caracteres). Não há a segmentação por parágrafo e concatenação que o cabeçalho descreve.

**O que acontece.** Notebook com conteúdo suficiente gera um roteiro de ~7 mil caracteres; o áudio publicado corta no meio de uma frase perto da metade do roteiro, sem nenhum aviso. O `duration_seconds` é estimado sobre o áudio truncado, então o player mostra a duração curta como se fosse o podcast inteiro, e `script_md` (que a tela exibe) continua completo — divergência visível entre texto e áudio.

**Evidência.** supabase/functions/notebook-podcast-generate/index.ts:277-282 `body: JSON.stringify({ model: 'openai/tts-1', voice, input: scriptMd.slice(0, 4000), format: 'mp3' })`; linha 232 (prompt pede "roteiro conversacional (5-8 minutos de leitura), com introdução ..., 3-5 tópicos principais e encerramento"); linha 11 do cabeçalho ("Chama OpenAI TTS ... por parágrafo, concatena em MP3"); linha 307 `const durationSec = Math.round(audioBuf.byteLength / 16000);`.

**Correção.** Quebrar `scriptMd` em blocos de ~4000 caracteres respeitando parágrafo, chamar o TTS por bloco dentro do orçamento de `TTS_TIMEOUT_MS` e concatenar os buffers antes do upload; se houver corte por tempo, gravar `status: 'failed'` ou marcar o podcast como parcial.

**Refutador.** Confirmado no arquivo: notebook-podcast-generate/index.ts:277-281 `input: scriptMd.slice(0, 4000)` numa chamada única ao TTS, contra o prompt de :232 ("roteiro conversacional (5-8 minutos de leitura)" — ~4.500 a 7.500 caracteres em PT-BR) e contra o próprio cabeçalho :11 ("Chama OpenAI TTS ... por parágrafo, concatena em MP3"), que nunca foi implementado; não há laço de parágrafos no arquivo. CORREÇÃO no cenário: as consequências de tela estão erradas — src/components/super-cerebro/notebook/PodcastPanel.tsx:140-146 só renderiza `<audio controls src={audioUrl}>`; não exibe `script_md` (grep: nenhum componente lê esse campo) nem `duration_seconds`, então não há "divergência visível entre texto e áudio" nem duração curta mostrada — o efeito observável é só o áudio cortado no meio da frase. Produção tem 0 podcasts; o caminho é disparável pelo usuário.

### notification-sender envia a mensagem ANTES de checar o teto de retentativas e, quando estoura, não grava nada

`supabase/functions/notification-sender/index.ts:129`

**Defeito.** O `switch (channel)` que chama sendEmail/sendWhatsApp/sendSlack/sendWebhook está nas linhas 108-126; a guarda `retry_count > max_retries` só roda na linha 129, depois do envio, e devolve 422 sem inserir a linha em `notifications`. Os dois campos vêm do payload do cliente (contrato v1/v2), então quem reenvia controla os números.

**O que acontece.** Um reenviador chama com `{retry_count: 4, max_retries: 3}`: o e-mail/WhatsApp É entregue ao destinatário (quarta cópia), a edge responde 422 RETRY_EXHAUSTED, e nenhuma linha é gravada — nem como enviada, nem como falha. O dono vê "retentativa esgotada" enquanto o cliente recebe a mensagem repetida, sem rastro no banco.

**Evidência.** notification-sender/index.ts:108-126 (`case 'email': sendResult = await sendEmail(...)` etc.) executa primeiro; :129-134 `if (max_retries !== undefined && retry_count !== undefined && retry_count > max_retries) { return ... status: 422, code: 'RETRY_EXHAUSTED' }`; :138 o insert só vem depois do return. Contrato: supabase/functions/_shared/contracts.ts:1364-1365 `max_retries: z.number().int().min(0).max(10).optional(), retry_count: ...optional()` — ambos do corpo.

**Correção.** Mover a guarda das linhas 129-134 para antes do `switch` (logo após o parseBody).

**Refutador.** A ordem é a descrita: index.ts:108-126 é o `switch (channel)` que chama sendEmail/sendWhatsApp/sendSlack/sendWebhook, :129-134 é `if (max_retries !== undefined && retry_count !== undefined && retry_count > max_retries) return ... 422 RETRY_EXHAUSTED`, e o insert só começa em :138 — logo o 422 sai depois da entrega e sem gravar linha. Ambos os campos vêm do corpo (_shared/contracts.ts:1364-1365). Derrubo a gravidade de alto para medio: nenhum reenviador existe no repo — `grep -rn "notification-sender" src/ supabase/` só encontra src/services/notificationEngineService.ts:325 (que não manda retry_count/max_retries), contratos e testes; o cenário da "quarta cópia" exige payload montado à mão por um usuário autenticado, não um fluxo do produto.

### Dedupe do openclaw-webhook é fictício: o índice único de produção é por (webhook_id, external_event_id), e no contrato v1 o event_id é opcional

`supabase/functions/openclaw-webhook/index.ts:144`

**Defeito.** O comentário afirma 'INSERT + ON CONFLICT (source, external_event_id). Elimina race condition do padrão check-then-insert', mas (a) em produção não existe índice único por (source, external_event_id) — o que existe é idx_webhook_events_source_event ON (webhook_id, external_event_id) WHERE external_event_id IS NOT NULL, ou seja, a migration 20260721171214 não está aplicada (drift); e (b) OpenclawWebhookContracts.v1 deixa event_id opcional, e o header x-api-version é escolhido pelo cliente, então basta mandar 'v1' sem event_id para external_event_id ficar NULL e o índice parcial não valer. Nos dois casos a reentrega do mesmo evento é processada de novo.

**O que acontece.** Assim que o insert de webhook_events for consertado (achado 1), o OpenClaw reentregar o mesmo message.inbound com `x-api-version: v1` e sem event_id grava duas linhas em openclaw_whatsapp_messages para a mesma mensagem; o agente responde duas vezes ao mesmo cliente.

**Evidência.** supabase/functions/openclaw-webhook/index.ts:144-145 (comentário) e :119-120 → `const versao = req.headers.get('x-api-version') ?? 'v2'`; supabase/functions/_shared/contracts.ts:184-190 → v1 com `event_id: z.string().optional()` e `workspace_id: z.string().optional()` (sem uuid, embora as colunas sejam uuid). Produção, pg_indexes de public.webhook_events: `CREATE UNIQUE INDEX idx_webhook_events_source_event ON public.webhook_events USING btree (webhook_id, external_event_id) WHERE (external_event_id IS NOT NULL)` — não há índice por (source, external_event_id); supabase/migrations/20260721171214_d5d16a01-9baa-453c-afb9-9d05970d05e4.sql:4-5 é a migration registrada e não aplicada.

**Correção.** Aplicar o índice único por (source, external_event_id) em produção (ou usar a chave que existe) e exigir event_id também na v1 do contrato — webhook sem chave de dedupe não deveria ser aceito.

**Refutador.** A substância se confirma, mas uma afirmação do achado é falsa. Confirmado: pg_indexes de public.webhook_events em produção tem exatamente 5 índices e nenhum por (source, external_event_id) — o único é `CREATE UNIQUE INDEX idx_webhook_events_source_event ON public.webhook_events USING btree (webhook_id, external_event_id) WHERE (external_event_id IS NOT NULL)`; supabase/functions/_shared/contracts.ts:183-190 tem v1 com `event_id: z.string().optional()` e openclaw-webhook/index.ts:119 lê x-api-version do cliente. Acrescento o que o achado não viu: o código nem usa ON CONFLICT — index.ts:146-158 é um insert puro que depende de 23505, então o comentário :144-145 descreve algo que não está escrito. FALSO no achado: 'a migration 20260721171214 está registrada e não aplicada'. Consultei supabase_migrations.schema_migrations e a versão 20260721171214 ESTÁ registrada, e a coluna source mais o índice idx_webhook_events_source_created existem em produção; o que falta é só o idx_webhook_events_source_ext daquele arquivo (supabase/migrations/20260721171214_...sql:3-5). O NOT NULL de workspace_id vem de supabase/migrations/20261121120000_finish_partial_work_entidades.sql:118.

### oracle-council nao confere a resposta da sintese: veredito vazio entregue como execucao concluida

`supabase/functions/oracle-council/index.ts:339`

**Defeito.** Nos dois caminhos, o `fetchWithTimeout` da sintese tem o `.json()` lido sem checar `response.ok`. No SSE, `const finalContent = synthesisResult.content || ''` e o evento `final` sai com `final_response: ''`. No sincrono, `final_response: synthesisResult.content` undefined some do JSON.stringify. Em nenhum dos dois ha erro para o chamador, depois de ja ter pago todas as chamadas dos membros.

**O que acontece.** llm-gateway devolve 402/429/500 na sintese: a tela do Oraculo recebe `final`, marca isRunning=false, mostra a resposta final em branco e ainda grava a execucao no historico (`saveOracleHistory`) como se tivesse dado certo. No painel de Benchmarking, o run fica com status 'success' e `final_response` ausente.

**Evidência.** EDGE supabase/functions/oracle-council/index.ts:319-343 `const synthesisResponse = await fetchWithTimeout(gatewayUrl, {...}); const synthesisResult = await synthesisResponse.json(); const finalContent = synthesisResult.content || ''; await sendUpdate('final', { final_response: finalContent, ... })` e :448-452 `const synthesisResult = await synthesisResponse.json(); return new Response(JSON.stringify({ final_response: synthesisResult.content, ... }))` — sem `if (!synthesisResponse.ok)` em nenhum dos dois (compare com :193 `if (!response.ok) throw new Error(...)`, que existe so no callGateway dos membros). FRONT src/stores/oracleStore.ts:248-279 (`type === 'final'` -> set results + saveOracleHistory).

**Correção.** Checar `synthesisResponse.ok` e emitir `error` (SSE) / 502 (sincrono) quando a sintese falhar, em vez de um `final` vazio.

**Refutador.** Confirmado nos dois caminhos: index.ts:319-340 (`await synthesisResponse.json()`; `const finalContent = synthesisResult.content || ''`) e :448-452 (`final_response: synthesisResult.content`), nenhum com `if (!synthesisResponse.ok)` — ao contrário do callGateway dos membros, que tem a checagem em :193. E fetchWithTimeout não supre isso: _shared/retry.ts:113-123 é só fetch com AbortSignal.timeout, sem retry nem checagem de status. No consumidor, src/stores/oracleStore.ts:247-280 trata `final` como sucesso, zera isRunning e chama saveOracleHistory. Vale a ressalva de que, se o llm-gateway responder corpo não-JSON, o `.json()` estoura e cai no catch (:364-367) virando evento `error` — o buraco é para erro com corpo JSON (402/429/500 do gateway), que é o caso comum.

### pg-net-smoke-test: mesmo guard de 1 argumento — o smoke test responde 403 para o admin real que o comentário diz ter consertado

`supabase/functions/pg-net-smoke-test/index.ts:44`

**Defeito.** O comentário em :41-43 diz que o guard anterior (has_role) devolvia 403 permanente e que "o guard real do projeto é is_workspace_admin" — mas a chamada passa só `_user_id`, caindo na sobrecarga global por user_roles, que o projeto aposentou como fonte de papel. Quem é owner/admin por workspace_members continua barrado.

**O que acontece.** O dono de um workspace abre a aba pg_net em /system-jobs e clica em rodar o smoke test: `isAdmin` vem false e a edge responde 403 "acesso restrito a administradores". O diagnóstico de pg_net (que é o que avisa quando os webhooks de alerta vão parar) fica indisponível justamente para 2 dos admins reais medidos em produção.

**Evidência.** supabase/functions/pg-net-smoke-test/index.ts:44-49 `const { data: isAdmin, error: roleError } = await userClient.rpc('is_workspace_admin', { _user_id: userData.user.id }); ... if (!isAdmin) return json({ error: 'forbidden', ... }, 403);` com cliente da ANON_KEY + JWT do usuário (:35-38). Chamador: src/services/pgNetSmokeService.ts:22-28. Outro lado: as mesmas migrations citadas no achado anterior (20261202210000:3-9 e 20261202200000:4-6) e a medição em produção (2 admins owner/admin sem role_key='workspace_admin').

**Correção.** Trocar por `is_workspace_admin(user.id, <workspace do usuário>)`, ou por `is_platform_admin(user.id)` (criada em 20261202200000) já que o smoke test é de plataforma, não de inquilino.

**Refutador.** Conferido no arquivo: pg-net-smoke-test/index.ts:35-38 cria o cliente com ANON_KEY + JWT do usuário e :44-49 chama `rpc('is_workspace_admin', { _user_id: userData.user.id })`, resolvendo a sobrecarga de 1 argumento, com o comentário de :41-43 dizendo que o guard foi consertado. Medi as duas assinaturas em produção (pg_get_functiondef): a de 1 argumento só faz `EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role_key='workspace_admin')`; a de 2 usa workspaces.owner_id e workspace_members.role IN ('owner','admin'). E há 2 membros owner/admin sem linha em user_roles com essa role_key (consulta de contagem em produção, só leitura): para esses dois o 403 é certo. Chamador vivo, ao contrário do achado anterior: src/services/pgNetSmokeService.ts:23 → src/pages/SystemJobsPage.tsx:183. Não está documentado para este arquivo — docs/auditoria-2026-12-14/detalhe/G1.md:68 (R09) lista pg-net-smoke-test entre as 7 edges que "checam papel", como ponto positivo, e o defeito da sobrecarga só está registrado para outro arquivo (TEN-07, slack-dlq-discard, B3a.md:175). Baixei para medio: é função de diagnóstico, não bloqueia operação.

### Mensagens de 402/403/429 do quick-agent-test nunca chegam a tela

`supabase/functions/quick-agent-test/index.ts:137`

**Defeito.** A edge monta mensagens especificas para limite de requisicoes, orcamento esgotado e bloqueio de guardrail, mas os chamadores usam `functions.invoke`, que no supabase-js v2 transforma qualquer status nao-2xx em `FunctionsHttpError` com `data: null`. Os dois chamadores lancam `invokeError.message` antes de olhar `payload.error`, e a checagem `if (payload.error)` fica inalcancavel nesses casos.

**O que acontece.** O orcamento do workspace acaba: em vez de 'Orcamento do workspace esgotado. Ajuste o limite em Configuracoes > Workspace > Uso.', o usuario ve 'Edge Function returned a non-2xx status code' e nao tem como saber o que fazer.

**Evidência.** EDGE: quick-agent-test/index.ts:137-156 `if (upstream.status === 429) { return json({ error: 'Limite de requisicoes atingido...' }, 429); } if (upstream.status === 402) { return json({ error: 'Orcamento do workspace esgotado...' }, 402); } if (upstream.status === 403) { ... return json({ error: blocked?.error ?? 'Bloqueado pelos guardrails' }, 403); }`. CHAMADORES: src/components/agents/wizard/quickSteps/QuickAgentTestPanel.tsx:139-142 `if (invokeError) throw new Error(invokeError.message); ... if (payload.error) throw new Error(String(payload.error));`; src/components/agent-builder/modules/PromptABTestDialog.tsx:81-84 (mesmo padrao).

**Correção.** Ler o corpo do `FunctionsHttpError` (`error.context.json()`) nos dois chamadores, ou devolver 200 com `{ error, code }` quando a causa for orcamento/guardrail.

**Refutador.** Conferi os tres lados. Edge: quick-agent-test/index.ts:137-141 (429), :143-151 (402, 'Orcamento do workspace esgotado...'), :153-156 (403 com o motivo do guardrail). Chamadores: src/components/agents/wizard/quickSteps/QuickAgentTestPanel.tsx:127-141 `invoke(...)` e `if (invokeError) throw new Error(invokeError.message)` antes de qualquer leitura de payload, e `if (payload.error) throw ...` so depois (:141); src/components/agent-builder/modules/PromptABTestDialog.tsx:72-83 repete o padrao. Como o supabase-js v2 transforma qualquer nao-2xx em FunctionsHttpError com data null, a checagem de payload.error e mesmo inalcançavel para 402/403/429 e o usuario ve a mensagem generica de non-2xx. O repo ja registra esse comportamento do invoke em outra edge (docs/auditoria-front-2026-12/03-ULTIMAS-87-PAGINAS.md:142, product-mockup), mas nao para o quick-agent-test nem para o caso de orcamento.

### skill-harvester chama createRateLimitResponse com os argumentos trocados: 429 sem CORS e `Retry-After: NaN`

`supabase/functions/skill-harvester/index.ts:131`

**Defeito.** A assinatura é `createRateLimitResponse(result, corsHeaders)`. Aqui passa-se `(req, rate)`: o `Request` entra como `result` (logo `result.retryAfterMs` é `undefined` → `Math.ceil(NaN)`), e o objeto `RateLimitResult` entra como mapa de cabeçalhos. É o único dos ~60 pontos de chamada do repositório com a ordem invertida.

**O que acontece.** Ao estourar o limite (5/min do perfil `heavy`), a edge devolve 429 SEM `Access-Control-Allow-Origin` — o navegador bloqueia a resposta e o front vê erro de rede/CORS em vez de 'limite excedido' — com cabeçalhos lixo (`allowed`, `limit`, `remaining`, `resetAt`, `retryAfterMs`), `Retry-After: NaN`, `X-RateLimit-Limit: undefined` e corpo `{"retryAfterSeconds":null}`.

**Evidência.** supabase/functions/skill-harvester/index.ts:130-131 `const rate = await checkRateLimit(getRateLimitIdentifier(req, auth.user.id), RATE_LIMITS.heavy); if (!rate.allowed) return createRateLimitResponse(req, rate);`; assinatura em supabase/functions/_shared/rate-limiter.ts:128-152 `export function createRateLimitResponse(result: RateLimitResult, corsHeaders: Record<string,string> = {})` com `Math.ceil(result.retryAfterMs / 1000)` e `headers: { ...corsHeaders, ... }`; ordem correta em todos os outros chamadores, p.ex. supabase/functions/lgpd-manager/index.ts:47 e supabase/functions/graph-execute/index.ts:101 `createRateLimitResponse(rate, getCorsHeaders(req))`.

**Correção.** `return createRateLimitResponse(rate, getCorsHeaders(req));`

**Refutador.** Confirmado e é o único dos três achados de skill-harvester que é alcançável. skill-harvester/index.ts:130-131: `const rate = await checkRateLimit(getRateLimitIdentifier(req, auth.user.id), RATE_LIMITS.heavy); if (!rate.allowed) return createRateLimitResponse(req, rate);` — e a assinatura é `createRateLimitResponse(result: RateLimitResult, corsHeaders = {})` (_shared/rate-limiter.ts:128-152), com `Math.ceil(result.retryAfterMs/1000)` em :132 e `...corsHeaders` em :144. Com `req` no lugar de `result`, `retryAfterMs` é undefined → NaN (serializado como null no corpo) e o objeto RateLimitResult vira mapa de cabeçalhos, sem Access-Control-Allow-Origin. Ordem correta conferida em lgpd-manager/index.ts:47 e graph-execute/index.ts:101. Esse 429 fica ANTES do guard de plataforma (:138-146), então qualquer usuário autenticado que passe de 5/min no isolate o recebe.

### slack-dlq-retry nao reserva o item antes de reenviar: cron e botao reprocessam o mesmo item e duplicam a mensagem no Slack

`supabase/functions/slack-dlq-retry/index.ts:120`

**Defeito.** O lote e selecionado por `resolved_at is null AND next_retry_at <= now AND attempts < MAX_ATTEMPTS` e processado direto, sem marcar reserva (nada de lock, nada de empurrar `next_retry_at` antes do envio). `attempts` e `next_retry_at` so sao atualizados DEPOIS, e so no ramo de falha. Duas execucoes concorrentes veem o mesmo conjunto.

**O que acontece.** O job do pg_cron roda a cada 5 minutos; se um admin clicar em 'reprocessar' no SlackDlqPanel na mesma janela, os dois reenviam `chat.postMessage` com o mesmo payload e o canal recebe o alerta duas vezes. Ambos marcam `resolved_at`, entao nada na base denuncia a duplicata.

**Evidência.** supabase/functions/slack-dlq-retry/index.ts:120-129 `let query = supabase.from('slack_dispatch_dlq').select('id, workspace_id, alert_id, payload, attempts').is('resolved_at', null).lte('next_retry_at', new Date().toISOString()).lt('attempts', MAX_ATTEMPTS); ... .order('next_retry_at', { ascending: true }).limit(BATCH_SIZE);` ; :141-149 `for (const item of pending) { try { const resp = await slackApiCall('chat.postMessage', item.payload as Record<string, unknown>); if (resp.ok) { await supabase.from('slack_dispatch_dlq').update({ resolved_at: ... }).eq('id', item.id);` (nenhuma escrita antes do envio) ; os dois chamadores estao documentados no proprio arquivo, :72-76 `o job do pg_cron, que manda 'x-cron-secret'` e `o botao "reprocessar" de src/components/slack/SlackDlqPanel.tsx:45` ; colunas `attempts, next_retry_at, resolved_at` confirmadas em producao na tabela slack_dispatch_dlq

**Correção.** Reservar antes de enviar: um update condicional (`.eq('id', item.id).is('resolved_at', null).lte('next_retry_at', now).select('id')`) que ja empurra `next_retry_at`, e pular o item quando o update nao retornar linha.

**Refutador.** Confirmado no codigo e nos dois chamadores. slack-dlq-retry/index.ts:122-130 seleciona por `.is('resolved_at', null).lte('next_retry_at', now).lt('attempts', MAX_ATTEMPTS)` e :141-149 ja chama `slackApiCall('chat.postMessage', item.payload)` — nenhuma escrita antes do envio; attempts/next_retry_at so sao atualizados no ramo de falha (:153-168) e o sucesso so grava resolved_at (:145-149). Chamador 1 medido em producao: cron.job jobid 168 'slack-dlq-retry', schedule '*/5 * * * *', active=true, net.http_post para a edge. Chamador 2: o botao do SlackDlqPanel, citado no proprio arquivo (:72-76). Colunas attempts/next_retry_at/resolved_at existem. Nao esta documentado: as linhas de DLQ em itens.csv (347, 391/CRON-13, 1193) falam de autenticacao e de fila vazia, nenhuma de reserva ou duplicata — o analogo documentado e do cron-executor (itens.csv:1796, CX-07), nao desta edge. Mantido em medio e nao alto: slack_dispatch_dlq tem 0 linhas hoje e a janela exige sobreposicao real entre o tick e o clique.

### slack-events-webhook devolve a mensagem de erro como se fosse resposta do agente e registra 'bot_replied' mesmo assim

`supabase/functions/slack-events-webhook/index.ts:59`

**Defeito.** `callLlmGateway` engole toda falha: em HTTP != 200 devolve a string `Desculpe, não consegui processar (HTTP n)` e no catch devolve `Erro interno: <mensagem>`. Essa string segue o caminho feliz — é postada no Slack, o `audit_events` grava `action: 'bot_replied'` e o webhook responde `{ ok: true, replied: true }`. Nada distingue sucesso de falha para quem monitora, e a mensagem interna de exceção é exposta no canal do cliente.

**O que acontece.** llm-gateway fora do ar ou sem chave: o bot responde na thread "Erro interno: ..." (texto de exceção do servidor), a auditoria registra uma resposta bem-sucedida e nenhum alerta é disparado — a integração parece saudável no painel.

**Evidência.** supabase/functions/slack-events-webhook/index.ts:59 `if (!res.ok) return \`Desculpe, não consegui processar (HTTP ${res.status}).\`;`, :62-64 `catch (err) { return \`Erro interno: ${err instanceof Error ? err.message : String(err)}\`; }`, :191 `const reply = await callLlmGateway(cleanText || 'Olá!', agentId);`, :203-210 `await supabase.from('audit_events').insert({ ..., action: 'bot_replied', ... })` e :212 `return jsonResponse(req, { ok: true, replied: true })`.

**Correção.** Fazer `callLlmGateway` devolver `{ ok, text }`; em falha, postar mensagem genérica, gravar `action: 'bot_reply_failed'` e não marcar `replied: true`.

**Refutador.** Conferido no arquivo inteiro (213 linhas). index.ts:59 'if (!res.ok) return `Desculpe, não consegui processar (HTTP ${res.status}).`' e :62-64 'catch (err) { return `Erro interno: ${...err.message...}` }' — a função devolve string, sem canal de erro. :191 usa o retorno como `reply`, :194-198 posta no Slack, :203-210 grava audit_events com action 'bot_replied' e :212 responde { ok: true, replied: true }. Não há tratamento em outro ponto: o único catch (:199-201) cobre o postMessage, não o gateway. Não está em docs/ (grep por 'Erro interno:' e 'bot_replied' em docs/ = 0 ocorrências).

### Toda execução do Smolagent pela tela falha ao gravar o trace: agent_id zero viola a FK de agent_traces

`supabase/functions/smolagent-runtime/index.ts:814`

**Defeito.** Quando o corpo não traz `agent_id`, a edge grava `agent_id: '00000000-0000-0000-0000-000000000000'`. A coluna tem FK para `agents(id)` e esse uuid não existe, então o INSERT estoura 23503. O erro só vai para `console.error` e a resposta HTTP continua 200 com os dados do run: o chamador não tem como saber que nada foi registrado.

**O que acontece.** O usuário roda uma tarefa na página Smolagent (handleRun não envia `agent_id`), o agente consome LLM por até 15 passos, a tela mostra a resposta e o painel de observabilidade/custo não recebe nada. Medido em produção: `agent_traces` tem 0 linhas no total e 0 com `event='smolagent_run'`, e não existe linha em `agents` com o uuid zero.

**Evidência.** supabase/functions/smolagent-runtime/index.ts:812-816 `.from('agent_traces').insert({ agent_id: agent_id || '00000000-0000-0000-0000-000000000000', ... })` e :832-834 `if (traceError) { console.error(...) }` — segue para o `jsonResponse` 200 de :843. Chamador sem agent_id: src/pages/SmolagentPage.tsx:78-80 `body: { action: 'run', task, model, max_steps: maxSteps }`. Banco (produção, somente leitura): `agent_traces_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL`; `select count(*) from agents where id='00000000-...'` = 0; `count(*) from agent_traces` = 0.

**Correção.** Gravar `agent_id: agent_id ?? null` (a coluna é nullable e a FK é ON DELETE SET NULL) e devolver no corpo se o trace foi gravado, em vez de só logar.

**Refutador.** CONFIRMADO nos dois lados por mim. smolagent-runtime/index.ts:814 `agent_id: agent_id || '00000000-0000-0000-0000-000000000000'`, erro só logado em :835-837 e resposta 200 em :840-850. Chamador sem agent_id: SmolagentPage.tsx:78-80 `body: { action: 'run', task, model, max_steps: maxSteps }`. Banco de produção (somente leitura): `agent_traces_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL`, `agent_traces.agent_id` é nullable (information_schema), `count(*) from agents where id='00000000-...'` = 0 e `count(*) from agent_traces` = 0 — logo o INSERT estoura 23503 sempre que ele acontece. Ressalva que o achado omite: o insert é condicionado a `member?.workspace_id` (:810), então para usuário sem linha em workspace_members nem chega a tentar — o resultado prático (nenhum trace gravado, 200 mesmo assim) é o mesmo. Não encontrei este ponto em docs/ nem no ESTADO-ATUAL.md (docs/auditoria-front-2026-12/04-CAMADA-DE-DADOS.md:1192 cita :812-834 só para dizer que o metadata não tem `version`).

### Card 'Latência' do Smolagent mostra 0.0s sempre: a tela lê total_latency_ms e a edge manda latency_ms

`supabase/functions/smolagent-runtime/index.ts:846`

**Defeito.** A edge devolve `latency_ms`; a página declara e lê `total_latency_ms`. O campo não existe na resposta, e o `|| 0` da tela esconde a ausência.

**O que acontece.** Em toda execução bem-sucedida o card 'Latência' exibe '0.0s', mesmo quando o run levou 40 segundos. O mesmo vale para o detalhe por passo: a tela lê `step.latency_ms` e `step.tokens`, e o `AgentStep` da edge só tem step/thought/action/action_input/observation/timestamp.

**Evidência.** supabase/functions/smolagent-runtime/index.ts:846 `latency_ms: totalMs,`. Outro lado: src/pages/SmolagentPage.tsx:41 `total_latency_ms: number;` e :212 `{((result.total_latency_ms || 0) / 1000).toFixed(1)}s`. Passo: smolagent-runtime/index.ts:54-61 (interface AgentStep, sem latency_ms/tokens) vs src/pages/SmolagentPage.tsx:241-244.

**Correção.** Ler `latency_ms` na tela (ou devolver `total_latency_ms` na edge) e tirar o `|| 0`, que converte campo ausente em zero plausível.

**Refutador.** CONFIRMADO nos dois lados. smolagent-runtime/index.ts:846 `latency_ms: totalMs,` — a resposta de :840-850 não tem `total_latency_ms`. SmolagentPage.tsx:41 declara `total_latency_ms: number;` e :212 renderiza `{((result.total_latency_ms || 0) / 1000).toFixed(1)}s` sob o rótulo 'Latência', então toda execução bem-sucedida mostra 0.0s. O detalhe por passo também confere: a interface AgentStep da edge (index.ts:54-61) tem só step/thought/action/action_input/observation/timestamp, enquanto SmolagentPage.tsx:32-33 declara `latency_ms?`/`tokens?` e :241-244 os renderiza (aqui sem falsidade — o `&&` simplesmente não desenha). Não encontrei este item em docs/ nem no ESTADO-ATUAL.md (a seção de smolagent em docs/auditoria-front-2026-12 cobre só o 422 do stream e o spinner do Tool Inventory).

### synthetic-runner: check_id que não é do workspace do chamador cai no modo cron e varre TODOS os workspaces

`supabase/functions/synthetic-runner/index.ts:154`

**Defeito.** O modo on-demand filtra `check_id` por `enabled = true` e pelo workspace do chamador; se a consulta não devolve linha, `checks` fica vazio e o bloco seguinte (`if (checks.length === 0)`) busca até 50 checks habilitados de QUALQUER workspace e os executa. O filtro de workspace das linhas 145-147, comentado como a correção da etapa 015, é anulado pelo fallback.

**O que acontece.** Usuário do workspace A clica em "executar agora" num check que ele mesmo desabilitou (a tela lista checks desabilitados e o botão não é bloqueado): a consulta escopada não acha nada e a edge dispara os checks de todos os workspaces — insere `synthetic_results` alheios e, pior, reescreve `last_run_at` e `consecutive_failures` dos checks de outros inquilinos, adiando a próxima sonda agendada deles. Mesmo efeito com um check_id inventado.

**Evidência.** synthetic-runner/index.ts:137-150 (`let query = admin.from('synthetic_checks')...eq('id', body!.check_id).eq('enabled', true)`; `if (caller.kind === 'user' && caller.workspaceId) query = query.eq('workspace_id', caller.workspaceId)`; `if (data) checks = [data as Check]`) seguido de :154-166 `if (checks.length === 0) { const { data } = await admin.from('synthetic_checks').select('*').eq('enabled', true).limit(50); ... }` e :178-193 insert/update por check. Lado do front: src/services/syntheticService.ts:109-113 `runSyntheticCheckNow` manda `{ check_id: checkId }`, chamado em src/pages/SyntheticMonitoringPage.tsx:59 sem checar `check.enabled`; a lista vem de syntheticService.ts:52-58 (todos os checks do workspace, habilitados ou não). Contraste no mesmo padrão: slack-rag-sync/index.ts:101-112 aplica o mesmo filtro e, sem linha, devolve `{skipped: true, reason: 'no_sources'}` em vez de varrer tudo.

**Correção.** Quando `body.check_id` veio no payload e a consulta escopada não achou linha, responder 404 e retornar — nunca cair no laço de cron (ou condicionar o bloco :154 a `caller.kind === 'cron'`).

**Refutador.** O defeito de escopo é real: index.ts:137-150 só preenche `checks` quando a consulta escopada acha a linha (`.eq('id', body!.check_id).eq('enabled', true)` + `.eq('workspace_id', caller.workspaceId)`), e :154-159 roda `if (checks.length === 0)` sem condicionar a `caller.kind === 'cron'`. Front confere: src/services/syntheticService.ts:107-112 manda `{ check_id }`; SyntheticMonitoringPage.tsx:57-65 `handleRun` não checa `check.enabled` e o botão em :126-128 está sempre ativo; a lista (syntheticService.ts:52-59) traz habilitados e desabilitados. Mas o achado omite o filtro das linhas 160-165 (`due = last_run_at + interval_minutes*60_000; return due <= now`): só rodam checks VENCIDOS, isto é, os que o cron do minuto seguinte rodaria de qualquer forma — então "reescreve last_run_at e adia a próxima sonda agendada deles" é falso (antecipa em menos de um intervalo) e sobra como dano apenas o disparo da sonda paga por usuário de outro inquilino. Além disso `select count(*) from public.synthetic_checks` = 0 em produção.

### test-runner grava results como array, mas o card da avaliação lê results.cases

`supabase/functions/test-runner/index.ts:174`

**Defeito.** A edge grava `results` como array puro de `{input, expected, actual, latency_ms, tokens, status, tags}`. A tela lê `ev.results.cases` esperando `{input, expected, actual, passed, score}` — fica `undefined`, e mesmo se o caminho casasse, `passed` não existe (a edge grava `status`).

**O que acontece.** Terminada a avaliação, o card nunca mostra o botão 'Ver N test cases': a tabela de input/esperado/obtido não existe para nenhum run (o `eval-judge` nem grava `results`, grava `judge_scores`). Quem rodou a suíte não consegue ver caso a caso o que saiu.

**Evidência.** test-runner/index.ts:174 `results: results.slice(0, 50),` com os campos montados em :125-133 (`status`, nunca `passed`); leitor em src/pages/EvaluationsPage.tsx:85-93 `const results = ev.results as Record<string, unknown> | null; const cases = (results?.cases as Array<{ input: string; expected: string; actual: string; passed: boolean; score?: number }>) ?? undefined;` e :153 `{cases && cases.length > 0 && (`; a irmã grava noutra coluna: eval-judge/index.ts:277 `judge_scores: { average: avgScore, results: results.slice(0, 50) }`.

**Correção.** Gravar `results: { cases: results.slice(0,50).map(r => ({ ...r, passed: r.status === 'success' })) }`, ou mudar a tela para aceitar array e derivar `passed` de `status`.

**Refutador.** CONFIRMADO nos dois lados. test-runner/index.ts:174 `results: results.slice(0, 50),` com os objetos montados em :125-133 (`input, expected, actual, latency_ms, tokens, status, tags` — nunca `passed`); a coluna aceita (src/integrations/supabase/types.ts, evaluation_runs.results: Json | null, e o update não toca colunas inexistentes, então grava mesmo). Leitor: src/pages/EvaluationsPage.tsx:85-93 `const results = ev.results as Record<string, unknown> | null; const cases = (results?.cases as Array<{...passed: boolean...}>) ?? undefined;` e :153 `{cases && cases.length > 0 && (` — num array `.cases` é undefined, logo o bloco 'Ver N test cases' nunca aparece, para nenhum run. A tela lê mesmo da coluna: src/services/evaluationsService.ts:31-33 `.from('evaluation_runs').select('*', { count: 'exact' })`. Grep por 'results.cases'/'results?.cases' em docs/ e ESTADO-ATUAL.md: zero — não está documentado.

### validate-access devolve 403 no caso bloqueado e o motivo nunca chega à UI

`supabase/functions/validate-access/index.ts:149`

**Defeito.** Os caminhos `ip_not_whitelisted` e `country_not_allowed` respondem com status 403 carregando `{allowed:false, reason}`. O `supabase-js` lança `FunctionsHttpError` para qualquer não-2xx e devolve `data: null` sem ler o corpo, então o ramo `!r.allowed` do painel é inalcançável.

**O que acontece.** Usuário fora da whitelist clica em 'Diagnosticar meu acesso': em vez de 'Bloqueado: ip_not_whitelisted', aparece 'Falha no diagnóstico — Edge Function returned a non-2xx status code'. O diagnóstico funcionou e o motivo foi descartado no caminho.

**Evidência.** validate-access/index.ts:149-152 `JSON.stringify({ allowed: false, reason: 'ip_not_whitelisted', ip, country }), { status: 403, ...}` (e :176-179 para o país); src/services/accessControlService.ts:130-135 `const { data, error } = await supabaseExternal.functions.invoke("validate-access", ...); if (error) throw error;`; ramo morto em src/components/security/AccessControlPanel.tsx:114-117 `const r = await validateAccess(workspaceId); toast[r.allowed ? "success" : "warning"](... `Bloqueado: ${r.reason}`)`; comportamento do cliente em node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:273-274 `if (!response.ok) { throw new types_1.FunctionsHttpError(response); }` e :304 `data: null`.

**Correção.** Responder 200 com `{allowed:false, reason}` (o 403 é o veredito do diagnóstico, não falha da chamada), ou ler o corpo do `FunctionsHttpError` no service antes de relançar.

**Refutador.** CONFIRMADO, conferido nos dois lados. validate-access/index.ts:149-152 `JSON.stringify({ allowed: false, reason: 'ip_not_whitelisted', ip, country }), { status: 403, ... }` (e :176-179 idem para 'country_not_allowed'); o único caminho com `allowed:false` é esse 403 (os 200 em :122-125 e :183-185 são sempre `allowed: true`). Chamador: src/services/accessControlService.ts:130-134 `const { data, error } = await supabaseExternal.functions.invoke("validate-access", { body: { workspace_id: workspaceId } }); if (error) throw error;`. Cliente: node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:273-274 `if (!response.ok) { throw new FunctionsHttpError(response); }` e :303-305 `return { data: null, error, ... }` — o corpo nunca é lido. Logo o ramo de src/components/security/AccessControlPanel.tsx:114-118 (`toast[r.allowed ? "success" : "warning"]`, `Bloqueado: ${r.reason}`) é inalcançável e o clique cai no catch :119-122 'Falha no diagnóstico'. Não achei isto em docs/ nem em ESTADO-ATUAL.md (grep 'validate-access' só traz a etapa 014 do docs/qa/04-PLANO.md:1102-1150, que trata de identidade/service_role, não do status do veredito).

### voice-session: workspace resolvido por owner_id; membro nao-dono grava workspace_id NULL e a policy de INSERT recusa

`supabase/functions/voice-session/index.ts:49`

**Defeito.** A edge resolve o workspace so por `workspaces.owner_id = user.id`, nao por filiacao. Quem e membro mas nao dono recebe `ws = null`, o insert vai com `workspace_id: null`, e a policy `voice_sessions_member_insert` exige `workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))` — NULL nao satisfaz IN. O insert e recusado, `error` e verdade, `throw error` cai no catch e vira 500. O helper canonico do repo (`authenticateRequest`) resolve por `workspace_members`, nao por `owner_id`.

**O que acontece.** Um colaborador convidado para o workspace (role editor/viewer/admin que nao seja o owner) clica em iniciar sessao de voz e recebe 500 'Internal server error'. Para o dono do workspace funciona, entao o defeito passa despercebido em teste feito com a conta dona.

**Evidência.** supabase/functions/voice-session/index.ts:49-62 `const { data: ws } = await supabase.from('workspaces').select('id').eq('owner_id', user.id)...; .insert({ user_id: user.id, workspace_id: ws?.id || null, ... })` e :65 `if (error) throw error;` ; policy medida em producao (somente leitura) `voice_sessions_member_insert` WITH CHECK `((workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` ; `get_user_workspace_ids` devolve `workspace_members` UNION `workspaces.owner_id`, ou seja cobre o membro — quem nao cobre e a consulta da edge ; contraste em supabase/functions/_shared/auth.ts:120 `supabase.from('workspace_members').select('workspace_id').eq('user_id', user.id)`

**Correção.** Usar `authenticateRequest(req, { requireWorkspace: true })` e `auth.workspaceId`, como memory-manager/index.ts:43-45 ja faz.

**Refutador.** Codigo confere (voice-session/index.ts:48-66: `.eq('owner_id', user.id).maybeSingle()`, `workspace_id: ws?.id || null`, `if (error) throw error` -> catch :99-105 -> 500). Policy medida em producao (somente leitura): voice_sessions_member_insert WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(...)))` — `NULL IN (...)` nunca e verdadeiro, logo o insert e recusado. get_user_workspace_ids (pg_get_functiondef) de fato faz workspace_members UNION workspaces.owner_id, entao quem nao cobre o membro e mesmo a consulta da edge. REBAIXADO de alto para medio porque o cenario nao existe hoje: `select count(*) from workspace_members m join workspaces w on w.id=m.workspace_id where w.owner_id <> m.user_id` devolveu 0 (12 workspaces, 12 membros, todos donos) — nenhum usuario afetado agora; o fluxo de convite existe (teamsService.ts:95-140, RPCs invite/accept), entao o defeito dispara no primeiro convidado. Nao esta documentado (docs/auditoria-estado-2026-08/03-edge-functions.md:148 so cita as acoes append/get inexistentes).

### Erro de provedor do WhatsApp vira 502 e o front perde a mensagem — e reporta provider 'meta' sempre

`supabase/functions/whatsapp-outbound/index.ts:367`

**Defeito.** A edge devolve o corpo completo (`{ok:false, provider, message_id, raw_response, error}`) com status 502 quando o provedor recusa. O `supabase-js` embrulha qualquer não-2xx em `FunctionsHttpError` e não entrega o corpo em `data`; o service lança e o catch monta um resultado fabricado com `provider: 'meta'` fixo.

**O que acontece.** O workspace usa Evolution ou Z-API e o provedor recusa o envio (número inválido, instância desconectada). A UI mostra 'Edge Function returned a non-2xx status code' e diz que o provedor foi `meta`, que pode nem estar configurado — o operador não descobre qual provedor falhou nem por quê, embora a edge tenha mandado exatamente isso no corpo.

**Evidência.** supabase/functions/whatsapp-outbound/index.ts:367 `return jsonResponse(req, result, result.ok ? 200 : 502);`. Outro lado: src/services/whatsappOutboundService.ts:46-51 `const { data, error } = await supabaseExternal.functions.invoke('whatsapp-outbound', { body: input }); if (error) throw error;` e :85-87 `return { ok: false, provider: 'meta', message_id: null, error: msg };`. Que o corpo some em não-2xx é fato já registrado no próprio repo: src/services/openclawDeployService.ts:70 e src/services/skillReclassificationService.ts:140 ('status HTTP que o supabase-js esconde dentro de FunctionsHttpError'). Versão: package.json:89 `"@supabase/supabase-js": "2.120.1"`.

**Correção.** Devolver 200 com `ok:false` (a recusa do provedor é resultado de negócio, não falha de gateway) ou ler `error.context.json()` no service, como os outros dois services já fazem.

**Refutador.** CONFIRMADO EM PARTE. whatsapp-outbound/index.ts:367 `return jsonResponse(req, result, result.ok ? 200 : 502);` confere; whatsappOutboundService.ts:46-52 `const { data, error } = await supabaseExternal.functions.invoke(...); if (error) throw error;` e :88 `return { ok: false, provider: 'meta', message_id: null, error: msg };` conferem (@supabase/supabase-js 2.120.1 em package.json:89; o próprio repo registra o embrulho em openclawDeployService.ts:70 e skillReclassificationService.ts:140). O corpo com `provider`, `raw_response` e `error` some mesmo, e a UI mostra texto genérico: WhatsAppSendDialog.tsx:38 `toast.error(\`Erro: ${result.error ?? 'Falha ao enviar'}\`)`. DERRUBO a segunda metade do título: nenhuma tela exibe `provider` — o WhatsAppSendDialog só lê `result.error`, e o atributo de span `whatsapp.provider` (service :77) nem é alcançado no caminho de catch. O 'meta' fabricado não chega ao operador; o defeito observável é só a perda do motivo real. Não consta em docs/ nem no ESTADO-ATUAL.md.

### Provedor 'evolution' nunca consegue rotear: to_phone sempre null e a resolucao de workspace depende dele

`supabase/functions/whatsapp-webhook/index.ts:253`

**Defeito.** `normalizeEvent` para o provedor evolution devolve `to_phone: null` fixo, e `resolveWorkspace` retorna null quando `toPhone` e falsy. Sem workspace o handler para em :531 e responde 200 `{ ok: true, message: 'Logged but no workspace matched' }` — o agente nunca e acionado. O provedor e detectado (:160) e normalizado, entao parece suportado.

**O que acontece.** Uma instancia Evolution API aponta o webhook para esta edge com o bearer correto: toda mensagem recebida vira linha com routing_status 'no_route' e HTTP 200; o cliente final nunca recebe resposta e nada indica erro ao dono.

**Evidência.** whatsapp-webhook/index.ts:249-256 (case 'evolution') `return { event_type: 'message.text', message_id: ..., from_phone: ..., to_phone: null, ... };`; :339-340 `): Promise<string | null> { if (!toPhone) return null;`; :531-541 `if (!workspaceId) { audit.routing_status = 'no_route'; ... return new Response(JSON.stringify({ ok: true, message: 'Logged but no workspace matched', trace_id: traceId }), ...)`. Contexto de producao: as 2319 linhas de `whatsapp_webhook_events` sao todas provider='unknown'/routing_status='invalid_signature' — nenhum evento foi roteado ate hoje.

**Correção.** Extrair o numero conectado do payload evolution (`data.key.remoteJid` do lado da instancia / `instance`) ou resolver o workspace por `openclaw_whatsapp_instances.instance_name` quando `to_phone` for null.

**Refutador.** Linhas conferidas: index.ts:249-256 (case 'evolution') devolve `to_phone: null` fixo; resolveWorkspace :336-340 `if (!toPhone) return null;`; :531-541 responde 200 `{ ok: true, message: 'Logged but no workspace matched' }` com routing_status 'no_route'. A deteccao do provedor existe (:160 `if ('event' in obj && 'instance' in obj) return 'evolution'`) e a assinatura por bearer tambem (:320-328), entao o provedor de fato parece suportado e nunca roteia. Banco: as 2.319 linhas de whatsapp_webhook_events sao todas provider='unknown' / routing_status='invalid_signature' (group by conferido), ou seja nenhum evento real chegou. Ressalva que o achado nao diz: hoje nenhum provedor roteia, porque resolveWorkspace compara o numero com o valor devolvido por workspace_secret_value, que sai em hexadecimal (item X01 em docs/auditoria-2026-12-14/detalhe/L804.md:181) e workspace_secrets=0 — o to_phone nulo do evolution e uma causa adicional, nao a unica.

### whatsapp-webhook grava varias linhas de auditoria para o mesmo evento, com routing_status contraditorio

`supabase/functions/whatsapp-webhook/index.ts:570`

**Defeito.** `writeAudit` sempre faz INSERT (nunca UPDATE). No caminho de entrega ela e chamada em :570 com `routing_status: 'routed'` e, se a entrega falhar depois, chamada de novo em :599, :640, :651 ou :701 com 'failed' — o mesmo `trace_id` vira duas linhas. Sem indice unico, as duas persistem.

**O que acontece.** Uma falha na chamada ao agente gera duas linhas em `whatsapp_webhook_events` para uma unica mensagem: qualquer contagem por status (tela de eventos, metrica de entrega) soma o mesmo evento como entregue E como falho.

**Evidência.** whatsapp-webhook/index.ts:397-398 `async function writeAudit(client: SupabaseClient, row: AuditRow): Promise<void> { const { error } = await client.from('whatsapp_webhook_events').insert(row);`; :568-570 `audit.routed_agent_id = agentId; audit.routing_status = 'routed'; await writeAudit(client, audit);`; depois :638-640 `audit.routing_status = 'failed'; audit.routing_error = \`agent_chat_failed: ...\`; await writeAudit(client, audit);` (mesmo objeto `audit`, mesmo `trace_id`).

**Correção.** Guardar o `id` devolvido pelo primeiro INSERT e trocar as chamadas seguintes por `update(...).eq('id', ...)`.

**Refutador.** Confirmei no arquivo: writeAudit (index.ts:397-407) so faz insert, nunca update, e o mesmo objeto `audit` (mesmo trace_id) e gravado em :568-570 com routing_status 'routed' e de novo em :596-599, :638-640, :649-651 ou :699-701 com 'failed'. Sem UNIQUE na tabela (pg_indexes: so pkey e os dois indices de FK) as duas linhas persistem. O efeito que o achado afirma e real e eu conferi o outro lado: src/components/deployments/WhatsAppInboxPanel.tsx:115-131 conta por routing_status em tres consultas independentes (routed / pending / failed+invalid_signature), entao o mesmo evento soma nos dois contadores. Vale somar ao achado que hoje isso e certo, nao eventual: a chamada ao openclaw-proxy com chave de servico sempre falha (openclaw-proxy/index.ts:67 -> _shared/auth.ts:98-111), logo todo evento roteado gera o par 'routed' + 'failed'.

## P3 — baixo

### slack-alert-dispatcher: severity 'error' ausente do SEVERITY_RANK anula o filtro min_severity

`(sem arquivo)`

**Defeito.** None

**O que acontece.** None

**Evidência.** None

**Refutador.** O fato de código confere, mas nas linhas certas (as citadas, 309 e 408-416, não existem num arquivo de 215 linhas): SEVERITY_RANK sem 'error' em index.ts:45, guard em :144 e :147-152 (`if (alertRank < routeMin)`, com undefined < n = false); e o v1 do contrato realmente aceita 'error' nos dois objetos — contracts.ts:1760 e :1772 — enquanto o comentário da edge (:43-44) afirma que o enum antigo foi alinhado. Gravidade para 'baixo': public.slack_channel_routes tem 0 linhas (medido), então o laço de rotas nem roda hoje, e a emissão de um alerta 'error' exige chamada autenticada da porta B (JWT + filiação no workspace do alerta, :80-116), não o gatilho — a tabela security_alerts recusa 'error' no CHECK.

### Os 57 contratos v2 de contracts.ts são inalcançáveis: toda edge usa defaultVersion 'v1' e nenhum chamador do front manda x-api-version

`supabase/functions/_shared/contracts.ts:2096`

**Defeito.** Cada endurecimento documentado na v2 (strict, uuid, http/https, exigência de conteúdo, tetos de tamanho) só entra em vigor se o chamador mandar o header x-api-version: v2. Os 57 handlers passam `{ defaultVersion: 'v1' }` e não há uma única ocorrência de x-api-version em src/. Resultado: metade do arquivo é código morto e as falhas que a v2 descreve continuam vivas em produção — o próprio comentário da WhatsAppOutbound admite uma delas.

**O que acontece.** Chamar whatsapp-outbound com `{ to: '+5511999999999' }` e mais nada: a v1 aceita (text é optional) e o provedor é chamado com `message: ''` — o contato recebe uma mensagem vazia. Mesmo padrão em browser-agent-run, cuja v1 aceita qualquer esquema de URL em start_url (`z.string().url()` aceita file:/javascript:) enquanto só a v2 restringe a http/https.

**Evidência.** supabase/functions/_shared/contracts.ts:2096-2097 → 'v2 é a versão estrita (`.strict()` + exige conteúdo: hoje um corpo só com `to` é aceito e o contato recebe mensagem vazia)'; :2112 → `text: z.string().max(8000).optional()` na v1. Outro lado: supabase/functions/whatsapp-outbound/index.ts:309 → `{ defaultVersion: 'v1' }` e :225 → `let body: Record<string, unknown> = { phone: input.to, message: input.text ?? '' }`. `grep -rn 'defaultVersion' supabase/functions/*/index.ts` → 57 ocorrências, todas 'v1'; `grep -rln 'x-api-version' src/ | wc -l` → 0. Para a URL: contracts.ts:705-726 (v1 `start_url: z.string().url()`, v2 com o refine de http/https) + supabase/functions/browser-agent-run/index.ts:239 `{ defaultVersion: 'v1' }`.

**Correção.** Decidir por endpoint: promover a v2 a defaultVersion (e ajustar os chamadores) ou trazer para a v1 as checagens que não quebram chamador algum (conteúdo obrigatório no whatsapp-outbound, esquema http/https no browser-agent-run). Manter as duas versões sem nenhum chamador na v2 é fingir endurecimento.

**Refutador.** Medi de novo e corrijo três coisas. (a) Contagem errada: `grep -rho "defaultVersion: '[a-z0-9]*'" supabase/functions/*/index.ts | sort | uniq -c` devolve 56, não 57, todas 'v1' (56 arquivos). (b) 'toda edge' é falso: openclaw-webhook/index.ts:119 não usa parseBody e faz `req.headers.get('x-api-version') ?? 'v2'` — o padrão dela é v2. (c) O enquadramento 'código morto / fingir endurecimento' confunde não-implementado-de-propósito com defeito: o v1 como padrão é janela de depreciação declarada no código (openclaw-webhook/index.ts:34-35). Confirmado o que tem efeito observável: _shared/validation.ts:95 `const version = req.headers.get('x-api-version') || options.defaultVersion || 'v1'`; `grep -rn x-api-version src/ | wc -l` = 0; e em whatsapp-outbound nenhum guarda de conteúdo entre o parseBody (:306-310) e o envio — sendViaZapi em :225 monta `{ phone: input.to, message: input.text ?? '' }`, com `text` optional na v1 (contracts.ts:2112). O único defeito que sobra é esse (mensagem vazia), e o próprio contracts.ts:2096-2097 já o admite por escrito; browser-agent-run tem o mesmo padrão (contracts.ts:706-726, index.ts:236-240). Daí a gravidade corrigida para baixo e o escopo reduzido.

### a2a-server lê `final_answer` de uma resposta que traz `answer`: tarefa roteada a agente volta como dump de JSON

`supabase/functions/a2a-server/index.ts:153`

**Defeito.** `processTask` chama `smolagent-runtime` com `action:'run'` e lê `result.final_answer || result.result`. A edge chamada não devolve nenhum desses nomes — devolve `answer`. Os dois caem em undefined e o fallback `JSON.stringify(result)` manda o objeto inteiro (resposta + todos os `steps` com observações truncadas) como texto do artifact.

**O que acontece.** Um agente externo faz discovery no Agent Card (onde cada skill.id é o uuid de um agente) e manda POST /tasks/send com `skill_id`. Em vez do texto da resposta ele recebe `artifacts[0].parts[0].text` com o JSON cru do runtime — milhares de caracteres de passos internos, inclusive conteúdo de observações de ferramentas. Hoje nenhum chamador do front passa skill_id/agent_id (A2APanel e SwarmOrchestrationPage mandam só `message`), então o defeito atinge o caminho que é a razão de ser do protocolo.

**Evidência.** supabase/functions/a2a-server/index.ts:152-157 `(result as Record<string, unknown>).final_answer || (result as Record<string, unknown>).result || JSON.stringify(result)`. Outro lado: supabase/functions/smolagent-runtime/index.ts:843-853 `return jsonResponse({ answer: result.answer, steps: result.steps, total_steps: ... })`. Skills do card = uuid de agente: a2a-server/index.ts:118-123.

**Correção.** Ler `result.answer` (com `final_answer`/`result` como fallback para compatibilidade) em a2a-server/index.ts:153.

**Refutador.** CONTRATO CONFIRMADO, ALCANCE DERRUBADO. a2a-server/index.ts:152-156 lê `final_answer || result || JSON.stringify(result)` e smolagent-runtime/index.ts:840-850 devolve `{ answer, steps, total_steps, total_tokens, total_cost_usd, latency_ms, model, ... }` — nenhum dos dois nomes existe, o fallback é o JSON inteiro. Mas o ramo depende de `task.agentId` (:144), alimentado por `skill_id`/`agent_id` do corpo (:284), e NÃO há chamador: `grep -rn "invokeA2AServer|skill_id" src/ --include=*.ts --include=*.tsx` devolve só A2APanel.tsx:57, que manda `{ message: { parts: [...] } }` sem skill_id/agent_id (cai no caminho HuggingFace de :165-204); `grep -rn "a2a-server" src/` devolve apenas A2APanel.tsx:36/71 e llmGatewayService.ts:165. O POST ainda exige usuário autenticado (:260-261), então hoje nenhum fluxo do produto passa por :152. Rebaixo de medio para baixo: defeito latente, zero ocorrência observável. (A citação 'SwarmOrchestrationPage manda só message' não confere — esse arquivo não chama a2a-server.)

### agent-invoke compara o agent_id da chave (uuid) com o `agente` do corpo, que pode ser nome — 403 para entrada documentada

`supabase/functions/agent-invoke/index.ts:181`

**Defeito.** O contrato da porta aceita `agente` como uuid OU nome (o próprio handler trata os dois casos em :192-201), mas o recorte da chave é verificado com comparação literal `claims.agentId !== agenteRef`, sem resolver o nome para id antes.

**O que acontece.** Quando existir uma `api_keys` presa a um agente, o sistema que chamar a porta pelo nome do agente — forma documentada no cabeçalho e no tipo público (`src/lib/agentInvoke.ts:22 'id (uuid) ou nome do agente'`) — recebe `403 agente_fora_do_escopo_da_chave` mesmo pedindo exatamente o agente da chave. Medido em produção: `api_keys` tem 0 linhas hoje, então o defeito é latente e aparece na primeira chave com agent_id.

**Evidência.** supabase/functions/agent-invoke/index.ts:181-183 `if (claims.valid && claims.agentId && claims.agentId !== agenteRef) { return fail(req, 403, 'agente_fora_do_escopo_da_chave'); }` — executado ANTES da resolução do agente em :192-201 (`const ehUuid = /^[0-9a-f]{8}-.../.test(agenteRef)` ... `.eq('name', agenteRef)`). Contrato: index.ts:10 `"agente": "<id-uuid | nome-do-agente>"` e src/lib/agentInvoke.ts:22. Banco (produção, só leitura): `select count(*) total, count(agent_id) from public.api_keys` → 0 / 0.

**Correção.** Mover a checagem de escopo para depois de carregar o agente e comparar `claims.agentId !== agent.id`.

**Refutador.** agent-invoke/index.ts:181-183 `if (claims.valid && claims.agentId && claims.agentId !== agenteRef) { return fail(req, 403, 'agente_fora_do_escopo_da_chave'); }` roda antes da resolução, que só acontece em :192-201 (`const ehUuid = /^[0-9a-f]{8}-.../.test(agenteRef)` e então `.eq('id', agenteRef)` ou `.eq('name', agenteRef)`) — ou seja, o próprio handler aceita nome, mas o recorte da chave compara literal com o uuid. Contrato confere em index.ts:10 `"agente": "<id-uuid | nome-do-agente>"`. Latente, como o achado diz: medi em produção `select count(*) total, count(agent_id) from public.api_keys` → 0 / 0. Mantive baixo: a checagem continua alcançável quando a chave vier junto do JWT (:99-110 resolve as duas origens na mesma requisição), então o 403 indevido aparece na primeira api_keys com agent_id.

### audio-transcribe busca qualquer URL que o cliente mandar, sem allowlist nem limite antes de baixar

`supabase/functions/audio-transcribe/index.ts:51`

**Defeito.** `audio_url` só é validada como URL pelo zod (`z.string().url()`), e a edge faz `fetch(audio_url)` direto, sem restrição de host/esquema e sem conferir `Content-Length` ou `Content-Type`. O teto de 25MB (:58) só é aplicado DEPOIS de o corpo inteiro ser carregado em memória com `arrayBuffer()`. O status do upstream é repassado ao cliente (:52), o que torna a função um sonda de alcance de rede do runtime.

**O que acontece.** Qualquer usuário autenticado digita uma URL interna no AI Studio (a tela aceita URL livre) e usa a edge como ponte: o `return errorResponse(req, `Failed to fetch audio: ${resp.status}`, 400)` distingue host que responde de host que não responde. Com uma URL que devolve um arquivo grande, o runtime bufferiza tudo antes do teto de 25MB e a invocação morre por memória, sem mensagem útil.

**Evidência.** supabase/functions/audio-transcribe/index.ts:18 `audio_url: z.string().url().optional(),`; :50-53 `} else if (audio_url) { const resp = await fetch(audio_url); if (!resp.ok) return errorResponse(req, `Failed to fetch audio: ${resp.status}`, 400); audioBytes = new Uint8Array(await resp.arrayBuffer()); }`; o teto só em :58 `if (audioBytes.length > 25 * 1024 * 1024)`. CHAMADOR que expõe a entrada livre: src/pages/AIStudioPage.tsx:86 e :122 (`audio_url` vem de um `<Input>` digitado, :103-107).

**Correção.** Exigir `https:` e host no conjunto esperado (p.ex. o próprio storage do projeto), recusar IP literal/privado, e checar `Content-Length`/`Content-Type` antes de ler o corpo — ou aceitar só `audio_base64`/caminho do bucket, como o restante do fluxo de conhecimento já faz.

**Refutador.** A parte verificável do título confere: index.ts:18 `audio_url: z.string().url().optional()` (sem restrição de host/esquema) e :50-53 `const resp = await fetch(audio_url); ... audioBytes = new Uint8Array(await resp.arrayBuffer());`, com o teto de 25MB só em :58, depois do corpo inteiro em memória; não existe guarda de SSRF compartilhada em _shared (grep por ssrf/isPrivateIp/169.254/validateUrl só acha um comentário em scheduleTarget.ts:12). MAS derrubei o mecanismo central do cenário: em produção o status do upstream NÃO chega ao cliente — cors.ts:283-289 `if (status >= 500 || (ehProjetoDeProducao() && status >= 400)) return jsonResponse(req, erroGenerico(status), status)`, e :87-95 define produção pelo `SUPABASE_URL` do projeto; todo 4xx vira `{"error":"Erro na requisicao","code":"INTERNAL_ERROR"}`, igual para host que responde e host que não responde, então não há sonda de alcance de rede pela mensagem. A morte por memória não foi medida por ninguém. Sobra uma requisição de saída irrestrita feita por usuário já autenticado: baixo, não medio. Classe irmã já registrada em docs/auditoria-2026-12-14/detalhe/E04.md:116 (IA-5), mas para a edge de imagem, não para esta.

### queryEntity manda `limit` que a edge ignora: a tela pede 20 e recebe 25

`supabase/functions/datahub-query/index.ts:582`

**Defeito.** A ação query_entity só conhece `page`/`page_size`; `limit` não existe no contrato nem no handler (o schema é .passthrough(), então o campo passa calado). O serviço do front envia `limit` e depende dele.

**O que acontece.** Qualquer consumidor de datahubService.queryEntity pede 20 registros e recebe os 25 do default de page_size — a lista renderiza mais itens do que a tela pediu, sem erro visível.

**Evidência.** supabase/functions/datahub-query/index.ts:579-589 desestrutura `page = 0, page_size = 25` e :756-758 `const from = page * page_size; query = query.range(from, from + page_size - 1);` — nenhuma leitura de `limit`. Outro lado: src/services/datahubService.ts:65-83 `queryEntity(entityType, filters?, limit = 20)` ... `body: JSON.stringify({ action: 'query_entity', entity: entityType, filters, limit })`.

**Correção.** Mandar `page_size: limit` no serviço (ou aceitar `limit` como alias de page_size na edge).

**Refutador.** O defeito existe: index.ts:579-589 desestrutura só `page`/`page_size` (default 25) e :757-758 pagina com `range(from, from + page_size - 1)` — `limit` nunca é lido, e o schema v1 é `.passthrough()` (contracts.ts:947), então o campo passa calado. O front manda mesmo: src/services/datahubService.ts:65-83 (`queryEntity(entityType, filters?, limit = 20)` … `body: JSON.stringify({ action: 'query_entity', entity, filters, limit })`). Corrijo o efeito, que no achado está invertido para o chamador real: src/components/datahub/DataHubExplorerTab.tsx:91 chama `queryEntity(entityKey, undefined, 200)` e recebe 25 — pede 200 e vem MENOS, a lista fica truncada em 1/8; só em src/services/autoFactsService.ts:77 (`queryEntity(entity)`, limit 20) é que vêm 5 a mais.

### geo-code: health responde ok:true antes de checar se ha provedor configurado

`supabase/functions/geo-code/index.ts:111`

**Defeito.** O `action: 'health'` retorna `{ ok: true }` na linha 112, antes da leitura de MAPBOX_ACCESS_TOKEN/GOOGLE_MAPS_API_KEY (115-122). O front documenta e usa esse health exatamente como prova de que ha provedor ('health responde so { ok: true } — serve para saber se ha provedor configurado').

**O que acontece.** Sem nenhuma chave de mapa nos secrets, `isGeoCodeAvailable()` devolve true, a tela habilita a geocodificacao, o usuario digita um endereco e so entao recebe 500 'Nenhum provedor de mapas configurado'. O health existe justamente para evitar isso e nunca negativa.

**Evidência.** EDGE supabase/functions/geo-code/index.ts:111-113 `if (action === 'health') { return new Response(JSON.stringify({ ok: true }), { status: 200, headers: jsonHeaders }); }` seguido de :115-122 `const mapboxToken = Deno.env.get('MAPBOX_ACCESS_TOKEN') ?? ''; const googleKey = ...; if (!mapboxToken && !googleKey) { ... 'no maps provider configured' ... }`. FRONT src/services/geoCodeService.ts:64-69 `/** health responde so { ok: true } — serve para saber se ha provedor configurado. */ export async function isGeoCodeAvailable() { ... return (data as { ok?: boolean } | null)?.ok === true; }`.

**Correção.** Mover a checagem das chaves para antes do bloco de health e devolver `{ ok: false, reason: 'no maps provider configured' }` quando nenhuma existir.

**Refutador.** O fato está onde o achado diz: supabase/functions/geo-code/index.ts:111-113 devolve `{ ok: true }` antes da leitura das chaves em :115-122, e src/services/geoCodeService.ts:66-71 documenta o health como prova de provedor. Mas o cenário está inflado: a tela não habilita nada com base nisso — o único consumidor é src/pages/GovernancePage.tsx:249-254, e o resultado só aparece em :578-582 como o badge 'provedor de mapas indisponível' quando `data === false`; o input e o botão (:585-600) não são bloqueados por ele. O efeito real é o badge de aviso nunca aparecer, não um fluxo habilitado indevidamente. Também registro que geo-code/index.ts não está no lote L14 (o lote traz geo-code/geo.ts).

### Custo em centavos inventado nas edges (0.0002/0.0003 por token) em vez da tabela única de `ai-provider`

`supabase/functions/graph-execute/index.ts:77`

**Defeito.** `ai-provider.ts` é declarado a ÚNICA tabela de preço das edges (`aiCostUsd`, `deepseek-flash` = 0.15/0.60 USD por 1M tokens), mas graph-execute calcula `Math.ceil(tokens * 0.0002)` centavos (= USD 2,00 por 1M) e voice-synthesize `Math.ceil(tokens * 0.0003)` (= USD 3,00 por 1M, com comentário dizendo '$0.30/1M'). O `Math.ceil` ainda cobra 1 centavo mínimo por nó.

**O que acontece.** A página de execuções de grafo soma `total_cost_cents` e mostra o total em dólar: o valor exibido ao dono é ~3x a 20x o custo real da chamada (todas vão para o DeepSeek, cf. `aiModel()`), e `voice_sessions.cost_cents` acumula o mesmo erro. Decisão de custo tomada em cima de número que não vem de nenhuma fonte de preço.

**Evidência.** supabase/functions/graph-execute/index.ts:76-77 `const tokens = data.usage?.total_tokens ?? 0; return { text, latency: Date.now() - start, cost_cents: Math.ceil(tokens * 0.0002) };` e :314-319 devolve `total_cost_cents`; supabase/functions/voice-synthesize/index.ts:136-137 `const tokens = json?.usage?.total_tokens || 0; const costCents = Math.ceil(tokens * 0.0003); // ~$0.30/1M tokens flash` gravado em :156; fonte única ignorada: supabase/functions/_shared/ai-provider.ts:46-60 ('ÚNICA tabela de preço das edge functions') e :113-122 `aiCostUsd`; outro lado: src/pages/GraphExecutionsPage.tsx:60 `rows.reduce((s, r) => s + (r.total_cost_cents ?? 0), 0) / 100` e src/pages/AgentOrchestrationPage.tsx:371 `{(t.cost_cents / 100).toFixed(4)}¢` (divide centavos por 100 e ainda rotula como centavo).

**Correção.** Usar `aiCostUsd(MODELO, prompt_tokens, completion_tokens)` e gravar o custo em USD (ou converter uma única vez), em vez de constantes locais por arquivo.

**Refutador.** Conferi as quatro pontas: graph-execute/index.ts:76-77 `Math.ceil(tokens * 0.0002)`; voice-synthesize/index.ts:136-137 `Math.ceil(tokens * 0.0003) // ~$0.30/1M tokens flash` gravado em :152-159; _shared/ai-provider.ts:46-58 declara-se 'ÚNICA tabela de preço das edge functions' em USD por 1M com `'deepseek-flash': [0.15, 0.6]`, e :42-44 `aiModel()` manda tudo para AI_CHAT_MODEL='deepseek-flash' (:22) — ou seja, 0.0002 ¢/token = US$2,00/1M, 3x a 13x o preço real, e o comentário da voz erra a própria unidade em 10x. Front conferido: GraphExecutionsPage.tsx:60 (`/100`) e AgentOrchestrationPage.tsx:371. Rebaixo de medio para baixo: metade do achado já está documentada (docs/auditoria-front-2026-12/03-ULTIMAS-87-PAGINAS.md:794-802 cita exatamente graph-execute:77 e AgentOrchestrationPage:371, e :1812 registra o card de custo como latente) e não há dado para errar — graph_executions = 0 e voice_sessions = 0 em produção.

### Rate limit compartilhado por TODOS os usuários: o identificador cai na `apikey` anônima quando o user id não é passado

`supabase/functions/graph-execute/index.ts:99`

**Defeito.** `getRateLimitIdentifier(req)` sem `userId` usa `x-api-key`/`apikey` antes do IP. O supabase-js injeta `apikey: <chave anônima>` em toda invocação de edge function, igual para todo mundo, então `key:<16 primeiros caracteres>` é a MESMA chave de balde para o produto inteiro. Com `RATE_LIMITS.heavy` isso são 5 requisições por minuto para todos somados (por isolate).

**O que acontece.** Dois usuários de workspaces diferentes rodam grafos ao mesmo tempo: a partir da 6ª execução no minuto, todos recebem 429 — inclusive quem não executou nada. Mesmo efeito em `voice-synthesize` (síntese de voz para de responder durante uma conversa) e em `automation-pipeline`.

**Evidência.** supabase/functions/graph-execute/index.ts:99-101 `const identifier = getRateLimitIdentifier(req); const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);` (o `user.id` só é resolvido depois, em :115-117); supabase/functions/_shared/rate-limiter.ts:61-68 `const apiKey = req.headers.get('x-api-key') || req.headers.get('apikey'); if (apiKey) return \`key:${apiKey.substring(0, 16)}\`;`; outro lado — o SDK sempre manda a chave: @supabase/supabase-js@2.49.4 `dist/module/lib/fetch.js:38-39` `if (!headers.has('apikey')) { headers.set('apikey', supabaseKey) }`, usado pelo `FunctionsClient` via `customFetch: this.fetch` (`SupabaseClient.js:86-89`); mesmos pontos em supabase/functions/voice-synthesize/index.ts:28-29 e supabase/functions/automation-pipeline/index.ts:24-25. Comparar com quem faz certo: supabase/functions/lgpd-manager/index.ts:45 `getRateLimitIdentifier(req, user.id)`.

**Correção.** Autenticar antes de limitar (ou refazer a checagem depois) e passar `user.id`: `getRateLimitIdentifier(req, user.id)`, como em lgpd-manager e skill-harvester.

**Refutador.** Mecanismo confirmado por mim: graph-execute/index.ts:99-101 chama `getRateLimitIdentifier(req)` sem userId (o user só é resolvido em :112-117); _shared/rate-limiter.ts:63-69 prefere `x-api-key`/`apikey` ao IP; e o SDK injeta mesmo a chave — no supabase-js instalado (2.120.1) `dist/index.mjs:352` `if (!headers.has("apikey")) headers.set("apikey", supabaseKey)`, dentro do `fetchWithAuth` que vira `this.functionsFetch` (:790) e é passado ao FunctionsClient (:813-816). Correções ao achado: a evidência citada (2.49.4, `dist/module/lib/fetch.js:38-39`) não existe neste repo — a versão instalada é 2.120.1; e os mesmos pontos em voice-synthesize:28-29 e automation-pipeline:24-25 conferem. Rebaixo para baixo porque o efeito não é observável hoje (agent_graphs=0, graph_executions=0, voice_sessions=0, automation_rules=0) e o próprio módulo já declara que o contador é por isolate e não é teto (rate-limiter.ts:5-10).

### graph-execute deixa a execução presa em `running` quando o LLM falha; `error_message` nunca é gravado

`supabase/functions/graph-execute/index.ts:325`

**Defeito.** A linha de `graph_executions` é criada com `status: 'running'` antes do laço. Qualquer exceção dentro do laço (`callLLM` lança em `!res.ok`, inclusive após os 3 retries, e `chooseNextNode` também chama o LLM) cai no `catch`, que só devolve 500 — não atualiza `status` para `failed` nem escreve em `error_message`, coluna que existe na tabela e nunca é usada por esta edge.

**O que acontece.** O provedor devolve 500/402: o usuário recebe 'Internal server error' e a tela de execuções (`listExecutions`) mostra a execução como 'running' para sempre, com o custo parcial já debitado e sem nenhuma pista do motivo. Repetir a chamada cria outra linha presa.

**Evidência.** supabase/functions/graph-execute/index.ts:182-194 insert com `status: 'running'`; :70-73 `if (!res.ok) { const errText = await res.text(); throw new Error(\`LLM error ${res.status}: ${errText}\`); }`; :325-331 `catch (e) { console.error('graph-execute error:', e); return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500, ... }); }` — sem UPDATE; a coluna existe: `graph_executions.error_message text NULL` (information_schema de produção, 26/12/2026); outro lado: src/services/agentGraphService.ts:111-119 `listExecutions` lê a tabela direto e src/pages/GraphExecutionsPage.tsx:28 exibe o status.

**Correção.** No `catch`, atualizar a execução (`status:'failed'`, `error_message`, `ended_at`) antes de responder 500 — o `exec.id` já está em escopo.

**Refutador.** Linhas conferidas: insert com `status: 'running'` em :182-193; `callLLM` lança em :70-73; `catch` em :325-331 só devolve 500, sem UPDATE (o único UPDATE para 'completed' é :303-312). A coluna existe e nunca é usada por esta edge: `graph_executions.error_message text NULL` (information_schema, leitura agora) e o tipo do front já a espera (GraphExecutionsPage.tsx:29). A tela realmente destaca 'running' (:61 `rows.filter(r => r.status === 'running')`). Duas correções: (a) não há débito de carteira — graph-execute não chama `registrarConsumoLlm`, o 'custo parcial' só existe na própria linha (:280-287); (b) latente: `agent_graphs` = 0 e `graph_executions` = 0 em produção, então nenhuma execução presa existe hoje.

### kb-analyze-gaps chama o gateway sem workspace_id: o gasto cai em um workspace arbitrário do usuário

`supabase/functions/kb-analyze-gaps/index.ts:132`

**Defeito.** A edge autoriza a operação contra o workspace DA BASE (`baseWorkspaceId`, :48-62) mas no corpo enviado ao llm-gateway não manda `workspace_id`. Sem esse campo o gateway resolve o workspace com `workspace_members ... .limit(1).maybeSingle()` sem ORDER BY (:893-899) — para quem é membro de mais de um workspace, um qualquer. Orçamento, bloqueio por `check_budget` e registro de consumo das até 10 chamadas de LLM vão para o workspace errado.

**O que acontece.** Membro dos workspaces A e B analisa lacunas de uma base de B: o orçamento de A é consumido (ou barra a análise com 402) e o custo aparece no relatório de A. A própria edge reconhece a arbitrariedade do helper nos comentários :44-47.

**Evidência.** supabase/functions/kb-analyze-gaps/index.ts:132-145 `body: JSON.stringify({ model: 'google/gemini-2.5-flash-lite', messages: [...] })` — sem workspace_id; contra supabase/functions/llm-gateway/index.ts:893-899 `.from('workspace_members').select('workspace_id').eq('user_id', user.id).limit(1).maybeSingle()` e :1216 `checkBudget(supabase, workspaceId ?? undefined, agent_id)`. Contrato aceita o campo: _shared/contracts.ts:89 `workspace_id: z.string().uuid().optional()`.

**Correção.** Enviar `workspace_id: baseWorkspaceId` no corpo da chamada ao llm-gateway.

**Refutador.** Confirmado no código dos dois lados. kb-analyze-gaps/index.ts:132-145 monta o corpo com model+messages apenas, sem workspace_id, embora a autorização em :48-62 seja contra o workspace DA BASE (baseWorkspaceId). No gateway, sem workspace_id no corpo o else de :892-898 resolve com `.from('workspace_members').select('workspace_id').eq('user_id', user.id).limit(1).maybeSingle()` — sem ORDER BY — e esse valor alimenta checkBudget (:1216) e recordUsage. O contrato aceita o campo: _shared/contracts.ts:89 `workspace_id: z.string().uuid().optional()`. Rebaixo para baixo: em produção há 12 usuários, 12 workspaces e 12 linhas em workspace_members, isto é, ninguém é membro de dois workspaces hoje, então a divergência descrita não é observável agora (e, com workspace_budgets vazio, não há orçamento de A a consumir).

### Orçamento não enxerga chamada sem agent_id: check_budget faz JOIN em agents e o gateway grava o UUID zerado

`supabase/functions/llm-gateway/index.ts:424`

**Defeito.** Quando a requisição não traz `agent_id`, recordTrace grava `agent_id: '00000000-0000-0000-0000-000000000000'`. A RPC `check_budget` soma o gasto por `agent_traces t JOIN agents a ON a.id = t.agent_id WHERE a.workspace_id = p_workspace_id`: como não existe linha em `agents` com o UUID zerado, o custo dessas chamadas é invisível para o limite mensal/diário e o `hard_stop` nunca dispara por causa delas.

**O que acontece.** Chamadas sem agent_id (evaluations src/services/evaluationsService.ts:357,384; workflows src/services/workflowsService.ts:385; kb-analyze-gaps) gastam sem teto: o workspace pode estourar o `monthly_limit_usd` indefinidamente e `check_budget` continua respondendo allowed=true.

**Evidência.** EDGE supabase/functions/llm-gateway/index.ts:424 `agent_id: p.agentId || '00000000-0000-0000-0000-000000000000'` (mesma constante em :449, :551, :570). BANCO: `check_budget` → `SELECT COALESCE(SUM(t.cost_usd),0) ... FROM public.agent_traces t JOIN public.agents a ON a.id = t.agent_id WHERE a.workspace_id = p_workspace_id AND t.created_at >= date_trunc('month', now())`.

**Correção.** Somar por `agent_traces.workspace_id` (coluna existe e é preenchida) em vez de JOIN por agente, ou registrar o gasto sem agente numa linha que o orçamento alcance.

**Refutador.** Lógica confirmada. index.ts:424 `agent_id: p.agentId || '00000000-0000-0000-0000-000000000000'` (mesma constante em :449, :551, :570). pg_get_functiondef(check_budget): `FROM public.agent_traces t JOIN public.agents a ON a.id = t.agent_id WHERE a.workspace_id = p_workspace_id AND t.created_at >= date_trunc('month'|'day', now())`. Em produção não existe linha em agents com o UUID zerado (count=0, total de agents=1), então essas traces ficam de fato fora da soma. Rebaixo para baixo porque o efeito é latente: workspace_budgets tem 0 linhas, e check_budget retorna `{allowed:true, configured:false}` antes de somar qualquer coisa (bloco `IF NOT FOUND THEN RETURN ...`), ou seja hoje nenhum workspace tem orçamento para estourar; o defeito só aparece quando alguém configurar um. Nota: a assinatura real é check_budget(p_workspace_id uuid) — argumento único — embora o gateway chame checkBudget(supabase, workspaceId, agent_id) (:1216) e passe só p_workspace_id na RPC (:339).

### X-Budget-Warning é calculado e descartado: o aviso de 80% do orçamento nunca chega ao cliente

`supabase/functions/llm-gateway/index.ts:1222`

**Defeito.** `_budgetWarningHeader` é montado quando `check_budget` devolve `warning: true` (soft_threshold_pct, default 80%) e nunca é espalhado nos headers de nenhuma das respostas (nem a de streaming em :1472-1479 nem a final em :1797-1803). É a única ocorrência do nome no repositório.

**O que acontece.** Workspace passa de 80% do limite mensal: o RUNBOOK promete 'toast amber + header X-Budget-Warning', mas a resposta sai sem o header e o usuário só descobre o estouro quando leva 402.

**Evidência.** supabase/functions/llm-gateway/index.ts:1222-1224 `const _budgetWarningHeader: Record<string, string> = budget.warning ? { 'X-Budget-Warning': `${(budget.pct ?? 0).toFixed(0)}% used` } : {};` — `grep -rn 'Budget-Warning' src/ supabase/` só devolve essas duas linhas. Promessa documentada em docs/RUNBOOK.md:698 ('Soft warning ... header `X-Budget-Warning`'). `check_budget` devolve o campo: `'warning', v_warning` com `v_monthly_pct >= v_budget.soft_threshold_pct`.

**Correção.** Espalhar `..._budgetWarningHeader` nos headers das respostas de sucesso (streaming e não-streaming) e ler o header no front.

**Refutador.** Confirmado. index.ts:1222-1224 monta `_budgetWarningHeader` e `grep -rn 'Budget-Warning' src/ supabase/ docs/` devolve só duas ocorrências: index.ts:1223 e docs/RUNBOOK.md:698 ('Soft warning ... toast amber + header X-Budget-Warning'). Os headers da resposta de streaming (:1472-1479) e da final (:1795-1801) não espalham a variável. check_budget devolve o campo (`'warning', v_warning`, com `v_monthly_pct >= v_budget.soft_threshold_pct`). Duas ressalvas que mantenho: budget.warning só pode ser true se existir linha em workspace_budgets, e a tabela tem 0 linhas hoje; e o front também não lê header nenhum, então corrigir só a edge não produz o toast prometido.

### callAnthropic não checa `response.ok`: erro do provedor vira resposta vazia 'bem-sucedida' e o circuit breaker marca sucesso

`supabase/functions/llm-gateway/providers/anthropic.ts:28`

**Defeito.** `withRetry` devolve a `Response` como está (só re-tenta 408/425/429/5xx e, esgotadas as tentativas, devolve a última). O provider faz `response.json()` direto; num 400/401/403 o corpo é `{type:'error',...}`, então `content` cai no `|| ''`, `usage` fica zerada e `finish_reason` é fixado em `'stop'`. Nada lança, logo o chamador registra sucesso.

**O que acontece.** A `ANTHROPIC_API_KEY` expira (401) ou o modelo é recusado (400): o llm-gateway devolve 200 com `content: ''` ao agente, `breaker.recordSuccess()` fecha o circuito do provedor e a cadeia de fallback NÃO tenta o próximo provedor. O usuário vê resposta em branco e o log de erros do gateway fica vazio.

**Evidência.** supabase/functions/llm-gateway/providers/anthropic.ts:27-30 `}), { attempts: 3, baseMs: 300 }); const anthropicResult = await response.json(); return { content: anthropicResult.content?.[0]?.text || '', ...`; `withRetry` nunca lança por status: supabase/functions/_shared/retry.ts:77-85 `if (result instanceof Response && retryOn(undefined, result) && attempt < attempts - 1) {...} return result;` (contraste: `withRetryJson`, :105-108, é quem valida `res.ok`); outro lado: supabase/functions/llm-gateway/index.ts:783-793 `? await callAnthropic(params, opt.apiKey) ... breaker.recordSuccess(); ... return { result, ... }` — só o `catch` (:788) aciona o fallback.

**Correção.** Antes do `json()`: `if (!response.ok) throw new Error('http_' + response.status + ': ' + (await response.text()).slice(0,200))`, como faz `providers/huggingface.ts:72`.

**Refutador.** Conferi os três pontos: llm-gateway/providers/anthropic.ts:12-39 (withRetry → `await response.json()` sem checar `ok`, `content: ...?.text || ''`, `finish_reason: 'stop'` fixo); _shared/retry.ts:77-85 devolve a última Response sem lançar (contra withRetryJson :104-109, que valida `res.ok`); llm-gateway/index.ts:782-788 chama e segue direto para `breaker.recordSuccess()`, com fallback só no `catch` de :789. Rebaixo de alto para baixo: não há caminho vivo hoje — a opção 'anthropic' só entra na cadeia com chave BYO do workspace (index.ts:622-641, `providerKey` → RPC workspace_secret_value) e `workspace_secrets` tem 0 linhas em produção (medido agora); não existe fallback por env para esse provedor. O cenário 'a ANTHROPIC_API_KEY expira' não se aplica: a edge não lê essa env.

### O provedor 'lovable' nunca entra na cadeia de fallback: callLovable é código morto com host divergente

`supabase/functions/llm-gateway/providers/lovable.ts:17`

**Defeito.** `resolveFallbackChain` é o único lugar que monta `ProviderOption[]`, e nenhum dos seus seis `chain.push` usa `provider: 'lovable'` (o `providerMap` só tem huggingface/anthropic/openai/google, e os demais elos são openrouter/deepseek/hermes). Logo o ramo `opt.provider === 'lovable'` nunca é verdadeiro e `callLovable` jamais executa. Reforçando que está fora de uso: o ramo de streaming aponta para OUTRO host (`ai.gateway.lovable.dev`) do que este arquivo (`api.lovable.dev`).

**O que acontece.** A documentação do projeto trata LOVABLE_API_KEY como elo real da cadeia (docs/pendencias/int-001-keyvalue-para-encrypted.md:60: "cadeia de fallback so tem HF_API_TOKEN e LOVABLE_API_KEY"). Na prática, se a chave BYO e a DEEPSEEK_API_KEY falharem, não há elo Lovable nenhum: o gateway devolve "Todos os N provedores falharam". O dono acredita ter um fallback que não existe, e os dois hosts garantem que, se alguém religar o ramo, metade vai para um endereço errado.

**Evidência.** llm-gateway/index.ts:586-591 (única definição de ProviderOption) e :593-726 `resolveFallbackChain` — pushes em :636 (`provider: pm.provider` do providerMap de :623-628), :652 ('huggingface'), :662 ('openrouter'), :680 (providerMap), :694 ('deepseek'), :707 ('hermes'); nenhum 'lovable'. Único consumidor: :1227 `const chain = await resolveFallbackChain(...)`, usado em :1242 (stream) e :1502 (`callWithFallback`). Grep de confirmação: `grep -n "'lovable'" supabase/functions/llm-gateway/*.ts` devolve apenas index.ts:778 e index.ts:1251 (as duas comparações), nenhuma atribuição. Hosts: providers/lovable.ts:22 `https://api.lovable.dev/v1/chat/completions` vs llm-gateway/index.ts:1258 `https://ai.gateway.lovable.dev/v1/chat/completions` (e src/test/llm-gateway-providers.test.ts:615-616 afirma o segundo).

**Correção.** Decidir: ou incluir o elo ('lovable' com LOVABLE_API_KEY) em resolveFallbackChain e unificar o host, ou remover providers/lovable.ts, o export em providers.ts:7 e os dois ramos mortos em index.ts.

**Refutador.** Conferido. `grep -rn "'lovable'" supabase/functions/llm-gateway/` devolve só index.ts:778 e index.ts:1251 — as duas comparações, nenhuma atribuição. `resolveFallbackChain` (index.ts:593-726) é a única que monta ProviderOption e seus pushes são: :636 (providerMap de :623-628 = huggingface/anthropic/openai/google), :652 huggingface, :662 openrouter, :680 providerMap, :694 'deepseek', :707 'hermes'. Hosts divergentes confirmados: providers/lovable.ts:22 `https://api.lovable.dev/v1/chat/completions` contra index.ts:1258 `https://ai.gateway.lovable.dev/v1/chat/completions`. Derrubo a gravidade para baixo: por ser código que nada chama, não há efeito observável em runtime — o dano é documental (docs/pendencias/int-001-keyvalue-para-encrypted.md:60 ainda cita LOVABLE_API_KEY como elo da cadeia).

### memory_save descarta o campo source enviado pela tela e grava 'self_edit'

`supabase/functions/memory-tools/index.ts:102`

**Defeito.** `saveParams` e um `z.object` sem `.strict()`, entao `source` chega e e removido em silencio pelo zod; o insert grava `source: 'self_edit'` fixo. A tela tem um campo de origem que o usuario preenche.

**O que acontece.** O usuario digita a origem da memoria (ou deixa o default 'Manual') em /memory, salva, e a lista mostra a memoria com origem 'self_edit'. O que ele escreveu some sem aviso.

**Evidência.** EDGE supabase/functions/memory-tools/index.ts:29-33 `const saveParams = z.object({ content: ..., memory_type: ..., importance: ... })` (sem `source`, sem `.strict()`) e :102 `source: 'self_edit',`. FRONT src/services/memoryService.ts:30-35 `return invokeMemoryTool('memory_save', { content, memory_type: type, source });` chamado em src/pages/MemoryPage.tsx:64 `await addMemory(newContent.trim(), activeType, newSource.trim() || 'Manual');`.

**Correção.** Aceitar `source` em saveParams (com teto de tamanho) e grava-lo, ou remover o campo da tela.

**Refutador.** Conferido nos dois lados: saveParams não tem `source` nem `.strict()` (memory-tools/index.ts:29-33) e o insert fixa `source: 'self_edit'` (:103); a tela coleta a origem e a envia (src/pages/MemoryPage.tsx:64 → src/services/memoryService.ts:30-35) e exibe `entry.source` na lista (MemoryPage.tsx:176). Efeito visível só para dono de workspace, que é quem consegue inserir (ver achado do user_id).

### openclaw-webhook responde 200 ok mesmo quando a instância não é encontrada ou a gravação da mensagem falha

`supabase/functions/openclaw-webhook/index.ts:187`

**Defeito.** A busca da instância descarta o erro (só desestrutura `data`) e, se `instance` for null, nenhum dos três ramos de processamento roda — a função segue direto para o 200 final. Os inserts/updates de openclaw_whatsapp_messages e openclaw_whatsapp_instances também não têm checagem de erro. O produtor recebe `{ ok: true, event_id }` em todos esses casos e nunca reentrega.

**O que acontece.** O instance_name do evento não bate com nenhuma linha de openclaw_whatsapp_instances daquele workspace (renomeada, ainda não pareada, ou workspace_id não-uuid aceito pela v1 do contrato): a mensagem inbound é descartada, a edge responde 200 ok, o OpenClaw considera entregue e a mensagem do cliente some sem nenhum registro de erro.

**Evidência.** supabase/functions/openclaw-webhook/index.ts:187-192 → `const { data: instance } = await supabase.from('openclaw_whatsapp_instances').select('id, workspace_id').eq('workspace_id', workspace_id).eq('instance_name', instance_name ?? '').maybeSingle();` (erro não lido); :194-223 → todos os ramos são `if (type === ... && instance)`, sem else; :196 `await supabase.from('openclaw_whatsapp_messages').insert({...})` sem checar `error`; :232 → `return json(200, { ok: true, event_id })`.

**Correção.** Devolver 4xx/5xx (ou marcar a linha de webhook_events como 'failed' e responder 422) quando a instância não existe ou o insert devolve error, para o produtor reentregar em vez de dar o evento por entregue.

**Refutador.** As linhas dizem o que o achado afirma: index.ts:187-192 desestrutura só `{ data: instance }` (erro descartado); :194, :208 e :218 são todos `if (type === ... && instance)` sem else; :196-207 e :210-222 não checam `error`; :232 `return json(200, { ok: true, event_id })`. Mas o cenário descrito não acontece hoje: pelo achado 1, que eu mesmo confirmei no schema de produção, o insert de :146 sempre falha com 23502 e a função retorna 500 em :180 — a linha 187 nunca é alcançada. É defeito real de código, porém mascarado e só observável depois de corrigido o achado 1; por isso baixei de médio para baixo, e o cenário 'a mensagem some com 200 ok' está, hoje, errado.

### oracle-council sincrono paga a chamada do presidente mesmo sem nenhum membro bem-sucedido

`supabase/functions/oracle-council/index.ts:427`

**Defeito.** O caminho SSE tem quorum (`if (successfulResponses.length < 2) throw new Error('Membros insuficientes para quorum')`, :260-262). O caminho sincrono nao tem nenhum: com `successfulResponses` vazio ele monta o prompt de sintese com uma lista vazia e dispara mesmo assim a chamada paga ao `chairman_model` (fallback 'google/gemini-2.5-pro').

**O que acontece.** Gateway fora do ar ou modelo invalido: os 2-10 membros falham, a edge ainda gasta uma chamada de LLM para sintetizar nada e devolve 200 com `final_response` do modelo alucinando sobre uma lista vazia. Com retry no front, o gasto se repete.

**Evidência.** supabase/functions/oracle-council/index.ts:427-447 `const successfulResponses = stage1.filter((r) => r.success); ... const chairmanModel = chairman_model || successfulResponses[0]?.model || 'google/gemini-2.5-pro'; const synthesisResponse = await fetchWithTimeout(gatewayUrl, { ... content: \`Sintetize: ${query}\n\nRespostas: ${successfulResponses.map((r) => r.content).join('\n')}\` ... })` — sem a checagem que existe em :260-262.

**Correção.** Aplicar o mesmo quorum (`successfulResponses.length < 2` -> 502/424) antes da chamada de sintese no caminho sincrono.

**Refutador.** Confirmado: o quorum existe só no SSE (index.ts:260-262 `if (successfulResponses.length < 2) throw`), e o caminho síncrono vai direto de :427-430 (`chairman_model || successfulResponses[0]?.model || 'google/gemini-2.5-pro'`) para o fetch pago em :431-447, com `successfulResponses.map(...).join('\n')` vazio no prompt (:443). Baixo em vez de medio: é uma chamada de LLM por tentativa, com o painel rodando um modo por vez (OracleComparisonPanel.tsx:86-134) e a edge atrás de três limitadores por usuário (:69-98, preset `oracle`).

### queue-worker monta a URL de destino com _target_function do payload, sem a allowlist que o cron-executor tem

`supabase/functions/queue-worker/index.ts:132`

**Defeito.** `payload._target_function` vem do campo `payload` de `queue_items`, que e gravado por quem enfileira, e entra cru no CAMINHO da URL junto com a service_role no header. E exatamente o buraco que a etapa 038 fechou no cron-executor com `isKnownEdgeFunction`, e aqui nao ha validacao nenhuma: um valor como `../rest/v1/<tabela>?select=*` desvia a requisicao autenticada para a API REST do proprio projeto, onde a service_role ignora a RLS. Atenuante medido: hoje nenhum caminho consegue inserir em `queue_items` — `enqueue` nao preenche workspace_id/user_id, a policy de INSERT exige os dois, e nao ha trigger que os preencha; entao o alvo esta latente ate alguem corrigir o enqueue.

**O que acontece.** Assim que o enqueue passar a gravar (correcao de uma linha), qualquer usuario do workspace enfileira um item com `_target_function: '../rest/v1/workspace_members?select=*'` e o worker faz a requisicao com Bearer service_role, lendo ou escrevendo qualquer tabela de qualquer cliente, sem RLS.

**Evidência.** supabase/functions/queue-worker/index.ts:131-143 `const payload = item.payload as Record<string, unknown>; const targetFn = payload._target_function as string | undefined; if (targetFn) { const fnUrl = \`${Deno.env.get('SUPABASE_URL')}/functions/v1/${targetFn}\`; const resp = await fetchWithTimeout(fnUrl, { method: 'POST', headers: { ..., Authorization: \`Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}\` }, ... });` ; contraste supabase/functions/cron-executor/index.ts:121-128 `// Etapa 038: 'target_id' entra no caminho da URL ja com a service_role no header, entao '../' desviaria a chamada para a API REST, sem RLS. if (!isKnownEdgeFunction(schedule.target_id, knownFunctions)) { ... }` ; supabase/functions/_shared/scheduleTarget.ts:19 `const FUNCTION_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;` ; produtor src/services/queueManagerService.ts:109-121 `.from('queue_items').insert({ queue_id: input.queue_id, ..., payload: asJson(input.payload), ... })` (payload livre, sem workspace_id/user_id) ; policy medida `queue_items_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))` ; nenhum trigger alem de `trg_queue_items_updated` (set_updated_at)

**Correção.** Aplicar a mesma guarda do cron-executor: `isKnownEdgeFunction(targetFn, await loadKnownFunctions())` antes do fetch, e marcar o item como dead_letter quando o nome nao for conhecido.

**Refutador.** Codigo confere: queue-worker/index.ts:131-143 monta `${SUPABASE_URL}/functions/v1/${targetFn}` a partir de `payload._target_function` com `Authorization: Bearer SERVICE_ROLE_KEY`, sem isKnownEdgeFunction — ao contrario de cron-executor/index.ts:121-128. Atenuante CONFIRMADO no banco: a policy queue_items_member_insert exige workspace_id + user_id (medida), o enqueue de src/services/queueManagerService.ts:109-121 nao preenche nenhum dos dois, as colunas nao tem DEFAULT e o unico trigger e trg_queue_items_updated (BEFORE UPDATE, set_updated_at); nenhuma edge insere em queue_items (grep) e a tabela tem 0 linhas. REBAIXADO de medio para baixo: nao ha caminho de escrita hoje, logo nao ha exploracao possivel. Alem disso o risco ja esta anotado em docs/qa/04-PLANO.md:733-735 ('`:140` repassa SUPABASE_SERVICE_ROLE_KEY ... (`payload._target_function`, `:132`) — e a mesma forma do SEC-06 e nao e escopo desta etapa; registre nos Proximos passos'); mantive como confirmado porque o doc pede o registro em vez de fechar o item.

### rag-rerank pode responder 200 com lista vazia de chunks

`supabase/functions/rag-rerank/index.ts:96`

**Defeito.** Quando a camada Cohere responde 200 com `results` vazio (ou sem o campo), `reranked` vira `[]`. O guarda final é `if (!reranked)`, e `[]` é truthy: a camada HF e o fallback de ordem original são pulados.

**O que acontece.** Cohere devolve 200 com corpo sem `results` úteis. A edge responde `{ reranked: [], method: 'original_order', total_input: N }`: o painel de rerank e o pipeline RAG ficam sem nenhum chunk, com um `method` que afirma ter caído no fallback de ordem original — que não rodou.

**Evidência.** supabase/functions/rag-rerank/index.ts:94-101 `const data = await resp.json(); reranked = (data.results || []).map(...); if (reranked.length > 0) usedMethod = 'cohere';`; 110 `if (!reranked && hfToken && ...)`; 158-163 `if (!reranked) { reranked = chunks.slice(0, topK)... }`. Outro lado: src/services/ragPipelineService.ts:108-124 e src/services/knowledgeService.ts:188-208 repassam `reranked` direto para a UI sem tratar lista vazia.

**Correção.** Trocar os dois guardas por checagem de conteúdo: `if (!reranked?.length)`, tanto antes da camada HF quanto antes do fallback de ordem original.

**Refutador.** Confirmado: rag-rerank/index.ts:94-100 `reranked = (data.results || []).map(...)` e só troca `usedMethod` se `reranked.length > 0`; :110 `if (!reranked && hfToken && ...)` e :158 `if (!reranked)` — `[]` é truthy, então as duas guardas falham e a resposta sai `{ reranked: [], method: 'original_order' }` (:165-171) sem que o fallback tenha rodado. Gatilho estreito, por isso mantenho baixo: o schema exige `chunks` com `.min(1)` (:23), então `documents` nunca vai vazio para a Cohere; só uma resposta 200 sem `results` úteis (mudança de contrato ou gateway devolvendo 200 com corpo de erro) chega lá.

### skill-harvester grava `version: '1.0.0'` (semver) em coluna `integer` — todo upsert de candidato falha

`supabase/functions/skill-harvester/index.ts:428`

**Defeito.** `CandidateRow.version` é string de semver e o default literal é `'1.0.0'`, mas `skill_harvest_candidates.version` é `integer` (a coluna de lock otimista que todo o schema tem, default 1). O PostgREST tenta `'1.0.0'::integer` e devolve 22P02, então cada lote de 50 linhas é recusado.

**O que acontece.** Mesmo depois de corrigir o 400 do `parsed.success`, a varredura termina com `candidates_found > 0` e `candidates_inserted = 0`, e a run é fechada como `completed` (não `failed`, porque a condição exige `candidates.length === 0`) — a tela relata sucesso e a fila de curadoria fica vazia. O erro só aparece no array `errors`.

**Evidência.** supabase/functions/skill-harvester/index.ts:423-429 `candidates.push({ ... version: typeof fm.data.version === 'string' ? String(fm.data.version).slice(0, 20) : '1.0.0', ... })` e :466-479 o `upsert` em `skill_harvest_candidates`; produção: `information_schema.columns` → `skill_harvest_candidates.version` = `integer`, default `1`; `select '1.0.0'::integer` devolve `invalid input syntax for type integer: "1.0.0"` (executado somente leitura, 26/12/2026). Fechamento da run: :492 `status: errors.length > 0 && candidates.length === 0 ? 'failed' : 'completed'`.

**Correção.** Não enviar `version` no upsert (deixar o default da coluna) e guardar o semver em `skill_config` ou numa coluna `source_version text` própria.

**Refutador.** Código e esquema conferem: skill-harvester/index.ts:423-429 empurra `version: typeof fm.data.version === 'string' ? String(fm.data.version).slice(0,20) : '1.0.0'` e :466-479 faz o upsert em `skill_harvest_candidates`; information_schema.columns (leitura agora) dá `skill_harvest_candidates.version = integer, default 1`. O fechamento da run em :492 é como citado (`errors.length > 0 && candidates.length === 0 ? 'failed' : 'completed'`). Corrijo a gravidade de alto para baixo: o caminho está atrás de DOIS portões anteriores — o 403 de :138-146 (user_roles platform_admin = 0, documentado em docs/auditoria-2026-12-14/detalhe/A1.md:152) e o 400 de :154. Nenhuma varredura jamais chegou ao upsert (skill_harvest_runs = 0, skill_harvest_candidates = 0).

### slack-rag-sync: ramo de 503 inalcançável e falha por canal devolvida com HTTP 200

`supabase/functions/slack-rag-sync/index.ts:66`

**Defeito.** Dois pontos no mesmo arquivo: (a) `if (!requireEnv('SLACK_BOT_TOKEN'))` nunca é falso — `requireEnv` lança quando a variável falta, então o 503 com mensagem clara é código morto e o chamador recebe o 500 cru do runtime, sem cabeçalho de CORS (handlerComTelemetria relança); (b) quando todos os canais falham, a resposta ainda é 200 com `results[].error`, e o front não inspeciona esse campo.

**O que acontece.** (a) Se SLACK_BOT_TOKEN sair do ambiente, o painel mostra erro de rede/CORS em vez de "SLACK_BOT_TOKEN não configurado". (b) Com o token revogado pelo Slack, todos os canais caem no catch, as fontes são marcadas `last_sync_status: 'error'`, mas o usuário vê `toast.success('Sincronização iniciada')` — o produto diz que sincronizou e nada entrou.

**Evidência.** slack-rag-sync/index.ts:66-68 `if (!requireEnv('SLACK_BOT_TOKEN')) { return errorResponse(req, 'SLACK_BOT_TOKEN não configurado', 503); }` contra _shared/requireEnv.ts:38-51 (`if (value === undefined || value === '') { ...; throw error; } return value;`) e _shared/edgeTelemetry.ts:63-65 (`catch (err) { errorMessage = ...; throw err; }`). Para (b): slack-rag-sync/index.ts:209-220 (catch por canal faz `results.push({..., error: msg })`) e :223 `return jsonResponse(req, { synced: results.length, results })` (200), contra src/hooks/useSlackConfig.ts:425-431 (`if (error) throw error;` e depois `toast.success('Sincronização iniciada')` — `results[].error` nunca é lido).

**Correção.** Trocar por `if (!Deno.env.get('SLACK_BOT_TOKEN'))` para manter o 503 descritivo, e devolver 207/500 (ou um campo `failed` que o hook leia) quando algum canal falhar.

**Refutador.** As duas partes conferem. (a) slack-rag-sync/index.ts:66-68 `if (!requireEnv('SLACK_BOT_TOKEN')) { return errorResponse(req, 'SLACK_BOT_TOKEN não configurado', 503); }` contra _shared/requireEnv.ts:38-51, que lança quando o valor é `undefined` ou `''` e nunca devolve falsy — o 503 é inalcançável; _shared/edgeTelemetry.ts:62-65 relança (`errorMessage = ...; throw err;`), então o chamador recebe o 500 cru do runtime, sem os cabeçalhos de CORS. (b) :209-220 o catch por canal faz `results.push({ ..., error: msg })` e marca `last_sync_status: 'error'`, e :223 `return jsonResponse(req, { synced: results.length, results })` sai 200; src/hooks/useSlackConfig.ts:421-431 só confere o `error` do invoke e então `toast.success('Sincronização iniciada')` — `results[].error` nunca é lido. Mantenho baixo: o efeito é diagnóstico (mensagem errada na tela), não perda de dado.

### slack-verify-connection grava audit_events sem ator e sem conferir erro

`supabase/functions/slack-verify-connection/index.ts:115`

**Defeito.** O insert de auditoria não preenche `user_id` (coluna existe e é nulável) e o resultado não é desestruturado, então uma recusa do banco é descartada sem log — mesmo padrão que a etapa 097 corrigiu no `eval-engine-v2`.

**O que acontece.** Um admin verifica a conexão do Slack. O evento entra em `audit_events` com `user_id` NULL: a trilha diz que a integração foi verificada, mas não diz por quem. Se o insert falhar, não há linha nem log — a verificação é reportada como sucesso e a auditoria some.

**Evidência.** supabase/functions/slack-verify-connection/index.ts:115-122 `await svc.from('audit_events').insert({ workspace_id, event_type, action, resource_type, resource_id, metadata })` — sem `user_id` e sem `const { error }` · `userData.user.id` está em escopo desde :57 e já é usado em :65 · colunas medidas em produção (02/12/2026): `audit_events.user_id uuid YES` · contraste: supabase/functions/slack-verify-connection/index.ts:110-113 confere o erro do upsert de `slack_workspace_config`

**Correção.** Passar `user_id: userData.user.id` e ler `const { error: auditErr }`, logando quando falhar (sem derrubar a resposta — auditoria não deve impedir a verificação).

**Refutador.** Metade confirmada, metade derrubada. Confirmado: supabase/functions/slack-verify-connection/index.ts:115-122 insere em `audit_events` sem `user_id`, tendo `userData.user.id` em escopo desde :56 e já usado em :65; medi em produção que `audit_events.user_id` é uuid nullable sem default e a tabela não tem trigger nenhum, então a linha de auditoria fica mesmo sem ator — e o padrão oposto existe no repo (llm-gateway/index.ts:492-494, doc-rechunk/index.ts:197-199). Derrubada a segunda metade: o insert usa o client de service_role (:59-61), que não passa por RLS, e das colunas só `event_type` é NOT NULL (medido) e é fornecida — a "recusa do banco descartada em silêncio" é hipótese sem caminho demonstrável, diferente do caso do eval-engine-v2 citado pelo achado, onde o client era o do usuário e a RLS podia recusar.

### CORS do smolagent-runtime guardado em variável de módulo: requisição concorrente leva o Allow-Origin da outra

`supabase/functions/smolagent-runtime/index.ts:15`

**Defeito.** `jsonHeaders` é estado de módulo, reescrito no começo de cada requisição (:697) e lido no fim, depois de vários `await` (auth, parseBody, runAgent de até 15 passos). O isolate atende requisições concorrentes, então a última a entrar decide o header de todas as que ainda estão respondendo. `getCorsHeaders` varia por Origin e omite `Access-Control-Allow-Origin` para origem não permitida.

**O que acontece.** Enquanto um run do navegador (Origin https://app.promobrindes.com.br, até ~7 min de loop) está em andamento, chega uma chamada servidor-a-servidor sem Origin — por exemplo a do a2a-server (a2a-server/index.ts:142-146 chama smolagent-runtime sem Origin). `jsonHeaders` passa a não ter `Access-Control-Allow-Origin`; quando o run do navegador termina, o browser descarta a resposta por CORS e a tela mostra erro de rede depois de pagar o LLM inteiro.

**Evidência.** supabase/functions/smolagent-runtime/index.ts:14-19 `// jsonHeaders is set per-request inside the handler (dynamic CORS)` / `let jsonHeaders: Record<string, string> = {...}` / `function jsonResponse(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: jsonHeaders }); }`; :697 `jsonHeaders = { ...getCorsHeaders(req), 'Content-Type': 'application/json' };`. Variação por origem: supabase/functions/_shared/cors.ts:120-148 (sem Origin permitida o retorno não tem `Access-Control-Allow-Origin`). Chamador sem Origin: supabase/functions/a2a-server/index.ts:142-146.

**Correção.** Calcular os headers dentro do handler e passá-los para `jsonResponse(data, status, headers)`, como as outras functions fazem com `jsonResponse(req, ...)` de `_shared/cors.ts`.

**Refutador.** CÓDIGO CONFIRMADO, CENÁRIO DEPENDE DE CONCORRÊNCIA. smolagent-runtime/index.ts:14-19 (`let jsonHeaders` de módulo + `jsonResponse` lendo essa variável) e :697 (reescrita no início do handler) conferem; _shared/cors.ts:144-148 confirma que sem Origin permitida o retorno não tem `Access-Control-Allow-Origin`; a2a-server/index.ts:146-150 chama a edge sem header Origin. O ramo de stream NÃO é afetado (monta headers próprios em :769-776) — só as respostas JSON. Rebaixo de medio para baixo: o dano exige duas requisições vivas no mesmo isolate, e hoje o único chamador do ramo `agentId` do a2a-server não existe (ver achado 5) e `agent_traces` tem 0 linhas, ou seja, não há evidência de tráfego concorrente. Defeito real de estado compartilhado, impacto medido = nenhum. Não consta em docs/ (docs/EDGE-FUNCTIONS-AUDIT-2026-07-21.md:166 fala do bug ANTERIOR — `jsonHeaders` não declarado — e apresenta a variável de módulo como a correção).

### validate-access cobra rate limit antes de responder o preflight CORS, e por IP

`supabase/functions/validate-access/index.ts:69`

**Defeito.** A checagem de limite roda ANTES do `if (req.method === 'OPTIONS')`, ao contrário das outras edges. Cada invocação do browser gasta duas vagas (preflight + POST) do balde de 30/min, e o identificador é o IP, não o usuário autenticado (`getRateLimitIdentifier(req)` sem `user.id`, resolvido só depois na linha 77).

**O que acontece.** Atrás de um NAT corporativo o balde é compartilhado: na 16ª verificação de acesso do minuto o próprio preflight recebe 429. Preflight não-2xx faz o browser abortar a requisição com erro de CORS, e a tela mostra falha de rede em vez de um 429 legível.

**Evidência.** validate-access/index.ts:68-71 `const identifier = getRateLimitIdentifier(req); const rate = await checkRateLimit(identifier, RATE_LIMITS.standard); if (!rate.allowed) return createRateLimitResponse(...); if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });`; `RATE_LIMITS.standard = { windowMs: 60_000, maxRequests: 30 }` em _shared/rate-limiter.ts:28; a ordem correta está em cost-calculator/index.ts:46-48 e test-runner/index.ts:48 (OPTIONS primeiro).

**Correção.** Mover o `if (req.method === 'OPTIONS')` para a primeira linha do handler e usar `getRateLimitIdentifier(req, auth.user.id)` depois da autenticação.

**Refutador.** MECANISMO CONFIRMADO, GRAVIDADE REBAIXADA PARA BAIXO. validate-access/index.ts:68-71: `const identifier = getRateLimitIdentifier(req); const rate = await checkRateLimit(identifier, RATE_LIMITS.standard); if (!rate.allowed) return createRateLimitResponse(...); if (req.method === 'OPTIONS') return new Response(null, {...})` — a cobrança vem antes mesmo do OPTIONS, ao contrário de test-runner/index.ts:48 (`if (req.method === 'OPTIONS') return handleCorsPreflight(req);` na primeira linha). Identificador sem user: _shared/rate-limiter.ts:63-69 cai em `ip:${ip}`; RATE_LIMITS.standard = 30/60s em :28. Rebaixo porque o balde é in-memory por isolate (rate-limiter.ts:3-10 diz que o limite efetivo é maxRequests × isolates, não observável) e a edge tem um único chamador — o botão manual de diagnóstico (accessControlService.ts:130, AccessControlPanel.tsx:114; docs/auditoria-funcionalidades-2026-11/07-seguranca-compliance.md:25 registra que nenhum login ou rota a chama): chegar a 15 cliques/minuto no mesmo IP é cenário de laboratório, não de uso.

