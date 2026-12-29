# Auditoria front-end — frente 7: as 87 páginas que faltavam

Fecha a leitura integral de `src/pages`. A lista de entrada desta frente veio por `args`,
calculada de `ls src/pages/*.tsx` menos a união do que as frentes 5 e 6 declararam ter
aberto — nas duas anteriores a lista foi digitada à mão no script e a cobertura saiu errada.

## Cobertura (medida, não estimada)

- **87 páginas esperadas, 87 declaradas lidas, 0 não lidas.**
- Somando as três frentes: **141 das 141 páginas de `src/pages` lidas na íntegra**.
- 169 achados brutos → **140 confirmados** por refutador independente (29 derrubados).
- 20 agentes, 790 chamadas de ferramenta, 0 erros.

## P0 — quebrado agora

### BCP: histórico de testes nunca aparece — página passa workspaceId para função que filtra por system_id

`src/pages/BCPTestRunsPage.tsx:83`

**Defeito.** BCPTestRunsPage.tsx:83 chama `listSystemTests(workspaceId)`, mas bcpService.ts:76-84 define `listSystemTests(systemId)` e filtra `.eq('system_id', systemId)`. Um UUID de workspace nunca é um `system_id`, então o PostgREST devolve 0 linhas sem erro. `runs` fica permanentemente vazio, e o filtro extra em BCPTestRunsPage.tsx:87 (`sysIds.has(run.system_id)`) não teria o que salvar. Os 4 KPIs (Total/Aprovados/Falharam/Gaps, linhas 141-146) são derivados de `runs`, logo exibem 0 para sempre.

**O que o usuário vê.** O usuário registra um teble BCP: o toast diz "Teste BCP registrado" (linha 124), o `record_bcp_test` grava de fato, a tela recarrega e continua mostrando "Nenhum teste registrado. Registre um tabletop para começar sua trilha BCP" (linha 209) e os quatro indicadores em 0. A trilha auditável de continuidade parece não existir, embora exista no banco.

**Evidência.** src/pages/BCPTestRunsPage.tsx:81-84 `const [sys, r] = await Promise.all([ listBusinessSystems(workspaceId), listSystemTests(workspaceId), ]);` — contra src/services/bcpService.ts:76-81 `export async function listSystemTests(systemId: string): Promise<BcpTestRun[]> { const { data, error } = await supabaseExternal.from('bcp_test_runs').select('*').eq('system_id', systemId)`

**Correção.** No bcpService, buscar por sistema do workspace: `listSystemTests` recebe os ids e usa `.in('system_id', systemIds)`. Na página, passar `sys.map(s => s.id)` (retornando [] quando a lista for vazia, sem chamar o banco). Assim o filtro de BCPTestRunsPage.tsx:87 vira redundante e pode sair.

**Refutador.** Conferi os dois lados: src/pages/BCPTestRunsPage.tsx:81-84 chama `listSystemTests(workspaceId)` dentro do mesmo Promise.all de `listBusinessSystems(workspaceId)`; src/services/bcpService.ts:76-81 declara `listSystemTests(systemId)` e filtra `.eq('system_id', systemId)` em `bcp_test_runs`. UUID de workspace nunca casa com system_id → 0 linhas sem erro; `runs` fica [] e os 4 KPIs de BCPTestRunsPage.tsx:141-146 derivam de `runs`. Cenário é alcançável pela UI: src/pages/BCPPage.tsx:194 registra o sistema (`registerBusinessSystem`) e BCPTestRunsPage.tsx:109 grava o teste via RPC `record_bcp_test`. Produção hoje tem business_systems=0 e bcp_test_runs=0 (medido via MCP Fator X), então ninguém vê o efeito ainda — o defeito é de código e bate no primeiro registro.

### Compliance Reports: "Gerar" e "Publicar" falham sempre — RPC chama is_workspace_admin com argumentos trocados

`src/pages/ComplianceReportsPage.tsx:117`

**Defeito.** A tela chama complianceService.generateReport -> rpc('generate_compliance_report') e publishReport -> rpc('publish_compliance_report'). As duas funções validam permissão com `public.is_workspace_admin(_workspace_id, auth.uid())`, mas a assinatura da função é `is_workspace_admin(_user_id uuid, _workspace_id uuid)` e o corpo faz `workspaces.id = _workspace_id AND owner_id = _user_id`. Com os argumentos invertidos a função procura um workspace cujo id é o uuid do usuário: nunca existe, retorna false sempre. Logo as duas RPCs sempre levantam exceção, inclusive para o dono do workspace.

**O que o usuário vê.** Usuário (até o owner) abre /compliance-reports, clica "Novo relatório", preenche nome e clica "Gerar": toast "Falha ao gerar relatório — Only admins can generate compliance reports". O mesmo em "Publicar" ("Only admins can publish reports"). A tela inteira fica só de leitura: nunca é possível criar nem publicar relatório, e a mensagem culpa permissão, mandando o dono caçar RBAC que já tem.

**Evidência.** src/pages/ComplianceReportsPage.tsx:117 `const id = await complianceService.generateReport({ workspaceId, frameworkCode: ... })` e :139 `await complianceService.publishReport(report.id)` → src/services/complianceService.ts:105 `supabaseExternal.rpc('generate_compliance_report', { _workspace_id: params.workspaceId, ... })` e :120 `rpc('publish_compliance_report', { _report_id: id })` → supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:1258 `IF NOT public.is_workspace_admin(_workspace_id, auth.uid()) THEN RAISE EXCEPTION 'Only admins can generate compliance reports';` e :1325 `IF NOT public.is_workspace_admin(_workspace_id, auth.uid()) THEN RAISE EXCEPTION 'Only admins can publish reports';` vs supabase/migrations/20260905120000_rls_complete_reconciliation.sql:47 `CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id uuid, _workspace_id uuid)` / :54 `SELECT EXISTS (SELECT 1 FROM public.workspaces WHERE id = _workspace_id AND owner_id = _user_id)`. Mesmo erro já estava na definição original: supabase/migrations/20260418123453_fbfb5bbd-3026-4439-84c4-02d9d66ead8b.sql:168.

**Correção.** Inverter os dois argumentos nas duas funções: `is_workspace_admin(auth.uid(), _workspace_id)` em generate_compliance_report e em publish_compliance_report (migration nova, já que as atuais estão aplicadas). Nenhuma mudança no front.

**Refutador.** Conferi os dois lados. src/pages/ComplianceReportsPage.tsx:117 chama complianceService.generateReport e :139 publishReport; src/services/complianceService.ts:113 `rpc('generate_compliance_report', { _workspace_id: ... })` e :125 `rpc('publish_compliance_report', { _report_id: id })` (o achado citou :105/:120 — deriva de linha, a afirmação não muda). supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:1258 e :1325 passam `is_workspace_admin(_workspace_id, auth.uid())`, invertido. A assinatura é `(_user_id uuid, _workspace_id uuid)` — definição vigente em 20261202210000_is_workspace_admin_fonte_unica.sql:18, cujo corpo começa com `IF ... (auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid()) THEN RETURN false`: com os argumentos trocados _user_id recebe o uuid do workspace, nunca igual a auth.uid(), então retorna false antes de qualquer consulta — pior do que o achado descreve. Grep nas ~45 chamadas do mesmo arquivo: só essas duas estão invertidas (as outras são `(auth.uid(), <workspace>)`). Nenhuma migration posterior redefine as duas funções. Não achei registro disso em docs/ nem em ESTADO-ATUAL.md.

### LGPD: "Deletar permanentemente" não deleta nada e a tela avisa "0 itens deletados" como sucesso

`src/pages/LGPDCompliancePage.tsx:95`

**Defeito.** Os botões de exclusão chamam requestDeletion(scope), que invoca a ação 'request_deletion' da edge lgpd-manager. Essa ação apenas INSERE uma linha em data_deletion_requests com status 'pending' e devolve `items_deleted: 0` fixo — não apaga nada. A ação que de fato apaga é 'delete_data' (exposta como deleteMyData no service), e a página nunca a chama. O toast de sucesso imprime o 0 que a edge devolve.

**O que o usuário vê.** Usuário abre LGPD → aba Exclusão, clica "Deletar TUDO", confirma no diálogo que diz "Isso irá deletar TODOS os seus dados permanentemente. Esta ação é irreversível". Aparece um toast verde "0 itens deletados (escopo: all)". Nenhum trace, sessão ou memória foi apagado; ficou só um pedido pendente que ninguém processa na tela. O usuário acredita que exerceu o direito de eliminação do Art. 18.

**Evidência.** src/pages/LGPDCompliancePage.tsx:95-96 `const data = await requestDeletion(scope); toast.success(`${data.items_deleted} itens deletados (escopo: ${scope})`)` → src/services/lgpdService.ts:72 `body: { action: 'request_deletion', scope, reason }` → supabase/functions/lgpd-manager/index.ts:190-211 `case 'request_deletion': ... .insert({ ..., status: 'pending' }) ... return jsonResponse(req, { action, request_id: ..., status: 'pending', items_deleted: 0 })`. A ação que apaga existe e não é usada: lgpd-manager/index.ts:136 `case 'delete_data'` / src/services/lgpdService.ts:84 `export async function deleteMyData`.

**Correção.** Ou trocar a chamada da página para `deleteMyData(scope)` (apaga de fato, mantendo o diálogo de confirmação), ou manter request_deletion e trocar o texto do diálogo/toast para "solicitação de exclusão registrada (pendente)" em vez de "deletar permanentemente / N itens deletados".

**Refutador.** src/pages/LGPDCompliancePage.tsx:95-96 `const data = await requestDeletion(scope); toast.success(`${data.items_deleted} itens deletados ...`)`; o diálogo que arma a ação diz :366 "deletar TODOS os seus dados permanentemente. Esta ação é irreversível" e o botão :379 "Deletar permanentemente". src/services/lgpdService.ts:73 envia `action: 'request_deletion'`. Na edge, o case 'request_deletion' só faz INSERT com `status: 'pending'` e devolve `items_deleted: 0` fixo (supabase/functions/lgpd-manager/index.ts, bloco 'request_deletion', linhas ~190-211 do arquivo). O case 'delete_data' existe logo acima e apaga de fato com `delete({ count: 'exact' })`, e lgpdService.ts:84 expõe `deleteMyData` — nenhuma página importa (a página importa só requestDeletion, :23). Toast de sucesso sobre ação que não aconteceu: confirmado.

### Vision Agents envia blob: URL local para a edge que busca a imagem no servidor — análise sempre falha

`src/pages/VisionAgentsPage.tsx:39`

**Defeito.** VisionAgentsPage.tsx:30 cria `URL.createObjectURL(file)` (um `blob:` que só existe na aba do navegador) e linha 39 passa esse valor como `imageUrl` para `analyzeImage`. visionService.ts:38 repassa como `image_url`, e image-analysis/index.ts:67-68 faz `fetchWithTimeout(image_url)` DENTRO da edge (Deno), onde `blob:` não resolve. A página nunca usa o caminho `imageBase64`, que o service e a edge suportam (visionService.ts:33, image-analysis/index.ts:63-66).

**O que o usuário vê.** Usuário faz upload de um JPG do computador (único caminho de entrada da tela — não há campo de URL), clica "Analisar com Vision" e sempre recebe o toast de erro. Nenhuma imagem local pode ser analisada.

**Evidência.** src/pages/VisionAgentsPage.tsx:30-31 `const url = URL.createObjectURL(file); setImageUrl(url);` e :39 `const result = await analyzeImage({ imageUrl, prompt });` | src/services/visionService.ts:36-41 `functions.invoke('image-analysis', { body: { ..., image_url: opts.imageUrl, ... } })` | supabase/functions/image-analysis/index.ts:67-68 `} else if (image_url) { const resp = await fetchWithTimeout(image_url);`

**Correção.** Ler o File com FileReader/arrayBuffer, converter para base64 e chamar `analyzeImage({ imageBase64, prompt })` (o objectURL continua só para o `<img>` do preview).

**Refutador.** Confirmei os dois lados. src/pages/VisionAgentsPage.tsx:30-31 `const url = URL.createObjectURL(file); setImageUrl(url);` e :39 `analyzeImage({ imageUrl, prompt })`; o único caminho de entrada é o `<input type="file">` (:63-69 e :80 dropzone) — li a página inteira (1-200) e não existe campo de URL nem uso de `imageBase64`. src/services/visionService.ts:39 repassa como `image_url`. supabase/functions/image-analysis/index.ts:15 aceita `z.string().url()` (blob: passa no construtor URL) e :67-70 faz `fetchWithTimeout(image_url)` dentro do Deno, onde `blob:` não resolve; :63-66 mostra o ramo base64 que a tela nunca usa.

### jsonResponse serializa duas vezes: todo 200 de edge chega como string, não como objeto

`supabase/functions/_shared/cors.ts:159`

**Defeito.** cors.ts:158-160 faz `const corpo = JSON.stringify(data)`, depois `payload = status >= 400 ? JSON.parse(corpo) : corpo` e devolve `JSON.stringify(payload)`. Para status < 400 o corpo vira uma string JSON codificada duas vezes. O cliente (`@supabase/functions-js/dist/module/FunctionsClient.js:280-281`: `if (responseType === 'application/json') data = yield response.json()`) devolve então uma STRING, não um objeto. Todo `data.<campo>` nas telas é `undefined`. Só o caminho de erro (>=400) sai correto.

**O que o usuário vê.** Na aba OCR do AI Studio o usuário processa um documento; a edge responde 200 com `{text: '...'}`, mas `data.text` é undefined e a tela cai no fallback `JSON.stringify(data, null, 2)` (AIStudioPage.tsx:333), mostrando o JSON escapado entre aspas (`"{\"text\":...}"`) em vez do texto extraído. O mesmo vale para toda tela que lê campo de resposta de edge.

**Evidência.** supabase/functions/_shared/cors.ts:158 `const corpo = JSON.stringify(data);` / :159 `const payload = status >= 400 ? JSON.parse(corpo) : corpo;` / :160 `return new Response(status >= 400 ? corpo : JSON.stringify(payload), {`. Verificado por execução: body = `"{\"action\":\"classify\"...}"`, `typeof JSON.parse(body) === 'string'`. Lado da tela: src/pages/AIStudioPage.tsx:157 `{data.text && ...}`, :333 `{data.text ? String(data.text) : JSON.stringify(data, null, 2)}`.

**Correção.** Em cors.ts:158-160, devolver `corpo` nos dois casos: `return new Response(corpo, { status, headers: ... })` (o `JSON.parse`/`JSON.stringify` extra não sanitiza nada — `JSON.stringify` já escapa).

**Refutador.** Conferi supabase/functions/_shared/cors.ts:153-163: `const corpo = JSON.stringify(data)` (:158), `const payload = status >= 400 ? JSON.parse(corpo) : corpo` (:159), `return new Response(status >= 400 ? corpo : JSON.stringify(payload)` (:160). Reproduzi em node: body = "{\"a\":1}" e `typeof JSON.parse(body) === 'string'`. Lado cliente conferido em node_modules/@supabase/functions-js/dist/module/FunctionsClient.js:280-281 (`responseType === 'application/json'` → `response.json()`), logo `data` é string e `data.<campo>` é undefined. git log mostra que o defeito entrou em af1ec09/226ece1 (contrato 422). Ressalva ao achado: 'todo 200 de edge' é largo demais — product-mockup define jsonResponse LOCAL (index.ts:46-54) e não passa por aqui; o inventário mede 43 de 88 edges usando o _shared (docs/qa/01-INVENTARIO.md:3491). Para essas 43 o defeito é exatamente o descrito.

## P1 — alto

### AI Studio — botão "Classificar" manda uma ação que a edge recusa

`src/pages/AIStudioPage.tsx:122`

**Defeito.** O botão envia `action: 'classify'` cravado no código para `audio-transcribe`, cujo schema aceita apenas `['transcribe','translate']`; `parseBody` devolve o envelope de erro 422 antes de qualquer processamento. O mapa importado na mesma página justamente traduz isso (`ACAO_AUDIO.classify === 'transcribe'`, contratoEdge.ts:13) e é usado no botão de cima (:86) mas não neste. Além disso o bloco que renderiza o resultado (`data.categories`, :162-171) espera um campo que essa edge nunca devolve.

**O que o usuário vê.** Com uma URL de áudio válida, Transcrever funciona e Classificar sempre termina em toast "Erro" — o mesmo áudio, o mesmo campo preenchido.

**Evidência.** src/pages/AIStudioPage.tsx:122 `invoke('audio-transcribe', { action: 'classify', audio_url: audioUrl });` (compare com :86 `action: ACAO_AUDIO.transcribe`). Outro lado: supabase/functions/audio-transcribe/index.ts:16 `action: z.enum(['transcribe', 'translate']).default('transcribe')`, :37-38 `const parsed = await parseBody(req, TranscribeInput); if (parsed.error) return parsed.error;`; supabase/functions/_shared/validation.ts:186-195 `const result = activeSchema.safeParse(raw); if (!result.success) { ... error: validationErrorResponse(...) }`. Resposta da edge (:82-90) não tem `categories`.

**Correção.** Trocar por `action: ACAO_AUDIO.classify` em :122 e remover o bloco de `data.categories` (:162-171), que nunca será preenchido por esta edge.

**Refutador.** Tela: AIStudioPage.tsx:122 `invoke('audio-transcribe', { action: 'classify', audio_url: audioUrl })` — literal, enquanto o botão de cima usa `ACAO_AUDIO.transcribe` (:86). Edge: supabase/functions/audio-transcribe/index.ts:15-16 `action: z.enum(['transcribe','translate']).default('transcribe')` e :37-38 `const parsed = await parseBody(req, TranscribeInput); if (parsed.error) return parsed.error` → 422 antes de qualquer processamento (_shared/validation.ts safeParse). O mapa importado na mesma página já traduz classify→transcribe (contratoEdge.ts:13). Também confirmei que a resposta da edge (:86-94: text, language, action, format, model, audio_size_bytes) nunca traz `categories`, o campo que o bloco :162-171 renderiza.

### AI Studio — TTS: a edge devolve áudio binário e a tela espera `audio_base64`; painel fica vazio sem erro

`src/pages/AIStudioPage.tsx:205`

**Defeito.** `TextToSpeechTab` pede `return_format: 'base64'` e lê `data.audio_base64` para mostrar o player. A edge `text-to-speech` não conhece esse campo (schema só tem `text` e `language`) e responde o ArrayBuffer cru com `Content-Type: audio/wav`. Como a chamada é 200, `invoke` grava esse corpo em `data` (valor truthy), então nem o bloco de sucesso (`data?.audio_base64`) nem o vazio (`!data`) renderizam: o painel fica em branco e nenhum toast aparece. O próprio `contratoEdge.ts:80` documenta isso ("a edge devolve o áudio binário, não JSON com `audio_base64`") e a página não usa `pedidoTts`.

**O que o usuário vê.** O usuário digita um texto, clica em Gerar Áudio, o spinner some e não acontece nada: nem player, nem Download, nem mensagem de erro. Ele tenta de novo achando que não clicou.

**Evidência.** src/pages/AIStudioPage.tsx:199-205 `const result = await invoke('text-to-speech', { action: 'synthesize', text, language, return_format: 'base64' }); if (result?.audio_base64) toast.success('Áudio gerado!');`, :256 `{data?.audio_base64 && !loading && (...)}`, :270 `{!data && !loading && (<p>Áudio aparecerá aqui</p>)}`. Outro lado: supabase/functions/text-to-speech/index.ts:24-27 `const TTSInput = z.object({ text: ..., language: ... })` e :76-82 `return new Response(audioBuffer, { headers: { ...cors, 'Content-Type': 'audio/wav', ... } })`.

**Correção.** Trocar `invoke` por um fetch que leia a resposta como Blob e montar o player com `URL.createObjectURL`, ou fazer a edge devolver `{ audio_base64 }` quando o corpo pedir `return_format: 'base64'`.

**Refutador.** Tela: AIStudioPage.tsx:199-205 manda `action:'synthesize'` e `return_format:'base64'` e testa `result?.audio_base64`; render em :256 (`data?.audio_base64 && !loading`) e :270 (`!data && !loading`). Edge: supabase/functions/text-to-speech/index.ts:24-27 o schema só tem `text` e `language` (campos extras são descartados pelo zod, então não há 422), e :76-82 devolve o ArrayBuffer com `Content-Type: audio/wav`. Correção do mecanismo: em FunctionsClient.js:282-295 'audio/wav' não casa com json/octet-stream/pdf/event-stream/multipart e cai no default `response.text()` — `data` vira uma string não-vazia (truthy), não um Blob. Efeito visível idêntico ao descrito: nenhum player, nenhum vazio, nenhum toast. contratoEdge.ts:80-83 documenta o contrato certo e não é usado pela página.

### AI Studio — aba Imagem: a edge devolve `{action,result,model_used}` e a tela lê `labels`/`is_nsfw`/`image_base64`

`src/pages/AIStudioPage.tsx:405`

**Defeito.** A tela espera campos de primeiro nível (`data.labels`, `data.is_nsfw`, `data.image_base64`) que a edge `image-analysis` nunca devolve: o retorno é `jsonResponse(req, { action, result, model_used: modelUsed })`, com os rótulos aninhados em `result`. Nenhuma das três condições casa, então sempre cai no fallback de JSON cru (:429-431).

**O que o usuário vê.** O usuário classifica uma imagem e, em vez da lista de rótulos com percentuais, vê um bloco de JSON cru. Em NSFW Check nunca aparece o veredito "⚠️ NSFW" / "✅ Seguro" — a decisão de moderação fica escondida dentro do JSON.

**Evidência.** src/pages/AIStudioPage.tsx:405 `{data.labels && (...)}`, :407 `(data.labels as Array<{label,score}>).map(...)`, :415 `{data.is_nsfw !== undefined && ...}`, :429 `{!data.labels && !data.is_nsfw && !data.image_base64 && (<pre>{JSON.stringify(data, null, 2)}</pre>)}`. Outro lado: supabase/functions/image-analysis/index.ts:131 `return jsonResponse(req, { action, result, model_used: modelUsed });` (em `classify`, :104 `result = restrictToCategories(labels, categories)`).

**Correção.** Ler de `data.result`: `const labels = Array.isArray(data.result) ? data.result : null` e usar `categorias()` de `src/lib/aiStudio/contratoEdge.ts:118` para normalizar label/score.

**Refutador.** Tela: AIStudioPage.tsx:405 `{data.labels && …}`, :407 map sobre data.labels, :415 `{data.is_nsfw !== undefined && …}`, :429 fallback `!data.labels && !data.is_nsfw && !data.image_base64` → `<pre>{JSON.stringify(data,null,2)}</pre>`. Edge: supabase/functions/image-analysis/index.ts:131 `return jsonResponse(req, { action, result, model_used: modelUsed })`, com os rótulos dentro de `result` (:104 `result = restrictToCategories(labels, categories)`). Nenhum dos três campos de primeiro nível existe na resposta; o veredito NSFW nunca aparece. Observação: somado ao defeito de cors.ts:159, `data` chega como string, então nem o `<pre>` mostra objeto — mostra o JSON escapado.

### AI Studio — aba Mockup: a edge exige base64 e a tela manda URL; toda ação falha

`src/pages/AIStudioPage.tsx:455`

**Defeito.** `ProductMockupTab` envia `{ action, image_url, background_prompt }`. A edge `product-mockup` nunca lê `image_url`: `generate_mockup` exige `product_image_base64` e as outras três ações exigem `image_base64`, devolvendo 400 em todas. O módulo que existe exatamente para traduzir isso (`src/lib/aiStudio/contratoEdge.ts:105-115` `pedidoMockup`, que monta `product_image_base64`, e :53 `baixarComoBase64`) não é importado pela página — ela importa só os mapas de ação (AIStudioPage.tsx:31).

**O que o usuário vê.** O usuário cola a URL de uma foto de produto, escolhe Mockup e clica em Processar; depois do retry do hook aparece "Erro — product_image_base64 required". As quatro ações da aba (Mockup, Upscale, Inpaint, Segmentar) são inalcançáveis por essa tela.

**Evidência.** src/pages/AIStudioPage.tsx:455-459 `invoke('product-mockup', { action, image_url: imageUrl, ...(prompt && { background_prompt: prompt }) })`. Outro lado: supabase/functions/product-mockup/index.ts:81-83 `const { product_image_base64, ... } = body; if (!product_image_base64) return jsonResponse({ error: 'product_image_base64 required' }, 400);`, :175-176 `const { image_base64, scale } = body; if (!image_base64) return jsonResponse({ error: 'image_base64 required' }, 400);`, :258. Schema: supabase/functions/_shared/contracts.ts:1479-1496 (`ProductMockupContracts`) não tem `image_url`.

**Correção.** Na página, usar `baixarComoBase64(imageUrl)` + `pedidoMockup(action, base64, { prompt })` de `src/lib/aiStudio/contratoEdge.ts` em vez de montar o corpo à mão.

**Refutador.** Conferi os dois lados. Tela: src/pages/AIStudioPage.tsx:455-459 `invoke('product-mockup', { action, image_url: imageUrl, ...(prompt && { background_prompt: prompt }) })`. Edge: supabase/functions/product-mockup/index.ts:81-83 `const { product_image_base64, … } = body; if (!product_image_base64) return jsonResponse({ error: 'product_image_base64 required' }, 400)`, :175-176 e :258-259 exigem `image_base64`; o contrato v1 é `.passthrough()` com só `action` validado (_shared/contracts.ts:1479-1484), então o pedido chega ao handler e morre no 400. O tradutor existe e não é importado: AIStudioPage.tsx:31 importa apenas ACAO_AUDIO/ACAO_IMAGEM/ACAO_OCR, não `pedidoMockup`/`baixarComoBase64` (contratoEdge.ts:53,105-115). Ressalva: o toast não mostra 'product_image_base64 required' — `functions.invoke` lança FunctionsHttpError com mensagem genérica de não-2xx; o usuário vê 'Erro' sem a causa, o que é pior, não melhor.

### Skills instaladas: embed sem FK derruba a query e o erro vira "nenhuma skill instalada"

`src/pages/AgentInstalledSkillsPage.tsx:117`

**Defeito.** A query lê `agent_installed_skills` com embed `skill:skill_registry(*)` (AgentInstalledSkillsPage.tsx:117), mas em produção a única FK da tabela aponta para `skill_registry_old`, não para `skill_registry`. Sem relacionamento, o PostgREST responde erro (PGRST200) e o `queryFn` lança (linha 120). O `useQuery` das linhas 111-123 não trata `isError`, então `installed` fica `undefined` e a tela cai no ramo de vazio das linhas 334-343.

**O que o usuário vê.** O usuário escolhe um agente em /agents/installed-skills. A lista nunca carrega e a tela afirma "Nenhuma skill instalada — Explore o marketplace e instale skills", mesmo que existissem linhas instaladas. Não há mensagem de erro em lugar nenhum da tela.

**Evidência.** Tela — src/pages/AgentInstalledSkillsPage.tsx:115-122: `.from("agent_installed_skills").select("*, skill:skill_registry(*)")` ... `if (error) throw error;` e 334-337: `{!installedLoading && (installed?.length ?? 0) === 0 && (<Alert><AlertTitle>Nenhuma skill instalada</AlertTitle>`. Banco (medido hoje, qdlnzopxrlsoljcrcmzv, leitura): `pg_constraint` para `public.agent_installed_skills` → `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id)`. Mesmo desenho nos tipos gerados: src/integrations/supabase/types.ts:616-623 `referencedRelation: "skill_registry_old"` (o cast `as unknown as Installed[]` na linha 121 é o que esconde o erro de tipo do embed).

**Correção.** Trocar o embed por duas leituras (buscar as instaladas e resolver os nomes com um `in('id', skillIds)` em `skill_registry`) ou apontar a FK para `skill_registry`; e adicionar `isError` no `useQuery` para a tela dizer "falha ao carregar" em vez de "nenhuma skill instalada".

**Refutador.** Conferi os dois lados. Tela: src/pages/AgentInstalledSkillsPage.tsx:115-121 `.from("agent_installed_skills").select("*, skill:skill_registry(*)")` + `if (error) throw error`, useQuery 111-123 sem isError, e o ramo de vazio em 334-343 (`Nenhuma skill instalada`). Banco (leitura em qdlnzopxrlsoljcrcmzv): pg_constraint de public.agent_installed_skills tem só pkey e `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id) ON DELETE CASCADE`; `skill_registry` e `skill_registry_old` são duas tabelas base distintas (relkind='r'), sem FK entre installed e skill_registry — o PostgREST não resolve o embed (PGRST200). Confere com src/integrations/supabase/types.ts:616-623 (`referencedRelation: "skill_registry_old"`). Não está documentado em docs/ (nenhuma ocorrência de `skill_registry_old` em docs/ nem em ESTADO-ATUAL.md). Corrijo a gravidade de crítico para alto: `agent_installed_skills` tem 0 linhas hoje, então o texto errado não esconde dado existente — esconde a falha da leitura. Não rodei a request real contra o PostgREST (NÃO VERIFICADO em runtime); a conclusão vem do esquema.

### Instalar skill falha sempre: insert sem workspace_id/user_id viola a RLS e a FK aponta para tabela vazia

`src/pages/AgentInstalledSkillsPage.tsx:224`

**Defeito.** O insert manda só `agent_id`, `skill_id` e `config_overrides` (linhas 224-228). A policy de INSERT em produção exige `workspace_id IN get_user_workspace_ids(auth.uid()) AND (user_id = auth.uid() OR is_workspace_admin(...))`; com `workspace_id` e `user_id` nulos a condição é NULL e o insert é recusado (42501). Além disso, o `skill_id` vem do catálogo lido de `skill_registry` (linhas 128-134), enquanto a FK exige `skill_registry_old`, que tem 0 linhas — violação 23503 em qualquer id do catálogo.

**O que o usuário vê.** O usuário abre o marketplace, clica "Instalar" em qualquer uma das 72 skills públicas e recebe um toast com mensagem crua do Postgres ("new row violates row-level security policy" ou "violates foreign key constraint"). Nenhuma skill pode ser instalada por nenhum usuário.

**Evidência.** Tela — src/pages/AgentInstalledSkillsPage.tsx:224-229: `supabase.from("agent_installed_skills").insert({ agent_id: agentId, skill_id: skillId, config_overrides: {} })`. Banco (leitura em produção): policy `agent_installed_skills_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; colunas `workspace_id`/`user_id` nullable e sem default; `select count(*) from skill_registry_old` = 0 e `skill_registry` = 72, com 0 ids em comum.

**Correção.** Preencher `workspace_id` (de `useWorkspaceId`) e `user_id` (`auth.getUser()`) no insert e corrigir a FK de `skill_id` para `skill_registry` numa migration.

**Refutador.** src/pages/AgentInstalledSkillsPage.tsx:224-229 insere só agent_id/skill_id/config_overrides e 235 mostra `toast.error(e.message)` (mensagem crua). Banco: policy `agent_installed_skills_member_insert` WITH CHECK `((workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) AND ((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id)))`; `workspace_id` e `user_id` são nullable e sem default; o único trigger da tabela é `increment_agent_installed_skills_version` (BEFORE UPDATE), logo nada preenche as colunas. Com workspace_id NULL o `IN` é NULL → falha para qualquer usuário, admin inclusive. Além disso: skill_registry=72 linhas, skill_registry_old=0, 0 ids em comum → o skill_id do catálogo (128-134) viola a FK. Confirmado nos dois caminhos.

### Orquestração: reabrir um grafo na barra lateral restaura o estado antigo e a próxima edição apaga os nós criados

`src/pages/AgentOrchestrationPage.tsx:210`

**Defeito.** `handleAddNode`, `handleGraphChange`, `handleNodePatch`, `handleNodeDelete` e `handleSetEntry` atualizam só `activeGraph`; a lista `graphs` (carregada uma vez na linha 71) nunca é atualizada. Clicar numa linha da barra lateral faz `setActiveGraph(g)` com o objeto velho, e a gravação seguinte persiste esse conjunto de nós desatualizado.

**O que o usuário vê.** Usuário adiciona 3 nós ao grafo A, clica no grafo B, volta ao grafo A: o canvas volta a mostrar o grafo sem os 3 nós (e a barra lateral já mostrava 'X nós' desatualizado o tempo todo). Ao arrastar qualquer nó depois disso, esse estado antigo é gravado no banco e os 3 nós somem de verdade.

**Evidência.** src/pages/AgentOrchestrationPage.tsx:71 `setGraphs(gs)` (única escrita além de create/delete); :112-115 `const nodes = [...activeGraph.nodes, newNode]; setActiveGraph({...}); await gravarGrafo(...)` — sem `setGraphs`; :210 `onClick={() => setActiveGraph(g)}` usa o item de `graphs`; :118-122 `handleGraphChange` grava `nodes` vindos desse objeto; :216 `{g.nodes.length} nós · {g.edges.length} edges`. O efeito da linha 77-80 só recarrega execuções, nunca o grafo.

**Correção.** Em cada handler, espelhar a mudança em `graphs` (`setGraphs(gs => gs.map(g => g.id === activeGraph.id ? next : g))`), ou trocar a linha 210 por `agentGraphService.getGraph(g.id).then(setActiveGraph)`.

**Refutador.** Confirmei handler por handler. `graphs` só é escrito em :71 (carga), :91 (create) e :155 (delete); handleAddNode :112-115, handleGraphChange :118-121, handleNodePatch :124-128, handleNodeDelete :131-143 e handleSetEntry :146-149 chamam apenas setActiveGraph + gravarGrafo, nunca setGraphs. :210 `onClick={() => setActiveGraph(g)}` usa o objeto obsoleto da lista e :216 exibe `{g.nodes.length} nós`. A perda de dados fecha o laço: GraphCanvas recebe `nodes={activeGraph.nodes}` (:245), então o primeiro arrasto depois de reabrir chama handleGraphChange com o conjunto antigo e :121 grava isso via agentGraphService.updateGraph (agentGraphService.ts:84-88, update real). Não depende de dado pré-existente — basta criar dois grafos na sessão (agent_graphs tem 0 linhas hoje).

### Sessões de Agentes: erro do inbox WhatsApp é silencioso e vira "Nenhuma mensagem ainda"

`src/pages/AgentSessionsPage.tsx:113`

**Defeito.** No `Promise.all` de `load` (linhas 110-145) só `voice_sessions` e `browser_sessions` têm o `error` desestruturado; `openclaw_whatsapp_instances` (linha 113) e `openclaw_whatsapp_messages` (linha 114) são lidos como `{ data: inst }` e `{ data: msgs, count: mTotal }`. O toast de erro da linha 146 (`if (ve || be)`) nunca cobre essas duas. Falhando, ambas caem em `[]` (linhas 149-150).

**O que o usuário vê.** Com RLS ou rede negando as tabelas do WhatsApp, a aba WhatsApp mostra "Nenhuma mensagem ainda. Pareie uma instância em OpenClaw → WhatsApp" e "Nenhuma instância pareada", sem nenhum aviso de falha. Pior: como o formulário de resposta só é renderizado quando `instances.length > 0` (linha 494), o usuário perde até a possibilidade de responder, e conclui que precisa parear tudo de novo.

**Evidência.** src/pages/AgentSessionsPage.tsx:110-114 `const [ { data: v, error: ve, count: vTotal }, { data: b, error: be, count: bTotal }, { data: inst }, { data: msgs, count: mTotal }, ] = await Promise.all([`; :146 `if (ve || be) toast.error('Erro ao carregar sessões');`; :457-460 `: messages.length === 0 ? (<p ...>Nenhuma mensagem ainda. Pareie uma instância em OpenClaw → WhatsApp.`

**Correção.** Desestruturar `error: ie` e `error: me` nas duas consultas e incluí-los na condição do toast; quando houver erro, exibir o bloco de falha no lugar do texto de "nenhuma mensagem/instância".

**Refutador.** src/pages/AgentSessionsPage.tsx:110-114: só as duas primeiras entradas do Promise.all desestruturam `error` (`ve`, `be`); `{ data: inst }` (113) e `{ data: msgs, count: mTotal }` (114) não. A linha 146 é literalmente `if (ve || be) toast.error('Erro ao carregar sessões')`, e 149-150 fazem `(inst ?? [])` / `(msgs ?? [])`. Render 457-460 mostra "Nenhuma mensagem ainda…" e o formulário de resposta só existe sob `instances.length > 0` (494), então a falha some e tira a ação. Conferido que não há outro tratamento no arquivo.

### Recomendador instala as skills do template anterior

`src/pages/AgentTemplatesPage.tsx:190`

**Defeito.** `linkedSkillIds` (AgentTemplatesPage.tsx:81) é estado da PÁGINA, não do diálogo. Só o painel do diálogo escreve nele (TemplateLinkedSkillsPanel.tsx:112-116, efeito que roda no mount/mudança de template). O botão do recomendador chama `forkMutation.mutate(t)` direto (AgentTemplatesPage.tsx:190), sem abrir o diálogo e sem resetar a seleção, e a mutation instala `linkedSkillIds` no agente novo (AgentTemplatesPage.tsx:123-125).

**O que o usuário vê.** Usuário abre "Ver Detalhes" do blueprint A, marca/desmarca skills, clica Cancelar. Depois usa "Usar template" no card do recomendador para o blueprint B. O agente criado a partir de B recebe as skills de A, e o toast confirma "N skill(s) instalada(s)" como se fossem as de B.

**Evidência.** src/pages/AgentTemplatesPage.tsx:81 `const [linkedSkillIds, setLinkedSkillIds] = useState<string[]>([]);` · :190 `onUseTemplate={(t) => forkMutation.mutate(t)}` · :123-125 `if (saved.id && linkedSkillIds.length > 0) { const result = await bulkInstallSkills(saved.id, linkedSkillIds);` · src/components/agents/TemplateLinkedSkillsPanel.tsx:112-116 `useEffect(() => { onChange(strongIds.length > 0 ? strongIds : []); }, [template.id, strongIds.join('|')])` — só roda enquanto o painel (diálogo) está montado.

**Correção.** No `onUseTemplate` do recomendador, zerar a seleção antes de forkar (`setLinkedSkillIds([])`) ou passar os ids explicitamente por parâmetro da mutation em vez de ler o estado da página.

**Refutador.** Conferi os dois lados. AgentTemplatesPage.tsx:81 `linkedSkillIds` é estado da página; o único escritor é TemplateLinkedSkillsPanel.tsx:112-116, e o painel só é montado dentro do bloco `{selectedTemplateForDetail && ...}` do diálogo (AgentTemplatesPage.tsx:490-494) — ao fechar/cancelar (:501 e :358) o painel desmonta e o estado NÃO é zerado. O botão do recomendador (:190 `onUseTemplate={(t) => forkMutation.mutate(t)}`) não abre o diálogo, e a mutation lê o estado da página em :123-125. skillsRegistryService.ts:145-156 confirma que bulkInstallSkills(agentId, skillIds) faz upsert exatamente dos ids recebidos, sem validar vínculo com o template. Toast de :140 anuncia 'N skill(s) instalada(s)'.

### Editor de artigo: aba Traduções sempre vazia (ordena por coluna que não existe)

`src/pages/ArticleEditorPage.tsx:259`

**Defeito.** listTranslations ordena por `language`, coluna que não existe em kb_translations (só há source_language e target_language). O PostgREST devolve 400 (42703), o service faz throw e a useQuery da aba não trata isError, caindo no default `= []`.

**O que o usuário vê.** Usuário abre um artigo, aba Traduções, clica em Traduzir, recebe o toast 'Tradução criada via IA' — e a lista continua mostrando 'Nenhuma tradução. Use a IA para traduzir.' para sempre. Traduções já existentes também nunca aparecem, nem o botão 'Marcar como revisada'.

**Evidência.** TELA src/pages/ArticleEditorPage.tsx:259-262 `useQuery({ queryKey: ['translations', articleId], queryFn: () => listTranslations(articleId) })` com `data: translations = []` e sem isError; :305-308 `translations.length === 0 ? 'Nenhuma tradução...'`. SERVICE src/services/knowledgeManagementService.ts:236-245 `.from('kb_translations').select('*').eq('article_id', articleId).order('language')` + `if (error) throw error`. BANCO (produção, information_schema.columns de public.kb_translations): agent_id, article_id, created_at, id, reviewed, source_hash, source_language, target_language, translated_content_json, translated_title, translation_method, updated_at, user_id, version, workspace_id — não existe `language`.

**Correção.** knowledgeManagementService.ts:241: `.order('target_language')`.

**Refutador.** knowledgeManagementService.ts:241 `.order('language')` sobre kb_translations e :243 `if (error) throw error`. information_schema.columns de public.kb_translations (consultado agora) devolve 15 colunas — agent_id, article_id, created_at, id, reviewed, source_hash, source_language, target_language, translated_content_json, translated_title, translation_method, updated_at, user_id, version, workspace_id — não existe `language`, então o PostgREST responde 42703/400 em toda chamada. ArticleEditorPage.tsx:259-262 usa `data: translations = []` sem isError e :305-308 renderiza 'Nenhuma tradução. Use a IA para traduzir.'; :323-335 (incluindo 'Marcar como revisada') nunca aparece. A correção proposta (`.order('target_language')`) bate com o schema. Ressalva: kb_translations tem 0 linhas hoje, então o efeito visível atual é o mesmo do estado vazio legítimo.

### BCP: falha de leitura deixa a tela em "Carregando…" para sempre

`src/pages/BCPTestRunsPage.tsx:78`

**Defeito.** `load` (linhas 78-89) faz `setLoading(true)` e só chama `setLoading(false)` na linha 88, depois do `await Promise.all`. Não há try/catch/finally. Qualquer erro de `listBusinessSystems`/`listSystemTests` (RLS, rede, 500) rejeita a promise, a execução abandona a função e `loading` nunca volta a false — além de gerar unhandled rejection sem nenhuma mensagem ao usuário (não há toast de erro no caminho de leitura, só no de escrita, linha 121).

**O que o usuário vê.** Um usuário sem permissão em `business_systems`, ou com a rede caindo no meio, abre Testes de Continuidade e fica olhando "Carregando…" indefinidamente; o botão "Registrar Teste" continua clicável e o diálogo abre com o select de sistemas vazio, sem explicar por quê.

**Evidência.** src/pages/BCPTestRunsPage.tsx:79-88 `if (!workspaceId) return; setLoading(true); const [sys, r] = await Promise.all([...]); setSystems(...); setRuns(...); setLoading(false);` — nenhum try/catch em volta.

**Correção.** Envolver o corpo em `try { ... } catch (e) { toast.error('Falha ao carregar testes BCP', { description: ... }); } finally { setLoading(false); }`.

**Refutador.** src/pages/BCPTestRunsPage.tsx:78-89: `setLoading(true)` na 80, `await Promise.all` na 81-84 e `setLoading(false)` só na 88, sem try/catch/finally; `listBusinessSystems` faz `throw error` (src/services/bcpService.ts:72). O `void load()` da linha 92 não captura a rejeição e não há onError global de query (o QueryClient de src/App.tsx:169-187 só tem onError em `mutations`), nem ErrorBoundary alcança rejeição de promise. Render 205-210 fica no ramo "Carregando…". Único exagero: `listSystemTests` não erra (devolve 0 linhas), então o caminho de falha depende de `listBusinessSystems`.

### Browser Agent: erro de leitura vira "Nenhuma sessão ainda" e KPIs zerados

`src/pages/BrowserAgentPage.tsx:60`

**Defeito.** `useQuery` sem `isError` e com `data: sessions = []`. `listSessions` lança em erro (browserAgentService.ts:60), então falha de RLS/rede deixa `sessions` em `[]`: os 4 cartões (linhas 96-99) mostram 0 sessões, 0 completadas, 0 steps e $0.00, e o histórico diz "Nenhuma sessão ainda".

**O que o usuário vê.** Com o token expirado ou RLS negando `browser_sessions`, a tela apresenta "Custo total $0.00" e "Sessões totais 0" como se fosse medição, e sugere "Execute a primeira acima" para quem já tem dezenas de execuções. Como há `refetchInterval: 3000`, o erro se repete em silêncio.

**Evidência.** src/pages/BrowserAgentPage.tsx:60-64 `const { data: sessions = [] } = useQuery({ queryKey: ['browser-sessions'], queryFn: () => browserAgentService.listSessions(), refetchInterval: 3000 });` · :96-99 `const totalSessions = sessions.length; ... sessions.reduce((sum, s) => sum + s.cost_cents, 0)` · :327-330 `sessions.length === 0 ? ... 'Nenhuma sessão ainda. Execute a primeira acima.'` | src/services/browserAgentService.ts:60 `if (error) throw error;`

**Correção.** Ler `isError, error` do useQuery e renderizar um bloco de erro acima dos cartões, suprimindo o estado vazio e os KPIs quando `isError` (ou exibindo "—" em vez de 0).

**Refutador.** Conferi os dois lados. BrowserAgentPage.tsx:59-64 `const { data: sessions = [] } = useQuery({ ... refetchInterval: 3000 })` sem isError; :93-96 derivam totalSessions/completed/totalCostCents/totalSteps da lista, renderizados como KPIs em :120-164; :326-330 `sessions.length === 0 ? ... 'Nenhuma sessão ainda. Execute a primeira acima.'`. src/services/browserAgentService.ts:58 `if (error) throw error;` em listSessions. Sem onError global para queries (App.tsx:170-180 só tem staleTime/retry/refetchOnWindowFocus).

### Canary: toggle "Auto-promote" e "rollback automático" não existem — só estado local e texto

`src/pages/CanaryDeploymentsPage.tsx:59`

**Defeito.** A página se descreve como "Deploy gradual com rollback automático" (:198) e traz o card "Critérios de rollback automático" (:400) mais um botão "Auto-promote se canary saudável por > 30 min" que nasce **Ativado** (`useState(true)`, :59). `autoPromote` não é lido por mais nada: grep em `src/` e `supabase/` encontra o identificador apenas nas linhas 59, 340, 341 e 343 desta página. Não há cron, edge ou trigger que promova ou reverta: `avaliarCanary` só é chamado por esta mesma página (grep: src/lib/canary/criterios.ts, src/pages/CanaryDeploymentsPage.tsx e o teste).

**O que o usuário vê.** O dono abre a tela, vê "Auto-promote: Ativado" e os critérios de rollback com check verde, e sai confiando que um canary degradado volta atrás sozinho de madrugada. Nada acontece: a versão ruim segue recebendo a fatia de tráfego até alguém abrir a tela e clicar em Rollback.

**Evidência.** src/pages/CanaryDeploymentsPage.tsx:59 `const [autoPromote, setAutoPromote] = useState(true);`, :338-344 `<Button ... onClick={() => setAutoPromote(!autoPromote)}>{autoPromote ? 'Ativado' : 'Desativado'}</Button>`, :396-401 `<CardTitle ...>Critérios de rollback automático</CardTitle>`. Busca por `auto_promote|autoPromote|auto-promote` em src/ e supabase/: só as 4 linhas desta página.

**Correção.** Trocar o rótulo para "Critérios de rollback (avaliação manual)" e remover o toggle, ou persistir a escolha em `agents.config.canary.auto_promote` e implementar a avaliação num job — enquanto não houver job, o toggle não pode nascer Ativado.

**Refutador.** Conferi CanaryDeploymentsPage.tsx:59 `useState(true)`, :338-344 botão que só faz `setAutoPromote(!autoPromote)` e mostra 'Ativado', :396-401 card 'Critérios de rollback automático', :198 descrição 'Deploy gradual com rollback automático'. `grep -rn 'auto_promote|autoPromote|auto-promote' src/ supabase/ scripts/` devolve exatamente 4 linhas, todas desta página (59, 340, 341, 343) — não há cron, edge nem trigger. Não está coberto pelos docs: as entradas de /canary em docs/auditoria-2026-12-14/detalhe/{B2,B3b,D1,L80203}.md citam CanaryDeploymentsPage.tsx:17-20,28,33 como 'tela estática/só toast', linhas que hoje são imports do canaryService — a documentação está desatualizada em relação ao arquivo atual.

### Canary: a distribuição de tráfego mostrada não é a que está gravada

`src/pages/CanaryDeploymentsPage.tsx:86`

**Defeito.** `definirTrafegoCanary` grava o percentual em `agents.config.canary.traffic` (canaryService.ts:195-213), mas nada nunca lê esse valor de volta: ao recarregar, o slider é reposicionado por `percentualInicial`, que é a razão entre contagens de trace observadas (`criterios.ts:202-211`). O número grande em tela ("Canary v4: X%") passa a ser uma estatística de amostra apresentada como configuração vigente. Além disso `aplicarTrafego` atualiza o slider ANTES do await (:186) e, se a gravação falhar, mantém o valor novo na tela.

**O que o usuário vê.** O dono põe o canary em 50%, a gravação funciona, ele clica em Recarregar e a tela passa a mostrar "Canary v4: 3%" (a fatia de traces das últimas 24h), sem nada ter mudado no banco. No caminho inverso, se a gravação falhar, a tela mostra 50% com um toast de erro — e a decisão de promover é tomada sobre o número errado.

**Evidência.** src/pages/CanaryDeploymentsPage.tsx:86 `setCanaryTraffic([percentualInicial(canary, estavel)]);`, :185-192 `setCanaryTraffic([valor]); try { await definirTrafegoCanary(agentId, valor); } catch { toast.error(...) }`, :304/:308 `{canary ? 100 - canaryTraffic[0] : 100}%` / `{canary ? canaryTraffic[0] : 0}%`. Outro lado: src/services/canaryService.ts:208-212 `.update({ config: { ...config, canary: { ...canaryAtual, traffic: alvo } } })` — e nenhum leitor de `config.canary.traffic` em src/; src/lib/canary/criterios.ts:209 `const pct = Math.round((canary.total / total) * 100);`.

**Correção.** Ler `agents.config.canary.traffic` no `metricasPorVersao` (ou num getter novo) e usá-lo como valor do slider, deixando `percentualInicial` só como sugestão quando o campo não existir; e só aplicar `setCanaryTraffic` depois do await bem-sucedido.

**Refutador.** Confirmei os dois lados. Escrita: canaryService.ts:208-212 `.update({ config: { ...config, canary: { ...canaryAtual, traffic: alvo } } })`. Leitura: não existe — grep em src/ por leitores de `config.canary.traffic` não acha nenhum; o slider é reposicionado por CanaryDeploymentsPage.tsx:86 `setCanaryTraffic([percentualInicial(canary, estavel)])`, e percentualInicial (src/lib/canary/criterios.ts:201-211) é `Math.round((canary.total / total) * 100)` sobre contagem de traces — o próprio docstring diz 'Percentual inicial sugerido', mas a tela exibe o número como configuração vigente em :304/:308. Também confirmei :185-192: `setCanaryTraffic([valor])` antes do await, com só um toast de erro se a gravação falhar.

### Engenharia de Caos: falha de leitura trava a tela em "Carregando…" para sempre

`src/pages/ChaosExperimentsPage.tsx:70`

**Defeito.** `load()` chama `listChaosExperiments` sem try/catch e só desliga `loading` na linha 75. O service lança em qualquer erro (chaosService.ts:52). Com erro de RLS/rede, `setLoading(false)` nunca executa e a promise rejeitada morre no `void load()` da linha 79.

**O que o usuário vê.** Usuário sem acesso à tabela (ou com rede instável) abre /security/chaos-experiments: o cartão "Experimentos" fica em "Carregando…" indefinidamente, sem erro, sem retry, e os KPIs "Total" e "Ativos agora" exibem 0 como se fossem medição.

**Evidência.** Tela — src/pages/ChaosExperimentsPage.tsx:70-76: `setLoading(true); const data = await listChaosExperiments(workspaceId); setExperiments(data); setLoading(false);` e 207-208: `{loading ? (<p>Carregando…</p>)`. Service — src/services/chaosService.ts:46-53: `if (error) throw error;`.

**Correção.** Envolver em try/catch/finally: `finally { setLoading(false) }` e um estado de erro visível (toast + mensagem no card) em vez de 0.

**Refutador.** src/pages/ChaosExperimentsPage.tsx:70-76 — `setLoading(true); const data = await listChaosExperiments(workspaceId); setExperiments(data); setLoading(false);` sem try/catch/finally, disparado por `void load()` em 79; src/services/chaosService.ts:52 `if (error) throw error`. Render 207-210 só tem `loading ? 'Carregando…' : experiments.length === 0 ? ...`, e os KPIs 0 vêm de `stats` (83-89). Não há QueryErrorState nem retry nesta tela (não usa react-query). Confirmado.

### Caos: excluir/ligar experimento dá "Excluído" mesmo quando a RLS barra a operação

`src/pages/ChaosExperimentsPage.tsx:135`

**Defeito.** `remove()` apaga sem conferir linhas afetadas e emite `toast.success('Excluído')` sempre que não há erro (linhas 137-145). UPDATE/DELETE em `chaos_experiments` exigem `is_workspace_admin`; para um membro comum o PostgREST filtra as linhas pela policy, afeta 0 linhas e devolve sucesso. O mesmo vale para `toggle()` (120-133), que além disso não trata erro de `disableChaosExperiment`.

**O que o usuário vê.** Membro não-admin do workspace clica na lixeira, confirma, vê "Excluído" — e depois do `load()` o experimento continua na lista. No switch, o toggle volta sozinho ao estado anterior sem nenhuma mensagem.

**Evidência.** Tela — src/pages/ChaosExperimentsPage.tsx:137-145: `.delete().eq('id', id)` ... `if (error) { toast.error(...); return; } toast.success('Excluído');`. Banco (migration e produção): supabase/migrations/20260418104142_...sql:42-44 `CREATE POLICY "Admins can delete chaos experiments" ... USING (public.is_workspace_admin(auth.uid(), workspace_id))`. Toggle sem catch: linhas 121-122 `await disableChaosExperiment(exp.id);` com `if (error) throw error` em chaosService.ts:105.

**Correção.** Usar `.delete().eq('id', id).select('id')` (e `.select()` no update) e tratar `data.length === 0` como "sem permissão" com toast de erro; envolver `disableChaosExperiment` em try/catch.

**Refutador.** Tela: ChaosExperimentsPage.tsx:135-146 `.delete().eq('id', id)` sem `.select()`, `toast.success('Excluído')` quando não há error; toggle 120-133 chama `await disableChaosExperiment(exp.id)` sem try/catch (chaosService.ts:100-106 lança). Banco: `chaos_experiments_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `chaos_experiments_member_update` com o mesmo USING; a coluna `user_id` é nullable sem default e `createChaosExperiment` (chaosService.ts:81-93) grava `created_by`, não `user_id` → para não-admin o filtro da policy corta a linha, 0 linhas afetadas, sem erro. Ressalva na evidência do achado: a migration citada está errada — o texto `CREATE POLICY "Admins can delete chaos experiments" ... USING (public.is_workspace_admin(...))` está em supabase/migrations/20260417233026_dc3dfc7c-1b5d-4880-b111-d3000c55ff7f.sql:42-44, não em 20260418104142 (esse arquivo é de game_days). O defeito fica de pé pela policy medida em produção.

### Chaos Lab: três KPIs de resiliência são números fixos no código

`src/pages/ChaosLabPage.tsx:154`

**Defeito.** Os cards 'Impacto P95', 'Taxa de Erro' e 'Recuperação' não leem nenhuma métrica: são literais escolhidos por `activeExperiments.length > 0`. 'Recuperação 100%' é constante.

**O que o usuário vê.** Usuário dispara um experimento de caos para medir o impacto nos SLOs e lê '+420ms', '2.4%' e '100%' como se fossem a medição real do efeito da injeção. Sem experimento ativo lê 'Nominal' e '0.01%'. Nenhum desses números vem do sistema.

**Evidência.** src/pages/ChaosLabPage.tsx:157-158 `{activeExperiments.length > 0 ? "+420ms" : "Nominal"}`; :163-164 `{activeExperiments.length > 0 ? "2.4%" : "0.01%"}`; :169 `<p className="text-3xl font-black text-nexus-blue">100%</p>`. Nenhuma das três depende de query/service — o arquivo só importa listChaosExperiments/create/disable (linhas 12-20).

**Correção.** Ou ligar os três cards a uma medição real (p95/taxa de erro de agent_usage ou dos traces na janela do experimento), ou remover os cards. Enquanto não houver fonte, não exibir número.

**Refutador.** ChaosLabPage.tsx:157-158 `{activeExperiments.length > 0 ? "+420ms" : "Nominal"}`, :163-164 `{... ? "2.4%" : "0.01%"}` e :169 `<p ...>100%</p>` — literais sob os rótulos 'Impacto P95', 'Taxa de Erro' e 'Recuperação'. Li o arquivo inteiro: os únicos imports de dados são listChaosExperiments/createChaosExperiment/disableChaosExperiment/disableAllChaos (:12-20) e o único estado remoto é `experiments` (:38, :53-54); nenhum dos três cards depende de query. Não é 'não implementado de propósito' sinalizado: não há badge de mock nem aviso. Não está documentado: docs/auditoria-estado-2026-08/01-frontend-paginas.md:49 marca ChaosLabPage como IMPLEMENTADO_TOTAL e a lista de telas que fingem dado em ESTADO-ATUAL.md §5.2 não inclui esta página. É o único achado do lote cujo efeito é visível agora mesmo (sem experimento ativo a tela já afirma 'Taxa de Erro 0.01%' e 'Recuperação 100%').

### Retry do chat apaga do banco a própria mensagem reenviada

`src/pages/ChatWithAgentPage.tsx:461`

**Defeito.** ChatWithAgentPage.tsx:461 chama `deleteMessagesAfter(threadId, target.timestamp)`, mas `target.timestamp` de uma mensagem enviada na sessão atual é o relógio do CLIENTE no momento do envio (ChatWithAgentPage.tsx:374 `const timestamp = Date.now()`), capturado ANTES do upload e do insert. O serviço traduz isso em `.gt('created_at', ...)` (chatThreadService.ts:234) contra `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` (migration 20260728131430...sql:37), que é hora do SERVIDOR e sempre posterior. Resultado: o filtro inclui a própria linha do usuário, que é apagada junto com a resposta quebrada (e os filhos, por `parent_id ... ON DELETE CASCADE`, mesma migration L29). Em seguida a tela aponta `lastPersistedIdRef.current = msgId` (L459) para uma linha já apagada, então o `appendMessage` da nova resposta cai em violação de FK e volta `null` silenciosamente (chatThreadService.ts:205).

**O que o usuário vê.** Usuário manda uma pergunta, a resposta falha, ele clica em "tentar novamente". A tela mostra pergunta e resposta nova normalmente; ao recarregar a página (ou abrir em outro dispositivo) a pergunta E a resposta sumiram da conversa.

**Evidência.** src/pages/ChatWithAgentPage.tsx:459-461 `lastPersistedIdRef.current = msgId;` / `await deleteMessagesAfter(threadId, target.timestamp);` + src/pages/ChatWithAgentPage.tsx:374 `const timestamp = Date.now();` | src/services/chatThreadService.ts:228-234 `.delete().eq('thread_id', threadId).gt('created_at', new Date(createdAtMs).toISOString())` | supabase/migrations/20260728131430_3ddbcf0f-e975-401a-bacc-cd7d14132ed0.sql:37 `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`

**Correção.** Passar o alvo por id, não por tempo: trocar `deleteMessagesAfter(threadId, createdAtMs)` por uma deleção baseada no `created_at` lido do banco para `msgId` (subselect) ou por `.gt('created_at', (select created_at from chat_messages where id = msgId))`; no mínimo, usar o `created_at` que veio de `fetchMessages` em vez de `Date.now()` do cliente.

**Refutador.** Conferi os dois lados. ChatWithAgentPage.tsx:461 `await deleteMessagesAfter(threadId, target.timestamp)` e :459 `lastPersistedIdRef.current = msgId`; o timestamp de mensagem enviada na sessão vem de :374 `const timestamp = Date.now()`, capturado ANTES do upload e do insert (o insert é só em :421). chatThreadService.ts:228-235 traduz em `.delete().eq('thread_id',...).gt('created_at', new Date(createdAtMs).toISOString())` e a coluna é hora do servidor: migration 20260728131430...sql:37 `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`; :29 confirma `parent_id ... ON DELETE CASCADE`. Logo a própria linha do usuário cai no filtro e some junto com a resposta. Dois reparos ao achado: (a) o 'sempre posterior' não é garantido — depende do relógio do cliente não estar adiantado em relação ao servidor mais do que a latência do upload+insert; (b) mensagem vinda do histórico não é afetada, porque rowToMessage (chatThreadService.ts:69-75) usa `created_at` do banco. O encadeamento seguinte também confere: msgId apagado → appendMessage viola FK e devolve null em silêncio (:203-208).

### Falha de carga vira "Custos dentro do esperado ✅"

`src/pages/CostAnomaliesPage.tsx:87`

**Defeito.** O useQuery de CostAnomaliesPage.tsx:28-35 não lê `isError`. `listAlerts` lança em qualquer erro (costAnomalyService.ts:35 `if (error) throw error;`), então `alerts` fica `undefined` e o ramo `!alerts || alerts.length === 0` (linha 87) renderiza o cartão verde de sucesso.

**O que o usuário vê.** RLS de `cost_alerts` nega, o token expira ou a rede cai: o dono abre Anomalias de Custo e lê "Sem anomalias detectadas / Custos dentro do esperado ✅" com check verde. Nenhum aviso de erro. Um spike real de gasto fica invisível porque a tela afirma o contrário do que mediu.

**Evidência.** src/pages/CostAnomaliesPage.tsx:28 `const { data: alerts, isLoading } = useQuery({` (sem isError) · :87 `) : !alerts || alerts.length === 0 ? (` · :90-93 `<CheckCircle2 className="h-12 w-12 text-success ..." /> ... "Sem anomalias detectadas" ... "Custos dentro do esperado ✅"` | src/services/costAnomalyService.ts:34-36 `const { data, error } = await q; if (error) throw error;`

**Correção.** Pegar `isError, error` do useQuery e, antes do ramo vazio, renderizar um cartão destrutivo com a mensagem do erro (mesmo padrão já usado em KnowledgeGraphPage.tsx:116-128). O estado vazio só pode aparecer com `!isError`.

**Refutador.** Conferi os dois lados. src/pages/CostAnomaliesPage.tsx:28 `const { data: alerts, isLoading } = useQuery({` — não desestrutura isError; :87 `) : !alerts || alerts.length === 0 ? (` e :90-93 cartão com CheckCircle2 text-success + "Sem anomalias detectadas" / "Custos dentro do esperado ✅". src/services/costAnomalyService.ts:34-35 `const { data, error } = await q; if (error) throw error;` → em erro `alerts` fica undefined e cai no mesmo ramo do vazio. Não há rede de segurança: o queryClient (src/App.tsx:169-188) só define onError para mutations, nada para queries, e não usa throwOnError, então o ErrorBoundary não captura. Corrigi a gravidade para alto (tela de leitura, sem perda de dado).

### Simulação E2EE reporta "Round-trip AES-GCM: íntegro" quando a verificação foi desligada

`src/pages/E2EESimulationPage.tsx:210`

**Defeito.** e2eeSimulationService.ts:165 inicializa `let cryptoRoundTripOk = true` e só entra no bloco de verificação `if (opts.cryptoRoundTrip)` (linha 167). Com o Switch desligado nada é cifrado/decifrado, mas o resumo volta `cryptoRoundTripOk: true` e `cryptoDetail: undefined`. A página então pinta o Alert em verde com ShieldCheck e, por causa do `??` da linha 220, exibe a frase afirmativa padrão. O toast de sucesso (página:69-70) também depende desse mesmo booleano.

**O que o usuário vê.** Auditor abre /super-cerebro/e2ee-simulacao, desliga "Round-trip AES-GCM" (para rodar mais rápido), clica "Rodar simulação" e lê: "Round-trip AES-GCM: íntegro — Bundle cifrado → decifrado com sucesso; contagem e ordem de notas preservadas", além de "Todos os N cenários passaram". Nenhum byte foi cifrado. É medição inexistente apresentada como aprovação, na tela cuja razão de existir é auditar criptografia.

**Evidência.** src/services/e2eeSimulationService.ts:165-167 `let cryptoRoundTripOk = true; let cryptoDetail: string | undefined; if (opts.cryptoRoundTrip) {` | src/pages/E2EESimulationPage.tsx:210-222 `<Alert variant={summary.cryptoRoundTripOk ? "default" : "destructive"}> ... <AlertTitle>Round-trip AES-GCM: {summary.cryptoRoundTripOk ? "íntegro" : "falhou"}</AlertTitle><AlertDescription>{summary.cryptoDetail ?? "Bundle cifrado → decifrado com sucesso; ..."}</AlertDescription>`

**Correção.** Tipar como `cryptoRoundTripOk: boolean | null` (null = não executado) e, na página, renderizar o Alert em estado neutro com "não verificado nesta execução" quando for null; o toast de sucesso deve deixar de afirmar integridade nesse caso.

**Refutador.** e2eeSimulationService.ts:165-167 `let cryptoRoundTripOk = true; let cryptoDetail: string | undefined; if (opts.cryptoRoundTrip) {` e :224-225 devolve esses valores sem distinguir "não executado". Com o Switch da página (E2EESimulationPage.tsx:129) desligado, nada é cifrado e mesmo assim :210-222 renderiza Alert `variant="default"` com ShieldCheck, título "Round-trip AES-GCM: íntegro" e, pelo `??` da :220, a frase afirmativa "Bundle cifrado → decifrado com sucesso". O toast de :69-70 usa o mesmo booleano.

### Snapshots Forenses: falha de leitura vira "nenhuma adulteração" com cards zerados

`src/pages/ForensicSnapshotsPage.tsx:57`

**Defeito.** A query descarta o estado de erro (`const { data, isLoading } = useQuery(...)`, linha 57) embora o queryFn lance (`if (error) throw error`, linha 69). Com a query em erro, `data` é undefined → `snapshots = []` e `chainStats = {total:0, valid:0, broken:0}`, o que produz a tabela vazia "Nenhum snapshot forense registrado ainda" e, pior, o card "Elos quebrados: 0 — possível adulteração" sem o Alert destrutivo.

**O que o usuário vê.** Auditor sem permissão de RLS (ou com a rede caindo) abre a tela de trilha forense e lê: total 0, elos válidos 0, elos quebrados 0 — isto é, "a cadeia está íntegra, não há o que investigar". Nenhum indício de que a consulta falhou. Para compliance SOC2/ISO isso é um registro falso de verificação.

**Evidência.** src/pages/ForensicSnapshotsPage.tsx:57 `const { data, isLoading } = useQuery({`; 69 `if (error) throw error;`; 74-75 `const snapshots = data?.rows ?? []`; 140-146 `{chainStats.broken}` com legenda `possível adulteração`; 195-201 estado vazio "Nenhum snapshot forense registrado ainda.".

**Correção.** Adicionar `isError, error` à destruturação e, quando `isError`, substituir cards e tabela por um `<Alert variant="destructive">` com a mensagem do erro, em vez de mostrar zeros.

**Refutador.** src/pages/ForensicSnapshotsPage.tsx:57 `const { data, isLoading } = useQuery({` — `isError`/`error` nunca são desestruturados em todo o arquivo; o queryFn lança em :69 `if (error) throw error;`; :74-75 `const snapshots = data?.rows ?? []` e o `chainStats` retorna `{ total: 0, valid: 0, broken: 0 }` quando `!data` (:78-80). Render: o card imprime `{chainStats.broken}` com a legenda `possível adulteração` (:140-146) e o Alert destrutivo só aparece com `chainStats.broken > 0` (:150), então erro = "cadeia íntegra"; a tabela cai em "Nenhum snapshot forense registrado ainda." (:195-201). O QueryClient não compensa: src/App.tsx:169-181 não usa `throwOnError`, e o ErrorBoundary de `SafePage` (:189-195) só pega throw de render.

### Janelas de Congelamento: erro de leitura é apresentado como "nenhum congelamento em vigor"

`src/pages/FreezeWindowsPage.tsx:86`

**Defeito.** O `useQuery` das linhas 86-90 não expõe `isError`. Quando `listFreezeWindows` lança (freezeWindowService.ts:39), `windows` fica `undefined`, `stats` zera (95-101), o alerta "Congelamento em vigor" some (164) e aparece "Nenhuma janela configurada" (176-185) com os quatro KPIs em 0.

**O que o usuário vê.** Com a leitura falhando (RLS, rede ou workspace errado), quem abre /governance/freeze-windows durante uma Black Friday congelada lê "Nenhuma janela configurada" e "Ativas: 0" — exatamente a informação inversa da real, sem nenhum aviso de falha, e pode liberar um deploy.

**Evidência.** src/pages/FreezeWindowsPage.tsx:86-90 (`const { data: windows, isLoading } = useQuery({...})` — sem `isError`), 164 `{stats.active > 0 && (<Alert>...Congelamento em vigor`, 176-179 `{stats.total === 0 && !isLoading && (<Alert><AlertTitle>Nenhuma janela configurada</AlertTitle>`; service src/services/freezeWindowService.ts:39 `if (error) throw error;`.

**Correção.** Ler `isError`/`error` do `useQuery` e, em caso de erro, mostrar um Alert destrutivo ("não foi possível verificar as janelas") em vez do estado vazio e dos KPIs zerados.

**Refutador.** src/pages/FreezeWindowsPage.tsx:86-90 `const { data: windows, isLoading } = useQuery(...)` — sem isError/error; 164 `{stats.active > 0 && (<Alert>...Congelamento em vigor`; 176-185 `{stats.total === 0 && !isLoading && (<Alert><AlertTitle>Nenhuma janela configurada`; KPIs 192-212 vêm de `stats` (95-101). Service src/services/freezeWindowService.ts:39 `if (error) throw error`. O retry global (src/App.tsx:174-178, 2 tentativas) só adia: esgotado, data fica undefined e a tela afirma o inverso do real, sem QueryErrorState nesta página. Confirmado.

### Game Days fica em "Carregando…" eterno quando a consulta falha

`src/pages/GameDaysPage.tsx:77`

**Defeito.** `load()` não tem try/catch e `listGameDays` lança em qualquer erro (gameDayService.ts:78). A exceção aborta antes de `setLoading(false)` (GameDaysPage.tsx:82). O mesmo acontece quando `workspaceId` não resolve: `if (!workspaceId) return;` (:78) sai antes de desligar o spinner, e `getWorkspaceId` lança `Workspace not found` (agentService.ts:76).

**O que o usuário vê.** Usuário sem workspace, ou com falha de RLS/rede na tabela `game_days`, abre a tela: os cartões mostram 0/0/0/0 e o card Simulações fica em "Carregando…" indefinidamente, sem erro e sem botão de recarregar.

**Evidência.** src/pages/GameDaysPage.tsx:77-83 `const load = useCallback(async () => { if (!workspaceId) return; setLoading(true); const data = await listGameDays(workspaceId); setGameDays(data); setLoading(false); }` · src/services/gameDayService.ts:78 `if (error) throw error;` · src/lib/agentService.ts:76 `if (workspaces.length === 0) throw new Error('Workspace not found');`

**Correção.** Envolver em try/catch/finally com `setLoading(false)` no finally e estado de erro na tela (ou migrar para `useQuery` e tratar `isError`).

**Refutador.** GameDaysPage.tsx:77-83: `load` sem try/catch; gameDayService.ts:78 `if (error) throw error` dentro do laço de paginação, então a exceção aborta antes de :82 `setLoading(false)`, com `loading` iniciado em true (:67) e o render preso em 'Carregando…' (:215-216). Não há rede de proteção: App.tsx:169-188 define retry e onError só para mutations — queries não têm onError nem throwOnError, e ErrorBoundary não pega rejeição assíncrona de efeito. O segundo caminho também confere: :78 `if (!workspaceId) return;` sai antes de desligar o spinner e agentService.ts:76 lança 'Workspace not found'.

### "Concluir" grava scorecard de Game Day com nota 0 inventada

`src/pages/GameDaysPage.tsx:125`

**Defeito.** O botão Concluir chama `completeGameDay` com valores fixos `runbook_followed: false`, `gaps_found: []`, `score: 0`, `retrospective: ""` — sem nenhum formulário. O serviço grava isso na RPC `complete_game_day` (gameDayService.ts:164-170), que persiste o scorecard.

**O que o usuário vê.** Facilitador termina a simulação e clica "Concluir". A tela diz "Status atualizado" e o scorecard do Game Day fica registrado com nota 0, runbook não seguido e retrospectiva vazia — dado que ninguém informou, apresentado depois como resultado medido do exercício.

**Evidência.** src/pages/GameDaysPage.tsx:125-131 `await completeGameDay({ game_day_id: id, runbook_followed: false, gaps_found: [], score: 0, retrospective: "" });` · src/services/gameDayService.ts:164-170 `supabaseExternal.rpc('complete_game_day', { p_runbook_followed: input.runbook_followed, p_gaps_found: input.gaps_found, p_score: input.score, ... })`

**Correção.** Abrir o diálogo de retrospectiva (nota, gaps, runbook seguido) antes de chamar `completeGameDay`, ou mandar o botão para `/observability/game-days/:id/live`, que é onde o preenchimento existe.

**Refutador.** GameDaysPage.tsx:125-131 chama completeGameDay com `runbook_followed: false, gaps_found: [], score: 0, retrospective: ""` literais, sem nenhum formulário; gameDayService.ts:164-170 repassa isso para a RPC `complete_game_day`. Não é 'não implementado de propósito': o formulário real existe em GameDayLivePage.tsx:347-382 (slider de score com default 7, gaps, retrospectiva) e chama completeGameDay com os valores informados em :153-158. O botão 'Concluir' (:263-266) só aparece em status running, e depois a tela mostra 'Status atualizado' (:143).

### On-call: falha ao carregar vira 'Ninguém escalado para o momento atual'

`src/pages/OncallPage.tsx:43`

**Defeito.** O catch do carregamento só chama `logger.error`; `entries` e `current` ficam vazios e a tela renderiza os estados vazios como se a escala estivesse realmente vazia. Não há toast nem retry.

**O que o usuário vê.** Durante um incidente, com falha de RLS/rede na view oncall_schedule_safe ou na RPC get_current_oncall, a página responde 'Ninguém escalado para o momento atual.' e 'Nenhum plantão configurado.' — quem está de plantão existe no banco, mas quem abre a tela conclui que ninguém responde.

**Evidência.** src/pages/OncallPage.tsx:40-43 `const [list, now] = await Promise.all([listOncall(wid), getCurrentOncall(wid)]); ... catch (e) { logger.error('load oncall failed', e); }`; :112-113 `current.length === 0 ? 'Ninguém escalado para o momento atual.'`; :135 `'Nenhum plantão configurado.'`. Os dois services fazem throw em erro: src/services/incidentService.ts:126 e :132. Não há onError global de queries (src/App.tsx:169-188 só define onError para mutations).

**Correção.** Guardar o erro em estado no catch e trocar o estado vazio por uma mensagem de falha com botão 'tentar de novo'; `refresh` (linha 48) também precisa de catch.

**Refutador.** OncallPage.tsx:40-44: `const [list, now] = await Promise.all([listOncall(wid), getCurrentOncall(wid)]); ... catch (e) { logger.error('load oncall failed', e); } finally { setLoading(false); }` — nenhum estado de erro, nenhum toast. :112-113 'Ninguém escalado para o momento atual.' e :135 'Nenhum plantão configurado.' são os mesmos retornos do caso vazio. Os dois services propagam: incidentService.ts:126 (view oncall_schedule_safe) e :132 (rpc get_current_oncall). Não existe onError global de query — App.tsx:169-188 define onError só em `mutations` (:181-186) e nenhum `throwOnError`, então o ErrorBoundary de SafePage (:191-197) não pega isso. Ressalva ao achado: `refresh` (:48-53) é sempre chamado de dentro de try/catch (:71 em handleAdd, :77 em handleDelete), então o catch que falta ali já está coberto.

### Oráculo: sem a permissão `oracle.write` a aba Pesquisar abre vazia, sem dizer por quê

`src/pages/OraclePage.tsx:119`

**Defeito.** `<AccessControl permission="oracle.write">` envolve o `DeepResearchPanel` sem `fallback`. O componente devolve `null` tanto enquanto o RBAC carrega quanto quando a permissão é negada (AccessControl.tsx:42-54: `if (loading) { ... return null; }` e `return <>{fallback}</>` com `fallback = null`). O botão de destaque "Deep Research" no topo (:54-61) leva justamente a essa aba.

**O que o usuário vê.** Um usuário sem `oracle.write` clica no botão roxo "Deep Research" e cai numa aba que só tem o histórico de pesquisas — sem campo, sem botão, sem mensagem de acesso negado. Ele conclui que a funcionalidade está quebrada e abre chamado.

**Evidência.** src/pages/OraclePage.tsx:119-121 `<AccessControl permission="oracle.write"><DeepResearchPanel onReportChange={setReport} /></AccessControl>`. Outro lado: src/components/rbac/AccessControl.tsx:38 `{ permission, mode = 'any', children, fallback = null, showLoading = false }`, :42-47 `if (loading) { if (showLoading) {...} return null; }`, :53 `return <>{fallback}</>;`.

**Correção.** Passar `fallback={<Card className="p-4 text-body-sm">Seu perfil não tem permissão de pesquisa profunda (oracle.write).</Card>}` e `showLoading` para o estado de carregamento.

**Refutador.** Confirmado e pior do que o relatado. Código: OraclePage.tsx:119-121 `<AccessControl permission="oracle.write">` sem fallback; AccessControl.tsx:38 (`fallback = null, showLoading = false`), :42-47 (loading → null) e :53 (`return <>{fallback}</>`); o botão de destaque 'Deep Research' (:54-61) leva a essa aba. Medi a produção: a tabela `permissions` não tem sequer a linha `oracle.write` (só oracle.query/configure/history) e nenhum dos 6 papéis a concede — e useRBAC.ts:100-105 só libera por atalho quando `role === 'workspace_admin'`. Ou seja, a aba Pesquisar abre vazia hoje para todo usuário que não seja workspace_admin, não num cenário hipotético. Severidade mantida em alto.

### Findings de pentest: "Carregando…" eterno para quem não é dono do workspace

`src/pages/PentestFindingsPage.tsx:68`

**Defeito.** `loading` nasce `true` (PentestFindingsPage.tsx:43) e só é desligado dentro do `finally` de `load()` (L64). O efeito L68-76 só chama `load(wsId)` quando `wsId` é verdadeiro, e `getWorkspaceIdForUser` devolve `null` quando o usuário não é `owner_id` de nenhum workspace (workspaceContextService.ts:24-32 `.eq('owner_id', userId).maybeSingle()` → `data?.id ?? null`) e LANÇA quando a consulta falha (L33-35 `wrapErr`). O `.then(...)` da página não tem `.catch`, então nos dois casos ninguém desliga `loading`.

**O que o usuário vê.** Um membro do workspace (não o dono) abre /security/pentest-findings e fica para sempre em "Carregando…", sem mensagem de erro nem de permissão. Mesmo resultado se a consulta a `workspaces` falhar por RLS/rede.

**Evidência.** src/pages/PentestFindingsPage.tsx:43 `const [loading, setLoading] = useState(true);` e L68-76 `getWorkspaceIdForUser(user.id).then((wsId) => { if (wsId) { setWorkspaceId(wsId); load(wsId); } });` (sem catch, sem else) | src/services/workspaceContextService.ts:24-35 `return data?.id ?? null;` … `catch (e) { wrapErr('getWorkspaceIdForUser', e, { userId }); }`

**Correção.** Adicionar `else setLoading(false)` quando `wsId` for nulo e `.catch(() => { setLoading(false); toast.error(...) })` no `then`, com estado de erro/sem-workspace na tela.

**Refutador.** Confirmado nas linhas citadas. PentestFindingsPage.tsx:43 `useState(true)`; :63-64 o único `setLoading(false)` está no `finally` de `load()`; :68-76 `getWorkspaceIdForUser(user.id).then((wsId) => { if (wsId) {...} })` — sem `else`, sem `.catch`. workspaceContextService.ts:24-35 devolve `data?.id ?? null` quando ninguém é `owner_id` e relança via `wrapErr` quando a consulta falha. Acrescento um caso que o achado não viu e que agrava: `.maybeSingle()` (:30) também erra quando o usuário é dono de MAIS DE UM workspace (PGRST116), caindo no mesmo rejeite não tratado. Não há rede de proteção: não é useQuery (logo nenhum QueryErrorState/retry do QueryClient) e ErrorBoundary não captura rejeição de promessa. Tela fica travada no spinner, sem saída.

### Performance: erro da RPC vira "Nenhum alerta nos últimos 7 dias 🎉"

`src/pages/PerformancePage.tsx:111`

**Defeito.** O useQuery dos alertas não trata isError: com `data = []` por padrão e isLoading já falso, qualquer falha (rede, RLS, RPC indisponível) cai no ramo de lista vazia, que é uma mensagem verde afirmativa. Pior: a RPC `get_slow_query_alerts_history` não levanta erro para quem não é admin — ela embute `AND public.is_workspace_admin(auth.uid())` no WHERE e devolve zero linhas. A rota, porém, é liberada por `security.write`, que não é o mesmo portão. Quem entra com security.write sem ser admin de workspace vê sempre "nenhum alerta".

**O que o usuário vê.** Usuário com permissão security.write (não admin do workspace) abre /security/performance e lê "Nenhum alerta nos últimos 7 dias. 🎉" com o banco cheio de alertas de query lenta. Decide que não há problema de performance com base numa tela que nunca mediu nada. O mesmo texto aparece se a RPC falhar por rede.

**Evidência.** src/pages/PerformancePage.tsx:55-63 `const { data: alerts = [], isLoading, refetch, isFetching } = useQuery({ ... queryFn: async () => { const { data, error } = await supabase.rpc('get_slow_query_alerts_history' ...); if (error) throw error; ...} })` (sem isError) e :111-113 `{!isLoading && alerts.length === 0 && (<p className="text-nexus-emerald">Nenhum alerta nos últimos 7 dias. 🎉</p>)}` → supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:3002-3008 `SELECT ... FROM public.security_alerts a WHERE a.category = 'performance.slow_query' AND ... AND public.is_workspace_admin(auth.uid())` → src/App.tsx:706-709 `path="/security/performance"` com `<ProtectedRoute permission="security.write">`.

**Correção.** Usar isError do useQuery e trocar o estado vazio por erro explícito ("não foi possível ler os alertas"); na RPC, levantar exceção para não-admin (como explain_query_plan faz) em vez de filtrar silenciosamente, para que vazio signifique vazio.

**Refutador.** src/pages/PerformancePage.tsx:55-63 desestrutura `{ data: alerts = [], isLoading, refetch, isFetching }` — sem isError — e :111-113 `{!isLoading && alerts.length === 0 && (<p className="text-nexus-emerald">Nenhum alerta nos últimos 7 dias. 🎉</p>)}`. O defaultOptions do QueryClient (src/App.tsx:169-188) só tem onError para `mutations`, não para `queries`, então nada cobre essa falha. A RPC confere: 20261126230000...sql:2988-3009 tem `AND public.is_workspace_admin(auth.uid())` dentro do WHERE (filtra em silêncio) enquanto explain_query_plan, logo abaixo (:3024), faz `RAISE EXCEPTION 'forbidden: admin required'`. A rota é liberada por outro portão: src/App.tsx:706-710 `path="/security/performance"` com `<ProtectedRoute permission="security.write">`. Mais grave do que o achado diz: a sobrecarga de 1 argumento (20260721222207...sql:25) testa `user_roles.role_key = 'workspace_admin'`, e 20261202210000_is_workspace_admin_fonte_unica.sql registra que esse ramo foi retirado da função de 2 argumentos por carregar valores praticamente inexistentes — ou seja, a lista tende a vir vazia até para o dono.

### Publicar postmortem segue adiante mesmo quando o Salvar falhou, e anuncia "Publicado"

`src/pages/PostmortemEditorPage.tsx:121`

**Defeito.** handleSave (linhas 92-115) captura o erro em `catch` e NÃO relança. handlePublish (linha 121) faz `await handleSave()` e, como a promessa resolve mesmo em falha, prossegue para `publishPostmortem` e mostra `toast.success(\`Publicado — ${r.action_items} ações\`)`. A RPC `publish_postmortem` valida summary/root_cause lidos do BANCO (migration 20261204180000, linhas 247-256), então ela aprova a publicação com o conteúdo antigo enquanto as edições da tela se perderam.

**O que o usuário vê.** Autor edita resumo, causa raiz e timeline, clica "Publicar". O update falha (RLS, constraint, rede): aparece um toast de erro que some em segundos e logo em seguida o toast verde "Publicado — 3 ações". O postmortem fica publicado e imutável com o texto antigo; o `load()` da linha 124 recarrega o estado do banco e apaga da tela tudo que o autor escreveu.

**Evidência.** src/pages/PostmortemEditorPage.tsx:110-114 `} catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }` (sem `throw`) | :120-124 `await handleSave(); const r = await publishPostmortem(pm.id); toast.success(\`Publicado — ${r.action_items} ações\`); await load();`

**Correção.** Extrair um `salvar()` que relança o erro (ou retorna boolean) e, em handlePublish, abortar antes do publish: `const ok = await salvar(); if (!ok) return;`.

**Refutador.** PostmortemEditorPage.tsx:110-114 o catch de handleSave só faz `toast.error` e não relança; :121-124 `await handleSave(); const r = await publishPostmortem(pm.id); toast.success(...); await load();`. Conferi a RPC: migration 20261204180000…sql:240-257 lê `SELECT * INTO v_pm FROM postmortems` e valida `v_pm.summary`/`v_pm.root_cause` do BANCO, publicando com o conteúdo antigo; o `load()` da :124 reescreve o estado da tela com o que está no banco, apagando as edições.

### Botão "Publicar" do post-mortem burla o gate do banco (publish_postmortem)

`src/pages/PostmortemsPage.tsx:154`

**Defeito.** PostmortemsPage.tsx:154-158 publica com `supabase.from('postmortems').update({ status: 'published', published_at: ... })` direto na tabela, em vez de chamar a RPC `publish_postmortem`, que é quem valida a publicação: resumo com ≥10 caracteres, root cause com ≥10 caracteres e pelo menos 1 action item. A policy "author or admin update postmortems" permite esse UPDATE direto, então o caminho da tela funciona e grava `published` sem nenhuma dessas condições.

**O que o usuário vê.** Usuário cria um post-mortem só com título (resumo, root cause e ações vazios — o diálogo de criação nem pede ação), clica em "Publicar", recebe "Publicado" e o documento entra no KPI "Publicados" como post-mortem revisado, sem causa raiz nem nenhuma ação de follow-up.

**Evidência.** src/pages/PostmortemsPage.tsx:154-158 `.from("postmortems").update({ status: "published", published_at: new Date().toISOString() }).eq("id", id)` | supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:1213-1223 `IF v_pm.summary IS NULL OR length(trim(v_pm.summary)) < 10 THEN RAISE EXCEPTION 'summary required (min 10 chars)'` … `IF v_action_count < 1 THEN RAISE EXCEPTION 'at least 1 action item required'` | supabase/migrations/20260418122307_29b4ef1a-a934-4d96-8c77-694968072357.sql:42 `CREATE POLICY "author or admin update postmortems"`

**Correção.** Trocar o update direto por `supabase.rpc('publish_postmortem', { p_postmortem_id: id })` e exibir a mensagem de exceção no toast de erro.

**Refutador.** PostmortemsPage.tsx:154-158 é exatamente `.from("postmortems").update({ status: "published", published_at: ... }).eq("id", id)` — nenhuma chamada de RPC na página (grep publish_postmortem no src só acha src/services/postmortemService.ts:127, que a página não importa). A RPC existe e valida: migration 20261126230000...sql:1196 CREATE FUNCTION, com `summary < 10` → exception, `root_cause < 10` → exception e `v_action_count < 1` → exception (bloco :1212-1223). A policy que libera o UPDATE direto está em 20260418122307...sql:42 `CREATE POLICY "author or admin update postmortems"` (linha exata confere). Procurei trigger de validação em postmortems: só `trg_postmortems_updated_at` (20260418122307:56-57), nada que barre o status. E o diálogo de criação (:300-355) só pede título/origem/severidade/resumo/root cause/lições — nenhum action item —, então publicar vazio é alcançável pela UI.

### Prompt Editor: números de qualidade e impacto são fixos no código e aparecem como medição

`src/pages/PromptEditorPage.tsx:333`

**Defeito.** Cards de "Quality Guardrails", "Neural Tokens" e "Impacto Estimado" exibem valores literais que não vêm de nenhuma fonte: 92% de "Fidelidade de Instrução", 85% de "Otimização de Contexto", 0.84 de "Density Score", "+12.4% Precisão" e "1.2x Otimizado". Só "Clareza Semântica" é calculada (scorePercent, por heurística de palavras-chave). O badge do modelo de embedding também é literal.

**O que o usuário vê.** O dono abre qualquer prompt de qualquer agente e lê sempre 92% de fidelidade, 85% de otimização e "+12.4% Precisão" ao comparar duas versões. Apaga o prompt inteiro, salva de novo: os mesmos números continuam. Ele decide publicar a versão nova por causa de um ganho de precisão que ninguém mediu.

**Evidência.** src/pages/PromptEditorPage.tsx:333-334 `{ label: 'Fidelidade de Instrução', value: 92, ... }, { label: 'Otimização de Contexto', value: 85, ... }`; :362 `<p className="text-title-sm font-black">0.84</p>` sob "Density Score"; :574 `<span ...>+12.4% Precisão</span>` sob "Impacto Estimado"; :583 `<span ...>1.2x Otimizado</span>` sob "Densidade de Tokens"; :299 `text-embedding-3-small` fixo. Contraste com o único valor real: :165-167 `const scorePercent = Math.round((scoreItems.filter(([, v]) => v).length / scoreItems.length) * 100)`.

**Correção.** Remover os cards com valor fixo (ou marcá-los explicitamente como indisponíveis) até existir cálculo real; manter apenas o score derivado de computeScore.

**Refutador.** Abri cada linha. src/pages/PromptEditorPage.tsx:333-334 `{ label: 'Fidelidade de Instrução', value: 92 }, { label: 'Otimização de Contexto', value: 85 }` dentro do card "Quality Guardrails" (:322-324), renderizados como `{m.value}%` + Progress; :362 `<p className="text-title-sm font-black">0.84</p>` sob "Density Score"; :574 `+12.4% Precisão` sob "Impacto Estimado" e :583 `1.2x Otimizado` sob "Densidade de Tokens", ambos no painel de diff entre versões; :299 Badge fixo `text-embedding-3-small`. O único valor derivado é :165-167 `scorePercent` (heurística de palavras-chave) e `System Tokens` = content.length/4 (:357). Nenhum vem de consulta. Mantenho alto: é número apresentado como medição em tela de decisão, exatamente o que AGENTS.md trata como regra dura.

### Fórum público: slug inexistente ou falha de leitura trava em "Carregando..." para sempre

`src/pages/PublicForumPage.tsx:38`

**Defeito.** PublicForumPage.tsx:32-43 só distingue "tem hc" de "não tem": sem `isError`/`isLoading`, qualquer resultado nulo vira spinner eterno. `getHelpCenterBySlug` (knowledgeManagementService.ts:45-53) devolve `null` via `.maybeSingle()` quando o slug não existe OU quando `is_published` é false, e lança em erro de rede/RLS — os três casos caem no mesmo `Carregando...`. O mesmo padrão se repete em ThreadView (linha 222) para thread apagada/não publicada.

**O que o usuário vê.** Visitante abre um link de fórum com slug errado, ou de um Help Center que foi despublicado (algo que a própria Gestão de Conhecimento faz com um clique). A página pública fica em "Carregando..." indefinidamente, sem erro, sem 404 e sem link de volta.

**Evidência.** src/pages/PublicForumPage.tsx:38-43 `if (!hc) return (<div ...>Carregando...</div>);` e :222 `if (!thread) return <div ...>Carregando...</div>;` | src/services/knowledgeManagementService.ts:45-53 `.eq('slug', slug).eq('is_published', true).maybeSingle(); if (error) throw error; return data;`

**Correção.** Usar `isLoading`/`isError` do useQuery: spinner só em `isLoading`; `isError` → mensagem de falha com botão de tentar de novo; `!isLoading && !hc` → "Central de ajuda não encontrada" com link para a home.

**Refutador.** PublicForumPage.tsx:32-36 useQuery só desestrutura `data: hc`; :38-43 `if (!hc) return (… Carregando…)`; mesmo padrão em ThreadView :212-215 e :222. knowledgeManagementService.ts:45-53 `.eq('is_published', true).maybeSingle(); if (error) throw error` → null para slug inexistente/despublicado e throw em rede/RLS. Conferi que nada salva a tela: App.tsx:169-188 não define `throwOnError`, então o ErrorBoundary do SafePage (:191-194) nunca é acionado por erro de query, e retry é só 2 tentativas.

### Redefinir senha: link válido do e-mail cai em "Link inválido"

`src/pages/ResetPasswordPage.tsx:74`

**Defeito.** A página só se considera em recuperação por dois sinais que já foram consumidos antes de ela montar: o evento `PASSWORD_RECOVERY` (assinado na linha 78, e o supabase-js não repete esse evento para um listener novo) e `window.location.hash` (linha 85). O client de auth é criado na importação com `detectSessionInUrl` no padrão (client.ts:15-21), processa o fragmento do link e o remove via `history.replaceState`; a rota ainda é `lazy` + `Suspense` (App.tsx:37, 253-259), ou seja, o componente só monta depois de baixar o chunk. Sem nenhum dos dois sinais, `isRecovery` fica `false` e o formulário nunca aparece.

**O que o usuário vê.** O usuário clica no link de recuperação recebido por e-mail, a página abre e mostra "Link inválido — Este link de recuperação é inválido ou expirou" com botão "Voltar para o login", embora a sessão de recuperação esteja ativa. Não há outro caminho na UI para trocar a senha.

**Evidência.** src/pages/ResetPasswordPage.tsx:74-91 (`supabase.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') setIsRecovery(true) })` e `if (hash.includes('type=recovery')) setIsRecovery(true)`), 146-163 (ramo "Link inválido"); src/integrations/supabase/client.ts:15-21 (createClient sem `detectSessionInUrl: false`); src/App.tsx:37 `lazy(() => import('./pages/ResetPasswordPage'))` e 253-259 (rota dentro de `SafePage`/Suspense).

**Correção.** Derivar `isRecovery` da sessão já estabelecida (`supabase.auth.getSession()` no mount, aceitando sessão de recuperação) em vez de depender do hash/evento, ou desligar `detectSessionInUrl` e processar o fragmento na própria página.

**Refutador.** Confirmei cada linha citada: src/pages/ResetPasswordPage.tsx:74-91 só liga `isRecovery` pelo evento PASSWORD_RECOVERY (78-82) e por `window.location.hash` contendo `type=recovery` (85-88); 146-163 é o ramo "Link inválido"; src/integrations/supabase/client.ts:15-21 cria o client sem `detectSessionInUrl: false` (@supabase/supabase-js 2.120.1, grep sem nenhuma ocorrência de detectSessionInUrl/flowType no repo); src/App.tsx:37 e 254-257 confirmam rota lazy. Nada mais no app repõe o sinal: grep por PASSWORD_RECOVERY só acha esta página, e AuthContext.tsx:190-200 apenas define redirectTo e updateUser. O client inicializa no boot (importado por AuthContext) e consome/limpa o fragmento antes de o chunk da página montar, e o supabase-js não reemite PASSWORD_RECOVERY para listener novo (só INITIAL_SESSION). Ressalva: é corrida de tempo e não rodei o fluxo num browser (NÃO VERIFICADO em runtime) — por isso mantenho alto e não crítico.

### Registro de Riscos: erro de carga vira "Nenhum risco registrado" e KPIs zerados

`src/pages/RiskRegisterPage.tsx:97`

**Defeito.** Os dois `useQuery` da página (linhas 97-103 `risk_register` e 107-111 `risk_summary`) desestruturam apenas `data` e `isLoading`; `isError`/`error` não são lidos em lugar nenhum do arquivo. `listRisks` (riskService.ts:123) e `getRiskSummary` (riskService.ts:199) fazem `throw error`, e `get_risk_summary` ainda levanta `forbidden` explicitamente quando o workspace não é do usuário (migration 20261126230000, linha ~1795 `RAISE EXCEPTION 'forbidden'`). Com o throw, `risks` cai no default `[]` e `summary` fica `undefined`, e a tela trata isso como ausência de dados.

**O que o usuário vê.** Falha de RLS ou de rede: a tela mostra "Nenhum risco registrado. Clique em \"Novo Risco\" para começar." (linha 300), o heatmap 5x5 inteiro com 0 em todas as células e os cards Total/Abertos/Críticos/Revisão Atrasada em 0 — um painel de GRC afirmando "zero riscos críticos" quando na verdade não conseguiu ler o registro.

**Evidência.** src/pages/RiskRegisterPage.tsx:97 `const { data: risks = [], isLoading } = useQuery({` e :107 `const { data: summary } = useQuery({`; consumo em :220-238 (`value={summary ? summary.total + summary.closed : stats.total}` …) e :298-301 `) : risks.length === 0 ? (<p ...>Nenhum risco registrado.`. Do outro lado: src/services/riskService.ts:123 `if (error) throw error;` e :199 `if (error) throw error;`.

**Correção.** Pegar `isError`/`error` nos dois queries e, quando houver erro, renderizar um bloco de falha no lugar do vazio e suprimir os KPIs/heatmap (ou marcá-los como indisponíveis) em vez de exibir 0.

**Refutador.** src/pages/RiskRegisterPage.tsx:97 e :107 desestruturam só `data`/`isLoading`; `grep -n isError` no arquivo não retorna nada. src/services/riskService.ts:123 e :199 fazem `throw error`. O QueryClient (src/App.tsx:169-187) tem retry e onError apenas em `mutations` — nenhum tratamento global de erro de query, e nenhum QueryErrorState na página. Com throw, render 296-301 cai em "Nenhum risco registrado" e os StatCards 218-238 usam o fallback `stats.*` sobre `risks=[]`, logo 0. Observação: risk_register tem 0 linhas em produção hoje, então o estado vazio legítimo e o de falha são indistinguíveis — o que é exatamente o defeito relatado.

### Roteamento: erro de listAllRoutes vira "Nenhuma rota configurada"

`src/pages/RoutingConfigPage.tsx:58`

**Defeito.** `useQuery({ queryKey: ['agent_routing_all'], queryFn: listAllRoutes })` (linhas 58-61) ignora `isError`. `listAllRoutes` (agentRoutingService.ts:43-55) loga e faz `throw error`. Com o throw, `routes` cai no default `[]`, `isLoading` fica false e a tela entra no ramo de vazio.

**O que o usuário vê.** Com RLS negando `agent_routing_config` (ou o `getWorkspaceId()` falhando), o operador vê "Nenhuma rota configurada. Use os painéis Bitrix24 e WhatsApp em Tools para criar rotas." e os badges "0 rotas total / 0 ativas". Conclui que o roteamento foi apagado e pode recriar rotas duplicadas, quando na verdade a leitura falhou.

**Evidência.** src/pages/RoutingConfigPage.tsx:58-61 `const { data: routes = [], isLoading } = useQuery({ queryKey: ['agent_routing_all'], queryFn: listAllRoutes });` e :271 `{routes.length === 0 ? t('routing.no_routes') : t('routing.no_results')}` — contra src/services/agentRoutingService.ts:50-54 `if (error) { logger.error('listAllRoutes failed', ...); throw error; }`.

**Correção.** Desestruturar `isError, error` e, quando verdadeiro, mostrar o estado de falha com a mensagem do erro acima da tabela, em vez do texto de lista vazia.

**Refutador.** src/pages/RoutingConfigPage.tsx:58-61 `const { data: routes = [], isLoading } = useQuery({ queryKey: ['agent_routing_all'], queryFn: listAllRoutes })` — sem isError; src/services/agentRoutingService.ts:50-53 loga e `throw error`. Render 269-272 escolhe `t('routing.no_routes')` quando `routes.length === 0`, e os badges 139-144 mostram 0/0. Nada de global cobre erro de query (App.tsx:169-187 só cobre mutations).

### Roteamento: falha ao carregar agentes marca todas as rotas como "órfã"

`src/pages/RoutingConfigPage.tsx:299`

**Defeito.** A coluna Agente resolve o nome por `agents.find(a => a.id === r.agent_id)` (linha 299) e, quando não acha, imprime o rótulo de órfã (linhas 312-316). O query de agentes (linhas 63-66) também não checa erro e cai no default `[]`. Não há distinção entre "a rota não tem agent_id" (órfã de verdade, que é o que o badge da linha 123 conta com `!r.agent_id`) e "o agente existe mas a lista não carregou".

**O que o usuário vê.** `listAgents()` falha (RLS, rede) enquanto as rotas carregam: a tabela passa a marcar TODAS as rotas como "órfã", mas o badge do topo continua dizendo que há 0 órfãs — a tela se contradiz. O operador pode desativar ou apagar rotas saudáveis achando que estão sem agente.

**Evidência.** src/pages/RoutingConfigPage.tsx:63-66 `const { data: agents = [] } = useQuery({ queryKey: ['agents_for_routing_unified'], queryFn: () => listAgents() });`; :299 `const agent = agents.find((a) => a.id === r.agent_id);`; :312-316 `{agent?.name ?? (<span className="text-nexus-amber italic text-meta">{t('routing.orphan_label')}</span>)}`; :123 `const orphanRoutes = routes.filter((r) => !r.agent_id).length;`

**Correção.** Renderizar órfã só quando `!r.agent_id`; quando houver `agent_id` sem correspondência, mostrar o id abreviado (ou um indicador "agente não carregado") e, no erro do query de agentes, avisar que os nomes estão indisponíveis.

**Refutador.** src/pages/RoutingConfigPage.tsx:63-66 ignora erro do query de agentes; src/lib/agentService.ts:96 `if (error) throw error` → `agents` cai no default []. Na linha 299 `agents.find((a) => a.id === r.agent_id)` fica undefined e 312-316 imprime `t('routing.orphan_label')` para toda linha, enquanto o badge da 123 conta `!r.agent_id` e segue em 0 — a contradição na mesma tela se confirma. Mesma ressalva dos demais: agent_routing_config tem 0 linhas em produção hoje.

### Rotação de Secrets fica em "Carregando…" para sempre quando o workspace não resolve

`src/pages/SecretsRotationPage.tsx:63`

**Defeito.** O efeito inicia com `loading = true` (linha 30) e só chama `load()` — único lugar que faz `setLoading(false)` — dentro do caminho feliz. `if (!info) return;` (linha 66) e `if (wsId)` (linha 70) saem sem desligar o loading, e o `.then()` não tem `.catch`: qualquer rejeição de `getWorkspaceInfo()`/`getWorkspaceIdForUser()` também deixa o estado preso.

**O que o usuário vê.** Usuário sem linha em `workspace_members` (ou com falha de rede/RLS na resolução do workspace) abre /secrets-rotation e vê "Carregando…" indefinidamente, sem mensagem nem botão de tentar de novo. Os cards de cima mostram 0/0/0/0/0 ao mesmo tempo, sugerindo que o inventário está vazio.

**Evidência.** src/pages/SecretsRotationPage.tsx:30 `const [loading, setLoading] = useState(true);`; 63-74 `getWorkspaceInfo().then(async (info) => { if (!info) return; … if (wsId) { setWorkspaceId(wsId); load(wsId); } });` — sem else e sem catch. `setLoading(false)` só existe no finally de `load` (linha 58-59). Render: 283-284 `{loading ? (<div …>Carregando…</div>)`.

**Correção.** Trocar o corpo do efeito por um async com try/finally que chame `setLoading(false)` quando `info`/`wsId` forem nulos ou a promessa rejeitar, exibindo mensagem de erro.

**Refutador.** src/pages/SecretsRotationPage.tsx:30 `useState(true)`; :63-74 `getWorkspaceInfo().then(async (info) => { if (!info) return; ... if (wsId) { ... load(wsId); } })` sem else e sem catch; único `setLoading(false)` no finally de `load` (:58-60); render :283-284 `{loading ? (…Carregando…)`. O gatilho é mais largo do que o achado diz: src/services/workspaceContextService.ts:24-32 `getWorkspaceIdForUser` busca `workspaces` por `owner_id = userId`, logo QUALQUER membro que não seja dono do workspace recebe null e trava na tela, mesmo com permissão `settings.api_keys` (rota em src/App.tsx:1143-1149). Além disso `wrapErr` (:34) lança, e sem `.catch` a rejeição também deixa o estado preso.

### Filtro "Overdue" esconde justamente os secrets marcados como Overdue

`src/pages/SecretsRotationPage.tsx:145`

**Defeito.** O badge da linha é derivado da data (`getStatusVariant` devolve 'overdue' quando `daysUntil < 0`, independentemente da coluna `status`), mas o filtro compara a coluna crua: `filterStatus === s.status` (linha 145). E nada nesta tela recalcula a coluna: `refreshSecretsStatus` só lê o resumo — o comentário do serviço diz explicitamente que não usa `refresh_secrets_status()` (restrita a service_role). Logo um secret vencido continua com `status = 'active'` no banco.

**O que o usuário vê.** O card "Overdue" mostra 3 (o RPC conta por data: `next_rotation_due < now()`), as linhas da tabela aparecem com badge vermelho "Overdue", mas ao selecionar o filtro "Overdue" a tabela fica vazia — "Nenhum secret cadastrado". O responsável conclui que não há credencial atrasada e não rotaciona nada.

**Evidência.** src/pages/SecretsRotationPage.tsx:142-146 `(filterStatus === "all" || s.status === filterStatus)` e 273 `<SelectItem value="overdue">`; src/services/secretsRotationService.ts:238 `if (status === 'overdue' || (daysUntil !== null && daysUntil < 0)) return 'overdue';` e 167-187 (`refreshSecretsStatus` apenas chama `get_secrets_status_summary`, não atualiza `status`). Contagem do card por data: supabase/migrations/20260418130622_…sql:252 `COUNT(*) FILTER (WHERE status != 'retired' AND next_rotation_due < now())`.

**Correção.** No `filtered`, comparar pelo mesmo critério do badge: `getStatusVariant(s.status, getDaysUntilRotation(s.next_rotation_due))` em vez de `s.status`.

**Refutador.** Conferi os dois lados. src/pages/SecretsRotationPage.tsx:142-146 filtra por `s.status === filterStatus` e :273 oferece `value="overdue"`; o badge da linha vem de :304-305 `getStatusVariant(s.status, getDaysUntilRotation(...))`, e src/services/secretsRotationService.ts:238 devolve 'overdue' só pela data (`daysUntil < 0`), independentemente da coluna. O card "Overdue" (:239) vem do RPC, que também conta por data: supabase/migrations/20260418130622_…sql:252 `COUNT(*) FILTER (WHERE status != 'retired' AND next_rotation_due < now())`. E nada nesta tela grava a coluna: `refreshSecretsStatus` (src/services/secretsRotationService.ts:167-187) só chama `get_secrets_status_summary`; `refresh_secrets_status()` — a única que faz o UPDATE para 'overdue' (migration 20261126230000…:1575-1599) — é service_role desde 20261129011000_skills_e_secrets_refresh.sql:71-74 e não achei nenhum `cron.schedule` para ela em supabase/migrations/. Ou seja, o filtro "Overdue" tende a devolver vazio sempre.

### "Publicar skill" fica desabilitado para sempre e a tela aponta a aba errada

`src/pages/SkillComposerPage.tsx:376`

**Defeito.** O schema exige pelo menos um output (skillDraft.ts:225, path `['outputs']`), e `DEFAULT_DRAFT.outputs` é `[]` (skillDraft.ts:433). A página só renderiza erros de `name/slug/description/version` (SkillComposerPage.tsx:203, 216, 230, 259) — nenhum erro de `inputs`/`outputs`/`prompt` aparece. Pior: a linha de status marca Outputs como `optional` (:376) e o rodapé manda corrigir a aba Identidade (:382).

**O que o usuário vê.** Usuário preenche nome, slug, descrição e versão corretamente (Identidade fica com ✓ verde), não cria output nenhum porque a tela diz que Outputs é opcional, e clica em Publicar — o botão está desabilitado (`canPublish = validation.success`, :134) e a única mensagem na tela manda corrigir a aba Identidade, que não tem erro. Sem saída, sem mensagem.

**Evidência.** src/lib/skillComposer/skillDraft.ts:222-226 `ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['outputs'], message: 'Declare pelo menos um output' })` · :433 `outputs: [],` · src/pages/SkillComposerPage.tsx:376 `<StatusRow label="Outputs" ok={draft.outputs.length > 0} count={draft.outputs.length} optional />` · :381-383 `Corrija os campos obrigatórios da aba <strong>Identidade</strong> para publicar.` · :66-74 `errors` só guarda `issue.path[0]`, e nenhum consumidor lê `errors.outputs`.

**Correção.** Tirar `optional` da StatusRow de Outputs e trocar o texto do rodapé pela primeira issue real (`validation.error.issues[0].message`), renderizando-a também na aba correspondente.

**Refutador.** skillDraft.ts:221-227 adiciona issue em path ['outputs'] quando `draft.outputs.length === 0`, e DEFAULT_DRAFT.outputs é `[]` (skillDraft.ts:433). SkillComposerPage.tsx:134 `canPublish = validation.success && !publishing` → botão (:149) nasce desabilitado; handlePublish (:102-109), que é o único lugar que mostra `issues[0].message`, nunca executa com o botão desabilitado. Os únicos `errors.*` renderizados são name/slug/description/version (:203, :216, :230, :259). A StatusRow de Outputs tem `optional` (:376), e com 0 outputs StatusRow renderiza '—' em cinza (:413-414), não '!'. Rodapé :381-383 manda corrigir a aba Identidade. Dead-end confirmado.

### Skillbook: consulta de skills instaladas quebra por FK inexistente — página inteira zera

`src/pages/SkillbookAuditPage.tsx:77`

**Defeito.** fetchInstalledSkills embute `agents(name)` e `skill_registry(...)` em agent_installed_skills, mas no banco de produção essa tabela só tem UMA foreign key, apontando para `skill_registry_old` — não há FK para `agents` nem para `skill_registry`. Sem relacionamento o PostgREST devolve erro (PGRST200) e o service faz `throw` (skillbookAuditService.ts:100). Como installedQuery, impactQuery e timelineQuery dependem dessa função e nenhum useQuery da página trata isError (SkillbookAuditPage.tsx:73-85), a falha vira zero/estado vazio.

**O que o usuário vê.** Usuário abre Auditoria do Skillbook. Vê 'Instaladas 0', 'Confiança média 0%', 'Execuções acumuladas 0', 'Custo total $0.00' e as abas Linha do tempo / Instaladas / Impacto com 'Nenhum evento no período' e 'Sem instalações no período' — mesmo com skills instaladas no banco. O zero é apresentado como medição, não como falha.

**Evidência.** TELA src/pages/SkillbookAuditPage.tsx:77-80 `queryFn: () => fetchInstalledSkills(500)` (sem isError em nenhuma das 4 queries, linhas 73-85); :259 `value={stats.installed}`; :527 `installed.length === 0 ? <EmptyState title="Sem instalações no período">`. SERVICE src/services/skillbookAuditService.ts:96 `.select('id, agent_id, skill_id, installed_at, version, agents(name), skill_registry(name, category, version, is_verified)')` e :100 `if (error) throw error`. BANCO (produção qdlnzopxrlsoljcrcmzv, pg_constraint): única FK = `agent_installed_skills_skill_id_fkey FOREIGN KEY (skill_id) REFERENCES skill_registry_old(id)`; mesmo conteúdo em src/integrations/supabase/types.ts:615-622 (Relationships com um único item, referencedRelation: "skill_registry_old").

**Correção.** Em skillbookAuditService.ts:96 tirar os dois embeds e hidratar em consultas separadas (`agents.select('id,name').in('id', agentIds)` e `skill_registry.select('id,name,category,version,is_verified').in('id', skillIds)`), casando em memória — ou criar as FKs faltantes. Em paralelo, usar `isError` das 4 queries da página para mostrar erro em vez de EmptyState/zero.

**Refutador.** Confere o contrato nos dois lados. skillbookAuditService.ts:96 pede `agents(name)` e `skill_registry(...)` em agent_installed_skills e :100 faz throw; no banco de produção (pg_constraint, consultado agora) a tabela tem uma única FK: agent_installed_skills_skill_id_fkey → skill_registry_old(id) ON DELETE CASCADE — não há FK para agents nem para skill_registry (que existe como tabela), e não há função de relacionamento computado chamada agents/skill_registry (pg_proc = 0). Logo o embed não resolve (PGRST200), independente de haver linhas. Na tela, SkillbookAuditPage.tsx:77-80 (installedQuery), :81 (impactQuery) e :82-85 (timelineQuery) não tratam isError; :527 cai em EmptyState 'Sem instalações no período' e :259/:280 mostram 0. CORRIJO o título e a gravidade: NÃO é a página inteira. agent_skills TEM a FK para agents (agent_skills_agent_id_fkey), então fetchLearnedSkills funciona e os KPIs Aprendidas/Confiança/Execuções e o gráfico de confiança continuam de pé. Além disso agent_installed_skills, agent_skills e agent_usage estão com 0 linhas hoje (contagem feita agora; coerente com ESTADO-ATUAL.md §2.2), e docs/auditoria-funcionalidades-2026-11/01-agentes-skills.md:94 já registra que 'SkillbookAuditPage lê tabela que nada popula' — o que NÃO está documentado, e é o achado válido, é a quebra do embed.

### Streaming Chat do Smolagent envia corpo sem `action` — toda mensagem volta 422

`src/pages/SmolagentPage.tsx:324`

**Defeito.** SmolagentPage.tsx:324 monta `{ task, agent_id: 'default', stream: true, model }`. A edge valida o corpo com `parseBody(req, SmolagentRuntimeContracts, { defaultVersion: 'v1' })` (smolagent-runtime/index.ts:723-726) e o schema v1 exige `action` (contracts.ts:1914 `action: z.string().min(1).max(120)`). Sem `action`, o parse falha antes de chegar no ramo `if (stream)` (index.ts:735) e a edge devolve 422. De quebra, `agent_id: 'default'` não é UUID, então nem o v2 (`agent_id: z.string().uuid()`, contracts.ts:1926) aceitaria.

**O que o usuário vê.** Usuário abre /smolagent, digita qualquer coisa no painel "Autonomous Chat / ReAct Loop Playground" (que exibe o selo verde "Streaming Active") e recebe só a faixa vermelha de erro. O playground inteiro nunca responde.

**Evidência.** src/pages/SmolagentPage.tsx:321-325 `<StreamingChat endpoint="/functions/v1/smolagent-runtime" ... buildBody={(msg) => ({ task: msg, agent_id: 'default', stream: true, model })} />` | supabase/functions/_shared/contracts.ts:1912-1917 `v1: z.object({ action: z.string().min(1).max(120), stream: z.boolean().optional() }).passthrough()` | supabase/functions/smolagent-runtime/index.ts:729-730 `const body = parsedBody! as ... { action: string; stream?: boolean }; const { action, stream } = body;`

**Correção.** `buildBody={(msg) => ({ action: 'run', task: msg, stream: true, model })}` — e remover `agent_id: 'default'` (ou mandar um UUID real).

**Refutador.** SmolagentPage.tsx:324 `buildBody={(msg) => ({ task: msg, agent_id: 'default', stream: true, model })}` — sem `action`. smolagent-runtime/index.ts:723-728 `parseBody(req, SmolagentRuntimeContracts, { defaultVersion: 'v1' })` e `if (validationError) return validationError`, antes do `if (stream)` da :735. contracts.ts:1912-1917 v1 exige `action: z.string().min(1).max(120)`. validation.ts:95 confirma que sem header `x-api-version` vale o defaultVersion v1. O erro chega na tela: useStreamingResponse.ts:144-152 lança em `!response.ok` (422 não é 429/503, não há retry) e StreamingChat.tsx:152-156 pinta a faixa destrutiva. `agent_id: 'default'` também não é uuid (contracts.ts:1926).

### Monitoramento sintético: "Executar" em check pausado dispara os checks vencidos de todos os workspaces e ainda diz "Check executado"

`src/pages/SyntheticDataPage.tsx:207`

**Defeito.** O botão Executar fica habilitado para check pausado. A edge synthetic-runner busca o check on-demand com `.eq('enabled', true)`; se não achar (check pausado, ou de outro workspace), `checks` fica vazio e o fluxo cai no bloco seguinte, que é o modo cron: seleciona TODOS os checks habilitados vencidos (limit 50, sem filtro de workspace) e os executa — incluindo sondas pagas ao llm-gateway. A página então dá toast de sucesso "Check executado".

**O que o usuário vê.** Usuário pausa um check e depois clica "Executar" nele para testar. O check pausado não roda; em vez disso rodam todos os checks vencidos da instância, inclusive de outros workspaces, gastando chamada de LLM. A tela informa "Check executado" e o card do check continua "Sem histórico na janela" / sem última execução, porque nada dele rodou.

**Evidência.** src/pages/SyntheticDataPage.tsx:207 `<Button ... onClick={() => handleRun(c.id)} disabled={busy === c.id}>` (sem checar `c.enabled`) e :94 `toast.success("Check executado")` → src/services/syntheticService.ts:109-113 `functions.invoke("synthetic-runner", { body: { check_id: checkId } })` (retorno ignorado) → supabase/functions/synthetic-runner/index.ts:140-147 `.from('synthetic_checks').select('*').eq('id', body!.check_id).eq('enabled', true)` seguido de :152-165 `if (checks.length === 0) { ... .select('*').eq('enabled', true).limit(50) ... due <= now }`.

**Correção.** Na edge, quando vier `check_id` no corpo, nunca cair no modo cron: se a busca não achar o check, responder 404/422 em vez de seguir para a varredura. No front, desabilitar "Executar" quando `!c.enabled` (ou ativar antes) e reportar o resultado devolvido pela edge no toast.

**Refutador.** src/pages/SyntheticDataPage.tsx:207 `onClick={() => handleRun(c.id)} disabled={busy === c.id}` — sem checar `c.enabled`, e o badge pausado é só visual (:198-200); :94 `toast.success("Check executado")` ignorando o retorno (syntheticService.ts: runSyntheticCheckNow só confere `error`). Na edge synthetic-runner/index.ts o ramo on-demand busca `.eq('id', body!.check_id).eq('enabled', true)` (+ filtro de workspace quando o chamador é usuário) e só preenche `checks` se achou; logo abaixo `if (checks.length === 0)` cai no modo cron: `.from('synthetic_checks').select('*').eq('enabled', true).limit(50)` filtrado só por vencimento — sem filtro de workspace — e executa todos. pingTarget com target 'llm-gateway' faz POST real em functions/v1/llm-gateway com `model: 'google/gemini-2.5-flash-lite'`, então há custo. Confirmado inclusive na parte de custo e de vazamento entre workspaces.

### Jobs de Sistema: erro nas 4 listagens vira estado vazio e KPI "0 falhas"

`src/pages/SystemJobsPage.tsx:103`

**Defeito.** As cinco queries (retention 103, automation 117, pgnet 131, entity 145, cron 159) lançam o erro no queryFn mas a página nunca lê `isError`. Todo consumo é `x.data?.rows ?? []`, de modo que falha de RLS/rede é indistinguível de tabela vazia — e os KPIs calculam "N falhas" sobre a lista vazia, imprimindo `0 • 0 falhas`.

**O que o usuário vê.** A leitura de `retention_job_runs` falha por policy. A tela mostra o KPI "Retenção (últimas 50): 0 • 0 falhas" e o alerta "Sem execuções recentes — os jobs de retenção são disparados via pg_cron. Aguarde a próxima janela agendada". O dono entende que o job está apenas sem rodar ainda, quando na verdade a página não conseguiu ler nada.

**Evidência.** src/pages/SystemJobsPage.tsx:103-115 (`if (error) throw error;` sem `isError` no retorno usado); 220-227 `const retentionRuns = retention.data?.rows ?? [];`; 229-235 `retentionRuns.filter(... 'fail')` alimentando `kpi('Retenção (últimas 50)', ...)` na linha 271-275; 394-402 estado vazio "Sem execuções recentes".

**Correção.** Destruturar `isError`/`error` de cada query e, antes do bloco de lista vazia, renderizar um Alert destrutivo com a mensagem (a aba pg_cron já tem o texto certo para 42501 — basta condicioná-lo a `isError`).

**Refutador.** Conferi as cinco queries: src/pages/SystemJobsPage.tsx:102-115 (retention), :116-129 (automation), :130-143 (pgnet), :144-157 (entity), :158-166 (cron) — todas com `if (error) throw error;` e nenhuma desestruturada; `grep isError` no arquivo = 0. Consumo em :220-227 `retention.data?.rows ?? []`; KPIs em :271-275 com `${retentionRuns.length} • ${retentionFails} falhas`; estado vazio em :393-402 "Sem execuções recentes — … Aguarde a próxima janela agendada". Mesma classe que o repo já classificou como Alta (docs/auditoria-front-2026-12/01-PAGINAS-RESTANTES.md:123), e estas 4 abas não constam de docs/auditoria-front-2026-12/ nem de ESTADO-ATUAL.md. Ressalva (que o próprio achado faz): a aba pg_cron já tem texto de permissão em :313-317.

### Botão Fork do trace aponta para rota inexistente (/replay-fork)

`src/pages/TracesTimelinePage.tsx:483`

**Defeito.** O botão Fork navega para `/replay-fork?trace_id=...`, mas em src/App.tsx a ReplayForkPage está registrada em `/replay` (linha 975). `/replay-fork` cai no catch-all `path="*"` → NotFound. Além disso a ReplayForkPage não lê nenhum parâmetro de URL, então nem com a rota certa o trace seria carregado.

**O que o usuário vê.** O dono seleciona um trace, clica "Fork" e o app troca de página inteira (window.location.href, perde o estado) para a tela de "página não encontrada". O caminho inteiro de replay/fork a partir de um trace está quebrado.

**Evidência.** src/pages/TracesTimelinePage.tsx:482-484 `onClick={() => { window.location.href = \`/replay-fork?trace_id=${selected.trace_id}\`; }}` | src/App.tsx:975-978 `path="/replay"` → `<ReplayForkPage />` · :1510-1513 `path="*"` → `<NotFound />` | `grep -n "searchParams|useParams|trace_id" src/pages/ReplayForkPage.tsx` não retorna nada

**Correção.** Trocar por `navigate('/replay?trace_id=' + selected.trace_id)` (useNavigate, sem reload) e fazer a ReplayForkPage ler `useSearchParams().get('trace_id')` para pré-selecionar o trace; sem isso, o botão só leva a uma tela vazia.

**Refutador.** Conferi as três pontas. src/pages/TracesTimelinePage.tsx:483 `window.location.href = `/replay-fork?trace_id=${selected.trace_id}`;`. Em src/App.tsx a única rota de replay é :975 `path="/replay"` → ReplayForkPage; `grep -rn "replay-fork" src/` só devolve essa linha 483 e `replay-fork-execute` (nome de edge) em replayForkService.ts:89 — não existe rota /replay-fork, logo cai no catch-all `path="*"` (App.tsx:1510) → NotFound. E `grep -n "searchParams|useParams|trace_id|useLocation" src/pages/ReplayForkPage.tsx` não retorna nada: nem com a rota certa o trace seria pré-selecionado.

### Interface de Voz: só o primeiro turno é enviado; a partir do segundo a tela fica ouvindo para sempre

`src/pages/VoiceAgentsPage.tsx:113`

**Defeito.** O laço de VAD se auto-agenda no fim de cada `tick` (linha 147) e aborta sem reagendar quando o recorder está inativo (linha 114). Ao fechar um turno o código chama `recorderRef.current.stop()` (linha 129), o que torna o recorder `inactive`; o próximo frame cai no `return` da linha 114 e mata o laço. O recorder novo criado depois do `sendTurn` (linhas 136-141) nunca volta a ser monitorado, porque `tick` não é chamado de novo.

**O que o usuário vê.** O usuário inicia a conversa, fala uma vez e recebe a resposta. A partir daí ele fala e nada acontece: o badge continua em "Live Listening", a forma de onda se mexe, mas nenhum turno novo é transcrito nem respondido até encerrar e iniciar outra sessão.

**Evidência.** src/pages/VoiceAgentsPage.tsx:113-114 `const tick = () => { if (!recorderRef.current || recorderRef.current.state === 'inactive') return;`, 128-129 `recorderRef.current.requestData(); recorderRef.current.stop();`, 134-143 `sendTurn(blob, sess).then(() => { ... newRec.start(250); })` (sem reiniciar o laço), 147 `requestAnimationFrame(tick);`.

**Correção.** Reiniciar o monitoramento junto com o recorder novo — chamar `tick()` (ou `requestAnimationFrame(tick)`) dentro do `.then()` das linhas 134-143, ou trocar a condição da linha 114 por um flag de sessão ativa em vez do estado do recorder.

**Refutador.** src/pages/VoiceAgentsPage.tsx:113-114 `if (!recorderRef.current || recorderRef.current.state === 'inactive') return;` (sai sem reagendar), 147 `requestAnimationFrame(tick)` só no fim do corpo; 127-129 `recorderRef.current.requestData(); recorderRef.current.stop();` dentro do timer de silêncio deixa o recorder 'inactive' na hora; 134-143 cria e inicia um MediaRecorder novo no `.then()` de `sendTurn` mas não chama `tick()` de novo. Como `sendTurn` (74-100) faz duas invokes de edge, o próximo frame chega muito antes e mata o laço. `setState('listening')` em 93 mantém o badge 'Live Listening' (206) e o waveform segue animando com o stream vivo (349). Confirmado.

### Aba "Entregas" não tem conteúdo: clicar abre tela em branco

`src/pages/WebhookEventsPage.tsx:183`

**Defeito.** `<TabsTrigger value="deliveries">Entregas</TabsTrigger>` existe em WebhookEventsPage.tsx:183, mas não há nenhum `<TabsContent value="deliveries">` no arquivo. Os únicos TabsContent são events (186), idempotency (250) e blocked (303). O `WebhookDeliveriesPanel` — a única tela de `webhook_delivery_logs` — está montado dentro da aba "Bloqueios" (linha 304), não na aba "Entregas".

**O que o usuário vê.** O operador quer saber se o webhook chegou ao endpoint do cliente, clica em "Entregas" e a área de conteúdo fica totalmente vazia (Radix Tabs não renderiza nada para um value sem content). Ele conclui que não há entregas registradas; o painel real de entregas/falhas só aparece se ele clicar em "Bloqueios", onde ninguém procura.

**Evidência.** src/pages/WebhookEventsPage.tsx:183 `<TabsTrigger value="deliveries">Entregas</TabsTrigger>`; grep de TabsContent no arquivo: 186 events, 250 idempotency, 303 blocked — nenhum "deliveries". src/pages/WebhookEventsPage.tsx:303-304 `<TabsContent value="blocked">` seguido de `<WebhookDeliveriesPanel />`.

**Correção.** Mover `<WebhookDeliveriesPanel />` da linha 304 para dentro de um novo `<TabsContent value="deliveries"><WebhookDeliveriesPanel /></TabsContent>` após o fechamento da aba "blocked" (linha 364).

**Refutador.** Li o arquivo inteiro (427 linhas). src/pages/WebhookEventsPage.tsx:183 `<TabsTrigger value="deliveries">Entregas</TabsTrigger>`; os únicos TabsContent são :186 (events), :250 (idempotency) e :303 (blocked) — nenhum `value="deliveries"`, e o `</Tabs>` fecha em :365. src/pages/WebhookEventsPage.tsx:304 `<WebhookDeliveriesPanel />` está dentro do TabsContent de "blocked"; o componente é de fato a tela de entregas (src/components/webhooks/WebhookDeliveriesPanel.tsx:2 "primeira tela de webhook_delivery_logs"). Não há TabsContent gerado em laço. Baixei de crítico para alto: o painel continua alcançável (aba Bloqueios), o dano é a aba vazia e o painel no lugar errado.

## P2 — médio

### Painel do experimento continua mostrando o status antigo depois da ação

`src/pages/AgentExperimentsPage.tsx:75`

**Defeito.** `selected` guarda uma cópia do experimento (:75, setada em :251) e nunca é re-sincronizada com a lista refetchada; os hooks só invalidam a query `agent_experiments` (useAgentExperiments.ts:156-158, 183-185). Não existe efeito que refaça `selected` a partir de `experiments`.

**O que o usuário vê.** Usuário clica "Iniciar": o toast diz "Status atualizado", o item da lista vira "Em execução", mas o painel à direita continua com o badge "Rascunho" e o botão "Iniciar". Depois de "Vencedor A" o painel segue oferecendo "Vencedor A"/"Vencedor B" (:345 testa `selected.winner`, ainda nulo) e permite declarar de novo um experimento já concluído.

**Evidência.** src/pages/AgentExperimentsPage.tsx:75 `const [selected, setSelected] = useState<AgentExperiment | null>(null);` · :299 `{statusBadge(selected.status)}` · :345 `{selected.status !== "completed" && !selected.winner && (` · src/hooks/useAgentExperiments.ts:156-158 `onSuccess: ({ agent_id }) => { qc.invalidateQueries({ queryKey: ['agent_experiments', agent_id] }); toast.success('Status atualizado'); }`

**Correção.** Guardar só `selectedId` e derivar o objeto de `experiments` (`experiments?.find(e => e.id === selectedId)`) a cada render.

**Refutador.** AgentExperimentsPage.tsx:75 guarda o objeto inteiro, setado só no clique da lista (:251); não há efeito que re-sincronize `selected` a partir de `experiments`. useAgentExperiments.ts:156-158 e :183-185 invalidam apenas a query da lista. Logo o badge do painel (:299) e os botões de ação (:302 draft→Iniciar; :345 `selected.status !== "completed" && !selected.winner`) continuam lendo a cópia velha depois do toast 'Status atualizado' — e :345 permanece verdadeiro após declarar vencedor, permitindo declarar de novo (useDeclareWinner faz update sem checar estado, :176-179).

### JSON inválido na variante: botão "Criar" não faz nada e não avisa

`src/pages/AgentExperimentsPage.tsx:110`

**Defeito.** `submitCreate` faz `JSON.parse` das duas variantes dentro de um try cujo catch é `return;` puro — sem toast, sem marcação de campo, sem fechar nem manter aviso no diálogo.

**O que o usuário vê.** Usuário digita a configuração da Variante B com uma vírgula sobrando, clica "Criar": nada acontece. O diálogo fica aberto, o botão volta ao normal e não há nenhuma indicação de que o JSON está quebrado.

**Evidência.** src/pages/AgentExperimentsPage.tsx:107-112 `try { a = JSON.parse(form.variant_a); b = JSON.parse(form.variant_b); } catch { return; }` · :223-228 o botão só reflete `createExp.isPending`, que nunca chega a ser acionado.

**Correção.** No catch, `toast.error('JSON inválido na variante A/B')` (e marcar qual textarea falhou).

**Refutador.** AgentExperimentsPage.tsx:107-112: `try { a = JSON.parse(...); b = JSON.parse(...) } catch { return; }` — catch vazio, sem toast e sem marcar campo. O onError do hook (useAgentExperiments.ts:130) e o onError global de mutations (App.tsx:181-185) não ajudam porque a mutation nunca é disparada. O botão (:223-228) só reflete `createExp.isPending`. Os textareas são livres (:191-205), então o estado é alcançável pela UI.

### Falha ao listar experimentos deixa a coluna em branco

`src/pages/AgentExperimentsPage.tsx:243`

**Defeito.** A tela só trata `expLoading` e `experiments?.length === 0`; `useExperiments` lança em erro (useAgentExperiments.ts:62) e deixa `experiments` como `undefined`, o que faz as duas condições serem falsas.

**O que o usuário vê.** Com RLS negando `agent_experiments`, o usuário escolhe um agente e o card "Experimentos" aparece completamente vazio — nem skeleton, nem "Nenhum experimento ainda", nem erro. A leitura natural é "este agente não tem experimentos".

**Evidência.** src/pages/AgentExperimentsPage.tsx:242-247 `{expLoading && <Skeleton .../>} {!expLoading && experiments?.length === 0 && (<p>Nenhum experimento ainda.</p>)}` (nenhum uso de `isError`) · src/hooks/useAgentExperiments.ts:62 `if (error) throw error;`

**Correção.** Expor `isError`/`error` do hook e renderizar um Alert com mensagem e botão de recarregar.

**Refutador.** AgentExperimentsPage.tsx:242-247 só trata `expLoading` e `experiments?.length === 0`; useAgentExperiments.ts:62 lança em erro, deixando `data` undefined, então nenhuma das duas condições renderiza. Confirmei que não há tratamento em outro ponto: a página não importa QueryErrorState e App.tsx:169-188 configura onError apenas para mutations (queries têm só retry/staleTime), e ErrorBoundary (App.tsx:191-194) não captura erro de query não relançado. Resultado: card 'Experimentos' totalmente vazio.

### Orquestração: excluir grafo falha em silêncio e a lixeira é inalcançável por teclado

`src/pages/AgentOrchestrationPage.tsx:152`

**Defeito.** `handleDeleteGraph` não tem try/catch: se o delete falhar (RLS/rede), a promise rejeita, `setGraphs` não roda e nenhuma mensagem aparece. Além disso o gatilho é um `<svg>` com onClick, sem role/tabIndex/nome acessível e com `opacity-0` até o hover.

**O que o usuário vê.** Usuário confirma 'Excluir este grafo?' e o grafo continua na lista, sem erro nem explicação — parece que o clique não pegou. Quem navega por teclado ou leitor de tela nunca chega ao controle: o Enter na linha apenas seleciona o grafo.

**Evidência.** src/pages/AgentOrchestrationPage.tsx:152-157 `if (!confirm(...)) return; await agentGraphService.deleteGraph(id); setGraphs(...)` — sem catch; :219-225 `<Trash2 className="h-3 w-3 opacity-0 group-hover:opacity-100 ..." onClick={...} />` (sem `role`, `tabIndex`, `aria-label`); :204-210 a linha inteira é `role="button" tabIndex={0} onKeyDown={handleKeyboardClick} onClick={() => setActiveGraph(g)}`. O service propaga o erro: src/services/agentGraphService.ts:91-94.

**Correção.** Envolver em try/catch com `toast.error` e trocar o ícone por `<Button size="icon" variant="ghost" aria-label={`Excluir grafo ${g.name}`} onClick={...}>`, sem depender de hover para ficar visível.

**Refutador.** AgentOrchestrationPage.tsx:152-157: `if (!confirm('Excluir este grafo?')) return; await agentGraphService.deleteGraph(id); setGraphs(graphs.filter(...));` sem try/catch, e o chamador :221-224 não aguarda a promise — rejeição vira unhandled, sem toast (contraste com handleCreate :96-99, que tem catch com toast.error). O service propaga: agentGraphService.ts:91-94 `if (error) throw error`. A11y confirmada: :219-225 é um `<Trash2 className="h-3 w-3 opacity-0 group-hover:opacity-100 ..." onClick={...} />`, ou seja um <svg> sem role, tabIndex ou aria-label e invisível até o hover, enquanto a linha inteira (:204-210) é `role="button" tabIndex={0} onKeyDown={handleKeyboardClick}` e só seleciona o grafo.

### Orquestração: custo do passo dividido por 100 e rotulado em centavos (100x menor)

`src/pages/AgentOrchestrationPage.tsx:371`

**Defeito.** `cost_cents` já vem em centavos inteiros da edge; a tela divide por 100 (convertendo para dólar) e mantém o sufixo '¢'.

**O que o usuário vê.** Um passo que custou 3 centavos aparece no trace como '0.0300¢'. Quem lê o trace para decidir se o grafo está caro vê um custo 100 vezes menor do que o real, na unidade errada.

**Evidência.** TELA src/pages/AgentOrchestrationPage.tsx:370-372 `{t.latency_ms}ms · {(t.cost_cents / 100).toFixed(4)}¢`. EDGE supabase/functions/graph-execute/index.ts:77 `return { text, latency: Date.now() - start, cost_cents: Math.ceil(tokens * 0.0002) };` e :273 grava `cost_cents` no trace — inteiro em centavos.

**Correção.** Trocar por `{t.cost_cents}¢` (ou `${(t.cost_cents/100).toFixed(4)}` com cifrão, escolhendo uma das duas unidades).

**Refutador.** Os dois lados conferem. Tela: AgentOrchestrationPage.tsx:371 `{t.latency_ms}ms · {(t.cost_cents / 100).toFixed(4)}¢`. Edge: supabase/functions/graph-execute/index.ts:52 assina `cost_cents: number`, :77 `return { text, latency: Date.now() - start, cost_cents: Math.ceil(tokens * 0.0002) }` (inteiro, já em centavos) e :273 grava esse mesmo valor no trace, somado em :262/:285 como `total_cost_cents`. Dividir por 100 e manter '¢' mostra dólar com símbolo de centavo — 1 centavo vira '0.0100¢'.

### KPIs "Execuções" e "Falhas" contam só a janela coletada

`src/pages/AgentWorkflowsPage.tsx:242`

**Defeito.** O laço de paginação para assim que todo workflow tiver pelo menos um run na amostra, e também no teto de 1000 (:111, :122). `stats.totalRuns = runs.length` e `stats.failed` são calculados sobre essa amostra (:140-141) e exibidos como "Execuções" e "Falhas" sem nenhuma ressalva — diferente de outras telas do repo, que usam `JanelaAviso`.

**O que o usuário vê.** Workspace com 5 workflows e 8.000 runs: a primeira página de 200 já cobre os 5 ids, o laço para, e o painel anuncia "Execuções 200" e "Falhas 3", além de "% sucesso" por workflow calculado sobre esses poucos runs. O dono lê 200 execuções onde houve milhares.

**Evidência.** src/pages/AgentWorkflowsPage.tsx:122 `if (pagina.length < BLOCO || ids.every((id) => cobertos.has(id))) break;` · :140-141 `const totalRuns = runs.length; const failed = runs.filter((r) => r.status === "failed").length;` · :239-251 cards "Execuções" e "Falhas" · :274-281 `successRate` sobre `wfRuns` da mesma amostra

**Correção.** Pedir `count: 'exact'` na consulta de runs e rotular os cards com o total real (ou usar `<JanelaAviso>` como em LlmCostByCallerPage).

**Refutador.** AgentWorkflowsPage.tsx:111-124: o laço quebra em :122 assim que todo id tem ao menos um run na amostra (`ids.every((id) => cobertos.has(id))`) ou no teto de 1000; não há `count: 'exact'` na consulta (:112-117). stats.totalRuns/failed saem de `runs.length` e do filtro sobre a mesma amostra (:140-141) e são exibidos crus nos cards 'Execuções' (:239-242) e 'Falhas' (:247-250), e o `successRate` por workflow (:274-281) idem. Confirmei o contraste citado: LlmCostByCallerPage.tsx:148-157 usa `<JanelaAviso>` com `total={totalRows}` para exatamente esse caso.

### Browser Agent: execução que falhou mostra toast verde "Sessão concluída"

`src/pages/BrowserAgentPage.tsx:71`

**Defeito.** A edge `browser-agent-run` responde HTTP 200 mesmo quando o loop falha, com `status: 'failed'` e `error` no corpo. `onSuccess` sempre chama `toast.success('Sessão concluída: ' + res.status)` e usa `res.final_result` como descrição — que é `null` numa falha. O campo `error` devolvido nunca é lido.

**O que o usuário vê.** O agente estoura `max_steps` sem resolver, ou o gateway de IA devolve erro: o dono vê um toast verde "Sessão concluída: failed" sem descrição e precisa abrir o Replay no histórico para descobrir que falhou e por quê.

**Evidência.** src/pages/BrowserAgentPage.tsx:69-73 `onSuccess: (res) => { setActiveSessionId(res.session_id); toast.success(\`Sessão concluída: ${res.status}\`, { description: res.final_result?.slice(0, 120) });` | supabase/functions/browser-agent-run/index.ts:331-334 `catch (loopErr) { errorMessage = ...; status = 'failed'; }` · :350-358 `return new Response(JSON.stringify({ session_id, status, steps_count, final_result, error: errorMessage, cost_cents }), { headers: ... })` (sem status HTTP de erro) | src/services/browserAgentService.ts:45 tipa o retorno com `error?: string`

**Correção.** Em onSuccess, ramificar por `res.status`: `completed` → `toast.success`; `failed`/`cancelled` → `toast.error(\`Sessão ${res.status}\`, { description: res.error ?? 'sem detalhe' })`.

**Refutador.** Conferi os dois lados. src/pages/BrowserAgentPage.tsx:69-72 `onSuccess: (res) => { setActiveSessionId(res.session_id); toast.success(`Sessão concluída: ${res.status}`, { description: res.final_result?.slice(0, 120) })` — sem ramificar por status e sem ler `res.error`. supabase/functions/browser-agent-run/index.ts:331-334 `catch (loopErr) { errorMessage = ...; status = 'failed'; }` e :350-358 devolve 200 com `{ status, final_result, error: errorMessage }`; browserAgentService.ts:45 tipa `error?: string`. Baixei a gravidade para medio: o próprio texto do toast mostra a palavra "failed" e o histórico (refetch de 3s) marca a linha com o badge destrutivo "Falhou" (:43 do map de statusBadge), então o engano é de estilo/descrição, não de estado oculto.

### Browser Agent: painel "Sessão ativa" e o botão Cancelar são inalcançáveis

`src/pages/BrowserAgentPage.tsx:229`

**Defeito.** `activeSessionId` só é setado em `onSuccess` (linha 70), isto é, depois que a edge terminou o loop inteiro e já gravou `status` final na linha. O painel exige `activeSession.status === 'running'` (linha 229), condição que nunca é verdadeira para a sessão recém-disparada. Log de execução, "Live Agent Viewport" e o botão Cancelar (que é o único caminho para `browser-session-cancel`) ficam mortos.

**O que o usuário vê.** O dono clica "Executar agente", o botão fica "Executando..." por minutos sem nenhum feedback de passo, e quando volta ao normal nada é mostrado além da linha nova no histórico. Não existe como cancelar uma execução em andamento pela tela.

**Evidência.** src/pages/BrowserAgentPage.tsx:66-70 `const runMutation = useMutation({ mutationFn: () => browserAgentService.runAgent(...), onSuccess: (res) => { setActiveSessionId(res.session_id);` · :229 `{activeSession && activeSession.status === 'running' && (` · :238-244 botão Cancelar dentro desse bloco | supabase/functions/browser-agent-run/index.ts:271 `for (let i = 0; i < max_steps; i++) {` ... :337-348 `await supabase.from('browser_sessions').update({ status, ..., ended_at: new Date().toISOString() })` antes do `return` da linha 350

**Correção.** Setar o id antes de esperar o fim: usar `onMutate`/um id de sessão devolvido cedo, ou trocar a condição da linha 229 para mostrar o painel enquanto `runMutation.isPending`, alimentando-o pelo refetch de 3s (`sessions.find(s => s.status === 'running')`).

**Refutador.** Conferi: BrowserAgentPage.tsx:66-70 `activeSessionId` só é setado em onSuccess; :229 `{activeSession && activeSession.status === 'running' && (`; o botão Cancelar está dentro desse bloco (:233-245). A edge roda o laço inteiro antes de responder (browser-agent-run/index.ts:271 `for (let i = 0; i < max_steps; i++)` e :337-348 grava o status final antes do `return` de :350). Corrijo um exagero do achado: o painel não é código morto — com `refetchInterval: 3000` (:63) o cache pode conter o snapshot 'running' no instante do onSuccess, então ele aparece por ~1 refetch antes de sumir. O efeito reclamado (nenhum feedback de passo durante a execução e nenhum caminho de UI para `browser-session-cancel`) é real; gravidade medio.

### Budget: falha do check_budget esconde os cards e a tela parece "orçamento não configurado"

`src/pages/BudgetSettingsPage.tsx:119`

**Defeito.** As três queries não tratam isError. Se a RPC check_budget falhar, `status` fica undefined, `status?.configured` é falso e todo o bloco de gasto mensal/diário some — a mesma aparência de um workspace sem orçamento. O botão "Resetar e reativar agentes" também desaparece junto.

**O que o usuário vê.** Workspace tem orçamento com hard stop ativo e os agentes pausados. A RPC falha (rede/permissão). O dono abre /settings/budget, não vê nenhum card de consumo nem o botão de resetar, conclui que não há orçamento configurado e cria um novo — enquanto os agentes seguem bloqueados.

**Evidência.** src/pages/BudgetSettingsPage.tsx:42-47 `const { data: status } = useQuery({ queryKey: ["budget-status", workspaceId], queryFn: () => budgetService.checkBudget(workspaceId!), ... })` (sem isError) e :119 `{status?.configured && (` ... :204 `{status?.configured && (<Button ...>Resetar e reativar agentes</Button>)}` → src/services/budgetService.ts:83-87 `const { data, error } = await supabaseExternal.rpc("check_budget", ...); if (error) throw error;`

**Correção.** Ler isError das queries e mostrar um aviso de falha de leitura acima do formulário, distinguindo "não configurado" de "não foi possível verificar".

**Refutador.** src/pages/BudgetSettingsPage.tsx:42-47 pega só `{ data: status }` (sem isError), e :119 `{status?.configured && (` governa os dois cards de gasto, :204 o botão "Resetar e reativar agentes". src/services/budgetService.ts:83-87 lança quando a RPC falha, então `status` fica undefined e tudo some — mesma aparência de workspace sem orçamento. Aqui o default global de mutations (App.tsx:181-186) não ajuda: ele cobre mutations, não queries, e nenhuma das três queries do arquivo (:36, :42, :49) trata erro. Confirmado.

### Chat: histórico inacessível aparece como conversa nova ("Diga olá")

`src/pages/ChatWithAgentPage.tsx:191`

**Defeito.** `fetchMessages` captura qualquer erro e devolve `[]` (chatThreadService.ts:157-160), e `getOrCreateThread` idem devolvendo `null` (L138-141 — este ao menos vira toast na página, L187). A página consome `fetchMessages` sem distinguir "vazio" de "falhou" (ChatWithAgentPage.tsx:191-194) e renderiza "Diga olá para {agente} ✨" quando `messages.length === 0` (L619-623). Como `lastPersistedIdRef` também fica `null` (L194), as mensagens seguintes entram com `parent_id` nulo, ramificando a thread no banco.

**O que o usuário vê.** Falha de RLS/rede ao ler `chat_messages`. O usuário abre um agente com meses de conversa e vê uma conversa zerada convidando a dizer olá; se escrever, grava em cima de um histórico que ele não está vendo.

**Evidência.** src/services/chatThreadService.ts:154-160 `if (error) throw error; … } catch (err) { logger.warn('Falha ao carregar mensagens do chat', err); return []; }` | src/pages/ChatWithAgentPage.tsx:191-194 `const history = await fetchMessages(thread.id); … setMessages(history);` e L619-623 `{messages.length === 0 && !isStreaming ? ( … Diga olá para …`

**Correção.** Fazer `fetchMessages` devolver `{ messages, error }` (ou relançar) e a página mostrar um estado de erro com botão de recarregar, em vez do estado vazio, quando a leitura falhar.

**Refutador.** Conferido nos dois lados nas linhas citadas: chatThreadService.ts:154-159 `if (error) throw error; … catch { logger.warn(...); return []; }`; ChatWithAgentPage.tsx:191-194 consome sem distinguir vazio de falha (`setMessages(history)`, `lastPersistedIdRef = history.length ? ... : null`); :619-623 renderiza "Diga olá para {agente} ✨" em `messages.length === 0 && !isStreaming`. Não há tratamento noutro ponto: o único toast do efeito é para `getOrCreateThread` nulo (:187). A consequência de ramificação também é real (parent_id nulo na próxima mensagem). Não achei registro específico disso em docs/ (o único item de ChatWithAgentPage no audit de front é a navegação mobile, docs/auditoria-front-2026-12/01-PAGINAS-RESTANTES.md:99).

### Chat: falha ao gravar a mensagem do usuário é silenciosa e a bolha aparece entregue/lida

`src/pages/ChatWithAgentPage.tsx:436`

**Defeito.** `appendMessage` engole o erro e devolve `null` (chatThreadService.ts:205-208). Em `handleSend`, ChatWithAgentPage.tsx:421-439 usa o retorno só no caminho feliz (`if (persistedId) { … }`), sem `else`, sem toast e sem marcar a mensagem como falha; o stream segue normalmente e, no `onComplete`, a mensagem do usuário é pintada como `delivered: true, read: true` (L322-324). Pior: `userMsg.id` continua sendo o id otimista `${Date.now()}-xxxx` (L57), que depois vai para `markMessageFailed(userMsg.id, true)` (L355) e para `parent_id` — valores que não são UUID e não existem no banco.

**O que o usuário vê.** RLS ou rede derruba o INSERT em `chat_messages`. O usuário vê sua pergunta com os dois tiques de entregue/lida e a resposta do agente logo abaixo; ao recarregar a conversa, a pergunta e a resposta não existem — o histórico mostra só o que veio antes.

**Evidência.** src/pages/ChatWithAgentPage.tsx:421-439 `const persistedId = await appendMessage({…}); … if (persistedId) { lastPersistedIdRef.current = persistedId; setMessages(…) }` (nenhum else) e L322-324 `m.id === userMsg.id ? { ...m, delivered: true, read: true, failed: false } : m` | src/services/chatThreadService.ts:203-208 `if (error) throw error; return data.id; } catch (err) { logger.warn('Falha ao persistir mensagem do chat', err); return null; }`

**Correção.** No `handleSend`, quando `persistedId` for nulo: marcar a mensagem com `failed: true`, mostrar toast de falha e não disparar o stream (ou disparar deixando claro que a conversa não está sendo salva).

**Refutador.** Linhas conferem: ChatWithAgentPage.tsx:421 `const persistedId = await appendMessage({...})`, :436 `if (persistedId) {` sem nenhum `else`, e o stream segue em :441; :323 pinta `{ ...m, delivered: true, read: true, failed: false }` no onComplete. chatThreadService.ts:203-208 realmente engole o erro (`logger.warn` + `return null`). Correção importante ao cenário: NÃO é verdade que "a pergunta E a resposta somem" — com `persistedId` nulo, `lastPersistedIdRef.current` continua apontando para a última linha válida, então o insert da resposta (assistant) passa; ao recarregar o usuário vê a RESPOSTA sem a pergunta acima. O detalhe do id otimista também confere: `userMsg.id` fica `${Date.now()}-xxxx` (:57) e vai para `markMessageFailed` (:355), que então erra por uuid inválido e é só logado.

### Code Interpreter: falha ao carregar histórico aparece como "Sem execuções"

`src/pages/CodeInterpreterPage.tsx:70`

**Defeito.** loadHistory engole o erro em logger.error e deixa `history` em []; o render usa `history.length === 0` para desenhar o estado vazio "Sem execuções". O botão "Limpar", que só aparece com histórico, também some.

**O que o usuário vê.** Usuário que já rodou código abre a tela com RLS/rede falhando e lê "Sem execuções" — nenhuma indicação de erro na UI (só no console). Ele acha que o histórico foi perdido.

**Evidência.** src/pages/CodeInterpreterPage.tsx:70-77 `const loadHistory = async () => { try { const list = await codeInterpreterService.list(); setHistory(list); } catch (e) { logger.error('Erro ao carregar histórico do CodeInterpreter', e); } }` e :326-330 `{history.length === 0 ? (<div ...>Sem execuções</div>)` → src/services/codeInterpreterService.ts:96-104 `list()` lança em erro.

**Correção.** Guardar um estado de erro no catch e renderizar mensagem de falha com botão de tentar de novo, separada do estado "Sem execuções".

**Refutador.** src/pages/CodeInterpreterPage.tsx:70-77 engole a falha em `logger.error` e deixa `history` em []; :326-330 `{history.length === 0 ? (<div ...>Sem execuções</div>)`. codeInterpreterService.list() lança em erro (`if (error) throw error`). O botão "Limpar" também some junto, porque depende de `history.length > 0` (:312). Sem indicação de erro na UI. Confirmado.

### Code Interpreter: execução simulada por LLM é anunciada como "Execução real concluída" e o aviso de ambiente virtual nunca aparece

`src/pages/CodeInterpreterPage.tsx:102`

**Defeito.** A página decide a mensagem e o aviso pelo campo `simulated` do evento SSE 'result'. A edge não envia `simulated` em nenhum dos dois caminhos do modo stream (que é o único usado pela tela): no ramo Deno o payload é {status, exit_code, duration_ms, stdout, stderr, memory_mb}; no ramo simulado é {...r, status, memory_mb}, e `simulateExecution` devolve apenas {stdout, stderr, exit_code, files, duration_ms}. Resultado: `data.simulated` é sempre undefined e `current.simulated` é sempre falso. Só o insert no banco carrega simulated: true — o que a tela não lê.

**O que o usuário vê.** Usuário escolhe Python, cola um script e clica Executar. A saída vem de um LLM analisando o código estaticamente, mas o toast diz "Execução real concluída" e a aba Métricas não mostra o bloco "Ambiente Virtualizado — runtime simulado". Ele lê exit code, latência e memória (45.2 MB fixo) como medição de uma execução que nunca aconteceu.

**Evidência.** src/pages/CodeInterpreterPage.tsx:102 `toast.success(data.simulated ? 'Execução simulada concluída' : 'Execução real concluída')` e :288 `{current?.simulated && ( ... 'Ambiente Virtualizado' ... )}` → supabase/functions/code-interpreter-execute/index.ts:259-268 (ramo Deno) `const resultData = { status, exit_code, duration_ms, stdout, stderr, memory_mb }; await sendEvent('result', resultData);` e :313-318 (ramo simulado) `const resultData = { ...r, status: ..., memory_mb: 45.2 }; await sendEvent('result', resultData);` com :76-84/:133-140 `simulateExecution` retornando `{ stdout, stderr, exit_code, files, duration_ms }` — sem `simulated`. Note que o insert em :330 passa `simulated: true`, provando a intenção.

**Correção.** Na edge, incluir `simulated: false` no resultData do ramo Deno e `simulated: true` no ramo simulado (uma linha em cada). Alternativa só no front: derivar de `runtime !== 'deno'` ao montar `current`.

**Refutador.** Conferi os dois lados. src/pages/CodeInterpreterPage.tsx:102 `toast.success(data.simulated ? ... : 'Execução real concluída')` e :288 `{current?.simulated && (...'Ambiente Virtualizado'...)}`. Na edge code-interpreter-execute/index.ts o ramo Deno monta `resultData = { status, exit_code, duration_ms, stdout, stderr, memory_mb }` e o ramo simulado `{ ...r, status, memory_mb: 45.2 }`, com `simulateExecution` retornando só `{stdout, stderr, exit_code, files, duration_ms}` — nenhum dos dois inclui `simulated`; o insert em code_executions passa `simulated: true/false`. Logo `data.simulated` é sempre undefined: o toast mente e o bloco de aviso nunca renderiza. Corrigi alto→medio porque a tela já rotula o runtime como simulado em três pontos que o achado ignorou: :132 ("Python/Node são simulados via análise estática (LLM)"), :147 ("🐍 Python (simulado)") e :152 (Badge "Simulação determinística via LLM"). O que de fato engana é o toast e a ausência do aviso na aba Métricas. Observação a favor do achado: o `memory_mb` do ramo Deno também é inventado (`Math.round((40 + Math.random() * 10) * 10) / 10`).

### Code Interpreter: botão "Limpar" do histórico não faz nada (handler vazio)

`src/pages/CodeInterpreterPage.tsx:114`

**Defeito.** `clearHistory` é um stub com corpo vazio e comentário placeholder; está ligado ao botão "Limpar". O serviço tem `codeInterpreterService.clearAll()` implementado e nunca é chamado.

**O que o usuário vê.** Usuário com histórico de execuções clica em "Limpar" no card Histórico: nada acontece — a lista continua igual, sem toast, sem erro, sem confirmação. Ele clica de novo achando que não registrou.

**Evidência.** src/pages/CodeInterpreterPage.tsx:114-116 `const clearHistory = async () => { // ... keep existing code };` e :316 `onClick={clearHistory}` → src/services/codeInterpreterService.ts:111-118 `async clearAll(): Promise<void> { ... .from('code_executions').delete().eq('user_id', user.id) ... }` (nunca importado pela página).

**Correção.** Implementar clearHistory: `await codeInterpreterService.clearAll(); await loadHistory(); toast.success('Histórico limpo')` dentro de try/catch com toast.error, idealmente atrás de uma confirmação.

**Refutador.** src/pages/CodeInterpreterPage.tsx:114-116 `const clearHistory = async () => { // ... keep existing code };` — corpo vazio, e :316 `onClick={clearHistory}` no botão "Limpar" (:320), que só aparece com `history.length > 0` (:312). src/services/codeInterpreterService.ts:111-118 implementa `clearAll()` e a página não a importa. Confirmado, mas baixei de alto para medio: nada é perdido nem medido errado, é um botão morto; o usuário fica sem retorno, só isso.

### Compliance: falha de carga vira "nada cadastrado"

`src/pages/ComplianceFrameworksPage.tsx:76`

**Defeito.** As duas `useQuery` da página não tratam `isError` — só `isLoading` (:76-79 e :86-90). O service lança em qualquer erro (`complianceService.ts:62 if (error) throw error;`), então uma negativa de RLS, um 401 de sessão expirada ou queda de rede deixam `frameworks`/`controls` como `undefined` e a tela renderiza o estado vazio com convite para criar.

**O que o usuário vê.** A política de RLS de `compliance_frameworks` nega leitura para o papel do usuário; a tela diz "Nenhum framework cadastrado ainda" com o botão "Criar primeiro framework". O usuário cria um SOC2 duplicado por cima de um catálogo que já existe e que ele simplesmente não pode ler. O mesmo vale para os controles: "Nenhum controle mapeado para este framework" num framework que tem 40 controles.

**Evidência.** src/pages/ComplianceFrameworksPage.tsx:76-79 `const { data: frameworks, isLoading } = useQuery({ queryKey: ['compliance_frameworks'], queryFn: async () => complianceService.listFrameworks() });` (sem `isError`), :160-168 `: !frameworks || frameworks.length === 0 ? (... 'Nenhum framework cadastrado ainda.' ... 'Criar primeiro framework')`, :243-246 `{!controls || controls.length === 0 ? (... 'Nenhum controle mapeado para este framework.')`. Outro lado: src/services/complianceService.ts:61-63 `const { data, error } = await supabaseExternal.from('compliance_frameworks')...; if (error) throw error;`.

**Correção.** Extrair `isError, error` das duas queries e renderizar um bloco de erro com `error.message` + botão de tentar de novo antes de cair no estado vazio.

**Refutador.** Conferi as duas queries: ComplianceFrameworksPage.tsx:76 (`const { data: frameworks, isLoading } = useQuery(...)`) e :84-89 (controls, sem sequer isLoading), nenhuma extrai isError; o único uso de estado de erro no arquivo é :158 `isLoading ?`. O service lança (complianceService.ts:61-62 `if (error) throw error`). Verifiquei que não há tratamento global que salve: src/App.tsx:169-188 configura `retry` e um `onError` só para mutations — não há `throwOnError`/useErrorBoundary nas queries, então a falha fica em `data: undefined` e cai no vazio convidativo de :160-168 ('Nenhum framework cadastrado ainda' + 'Criar primeiro framework') e :243-246. Cenário alcançável: `compliance.read` está concedida aos 6 papéis (medido em role_permissions), então a tela abre para todos e qualquer negativa de RLS/401 vira 'nada cadastrado'.

### Compliance Reports: o painel de detalhe abre com as evidências do relatório anterior quando a consulta falha

`src/pages/ComplianceReportsPage.tsx:151`

**Defeito.** openDetail define activeReport e abre o Sheet antes de buscar evidências e controles; se o Promise.all falhar, só dá toast e os estados `evidence`/`controls` continuam com os do relatório aberto antes. Nada limpa esses estados ao trocar de relatório.

**O que o usuário vê.** Usuário abre "Detalhes" do relatório SOC 2 (8 evidências), fecha, e abre "Detalhes" do relatório LGPD; se a consulta de evidências falhar (RLS/rede), o painel mostra o título "LGPD ..." com os scores do LGPD e a lista de evidências do SOC 2 logo abaixo, com um toast de erro que some em segundos. Ele lê evidência de um framework como se fosse do outro.

**Evidência.** src/pages/ComplianceReportsPage.tsx:151-164 `async function openDetail(report) { setActiveReport(report); setDetailOpen(true); try { const [ev, ctrls] = await Promise.all([...]); setEvidence(ev); setControls(ctrls); } catch { toast.error('Erro ao carregar detalhes'); } }` e :422 `{evidence.map((ev) => { const ctrl = controlById.get(ev.control_id); ...` → src/services/complianceService.ts:91-99 listEvidence/:62 listControls lançam erro em falha.

**Correção.** Zerar os estados ao abrir (`setEvidence([]); setControls([])`) antes do await e, no catch, manter vazio com mensagem de erro dentro do painel em vez de só toast.

**Refutador.** src/pages/ComplianceReportsPage.tsx:151-164: `setActiveReport(report); setDetailOpen(true);` antes do `await Promise.all([listEvidence, listControls])`, e o catch faz só `toast.error('Erro ao carregar detalhes')` — nenhum `setEvidence([])`/`setControls([])` em lugar nenhum do arquivo (os estados só são escritos em :159-160). O Sheet renderiza o cabeçalho com `activeReport.name` (:391) e os scores do relatório novo (:399-416), enquanto :422 `{evidence.map(...)}` continua com a lista anterior. Os dois serviços lançam em falha (complianceService.ts: listEvidence e listControls fazem `if (error) throw error`). Cenário possível pela UI: listReports traz vários relatórios, e abrir "Detalhes" de dois é o fluxo normal. Confirmado.

### ComputerUse: stream encerrado sem evento `final` trava a tela em "STREAMING" e o botão "Parar" não para nada

`src/pages/ComputerUsePage.tsx:191`

**Defeito.** `running` só é desligado no evento `final` (:90) ou no catch (:100). Se o reader terminar com `done` sem esse evento (stream cortado, timeout, writer fechado após erro de rede), o laço dá `break` em :68 e nada reseta o estado: input desabilitado, badge STREAMING pulsando e botão travado. E o botão que aparece nesse estado se chama "Parar" com ícone Square e cor destrutiva, mas tem `onClick={runTask}` e `disabled={running}` — é um botão de parada inerte, não há `AbortController`.

**O que o usuário vê.** A conexão cai no meio da execução: a tela continua dizendo STREAMING para sempre, o campo de tarefa fica bloqueado e o botão vermelho "Parar" não responde. Só recarregando a página dá para tentar de novo.

**Evidência.** src/pages/ComputerUsePage.tsx:65-68 `while (true) { const { done, value } = await reader!.read(); if (done) break;`, :88-90 `else if (type === 'final') { toast.success(...); setRunning(false); }`, :182-192 `<Button onClick={runTask} disabled={running || !task.trim()} ...>{running ? <><Square /> Parar</> : ...}</Button>`. Comparar com o caminho correto em src/stores/oracleStore.ts:102-107 (`cancelQuery` com `abortController.abort()`).

**Correção.** Adicionar `setRunning(false)` depois do laço (ou em um `finally`) e ligar o botão a um `AbortController` quando `running` for true, como o oracleStore faz.

**Refutador.** Conferi o arquivo inteiro: `setRunning(false)` só aparece em :90 (evento 'final') e :100 (catch); o laço :65-67 faz `break` em `done` sem nenhum reset e não há `finally`. O botão em :182-192 tem `onClick={runTask}` com `disabled={running || !task.trim()}` e, com running, renderiza `<Square/> Parar` em cor destrutiva — é inerte; não existe AbortController nesta página. Não há tratamento noutro ponto (sem ErrorBoundary que alcance estado, sem toast). Severidade corrigida para médio: a página inteira é fachada documentada (docs/auditoria-estado-2026-08/03-edge-functions.md:84), então o travamento atinge um fluxo que já não executa nada.

### KPIs de Vendas seguem o filtro de situação sem avisar

`src/pages/CrmPage.tsx:229`

**Defeito.** `summarizeDeals` recebe exatamente a lista filtrada por status/busca (e limitada a 200 linhas em `listDeals`), mas os cartões são rotulados como indicadores do funil, acima e fora do bloco de filtros.

**O que o usuário vê.** O dono escolhe "Ganhos" no filtro: os cartões passam a mostrar "Negócios abertos 0", "Forecast ponderado R$ 0" e "Taxa de conversão 100,0% — 0 perdidos". Ele lê 100% de conversão como medição do funil. Com mais de 200 negócios, os valores também são recorte sem nenhum aviso.

**Evidência.** src/pages/CrmPage.tsx:76-78 `queryKey: ['crm','deals',status,debouncedSearch], queryFn: () => listDeals({ status, search: ... })` · :173 `const summary = useMemo(() => summarizeDeals(deals, stages), [deals, stages]);` · :229 `<CrmSummaryCards summary={summary} isLoading={dealsQuery.isLoading} />` (antes do filtro, que está em :245-257) | src/services/crmService.ts:617 `winRate: closed > 0 ? (wonCount / closed) * 100 : 0` e :184 `.limit(filters.limit ?? 200)` | src/components/crm/CrmSummaryCards.tsx:16-35 rótulos 'Negócios abertos', 'Forecast ponderado', 'Taxa de conversão'

**Correção.** Calcular o resumo com uma query própria sem o filtro de status (`listDeals({ search: debouncedSearch })`), ou rotular os cartões com o recorte vigente ("sobre os N negócios filtrados") quando `status !== 'all'` ou `deals.length === 200`.

**Refutador.** Conferi. src/pages/CrmPage.tsx:76-78 a query de deals tem `status` na chave e no filtro; :173 `const summary = useMemo(() => summarizeDeals(deals, stages), [deals, stages]);` sobre a lista já filtrada; :229 `<CrmSummaryCards summary={summary} .../>` renderizado ANTES do bloco de filtros (:232-257). src/services/crmService.ts:617 `winRate: closed > 0 ? (wonCount / closed) * 100 : 0` → com filtro "Ganhos", lostCount=0 e winRate=100%; :184 `.limit(filters.limit ?? 200)` confirma o recorte silencioso. Rótulos genéricos em src/components/crm/CrmSummaryCards.tsx:16-37 ('Negócios abertos', 'Forecast ponderado', 'Taxa de conversão').

### Busca de Vendas esvazia os seletores de empresa/contato dos diálogos

`src/pages/CrmPage.tsx:345`

**Defeito.** O mesmo campo de busca alimenta `listDeals`, `listContacts` e `listCompanies`, e as listas filtradas são as únicas opções dos selects de DealDialog/ContactDialog (CrmPage.tsx:345-346, 353). `listCompanies` filtra por `ilike('name', %search%)` e `listContacts` por `full_name`.

**O que o usuário vê.** O dono digita "Renovação Acme" para achar o negócio, clica no negócio e abre o diálogo: os selects "Empresa" e "Contato" vêm vazios (nenhuma empresa se chama "Renovação Acme"). Pior no modo edição — o negócio tem company_id preenchido, mas como essa empresa não está entre as opções o campo aparece em branco, dando a impressão de que o vínculo sumiu.

**Evidência.** src/pages/CrmPage.tsx:58-59 `const [search, setSearch] = useState(''); const debouncedSearch = useDebounce(search, 300);` · :83 `queryFn: () => listContacts(debouncedSearch || undefined)` · :91 `listCompanies(debouncedSearch || undefined)` · :345-346 `companies={companiesQuery.data ?? []} contacts={contactsQuery.data ?? []}` | src/components/crm/DealDialog.tsx:311-336 `<Select value={companyId} ...>{companies.map(...)}` / `{contacts.map(...)}` | src/services/crmService.ts:418 `if (search) query = query.ilike('name', \`%${search}%\`);` e :399 idem para full_name

**Correção.** Buscar as listas dos diálogos sem o termo de busca: usar queryKeys próprias (`['crm','companies','all']`, `['crm','contacts','all']` com `listCompanies()`/`listContacts()` sem argumento) para alimentar DealDialog/ContactDialog, deixando `debouncedSearch` só para as tabelas das abas.

**Refutador.** Conferi os dois lados. src/pages/CrmPage.tsx:81-84 `listContacts(debouncedSearch || undefined)` (com `enabled: tab === 'contacts' || dealDialogOpen`) e :87-91 `listCompanies(debouncedSearch || undefined)`; :344-346 passa `companies={companiesQuery.data ?? []}` e `contacts={contactsQuery.data ?? []}` ao DealDialog, e :352 ao ContactDialog. src/components/crm/DealDialog.tsx:311-322 e :326-339 renderizam os SelectItem só a partir dessas listas. src/services/crmService.ts:188 filtra deals por `ilike('title', ...)`, :399 contatos por `full_name` e :418 empresas por `name` — buscar pelo título do negócio esvazia as duas listas, e no modo edição o `companyId` existente não está entre as opções.

### DR Drills: "Drill removido" e agendamento quebram para quem não é admin, por causa de user_id nunca preenchido

`src/pages/DRDrillsPage.tsx:153`

**Defeito.** `handleDelete` trata ausência de erro como sucesso (linhas 153-162) e `deleteDrill` não confere linhas afetadas (drDrillService.ts:123-126). Em produção a policy de DELETE exige `user_id = auth.uid() OR is_workspace_admin`, e `createDrill` grava apenas `created_by` — a coluna `user_id` fica NULL (drDrillService.ts:109-120). Consequência dupla: para membro não-admin o INSERT também é recusado pela policy (que pede `user_id = auth.uid()`), e o DELETE afeta 0 linhas em silêncio.

**O que o usuário vê.** Membro não-admin: clica "Agendar" e recebe "Falha ao agendar — Verifique permissões" sempre. Depois clica na lixeira de um drill existente, vê "Drill removido" e o drill continua na lista após o refresh.

**Evidência.** Tela — src/pages/DRDrillsPage.tsx:153-158: `await deleteDrill(id); toast.success("Drill removido");`. Service — src/services/drDrillService.ts:111-116 insere `created_by: user.id` sem `user_id`; 123-126 `.delete().eq("id", drillId)` sem `.select()`. Banco (leitura em produção): `dr_drills_member_insert` WITH CHECK `(... AND ((user_id = auth.uid()) OR is_workspace_admin(...)))`, `dr_drills_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(...))`; coluna `dr_drills.user_id` nullable, sem default.

**Correção.** Gravar `user_id: user.id` no insert de `createDrill` e usar `.delete().eq('id', id).select('id')`, lançando quando nada for apagado.

**Refutador.** src/services/drDrillService.ts:109-121 insere `...input` + `created_by: user.id` e nunca `user_id`; :123-126 `.delete().eq("id", drillId)` sem `.select()`; a tela (DRDrillsPage.tsx:153-162) tem try/catch mas um delete de 0 linhas não é erro, então cai em `toast.success("Drill removido")`. Banco: `dr_drills_member_insert` WITH CHECK `((workspace_id IN (...)) AND ((user_id = auth.uid()) OR is_workspace_admin(...)))` e `dr_drills_member_delete` USING `((user_id = auth.uid()) OR is_workspace_admin(...))`; `dr_drills.user_id` nullable sem default e o único trigger é `trg_dr_drills_updated_at` (BEFORE UPDATE), ou seja ninguém preenche a coluna. Confirmado nos dois efeitos (insert recusado para não-admin; delete silencioso).

### SSO Enterprise: lista de domínios vem semeada com dois domínios fictícios, um marcado "Verificado"

`src/pages/EnterpriseSSOPage.tsx:40`

**Defeito.** O estado inicial de `domains` é um array fixo com `{ domain: 'fatorx.app', verified: true }` e `{ domain: 'cliente-exemplo.com.br', verified: false }` (linhas 40-43). Nada é lido do banco. O aviso do topo (linhas 88-93) fala apenas que "esta tela ainda nao grava a configuracao de SSO" e que "nada e salvo" — não diz que o que está na lista é inventado, e o selo "Verificado" afirma um fato de verificação de DNS que nunca aconteceu.

**O que o usuário vê.** O administrador abre a aba "Domínios verificados", que declara "Apenas emails destes domínios podem usar SSO" (linha 323), vê fatorx.app com o selo verde "Verificado" e conclui que a verificação de domínio do workspace está concluída. Remove/adiciona domínios achando que está configurando a política de acesso.

**Evidência.** src/pages/EnterpriseSSOPage.tsx:40-43 `const [domains, setDomains] = useState<Array<{ domain: string; verified: boolean }>>([ { domain: 'fatorx.app', verified: true }, { domain: 'cliente-exemplo.com.br', verified: false }, ]);` e :355-362 `{d.verified ? (<Badge ...><CheckCircle2 .../>Verificado</Badge>)`

**Correção.** Iniciar `domains` como `[]` e estender o aviso (ou repetir um aviso na aba) dizendo que a lista é local, não persiste e nenhum domínio foi verificado.

**Refutador.** src/pages/EnterpriseSSOPage.tsx:40-43 inicializa `domains` com `{ domain: 'fatorx.app', verified: true }` e `{ domain: 'cliente-exemplo.com.br', verified: false }`, e 355-362 renderiza o selo verde "Verificado" a partir desse `verified`. Nenhuma leitura de banco no arquivo. Conferi o aviso alegado como mitigação (84-96): ele diz apenas que "nada e salvo" e que nenhum login federado é processado — não diz que a lista é inventada, e a aba (322-323) ainda afirma "Apenas emails destes domínios podem usar SSO". Procurei em ESTADO-ATUAL.md e docs/ por registro desse estado conhecido: nada sobre SSO. A página está roteada (src/App.tsx:987).

### Janelas de Congelamento: remover janela e trocar "emergência" reportam sucesso sem efeito

`src/pages/FreezeWindowsPage.tsx:146`

**Defeito.** `remove` e `toggleEmergency` chamam o service e tratam ausência de erro como sucesso (linhas 146-153 e 138-144). As policies de UPDATE/DELETE exigem `created_by = auth.uid() OR is_workspace_admin`; para quem tem a permissão de app `governance.write` mas não criou a janela nem é admin do workspace, a operação afeta 0 linhas e volta sem erro.

**O que o usuário vê.** O usuário remove a janela criada por outra pessoa, confirma no `window.confirm`, vê "Janela removida" e, após o invalidate, a janela continua lá. No switch de emergência a mudança reverte sozinha, sem mensagem — e a tela continua dizendo que hotfix é permitido quando não é.

**Evidência.** Tela — src/pages/FreezeWindowsPage.tsx:146-151: `mutationFn: async (id) => deleteFreezeWindow(id), onSuccess: () => { toast.success('Janela removida'); ...}`. Banco (leitura em produção): policy `freeze_windows_member_delete` USING `((created_by = auth.uid()) OR is_workspace_admin(auth.uid(), workspace_id))` e `freeze_windows_member_update` com o mesmo USING.

**Correção.** Fazer o service retornar as linhas afetadas (`.delete().eq('id', id).select('id')`, idem no update) e lançar quando vier vazio, para cair no `onError` já existente.

**Refutador.** Metade do achado cai. O toggle de emergência NÃO reporta sucesso falso: `updateFreezeWindow` (src/services/freezeWindowService.ts:85-92) faz `.update(patch).eq('id', id).select().single()` — com 0 linhas o PostgREST devolve PGRST116, o service lança e cai no `onError` já existente (FreezeWindowsPage.tsx:143), com toast de erro. A metade do delete fica de pé: `deleteFreezeWindow` (:96-97) é `.delete().eq('id', id)` sem `.select()`, e a página emite `toast.success('Janela removida')` em 148-151; a policy medida em produção, `freeze_windows_member_delete` USING `((created_by = auth.uid()) OR is_workspace_admin(...))`, filtra a linha enquanto `freeze_windows_member_select` deixa ver todas as janelas do workspace — então quem não criou a janela vê "removida" e ela continua na lista. Gravidade corrigida de alto para medio (um dos dois fluxos).

### Game Day inexistente ou sem permissão fica em "Carregando..." para sempre

`src/pages/GameDayLivePage.tsx:168`

**Defeito.** `getGameDay` usa `maybeSingle()` e devolve `null` quando a linha não existe ou a RLS filtra; `loadAll` então faz `setGameDay(null)` e o render para no guard `if (!gameDay)`, que só sabe dizer "Carregando...". No caminho de exceção o toast aparece, mas a tela também trava no mesmo texto.

**O que o usuário vê.** O dono abre um link antigo de game day (ou de outro workspace): a página fica eternamente em "Carregando...", sem erro, sem botão de voltar — o botão "Voltar" só existe depois do guard.

**Evidência.** src/pages/GameDayLivePage.tsx:86-87 `const gd = await getGameDay(id); setGameDay(gd);` · :94-97 `catch (e) { logger.error(...); toast.error('Falha ao carregar'); }` · :168-174 `if (!gameDay) { return ... <Card className="p-12 text-center text-muted-foreground">Carregando...</Card>` | src/services/gameDayService.ts:87-89 `.eq('id', id).maybeSingle(); if (error) throw error; return data as GameDay | null;`

**Correção.** Separar os estados: um `loading` próprio em `loadAll` e, ao terminar com `gameDay === null`, renderizar "Game day não encontrado" com o botão de voltar para /observability/game-days.

**Refutador.** Conferi. src/pages/GameDayLivePage.tsx:85-87 `const gd = await getGameDay(id); setGameDay(gd);`; :94-97 catch com `toast.error('Falha ao carregar')` e nada mais; :168-174 `if (!gameDay) { return ... <Card className="p-12 text-center text-muted-foreground">Carregando...</Card>` — sem estado de erro e sem o botão Voltar, que só existe depois do guard (:177-180). src/services/gameDayService.ts:86-89 `.eq('id', id).maybeSingle(); if (error) throw error; return data as GameDay | null;` devolve null para linha ausente ou filtrada pela RLS. A rota é alcançável: src/pages/GameDaysPage.tsx:145 e :259 navegam para /observability/game-days/<id>/live.

### IP Whitelist afirma "acesso aberto a qualquer origem" quando a consulta falha, e não avisa quando todas as entradas estão inativas

`src/pages/IPWhitelistPage.tsx:409`

**Defeito.** Dois defeitos no mesmo aviso. (a) O alerta "Whitelist desativada — Nenhum IP cadastrado … o acesso está aberto a qualquer origem" dispara em `stats.total === 0 && !isLoading` (IPWhitelistPage.tsx:409), e `stats` deriva de `entries?.length ?? 0` (L395-400) sem olhar `isError`: se a query falhar por RLS/rede, ou se `workspaceId` ainda não resolveu (`enabled: !!workspaceId`, L335; `getWorkspaceId` lança 'Workspace not found' — src/lib/agentService.ts:76), `entries` fica `undefined`, `isLoading` é falso e a tela afirma como medição que a proteção está desligada. (b) O aviso olha só o total, enquanto quem aplica a regra conta apenas as ativas: a edge `validate-access` filtra `.eq('is_active', true)` e só bloqueia se `hasIpRules` (validate-access/index.ts:129-136). Com todas as entradas desligadas pelo Switch (L529-532, que não tem confirmação) a proteção está de fato desativada e nenhum alerta aparece.

**O que o usuário vê.** (a) Falha de RLS na tabela `ip_whitelist`: a tela de segurança passa a afirmar "o acesso está aberto a qualquer origem" com os três KPIs zerados, mesmo havendo IPs cadastrados e ativos. (b) Admin desliga os 3 IPs para testar algo, vê "Entradas totais 3 / Ativas 0" sem nenhum alerta e sai achando que a restrição continua valendo — o `validate-access` já está liberando todo mundo.

**Evidência.** src/pages/IPWhitelistPage.tsx:409 `{stats.total === 0 && !isLoading && (` + L395-400 `const total = entries?.length ?? 0; const active = entries?.filter((e) => e.is_active).length ?? 0;` + L334-336 `const { data: entries, isLoading } = useQuery({ … enabled: !!workspaceId,` (sem isError) | supabase/functions/validate-access/index.ts:129-136 `.from('ip_whitelist').select('ip_address').eq('workspace_id', workspaceId).eq('is_active', true)` … `const hasIpRules = (ipRules?.length ?? 0) > 0; if (hasIpRules) {`

**Correção.** Pegar `isError` do `useQuery` e, em erro, renderizar estado de falha em vez do alerta/KPIs; e trocar a condição do alerta por `stats.active === 0` (texto distinto para "nenhum IP cadastrado" e "nenhum IP ativo").

**Refutador.** ATENÇÃO: TODAS as linhas citadas da página estão erradas — src/pages/IPWhitelistPage.tsx tem 278 linhas, não existem :334-336, :395-400, :409, :529-532 nem :537. Conferi o conteúdo real e o defeito existe: o alerta "Whitelist desativada — Nenhum IP cadastrado … o acesso está aberto a qualquer origem" está em :136-145 com condição `stats.total === 0 && !isLoading`; `stats` deriva de `entries?.length ?? 0` / `entries?.filter(e => e.is_active)` em :122-127; o useQuery está em :61-73 e de fato só desestrutura `{ data: entries, isLoading }`, sem `isError` (documentado, aliás, em docs/auditoria-design/AUDITORIA.md §5.3.1, linha da IPWhitelistPage: "Consultas 1 | Sem erro: 61"). O lado da edge confere nas linhas citadas: validate-access/index.ts:129-133 `.eq('workspace_id', ...).eq('is_active', true)` e :135-136 `const hasIpRules = (ipRules?.length ?? 0) > 0; if (hasIpRules) {` — então o item (b) é real e NÃO é o padrão genérico: com total>0 e active=0 a proteção está desligada e nenhum alerta aparece. O `window.confirm` do Switch que o achado diz faltar: o confirm existe, mas só na lixeira (:264), não no Switch (:256-259) — nisso o achado está certo.

### Grafo de conhecimento: erro de RLS vira "nenhuma entidade ainda"

`src/pages/KnowledgeGraphPage.tsx:169`

**Defeito.** A edge `cerebro-brain` action=knowledge_graph descarta o `error` de todas as consultas (`const { data: agents } = await supabase.from('agents')...`) e devolve 200 com `nodes: []`. A página, que trata `isError` corretamente, não tem como saber: cai no ramo `nodes.length === 0`.

**O que o usuário vê.** Se a RLS de `agents`/`knowledge_bases`/`knowledge_entities` negar para o usuário, a tela mostra "Entidades 0 · Relações 0" e o texto "Nenhuma entidade no grafo deste workspace ainda. Agentes, bases e ferramentas aparecem aqui assim que forem criados" — num workspace cheio de agentes. O dono conclui que o grafo está vazio em vez de sem permissão.

**Evidência.** src/pages/KnowledgeGraphPage.tsx:169-173 `) : nodes.length === 0 ? ( ... 'Nenhuma entidade no grafo deste workspace ainda...'` · :134/140 `{nodes.length}` / `{edges.length}` | supabase/functions/cerebro-brain/index.ts:130-132 `const { data: agents } = await supabase.from('agents').select('id, name, avatar_emoji, status');` (sem `error`) · :145 `const { data: kbs } = await supabase.from('knowledge_bases')...` · :165-172 idem workflows/knowledge_entities · :202-204 `return new Response(JSON.stringify({ nodes, edges }), { headers: ... })`

**Correção.** Na edge, capturar o `error` de cada select e devolver 500 (ou um campo `partial: true` com a lista de tabelas negadas) em vez de arrays vazias; a página já tem o cartão de erro pronto nas linhas 116-128 para exibir.

**Refutador.** Conferi os dois lados. supabase/functions/cerebro-brain/index.ts:131-133, :145, :147-152, :163, :167-169 e :176-178 descartam o `error` de todos os selects (`const { data: agents } = await supabase.from('agents')...`) e :202-204 devolve 200 com `{ nodes, edges }`. Importante: o client da edge é criado com ANON_KEY + Authorization do usuário (:98-101), então a RLS realmente se aplica e o cenário é possível. src/pages/KnowledgeGraphPage.tsx:169-173 cai em `nodes.length === 0` → "Nenhuma entidade no grafo deste workspace ainda...", com "Entidades 0 / Relações 0" em :134/:140. O cartão de erro da página (:116-128) existe mas nunca dispara porque a edge responde 200.

### Publicar/despublicar Help Center e excluir artigo falham em silêncio

`src/pages/KnowledgeManagementPage.tsx:228`

**Defeito.** O onClick da linha 228 faz `await updateHelpCenter(...)` sem try/catch: se o service lançar (knowledgeManagementService.ts:78 `if (error) throw error`), a promessa rejeita sem tratamento, nenhum toast aparece e o badge continua no estado anterior. Mesmo padrão na exclusão de artigo (linha 313): `deleteArticle(a.id).then(...)` sem `.catch`.

**O que o usuário vê.** Operador clica "Publicar" num Help Center e nada acontece — nenhum toast, nenhum badge mudando. Ele clica de novo várias vezes achando que o botão não pegou. Na exclusão de artigo, confirma o diálogo, o artigo permanece na lista e nenhuma mensagem explica por quê.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:228-232 `onClick={async () => { await updateHelpCenter(hc.id, { is_published: !hc.is_published }); qc.invalidateQueries(...); toast.success(...); }}` | :312-317 `if (confirm('Excluir artigo?')) { deleteArticle(a.id).then(() => { qc.invalidateQueries({ queryKey: ['kb_articles'] }); toast.success('Excluído'); }); }`

**Correção.** Envolver as duas chamadas em try/catch com `toast.error(e instanceof Error ? e.message : 'Falhou')`, como já é feito nos diálogos de criação (linhas 637-639 e 744-746).

**Refutador.** KnowledgeManagementPage.tsx:228-232 `onClick={async () => { await updateHelpCenter(...); qc.invalidateQueries(...); toast.success(...) }}` sem try/catch, e updateHelpCenter lança (knowledgeManagementService.ts:78). :312-317 `deleteArticle(a.id).then(...)` sem `.catch`. Conferi que não há rede de segurança aplicável: o `mutations.onError` global (App.tsx:181-186) só vale para useMutation, e nenhuma das duas é mutation. O contraste com os diálogos de criação (:637-639 e :747-748, ambos com try/catch + toast.error) confirma o padrão.

### Falha de leitura vira "nada criado" nas quatro listas da Gestão de Conhecimento

`src/pages/KnowledgeManagementPage.tsx:239`

**Defeito.** As queries de `knowledge_bases`, `help_centers`, `kb_articles` e `kb_query_gaps` (linhas 68-89) são lidas só pelo `data` com default `[]`; nenhuma expõe `isError`/`isLoading`. Os services lançam em erro (knowledgeService.ts:127, knowledgeManagementService.ts:41/101/270), então qualquer falha de RLS ou rede chega à tela como lista vazia e é rotulada como ausência de conteúdo. O badge de "Lacunas" (linha 161) também exibe 0.

**O que o usuário vê.** Operador sem permissão (ou com a API fora do ar) abre a página: o seletor de base aparece vazio, os cards dizem "Nenhum Help Center criado.", "Nenhum artigo. Crie o primeiro." e "Nenhuma lacuna. Execute uma análise." Ele cria tudo de novo em cima de dados que existem, ou reporta que "sumiu".

**Evidência.** src/pages/KnowledgeManagementPage.tsx:73-77 `const { data: helpCenters = [] } = useQuery({...})` (sem isError) | :239-243 `{helpCenters.length === 0 && (<div ...>Nenhum Help Center criado.</div>)}` | :260-263 `: articles.length === 0 ? (<div ...>Nenhum artigo. Crie o primeiro.</div>)` | :352-355 `{gaps.length === 0 ? (<div ...>Nenhuma lacuna. Execute uma análise.</div>)`

**Correção.** Pegar `isError`/`error` em cada useQuery e, quando houver erro, renderizar o mesmo padrão de box destrutivo já usado nas linhas 461-470 em vez do estado vazio.

**Refutador.** Conferi as quatro queries: :68-71 (knowledge_bases), :73-77 (help_centers), :79-83 (kb_articles), :85-89 (kb_gaps) — nenhuma desestrutura `isError`/`error`, ao contrário da de embeddings (:92-101, que pega `error`). Os services lançam: knowledgeService.ts:127, knowledgeManagementService.ts:41, :100-101, :286-287. Os textos de vazio conferem em :239-243, :260-263 e :352-355, e o badge de Lacunas em :160-162 conta sobre `gaps` vazio.

### Aba Embeddings afirma "todos os trechos indexados" justamente quando não conseguiu ler a saúde

`src/pages/KnowledgeManagementPage.tsx:497`

**Defeito.** A query de dead-letter só é habilitada quando `embHealth?.dead_letter > 0` (linha 106). Se `getEmbeddingHealth` falhar (erro mostrado no box das linhas 461-470) ou ainda estiver carregando, `deadLetter` é `[]` e o bloco das linhas 497-500 imprime a afirmação positiva logo abaixo da mensagem de erro — duas conclusões contraditórias na mesma tela, e a positiva é a que o operador lê.

**O que o usuário vê.** Admin abre Gestão de Conhecimento → Embeddings com RLS/rede falhando. Vê "Não foi possível ler a saúde dos embeddings" e, logo abaixo, "Nenhum chunk travado. A busca está com todos os trechos indexados." Conclui que a indexação está em dia e não investiga documentos que a busca nunca acha.

**Evidência.** src/pages/KnowledgeManagementPage.tsx:103-107 `const { data: deadLetter = [] } = useQuery({ ... enabled: !!workspaceId && (embHealth?.dead_letter ?? 0) > 0 })` | :497-500 `{deadLetter.length === 0 ? (<p ...>Nenhum chunk travado. A busca está com todos os trechos indexados.</p>)` | :461-470 box de erro de `embHealthError`

**Correção.** Envolver o bloco do dead-letter no mesmo `embHealthError ? ... :` que já guarda os cards, e trocar o texto por "nenhum chunk travado" apenas quando `embHealth` existir e `embHealthLoading` for false.

**Refutador.** KnowledgeManagementPage.tsx:103-107 `enabled: !!workspaceId && (embHealth?.dead_letter ?? 0) > 0` → `deadLetter` fica `[]` quando a saúde falha ou carrega; :497-500 o bloco "Nenhum chunk travado. A busca está com todos os trechos indexados." está FORA do ternário `embHealthError ? … : …` que termina na :495, então aparece logo abaixo do box de erro das :461-470. Baixei a gravidade de alto para medio: o erro continua visível na mesma tela (:465 "Não foi possível ler a saúde dos embeddings"), então não é medição silenciosa, é contradição.

### LGPD: export de "todos os seus dados" é truncado em 1000 linhas por tabela e erro vira contagem zero

`src/pages/LGPDCompliancePage.tsx:213`

**Defeito.** A tela promete "todos os seus dados pessoais ... Art. 18 da LGPD" e mostra as contagens devolvidas pela edge como se fossem o total. A edge aplica `.limit(1000)` em cada tabela e ignora o `error` de cada consulta (`const { data } = await ...`), então tabela que falha vira `[]` e conta 0, sem nenhum aviso de recorte.

**O que o usuário vê.** Usuário com 5.000 traces clica "Exportar dados (JSON)": baixa um arquivo com 1.000 traces e lê o toast "Dados exportados: 1000 traces, ...". Se a leitura de memórias falhar por RLS, o toast diz "0 memórias" e ele conclui que não tem memórias armazenadas. O JSON é apresentado como resposta completa a um pedido de acesso LGPD.

**Evidência.** src/pages/LGPDCompliancePage.tsx:213-216 "Baixe todos os seus dados pessoais em formato JSON, conforme Art. 18 da LGPD" e :61-65 `toast.success(`Dados exportados: ${counts.traces ?? 0} traces, ...`)` → supabase/functions/lgpd-manager/index.ts:93-131 `const { data } = await supabaseAdmin.from('agent_memories').select('*').eq('user_id', targetId).limit(1000); exportData.memories = data || []; counts.memories = (data || []).length;` (o mesmo padrão em sessions, traces e agent_eval_runs, sempre sem checar `error`).

**Correção.** Na edge, checar o `error` de cada consulta e paginar (ou devolver `truncated: true` por tabela); no front, avisar que o arquivo é parcial quando truncated vier marcado, em vez de anunciar o número como total.

**Refutador.** src/pages/LGPDCompliancePage.tsx:213-216 promete "todos os seus dados pessoais em formato JSON, conforme Art. 18 da LGPD (direito de acesso)" e :61-65 imprime as contagens devolvidas como se fossem o total. Na edge lgpd-manager, o case 'export_data' repete em agent_memories, sessions, traces e agent_eval_runs o padrão `const { data } = await supabaseAdmin.from(...).select('*').eq('user_id', targetId).limit(1000); counts.X = (data || []).length;` — sem `error` desestruturado e com limite fixo de 1000. O schema do corpo (index.ts:30) dá `scope` default 'all', então as quatro tabelas entram e o corte vale para todas. Nada na resposta sinaliza truncamento. Confirmado.

### Erro na consulta de custo vira "Sem dados no período"

`src/pages/LlmCostByCallerPage.tsx:164`

**Defeito.** Em erro a página mostra um toast e zera as linhas (:58-60); não há estado de erro persistente. Com `rows` vazio, os três KPIs mostram 0/0/$0.0000 e a tabela cai no `EmptyState "Sem dados no período"`.

**O que o usuário vê.** Falha de rede ou RLS na view `llm_cost_by_caller`: o toast some em segundos e a tela fica afirmando "Chamadas 0 · Tokens 0 · Custo total $0.0000" e "Nenhuma chamada LLM registrada neste intervalo" — ausência de medição apresentada como medição de zero gasto.

**Evidência.** src/pages/LlmCostByCallerPage.tsx:58-60 `if (error) { toast.error('Falha ao carregar custos por chamador', { description: error.message }); setRows([]); }` · :123-139 cards `totals.calls` / `totals.cost.toFixed(4)` · :164-168 `) : byCaller.length === 0 ? (<EmptyState title="Sem dados no período" ...`

**Correção.** Guardar `erro` em estado e, quando houver, renderizar Alert com "não foi possível carregar" + botão recarregar no lugar do EmptyState e dos KPIs.

**Refutador.** LlmCostByCallerPage.tsx:58-60 mostra toast e faz `setRows([])`, sem guardar estado de erro; com rows vazio os três KPIs ficam em 0/0/$0.0000 (:123-139) e a tabela cai no EmptyState 'Sem dados no período' / 'Nenhuma chamada LLM registrada neste intervalo' (:164-168). O toast é transitório; a afirmação de zero gasto é o que permanece na tela. Não há QueryErrorState nem outro tratamento no arquivo.

### Marketplace: "Total instalações" soma só a página de 60 e muda conforme a busca

`src/pages/MarketplaceMonetizedPage.tsx:77`

**Defeito.** O KPI vem de `skills.reduce((s, k) => s + k.install_count, 0)` (MarketplaceMonetizedPage.tsx:77) e `skills` é o resultado de `listSkills({ ...filters, search })`, que corta em 60 linhas (marketplaceService.ts:125 `limit = 60`, L128 `.limit(limit)`) e ainda aplica categoria, faixa de preço e busca. O rótulo é "Total instalações" (L106-109), sem nenhuma ressalva, e o cartão fica no bloco de KPIs do topo, fora da aba de navegação — parece número do marketplace inteiro.

**O que o usuário vê.** Usuário vê "Total instalações 8.430", digita "crm" na busca e o mesmo KPI cai para 120. O número nunca foi o total: é a soma do recorte atual.

**Evidência.** src/pages/MarketplaceMonetizedPage.tsx:77 `const totalInstalls = useMemo(() => skills.reduce((s, k) => s + k.install_count, 0), [skills]);` e L106-109 `label="Total instalações" value={totalInstalls.toLocaleString('pt-BR')}` | src/services/marketplaceService.ts:119-128 `limit = 60, … supabaseExternal.from('skill_registry').select('*').eq('is_public', true).limit(limit)`

**Correção.** Buscar o total por agregação (`select('install_count', { count: 'exact' })` numa query própria, sem filtros) ou renomear o cartão para "Instalações (resultados exibidos)".

**Refutador.** Conferido nas duas pontas, linhas exatas: MarketplaceMonetizedPage.tsx:77 `const totalInstalls = useMemo(() => skills.reduce((s, k) => s + k.install_count, 0), [skills])` e :105-109 `label="Total instalações"`; marketplaceService.ts:118-128 `limit = 60` no destructuring de filtros e `.eq('is_public', true).limit(limit)`, com busca por `ilike` em :130 e filtros de preço/rating em memória (:148-151). Diferente do caso GRC, aqui o rótulo diz literalmente "Total" e o cartão fica no bloco de KPIs do topo, fora da aba, enquanto o número reage à busca — é recorte apresentado como total.

### Marketplace: "Receita marketplace" mostra a receita do próprio usuário

`src/pages/MarketplaceMonetizedPage.tsx:95`

**Defeito.** O KPI do topo rotulado "Receita marketplace" usa `earnings?.total_revenue_cents` (MarketplaceMonetizedPage.tsx:95-98, com um `+ 0` inócuo), e `earnings` vem de `getCreatorEarnings()` → RPC `get_creator_earnings`, que soma apenas as compras em que o usuário logado é o criador: `WHERE creator_id = COALESCE(p_creator_id, auth.uid()) AND status = 'completed'`. O mesmo valor aparece na aba Creator com o rótulo correto "Receita total" (L245-249) — ou seja, o mesmo número é vendido como receita da plataforma no topo e como receita do criador na aba.

**O que o usuário vê.** Criador sem nenhuma venda abre a página e lê "Receita marketplace R$ 0,00", concluindo que o marketplace não faturou nada. Quem vendeu lê o próprio faturamento como se fosse o da plataforma.

**Evidência.** src/pages/MarketplaceMonetizedPage.tsx:93-98 `<StatCard icon={DollarSign} label="Receita marketplace" value={formatPrice((earnings?.total_revenue_cents ?? 0) + 0)} />` | src/services/marketplaceService.ts:221-222 `export async function getCreatorEarnings … rpcCall('get_creator_earnings', {})` | supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:409-419 `FROM public.skill_purchases WHERE creator_id = COALESCE(p_creator_id, auth.uid()) AND status = 'completed'`

**Correção.** Renomear o cartão para "Sua receita" (ou remover o duplicado do topo) e, se o número da plataforma for mesmo desejado, criar RPC própria agregando `skill_purchases` sem o filtro por `creator_id`.

**Refutador.** Conferi o SQL. MarketplaceMonetizedPage.tsx:93-98 `label="Receita marketplace" value={formatPrice((earnings?.total_revenue_cents ?? 0) + 0)}`; marketplaceService.ts:221-223 `getCreatorEarnings` → `rpcCall('get_creator_earnings', {})`; a função em supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:409-419 soma `FROM public.skill_purchases WHERE creator_id = COALESCE(p_creator_id, auth.uid()) AND status = 'completed'`. O mesmo valor aparece com o rótulo certo na aba Creator (:245-249 "Receita total"). Mislabel confirmado: criador sem venda lê "Receita marketplace R$ 0,00".

### Runtime OpenClaw: VPS fora do ar aparece como "nenhum agent" e "nenhum SKILL.md instalado"

`src/pages/OpenclawDeployPage.tsx:56`

**Defeito.** As queries de agents (56-64) e skills (66-74) usam `retry: false` e não expõem `error` — ao contrário da de health, que expõe e mostra o erro na aba Visão Geral. Como `invokeOpenclaw` lança quando o proxy devolve não-2xx (serviço, linhas 97-114), qualquer falha do proxy/VPS deixa as listas vazias.

**O que o usuário vê.** O token do OpenClaw expira. As abas mostram "Agents (0)" e "Skills (0)" e as mensagens "Nenhum agent encontrado no runtime OpenClaw" / "Nenhum SKILL.md instalado" — como se o runtime estivesse íntegro e vazio. Quem lê conclui que precisa recriar os agentes, não que a conexão caiu.

**Evidência.** src/pages/OpenclawDeployPage.tsx:56-64 `const { data: agents = [], isLoading: agentsLoading, refetch: refetchAgents } = useQuery({ … retry: false })` (sem `error`), contra 44-54 onde health expõe `error: healthError` e o render 178-181 o mostra; 209-215 `<p>Nenhum agent encontrado no runtime OpenClaw.</p>`; 243-249 `<p>Nenhum SKILL.md instalado.</p>`. Lado do serviço: src/services/openclawDeployService.ts:97-114 `throw wrapped;`.

**Correção.** Expor `error: agentsError`/`error: skillsError` e, quando houver erro, renderizar o mesmo bloco destrutivo usado para `healthError` em vez do estado vazio.

**Refutador.** src/pages/OpenclawDeployPage.tsx:56-64 e :66-74 desestruturam só `data`/`isLoading`/`refetch` com `retry: false`, contra :44-54 onde a query de health expõe `error: healthError` e o render o mostra em :178-181. Os estados vazios estão em :209-215 "Nenhum agent encontrado no runtime OpenClaw." e :243-249 "Nenhum SKILL.md instalado.". O serviço lança mesmo: src/services/openclawDeployService.ts:97-114 `throw wrapped;` em `invokeOpenclaw`, e `listOpenclawAgents` (:140-150) não captura. Nenhum tratamento compensatório no arquivo.

### Portal do Agente: conversa do agente anterior continua na tela ao trocar de agente

`src/pages/PortalAgentePage.tsx:136`

**Defeito.** `<AssistenteAgent agente={agenteAtual.id} … titulo={agenteAtual.name} />` é renderizado sem `key` (linha 136-142). Trocar a seleção muda só as props; como o histórico (`turnos`) e o custo vivem no estado interno do componente (AssistenteAgent.tsx:43-47), React reaproveita a mesma instância e o estado sobrevive à troca.

**O que o usuário vê.** O colaborador conversa com o agente "Vendedor", depois clica em "Suporte" na lista à esquerda. O painel passa a se chamar "Suporte" e exibe o badge do sistema, mas as mensagens e o custo em US$ mostrados são os da conversa com o Vendedor. A próxima pergunta vai para o Suporte e entra no meio desse histórico, misturando duas conversas na mesma tela.

**Evidência.** src/pages/PortalAgentePage.tsx:135-142 `{agenteAtual ? (<AssistenteAgent agente={agenteAtual.id} sistemaOrigem={sistema} … titulo={agenteAtual.name} … />)` — sem prop `key`; src/components/assistant/AssistenteAgent.tsx:43-47 `const [turnos, setTurnos] = useState<Turno[]>([]); … const [custo, setCusto] = useState<number | null>(null);` (estado local, nenhum efeito o reseta quando `agente` muda).

**Correção.** Adicionar `key={`${agenteAtual.id}-${sistema}`}` ao `<AssistenteAgent>` para remontar o painel quando o agente (ou o sistema de origem) mudar.

**Refutador.** src/pages/PortalAgentePage.tsx:135-142 renderiza `<AssistenteAgent agente={agenteAtual.id} sistemaOrigem={sistema} … titulo={agenteAtual.name} className="h-[520px]" />` sem prop `key` (só muda props). A troca é possível pela lista: :116-120 `<button … onClick={() => setAgenteEscolhido(agente.id)}>`. Do outro lado, src/components/assistant/AssistenteAgent.tsx:43-47 guarda `turnos`, `texto`, `erro` e `custo` em estado local e não há NENHUM `useEffect` no componente (li :30-130) que os reseta quando `agente` muda — `enviar` só usa `agente` na dependência do useCallback (:79). Logo o histórico e o custo em US$ (:91-93) sobrevivem à troca e a próxima pergunta entra no mesmo fio.

### Falha ao carregar o postmortem deixa a tela completamente em branco

`src/pages/PostmortemEditorPage.tsx:185`

**Defeito.** No catch do `load` (linhas 82-87) só há um toast e `setLoading(false)`; `pm` continua null, e a linha 185 `if (!pm) return null;` renderiza nada. Não há cabeçalho, botão de voltar nem nova tentativa.

**O que o usuário vê.** Operador abre /observability/postmortems/:id com a API instável. O toast "Falha ao carregar" some em poucos segundos e sobra uma página totalmente vazia; sem o botão de voltar da linha 197 ele precisa usar o histórico do navegador.

**Evidência.** src/pages/PostmortemEditorPage.tsx:82-87 `} catch (e) { logger.error("load postmortem failed", e); toast.error("Falha ao carregar"); } finally { setLoading(false); }` | :185 `if (!pm) return null;`

**Correção.** Guardar o erro em estado e, quando `!pm && !loading`, renderizar um bloco com a mensagem, o botão "Voltar" e um "Tentar de novo" que chama `load()`.

**Refutador.** PostmortemEditorPage.tsx:82-87 no catch só há `logger.error` + `toast.error("Falha ao carregar")` + `setLoading(false)`; `pm` continua null e :185 `if (!pm) return null;` não renderiza nada — o botão "Voltar" só existe dentro do return (:197). Confirmei que o caminho "não encontrado" é diferente (:65-69 navega de volta), então o branco é só o caminho de exceção.

### Timeline do postmortem exibe e grava o horário em UTC como se fosse local

`src/pages/PostmortemEditorPage.tsx:284`

**Defeito.** O input `datetime-local` recebe `new Date(t.at).toISOString().slice(0,16)` (linha 284), que é relógio UTC, e devolve `new Date(e.target.value).toISOString()` (linha 285), que interpreta o texto como horário LOCAL. Ida e volta são assimétricas: o valor mostrado está deslocado pelo offset do fuso (−3h no Brasil) e cada reedição desloca de novo. Além disso, limpar o campo manda `new Date('')` → Invalid Date → `toISOString()` lança e a alteração é descartada sem aviso.

**O que o usuário vê.** Autor clica "+ Evento" às 17:00 (BRT) e o campo já aparece como 20:00. Corrige para 17:00 e salva; ao reabrir o postmortem o evento mostra 20:00 outra vez. A cronologia publicada do incidente fica com todos os horários 3 horas adiantados.

**Evidência.** src/pages/PostmortemEditorPage.tsx:282-287 `<Input type="datetime-local" value={t.at ? new Date(t.at).toISOString().slice(0, 16) : ""} onChange={(e) => updateTimelineRow(i, { at: new Date(e.target.value).toISOString() })} />`

**Correção.** Usar o mesmo fuso nos dois sentidos: no `value`, subtrair o offset antes de fatiar (`new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,16)`); no `onChange`, ignorar valor vazio (`if (!e.target.value) return;`).

**Refutador.** PostmortemEditorPage.tsx:282-287: `value={t.at ? new Date(t.at).toISOString().slice(0, 16) : ""}` (relógio UTC num campo `datetime-local`) e `onChange={(e) => updateTimelineRow(i, { at: new Date(e.target.value).toISOString() })}` (texto lido como horário local). Ida e volta assimétricas, deslocamento igual ao offset do fuso a cada reedição. O caso do campo limpo também confere: `new Date("")` é Invalid Date e `.toISOString()` lança RangeError dentro do handler — React 18 não leva erro de event handler para ErrorBoundary, então a alteração é descartada sem aviso. Verifiquei que addTimelineRow (:133) grava `new Date().toISOString()`, o que produz o campo já deslocado.

### Action item concluído mostra um ✓ verde, mas o botão apaga o item sem confirmação

`src/pages/PostmortemEditorPage.tsx:393`

**Defeito.** O mesmo botão chama sempre `handleDeleteAction(a.id)` (linha 393), mas troca o ícone conforme o status: lixeira vermelha quando aberto, CheckCircle2 verde quando `status === 'done'` (linha 394). Não há confirmação nem `aria-label` — para leitor de tela e para navegação por teclado é um botão sem nome que executa exclusão definitiva.

**O que o usuário vê.** Dono marca a ação como "Concluído", o ícone vira um check verde e ele clica achando que confirma a conclusão. A ação é apagada do banco na hora, sem diálogo e sem desfazer — some do postmortem e da contagem do cabeçalho.

**Evidência.** src/pages/PostmortemEditorPage.tsx:393-395 `<Button variant="ghost" size="icon" className="col-span-1 h-7 w-7" onClick={() => handleDeleteAction(a.id)}>{a.status === "done" ? <CheckCircle2 className="h-3.5 w-3.5 text-nexus-emerald" /> : <Trash2 className="h-3.5 w-3.5 text-destructive" />}</Button>` | :173-180 `handleDeleteAction` chama `deleteActionItem` direto

**Correção.** Manter sempre o ícone de lixeira, adicionar `aria-label={\`Excluir ação: ${a.description}\`}` e pedir confirmação antes de `deleteActionItem` (o estado "done" já é indicado pelo Select da linha 384).

**Refutador.** PostmortemEditorPage.tsx:393-395 o mesmo `onClick={() => handleDeleteAction(a.id)}` troca só o ícone (`a.status === "done" ? <CheckCircle2 .../> : <Trash2 .../>`), sem texto, sem `aria-label` e sem confirmação; :173-180 handleDeleteAction chama `deleteActionItem` direto e remove do estado. Conferi que o status já é editável pelo Select da :384-392, então o check verde no botão de excluir é puramente enganoso. Contagem do cabeçalho em :345 cai junto.

### Post-mortems: "Carregando…" eterno quando o workspace não resolve

`src/pages/PostmortemsPage.tsx:96`

**Defeito.** `loading` nasce `true` (PostmortemsPage.tsx:84) e `load()` sai na primeira linha quando `workspaceId` é indefinido, antes de qualquer `setLoading(false)` (L96-98). `useWorkspaceId` resolve por `getWorkspaceId()`, que LANÇA `new Error('Workspace not found')` quando o usuário não tem workspace (src/lib/agentService.ts:75-76) — nesse caso `data` fica indefinido para sempre e nada desliga o `loading`.

**O que o usuário vê.** Usuário sem workspace (ou com falha ao listar workspaces) abre /observability/postmortems e fica indefinidamente em "Carregando…", sem erro, enquanto os KPIs do topo exibem 0 em tudo.

**Evidência.** src/pages/PostmortemsPage.tsx:84 `const [loading, setLoading] = useState(true);` e L96-98 `const load = useCallback(async () => { if (!workspaceId) return; setLoading(true);` | src/lib/agentService.ts:72-76 `export async function getWorkspaceId(): Promise<string> { … if (workspaces.length === 0) throw new Error('Workspace not found');`

**Correção.** Pegar também `isError`/`isLoading` de `useWorkspaceId` e, quando o workspace falhar ou vier vazio, `setLoading(false)` e renderizar mensagem de erro/sem-workspace.

**Refutador.** Linhas exatas. PostmortemsPage.tsx:84 `const [loading, setLoading] = useState(true)`; :96-98 `const load = useCallback(async () => { if (!workspaceId) return; setLoading(true);` — o único `setLoading(false)` do arquivo é :118, depois do return antecipado (confirmei por grep: só existem :98 e :118). `useWorkspaceId` (src/hooks/use-data.ts:42-48) chama `getWorkspaceId()`, que lança `new Error('Workspace not found')` em src/lib/agentService.ts:76 quando `workspaces.length === 0`; a página só lê `data`, então em erro `workspaceId` fica undefined para sempre e :232 renderiza "Carregando…" indefinidamente, com os KPIs do topo em 0. Nenhum QueryErrorState na página.

### Post-mortems: falha ao ler action items zera o KPI "Ações Abertas"

`src/pages/PostmortemsPage.tsx:109`

**Defeito.** A segunda consulta de `load()` desestrutura só `data` (PostmortemsPage.tsx:109-113), sem checar `error`: se a leitura de `postmortem_action_items` falhar, `actions` vira `[]` e a tela apresenta como medição o KPI "Ações Abertas 0" (L199-206 com `stats.open_actions`, L171), o rodapé de cada documento perde o aviso "N ação(ões) pendente(s)" (L257-261) e o diálogo de detalhe afirma "Nenhuma ação registrada." (L386-388). A primeira consulta, a de `postmortems`, trata o erro (L104), o que torna o contraste visível.

**O que o usuário vê.** RLS nega `postmortem_action_items`. O time abre a página depois de um incidente SEV1, lê "Ações Abertas 0" e "Nenhuma ação registrada" e dá o follow-up por encerrado — as ações continuam abertas no banco.

**Evidência.** src/pages/PostmortemsPage.tsx:109-113 `const { data: ai } = await supabase.from("postmortem_action_items").select("id,postmortem_id,description,owner_name,due_date,priority,status").in("postmortem_id", ids); setActions((ai ?? []) as ActionItem[]);` e L171 `open_actions: actions.filter((a) => a.status === "open" || a.status === "in_progress").length,` | contraste na mesma função: L104 `if (error) toast.error("Erro ao carregar post-mortems");`

**Correção.** Desestruturar `error` nessa consulta, mostrar toast e um marcador de "ações indisponíveis" no KPI/detalhe em vez de zero.

**Refutador.** Linhas exatas e o contraste interno também. PostmortemsPage.tsx:109-113 `const { data: ai } = await supabase.from("postmortem_action_items").select(...).in("postmortem_id", ids); setActions((ai ?? []) as ActionItem[]);` — sem `error`, enquanto a consulta de cima trata (:104 `if (error) toast.error("Erro ao carregar post-mortems")`). Com `actions` vazio, :171 `open_actions` vira 0 e é exibido como KPI "Ações Abertas" (:200-205), o aviso de pendência some do rodapé (:259) e o diálogo afirma "Nenhuma ação registrada." (:387). É número apresentado como medição, não lista vazia inócua.

### Prompt Editor: aba "Telemetria" abre em branco (TabsTrigger sem TabsContent)

`src/pages/PromptEditorPage.tsx:243`

**Defeito.** Existe TabsTrigger value="telemetry", mas o Tabs só tem TabsContent para 'editor', 'versions' e 'score'. O conteúdo da telemetria está comentado no topo do arquivo.

**O que o usuário vê.** Usuário clica na aba "Telemetria" no editor de prompt: a aba fica selecionada e a área de conteúdo some por completo — nenhuma mensagem, nenhum vazio desenhado, só espaço em branco abaixo das abas. Parece tela quebrada.

**Evidência.** src/pages/PromptEditorPage.tsx:243-248 `<TabsTrigger value="telemetry" ...><Activity .../> Telemetria</TabsTrigger>`; TabsContent existentes apenas em :251 `value="editor"`, :422 `value="versions"` e :607 `value="score"`; :170-172 `// Telemetry data simulation` / `// const qualityStats = [ ... ];`

**Correção.** Remover o TabsTrigger "telemetry" enquanto não houver conteúdo, ou adicionar um `<TabsContent value="telemetry">` com estado vazio honesto.

**Refutador.** src/pages/PromptEditorPage.tsx:243-248 `<TabsTrigger value="telemetry">... Telemetria</TabsTrigger>`. Os únicos TabsContent do arquivo (grep no arquivo inteiro) são :251 `value="editor"`, :422 `value="versions"` e :607 `value="score"` — não há `value="telemetry"`. O conteúdo está comentado em :170-172 (`// Telemetry data simulation` / `// const qualityStats = [ ... ]`). Radix não desenha nada para um value sem content: área em branco, sem mensagem. Confirmado.

### Fórum público rotula como total uma lista cortada em 50 tópicos

`src/pages/PublicForumPage.tsx:97`

**Defeito.** `listThreads` corta em `.limit(KB_PAGE_SIZE)` (knowledgeManagementService.ts:334, com KB_PAGE_SIZE = 50 na linha 10) e a tela imprime `{threads.length} tópicos` como se fosse a contagem do fórum (linha 97). Não há paginação, botão "ver mais" nem aviso. O próprio service documenta esse cuidado para posts (comentário das linhas 360-362, que usa leitura completa justamente porque a contagem aparece na tela), mas a lista de threads ficou de fora.

**O que o usuário vê.** Fórum com 300 tópicos: o visitante lê "50 tópicos", vê 50 links e conclui que o resto não existe. Qualquer tópico fora dos 50 mais recentes/fixados fica inalcançável pela navegação.

**Evidência.** src/pages/PublicForumPage.tsx:97 `<h2 className="text-title-sm font-semibold">{threads.length} tópicos</h2>` | src/services/knowledgeManagementService.ts:326-336 `.from('forum_threads_safe').select('*')... .limit(KB_PAGE_SIZE);` e :10 `export const KB_PAGE_SIZE = 50;`

**Correção.** Pedir `{ count: 'exact' }` em listThreads e devolver `{ data, total }`; a tela exibe o total e um "carregar mais" (ou, no mínimo, "mostrando os 50 mais recentes").

**Refutador.** knowledgeManagementService.ts:326-336 `listThreads` termina em `.limit(KB_PAGE_SIZE)` e :10 `export const KB_PAGE_SIZE = 50;`. PublicForumPage.tsx:97 `<h2 …>{threads.length} tópicos</h2>`, e a query da :87-90 não pagina; li a seção inteira (87-199) e não há "ver mais". O contraste citado também confere: :359-372 `listPosts` usa `lerTudo` com o comentário :360-362 explicando que a contagem na tela exige leitura completa — cuidado que ficou só nos posts.

### Clicar num [[wikilink]] na nota pública apaga a nota da tela

`src/pages/PublicNoteView.tsx:40`

**Defeito.** A página renderiza os wikilinks com `resolve` fixo em `() => null`, então `renderWikilinksToMarkdown` emite `[texto](wikilink:new/...)` (wikilink.ts:134). O `defaultUrlTransform` do react-markdown v10 derruba protocolos fora de http/https/mailto/xmpp e devolve string vazia, produzindo `<a href="">`. Em HTML, href vazio navega para a URL atual sem o fragmento — e o conteúdo inteiro mora no fragmento.

**O que o usuário vê.** Quem recebeu o link público clica em qualquer `[[Outra nota]]` no corpo: a página recarrega em /share/n sem o `#payload` e mostra "Não foi possível abrir este link — Nenhum conteúdo compartilhado nesta URL.". A nota só volta pelo botão voltar ou reenviando o link.

**Evidência.** src/pages/PublicNoteView.tsx:39-42 `renderWikilinksToMarkdown(snap.body_md, () => null)` · :88 `<ReactMarkdown remarkPlugins={[remarkGfm]}>{rendered}</ReactMarkdown>` | src/lib/wikilink.ts:132-135 `out += \`[${display}](wikilink:new/${encodeURIComponent(l.targetType)}/...)\`` | node_modules/react-markdown/lib/index.js:421-442 `defaultUrlTransform` → `return ''` quando o protocolo não casa `safeProtocol = /^(https?|ircs?|mailto|xmpp)$/i` | src/pages/PublicNoteView.tsx:21-26 o conteúdo vem de `window.location.hash`

**Correção.** Na view pública, renderizar wikilink não-resolvido como texto, não como link: passar um `components={{ a: ... }}` que ignore href vazio, ou mudar a chamada da linha 40 para um resolve que devolva `#` (âncora inócua) em vez de `null`.

**Refutador.** Conferi as quatro pontas. src/pages/PublicNoteView.tsx:39-41 `renderWikilinksToMarkdown(snap.body_md, () => null)` e :88 `<ReactMarkdown remarkPlugins={[remarkGfm]}>`; src/lib/wikilink.ts:134 emite `[display](wikilink:new/...)` quando resolve devolve null. react-markdown instalado é 10.1.0 e node_modules/react-markdown/lib/index.js:421-442 `defaultUrlTransform` devolve `''` quando o protocolo não casa `safeProtocol = /^(https?|ircs?|mailto|xmpp)$/i` — para `wikilink:new/...` o `:` (índice 8) vem ANTES da `/` (índice 12), logo nenhuma das saídas antecipadas se aplica e o href vira string vazia. O conteúdo vem só do fragmento (:21-26) e o app usa BrowserRouter (App.tsx:7,239) com a rota /share/n em :264, então o href vazio resolve para a URL sem fragmento. Única parte que não exercitei em navegador real é a navegação do `<a href="">`; o resto está verificado no código instalado.

### Replay & Fork: falha ao carregar snapshots vira "nenhuma execução"; exclusão de fork que falha não avisa nada

`src/pages/ReplayForkPage.tsx:104`

**Defeito.** Dois caminhos silenciosos. (a) O catch de `loadSnapshots` só chama `logger.error` (:104-108) e deixa `executions` vazio: a tela mostra "Nenhuma execução com snapshots forenses ainda". (b) `handleDeleteFork` só reage ao sucesso (`if (ok) {...}`, :211-217); como `replayForkService.remove` devolve `false` em erro (replayForkService.ts:101-105), uma exclusão negada pelo RLS não emite toast nenhum — o fork continua na lista e nada é dito. `replayForkService.list` tem o mesmo padrão (`return []` no erro, :52-55), então falha de leitura vira "Nenhum fork ainda".

**O que o usuário vê.** O usuário clica na lixeira de um fork; nada acontece: sem toast, sem sumiço da linha. Ele clica mais três vezes achando que o botão não pegou. Em outro cenário, uma falha de rede ao abrir a página é apresentada como "ainda não há snapshots forenses" — exatamente o oposto do diagnóstico.

**Evidência.** src/pages/ReplayForkPage.tsx:104-108 `} catch (e) { logger.error('Failed to load snapshots', e); } finally { setLoading(false); }`, :288-292 `{!loading && executions.length === 0 && (... 'Nenhuma execução com snapshots forenses ainda.')}`, :210-217 `const ok = await replayForkService.remove(id); if (ok) { toast.success('Fork removido'); ... }`. Outro lado: src/services/replayForkService.ts:99-106 `if (error) { logger.error(...); return false; }` e :52-55 `if (error) { logger.error(...); return []; }`.

**Correção.** No catch de `loadSnapshots`, guardar a mensagem em estado e renderizá-la no lugar do estado vazio; em `handleDeleteFork`, adicionar `else toast.error('Falha ao remover fork')`.

**Refutador.** Parte (a) confirmada e alcançável: ReplayForkPage.tsx:103-108 o catch só chama `logger.error` e o finally desliga o loading, e :288-292 renderiza 'Nenhuma execução com snapshots forenses ainda' — uma negativa de RLS ou queda de rede é indistinguível de vazio. Parte (b) confirmada no código (:210-217 `if (ok) {…}` sem else; replayForkService.ts:99-106 `return false` no erro; :47-55 `return []` no erro) mas hoje inalcançável: replay_forks tem 0 linhas na produção e um fork só pode ser criado a partir de um snapshot, e nada no repo grava forensic_snapshots. Confirmo o achado pela parte (a); (b) fica como defeito latente.

### RolePermissions: falha ao ler role_permissions mostra a função com zero permissões

`src/pages/RolePermissionsPage.tsx:220`

**Defeito.** RolePermissionsPage.tsx:220-226 desestrutura só `data` de `fromTable('role_permissions').select('permission_id').eq('role_id', roleId)` — o erro do PostgREST não é lido nem lançado, e por não ser exceção o `catch` do bloco (L228) também não pega. Com `rps` nulo, `granted` vira um Set vazio e a tela renderiza o contador "Total de permissões concedidas 0 / N" (L281-286) e TODAS as permissões com `XCircle` e opacidade de negado (L309-315), sem nenhum aviso.

**O que o usuário vê.** RLS ou rede nega a leitura de `role_permissions`. O admin abre /rbac/roles/admin e lê que a função admin não tem nenhuma permissão; se "corrigir" clicando nos toggles, passa a conceder permissões que já existiam (e o contador continua mentindo até recarregar).

**Evidência.** src/pages/RolePermissionsPage.tsx:220-226 `const { data: rps } = await fromTable('role_permissions').select('permission_id').eq('role_id', roleId); const permIds = new Set(((rps ?? []) as Array<Record<string, unknown>>).map(…)); setGranted(permIds);` e L281-286 `{grantedCount} … / {allPerms.length}` | src/services/rbacService.ts:110-118 (o padrão da casa checa: `if (error) throw error;`)

**Correção.** Desestruturar `error` nessa consulta e lançar (cai no `catch` que já existe e mostra o toast), em vez de tratar ausência de dado como ausência de permissão.

**Refutador.** ATENÇÃO: as linhas citadas não existem — src/pages/RolePermissionsPage.tsx tem 215 linhas (não há :220-226, :281-286 nem :309-315). O defeito, porém, é real e está em :78-84: `const { data: rps } = await fromTable('role_permissions').select('permission_id').eq('role_id', roleId);` — o erro do PostgREST não é lido nem lançado, logo o `catch` de :86-89 (que mostra toast) não dispara, `granted` fica Set vazio, o contador "Total de permissões concedidas" imprime 0 / N (:123 e :138-144) e todas as permissões vão para o ramo `XCircle` + `opacity-50` (:167-173). O padrão da casa realmente checa: rbacService.ts:110-118 `if (error) throw error`. O agravante do achado procede: os toggles estão ligados e habilitados para admin (:188-194, `canEdit = isAdmin`), então "corrigir" na tela reconcede o que já existia.

### Roteamento: remover rota é destrutivo, de um clique, sem confirmação

`src/pages/RoutingConfigPage.tsx:337`

**Defeito.** O ícone de lixeira de cada linha chama `handleDelete(r.id)` direto (linha 337), que executa `deleteRoute` → `DELETE from agent_routing_config` (agentRoutingService.ts:143-149). Não há diálogo de confirmação, nem undo, nem optimistic rollback — e o botão fica no fim da ordem de tabulação de cada linha, logo depois do Switch de ativação, numa tabela que pode ter dezenas de linhas.

**O que o usuário vê.** O operador quer pausar uma rota, erra um pixel (ou tabula até o último controle da linha e tecla Enter) e a rota de roteamento de eventos é apagada do banco na hora; os eventos daquela origem param de chegar ao agente e não há como desfazer pela tela — só recriando pelos painéis Bitrix24/WhatsApp.

**Evidência.** src/pages/RoutingConfigPage.tsx:332-341 `<Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => handleDelete(r.id)} aria-label={t('routing.delete')}>` e :100-108 `const handleDelete = async (id: string) => { try { await deleteRoute(id); ...` — contra src/services/agentRoutingService.ts:143-144 `export async function deleteRoute(id: string): Promise<void> { const { error } = await supabaseExternal.from('agent_routing_config').delete().eq('id', id);`

**Correção.** Envolver a exclusão num `AlertDialog` nomeando origem + evento da rota (o padrão já usado em outras telas), confirmando antes de chamar `deleteRoute`.

**Refutador.** src/pages/RoutingConfigPage.tsx:332-341 chama `handleDelete(r.id)` direto no onClick; 100-108 chama `deleteRoute` sem diálogo nem undo, e src/services/agentRoutingService.ts:143-144 é `DELETE ... .eq('id', id)`. Não há AlertDialog no arquivo. Corrijo o exagero do achado: o botão da lixeira é um `<Button>` com `aria-label` (338) — Enter nele disparar a ação é comportamento normal de botão, não um defeito de ordem de tabulação; o defeito real é só a ausência de confirmação.

### Busca: resultado da consulta anterior continua na tela depois de uma busca que falhou

`src/pages/SearchPage.tsx:37`

**Defeito.** O catch de runSearch mostra um toast mas não limpa `results`. O cabeçalho continua 'Resultados (N)' com os cards da busca anterior, agora ao lado do novo texto digitado na caixa.

**O que o usuário vê.** Usuário busca 'contrato', recebe 8 resultados. Busca 'fornecedor', a edge falha (timeout/429). O toast some em segundos e sobram os 8 cards de 'contrato' sob o termo 'fornecedor' — o usuário lê como resposta à segunda busca.

**Evidência.** src/pages/SearchPage.tsx:30-43 `try { const r = await semanticSearch(...); setResults(r.results); } catch (e) { toast.error('Falha na busca', ...) }` — nenhum `setResults([])` no catch; :103-105 `Resultados {results.length > 0 && (<span>({results.length})</span>)}`; :131-132 `!loading && results.map(...)`. O service propaga o erro: src/services/searchService.ts:42-45.

**Correção.** No catch da linha 37, `setResults([]); setCached(false);` e guardar o erro em estado para exibir 'a busca falhou' no lugar da lista.

**Refutador.** SearchPage.tsx:30-43: o catch (:37-40) só emite toast.error, sem `setResults([])` nem `setCached(false)`; o toast some e :103-105 segue mostrando 'Resultados ({results.length})' e :131-132 `!loading && results.map(...)` segue renderizando os cards da busca anterior, agora sob o termo novo da caixa (:70 `value={query}`). O service propaga o erro (searchService.ts, semanticSearch) e o `cache hit` de :107-111 também fica preso ao valor antigo. Cenário permitido pela UI: o botão só fica disabled durante `loading` (:78).

### Inventário de secrets corta em 50 linhas enquanto o card "Total" conta o workspace inteiro

`src/pages/SecretsRotationPage.tsx:249`

**Defeito.** `listManagedSecrets` aplica `.limit(50)` (serviço, linha 105) e a página não usa `JanelaAviso` nem qualquer aviso de recorte; o título da tabela imprime `Inventário ({filtered.length})` sobre essas 50 linhas, ao lado do card "Total" que vem do RPC contando todos os secrets do workspace.

**O que o usuário vê.** Workspace com 80 secrets: o card diz "Total 80", a tabela diz "Inventário (50)" e os 30 secrets mais distantes do vencimento (ordem é `next_rotation_due` asc) simplesmente não existem na tela — sem botão de carregar mais e sem aviso. Um secret recém-cadastrado com data distante some da lista logo após ser criado.

**Evidência.** src/services/secretsRotationService.ts:100-108 `.order('next_rotation_due', …).limit(GRC_PAGE_SIZE)` com `GRC_PAGE_SIZE = 50` (linha 10); src/pages/SecretsRotationPage.tsx:249 `<CardTitle …>Inventário ({filtered.length})</CardTitle>` e 238 `<StatCard label="Total" value={summary?.total ?? 0} …>` (RPC sem limite: migration 20260418130622_…sql:249 `COUNT(*)`).

**Correção.** Envolver a tabela com `<JanelaAviso carregados={secrets.length} total={summary?.total ?? 0} passo={50} onMais={…}>` e aceitar um parâmetro de limite em `listManagedSecrets`.

**Refutador.** src/services/secretsRotationService.ts:10 `GRC_PAGE_SIZE = 50` e a listagem ordena por `next_rotation_due` asc com `.limit(GRC_PAGE_SIZE)`; src/pages/SecretsRotationPage.tsx:249 `Inventário ({filtered.length})` e :238 `StatCard label="Total" value={summary?.total ?? 0}`, cujo total é `COUNT(*)` sem teto (migration 20260418130622_…sql:248-256). `grep -c JanelaAviso src/pages/SecretsRotationPage.tsx` = 0, enquanto outras telas do mesmo repo usam o aviso (WebhookEventsPage.tsx:256, SystemJobsPage.tsx:379, ForensicSnapshotsPage.tsx:~163). O teto em si é decisão registrada (docs/auditoria-2026-12-14/itens.csv:2129, etapa 261 — 18 services de GRC com limit); o defeito que sobra é o recorte sem aviso ao lado de um total cheio, não o limit.

### Marketplace: filtro de licença roda só sobre as 50 primeiras skills e anuncia "nenhuma skill" como se fosse o catálogo inteiro

`src/pages/SkillsMarketplacePage.tsx:78`

**Defeito.** A query pede `limit: 50` sem `page` (linhas 78-86) e `listSkills` fixa `page = 1` e aplica `.range(0, 49)` ordenando por `install_count DESC` (skillsRegistryService.ts:43-50). O filtro de licença é aplicado no cliente, depois, sobre esse recorte (linha 91). A tela não tem paginação nem "carregar mais", e o rodapé `{skills.length} de {data.total} skills` (linha 180) usa o `count: 'exact'` do catálogo inteiro.

**O que o usuário vê.** Com 300 skills públicas e as de licença MIT fora do top-50 por instalações, o usuário escolhe "MIT" e lê "Nenhuma skill encontrada — Nenhuma skill nesta faixa de licença. Tente \"Todas as licenças\"", conclusão falsa sobre o catálogo; e, mesmo sem filtro, não existe caminho para ver da 51ª em diante.

**Evidência.** src/pages/SkillsMarketplacePage.tsx:80-85 `queryFn: () => listSkills({ search: search || undefined, category: category === 'all' ? undefined : category, limit: 50, })` e :91 `const skills = filterSkillsByLicense(data?.skills ?? [], license);` — contra src/services/skillsRegistryService.ts:43-50 `const { category, search, page = 1, limit = 20 } = options || {}; ... .order('install_count', { ascending: false }).range((page - 1) * limit, page * limit - 1);`

**Correção.** Passar `license` ao serviço (filtrando por `source_license` no banco com os aliases já normalizados) ou paginar a tela (estado de `page` + botão "carregar mais"); enquanto o recorte existir, o vazio deve dizer que só as 50 mais instaladas foram avaliadas.

**Refutador.** SkillsMarketplacePage.tsx:78-86 pede `limit: 50` sem `page`; src/services/skillsRegistryService.ts:43-50 fixa `page = 1` e aplica `.range(0, 49)` ordenado por `install_count DESC`; o filtro de licença é cliente, depois (linha 91), e o rodapé 178-186 usa `data.total` (count exact). Não há paginação nem "carregar mais" no arquivo. Medido em produção: skill_registry tem 72 linhas, todas públicas — 22 skills já estão fora da janela hoje, e o vazio do filtro (160-169) afirma "Nenhuma skill nesta faixa de licença" sobre um recorte de 50.

### Marketplace: botão "Instalar" não instala nada e não leva a lugar nenhum

`src/pages/SkillsMarketplacePage.tsx:227`

**Defeito.** O botão "Instalar" de cada card só emite `toast.info('Selecione um agente para instalar "<nome>"')` (linha 231). Não há seletor de agente, diálogo, navegação nem chamada a serviço nesta página — o `skillsRegistryService` tem a função de instalação, mas ela não é importada aqui (imports na linha 23 trazem só `listSkills` e o tipo). A instrução do toast aponta para um passo que a tela não oferece.

**O que o usuário vê.** O usuário clica em Instalar numa skill, recebe um aviso mandando selecionar um agente, procura o seletor, não encontra, e a skill nunca é instalada. O caminho principal da tela ("Descubra e instale habilidades", linha 98) não existe.

**Evidência.** src/pages/SkillsMarketplacePage.tsx:227-234 `<Button size="sm" variant="outline" className="h-7 text-meta gap-1" onClick={() => toast.info(`Selecione um agente para instalar "${skill.name}"`)}> <CheckCircle2 className="h-3 w-3" /> Instalar </Button>`; import em :23 `import { listSkills, type AgentSkillDefinition } from '@/services/skillsRegistryService';` (nenhuma função de instalação importada).

**Correção.** Abrir um diálogo de seleção de agente no clique e chamar a função de instalação do `skillsRegistryService` (a mesma usada pelo `SkillLibraryInstallPanel`), com estados de loading/erro; ou, enquanto isso, levar para `/skills/library` onde o painel de instalação existe.

**Refutador.** src/pages/SkillsMarketplacePage.tsx:227-234: o onClick é só `toast.info('Selecione um agente para instalar "…"')`, e o import da 23 traz apenas `listSkills` e o tipo. Confirmado que o card não oferece seletor nem navegação. Corrijo a evidência: a afirmação "nenhuma chamada a serviço nesta página" é falsa — a própria página monta `SkillAutoRecommendationsPanel` (linha 112), que tem seletor de agente (src/components/skills/SkillAutoRecommendationsPanel.tsx:46) e instala de fato (`installSkill`, linha 91). Ou seja, há caminho de instalação na tela, só não a partir do card; o toast continua mandando para um passo que o card não oferece.

### Slack: falha de leitura vira "não conectado" e "nenhuma rota configurada"

`src/pages/SlackSettingsPage.tsx:136`

**Defeito.** O hook devolve só dados, nunca o estado de erro: `isConfigured: !!configQuery.data?.is_active`, `routes: routesQuery.data ?? []`, `loading: configQuery.isLoading || routesQuery.isLoading` (useSlackConfig.ts:247-250), sem expor `isError`. Se a leitura de `slack_workspace_config` falhar (`if (error) throw error`, L127), `isConfigured` fica falso e SlackSettingsPage.tsx:136 renderiza o `SlackOnboardingWizard`, afirmando que o Slack não está conectado; se a leitura de `slack_channel_routes` falhar (L141), `routes` fica `[]` e a aba Alertas mostra "Nenhuma rota configurada. Clique em Nova rota para começar." (L204-207). Com `workspaceId` ainda nulo as duas queries ficam desabilitadas (`enabled: !!workspaceId`), `loading` é falso e a tela mostra o mesmo par de mentiras.

**O que o usuário vê.** Rede instável ou RLS negando `slack_workspace_config`: o admin abre /settings/slack, vê o wizard de instalação e as rotas sumidas, e refaz a configuração do zero — criando rota duplicada quando a leitura voltar.

**Evidência.** src/hooks/useSlackConfig.ts:245-250 `config: configQuery.data ?? null, isConfigured: !!configQuery.data?.is_active, routes: routesQuery.data ?? [], loading: configQuery.isLoading || routesQuery.isLoading,` (sem isError) | src/pages/SlackSettingsPage.tsx:136 `{!isConfigured && <SlackOnboardingWizard />}` e L204-207 `routes.length === 0 ? ( … Nenhuma rota configurada …`

**Correção.** Expor `error`/`isError` das duas queries no retorno do hook e, na página, renderizar um aviso de falha de carregamento em vez do wizard e do estado vazio.

**Refutador.** Linhas exatas. useSlackConfig.ts:245-250 devolve `config: configQuery.data ?? null, isConfigured: !!configQuery.data?.is_active, routes: routesQuery.data ?? [], loading: configQuery.isLoading || routesQuery.isLoading` — nenhum isError/error exposto; as queries lançam (:127 e :141 `if (error) throw error`) e ficam `enabled: !!workspaceId` (:120, :134). SlackSettingsPage.tsx:136 é `{!isConfigured && <SlackOnboardingWizard />}` e :204-207 é "Nenhuma rota configurada. Clique em Nova rota para começar.". Não há tratamento alternativo na página (li :129-265). O risco de rota duplicada é mitigado em parte por `acharIdPorChaveNatural` no upsert (useSlackConfig.ts:159-168), mas só para a mesma categoria+canal.

### Inventário de ferramentas do Smolagent fica "Carregando..." para sempre quando a chamada falha

`src/pages/SmolagentPage.tsx:352`

**Defeito.** `tools.length === 0` é usado como sinônimo de "carregando" (linhas 352-356, inclusive com `animate-pulse`). O efeito das linhas 55-66 só registra o erro no logger e nunca marca estado de falha; além disso ele usa o client de AUTH (`supabase`, linha 56) para invocar a edge, enquanto o `handleRun` usa `supabaseExternal` (linha 78) — contra o ADR 006, e os dois clients podem apontar para projetos diferentes (externalClient.ts usa `VITE_EXTERNAL_SUPABASE_*` com fallback), caso em que o list_tools bate num projeto onde a função pode não existir.

**O que o usuário vê.** Usuário abre /smolagent; o painel "Tool Inventory" pulsa "Carregando inventário de ferramentas..." indefinidamente, sem erro. Ele acha que é lentidão e espera, ou recarrega várias vezes.

**Evidência.** src/pages/SmolagentPage.tsx:55-65 `supabase.functions.invoke('smolagent-runtime', { body: { action: 'list_tools' } }).then(...).catch((err) => { logger.warn('Failed to fetch smolagent tools', ...) })` | :352-356 `{tools.length === 0 && (<div className="py-12 text-center text-muted-foreground text-meta animate-pulse">Carregando inventário de ferramentas...</div>)}`

**Correção.** Trocar o efeito por `useQuery` (ou acrescentar estados `carregando`/`erro`), usar `supabaseExternal` como no handleRun e renderizar "não foi possível carregar as ferramentas" com botão de tentar de novo quando falhar.

**Refutador.** SmolagentPage.tsx:55-66 o efeito só faz `logger.warn` no catch, sem estado de erro, e :352-356 usa `tools.length === 0` como "carregando" com `animate-pulse`. A divergência de client também confere: :56 usa `supabase` (client de auth) enquanto handleRun usa `supabaseExternal` (:78), contra o ADR 006 citado em AGENTS.md. A parte "podem apontar para projetos diferentes" é inferência razoável mas não a verifiquei em runtime — o defeito observável (spinner eterno sem erro) independe dela.

### Super Cérebro: comandos 'Studio: …' não fazem nada fora da aba Workspace

`src/pages/SuperCerebroPage.tsx:91`

**Defeito.** Os 11 comandos de Studio só chamam `setStudioTab`, sem `setActiveTab('workspace')`. O StudioPanel que lê esse estado só é renderizado dentro de NotebookWorkspace, ou seja, apenas na aba 'workspace'.

**O que o usuário vê.** Usuário está na aba Canvas (ou Kanban, Busca, Grafo…), abre a paleta de comandos e escolhe 'Studio: Podcast' ou 'Studio: Backlinks'. A paleta fecha e nada acontece na tela — nenhuma navegação, nenhum painel, nenhuma mensagem.

**Evidência.** src/pages/SuperCerebroPage.tsx:91-102, por exemplo `{ id: "studio.podcast", label: "Studio: Podcast", ..., run: () => setStudioTab("podcast") }` — comparar com :76-90 (`note.new`) e :103-130 (`note.daily`), que chamam `setActiveTab("workspace")`. O consumidor é src/components/super-cerebro/notebook/StudioPanel.tsx:29 `const studioTab = useCerebroStore((s) => s.studioTab)`, renderizado só em src/components/super-cerebro/notebook/NotebookWorkspace.tsx:162 e :169, montado em SuperCerebroPage.tsx:196 `<TabsContent value="workspace"><NotebookWorkspace /></TabsContent>`.

**Correção.** Em cada `run` de studio.*, chamar `setActiveTab("workspace")` antes de `setStudioTab(...)`.

**Refutador.** SuperCerebroPage.tsx:91-102 — os 11 comandos studio.* chamam só `setStudioTab(...)`, em contraste direto com note.new (:76-90, `setActiveTab("workspace")` nas linhas 79 e 84) e note.daily (:109-129, :112 e :123). Segui o consumidor: o único leitor de studioTab é StudioPanel.tsx:29, renderizado apenas em NotebookWorkspace.tsx:162 e :169, e NotebookWorkspace é montado só em SuperCerebroPage.tsx:196 `<TabsContent value="workspace">`; o Tabs do Radix desmonta o conteúdo inativo, então em Canvas/Kanban/Busca/Grafo a paleta fecha e nada muda na tela.

### Monitoramento sintético: falha do resumo por check vira "Sem histórico na janela"

`src/pages/SyntheticDataPage.tsx:44`

**Defeito.** No load, cada getSyntheticSummary é envolvido em try/catch que devolve null e o resultado é descartado do mapa; a linha do check então cai no texto de ausência de histórico. Erro de RPC/RLS é indistinguível de janela sem execução.

**O que o usuário vê.** Usuário abre Monitoramento Sintético com checks rodando há dias. Se get_synthetic_summary falhar, cada check exibe "Sem histórico na janela" mesmo tendo resultados gravados — ele conclui que o agendador parou e vai mexer no cron sem motivo.

**Evidência.** src/pages/SyntheticDataPage.tsx:44-53 `const entries = await Promise.all(list.map(async (c) => { try { return [c.id, await getSyntheticSummary(c.id)] as const; } catch { return null; } }));` e :220-222 `{s ? `${s.uptime_pct.toFixed(1)}% uptime · ...` : "Sem histórico na janela"}` → src/services/syntheticService.ts:100-107 `const { data, error } = await supabaseExternal.rpc("get_synthetic_summary", ...); if (error) throw error;`

**Correção.** Guardar o erro por check (ex.: summaries[c.id] = { error }) e mostrar "não foi possível ler o histórico" nessa linha, em vez de reaproveitar o texto de vazio.

**Refutador.** src/pages/SyntheticDataPage.tsx:44-53: `try { return [c.id, await getSyntheticSummary(c.id)] as const; } catch { return null; }` e o filtro descarta os nulos do mapa de summaries; :220-222 usa `{s ? ... : "Sem histórico na janela"}`. src/services/syntheticService.ts (getSyntheticSummary) faz `if (error) throw error`. Erro de RPC/RLS fica indistinguível de janela vazia, e o catch nem registra log. Confirmado.

### Job pg_cron bem-sucedido é exibido como pendente (âmbar + relógio)

`src/pages/SystemJobsPage.tsx:77`

**Defeito.** `statusBadge` só reconhece sucesso quando a string contém 'success'/'complet' ou é 'ok' (SystemJobsPage.tsx:77). O `last_status` da aba pg_cron vem direto de `cron.job_run_details.status`, cujo valor de sucesso é `'succeeded'` — e `'succeeded'.includes('success')` é falso (depois de "succe" vem "e", não "s"). O status cai no ramo final (linha 91-95) e recebe badge âmbar com ícone de relógio, a mesma aparência de "em execução/pendente".

**O que o usuário vê.** Todos os jobs agendados rodaram com sucesso. A página mostra, no mesmo card, `100% ok` em verde e o badge `succeeded` em âmbar com relógio — e o KPI diz "0 falhas". O operador lê "job travado/pendente" onde não há nada errado, ou ignora o badge âmbar de um job que realmente travou.

**Evidência.** src/pages/SystemJobsPage.tsx:76-95 `const s = status.toLowerCase(); if (s.includes('success') || s.includes('complet') || s === 'ok')` … fallback `<Clock …> {status}`. Outro lado: supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:3885-3940 — `get_cron_job_health` devolve `lr.status` de `cron.job_run_details` e compara internamente `status = 'succeeded'` (linhas 3911-3912). A aba de retenção não sofre: o CHECK da coluna é `('running','success','failed')` (migration 20260418…:1465).

**Correção.** Em `statusBadge`, trocar `s.includes('success')` por `s.startsWith('succe')` (ou acrescentar `|| s === 'succeeded'`).

**Refutador.** src/pages/SystemJobsPage.tsx:76-77 `const s = status.toLowerCase(); if (s.includes('success') || s.includes('complet') || s === 'ok')` — 'succeeded' não casa com nenhum (nem com 'fail'/'error' em :84), cai no ramo âmbar com `<Clock>` em :91-95. O valor vem mesmo de cron.job_run_details: supabase/migrations/20261126230000_recuperar_funcoes_e_triggers.sql:3885-3940 devolve `lr.status` e compara `status = 'succeeded'` em :3912-3913 (o achado cita 3911-3912, off-by-one, conteúdo confere). A aba aplica o badge em src/pages/SystemJobsPage.tsx:346 `{c.last_status && statusBadge(c.last_status)}`. Baixei para medio: o KPI (:230 `cronFails` compara `!== 'succeeded'`) e o badge de taxa ao lado (:346-349, `100% ok` verde) estão corretos — engana o olho, não o número.

### Seleção de voz (TTS) não muda a voz

`src/pages/VoiceAgentStudioPage.tsx:404`

**Defeito.** O estado `voice` (linha 51) alimenta só o `<Select>`; nenhuma chamada o envia. `speakText(reply)` (linha 196) recebe apenas o texto e, internamente, usa `window.speechSynthesis` escolhendo qualquer voz pt do navegador — `speakText(text, lang = 'pt-BR')` não tem parâmetro de voz.

**O que o usuário vê.** O dono escolhe "Onyx (Masculina/Grave)" com o selo "OpenAI/Eleven" ao lado e ouve exatamente a mesma voz do navegador de antes, em qualquer opção. O controle é decorativo.

**Evidência.** src/pages/VoiceAgentStudioPage.tsx:51 `const [voice, setVoice] = useState('alloy');` · :400-415 `<Badge ...>OpenAI/Eleven</Badge> <Select value={voice} onValueChange={setVoice}>` · :196 `await speakText(reply);` | src/services/voiceAgentService.ts:83-95 `export function speakText(text: string, lang = "pt-BR") { ... const ptVoice = voices.find((v) => v.lang.startsWith("pt")); if (ptVoice) utter.voice = ptVoice;` (sem argumento de voz; não chama a edge `text-to-speech`)

**Correção.** Passar a voz até o TTS: `speakText(reply, 'pt-BR', voice)` com `speakText` aceitando o nome e casando em `voices.find(v => v.name.toLowerCase().includes(voice))`, ou roteando para a edge `text-to-speech` que já existe. Se nenhuma das duas for feita, remover o Select e o selo "OpenAI/Eleven" para não prometer o que não entrega.

**Refutador.** Conferi os dois lados. `grep -n "voice\b" src/pages/VoiceAgentStudioPage.tsx` devolve só :51 `const [voice, setVoice] = useState('alloy');` e :404 `<Select value={voice} onValueChange={setVoice}>` — o estado não sai da tela (:189 `synthesizeReply(text, sessionId, null)` não o recebe; :196 `await speakText(reply)` idem). src/services/voiceAgentService.ts:83-95 `speakText(text, lang = "pt-BR")` não tem parâmetro de voz e escolhe `voices.find((v) => v.lang.startsWith("pt"))`. O selo "OpenAI/Eleven" está em :400-402. Controle decorativo confirmado.

### Interface de Voz: KPIs zeram em silêncio quando a leitura falha e "Vozes Ativas" é número fixo

`src/pages/VoiceAgentsPage.tsx:60`

**Defeito.** As duas leituras do mount engolem o erro com `.catch(() => {})` (linhas 61-71). Com falha de rede/RLS, `history` fica `[]` e os cartões "Sessões Totais", "Minutos Neurais" e "Custo Alocado" mostram 0/0.0/$0.000 como medição, e o seletor de agentes fica vazio sem explicação. O cartão "Vozes Ativas" exibe a constante '6' (linha 282) ao lado dos três números reais, e o cabeçalho afirma "Gateway Ativo" e "Latência Sub-500ms" sem nenhuma verificação.

**O que o usuário vê.** Com a consulta a `voice_sessions` falhando, o dono lê "Sessões Totais 0 · Custo Alocado $0.000" e conclui que ninguém usou a voz no período, quando na verdade a tela não conseguiu ler nada; e lê "6 vozes ativas" e "Gateway Ativo" que não vêm de lugar nenhum.

**Evidência.** src/pages/VoiceAgentsPage.tsx:61-63 `listAgentSummaries(50).then(...).catch(() => {});`, 68-72 `listSessions(20).then(setHistory).catch(() => {});`, 258-285 (`value: history.length`, `value: totalMinutes.toFixed(1)`, `value: `$${totalCost.toFixed(3)}``, `label: 'Vozes Ativas', value: '6'`), 245-250 ("Gateway Ativo" / "Latência Sub-500ms" fixos).

**Correção.** Trocar os `.catch(() => {})` por estado de erro visível nos cartões ("não foi possível medir") e remover ou alimentar de fato o cartão "Vozes Ativas" e os selos do cabeçalho.

**Refutador.** VoiceAgentsPage.tsx:61-63 `listAgentSummaries(50).then(...).catch(() => {})` e 68-72 `listSessions(20).then(setHistory).catch(() => {})` — erro engolido, sem estado de erro; 256-285 os três cartões saem de `history` (`history.length`, `totalMinutes.toFixed(1)` de 201, `$${totalCost.toFixed(3)}` de 202) e o quarto é a constante `value: '6'` em 280-281; 245-250 "Gateway Ativo"/"Latência Sub-500ms" são texto fixo. O seletor de agentes (322-333) fica vazio sem explicação. Confirmado.

### Interface de Voz: excluir sessão sem conferência e sem tratamento de erro

`src/pages/VoiceAgentsPage.tsx:195`

**Defeito.** `handleDelete` não tem try/catch e emite `toast.success('Sessão removida')` logo após o await (linhas 195-199). `deleteSession` só lança quando o PostgREST devolve erro e não confere linhas afetadas (voiceAgentService.ts:78-81): se a RLS filtrar a linha, o retorno é sucesso vazio. Se lançar, a rejeição fica sem tratamento e a tela não diz nada.

**O que o usuário vê.** O usuário clica na lixeira de uma sessão do histórico: ou vê "Sessão removida" e a sessão reaparece no próximo refresh, ou não vê absolutamente nada acontecer (promise rejeitada sem handler).

**Evidência.** src/pages/VoiceAgentsPage.tsx:195-199 `const handleDelete = async (id: string) => { await deleteSession(id); refreshHistory(); toast.success('Sessão removida'); }`; src/services/voiceAgentService.ts:78-81 `.delete().eq("id", id); if (error) throw error;` (sem `.select()`).

**Correção.** Envolver em try/catch com toast de erro e usar `.delete().eq('id', id).select('id')` no service, tratando retorno vazio como falha.

**Refutador.** src/pages/VoiceAgentsPage.tsx:195-199 `const handleDelete = async (id) => { await deleteSession(id); refreshHistory(); toast.success('Sessão removida'); }` — sem try/catch (o onClick em 423 não trata a rejeição). src/services/voiceAgentService.ts:78-81 `.delete().eq("id", id)` sem `.select()`. Banco: `voice_sessions_member_select` deixa ver todas as sessões do workspace, mas `voice_sessions_member_delete` exige `user_id = auth.uid() OR is_workspace_admin(...)` → apagar a sessão de outro membro afeta 0 linhas e volta sem erro. Os dois desfechos do cenário se sustentam.

### Eventos de Webhook: falha de leitura exibida como "Nenhum evento recebido"

`src/pages/WebhookEventsPage.tsx:72`

**Defeito.** As três queries (events 72, idem 94, blocked 108) lançam erro no queryFn e a página só lê `isLoading`/`data`. Em erro, `eventList`/`idemList`/`blockedList` ficam vazios e os KPIs mostram `0`, inclusive "Acessos bloqueados: 0".

**O que o usuário vê.** A policy de `access_blocked_log` recusa a leitura: a aba "Bloqueios" diz "Nenhum bloqueio recente" e o KPI vermelho de segurança mostra 0. Quem monitora abuso conclui que ninguém foi barrado, em vez de descobrir que a tela não conseguiu consultar.

**Evidência.** src/pages/WebhookEventsPage.tsx:85 `if (error) throw error;` (idem 102, 116); 128-133 `const eventList = events.data?.rows ?? []; … const blockedTotal = blocked.data?.total ?? 0;`; 171-175 `kpi('Acessos bloqueados', blockedTotal, …)`; 321-329 estado vazio "Nenhum bloqueio recente".

**Correção.** Ler `isError`/`error` das três queries e trocar o Alert informativo por um `variant="destructive"` com a mensagem do erro quando houver falha.

**Refutador.** src/pages/WebhookEventsPage.tsx:85, :102 e :116 `if (error) throw error;`; as três queries (:72, :94, :108) são consumidas só por `.data`/`.isLoading` — `grep isError` = 0 no arquivo. :128-133 `const eventList = events.data?.rows ?? []; … const blockedTotal = blocked.data?.total ?? 0;`; KPI em :171-175 `kpi('Acessos bloqueados', blockedTotal, …)`; vazio em :321-329 "Nenhum bloqueio recente". Não há QueryErrorState nesta página e o retry global (src/App.tsx:174-177) desiste em 401/403, que é exatamente o caso de RLS. Mantida como medio: é leitura de log, não medição apresentada como KPI de negócio.

### Widget Builder oferece 4 posições, mas o widget real só conhece canto inferior

`src/pages/WidgetBuilderPage.tsx:29`

**Defeito.** A tela expõe `top-right`/`top-left` em POSITIONS (linhas 29-34) e posiciona o preview com `positionStyles[position]` (linhas 81-86 e 260-262). O script servido pela edge só testa um valor: `var left = C.position === 'bottom-left'` (widget-proxy/index.ts:56-57) e fixa `bottom:20px` no botão (linha 61) e `bottom:88px` no painel (linha 63). Logo, `top-right` e `top-left` caem no ramo "direita" e são renderizados embaixo.

**O que o usuário vê.** Operador escolhe "Superior esquerdo", vê o widget no topo esquerdo do preview, copia o embed e cola no site do cliente. No site o widget aparece no canto INFERIOR DIREITO. A tela mostrou uma configuração que o outro lado não implementa.

**Evidência.** src/pages/WidgetBuilderPage.tsx:29-34 `const POSITIONS = [... { value: 'top-right', ...}, { value: 'top-left', ...}]` e :81-86 `positionStyles = { 'top-right': 'top-6 right-6', 'top-left': 'top-6 left-6' }` | supabase/functions/widget-proxy/index.ts:56-57 `var left = C.position === 'bottom-left'; var side = left ? 'left:20px;' : 'right:20px;';` e :61 `'position:fixed;bottom:20px;' + side + ...`

**Correção.** Enquanto a edge não tratar o eixo vertical, reduzir POSITIONS a `bottom-right`/`bottom-left` (e o positionStyles do preview junto). A alternativa é derivar `top`/`bottom` de `C.position` no widgetScript.

**Refutador.** WidgetBuilderPage.tsx:29-34 POSITIONS inclui `top-right` e `top-left`, oferecidos no Select (:153-157), e o preview os posiciona no topo (:81-86 `'top-right': 'top-6 right-6'`, usado em :260-262). widget-proxy/index.ts:56-57 `var left = C.position === 'bottom-left'; var side = left ? 'left:20px;' : 'right:20px;'` — único teste de posição — e :61 fixa `position:fixed;bottom:20px;` no botão, :63 `bottom:88px;` no painel. O embed copiado leva `position: "top-left"` (:62) para um script que o renderiza embaixo à direita. O doc que achei (docs/auditoria-estado-2026-08/01-frontend-paginas.md:216) só chama POSITIONS de "opções de UI aceitáveis" — não documenta a divergência com a edge.

### Admin do banco: 'Registro removido' sem comprovar que a linha saiu

`src/services/adminCrudService.ts:43`

**Defeito.** O delete não usa `.select()` nem confere a contagem de linhas afetadas. Quando a RLS impede a exclusão, o PostgREST devolve 204 sem erro, o service não lança nada e a tela emite toast de sucesso.

**O que o usuário vê.** Admin abre a aba Traces, clica na lixeira, passa pelo diálogo (senha + justificativa de 10 caracteres), lê 'Registro removido' — e depois do refetch a linha continua na tabela. A ação foi registrada como feita e não foi feita.

**Evidência.** SERVICE src/services/adminCrudService.ts:43-50 `.from(table).delete().eq('id', id)` — sem `.select()`, só trata `error`. TELA src/pages/AdminPage.tsx:163-173 `await deleteAdminRow(config.key, id); toast.success('Registro removido'); refetch();` e :273-275 `onConfirm={async () => { await handleDelete(String(row.id)); }}` dentro de DangerousActionDialog com `requirePassword={true}`.

**Correção.** Em adminCrudService.ts trocar por `.delete().eq('id', id).select('id')` e lançar quando `data.length === 0` ('nada foi removido — sem permissão ou registro inexistente').

**Refutador.** adminCrudService.ts:43-50 `.from(table).delete().eq('id', id)` sem `.select()`, tratando só `error`; AdminPage.tsx:163-173 `await deleteAdminRow(...); toast.success('Registro removido'); refetch();` dentro do DangerousActionDialog (:242-276, requirePassword, minReasonLength 10, onConfirm :273-275). Fui ao banco verificar se o cenário é alcançável e é: em agent_traces a política de SELECT 'Admin do workspace le as traces' deixa um admin de workspace ler trace de outro usuário, enquanto a de DELETE ('Users can delete own traces') exige `user_id = auth.uid()` — o DELETE casa 0 linhas, o PostgREST devolve 204 sem erro e a tela afirma que removeu. Mesmo desenho em agents ('Authenticated users can view templates' no SELECT vs 'Users can delete own agents' no DELETE). E é justamente o admin que vê a lixeira (AccessControl permission="team.roles", :241). Mantenho medio e não subo porque agent_traces/oracle_history/agents têm 0/0/1 linhas hoje.

### Skillbook: taxa de erro por agente calculada sobre o total já incrementado (subestima ~2x)

`src/services/skillbookAuditService.ts:188`

**Defeito.** A média ponderada de erro usa `target.totalExecutions`, que já foi incrementado com `requests` dez linhas acima, e ainda soma `requests` de novo no denominador. Com uma linha de uso (requests=100, errors=10) o resultado é 10/(100+100)=0,05 em vez de 0,10.

**O que o usuário vê.** Agente com 10% de erro aparece com 5% no CSV ('taxa_erro_pct') e não recebe o selo 'erros altos' na aba Impacto por agente, que só acende acima de 10%. O dono olha o painel e conclui que nenhum agente está com erro alto.

**Evidência.** src/services/skillbookAuditService.ts:178 `target.totalExecutions += requests;` seguido de :188 `target.errorRate = (target.errorRate * target.totalExecutions + errors) / (target.totalExecutions + requests);`. Consumidores: src/pages/SkillbookAuditPage.tsx:607 `{row.errorRate > 0.1 && <Badge variant="destructive">erros altos</Badge>}` e :202 `taxa_erro_pct: Math.round(row.errorRate * 100)`.

**Correção.** Acumular `requests` e `errors` por agente em contadores separados e calcular `errorRate = errors/requests` no final (mesmo padrão já usado para latência nas linhas 171-197).

**Refutador.** skillbookAuditService.ts:178 `target.totalExecutions += requests;` e dez linhas depois :188 `target.errorRate = (target.errorRate * target.totalExecutions + errors) / (target.totalExecutions + requests);` — o mesmo `requests` entra duas vezes. Com uma linha (requests=100, errors=10): (0*100+10)/(100+100)=0,05 em vez de 0,10. Consumidores conferidos: SkillbookAuditPage.tsx:607 `{row.errorRate > 0.1 && <Badge variant="destructive">erros altos</Badge>}` e :202 `taxa_erro_pct: Math.round(row.errorRate * 100)`. Baixo a gravidade de alto para medio: agent_usage tem 0 linhas em produção (contei agora) e, além disso, o impactQuery depende de fetchInstalledSkills, que hoje já falha pelo achado 1 — ninguém chega a ver esse número enquanto a FK não existir.

## P3 — baixo

### AI Studio: "Detectar Objetos" e "Remover Fundo" caem silenciosamente numa análise genérica

`src/pages/AIStudioPage.tsx:357`

**Defeito.** O Select oferece `detect_objects` e `remove_bg` (:382-384), mas nenhuma das duas está em `ACAO_IMAGEM` (contratoEdge.ts:31 e o enum da edge em image-analysis/index.ts:13), então o guard em :357 troca a ação por `'analyze'` — o caminho do LLM de visão, que devolve texto descritivo. Não há aviso de que a ação pedida não existe.

**O que o usuário vê.** O usuário escolhe "✂️ Remover Fundo", clica em Analisar e recebe um parágrafo descrevendo a imagem; nenhuma imagem sem fundo, nenhuma mensagem. Ele repete achando que a imagem é que estava errada.

**Evidência.** src/pages/AIStudioPage.tsx:356-359 `invoke('image-analysis', { action: (ACAO_IMAGEM as readonly string[]).includes(action) ? action : 'analyze', image_url: imageUrl })`, opções em :382-384. Outro lado: src/lib/aiStudio/contratoEdge.ts:31 `export const ACAO_IMAGEM = ['analyze', 'classify', 'nsfw_check', 'mockup', 'compare'] as const;` e :36-38 (`detect_objects: 'analyze'`, `remove_bg: 'analyze'`); supabase/functions/image-analysis/index.ts:13 mesmo enum.

**Correção.** Tirar as duas opções do Select, ou rotulá-las como "Descrever objetos (análise textual)" — e para remoção de fundo apontar para a ação `segment` da edge de mockup.

**Refutador.** Confirmei AIStudioPage.tsx:356-359 (`action: (ACAO_IMAGEM as readonly string[]).includes(action) ? action : 'analyze'`) e as opções do Select em :382-384 ('🔍 Detectar Objetos' = detect_objects, '✂️ Remover Fundo' = remove_bg). Nenhuma das duas está em ACAO_IMAGEM (src/lib/aiStudio/contratoEdge.ts:31) nem no enum da edge (supabase/functions/image-analysis/index.ts:13), e o mapa interno contratoEdge.ts:36-38 confirma que ambas foram deliberadamente mapeadas para 'analyze'. Não há aviso ao usuário de que a ação pedida não existe. Severidade baixo, como classificado.

### Admin do banco: busca e contagem limitadas às 200 linhas mais recentes, sem aviso

`src/pages/AdminPage.tsx:156`

**Defeito.** A página carrega 200 linhas por tabela e filtra em memória; o badge apresenta `filtered.length` como 'N registros' sem indicar que é um recorte. Em tabelas grandes (agent_traces, oracle_history) a busca nunca alcança o que está fora das 200 últimas.

**O que o usuário vê.** Admin procura o trace de um erro de três dias atrás na aba Traces, digita o evento e lê 'Nenhum registro encontrado' / '0 registros' — o trace existe, só não está entre os 200 mais recentes carregados.

**Evidência.** src/pages/AdminPage.tsx:153 `queryFn: () => listAdminRows(config.key, 200)`; :156-161 filtro client-side sobre `rows`; :190-192 `{filtered.length} registro{filtered.length !== 1 ? 's' : ''}`; :202 'Nenhum registro encontrado'. SERVICE src/services/adminCrudService.ts:29-33 `.select('*').order('created_at', {ascending:false}).limit(limit)`.

**Correção.** Mandar o termo para o banco (`.ilike` na coluna relevante) ou, no mínimo, rotular o recorte: trocar o badge por '200 mais recentes' quando `rows.length === 200` e indicar que a busca cobre só esse recorte.

**Refutador.** Leitura do código confere: AdminPage.tsx:153 `queryFn: () => listAdminRows(config.key, 200)`, filtro client-side em :156-161, badge :190-192 `{filtered.length} registro{...}` e :199-203 'Nenhum registro encontrado'; adminCrudService.ts:29-33 `.select('*').order('created_at', {ascending:false}).limit(limit)`. Baixo de medio para baixo porque o cenário descrito ('o trace de três dias atrás') não é alcançável hoje: contei em produção agent_traces = 0 e oracle_history = 0 linhas; nenhuma das seis tabelas da whitelist chega perto de 200. É defeito latente de rotulagem, não problema atual de busca.

### Admin do banco: página anunciada como 'CRUD completo' só permite excluir

`src/pages/AdminPage.tsx:295`

**Defeito.** Não existe criação nem edição em nenhuma das seis abas: só listagem, busca e exclusão. A descrição promete 'CRUD completo'.

**O que o usuário vê.** Usuário entra para corrigir o nome de um agente ou o status de uma base de conhecimento, como a descrição promete, e descobre que a única ação disponível em cada linha é a lixeira.

**Evidência.** src/pages/AdminPage.tsx:293-296 `description="Visualize e gerencie todos os dados do sistema — CRUD completo"`; a coluna 'Ações' (:240-278) contém apenas o DangerousActionDialog de exclusão; o service exporta só `listAdminRows` e `deleteAdminRow` (src/services/adminCrudService.ts:27 e :41).

**Correção.** Ajustar a descrição para o que a tela faz hoje ('consulta e exclusão de registros') enquanto create/update não existirem.

**Refutador.** AdminPage.tsx:293-296 `description="Visualize e gerencie todos os dados do sistema — CRUD completo"`. Conferi que não há create nem update: a coluna 'Ações' (:240-278) contém só o DangerousActionDialog de exclusão, não há nenhum botão de novo/editar no arquivo (grep por Plus/Novo/Criar/Edit só acha as chaves de coluna `updated_at` em :63 e :129) e o service exporta apenas listAdminRows (:27) e deleteAdminRow (:41). O achado é sobre o texto, não sobre a feature faltante — por isso baixo, e não é 'não implementado de propósito' disfarçado: a descrição promete o que a tela não faz.

### Impacto esperado é o mesmo número fixo para todo blueprint

`src/pages/AgentTemplatesPage.tsx:456`

**Defeito.** O bloco "Impacto Esperado" do diálogo traz "+45% de eficiência operacional" e "-60% de latência média" fixos no JSX, idênticos para os 100% dos templates, e o "Custo-Benefício" é decidido por `model.includes('4')`.

**O que o usuário vê.** O dono abre qualquer blueprint e lê os mesmos +45%/-60% como projeção daquele template específico; nenhum desses números vem de medição ou do template.

**Evidência.** src/pages/AgentTemplatesPage.tsx:455-460 `+45% ... de eficiência operacional` · :466-471 `-60% ... de latência média` · :481-484 `{selectedTemplateForDetail.config.model.includes('4') ? 'Large' : 'Small'}`

**Correção.** Remover o bloco ou derivá-lo de dado real do template (`t.config`/histórico de execuções); não exibir número sem fonte.

**Refutador.** AgentTemplatesPage.tsx:455-460 ('+45% de eficiência operacional') e :466-471 ('-60% de latência média') estão fixos no JSX dentro do bloco 'Impacto Esperado' (:446-449), idênticos para qualquer `selectedTemplateForDetail`; o 'Custo-Benefício' vem de `config.model.includes('4') ? 'Large' : 'Small'` (:481-484). Nada disso vem de `t.config` nem de histórico. Confirmei que o tipo AgentTemplate não traz campo de impacto (import em :37, data/agentTemplates). Número sem fonte apresentado como projeção do blueprint.

### Workflows em "Carregando…" eterno sem workspace

`src/pages/AgentWorkflowsPage.tsx:79`

**Defeito.** `load()` sai em `if (!workspaceId) return;` antes de qualquer `setLoading(false)`, e `loading` nasce `true` (:69). `useWorkspaceId` fica sem `data` quando `getWorkspaceId` lança (agentService.ts:76).

**O que o usuário vê.** Usuário sem workspace (ou com falha ao resolvê-lo) abre Workflows: os quatro cards mostram 0 e a lista fica "Carregando…" para sempre, sem erro nem ação possível.

**Evidência.** src/pages/AgentWorkflowsPage.tsx:69 `const [loading, setLoading] = useState(true);` · :78-79 `const load = async () => { if (!workspaceId) return;` · :263-264 `{loading ? (<p>Carregando…</p>)` · src/lib/agentService.ts:76 `if (workspaces.length === 0) throw new Error('Workspace not found');`

**Correção.** Desligar o loading nesse early-return (`setLoading(false); return;`) e mostrar mensagem de "workspace indisponível".

**Refutador.** AgentWorkflowsPage.tsx:69 `useState(true)` e :78-79 `if (!workspaceId) return;` antes de qualquer setLoading(false); render preso em :263-264. agentService.ts:76 lança 'Workspace not found', deixando useWorkspaceId sem data (use-data.ts:42-48). Rebaixado para baixo porque é o único caminho eterno: erro da consulta de workflows é tratado com toast (:94-95) e o fluxo segue até :129 `setLoading(false)` — diferente do GameDaysPage.

### Fila de aprovações mostra "Nenhuma aprovação pendente" quando a consulta falhou

`src/pages/ApprovalQueuePage.tsx:72`

**Defeito.** A query da linha 24 só extrai `data` e `isLoading`; `listPendingApprovals` lança em erro (approvalService.ts:25). Em falha, `pendingRuns` é `[]` e a tela renderiza o ícone verde de sucesso com "Nenhuma aprovação pendente".

**O que o usuário vê.** Com RLS negando `workflow_runs` ou a API fora do ar, o aprovador vê o check verde e vai embora. Workflows parados em gate HITL ficam invisíveis — e o `refetchInterval` de 10s repete o mesmo quadro verde indefinidamente.

**Evidência.** src/pages/ApprovalQueuePage.tsx:24-28 `const { data: pendingRuns = [], isLoading } = useQuery({ queryKey: ['hitl_pending'], queryFn: listPendingApprovals, refetchInterval: 10000 });` | :72-81 `: pendingRuns.length === 0 ? (<div ...><CheckCircle className="... text-nexus-emerald" /><h2>Nenhuma aprovação pendente</h2>` | src/services/approvalService.ts:25 `if (error) throw error;`

**Correção.** Ler também `isError`/`error` e, quando houver erro, trocar o bloco verde por um box destrutivo com a mensagem e um botão de recarregar.

**Refutador.** ApprovalQueuePage.tsx:24-28 só extrai `data` e `isLoading`; approvalService.ts:25 `if (error) throw error`; :72-81 renderiza CheckCircle `text-nexus-emerald` com "Nenhuma aprovação pendente". Esse quadro não depende de haver itens, então é alcançável de fato (RLS/rede falhando em /approvals, rota em App.tsx:786). Baixei de medio para baixo porque o que o falso verde esconde é uma fila que hoje está sempre vazia de qualquer modo (nenhum `hitl_gate` em src/).

### Canary: métricas que decidem promoção/rollback vêm de um teto de 5000 traces sem aviso

`src/pages/CanaryDeploymentsPage.tsx:82`

**Defeito.** `metricasPorVersao` lê no máximo 5000 traces da janela de 24h, ordenados do mais novo para o mais velho (canaryService.ts:26 e :107). Error rate, p95 e CSAT dos dois cards e do veredito saem dessa amostra, apresentados como as métricas da versão. A tela avisa sobre traces sem versão (:227-231 "X execucoes sem versao identificada na janela") mas nada sobre o corte de 5000.

**O que o usuário vê.** Um agente com 40 mil execuções por dia: a comparação canary vs estável usa só as ~3 horas mais recentes. Um pico de erro no começo do dia não aparece, o veredito diz "Canary saudável e pronto para promover" e o botão Promover libera a versão para 100% do tráfego.

**Evidência.** src/pages/CanaryDeploymentsPage.tsx:82 `const { versoes: lidas, semVersao: sem } = await metricasPorVersao(agentId);`, :126 `const isCanaryHealthy = Boolean(veredito?.saudavel) && !semAmostraSuficiente;`, :283 `disabled={!canary || !isCanaryHealthy || agindo}`. Outro lado: src/services/canaryService.ts:26 `const MAX_TRACES_POR_JANELA = 5000;`, :106-107 `.order('created_at', { ascending: false }).limit(MAX_TRACES_POR_JANELA)`.

**Correção.** Devolver `totalTraces` junto com um `count: 'exact'` da janela e, quando o count exceder o teto, mostrar `JanelaAviso` e bloquear o botão Promover (ou marcar o veredito como "amostra parcial").

**Refutador.** Confirmei canaryService.ts:26 `MAX_TRACES_POR_JANELA = 5000` e :104-107 (`.order('created_at', { ascending: false }).limit(MAX_TRACES_POR_JANELA)`), e na tela CanaryDeploymentsPage.tsx:82 (origem das métricas), :126 (`isCanaryHealthy`) e :283 (`disabled={!canary || !isCanaryHealthy || agindo}` no Promover); o único aviso é o de traces sem versão (:227-231), nada sobre o corte. Severidade rebaixada de médio para baixo: `select count(*) from agent_traces` na produção = 0 e agent_versions = 0 — o cenário de 40 mil execuções/dia está muito longe do estado real, então é defeito de desenho sem efeito hoje.

### Canary: ausência de canary é pintada como alerta vermelho

`src/pages/CanaryDeploymentsPage.tsx:244`

**Defeito.** `isCanaryHealthy` é false quando não há canary nenhum (`veredito` é null), e o card de status usa esse booleano para escolher a borda e o ícone: sem canary, a tela mostra borda vermelha e `AlertCircle` ao lado da frase "Sem canary ativo: apenas a versao estavel esta no ar" — que é o estado normal de um agente sem rollout em andamento.

**O que o usuário vê.** O dono abre a tela de um agente estável e vê um bloco vermelho de alerta, achando que algo está degradado em produção.

**Evidência.** src/pages/CanaryDeploymentsPage.tsx:126 `const isCanaryHealthy = Boolean(veredito?.saudavel) && !semAmostraSuficiente;`, :244-257 `className={isCanaryHealthy ? 'border-nexus-green/30 ...' : 'border-nexus-red/30 bg-nexus-red/5'}` + `{isCanaryHealthy ? <CheckCircle2 .../> : <AlertCircle className="h-8 w-8 text-nexus-red" />}`, :260-261 `{!veredito ? 'Sem canary ativo: apenas a versao estavel esta no ar' : ...}`.

**Correção.** Tratar `!veredito` como um terceiro estado neutro (borda padrão + ícone `Activity`), reservando o vermelho para `veredito && !saudavel`.

**Refutador.** Confirmei CanaryDeploymentsPage.tsx:126 `const isCanaryHealthy = Boolean(veredito?.saudavel) && !semAmostraSuficiente` (false quando veredito é null), :244-249 a classe do Card escolhida só por esse booleano ('border-nexus-red/30 bg-nexus-red/5' no else), :252-256 `AlertCircle className="h-8 w-8 text-nexus-red"` e :259-261 a frase 'Sem canary ativo: apenas a versao estavel esta no ar' dentro do mesmo card vermelho. Confirmo, com a ressalva de que o achado omite o card informativo de :233-241 ('Nenhuma versao canary publicada…'), que aparece logo acima — a tela dá o contexto, mas o bloco vermelho continua ali.

### Compliance: a contagem de controles é um teto de 50 apresentado como o número de controles

`src/pages/ComplianceFrameworksPage.tsx:235`

**Defeito.** `listControls` limita a 50 linhas (`GRC_PAGE_SIZE`, complianceService.ts:7 e :71) e `listFrameworks` idem (:61). A aba exibe `Controles ({controls?.length ?? 0})` e a tabela mostra só essas 50, sem paginação nem `JanelaAviso` — componente que o próprio repositório criou para esse caso (src/components/shared/JanelaAviso.tsx:11-15: "Obrigatório quando a tela mostra insumo de cálculo... sem isso os números parecem completos").

**O que o usuário vê.** Um framework SOC2 com 120 controles aparece como "Controles (50)" e a tabela lista 50; o usuário audita e dá por mapeado um catálogo em que faltam 70 controles, sem nenhum aviso de corte. Da mesma forma, o 51º framework cadastrado some da lista lateral.

**Evidência.** src/pages/ComplianceFrameworksPage.tsx:235 `Controles ({controls?.length ?? 0})`, :248-295 tabela sem paginação. Outro lado: src/services/complianceService.ts:7 `const GRC_PAGE_SIZE = 50;`, :66-74 `.eq('framework_id', frameworkId).order('code').limit(GRC_PAGE_SIZE)`, :61 idem para frameworks.

**Correção.** Pedir `{ count: 'exact' }` nas duas consultas e usar `JanelaAviso` (ou `PaginationControls`, já usado em GraphExecutionsPage) com o total real; o rótulo da aba deve mostrar o count, não `length`.

**Refutador.** Confirmei complianceService.ts:7 `const GRC_PAGE_SIZE = 50`, :61 (`listFrameworks` com .limit(50)) e :66-73 (`listControls` .eq(framework_id).order('code').limit(50)), e a tela em ComplianceFrameworksPage.tsx:235 `Controles ({controls?.length ?? 0})` com tabela sem paginação e sem JanelaAviso (grep por 'JanelaAviso|Pagination' no arquivo: zero). Severidade rebaixada: compliance_frameworks e compliance_controls têm 0 linhas na produção (medido), então o corte ainda não mente para ninguém.

### "Investigar traces" abre a lista inteira: a página de traces ignora ?agent_id

`src/pages/CostAnomaliesPage.tsx:158`

**Defeito.** O link usa `/traces?agent_id=<id>`, mas TracesTimelinePage só lê o parâmetro `q` (linha 83) e não tem nenhuma leitura de `agent_id`. O filtro de busca vai vazio.

**O que o usuário vê.** O dono vê um alerta crítico de custo num agente, clica "Investigar traces" e chega na timeline com todos os traces do workspace, sem filtro — tem de copiar o id do agente na mão para achar o que o alerta apontava.

**Evidência.** src/pages/CostAnomaliesPage.tsx:158 `<Link to={\`/traces?agent_id=${alert.scope_id}\`}>` | src/pages/TracesTimelinePage.tsx:83 `const [search, setSearch] = useState(() => searchParams.get('q') ?? '');` (único uso de searchParams no arquivo)

**Correção.** Trocar para `/traces?q=${alert.scope_id}` (o filtro de busca já casa agent_id: TracesTimelinePage.tsx:184 concatena `t.agent_id` no texto pesquisado), ou passar a ler `agent_id` na página de traces.

**Refutador.** Conferi os dois lados. src/pages/CostAnomaliesPage.tsx:158 `<Link to={`/traces?agent_id=${alert.scope_id}`}>`. Em src/pages/TracesTimelinePage.tsx o único uso de searchParams é :83 `useState(() => searchParams.get('q') ?? '')` (grep por searchParams no arquivo só acha :77 e :83); não há leitura de `agent_id`. O filtro de texto de fato casaria o id (:182-184 monta o `hay` com `t.agent_id`). Baixei para baixo: o usuário chega na lista completa, sem dado errado nem ação destrutiva.

### Tabela de preços lista faixas vencidas como vigentes

`src/pages/CostSimulatorPage.tsx:155`

**Defeito.** `getAllPricing` lê `model_pricing` sem filtrar `effective_to` (costCalculatorService.ts:60-63), enquanto a fonte de verdade do custo só considera a faixa aberta (`cost-calculator/index.ts:70` `.is('effective_to', null)`). A coluna existe desde a migration de vigência (20261202000000_pricing_com_vigencia.sql:11-13).

**O que o usuário vê.** Assim que um preço é reajustado (a faixa antiga ganha `effective_to`), o mesmo modelo passa a aparecer duas vezes na "Tabela de Preços (N modelos)" e duas vezes no seletor, com preços diferentes; o contador de modelos infla e as duas linhas usam a mesma chave React `key={p.model}`, então a opção escolhida no Select fica ambígua e o custo exibido pode ser o preço velho.

**Evidência.** src/services/costCalculatorService.ts:60-63 `.from('model_pricing').select('*').order('model_pattern')` (sem `.is('effective_to', null)`) · supabase/functions/cost-calculator/index.ts:66-70 `.select('model_pattern, input_cost_per_1k, ...').is('effective_to', null)` · src/pages/CostSimulatorPage.tsx:155 `Tabela de Preços ({pricing.length} modelos)` · :173 `<tr key={p.model}` · :213 `<SelectItem key={p.model} value={p.model}>`

**Correção.** Adicionar `.is('effective_to', null)` em `getAllPricing`.

**Refutador.** Divergência de contrato confirmada nos dois lados: costCalculatorService.ts:60-63 (`getAllPricing`) consulta model_pricing sem filtro, enquanto supabase/functions/cost-calculator/index.ts:70 usa `.is('effective_to', null)` e o próprio getModelPricing (:31-35) também filtra. A migration 20261202000000_pricing_com_vigencia.sql:32-34 só impede DUAS faixas abertas por model_pattern — faixas encerradas coexistem, então a duplicata na tabela (:155, :173 `key={p.model}`) e no Select (:213 mesmo `value`) é consequência correta. Rebaixado para baixo porque não há efeito hoje: medido em qdlnzopxrlsoljcrcmzv, model_pricing tem 0 linhas, 0 faixas encerradas e 0 patterns duplicados.

### DR Drills: falha de leitura exibe "Nenhum drill agendado ainda" com botão de criar

`src/pages/DRDrillsPage.tsx:68`

**Defeito.** `refresh` mostra o toast de erro, mas mantém `drills` como lista vazia (linhas 68-79), e a tela só tem dois estados: carregando ou vazio (linhas 260-267). Não existe estado de erro persistente nem botão de tentar de novo; o toast desaparece em segundos e sobra a afirmação de que não há drills.

**O que o usuário vê.** Depois do toast sumir, quem olha a tela conclui que o workspace não tem nenhum drill de recuperação configurado e clica em "Criar o primeiro", duplicando drills que já existem no banco mas não puderam ser lidos.

**Evidência.** src/pages/DRDrillsPage.tsx:72-77 `setDrills(await listDrills(workspace.id));` dentro do try, `catch` só com `toast.error("Falha ao carregar drills")`; 261-266 `{!loading && drills.length === 0 && (... <p>Nenhum drill agendado ainda.</p><Button>Criar o primeiro</Button>)}`.

**Correção.** Guardar o erro em estado e renderizar "falha ao carregar (tentar de novo)" no lugar do bloco de vazio quando ele existir.

**Refutador.** Linhas conferidas: DRDrillsPage.tsx:68-79 (`setDrills(await listDrills(...))` no try, catch com `logger.error` + `toast.error("Falha ao carregar drills")`, finally `setLoading(false)`) e 260-267 (`{!loading && drills.length === 0 && ... Nenhum drill agendado ainda. ... Criar o primeiro}`) — não existe estado de erro persistente. Mas, ao contrário dos outros achados do mesmo tipo neste lote, aqui a falha É anunciada (toast.error em :75), então o usuário não fica sem sinal nenhum; baixo a gravidade de medio para baixo.

### Bucket sem nenhum cenário aparece como "100% ok" verde na simulação E2EE

`src/pages/E2EESimulationPage.tsx:195`

**Defeito.** `const pct = bucket.total === 0 ? 100 : ...` (linha 195) e o Badge vira `variant="default"` quando `pct === 100` (linha 202). Um outcome para o qual nenhum cenário foi gerado é exibido como aprovado, e não como não testado.

**O que o usuário vê.** Operador zera "% Conflict" para focar em updates. O card CONFLICT mostra "0/0" com selo verde "100% ok" — a hipótese mais arriscada do reconciliador aparece como verificada e aprovada sem ter sido exercitada uma única vez.

**Evidência.** src/pages/E2EESimulationPage.tsx:193-204 `const bucket = summary.byOutcome[o]; const pct = bucket.total === 0 ? 100 : Math.round((bucket.passed / bucket.total) * 100); ... <Badge variant={pct === 100 ? "default" : "destructive"} className="mt-1">{pct}% ok</Badge>`

**Correção.** Quando `bucket.total === 0`, renderizar um Badge `variant="outline"` com "não testado" em vez de "100% ok".

**Refutador.** E2EESimulationPage.tsx:193-204 `const pct = bucket.total === 0 ? 100 : …` e `<Badge variant={pct === 100 ? "default" : "destructive"}>{pct}% ok</Badge>`. Verifiquei que é alcançável: os inputs de % aceitam 0 (:153-154 `min={0}`) e e2eeSimulationService.ts:79-82 calcula `nConflict = max(0, count - nInsert - nUpdate - nKeep)`, que dá 0 com % Conflict zerado — nenhum cenário conflict é gerado (:118) e o bucket fica 0/0 com selo verde.

### Resolução de Entidades: rótulos dos KPIs invertidos entre total e página

`src/pages/EntityResolutionLogsPage.tsx:71`

**Defeito.** `periodo` (linha 71) troca o título do primeiro card para "Nesta página" quando há mais de uma página — mas esse card exibe `pagination.total` (linha 95), que é o `count: 'exact'` da tabela inteira (use-paginated-query.ts:85-90). Já "Confiança média", "Alta confiança" e "Revisar" (linhas 96-101) são calculados só sobre `rows`, isto é, as 20 linhas da página corrente (linhas 65-69), e mantêm títulos absolutos.

**O que o usuário vê.** Com 120 merges registrados, o primeiro card mostra 120 rotulado "Nesta página" (a página tem 20), e "Revisar: 3" é lido como "3 merges de baixa confiança no total" quando são 3 só nas 20 linhas abertas — subcontagem de itens que precisam de revisão num painel de qualidade do grafo.

**Evidência.** src/pages/EntityResolutionLogsPage.tsx:65-71 `const avgConfidence = rows.length ? ... ; const highConf = rows.filter(...).length; const lowConf = ...; const periodo = pagination.totalPages <= 1 ? "Total" : "Nesta página";` e :94-95 `<CardTitle ...>{periodo}</CardTitle> ... <div className="text-2xl font-bold">{pagination.total}</div>`; src/hooks/use-paginated-query.ts:85-90 `let countQuery = countBuilder.select('*', { count: 'exact', head: true }); ... const total = count ?? 0;`

**Correção.** Deixar o primeiro card sempre como "Total" (é o count real) e mover o sufixo "nesta página" para os três cards derivados de `rows`.

**Refutador.** src/pages/EntityResolutionLogsPage.tsx:70-71 define `periodo = pagination.totalPages <= 1 ? "Total" : "Nesta página"` e 94-95 aplica esse rótulo ao card que exibe `pagination.total`, que vem do `count: 'exact'` da tabela toda (src/hooks/use-paginated-query.ts:84-89); os três cards 96-101 derivam de `rows` (65-69, página corrente) com títulos absolutos. Inversão confirmada. Baixo a gravidade: entity_resolution_logs tem 0 linhas em produção, logo `totalPages <= 1` e o rótulo hoje é sempre "Total" — o efeito só aparece a partir de 21 linhas. A página, ao contrário das outras do lote, avisa erro (57-63, toast).

### Controles destrutivos sem nome acessível nas listas de governança

`src/pages/FreezeWindowsPage.tsx:358`

**Defeito.** O botão de remover janela é só ícone, sem `aria-label` nem texto (linhas 358-368), e o `Switch` de emergência ao lado (353-356) não está associado ao texto "Emergência" (sem `id`/`htmlFor`/`aria-label`). O mesmo padrão aparece em src/pages/ChaosExperimentsPage.tsx:251-255 (switch e lixeira sem nome).

**O que o usuário vê.** Em leitor de tela a linha é anunciada como "botão" e "switch", sem dizer de qual janela nem o que fazem; navegando por teclado o usuário aciona a remoção da janela de congelamento sem saber qual item está selecionado.

**Evidência.** src/pages/FreezeWindowsPage.tsx:352-368: `<span className="text-meta text-muted-foreground">Emergência</span><Switch checked={w.allow_emergency} ... />` e `<Button variant="ghost" size="icon" onClick={...}><Trash2 className="size-4 text-destructive" /></Button>`; comparar com src/pages/DRDrillsPage.tsx:295, que já usa `aria-label="Remover"`.

**Correção.** Adicionar `aria-label={`Remover janela ${w.name}`}` no botão e `aria-label={`Permitir emergência em ${w.name}`}` no Switch (idem na tela de caos).

**Refutador.** Linhas conferidas: src/pages/FreezeWindowsPage.tsx:350-368 — `<span>Emergência</span>` solto + `<Switch checked={w.allow_emergency} ...>` sem id/htmlFor/aria-label, e `<Button variant="ghost" size="icon">` só com `<Trash2/>`; mesmo padrão em src/pages/ChaosExperimentsPage.tsx:249-255; contraste com src/pages/DRDrillsPage.tsx:295 (`aria-label="Remover"`) e VoiceAgentsPage.tsx:424 (`aria-label="Excluir sessão"`), que mostram que a convenção existe no repo. Parte do cenário é exagero: na tela de congelamento o `window.confirm` nomeia o item (`Remover janela "${w.name}"?`, :362), então o usuário de teclado não remove totalmente às cegas — na de caos o confirm é genérico (:136). Confirmado como falta de nome acessível.

### Execuções de Grafos: "Rodando", "Falharam" e "Custo Total" somam só a página aberta

`src/pages/GraphExecutionsPage.tsx:60`

**Defeito.** Os três KPIs são calculados sobre `rows`, que é só a página corrente de 20 registros (`PAGE_SIZE = 20`, :16; `usePaginatedQuery` usa `.range(from, to)` em use-paginated-query.ts:94). O próprio código reconhece o recorte em :63 ("Os cartões derivados somam a página corrente; só é o total real com uma página só") e aplica o rótulo condicional `periodo` (:64) **apenas ao primeiro card**; os outros três continuam rotulados "Rodando", "Falharam" e "Custo Total".

**O que o usuário vê.** Com 300 execuções (15 páginas), a tela mostra "Custo Total $0,0421" e "Falharam 2" — são os 20 registros da página 1. Navegando para a página 2 os mesmos cartões mudam de valor continuando a se chamar "Total". Decisão de custo tomada em cima de 1/15 do dado.

**Evidência.** src/pages/GraphExecutionsPage.tsx:60-62 `const totalCost = rows.reduce((s, r) => s + (r.total_cost_cents ?? 0), 0) / 100; const running = rows.filter(...).length; const failed = rows.filter(...).length;`, :63-64 comentário + `const periodo = pagination.totalPages <= 1 ? "Total" : "Nesta página";`, :93/:97/:101 `<CardTitle ...>Rodando</CardTitle>` / `Falharam` / `Custo Total`. Hook: src/hooks/use-paginated-query.ts:94 `.range(from, to)`.

**Correção.** Aplicar o mesmo sufixo `periodo` aos três títulos (ex.: `Custo ({periodo})`) ou buscar os agregados com uma consulta própria (`count` por status e `sum(total_cost_cents)`) em vez de derivar da página.

**Refutador.** Confirmei GraphExecutionsPage.tsx:60-62 (totalCost/running/failed derivados de `rows`), :63-64 (comentário 'Os cartões derivados somam a página corrente' + `periodo` só aplicado ao primeiro card, :89) e :93/:97/:101 (títulos 'Rodando', 'Falharam', 'Custo Total' sem sufixo), com PAGE_SIZE=20 em :16 e `.range(from, to)` em src/hooks/use-paginated-query.ts:94. Severidade rebaixada: `select count(*) from graph_executions` na produção = 0, então hoje nenhuma decisão de custo é tomada sobre 1/15 do dado — é defeito real mas latente. A página também avisa falha de carga por toast (:52-58), ao contrário de outras.

### LGPD: pedido de exclusão criado não aparece no painel logo acima (chave de cache diferente)

`src/pages/LGPDCompliancePage.tsx:97`

**Defeito.** Depois de requestDeletion a página invalida apenas ['lgpd_deletions'] (aba Histórico). O DataDeletionRequestsPanel renderizado na mesma aba usa a chave ['data-deletion-requests', workspaceId] e não é invalidado, então continua mostrando a lista antiga.

**O que o usuário vê.** Na aba Exclusão, o usuário clica "Deletar traces" e confirma. O painel "solicitações de exclusão" que está logo acima do botão continua sem a solicitação recém-criada; só mudando de aba e voltando (ou com o refetch manual do painel) ela aparece. Sem sinal nenhum de que algo foi registrado, ele clica de novo e cria pedidos duplicados.

**Evidência.** src/pages/LGPDCompliancePage.tsx:97 `queryClient.invalidateQueries({ queryKey: ['lgpd_deletions'] });` e :233 `<DataDeletionRequestsPanel />` → src/components/lgpd/DataDeletionRequestsPanel.tsx:35-36 `const { data, isLoading, isFetching, refetch, error } = useQuery({ queryKey: ['data-deletion-requests', workspaceId],`

**Correção.** Invalidar também `['data-deletion-requests']` (prefixo) no handleRequestDeletion.

**Refutador.** O defeito existe: LGPDCompliancePage.tsx:97 invalida só `['lgpd_deletions']`, enquanto o painel renderizado na mesma aba (:233 `<DataDeletionRequestsPanel />`, dentro de `TabsContent value="deletion"`) usa `queryKey: ['data-deletion-requests', workspaceId]` (src/components/lgpd/DataDeletionRequestsPanel.tsx:35-36) — chaves sem prefixo comum, logo nada o revalida. Mas derrubei a gravidade: o cenário afirma "Sem sinal nenhum de que algo foi registrado", o que a linha :96 contradiz (há toast de sucesso), e o próprio painel traz botão de recarregar (DataDeletionRequestsPanel.tsx:64-69). Efeito real: lista desatualizada até recarregar; não a cadeia de pedidos duplicados descrita.

### Marketplace: diálogo de detalhe da skill fica em spinner eterno quando a busca falha

`src/pages/MarketplaceMonetizedPage.tsx:442`

**Defeito.** O corpo do diálogo é `isLoading || !skill ? <Loader2 className="animate-spin" /> : (...)` (MarketplaceMonetizedPage.tsx:442-446). Se `getSkill` lançar (marketplaceService.ts:161 `if (error) throw error`) ou devolver `null` para id inexistente (L162), `isLoading` fica falso e `skill` indefinido: a condição continua verdadeira e o spinner nunca sai. Não há `isError`, nem mensagem, nem fechamento automático.

**O que o usuário vê.** Usuário clica num card do marketplace enquanto a rede oscila (ou a skill saiu do ar entre a listagem e o clique): o modal abre e gira para sempre; só sai clicando fora, sem nunca saber o que houve.

**Evidência.** src/pages/MarketplaceMonetizedPage.tsx:398-401 `const { data: skill, isLoading } = useQuery({ queryKey: ['mkt-skill', skillId], queryFn: () => getSkill(skillId) });` e L442-446 `{isLoading || !skill ? (<div …><Loader2 className="h-6 w-6 animate-spin …" /></div>) : (` | src/services/marketplaceService.ts:155-162 `if (error) throw error; if (!skill) return null;`

**Correção.** Pegar `isError` e renderizar mensagem de erro/"skill não encontrada" com botão fechar quando `!isLoading && !skill`.

**Refutador.** Linhas exatas: MarketplaceMonetizedPage.tsx:398-401 `const { data: skill, isLoading } = useQuery({ queryKey: ['mkt-skill', skillId], queryFn: () => getSkill(skillId) })` sem isError, e :442-446 `{isLoading || !skill ? (<Loader2 ... animate-spin/>) : (`; marketplaceService.ts:155-162 lança em erro e devolve null para id inexistente. Com erro, isLoading vira false e skill undefined → a condição segue verdadeira e o spinner não sai. Rebaixo a gravidade: o retry do QueryClient (App.tsx:174-178, até 2 tentativas) cobre falha transitória, o diálogo fecha clicando fora, e a ausência de tratamento de erro nessa consulta já está catalogada por linha em docs/auditoria-design/AUDITORIA.md §5.3.1 (linha MarketplaceMonetizedPage: "Sem erro: 65, 70, 71, 75, 398, 402").

### On-call: botão de remover plantão sem nome acessível

`src/pages/OncallPage.tsx:148`

**Defeito.** O botão destrutivo de cada linha tem só o ícone Trash2, sem aria-label nem texto para leitor de tela.

**O que o usuário vê.** Em uma lista com vários plantões, o leitor de tela anuncia apenas 'botão' repetido, sem dizer qual plantão será removido; a confirmação ('Remover plantão?') também não identifica a linha.

**Evidência.** src/pages/OncallPage.tsx:148 `<Button size="icon" variant="ghost" onClick={() => handleDelete(e.id)}><Trash2 className="h-4 w-4" /></Button>`; :76 `if (!confirm('Remover plantão?')) return;`.

**Correção.** `aria-label={`Remover plantão de ${e.user_name}`}` no Button e incluir o nome/janela no texto do confirm.

**Refutador.** OncallPage.tsx:148 `<Button size="icon" variant="ghost" onClick={() => handleDelete(e.id)}><Trash2 className="h-4 w-4" /></Button>` — sem aria-label, sem sr-only, e o ícone lucide não expõe título; numa lista de vários plantões (:136-150) o leitor de tela anuncia 'botão' repetido. O confirm em :76 é literalmente `confirm('Remover plantão?')`, sem identificar a linha. Fica em baixo: a confirmação ainda existe, então o pior caso é um clique desfeito, não exclusão cega.

### Prompt Editor: contagem de versões mostra o recorte de 50 como se fosse o total

`src/pages/PromptEditorPage.tsx:69`

**Defeito.** A query descarta o `total` (count exact) devolvido por listPromptVersions e usa `versions.length`, que é limitado a PROMPT_VERSIONS_PAGE_DEFAULT = 50, nos rótulos "N versão(ões)" e "Versões (N)". Não há paginação nem aviso de corte na timeline.

**O que o usuário vê.** Agente com 120 versões de prompt: o cabeçalho diz "50 versão(ões)" e a timeline para na 50ª mais recente, sem indicação de que existem mais. O usuário acha que as versões antigas foram apagadas.

**Evidência.** src/pages/PromptEditorPage.tsx:69 `queryFn: () => listPromptVersions(agentId!).then((r) => r.data)` (descarta `r.total`), :186 `description={`${versions.length} versão(ões) • ...`}` e :235 `Versões ({versions.length})` → src/services/promptVersionService.ts:73 `const { limit = PROMPT_VERSIONS_PAGE_DEFAULT ... }` / :78-83 `.select(..., { count: 'exact' }) ... .range(offset, offset + limit - 1)` / :89 `return { data: rows, total: count ?? rows.length }`.

**Correção.** Usar o `total` nos rótulos e indicar na timeline que só as 50 mais recentes estão listadas (ou paginar com offset).

**Refutador.** src/pages/PromptEditorPage.tsx:69 `queryFn: () => listPromptVersions(agentId!).then((r) => r.data)` descarta o `r.total`; os rótulos usam `versions.length` em :186 (`${versions.length} versão(ões)`) e :235 (`Versões ({versions.length})`). src/services/promptVersionService.ts:73 default `limit = PROMPT_VERSIONS_PAGE_DEFAULT` (= 50, :33), :77-83 `select(..., { count: 'exact' }) ... .range(offset, offset + limit - 1)` e :89 `return { data: rows, total: count ?? rows.length }` — o total existe e não é usado. Não há paginação na timeline. Confirmado; gravidade baixa como proposto.

### Roteamento: controle focável anunciado como botão que não faz nada, e <Button> aninhado dentro de <button>

`src/pages/RoutingConfigPage.tsx:195`

**Defeito.** O card de resumo por origem é um `<button>` (linha 162) e, dentro dele, as ações em lote ficam numa `<div role="button" tabIndex={0} onKeyDown={handleKeyboardClick} onClick={(e) => e.stopPropagation()}>` (linhas 195-201). `handleKeyboardClick` (src/lib/a11y.ts:23-29) faz `e.currentTarget.click()`, que dispara justamente o `onClick` que só chama `stopPropagation` — ou seja, o elemento é anunciado como botão, entra na ordem de tabulação, não tem nome acessível e não executa ação nenhuma. Além disso há dois `<Button>` (elementos `button`) aninhados dentro do `<button>` externo, aninhamento inválido em HTML.

**O que o usuário vê.** Quem navega por teclado/leitor de tela tabula pelo card de origem, cai num "botão" sem rótulo, aperta Enter e nada acontece — e precisa continuar tabulando para achar "Ativar todas"/"Pausar todas". Em qualquer renderização a partir de HTML (SSR/hidratação ou colagem de markup), o parser fecha o `<button>` externo no primeiro aninhado e o layout/clique do card quebra.

**Evidência.** src/pages/RoutingConfigPage.tsx:162-165 `<button key={s.source} onClick={() => setFilterSource(isActive ? null : s.source)} className={...}>`; :195-201 `<div role="button" tabIndex={0} onKeyDown={handleKeyboardClick} className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-border/30" onClick={(e) => e.stopPropagation()}>`; src/lib/a11y.ts:26-28 `if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); e.currentTarget.click();`

**Correção.** Trocar o `<button>` externo por uma `div` com um botão interno "Filtrar por esta origem" (ou manter o card e tirar os botões de ação de dentro dele) e remover `role="button" tabIndex={0} onKeyDown` da div de ações, que é só um contêiner.

**Refutador.** Metade a11y confirmada: RoutingConfigPage.tsx:195-201 é `<div role="button" tabIndex={0} onKeyDown={handleKeyboardClick} onClick={(e) => e.stopPropagation()}>` sem rótulo, e src/lib/a11y.ts:26-28 faz `e.currentTarget.click()` — dispara o próprio onClick que só chama stopPropagation, ou seja, foco que entra na tabulação e não faz nada. Metade HTML derrubada: `grep ssr|prerender|hydrateRoot` em vite.config.ts, src/main.tsx e package.json não retorna nada — é SPA Vite client-only, então o cenário "o parser fecha o <button> externo / o layout quebra" não ocorre; React cria os nós via createElement e o DOM aceita o aninhamento. Por isso baixo o grau de medio para baixo.

### Busca: similaridade do fallback ILIKE exibida como porcentagem pode passar de 100%

`src/pages/SearchPage.tsx:148`

**Defeito.** A tela assume `similarity` em 0..1 e multiplica por 100. No ramo de fallback da edge, similarity é contagem de ocorrências do termo dividida por nº de tokens e por 10 — não é normalizada e passa de 1 facilmente.

**O que o usuário vê.** Quando a busca vetorial está indisponível (match_documents ausente) e o termo aparece 25 vezes num chunk, o card mostra o selo 'ilike' e, ao lado, '250%' de similaridade.

**Evidência.** TELA src/pages/SearchPage.tsx:147-149 `<Badge variant="outline">{(r.similarity * 100).toFixed(0)}%</Badge>`. EDGE supabase/functions/semantic-search/index.ts:207-213 `similarity: tokens.reduce((acc, t) => acc + (m.content.toLowerCase().split(t.toLowerCase()).length - 1), 0) / Math.max(tokens.length, 1) / 10` com `matched_via: 'ilike'`; o ramo é usado quando o vetorial falha (:159-161 'match_documents ausente; ramo vetorial desativado').

**Correção.** Limitar na exibição (`Math.min(1, r.similarity)`) ou, melhor, normalizar na edge (clamp 0..1) para o ramo ilike.

**Refutador.** Os dois lados batem. Tela: SearchPage.tsx:147-149 `{(r.similarity * 100).toFixed(0)}%`. Edge: supabase/functions/semantic-search/index.ts:207-213 `similarity: tokens.reduce((acc,t)=>acc + (m.content.toLowerCase().split(t.toLowerCase()).length - 1), 0) / Math.max(tokens.length,1) / 10` com `matched_via: 'ilike'` (:214), sem clamp; o ramo entra sempre que `results.length === 0` (:185), inclusive quando match_documents não existe (:159-161). Com um termo só e 11+ ocorrências no chunk já passa de 100%. Reduzo de medio para baixo: é rótulo errado num ramo degradado, sem decisão de negócio pendurada nele, e o próprio card já mostra o selo 'ilike' (:141-146) avisando que não é busca vetorial.

### Biblioteca de Skills: em erro, os 4 KPIs ficam em esqueleto permanente

`src/pages/SkillLibraryPage.tsx:89`

**Defeito.** A condição de esqueleto é `isLoading || typeof stat.value !== 'number'` (linha 89). Quando `fetchSkillLibraryOverview` falha, `isLoading` vira false e `overview` fica `undefined`, de modo que `stat.value` é `undefined` e os quatro cards ficam em `<Skeleton>` para sempre — um carregando que nunca termina ao lado do card de erro.

**O que o usuário vê.** Falha a leitura das métricas: a tela mostra o aviso vermelho "Não foi possível carregar as métricas" e, logo abaixo, quatro blocos pulsando como se ainda estivessem carregando — o usuário fica esperando.

**Evidência.** src/pages/SkillLibraryPage.tsx:89-95 `{isLoading || typeof stat.value !== 'number' ? (<Skeleton className="mt-2 h-7 w-20" />) : (<p ...>{stat.value.toLocaleString('pt-BR')}</p>)}` com `error` já capturado em :30-34 e usado só no card de :71-77.

**Correção.** Incluir `error` na condição: em erro, mostrar "—" no lugar do número em vez do `Skeleton`.

**Refutador.** src/pages/SkillLibraryPage.tsx:89 é `{isLoading || typeof stat.value !== 'number' ? (<Skeleton …/>)`, com `error` capturado em 27-35 e usado só no card 71-77. Em falha, `overview` é undefined → `stat.value` undefined → os quatro cards (37-42) ficam em Skeleton pulsando logo abaixo do aviso vermelho. Confirmado como descrito.

### Skillbook: KPI 'Custo total (USD)' ignora o filtro de período

`src/pages/SkillbookAuditPage.tsx:125`

**Defeito.** Os quatro primeiros KPIs usam as listas filtradas por período, mas `totalCost` soma `impactQuery.data`, que vem de fetchSkillbookImpact sem recorte de data (até 25.000 linhas de agent_usage, todas as datas).

**O que o usuário vê.** Usuário seleciona '7 dias' para ver o custo da semana; os outros KPIs mudam e o custo não. O valor exibido ao lado deles é o acumulado de todo o histórico, sem nenhuma indicação disso.

**Evidência.** src/pages/SkillbookAuditPage.tsx:119-133 `const impact = impactQuery.data ?? []; ... const totalCost = impact.reduce((s, x) => s + x.totalCostUsd, 0);` (ao contrário de `learned`/`installed`, que passam por filterByPeriod nas linhas 91-98); :277-284 KPI 'Custo total (USD)' logo abaixo do seletor de período (:233-243). SERVICE src/services/skillbookAuditService.ts:138-145: a consulta de agent_usage não tem filtro por `date`.

**Correção.** Passar o período para fetchSkillbookImpact (`.gte('date', periodStartISO(period))`) e incluir `period` na queryKey, ou rotular o KPI como 'Custo total (todo o histórico)'.

**Refutador.** SkillbookAuditPage.tsx:120 `const impact = impactQuery.data ?? []` e :125 `const totalCost = impact.reduce((s, x) => s + x.totalCostUsd, 0)` — sem passar por filterByPeriod, ao contrário de learned/installed (:91-98); a queryKey é `['skillbook-impact']` (:81), sem `period`, e skillbookAuditService.ts:138-145 consulta agent_usage sem filtro de `date` (só `.limit(USAGE_ROWS_CAP)` = 25000, :125). O KPI fica em :277-284, logo abaixo do seletor de período (:233-243). Derrubo a gravidade para baixo: com agent_usage em 0 linhas e impactQuery hoje falhando pelo achado 1, o card mostra $0.00 em qualquer período — não há número inflado sendo lido como recorte.

### Slack: lixeira apaga a rota em um clique, sem confirmação

`src/pages/SlackSettingsPage.tsx:243`

**Defeito.** SlackSettingsPage.tsx:243-250 chama `deleteRoute.mutate(route.id)` direto no `onClick` do botão de lixeira, e o hook executa `DELETE` sem etapa de confirmação nem desfazer (useSlackConfig.ts:184-188). O botão fica colado em "Editar", sem rótulo textual (só o ícone, L249), e é o último da ordem de tabulação de cada linha. A própria casa já usa confirmação nesse tipo de ação (IPWhitelistPage.tsx:537 `window.confirm`).

**O que o usuário vê.** Admin navegando por teclado ou clicando no ícone errado apaga a rota de "Alertas de segurança" e perde canal, severidade mínima e lista de menções; os alertas críticos param de chegar ao Slack sem nenhum registro na tela.

**Evidência.** src/pages/SlackSettingsPage.tsx:243-250 `<Button size="sm" variant="ghost" onClick={() => deleteRoute.mutate(route.id)} …><Trash2 className="h-3.5 w-3.5" /></Button>` | src/hooks/useSlackConfig.ts:184-188 `mutationFn: async (id: string) => { const { error } = await supabaseExternal.from('slack_channel_routes').delete().eq('id', id);` | comparação: src/pages/IPWhitelistPage.tsx:537 `if (window.confirm(\`Remover ${entry.ip_address} da whitelist?\`))`

**Correção.** Envolver o clique num `AlertDialog`/`window.confirm` nomeando categoria e canal, e dar `aria-label="Remover rota"` ao botão.

**Refutador.** Linhas conferem: SlackSettingsPage.tsx:243-250 é `<Button size="sm" variant="ghost" onClick={() => deleteRoute.mutate(route.id)} disabled={deleteRoute.isPending}><Trash2 className="h-3.5 w-3.5" /></Button>` — sem confirmação e sem rótulo textual/aria-label (nome acessível ausente, esse é o ponto com efeito real); useSlackConfig.ts:184-188 executa o delete direto. Dois reparos: a comparação com IPWhitelistPage:537 está errada (o `window.confirm` daquela página está em :264), e o erro não é silencioso — o hook tem onError com toast (:193-196) e ainda existe o onError global de mutations em App.tsx:182-185. Exclusão sem confirmação é padrão disseminado e já catalogado (docs/auditoria-design/AUDITORIA.md §5.3.4, "Exclusão sem confirmação — 33 ações em 31 arquivos"), por isso rebaixo para baixo.

### Swarm: monitor de tráfego abre com handshake fabricado em vez de estado real do hub

`src/pages/SwarmOrchestrationPage.tsx:37`

**Defeito.** No mount a página injeta um log inbound fixo dizendo `status: 'ready'` do agente `A2A-Hub` (linhas 37-48), sem nenhuma chamada ao `a2a-server`. O selo "A2A v0.3 Compatible" (linha 121) é igualmente estático.

**O que o usuário vê.** O usuário abre /swarm-orchestration e lê no "A2A Traffic Monitor" que o hub respondeu `{"status":"ready","version":"0.3","protocol":"Google A2A"}` com horário atual — mesmo que a edge `a2a-server` esteja fora do ar; ele só descobre ao enviar uma missão e receber erro.

**Evidência.** src/pages/SwarmOrchestrationPage.tsx:38-47 `// Initial system log` ... `payload: { status: 'ready', version: '0.3', protocol: 'Google A2A' }` seguido de `setLogs([initialLog]);`; a única chamada real é `invokeA2AServer` na linha 71 (src/services/llmGatewayService.ts:164-166).

**Correção.** Trocar o log fabricado por um ping real ao `a2a-server` no mount (ou por um estado neutro "sem tráfego ainda").

**Refutador.** src/pages/SwarmOrchestrationPage.tsx:37-48 — no mount monta `initialLog` com `direction: 'inbound'`, `type: 'handshake'`, `agent: 'A2A-Hub'`, `payload: { status: 'ready', version: '0.3', protocol: 'Google A2A' }` e `timestamp: new Date().toLocaleTimeString()`, e faz `setLogs([initialLog])`; o payload é impresso como JSON no "A2A Traffic Monitor" (:214-216), sob o selo estático "A2A v0.3 Compatible" (:119-122). A única chamada real é `invokeA2AServer` em :71. Confirmado.

### Traces: trocar o filtro mantém aberto o waterfall de um trace que saiu da lista

`src/pages/TracesTimelinePage.tsx:413`

**Defeito.** `selected` nunca é limpo quando `statusFilter`, `kindFilter`, `minLatency`, `minCost`, `search` ou `limite` mudam, e o painel da direita renderiza por `selected`, não pela lista filtrada.

**O que o usuário vê.** O dono seleciona um trace OK, depois filtra "❌ Com erro": a lista da esquerda troca, mas o waterfall, as métricas e o botão OTLP continuam mostrando o trace anterior — que não aparece mais em lugar nenhum. O export OTLP sai com o trace invisível na tela.

**Evidência.** src/pages/TracesTimelinePage.tsx:88 `const [selected, setSelected] = useState<TraceRecord | null>(null);` · :174-189 `filtered` recalcula sem tocar em `selected` · :413 `onClick={() => setSelected(t)}` · :492-538 o painel de detalhe depende só de `selected`

**Correção.** Em um `useEffect` sobre `filtered`, limpar a seleção quando ela sair do recorte: `if (selected && !filtered.some(t => t.trace_id === selected.trace_id)) setSelected(null);`.

**Refutador.** Conferi. src/pages/TracesTimelinePage.tsx:88 `const [selected, setSelected] = useState<TraceRecord | null>(null);`; :174-189 o `filtered` recalcula sem tocar em `selected` (nenhum useEffect limpa a seleção — não há outro `setSelected` além de :413); :413 `onClick={() => setSelected(t)}`; o painel de detalhe, o botão OTLP e o Fork dependem só de `selected` (:470-538). Efeito real mas de baixo impacto: nenhuma ação destrutiva, só detalhe/export de um trace fora do recorte.

### Emoji e cores entram no código embed sem escape e podem quebrar o script gerado

`src/pages/WidgetBuilderPage.tsx:63`

**Defeito.** `title`, `subtitle` e `greeting` passam por `escapeJsString` (linhas 58-60), mas `buttonEmoji` (linha 63) e as cores digitadas no campo de texto livre (linhas 203-207 e 219-223) são interpoladas cruas dentro das aspas do `window.NEXUS_WIDGET_CONFIG`. O próprio helper documenta o risco: "`\"` fecha a string, `\\` vira escape inválido" (escapeEmbed.ts:1-3).

**O que o usuário vê.** Operador digita `"` no campo de emoji (ou cola um valor de cor com aspas). O embed copiado vira JS inválido: colado no site do cliente, o bloco `<script>` falha ao avaliar, `NEXUS_WIDGET_CONFIG` nunca é definido e o widget não aparece — sem nenhum aviso na tela de builder.

**Evidência.** src/pages/WidgetBuilderPage.tsx:61-63 `theme: { from: "${fromColor}", to: "${toColor}" }, position: "${position}", emoji: "${buttonEmoji}"` | src/lib/widget/escapeEmbed.ts:1-3 comentário `Sem escapar, \` " \` fecha a string, \` \\ \` vira escape inválido e \`</script\` encerra o bloco — o embed quebra`

**Correção.** Aplicar `escapeJsString` também em `buttonEmoji` e nas duas cores (ou validar as cores com `/^#[0-9a-fA-F]{6}$/` antes de montar o embed).

**Refutador.** WidgetBuilderPage.tsx:58-60 aplica `escapeJsString` em title/subtitle/greeting, mas :61-63 interpola `${fromColor}`, `${toColor}` e `${buttonEmoji}` crus dentro das aspas. Conferi que os três são texto livre: emoji em :163-167 (`e.target.value.slice(0, 2)`, aceita `"`) e as cores têm campo de texto além do color picker (:203-207 e :219-223). src/lib/widget/escapeEmbed.ts:1-3 documenta exatamente o risco. Mantenho baixo: exige digitar aspas num campo de emoji/cor.

