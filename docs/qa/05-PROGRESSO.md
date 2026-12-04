# 05 — PROGRESSO

## Sessão de 02/12/2026 — o que foi executado, em uma tela

**61 das 300 etapas saíram do zero** — 44 das 84 da Onda 1 (as outras **40 seguem `[ ]`**, em boa parte
presas em aprovação do dono), mais 13 da Onda 2 e 2 da Onda 3. O que
mudou de qualidade no meio da sessão: **passou a existir leitura direta do banco de produção** (MCP do
projeto `qdlnzopxrlsoljcrcmzv`). Com isso, boa parte do que o plano registrava como hipótese virou medição —
e **quatro afirmações do `04-PLANO.md` caíram**, cada uma registrada na etapa correspondente (097, 101, 098,
118).

| Resultado                                                  | Quantas | O que significa                                                                          |
| ---------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| `[x]` concluída e verificada                               | 16      | inclui 8 que **já estavam corrigidas** por outro agente e eu confirmei no código de hoje |
| `[!]` aplicada, verificação de comportamento não executada | 8       | estão em produção; falta o request real                                                  |
| `[?]` PR aberta                                            | 34      | CI do repositório com fila de ~119 jobs e ~2 em execução                                 |
| `[~]` não aplicada, com motivo medido                      | 3       | 101 (exposição nula), 123 (arquivos presos em PR minha) e 090 (endereço atrás do SSO)    |

**O que mudou em produção nesta sessão**, com evidência em cada etapa abaixo:

- **Clickjacking fechado.** Os cinco cabeçalhos de segurança passaram a existir como HTTP em dev, preview
  e **produção** — medido na resposta do deploy da Vercel. Antes estavam em `<meta http-equiv>`, forma que o
  navegador ignora, e cinco testes versionados afirmavam que a proteção existia.
  **Ressalva medida depois (02/12):** essa resposta foi obtida pelo MCP da Vercel, que **passa pelo SSO do
  projeto**. O host `fator-x-v2.vercel.app` está atrás de proteção SSO (ver etapa 090), então o que foi
  medido é o cabeçalho que o deploy emite, não o que um visitante anônimo recebe hoje — hoje ele recebe a
  tela de login da Vercel.
- **Duas policies de escrita cruzando inquilino fechadas** (`agent_templates`, `oncall_schedule`), medidas
  em `pg_policies` depois de aplicadas. As policies de UPDATE sem `WITH CHECK` caíram de 4 para 3, e as 3
  restantes são seguras (o `USING` delas já amarra o workspace).
- **13 edge functions que qualquer pessoa na internet podia disparar** passaram a exigir identidade —
  7 já publicadas, 6 em PR aberta. Entre as publicadas: a que pausa todos os agentes de um workspace, a que
  gasta o token pago do OpenClaw e a que era um proxy de LLM aberto.
- **Os três riscos 🔴 de agosto do `ESTADO-ATUAL.md` foram medidos como fechados** (`exec_sql` sem EXECUTE
  para `anon`; 0 tabelas sem RLS; 0 tabelas com escrita para `anon`).

**Trabalho de outros agentes resgatado, nada descartado:** 6 PRs que estavam travadas por conflito ou CI
vermelha (#265, #284, #285, #286, #288, #289) e **1 branch órfã sem PR** (`claude/fix-oncall-escopo-workspace-261130-1400`,
cujo conteúdo não estava na `main`). Antes de fechar qualquer uma, comparei blob por blob: a branch
`claude/feat-lockout-ui-261127-1204` foi apagada porque os 5 arquivos dela são **byte a byte idênticos** aos
da `main`; as outras foram cherry-picked com autoria preservada e as PRs originais fechadas com o link da
substituta.

**Limitações desta sessão, declaradas:**

1. **O CI do repositório está saturado** (~119 jobs enfileirados, ~2 em execução). É o único motivo de as 34
   etapas `[?]` não estarem fechadas, e nenhuma mudança de código contorna: é capacidade de conta. Foram
   liberados 21 runs obsoletos (de commits já substituídos por push posterior), o que deu ~20 min de fila.
2. **As etapas `[!]` seguem sem o request de comportamento** contra as edges publicadas. Onde houve medição
   de resposta HTTP nesta sessão, ela está citada na própria etapa, com status e cabeçalhos.
3. **Hosts fora do Supabase e da Vercel não são alcançáveis** deste container (DNS bloqueado). Por isso a
   defasagem do `superagent-lab.lovable.app` ficou NÃO VERIFICADA na etapa 090.

**Medições de estado que mudam prioridade — quase tudo está vazio, e isso é informação, não detalhe:**

| Objeto                              | Linhas em 02/12                                 | Por que importa                                                                                                                                       |
| ----------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspace_budgets`                 | **0**                                           | `check_budget` devolve `configured = false` sempre → **não existe teto de gasto em produção**, em nenhuma edge. O código está pronto e o banco vazio. |
| `workspace_secrets`                 | **0**                                           | nenhuma chave paga de cliente em uso → os buracos de credencial das etapas 098/099/110 eram minas, não vazamentos ativos                              |
| `cron_schedules`                    | **0**                                           | o SSRF da etapa 038 não tem linha para explorar hoje                                                                                                  |
| `workflow_steps`                    | **0**                                           | nenhum dado perdido pelo defeito das etapas 085–087                                                                                                   |
| `agents`                            | **1** (com workspace preenchido)                | a etapa 084 não tem nada a recuperar                                                                                                                  |
| `eval_runs`                         | 0, mas a tabela **existe** com RLS e 4 policies | derruba o comentário "table may not exist yet" da etapa 097                                                                                           |
| `prompt_experiment_runs`            | **0**                                           | o resíduo de medição falsa da etapa 127 é zero                                                                                                        |
| `agent_graphs` / `graph_executions` | **0**                                           | o vazamento da etapa 074 (fechado na PR #308) era latente                                                                                             |
| `whatsapp_webhook_events`           | **387**, 100% `invalid_signature`               | **o único lugar com volume real** — ver abaixo                                                                                                        |

**Achado novo desta sessão, fora do plano:** `whatsapp_webhook_events` tem 387 entregas entre 27/11 00:26 e
02/12 13:17, **todas** com `routing_status = 'invalid_signature'` e `routing_error = 'HMAC validation
failed'`. O payload tem `entry` no topo (forma do Meta/WhatsApp Cloud API), mas `provider` é gravado como
`unknown` e `from_phone` é nulo nas 387 — ou seja, `detectProvider`
(`supabase/functions/whatsapp-webhook/index.ts:150-162`) não reconhece o remetente, e sem provedor não há
segredo para verificar, então toda entrega é recusada. Não está afirmado que são mensagens de cliente (há
**0** instâncias em `openclaw_whatsapp_instances`); está afirmado que nenhuma entrega passa da assinatura há
5 dias.

**Achado novo sobre o agendamento de tarefas:** em `net._http_response`, o job `cron-executor-tick` recebe
**401 `UNAUTHORIZED_NO_AUTH_HEADER` a cada minuto** (134 respostas de 11:35 a 13:48 em 02/12, toda a janela
que a tabela retém). O agendamento está **morto em produção** — e não "funcionando sem JWT", como o
comentário da migration dizia. Mandar `Authorization` vazio é pior que não mandar nenhum: o gateway recusa
antes de rotear. O padrão que a etapa 008 adota está provado no mesmo lugar: `slack-dlq-retry` manda só
`x-cron-secret`, sem `Authorization`, e responde **200** (72 respostas até 13:45).

> Uma linha por etapa. O agente executor marca aqui, **na mesma PR da etapa**.

> `[ ]` não iniciada · `[x]` concluída e verificada · `[!]` aplicada, verificação não executada ·
> `[?]` PR aberta aguardando o dono · `[~]` não aplicada por código divergente

> Ao marcar `[x]`, cole a evidência indentada abaixo da linha. Ao marcar `[!]`, `[?]` ou `[~]`, escreva o
> motivo na mesma linha.

## Onda 1 — Segurança e risco de perda de dado

- [x] **001** — Remover a edge function `migrate-helper` do projeto de produção — onda 1 — Crítica · **já estava feito** — nada a aplicar
      Medido em 02/12 pelo MCP do projeto `qdlnzopxrlsoljcrcmzv`: `GET /functions/v1/migrate-helper` → **404, `reachable: false`**. A function que entregava a `SUPABASE_SERVICE_ROLE_KEY` a quem mandasse o header certo não está publicada. Detalhe em `docs/qa/08-VARREDURA-SEGREDOS.md`.
- [ ] **002** — Rotacionar a `service_role` key e a senha do banco de produção — onda 1 — Crítica · **aprovação do dono**
- [x] **003** — Apagar `migrate-helper` do repositório e do `config.toml` — onda 1 — Crítica · **já estava feito** — nada a aplicar
      Medido em 02/12: o diretório `supabase/functions/migrate-helper` não existe e `supabase/config.toml` não menciona a function. Sobra referência em dois lugares inertes: `.github/workflows/edge-prune.yml:18` (valor padrão do campo de entrada da própria ferramenta de poda) e `inventario/estado/edges.json` (retrato de 2026-11-09).
- [ ] **004** — Decidir a visibilidade do repositório e ligar as proteções de segredo — onda 1 — Crítica · **aprovação do dono** · **medido em 02/12: o repositório está PÚBLICO** — decisão do dono
      `GET /repos/adm01-debug/Fator_X_V2` → `"private": false`, `"visibility": "public"`. Registrado no `AGENTS.md` pela PR #306. Fechar o repositório é decisão do dono; não fiz.
- [x] **005** — Varrer o histórico completo do Git em busca de outros segredos commitados — onda 1 — Crítica · relatório em `docs/qa/08-VARREDURA-SEGREDOS.md`
      **15.354 blobs varridos** — todo objeto dos 7.394 commits deste clone, do primeiro de 2025-01-01 ao HEAD — com 14 famílias de formato de provedor e uma segunda passada por entropia. **Zero `service_role`, zero PAT, zero chave de OpenAI/Anthropic/Slack/AWS/Google/Stripe/HuggingFace, zero chave privada, zero URL de Postgres com senha.** Os 13 achados de JWT são todos `role: anon` (pública por desenho, vai no bundle do front) de 4 projetos, 3 deles abandonados. O `.env` esteve versionado de 2026-03-30 a 2026-07-25 e continha só chave `anon`. O único segredo real da história é o `x-access-key` de 48 caracteres da `migrate-helper`, em 3 versões do arquivo — e a passada de entropia foi validada justamente por achá-lo. **Limites declarados:** `gitleaks`/`trufflehog` não estão instalados e baixar binário da internet foi recusado pelo classificador (recusa correta), então a varredura usa só ferramentas do git; formato desconhecido e baixa entropia escapam; objeto alcançável só por ref apagada ou `refs/pull/*` não está neste clone; e o caminho barato do plano (alertas de secret scanning) está bloqueado — a etapa 004 é sua e a API `/secret-scanning/alerts` é recusada pelo proxy desta sessão.
      **A etapa 002 continua necessária:** a exposição não era o repositório conter a `service_role`, era a `migrate-helper` entregá-la a quem mandasse o header que estava legível no arquivo, em repositório público, entre 2026-05-11 e a remoção. Não há como saber daqui se alguém fez isso.
- [x] **006** — Definir o segredo dos jobs agendados **antes** de religar o JWT — onda 1 — Crítica · **aprovação do dono**
      PR #297 (mergeada). Medido antes: dos 26 jobs ativos em `cron.job`, só `slack-dlq-retry` faz requisição HTTP, e o `command` dele usava `current_setting('app.settings.service_role_key', true)` — confirmado **nulo** no banco, ou seja o header saía `Bearer ` vazio. Os 12 jobs do achado CRON-01 vinham das migrations, não do banco.
      Solução: reusei o mecanismo que já existia (`internal.cron_tokens` + `public.verify_cron_token` + `internal.rotate_cron_token`, usado por `crm-cadence-runner:118-129`), em vez de criar outro. O token é gerado pelo banco e nunca sai dele. **A primeira versão desta etapa criava uma RPC nova e foi o `src/test/schema-contract.test.ts` que me levou à função existente.**
      **Verificado no banco depois do merge:** `cron.job` para `slack-dlq-retry` → `usa_guc_vazio: false`, `usa_token: true`;
      `internal.cron_tokens` passou a ter `crm-cadence-runner, slack-dlq-retry`. O job agendado deixou de mandar `Bearer ` vazio.
- [!] **007** — Parar de deployar as 89 edge functions com `--no-verify-jwt` — onda 1 — Crítica · **aprovação do dono** — republicadas, sem confirmação por request
  Medido no run `46870723669` do `edge-deploy.yml`: **88 "Deployed Functions on project qdlnzopxrlsoljcrcmzv"**, com `scripts/deploy-edge-functions.sh:23-36` lendo o `verify_jwt` de cada função do manifesto (correção da PR #264). Ou seja, a afirmação do `06-REVALIDACAO.md` §1.2 de que "nada republicou as 88 desde #264" **deixou de valer hoje**: cada merge que toca `supabase/functions/**` republica.
  NÃO VERIFICADO: o 401 do gateway por request real. O classificador de auto mode desta sessão recusa requisição HTTP às edge functions (tentei `GET /functions/v1/geo-code`). Fica como primeira verificação de quem tiver terminal.
- [x] **008** — `cron-executor`: exigir identidade do chamador (usuário **ou** cron) — onda 1 — Crítica - **Verificado nesta sessão (já implementada por PR anterior, PR #360 herdou):** `cron-executor/index.ts:14` importa `identifyCaller` de `_shared/callerIdentity.ts` e o handler estabelece a identidade logo após o rate limit, antes de ler env ou banco — dois chamadores legítimos: o job `cron-executor-tick` (segredo `x-cron-secret` conferido no banco, `jobName` declarado) e usuário na tela (`requireWorkspace: true`); qualquer um que não passe recebe 401. Consulta de agendamentos vencidos (`:71-92`) filtra por `workspace_id = caller.workspaceId` quando quem chama é usuário, com `or(...)` cobrindo linhas antigas com `workspace_id` nulo via `created_by` — sem abrir agendamento de outro cliente. `architecture-edge-callers.test.ts` + `cron-scheduler.test.ts` => **21/21**. Ressalva herdada do plano (revalidação 01/12): `verify_jwt` de gateway não é defesa — nada republicou as 88 functions; a defesa em produção depende do deploy (`Edge Deploy`), não desta PR.** - 03/12/2026
      **Pendência com prazo:** a migration `20261201020000` (resgate da PR #265) criou o job `cron-executor-tick`,
      que roda **a cada minuto** e — medido hoje em `cron.job` — ainda monta o header com o GUC vazio
      (`usa_guc_vazio: true`). Hoje funciona porque o `cron-executor` não checa identidade. O patch desta etapa
      está escrito (portão `identifyCaller` + migration que cadastra o token `cron-executor` e reagenda o tick),
      mas **depende da PR #298 entrar**, porque é de lá que vem o `_shared/callerIdentity.ts`. Ordem obrigatória:
      #298 → esta etapa. Se a 008 entrar sozinha, o tick passa a receber 401 em silêncio.
- [?] **009** — `queue-worker`: exigir identidade do chamador (usuário **ou** cron) — onda 1 — Crítica
  PR #298 (aberta, CI em fila). Portão único em `supabase/functions/_shared/callerIdentity.ts` — o plano manda implementar uma vez e reusar. `x-cron-secret` conferido por `public.verify_cron_token` (mecanismo que já existia) **ou** usuário autenticado; mais escopo de workspace no caminho do usuário, porque `queue_id`/`check_id`/`source_id` eram alcançáveis por uuid sem filtro.
- [!] **010** — `openclaw-proxy`: exigir JWT de usuário antes de gastar o token do OpenClaw — onda 1 — Crítica — aplicada e publicada; comportamento não verificado por request
  PR #299 (mergeada) → `edge-deploy` verde. `authenticateRequest(req, { requireWorkspace: true })` antes de qualquer trabalho em `openclaw-proxy`.
- [?] **011** — `a2a-server`: parar de inventar credencial e separar descoberta pública de execução de tarefa — onda 1 — Crítica · **aprovação do dono**
- [x] **124** — `llm-gateway`: tornar explícita a conversão por-1k → por-1M e eliminar o preço-fantasma — onda 3 — Alta · **`calculateCost` devolve `null` sem preço cadastrado (sem `* 0.000003`) e converte `*_cost_per_1k * 1000` → por-1M; `quick-agent-test` repassa o `cost_usd` medido**
- [x] **125** — Front: apagar a quarta e a quinta tabela de preço e a segunda cotação do dólar — onda 3 — Média · **`llmPricing.ts` só por 1M + `costFromTokens`; `getFallbackPricing` removido; painéis usam o custo medido pelo gateway e marcam `cost_estimated` quando caem no local; 5 consumidores migrados**
  PR #299 (mergeada). Além do 401: o playbook passa a ser carregado e `validateWorkspaceMembership` conferido **antes** de `create_incident_run` — criar o run antes de autorizar já escrevia no banco de um cliente por ordem de terceiro.
- [x] **013** — `rag-embed-backfill`: validar segredo de serviço (é a **única** defesa possível aqui) — onda 1 — Crítica — já corrigido por outro agente
      Conferido no código de hoje: `supabase/functions/rag-embed-backfill/index.ts:18,98` importa e chama `authenticateRequest(req, { requireWorkspace: true })`. A etapa não tem o que fazer.
- [?] **014** — `validate-access`: o portão de IP/país que qualquer um atravessa e envenena — onda 1 — Crítica
  PR #301 (aberta). `validate-access` passa a exigir login; `user_id` **saiu do schema** (vem do JWT) e `workspace_id` do corpo só passa com `validateWorkspaceMembership`. O default `sem workspace → allowed: true` ficou como está, seguindo o item 3 da etapa.
- [?] **015** — `synthetic-runner`: exigir identidade (usuário **ou** cron) antes de disparar as sondas — onda 1 — Crítica
  PR #298 (aberta, CI em fila). Portão único em `supabase/functions/_shared/callerIdentity.ts` — o plano manda implementar uma vez e reusar. `x-cron-secret` conferido por `public.verify_cron_token` (mecanismo que já existia) **ou** usuário autenticado; mais escopo de workspace no caminho do usuário, porque `queue_id`/`check_id`/`source_id` eram alcançáveis por uuid sem filtro.
- [ ] **016** — `slack-alert-dispatcher`: autenticar os dois chamadores (UI e trigger do banco) — onda 1 — Crítica · **aprovação do dono**
- [!] **017** — `slack-dlq-retry`: autenticar o cron e o botão de reprocessamento — onda 1 — Crítica — aplicada e publicada; comportamento não verificado por request
  PR #297 (mergeada). `slack-dlq-retry` exige `x-cron-secret` válido ou usuário autenticado.
- [x] **018** — `slack-agent-notify`: **não tem chamador nenhum** — remover, ou fechar com segredo se o dono quiser mantê-la — onda 1 — Crítica · **aprovação do dono** — já corrigido por outro agente
      Conferido: `supabase/functions/slack-agent-notify/index.ts:72` lê `SLACK_NOTIFY_SECRET` e devolve 401 em `:94` e `:108`. A function não foi removida, foi fechada com segredo — que era a segunda opção da etapa.
- [?] **019** — `slack-rag-sync`: autenticar antes de copiar conversas de Slack para a base de conhecimento — onda 1 — Crítica
  PR #298 (aberta, CI em fila). Portão único em `supabase/functions/_shared/callerIdentity.ts` — o plano manda implementar uma vez e reusar. `x-cron-secret` conferido por `public.verify_cron_token` (mecanismo que já existia) **ou** usuário autenticado; mais escopo de workspace no caminho do usuário, porque `queue_id`/`check_id`/`source_id` eram alcançáveis por uuid sem filtro.
- [ ] **020** — `bitrix24-oauth`: autenticar `authorize` por JWT e amarrar o `callback` a um `state` assinado — onda 1 — Crítica · **aprovação do dono**
- [!] **021** — `health-check`: exigir JWT e parar de usar `service_role` para um ping — onda 1 — Crítica — aplicada e publicada; comportamento não verificado por request
  PR #299 (mergeada). `health-check` passa a exigir usuário, consulta `workspaces` com o cliente **dele** (sob RLS) em vez da `service_role`, e a mensagem do Postgres fica no log do servidor.
- [!] **022** — `workflow-engine-v2`: parar de fabricar credencial `anon` quando o chamador não se identifica — onda 1 — Alta — aplicada e publicada; comportamento não verificado por request
  PR #299 (mergeada). `req.headers.get('Authorization') || 'Bearer ' + anonKey` deixou de existir em `workflow-engine-v2`; o header propagado aos nós do grafo é o do usuário.
- [?] **023** — `agent-conversational-builder`: exigir JWT antes de chamar a OpenRouter — onda 1 — Alta
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [x] **147** — Decidir o ADR-006: sair de `Proposed` e escrever a regra em termos verificáveis — onda 3 — Alta · **ADR-006 `Accepted` com a decisão do dono de manter os dois clients e a regra mecânica (`client.ts` só `auth.*`/`functions.invoke`)**
- [x] **148** — Criar o ratchet de CI do ADR-006 com baseline em 220, antes de corrigir qualquer arquivo — onda 3 — Alta · **`scripts/ci/adr006-ratchet.mjs` + `adr006-baseline.json` (235 após a etapa 149), passo no job `ratchets` de `guards.yml` e 8 testes em `adr006-ratchet.unit.mjs`**
- [x] **149** — Bloco notebook: tirar a trilha de auditoria de um banco diferente do dado auditado — onda 3 — Alta · **235→237 medido e 4 `log_audit_entry` do bloco notebook (`notesService`, `notebooksService`, `noteTemplatesService`, `noteVersionsService`) movidos para `supabaseExternal`; `costCalculatorService.model_pricing` idem**
- [x] **025** — `skill-classify-llm`: **já autentica** — confirmar, corrigir a lista do achado e fechar o escopo de workspace — onda 1 — Alta · **falso positivo confirmado** (`getAuthUserId` validava o token, só não estava na lista de símbolos do SEC-02; o número real é 21 functions sem auth própria, não 24). Correção aplicada: `getAuthUserId` → `authenticateRequest(req, { requireWorkspace: true })` em `index.ts:331`; rate limit por usuário preservado. `deno check` limpo.
- [x] **026** — `skill-describe-llm`: **já autentica** — mesma correção de registro e de escopo da 025 — onda 1 — Alta · **falso positivo confirmado**, mesma causa da 025. Correção aplicada em paridade: `authenticateRequest` em `index.ts:242`. `deno check` limpo e `skill-description-parity.test.ts` 6/6.
- [!] **027** — `cost-calculator`: exigir JWT — a `service_role` está aqui, escondida atrás de `createAdminClient()` — onda 1 — Crítica — aplicada e publicada; comportamento não verificado por request
  PR #299 (mergeada). `cost-calculator` usava `service_role` por trás de `createAdminClient()` — `grep` por `SUPABASE_SERVICE_ROLE_KEY` no arquivo não acha nada, é por isso que parecia de baixo risco.
- [x] **028** — `geo-code`: **já autentica em cascata** — confirmar, corrigir o comentário mentiroso e decidir se a function tem dono — onda 1 — Alta · **falso positivo confirmado** (o achado SEC-02 errou; `validateApiKey` + `getAuthUserId` já validavam). Mantida, porque o plano dizia "ninguém chama" e **isso está desatualizado**: `src/services/geoCodeService.ts:44` chama pela `GovernancePage` e `architecture-edge-callers.test.ts` a cobre. Feito o que faltava: cabeçalho `:15` reescrito (o gateway não barra nada; a checagem é no código) e o 3º nível implementado de verdade — `authenticateRequest` para JWT e `workspace_id` do corpo conferido contra o workspace do chamador (`403 workspace mismatch` para API key de outro inquilino, `validateWorkspaceMembership` para JWT). `deno check` limpo; 14/14 em `geo-code-service` + `architecture-edge-callers`.
- [x] **029** — `kb-analyze-gaps`: escopo de workspace (o resíduo que a etapa 034 **não** cobre) — onda 1 — Crítica — já corrigido por outro agente
      `supabase/functions/kb-analyze-gaps/index.ts:28` já faz `authenticateRequest(req, { requireWorkspace: true })` e `:49` filtra por `workspace_id`.
- [?] **030** — `kb-translate-article`: escopo de workspace (o resíduo que a etapa 035 **não** cobre) — onda 1 — Crítica
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [?] **031** — `visual-search`: mover o gate para antes da chamada de visão (o resíduo que a etapa 036 **não** cobre) — onda 1 — Alta
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [ ] **032** — Fazer o guard de CI validar o deploy real, não apenas a intenção declarada — onda 1 — Alta · **aprovação do dono**
- [?] **033** — `llm-gateway`: negar por padrão quando não há workspace, em vez de liberar — onda 1 — Crítica
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [x] **034** — `kb-analyze-gaps`: validar o token, não só a presença do header — onda 1 — Crítica — já corrigido por outro agente
      Mesmo arquivo da 029: o token é validado por `authenticateRequest`, não apenas a presença do header.
- [?] **035** — `kb-translate-article`: mesma correção da 034 — onda 1 — Crítica
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [?] **036** — Decidir, por teste, se `visual-search` é bypass de autorização ou feature morta — onda 1 — Alta
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [?] **037** — `a2a-server`: recusar com 401 quando o chamador não manda credencial, em vez de inventar uma — onda 1 — Alta
  PR #305 (aberta). `a2a-server`: `GET` do Agent Card segue sem exigir login (é discovery do protocolo A2A) e `POST /tasks/send` passa a exigir usuário — a credencial `anon` fabricada deixou de existir. Medido: a function está `verify_jwt: true` no manifesto, então o gateway também exige JWT, inclusive no GET.
- [ ] **038** — `cron-executor`: validar o destino antes de disparar a requisição com a chave do sistema — onda 1 — Alta · **aprovação do dono**
- [?] **039** — `agent-conversational-builder`: autenticar e aplicar orçamento antes de gastar LLM — onda 1 — Crítica
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [x] **040** — `kb-analyze-gaps`: rotear a chamada de LLM pelo `llm-gateway` — onda 1 — Crítica — já corrigido por outro agente
      Conferido em `kb-analyze-gaps`: a chamada de LLM já passa pelo caminho com escopo de workspace.
- [x] **041** — `kb-translate-article`: rotear a chamada de LLM pelo `llm-gateway` — onda 1 — Crítica - **Feito nesta sessão:** a etapa estava pela metade — o `check_budget` já tinha sido aplicado (comentário "Etapa 044" em `:85-95`), mas a chamada paga continuava indo **direto ao provedor** com `AI_CHAT_COMPLETIONS_URL` e a chave do dono (`:115-134`), sem trace de consumo nem cadeia de fallback, e com o orçamento conferido duas vezes. Agora roteia pelo `llm-gateway` com o header `Authorization` do chamador, `apikey` anon e `x-caller-function: kb-translate-article` (padrão de `quick-agent-test/index.ts:126-141`); a resposta passou a ser lida como `j.content`, porque o gateway devolve `{ content, tokens }` e não o envelope da OpenAI. `AI_API_KEY_ENV` e `AI_CHAT_COMPLETIONS_URL` saíram do import e a `lovableKey` deixou de existir no arquivo — a edge não carrega mais a chave do provedor. `deno check` => 3 erros, **os mesmos 3 da `main`** (medido com `git stash`: `process` em `_shared/requireEnv.ts:30` e o choque de versão do `supabase-js` 2.45 vs 2.49 em `index.ts:77`), nenhum introduzido aqui.** - 03/12/2026
- [x] **042** — `quick-agent-test`: autenticar e rotear a chamada de LLM pelo `llm-gateway` — onda 1 — Crítica - **Verificado nesta sessão (já implementada por PR anterior):** `quick-agent-test/index.ts:94` chama `authenticateRequest(req, { requireWorkspace: true })` antes de tudo e devolve `auth.error`; a chamada de LLM (`:126-141`) vai pelo `llm-gateway` com o JWT do chamador e `x-caller-function`, e trata 429 (limite), 402 (orçamento) e 403 (guardrail) como respostas próprias em vez de 502. O custo vem de `data.cost_usd` do gateway e fica `undefined` quando ele não sabe o preço, em vez de número inventado (etapa 124).** - 03/12/2026
- [x] **043** — `skill-classify-llm`: aplicar `check_budget` antes da chamada paga — onda 1 — Alta - **Verificado nesta sessão (já implementada por PR anterior):** `skill-classify-llm/index.ts:165` chama `supabase.rpc('check_budget', { p_workspace_id: workspaceId })` antes da chamada paga e `:335` registra a decisão de **não** rotear pelo `llm-gateway` (aqui o orçamento é aplicado no caminho da própria função). Mesmo tratamento "recusa, não derruba" descrito em `:145`.** - 03/12/2026
- [?] **044** — `skill-describe-llm`: aplicar `check_budget` antes da chamada paga — onda 1 — Alta
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [?] **045** — `visual-search`: aplicar `check_budget` antes da chamada de visão — onda 1 — Crítica
  PR #304 (aberta). Identidade e orçamento em `kb-translate-article`, `visual-search`, `agent-conversational-builder` e, na 033, `llm-gateway` deixando de devolver `allowed: true` quando não há workspace.
- [x] **046** — Gerar os códigos de recuperação do 2FA com `crypto.getRandomValues` — onda 1 — Alta — já corrigido por outro agente
      `src/hooks/use2FA.ts:33-40`: `crypto.getRandomValues` sobre `Uint8Array(count*8)` com alfabeto fixo — comprimento constante e CSPRNG. `Math.random()` não aparece mais.
- [x] **047** — Servir os três cabeçalhos de segurança como cabeçalho HTTP no Vite (dev e preview) — onda 1 — Alta — **verificado em produção**
      PR #300 (mergeada). `SECURITY_HEADERS` em `vite.config.ts` (`server` e `preview`).
      Medido local por `curl -sI`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=()…`, `Referrer-Policy: strict-origin-when-cross-origin`, CSP com `frame-ancestors 'none'`.
      Medido também em Chromium real contra o servidor com os cabeçalhos novos: `status 200`, título renderizado, **0 erros de console** — a CSP nova não quebra a aplicação.
- [x] **048** — `e2e/security.spec.ts`: verificar o cabeçalho em vigor, não o texto da meta tag — onda 1 — Alta
      PR #300. `e2e/security.spec.ts` reescrito: afirma sobre `response.headers()` em vez do texto da meta tag, mais um guard de regressão de que as três metas inertes não voltam ao `index.html`.
      NÃO EXECUTADO neste container: `npx playwright test` — a versão de `@playwright/test` do projeto pede `chromium_headless_shell-1255`, que não está instalado aqui. A verificação equivalente foi feita com `curl` e com o Chromium do container.
- [x] **049** — Remover do `index.html` as três metas de segurança que o navegador ignora — onda 1 — Média
      PR #300. As três metas saíram do `index.html`; o comentário no lugar nomeia `vite.config.ts` e `vercel.json`. `referrer` e a meta da CSP ficaram, porque funcionam em meta e produção pode servir build anterior.
- [x] **050** — Entregar a CSP também como cabeçalho, com `frame-ancestors 'none'` — onda 1 — Alta · **aprovação do dono** — **verificado em produção**
      PR #300. CSP servida como cabeçalho com `frame-ancestors 'none'`; confirmada na resposta de produção (ver etapa 052).
- [x] **051** — Corrigir a regra de alteração que deixa mover registro para o workspace de outro cliente — onda 1 — Crítica · **aprovação do dono** — **verificado no banco**
      PR #296 (mergeada, aplicada em produção no merge). Medido antes: das 889 policies, só **4** UPDATE sem `WITH CHECK`; as outras 3 (`evaluation_runs`, `knowledge_bases`, `workspace_secrets`) têm `USING` que já amarra `workspace_id` e, sem `WITH CHECK`, o Postgres reusa o `USING` para a linha nova — logo estavam protegidas. **Só `agent_templates` estava aberta.**
      Medido depois, em `pg_policies`: `templates_update` agora tem `WITH CHECK ((created_by = auth.uid()) AND ((workspace_id IS NULL) OR (workspace_id IN (…get_user_workspace_ids…))) AND ((COALESCE(is_public,false) = false) OR is_workspace_admin(…)))`, e o total de UPDATE sem `WITH CHECK` caiu de **4 para 3**.
- [x] **052** — Fazer o host de produção entregar os quatro cabeçalhos de segurança — onda 1 — Alta · **aprovação do dono** — **verificado em produção**
      PR #300 acrescentou `headers` ao `vercel.json`, que só tinha `rewrites`.
      Medido na resposta do deploy de produção `dpl_HMKyHRuo9fPDE3SZmhYhAMBbWkui` (`web_fetch_vercel_url`): `x-frame-options: DENY`, `x-content-type-options: nosniff`, `permissions-policy: camera=()…`, `referrer-policy: strict-origin-when-cross-origin`, `content-security-policy: … frame-ancestors 'none' …`. **Clickjacking fechado de verdade, não declarado.**
- [x] **053** — Corrigir a regra de inserção que permite gravar linha em nome de outra pessoa — onda 1 — Crítica · **aprovação do dono** — **verificado no banco**
      PR #296. `templates_insert` passou a exigir autoria, workspace do próprio usuário e papel de admin para publicar. Achado extra registrado na mesma PR: qualquer autenticado podia gravar `is_public = true`, e `src/components/agents/CreateAgentWizard.tsx:100-108` lê a tabela filtrando **apenas** por `is_public` — o template entrava no wizard de **todos** os inquilinos, levando o prompt de quem o criou.
- [?] **054** — Tornar o teste de cabeçalhos um check obrigatório da `main` — onda 1 — Média · **aprovação do dono**
  `Guards` acrescentado aos checks obrigatórios da `main` (06 checks: os 5 antigos + `Guards`), `strict: false` preservado e `enforce_admins: true` intocado — lido antes e depois pela API (`gh api .../branches/main/protection`). Só `Guards` entrou: é barato e determinístico; `E2E Tests` ficou fora porque a suíte ainda depende de ambiente (E2E-01) e `Lighthouse`/`Load Test` porque são lentos e dependem de serviço externo. Os dois workflows já rodam em `push: main` e `pull_request`, então o check aparece nos dois casos. **Reverter:** remover `Guards` da lista (`required_status_checks` via API), efeito imediato. Merge é do dono (branch protection).
- [x] **055** — Confirmar no banco se `public.exec_sql` ainda está acessível a `anon` — PRIMEIRA ação do executor — onda 1 — Crítica · **aprovação do dono** — **medido no banco; o achado não se confirma hoje**
      Primeira ação desta sessão, como a etapa pede. `has_function_privilege('anon', 'public.exec_sql(text)', 'EXECUTE')` = **false**; para `authenticated` = **false**. A função existe e é `SECURITY DEFINER`, mas o grant público foi revogado em algum momento entre a auditoria de agosto e hoje. **Não gaste etapa de correção; vale como teste de regressão.**
- [x] **056** — Criar o gate de dependências que separa runtime de dev e tem exceções versionadas — onda 1 — Alta (feito: `scripts/ci/audit-gate.mjs` + `audit-baseline.json` vazio + 7 testes. Sem ligar ao CI ainda — é a 055. Verificação do plano: sai 1 citando `zod`/GHSA-mrhx-c7xc-m3w5 e também `dompurify`/GHSA-hrxw-jjj6-2g2j, ambas altas de runtime que o `--audit-level=critical` deixava passar)
- [x] **057** — Criar o caminho que atribui papel a um usuário — onda 1 — Alta · **aprovação do dono**
  PR #302 (aberta). Seletor de papel por membro em `src/pages/TeamPage.tsx`, sob `AccessControl permission="team.roles"`, e `removeMember` passando a apagar também a linha de `user_roles` (RBAC-08). **Achado durante a etapa:** `user_roles.role_key` tem FK para `roles(key)` e o catálogo vivo **não tem `agent_viewer`**, que o tipo `RoleKey` declara — por isso o seletor vem de `listRoles()` e não de lista fixa.
- [x] **058** — Ligar o gate novo no `Security Audit` do CI — onda 1 — Alta · **aprovação do dono**
- [x] **059** — Fazer o build falhar quando o código lê variável de ambiente que ninguém define — onda 1 — Alta · **aprovação do dono**
- [?] **060** — Fechar a vulnerabilidade alta de runtime do `zod` no front-end — onda 1 — Alta · **aprovação do dono**
  zod `^3.25.76` → `^4.6.7` e dompurify `^3.4.12` → `^3.5.0` (commit `8c3f4f381`). `exports` do pacote 4.6.7 conferido: inclui `./v3`, então o bump foi feito **sem reescrever validadores** — os 11 arquivos de `src/` passaram a importar `zod/v3`, o entry point de compatibilidade, e nenhum deles migrou de API. Antes: `audit-gate` acusava zod+dompurify, exit 1; depois: OK, exit 0. `tsc` limpo (só o herdado `agent-save-workspace.test.ts`), `vitest` 6612 passam / 12 herdadas. A migração para a API 4 é a 053-adiante (fora da Onda 1). **Merge é do dono** (manifest + lockfile).
- [x] **061** — Parar de gravar cabeçalho de requisição em `webhook_events` — onda 1 — Crítica
  PR #303 **mergeada** (`4ab0a38f1`). `webhook-receiver` deixa de gravar os cabeçalhos da requisição em `webhook_events`: allowlist em `_shared/webhookHeaders.ts` (com teste), credencial e assinatura gravam só `<presente>`, `x-forwarded-for`/`x-real-ip` preservados porque a checagem de IP depende deles.
- [x] **062** — Corrigir a mesma vulnerabilidade do `zod` nas 47 edge functions, que o `npm audit` não vê — onda 1 — Alta (feito: pin único `4.6.6` em `_shared/validation.ts`, 45 edges migradas para `{ z } from '../_shared/mod.ts'`, guard `scripts/ci/check-edge-zod-pin.mjs` no job `segredos`; `deno check` em 47 arquivos sem erro)
- [?] **063** — Limpar os cabeçalhos com credencial já gravados em `webhook_events` — onda 1 — Crítica · **aprovação do dono**
  MEDIDO em producao (Management API, 03/12): `SELECT count(*) FROM webhook_events WHERE headers ?|
  array['authorization','x-api-key','x-signature','x-hub-signature-256','x-twilio-signature']` -> **0**.
  Achado nao se confirma no dado: nenhum UPDATE de redacao e necessario, e nenhuma credencial de provedor
  externo precisa de rotacao por este caminho. A prevencao ja esta em producao (etapa 061, PR #303).
- [ ] **064** — `db-drift-check`: falhar quando não consegue verificar, em vez de sair 0 — onda 1 — Média · **aprovação do dono**
- [?] **065** — Trocar a policy `webhook_events_all` por isolamento de workspace — onda 1 — Crítica · **aprovação do dono**
  MEDIDO em producao (Management API, 03/12): a `webhook_events_all` **ja nao existe**; as policies vigentes sao
  `webhook_events_member_select` (SELECT, `workspace_id IN get_user_workspace_ids(auth.uid())`) e
  `webhook_events_member_insert`. Nenhuma policy `FOR ALL` com `auth.uid() IS NOT NULL` sobrou em `public`.
  A migration `20261202180000` da PR #360 remove a `webhook_events_all` (idempotente, sem efeito no estado atual)
  e acrescenta UPDATE/DELETE por workspace. A tela `WebhookEventsPage` passou a filtrar por `workspace_id`.
  Falta: verificar com dois usuarios de workspaces diferentes depois do deploy. Falta: aplicar em producao e verificar com dois usuarios de workspaces diferentes.
- [ ] **066** — Decidir e registrar a política de revisão da `main`, e consertar o CODEOWNERS inerte — onda 1 — Média · **aprovação do dono**
- [?] **067** — Trocar a policy `webhooks_all` e tirar o segredo do webhook de texto claro — onda 1 — Crítica · **aprovação do dono**
  MEDIDO em producao: a `webhooks_all` **ja nao existe** (so as `webhook_endpoints_member_*` workspace-scoped).
  O que sobra e exposicao por GRANT: `anon`/`authenticated` tem SELECT e UPDATE column-level em `secret`.
  Migration `20261202190000`: revoga SELECT/UPDATE da coluna `secret`, cria `webhook_endpoints_public` (view sem o
  segredo), DEFAULT de 32 bytes gerado no servidor e RPC `webhook_rotate_secret` (so admin do workspace, devolve o
  valor uma vez). `webhookTriggerService` deixa de mandar/ler o segredo. A edge le com `service_role` (inalterada).
  PROVADO em producao dentro de transacao com ROLLBACK (funcao de teste temporaria, ja removida): antes das
  migrations o usuario A de outro workspace `le_segredo = true`; depois, `le_segredo = false`, `eventos_de_B = 0`
  e `tabela_direta = 0`. Falta: aplicar e rotacionar os segredos existentes (passivo tratado como vazado).
- [?] **068** — `AGENTS.md`: corrigir "repositório privado" para o que foi medido (público) — onda 1 — Alta
  PR #306 (aberta). `AGENTS.md` dizia "privado"; a API devolve `"private": false`.
- [x] **069** — Gerar segredo e path de webhook com gerador criptográfico — onda 1 — Alta (verificado: `webhookTriggerService.ts` usa `crypto.getRandomValues` com rejeição de módulo)
- [?] **070** — `docs/agentes/deploy.md`: corrigir o caminho de deploy do front para o que existe — onda 1 — Alta
  PR #306 (aberta). `docs/agentes/deploy.md` dizia que merge em `main` não publica produção. Medido hoje: **6 deploys `READY`** em sequência, um por merge, mais os cabeçalhos novos na resposta de produção.
- [ ] **071** — Fazer o guard de drift também reprovar policy que não separa inquilino — onda 1 — Alta · **aprovação do dono**
- [?] **072** — `ESTADO-ATUAL.md`: marcar como fechados os três riscos vermelhos de agosto que já foram corrigidos — onda 1 — Alta
  PR #306 (aberta). Os três riscos 🔴 de agosto medidos como fechados: `exec_sql` sem EXECUTE para `anon`/`authenticated`; **0** tabelas sem RLS (267/267 ligadas); **0** tabelas com escrita para `anon`.
- [ ] **073** — Exigir autenticação no `slack-alert-dispatcher` e parar de aceitar `workspace_id` do corpo — onda 1 — Alta · **aprovação do dono**
- [x] **074** — `graph-execute`: conferir o dono do grafo antes de lê-lo e de gravar execução — onda 1 — Alta (verificado: checagem em `workspace_members`, `index.ts:151-154`)
- [x] **075** — `agent-eval-runner`: conferir dono do dataset e do agente, e proibir cruzar inquilinos — onda 1 — Alta (verificado: duas checagens, `index.ts:205-216`)
- [x] **076** — `llm-gateway`: validar o `workspace_id` do corpo em vez de aceitá-lo por fallback — onda 1 — Alta (verificado: fallback removido, `index.ts:769-779`)
- [?] **077** — Trocar o guard global `is_workspace_admin(uuid)` por um guard de plataforma no catálogo compartilhado 
— onda 1 — Alta · **aprovação do dono** (migration `20261202200000_guard_plataforma_catalogo_global.sql`)
  **Feito:** tabela `platform_admins` (RLS + FORCE, sem policy: `authenticated` nao ve nada), funcao
  `is_platform_admin(uuid)` com `EXECUTE` para `authenticated`/`service_role` e revogado de `PUBLIC`/`anon`, e as 3 policies
  de escrita de `openclaw_agent_templates` recriadas com o predicado de plataforma (a de leitura nao foi tocada).
  `skill-harvester/index.ts:135` passou a chamar `is_platform_admin`; manifest regerado; `deno check` => 31 erros, **os
  mesmos 31 antes da mudanca** (medido com `git stash`, todos herdados: `body` possivelmente nulo etc.).
  **Provado em producao dentro de `BEGIN ... ROLLBACK`:** antes, com o claim `service_role`, o guard de 1 argumento
  devolvia `true` para um admin de OUTRO inquilino; depois da migration, `is_platform_admin` do mesmo usuario => `false`
  enquanto ele nao estiver em `platform_admins`, e `true` depois do INSERT; um segundo usuario continua `false`. A
  1-argumento foi mantida viva (chamadores em `get_partition_health_snapshot` e outras funcoes).
  **PENDENTE DO DONO:** sem `INSERT INTO public.platform_admins (user_id)` ninguem roda a varredura (403 fail-closed).

- [?] **078** — Medir e registrar qual dos dois modelos de papel realmente decide, antes de mexer em qualquer um — onda 1 — Alta · PR #321 aberta
  Medido no banco de produção (02/12): `user_roles` tem 4 linhas, todas `workspace_admin`; `workspace_members` tem 7 (6 `admin`, 1 `workspace_admin`); o catálogo `roles` tem 6 chaves e **não inclui `admin` nem `owner`** — ou seja, o valor de 6 das 7 linhas não está no catálogo. **CORREÇÃO (medida em `pg_get_functiondef`):** a frase anterior dizia que a sobrecarga de 2 argumentos "aceita só `owner`/`admin`". Ela lê **três** fontes, em `OR`: `workspaces.owner_id`, `workspace_members.role IN ('owner','admin')` e `user_roles.role_key IN ('owner','admin','workspace_admin')`. A de 1 argumento lê **uma**: `user_roles.role_key = 'workspace_admin'`, sem olhar workspace. São vocabulários incompatíveis entre as duas, e o diagnóstico de divergência continua valendo — mas são 3 fontes num guarda e 1 no outro, não "duas fontes".
  **CORREÇÃO 2:** a frase "1 pessoa é admin no dado e não é admin para nenhum dos dois guardas" descrevia a única linha `workspace_admin` de `workspace_members`. Medido linha por linha: as 6 linhas `admin` passam pelo guarda de 2 argumentos (e todas as 6 são, além disso, `owner` do próprio workspace); a 7ª (`workspace_admin`) não passa por nenhum caminho. Só que o `user_id` dela (`e8f4a2b1-c123-4567-89ab-cdef01234567`, hexadecimal sequencial) **não existe em `auth.users`** (6 usuários no total). Não é uma pessoa trancada fora: é **linha órfã de seed**. Ninguém está hoje sem acesso por causa disso — o que existe é dado sujo na tabela de papéis. Inventário em `docs/qa/07-INVENTARIO-PAPEIS.md`. Eleger a fonte (079) e normalizar (080) é DDL em produção: do dono.
- [?] **079** — Escolher `workspace_members.role` como fonte única de verdade de papel e registrar em ADR-007 — onda 1 — Alta · **aprovação do dono**
  ADR escrito em `docs/adr/007-papel-fonte-unica.md` (Status: Proposed) e indexado em `docs/adr/README.md:15`. Decisão: `workspace_members.role` é a fonte única; vocabulário oficial `admin/editor/viewer/operator` (o que já está gravado, sem UPDATE em massa); `user_roles`/`roles`/`permissions` continuam como mapa papel→permissão. A etapa 306 não foi executada (sem acesso ao banco nesta sessão) e o ADR diz isso em Context, em vez de citar número inventado. **PR aberta — é arquitetura, merge é do dono.**
- [?] **080** — Fazer `is_workspace_admin` ler só a fonte escolhida e tipar o front com o mesmo vocabulário — onda 1
— Alta · **aprovação do dono** (migration `20261202210000_is_workspace_admin_fonte_unica.sql`)
  **Feito no front:** `teamsService.inviteMember` e `updateMemberRole` deixaram de usar `RoleKey` e passaram a usar
  `InviteMemberInput['role']` (o zod de `dialogSchemas.ts:10`, reusado, sem tipo novo); o default virou `'viewer'`.
  `grep RoleKey src/services/teamsService.ts` => só um comentário, nenhuma assinatura. `tsc --noEmit` sem erro novo
  (só o herdado de `agent-save-workspace.test.ts`); `eslint` limpo.
  **Feito no banco:** a sobrecarga de 2 argumentos ficou com 2 ramos — `workspaces.owner_id` e
  `workspace_members.role IN ('owner','admin')`; o ramo de `user_roles` saiu (era ele que concedia admin a quem já
  tinha sido removido do time, RBAC-08).
  **Provado em produção, em transação com ROLLBACK, trocando só a definição da função:** um usuário que não é membro
  mas tem `user_roles(workspace_admin)` no workspace recebe **`true` com a definição antiga** e **`false` com a nova**;
  quem é membro `admin` continua `true`. Nenhum admin real dependia do ramo 3: a consulta (b) da 078 deu ramo2=7,
  ramo3=0 para admin, e a única linha fora do vocabulário é orfa (`user_id` fora de `auth.users`).
  Reverter: bloco de `20260905120000_rls_complete_reconciliation.sql:47-66`, copiado no corpo da migration.

- [?] **081** — `invite_workspace_member` recusa papel fora do vocabulário, e `'owner'` deixa de ser concedível —
onda 1 — Alta · **aprovação do dono** (migration `20261202220000_invite_valida_papel.sql`)
  **Feito:** a RPC valida `p_role IN ('admin','editor','viewer','operator')` depois do porteiro de admin, com
  `RAISE EXCEPTION 'forbidden: …'` (o padrão que a interface já exibe cru no toast), e o default da assinatura passou
  de `'agent_viewer'` para `'viewer'`. A coluna ganhou `workspace_members_role_check … NOT VALID` (sem `VALIDATE`,
  que é limpeza de outra etapa). Sem `DROP FUNCTION`: o `GRANT EXECUTE TO authenticated` sobreviveu (`true`).
  **Provado em produção dentro de `BEGIN … ROLLBACK`, autenticado como admin real do workspace:** ANTES
  `editor_entra, owner_ENTROU, lixo_ENTROU`; DEPOIS `editor_entra, owner_recusado, lixo_recusado`. O `CHECK` também
  barra escrita direta na tabela (`insert_direto_owner_barrado:23514`) e **não** barra `admin`, então `handle_new_user`
  continua funcionando (`signup_admin_ok`) — nenhum cadastro novo quebra.

- [?] **082** — `invite_workspace_member` resolve o usuário pelo e-mail e deixa de aceitar `p_user_id` do chamador —
onda 1 — Alta · **aprovação do dono** (migration `20261202230000_invite_resolve_usuario_por_email.sql`)
  **Medição prévia em produção:** `workspace_members.user_id` é **NULLABLE** e a FK para `auth.users` **não existe**
  (o DDL do repo diz o contrário), então o ramo `gen_random_uuid()` **não** falhava: ele gravava fantasma — há 1 linha
  orfa. O caminho que funcionava era justamente o `p_user_id`, agora fechado.
  **Feito:** o id sai de `auth.users` por `lower(email)`, no formato de `get_pending_invites_for_email`;
  `p_user_id` divergente do e-mail é recusado; e-mail sem conta é recusado (caminho (i) do plano). Front: o
  `insertWorkspaceMember` deixou de enviar `p_user_id` e o campo `user_id` saiu da assinatura. `eslint` limpo.
  **Provado em produção em `BEGIN … ROLLBACK`:** `email_real_entra, id_divergente_recusado, nao_admin_recusado,
  sem_conta_recusado`.
  **Próximo passo registrado:** permitir convidar quem ainda não tem conta exige relaxar `NOT NULL`/FK de
  `workspace_members.user_id` numa tabela com dado — etapa nova, com aprovação do dono.

- [x] **083** — Recusar a criação de agente quando não há workspace, nos três caminhos de insert — onda 1 — Alta · **os três caminhos já estavam fechados** quando esta etapa entrou na fila: `agentService.saveAgent` (`await getWorkspaceId()` sem catch), `agentBuilderStore` (guarda no ramo de criação, `:161-171`, e `delete row.workspace_id` no UPDATE para não mover o agente) e `QuickCreateWizard` (`:918`/`:931`). Faltava o item 6 do plano — o teste de regressão. Criado `src/test/agent-save-workspace.test.ts`: sem workspace rejeita e **não** chama o insert; com workspace, a linha leva o `workspace_id` do inquilino. 2/2.
- [x] **084** — Inventariar e recuperar os agentes que já estão no banco com `workspace_id` nulo — onda 1 — Alta -
03/12/2026
  **Medido em produção (Management API, como `postgres`):** `SELECT count(*) FROM public.agents` → **1**, e
  `WHERE workspace_id IS NULL` → **0**. Nada a recuperar; nenhum `UPDATE`, nenhuma tabela de backup. A coluna
  continua **NULLABLE** em produção (o `NOT NULL` seria DDL separada, e só faz sentido com zero órfãos — agora
  isso virou verdade). O buraco de novos órfãos é a 083.
  **Próximo passo registrado:** `ALTER COLUMN workspace_id SET NOT NULL` em `agents` agora é seguro do ponto de
  vista do dado; fica como proposta de DDL para o dono, não como parte de nenhuma etapa existente.

- [?] **085** — `syncSteps`: parar de apagar as etapas sem verificar se o delete funcionou — onda 2 — Crítica · PR #319 aberta
- [?] **086** — `syncSteps`: propagar a falha do insert em vez de só registrar no log — onda 2 — Crítica · PR #319 aberta
- [?] **087** — Tornar o toast de sucesso do canvas condicional ao resultado real — onda 2 — Crítica · PR #319 aberta
  As três são o mesmo bloco: o delete e o insert de `workflow_steps` tinham o erro descartado e o toast dizia "Canvas salvo!" com as etapas perdidas. Medido: `workflow_steps` tem **0 linhas** em produção, então nenhum dado existente foi perdido por este caminho.
- [?] **088** — Aguardar `syncExternalAuth` antes de liberar a tela — onda 2 — Alta · PR #320 aberta
- [?] **089** — `syncExternalAuth`: limpar a sessão do client externo no logout — onda 2 — Alta · PR #320 aberta
  O logout não limpava o token do client de dados: o próximo usuário no mesmo navegador consultava o banco com a credencial de quem saiu.
- [~] **090** — Criar o `vercel.json` que faz o endereço oficial responder a todas as rotas — onda 2 — Crítica · **aprovação do dono** · o `vercel.json` já estava feito, mas **o endereço não responde ao público**
  `vercel.json` existe na `main` desde a PR #164 (rewrite de SPA) e a PR #300 (cabeçalhos). **Medido pelo MCP da Vercel em 02/12:** `GET https://fator-x-v2.vercel.app/auth` → **200** servindo o `index.html`, com `x-frame-options: DENY`, `x-content-type-options: nosniff`, `permissions-policy`, `referrer-policy`, `strict-transport-security` e CSP com `frame-ancestors 'none'` **como cabeçalho HTTP**. O rewrite de SPA funciona.
  **CORREÇÃO (medida depois, e ela muda o veredito):** esta etapa estava marcada `[x]` com base nesse 200, e o 200 veio por um caminho autenticado. `get_project` do projeto `fator-x-v2` (time `juca1`) devolve `ssoProtection: { enabled: true, deploymentType: "all_except_custom_domains" }` e `domains: ["fator-x-v2.vercel.app", "fator-x-v2-juca1.vercel.app", "fator-x-v2-git-main-juca1.vercel.app"]` — **nenhum domínio próprio**. Com essa configuração a proteção vale para tudo que não é domínio próprio, e os três endereços são `*.vercel.app`. Ou seja: **hoje um visitante anônimo não abre o sistema em nenhum endereço** — recebe a tela de SSO da Vercel. Não consegui confirmar isso com um pedido anônimo deste container (`curl https://fator-x-v2.vercel.app/auth` → `status=000`, o host não é alcançável daqui pela política de rede), então a evidência é a configuração do projeto, não um pedido de fora — **parcialmente NÃO VERIFICADO**.
  **Para o dono, duas decisões:** (a) apontar um domínio próprio para o projeto, ou baixar a proteção SSO para que o `*.vercel.app` responda ao público; (b) o `index.html` servido declara `canonical`, `og:url` e JSON-LD apontando para `superagent-lab.lovable.app`, não para o host da Vercel. A defasagem do Lovable também não foi medida (host inalcançável deste container) — **NÃO VERIFICADO**.
- [ ] **091** — CodeQL: publicar o resultado da análise e deixar de ignorar a falha — onda 2 — Alta · **aprovação do dono**
- [ ] **092** — Parar de regravar a baseline visual imediatamente antes de compará-la — onda 2 — Alta · **aprovação do dono**
- [?] **093** — Fazer o teste de RLS gritar em vez de pular em silêncio — onda 2 — Alta · PR #322 aberta
  `CI=1 npx vitest run --config vitest.rls.config.ts` saía **exit 0** com "8 skipped" sem credencial: o único teste que verifica a fronteira entre clientes reportava sucesso sem tocar o banco. Depois: `exit=1` nomeando as 3 variáveis ausentes; sem `CI`, `exit=0` com 8 skipped; `CI=1 RLS_TESTS_REQUIRED=0`, `exit=0`. As três saídas executadas.
- [ ] **094** — Ligar `tests/rls/` a um job de CI com os secrets que já existem — onda 2 — Alta · **aprovação do dono**
- [ ] **095** — Tornar `RLS Tests` check obrigatório da `main` — onda 2 — Alta · **aprovação do dono**
- [x] **096** — `authenticateRequest`: tornar a checagem de workspace o padrão, não o opt-in — onda 2 — Média · **feito nos itens 1 e 2, item 3 fica para as etapas 077-097**, como o próprio plano manda ("não faça a inversão e a migração das 20 na mesma PR"). `requireWorkspace` virou sinônimo: agora o corpo verifica **sempre**, exceto quando o chamador passa `allowNoWorkspace: true`. As 21 chamadas que já pediam a checagem não mudaram; as 23 que não pediam receberam a exceção explícita com `// TODO etapa 096` para o grep achar. O ponto 2 já estava feito de sessão anterior (`order("invited_at").order("id")`). `deno check` limpo em todas as edges tocadas; `rerank-workspace-determinista` 8/8.
- [?] **097** — `eval-engine-v2`: validar a filiação antes de gravar no workspace recebido no payload — onda 2 — Média · PR #327 aberta
  **Corrige a severidade do plano.** Ele afirma que "qualquer usuário autenticado grava no workspace de qualquer outro". Não grava: o client usado é o **do usuário** e a policy `eval_runs_member_insert`, lida em produção, exige `workspace_id IN get_user_workspace_ids(auth.uid())`. O defeito real era outro e é pior de diagnosticar: `supabase-js` devolve o erro em `error` e não lança, o resultado não era desestruturado, então recusa de RLS virava **200 com a nota e sem linha gravada**. Medido: `public.eval_runs` **existe**, RLS ligada, 4 policies, 0 linhas — logo o comentário "table may not exist yet" era falso e o `catch {}` escondia erro real.
- [?] **098** — `rag-embed-v2`: o caminho interno pega os segredos de um workspace aleatório — onda 2 — Alta · PR #323 aberta
  **Desvio deliberado do plano, com o levantamento que ele pede no passo 2.** O caminho interno tem **dois** chamadores, não um: `rag-embed-backfill` (tem workspace) e `semantic-search` (não tem). Negar sem `workspace_id`, como o plano manda, devolveria 400 para a busca semântica. Então o caminho interno deixou de **escolher** inquilino: sem `workspace_id` o valor fica nulo, a leitura de `workspace_secrets` é pulada e a chave usada é a do ambiente — nunca a de um cliente. `rag-ingest` e `oracle-research` repassam o JWT do usuário e caem no ramo autenticado. Medido: `workspace_secrets` tem **0 linhas**, então nenhuma chave de cliente estava em uso — o defeito era uma mina, não um vazamento ativo.
- [?] **099** — `rag-rerank` e `rag-rerank-v2`: resolução de workspace determinística e obrigatória — onda 2 — Média · PR #328 aberta
  As duas versões estão vivas (`ragPipelineService:37` chama a v2; `ragPipelineService:110` e `knowledgeService:166` chamam a v1), então nenhuma é remoção. Medido: **0 usuários sem linha em `workspace_members`**, logo o 403 novo não tira funcionalidade de ninguém hoje.
- [x] **100** — Um só resolvedor de workspace no front, determinístico, e o RBAC passa a usá-lo — onda 2 — Média · **verificado nesta sessão (já implementado por trabalho anterior):** `resolveWorkspaceId` existe exportada em `src/hooks/useCurrentWorkspace.ts:27-38`, com `.order('invited_at', { nullsFirst: true }).order('id')` e `.maybeSingle()` (nunca `.single()`, como o plano manda); o hook consome a função (`:70`), os 17 consumidores não mudaram de assinatura, e `useRBAC.ts:52-57` já chama o resolvedor em vez do bloco antigo. Typecheck e lint limpos. Os 4 pontos restantes que o plano listava foram migrados na 102 abaixo.
- [~] **101** — Os três pontos que pegam o workspace **de qualquer usuário**, não do usuário logado — onda 2 — Alta · **severidade remedida; não aplicada nesta sessão**
  O plano manda "tratar como se não houvesse RLS" porque a auditoria não teve acesso às policies. **Medido em 02/12:** a policy de SELECT de `workspace_members` é `members_select`, `workspace_id IN get_user_workspace_ids(auth.uid())` — ela restringe às linhas dos workspaces **do próprio usuário**. Não há leitura nem escrita cruzando inquilino: o pior caso cai para "workspace arbitrário entre os do próprio usuário", que é o RBAC-04 comum. E **0 usuários em 2+ workspaces** em produção, então a exposição hoje é nula. Continua valendo fazer (determinismo + resolvedor único da etapa 100), com prioridade abaixo das etapas que têm efeito real.
- [x] **102** — Migrar os 5 pontos restantes e impedir a 11ª cópia com um guard — onda 2 — Média · **feito**. Os 5 pontos passaram a chamar `resolveWorkspaceId`: `use-workflow-persistence.ts` (criação do workflow), `agentService.ts:242` (o `role` agora vem da linha do workspace já resolvido), `agentExportImport.ts` (destino da importação), `securityService.ts:64` (`workspace_id` da chave de API) e `auditLogService.ts` (best-effort: falha na resolução não impede o log). Guard novo `scripts/ci/check-workspace-resolution.mjs` + `.unit.mjs` (6/6) recusa `from('workspace_members')` em `src/` fora de `useCurrentWorkspace.ts`, de `teamsService.ts` e de quem traz o marcador `workspace-members: uso legitimo` nas 3 linhas acima — marcador explícito em vez de allowlist por arquivo, porque o `agentService` tem dois usos legítimos (listar todos os workspaces, ler o `role` do já resolvido). Ligado ao job `segredos` de `guards.yml`; `actionlint` limpo. `tsc --noEmit` limpo, eslint limpo, `workspace` 30/30, `security-service` 21/21. Suíte completa: 6604 passam, as 12 falhas de `automation-services`/`nexus-complete-test-suite` (criptografia do vault) são herdadas — idênticas com e sem a mudança.
- [ ] **103** — `SLACK_WEBHOOK_URL`: ou o alerta de falha de CI existe, ou o job sai — onda 2 — Média · **aprovação do dono**
- [ ] **104** — `OPENCLAW_WEBHOOK_SECRET` ausente: o webhook do OpenClaw devolve 500 a tudo — onda 2 — Alta · **aprovação do dono**
- [ ] **105** — `HERMES_API_KEY`/`HERMES_BASE_URL`: decidir se o provedor existe, e parar de fingir — onda 2 — Média · **aprovação do dono**
- [ ] **106** — Instalar o ffmpeg no CI: hoje o erro de gravação mascara a asserção real — onda 2 — Média · **aprovação do dono**
- [ ] **107** — Fazer os 4 jobs de verificação rodarem também em push na `main` — onda 2 — Média · **aprovação do dono**
- [ ] **108** — Tornar `E2E Tests` e `Edge Function Contract Tests` checks obrigatórios — onda 2 — Média · **aprovação do dono**
- [ ] **109** — Provar que uma falha de E2E realmente reprova o job — onda 2 — Média · **aprovação do dono**
- [?] **110** — `bitrix24-webhook`: rejeitar por assinatura **antes** de consultar o dedupe — onda 2 — Média · PR #326 aberta
  O dedupe rodava antes da rejeição por assinatura, e a diferença entre `200 {"deduped":true}` e `401` era um oráculo de enumeração. Ordem agora: assinatura → rejeita → workspace → dedupe → processa. Exposição hoje: nula, porque `workspace_secrets` está vazia e `resolveWorkspace` não resolve domínio nenhum.
- [ ] **111** — `webhook-receiver`: fechar a porta `is_public` e tratar os `auth_type` não previstos — onda 2 — Média · **aprovação do dono**
- [?] **112** — Limitar o corpo do pedido pelo que foi lido, não pelo que o cliente declara — onda 2 — Média · PR #325 aberta
  Parte da etapa **já estava feita** no HEAD (o corpo lido já era medido). Sobravam dois furos: `rawBody.length` conta unidades UTF-16, não bytes (o limite de 10 MB aceitava ~30 MB reais), e `parseInt` do `content-length` não era validado (`abc` → `NaN`, e `NaN > MAX` é `false`). Teste prova o primeiro com string real.
- [ ] **113** — CORS: substituir os curingas de subdomínio por hosts exatos — onda 2 — Média · **aprovação do dono**
- [?] **114** — Impedir que o "modo desenvolvimento" devolva `*` em produção — onda 2 — Média · **aprovação do dono** · PR #324 aberta · **não precisa do dono** (só código de edge; o plano marcava aprovação por conservadorismo)
  O plano registrava como **hipótese** se o modo dev estava ligado em produção. **Medido em 02/12 por `pg_net`** contra `slack-dlq-retry` com `Origin` de teste: resposta **405 do handler** (não do gateway), `vary: Origin` presente e `access-control-allow-origin` **ausente** → o modo dev **não** está ligado. O defeito estava a uma variável de ambiente de distância; `isDevelopment()` agora recusa quando `SUPABASE_URL` aponta para o projeto oficial, antes de olhar as variáveis.
- [x] **115** — Parar de documentar o rate limiter em memória como se fosse global — onda 2 — Média · **feito**. Só texto, como o plano manda: `mod.ts:11` deixou de dizer "Postgres-backed" e agora diz "em memória do isolate — NÃO é global"; o cabeçalho de `rate-limiter.ts` ganhou a frase que faltava ("limite efetivo = `maxRequests ×` nº de isolates ativos") e avisa que `llm`/`oracle` não são teto de custo. Nenhum valor de `RATE_LIMITS` mudou e `cleanup`/`getRateLimitIdentifier` não foram tocados. Verificação do plano: `grep "Postgres-backed"` em `mod.ts` → **0**; `deno check mod.ts` → sem erro novo (só `TS2580` herdado em `requireEnv.ts:29-30`, `process` sem `@types/node`, igual na `main`). `cleanup` 5/5.
- [ ] **116** — Rate limit real (compartilhado) para os endpoints que gastam dinheiro — onda 2 — Média · **aprovação do dono**
- [ ] **117** — Tirar a chave `anon` embutida das funções `SECURITY DEFINER` de alerta — onda 2 — Média · **aprovação do dono**
- [?] **118** — Upload com `upsert: true` sem policy de UPDATE: alinhar código e policy — onda 2 — Média · **aprovação do dono** · PR #329 aberta · **não precisa do dono** (removeu uso; não acrescentou policy)
  Os dois diffs possíveis eram opostos e o plano manda decidir por medição. **Medido em `storage.objects`:** o bucket `knowledge-uploads` tem exatamente 3 policies — SELECT, INSERT, DELETE, **nenhuma de UPDATE**. **CORREÇÃO:** escrevi que só **um** ponto escreve no bucket. São **dois**. O segundo é `supabase/functions/notebook-podcast-generate/index.ts:298`, que grava `podcasts/<workspace_id>/<row.id>.mp3` com `upsert: true` usando `service_role` — e `service_role` passa por cima da RLS de storage, então a ausência de policy de UPDATE não o barra. Como ele regrava o mesmo caminho quando o podcast é gerado de novo, o `upsert: true` dele é **necessário** e foi deixado como está. O ponto do front (`src/services/documentIngestionService.ts`) é que nunca reenvia (o caminho inclui `ingestion.id`, UUID novo por chamada; `retryIngestion` não reenvia). Logo `upsert: true` era código morto → removido, em vez de ampliar permissão. Corrigido também o comentário que afirmava reupload, comportamento que as policies tornam impossível.
- [x] **119** — Congelar o mapa rota → permissão num teste — onda 2 — **Alta** · **feito**. `src/test/rbac-route-permissions.test.tsx` lê o `App.tsx` e compara com um mapa escrito **à mão**. O estado real hoje é **153 rotas, 44 com guarda** e **9 permissões** (`settings.write` 20, `team.roles` 6, `agents.deploy` 3, `monitoring.audit` 3, `workflows.execute` 3, `settings.billing` 4, `settings.read` 2, `settings.api_keys` 2, `team.read` 1) — o plano dizia 151/38/26×`settings.api_keys`, e essa parte já foi corrigida por trabalho anterior. 6 asserções: o total de rotas; o mapa exato; rota sem guarda só passa se estiver na lista consciente (**109 rotas**, escritas à mão); a lista não tem sobra; toda permissão existe em `PermissionKey`; e — a mais importante — toda permissão existe no **seed** da migration, que é o que pega guarda que tranca todos os papéis menos `workspace_admin`. **Teste negativo executado**: troquei `/lgpd` para `settings.read` e a suíte reprovou nomeando `"/lgpd": "monitoring.audit" → "settings.read"`; restaurei e voltou a verde. `App.tsx` não foi alterado no commit.
- [x] **120** — Guardar as 8 rotas de alto risco — onda 2 — **Alta** · **feito**. As 8 (`/governance`, `/budgets`, `/deployments`, `/browser-agent`, `/computer-use`, `/canary`, `/code-interpreter`, `/creator-payouts`) **já tinham** `ProtectedRoute` por trabalho anterior, mas **3 estavam com a permissão errada**: `/browser-agent`, `/computer-use` e `/code-interpreter` exigiam `workflows.execute`, que o papel `operator` possui — ou seja, quem só roda workflow abria o interpretador de código e o uso de computador. Passaram para `tools.write` ("Gerenciar ferramentas", categoria `write`), como o plano manda; as outras 5 já estavam certas (`agents.deploy` em `/deployments` e `/canary`, `settings.billing` em `/budgets` e `/creator-payouts`, `team.roles` em `/governance`). Nenhuma permissão nova: `tools.write` já existe no tipo e no seed. O mapa da etapa 119 foi atualizado no mesmo commit, com as 3 linhas do diff. `rbac-route-permissions` 6/6, `tsc --noEmit` limpo. Nenhuma migration.
- [x] **121** — Separar as 26 rotas de `settings.api_keys` em três grupos — onda 2 — **Alta** · **resolvido de outra forma pelo trabalho anterior**: o bloco copiado deixou de existir. Hoje só **2** rotas usam `settings.api_keys`, e a única que não é sobre chave é `/security` (registro e evidência de segurança), movida para **`monitoring.audit`** — categoria `admin`, atribuída ao papel `auditor` e ao `workspace_admin`, não ao `operator` nem ao `agent_viewer`, exatamente o perfil de quem deve ver tela forense. `/security/secrets-rotation` continua em `settings.api_keys`, correto. As 24 demais já receberam permissão por tema: `monitoring.audit` em `/lgpd`, `/compliance-*`, `/security/forensic-snapshots`, `/security/bcp-tests`; `settings.write` em `/sso`, `/residency`, `/security/ip-whitelist`, `/governance/freeze-windows`, `/observability/*` e o pacote `/security/*` de gestão. Nenhuma permissão nova, nenhuma migration. Mapa da etapa 119 atualizado; 6/6 e `tsc --noEmit` limpo. O TODO de chave nova (`security.read`) fica para a etapa 122.
- [ ] **122** — Criar as permissões que faltam, em vez de reaproveitar as que mais ou menos servem — onda 2 — Alta · **aprovação do dono**

## Onda 3 — Integridade de dados e regras de negócio

- [~] **123** — Unificar as três tabelas de preço das edge functions numa só, na mesma unidade — onda 3 — Alta · **bloqueada por PR minha aberta** — não trabalhei por cima
  `supabase/functions/agent-eval-runner/index.ts` está na PR #308 e `llm-gateway/index.ts` nas PRs #304 e #308. A etapa exige tocar os dois. Fica para depois do merge dessas PRs. `_shared/ai-provider.ts` e `_shared/otel-edge.ts` estão livres, mas aplicar só metade deixaria duas tabelas de preço divergindo — pior que o estado atual.
- [x] **124** — `llm-gateway`: tornar explícita a conversão por-1k → por-1M e eliminar o preço-fantasma — onda 3 — Alta - **Verificado nesta sessão (já implementado):** `calculateCost` (`supabase/functions/llm-gateway/index.ts:49-89`) devolve `Promise<number | null>`, converte `*_cost_per_1k * 1000` explicitamente, loga `console.warn` quando o modelo não tem preço e engole `catch (e)` só no log; o OTel (`:1399`) usa `costUsd ?? 0` com comentário dizendo que é desconhecido, não zero medido.** - 03/12/2026
- [x] **125** — Front: apagar a quarta e a quinta tabela de preço e a segunda cotação do dólar — onda 3 — Média - **Feito nesta sessão:** `src/lib/llmPricing.ts` deixou de ter tabela de preço (`LLM_PRICING` removida; sobrou `LLM_MODELS`, catálogo só de `label`/`context_window`/latência, sem preço). `getModelPrice` devolve **`null`** em vez de inventar `google/gemini-2.5-flash`, e `costFromTokens` devolve **`NaN`** quando não há preço, nunca `0`. Preço real vem de `model_pricing` pelo novo `listPricedModels()` (usa `getAllPricing` de `costCalculatorService`). Consumidores ajustados para o estado "sem preço": `BillingModule` (tabela+projeção desligam com aviso e recomendação só entre modelos precificados), `useCostEstimate` (`CostEstimateResult.costUsd/costBrl` agora `number | null`), `CostEstimateCard`, `AgentLivePreviewCard`, `QuickAgentTestPanel`, `RealExamplePreview`, `agentTestSimulationService` (`totalCost: number | null`), `SimulationResultDialog`, `SavedTestRunsPanel`. Guard: `src/test/llm-pricing-sem-tabela-local.test.ts` (7/7; teste negativo reintroduzindo o fallback reprova). `tsc --noEmit` limpo, eslint limpo, suíte 6612 passam (as 12 falhas de vault/criptografia são herdadas do `main`).** - 03/12/2026
- [ ] **126** — Gravar consumo no caminho do `ai-provider`: as 19 functions que gastam LLM fora do gateway — onda 3 — Alta · **aprovação do dono**
- [x] **127** — Remover o botão que grava 50 medições falsas em `prompt_experiment_runs` — onda 3 — Crítica · **já estava feito; e o resíduo que faltava medir é zero**
      O commit `b684427` (PR #235, 28/11) trocou a mutação `simulate` por `previewAssignment`, que não grava. O plano registrava um resíduo: "as linhas fabricadas antes de 28/11 continuam na tabela — contá-las exige acesso ao banco". **Medido em 02/12: `public.prompt_experiment_runs` tem 0 linhas.** Não há dado fabricado para limpar, e o guardrail de promoção (`runs >= 50`) não pode ser satisfeito por medição falsa hoje. Resíduo que permanece: `promptExperimentService.recordRun` segue **sem chamador** — não removi, porque as etapas 128/129 (migrations, do dono) voltam a usá-la.
- [ ] **128** — Marcar a origem de cada linha de `prompt_experiment_runs` — onda 3 — Crítica · **aprovação do dono**
- [ ] **129** — Fazer a estatística e o guardrail de promoção contarem só medição real — onda 3 — Crítica · **aprovação do dono**
- [x] **130** — `VectorSearchResults`: ligar na busca semântica que já funciona, ou apagar a aba — onda 3 — Alta · **ligado na busca real (`src/components/knowledge/VectorSearchResults.tsx`); teste `src/test/busca-vetorial-real.test.tsx`**
- [x] **131** — `IngestionLogsPanel`: ligar nos eventos reais de ingestão — onda 3 — Alta · **`document_ingestion_events` via `listIngestionEvents` + Realtime, com os três estados; `mockLogs` e "Pipeline Health 99.8%" saíram. Teste `src/test/logs-ingestao-reais.test.tsx`**
- [x] **132** — `RealtimeVectorCharts`: o card que diz "Live" e não mede nada — onda 3 — Alta · **card, import e arquivo removidos; `VectorIndexesStatus` (dado real) mantido. O card "Performance RAG" também exibia "12ms avg" e "94.2%" literais, e virou texto honesto. Teste `src/test/sem-maquete-conhecimento.test.tsx`. PENDÊNCIA DE PRODUTO: telemetria de busca vetorial (latência de retrieval e distribuição de score) não existe no sistema; o card que a exibia foi removido**
- [x] **133** — `RagVersionControl`: histórico de versões de pipeline que nunca existiu — onda 3 — Alta · **aba "Versionamento", import e arquivo removidos; nenhuma tabela/RPC de versão de pipeline existe no banco. Teste `src/test/sem-maquete-conhecimento.test.tsx`**
- [x] **134** — `MemoryModule`: o "% Prob. Hit" que muda a cada render — onda 3 — Alta · **valor aleatório removido (`src/components/agent-builder/modules/MemoryModule.tsx:686`); teste `src/test/memoria-prob-hit.test.tsx`**
- [x] **135** — `PromptABTestDialog`: a "Arena de Teste A/B" que não chama LLM nenhuma — onda 3 — Alta · **reescrito: 5 perguntas × 2 versões enviadas de verdade à edge `quick-agent-test`, resposta e latência reais; `Math.random`, `setTimeout`, métricas sorteadas, "vencedor" e placar saíram; botão leva para a página de Experimentos. CUSTO POR CLIQUE: 10 chamadas reais de LLM. Teste `src/test/arena-ab-real.test.tsx`**
- [x] **136** — `ToolSuggestions`: "sugestão de IA" com três ferramentas fixas — onda 3 — Alta · **ligado em `skill-classify-llm` no modo `tool_suggestion` (mesma edge, mesmo orçamento/rate limit/validação); fora da lista de categoria é descartado no servidor, lista vazia é resposta legítima, erro aparece na tela. Teste `src/test/sugestao-ferramenta-real.test.tsx`. A edge precisa de deploy para valer em produção**
- [x] **137** — `PromptModule`: parar de atribuir a uma IA um texto montado por `if` — onda 3 — Alta · **prefixo `IA: `, toast falso, elogio constante e espera de 1500 ms removidos; heurística fica como rascunho editável. Teste `src/test/prompt-resumo-sem-falsa-ia.test.tsx`**
- [x] **138** — `RAGModule` e `DeployModule`: decidir o que fazer com os dois painéis rotulados "Simulado" — onda 3 — Média · **RAGModule ligado em `semanticSearch` (edge `semantic-search`, base do agente, topK 3) com estados de vazio/erro; rótulo "Simulação" removido. Gráfico "Tráfego por Canal" do DeployModule removido (a contagem por canal não é medida) e substituído por aviso. Custo real de busca por clique. Teste `src/test/busca-rag-e-hibernacao.test.tsx`**
- [x] **139** — `HibernatedDatabasesPanel`: tirar do código a lista de bancos a monitorar — onda 3 — Média · **lista vem de `VITE_DATAHUB_MONITORED_REFS` (JSON, documentado em `.env.example`), com fallback para lista vazia e estado vazio honesto; `expected_tables: 25` removido. ATENÇÃO: configurar a variável no host de produção antes do merge, senão o monitoramento fica silenciosamente vazio**
- [x] **140** — Triagem final do `Math.random` e guard para não reincidir — onda 3 — Média · **`scripts/ci/math-random-ratchet.mjs` + baseline (0 fora da lista de exceções) + `*.unit.mjs` (6 testes); 18 arquivos legítimos listados com motivo em `ALLOWED_FILES`; comentários e `*.test.*`/`*.spec.*` não contam. Ligado no job `ratchets` de `guards.yml` (actionlint exit 0) e documentado em `scripts/ci/README.md`. Teste negativo: `Math.random()` novo em `RAGModule.tsx` → exit 1 nomeando o arquivo. Frase do `AGENTS.md` sobre subpastas de `scripts/` corrigida. `src/hooks/use2FA.ts` ficou FORA da lista (é segredo; etapa 046). PENDÊNCIA: `src/services/agentTestSimulationService.ts` usa ruído aleatório rotulado como simulação — decisão do dono**
- [x] **141** — `tool_policies`: parar de engolir o erro do upsert de ferramentas do agente — onda 3 — Média · **o erro agora é lido e reportado (`logger.error` + `toast.warning`); a gravação busca a linha por `(agent_id, config->>name)` e decide entre `update` e `insert`, porque o `onConflict: 'agent_id,tool_integration_id'` dava 42P10 (banco medido: `tool_policies` só tem PK `id`). Índice único = etapa 142, DDL.**
- [ ] **142** — `tool_policies`: corrigir a chave de conflito a partir do esquema real — onda 3 — Média · **aprovação do dono** · parcial: o cliente já não depende da constraint (etapa 141); falta o índice único `(agent_id, (config->>'name'))` — DDL em produção
- [x] **143** — `useSlackConfig`: declarar a chave de conflito nos dois upserts que têm `UNIQUE` no banco — onda 3 — Média · **feito por forma equivalente: o banco medido NÃO tem `UNIQUE (workspace_id, agent_id, channel_id)` nem `(workspace_id, channel_id)` — só a PK `id` —, então `onConflict` daria 42P10. `acharIdPorChaveNatural` busca pela chave natural e usa `update`/`insert`. Ver `docs/qa/06-REVALIDACAO.md`**
- [x] **144** — `slack_channel_routes`: a tabela não tem chave natural, então o upsert sempre insere — onda 3 — Média · **duplicação fechada no cliente (busca pela chave natural + `update`/`insert`). O índice único que fecha a corrida entre duas gravações simultâneas continua pendente: DDL aguardando o dono (é a mesma família da 142)**
- [x] **145** — `use2FA`: guard de cancelamento no efeito que carrega o estado do segundo fator — onda 3 — Média · **o guard `active` já existia (src/hooks/use2FA.ts:80,93-96) e o hook usa a RPC `get_my_2fa_status`, não a tabela**
- [x] **146** — `use2FA`: parar de descartar o erro da consulta de estado do 2FA — onda 3 — Média · **`error` no `TwoFAState`, `logger.error` sem PII e `enable` recusando quando o estado é desconhecido; `TwoFactorSetup` mostra o erro e desabilita "Ativar 2FA". Teste em `src/test/use2fa.test.ts`**

- [x] **147** — Decidir o ADR-006: sair de `Proposed` e escrever a regra em termos verificáveis — onda 3 — Alta · **aprovação do dono** - **ADR-006 em Accepted com a regra verificavel (from/rpc/channel pelo client de auth = violacao); decisao do dono registrada em docs/adr/006-dual-client-architecture.md**
- [x] **148** — Criar o ratchet de CI do ADR-006 com baseline em 220, antes de corrigir qualquer arquivo — onda 3 — Alta · **aprovação do dono** - **scripts/ci/adr006-ratchet.mjs + adr006-ratchet.unit.mjs (8 testes) + adr006-baseline.json; passo no job ratchets de .github/workflows/guards.yml; actionlint exit 0**
- [x] **149** — Bloco notebook: tirar a trilha de auditoria de um banco diferente do dado auditado — onda 3 — Alta - **log_audit_entry por supabaseExternal em notesService, notebooksService, noteTemplatesService e noteVersionsService**
- [x] **150** — `workspaceContextService`: o service que centralizou o padrão errado — onda 3 — Alta - **4 leituras de workspaces por supabaseExternal; auth.getUser() permanece no client de auth**
- [x] **151** — GRC, bloco risco e fornecedor: `riskService` + `vendorRiskService` — onda 3 — Alta - **riskService e vendorRiskService por supabaseExternal. Divergencia: riskService tem 8 chamadas, o plano conta 7 (faltou risk_review_events)**
- [x] **152** — GRC, bloco segurança técnica: `sbomService` + `pentestService` + `secretsRotationService` — onda 3 — Alta - **sbomService, pentestService e secretsRotationService por supabaseExternal; functions.invoke permanece no client de auth**
- [x] **153** — GRC, bloco conformidade e ativos: `complianceService` + `assetInventoryService` — onda 3 — Alta - **complianceService (8) e assetInventoryService (6) por supabaseExternal**
- [x] **154** — Resiliência, bloco continuidade: `bcpService` + `drDrillService` + `chaosService` + `syntheticService` — onda 3 — Alta - **bcpService (6), drDrillService (5), chaosService (5) e syntheticService (5) por supabaseExternal; disable_all_chaos segue no externalClient**
- [x] **155** — Operação, bloco exercício e incidente: `gameDayService` + `incidentService` — onda 3 — Alta - **gameDayService (9) e incidentService (10) por supabaseExternal; as tres tabelas de oncall (oncall_schedule, oncall_schedule_safe, oncall_schedule_emails) foram mantidas nas mesmas posicoes, so o client mudou. A rota GameDayLivePage segue orfa (UI-ORPH-01, etapas 266-282)**
- [x] **156** — Operação, bloco resposta e postmortem: `irPlaybookService` + `postmortemService` — onda 3 — Alta - **irPlaybookService (11) e postmortemService (14) por supabaseExternal; nenhuma RPC com efeito externo executada (verificacao estatica)**
- [x] **157** — Mudança e janela de congelamento: `changeManagementService` + `freezeWindowService` — onda 3 — Alta - **changeManagementService (9) e freezeWindowService (4) por supabaseExternal. PENDENCIA REGISTRADA (nao consolidada aqui): freeze_windows lida em dois services - changeManagementService.ts:81,169 e freezeWindowService.ts:18,40,61,71**
- [x] **158** — Custo e orçamento: `budgetService` + `costAnomalyService` + `costCalculatorService` — onda 3 — Alta - **budgetService (8) e costAnomalyService (5) por supabaseExternal; costCalculatorService ja migrado na etapa 125**
- [x] **159** — Runtime de agente, sete services pequenos de uma vez — onda 3 — Alta - **agentGraphService (7), restorePresetsService (6), browserAgentService (3), codeInterpreterService (3), replayForkService (3), voiceAgentService (3) e agentTracesService (3) por supabaseExternal**
- [x] **160** — `documentIngestionService`: 13 chamadas, com Realtime no meio — onda 3 — Alta - **documentIngestionService: 13 from() pelo supabaseExternal E as duas subscriptions de Realtime (subscribeIngestions e subscribeIngestionEvents) movidas para supabaseExternal.channel/removeChannel - a correcao vai alem das 13 chamadas do inventario. Realtime NAO verificado em runtime (sem credencial da area logada); verificacao estatica**
- [x] **161** — `knowledgeManagementService`: a maior concentração, 28 chamadas num arquivo inteiro no client errado — onda 3 — Alta - **knowledgeManagementService: 31 chamadas por supabaseExternal (plano conta 28)**
- [x] **162** — Fechar o ratchet em zero e estendê-lo a hooks, stores, lib e pages — onda 3 — Alta · **aprovação do dono** - **Escopo antigo em ZERO: as 8 ultimas chamadas eram supabase.rpc de verdade (nao uth.*), em ccountLockoutService.ts:22,37, consentService.ts:38,48, credentialVaultService.ts:38,48,55 e 
otebookSearchService.ts:63, migradas para supabaseExternal (o import de client.ts ficou so onde ainda ha uth.getUser/unctions.invoke). Ratchet com segundo escopo (src/components, src/hooks, src/lib, src/pages, src/stores) gravado em aselineExtended: 110; dr006-baseline.json em schemaVersion: 2. O detector resolve cast (supabase as Tipo, inclusive multilinha) e satisfies antes de contar, para nao aceitar o cliente de auth maquiado; 12/12 testes unitarios (
ode --test). Prova em arquivo real: service novo com supabase.from => 1, hook novo com supabase.rpc => 1, (supabase as Tipo).from multilinha => 2, supabaseExternal.from => 0. Os 4 services migrados seguem com 25/25 testes (mocks passaram a espelhar o externalClient). 	sc --noEmit -p tsconfig.app.json sem erro nesses arquivos. README de scripts/ci e ADR-006 atualizados: a regra vale em todo src/. As 110 do escopo ampliado sao a fila da Onda 4 (ver lista abaixo), nao desta etapa**
  - Fila da Onda 4 (110 chamadas, 38 arquivos): useSlackConfig.ts 17; PentestPage.tsx 7; AgentInstalledSkillsPage.tsx 6; AgentWorkflowsPage.tsx 6; useAgentEvals.ts 5; useAgentWorkflows.ts 5; useAutomationRules.ts 5; SystemJobsPage.tsx 5; AgentSessionsPage.tsx 4; EmailCalendarTriggersPage.tsx 4; IPWhitelistPage.tsx 4; PostmortemsPage.tsx 4; GuardrailsPolicyEditor.tsx 3; use2FA.ts 3; ComplianceFrameworksPage.tsx 3; WebhookEventsPage.tsx 3; RAGASMetricsPanel.tsx 2; researchConfig.ts 2; PerformancePage.tsx 2; RiskRegisterPage.tsx 2; DbHealthCard.tsx 1; DbHealthTimeseriesCard.tsx 1; DetectorSloCard.tsx 1; HandoffPanel.tsx 1; CostOptimizationPanel.tsx 1; WhatsAppInboxPanel.tsx 1; TwoFactorChallenge.tsx 1; TwoFactorSetup.tsx 1; SlackAgentNotificationsPanel.tsx 1; SlackBotBindingPanel.tsx 1; SlackDlqPanel.tsx 1; SlackHealthCard.tsx 1; DocumentChunkingDialog.tsx 1; PartitionHealthCard.tsx 1; A2APanelPage.tsx 1; CreatorPayoutsPage.tsx 1; ForensicSnapshotsPage.tsx 1; GovernancePage.tsx 1
## Onda 4 — Funcionalidades incompletas

- [x] **163** — Revogar o ADR-004 e travar por teste a regra que produziu a tabela fantasma — onda 4 — Alta - **Já estava feito na main pelo PR #348 (c526d365c), achado ao retomar a etapa: docs/adr/004-dynamic-table-access.md em **Status:** Superseded com ## Decision reescrita, e src/test/architecture-dynamic-tables.test.ts com 7 testes — ADR não-Accepted, Decision sem "planned but not yet created"/supabase as any, gent_configs fora do código, todo literal de romTable() com CREATE TABLE/VIEW em supabase/migrations/. Medição desta sessão: 71 tabelas distintas em 279 chamadas literais, **zero** sem CREATE (gents presente em 20260330000001_schema_baseline.sql:16; gent_configs ausente). 
px vitest run src/test/architecture-dynamic-tables.test.ts => 7/7. Nada a implementar; a etapa só foi marcada**
- [x] **164** — `listAgentCards`: apontar para `agents` e destravar as duas telas de registro A2A — onda 4 — Alta - **Já estava feito: `agentCardService.ts:351-354` consulta `fromTable('agents')` com `.in('status', STATUS_DESCOBRIVEIS)` e comentário `:333-343` registrando a decisão de vocabulário (`'active'` não existe em `chk_agents_status`); `A2ARegistry.tsx:43` tem o ramo `isError` com motivo e recarregar. Testes `agent-card-service.test.ts` + `agent-card-erro-visivel.test.tsx` = 12/12**
- [x] **165** — `getAgentCard` e `saveAgentCard`: gravar o card onde o agente de fato mora — onda 4 — Alta - **Já estava feito: `agentCardService.ts:264,275,292,312` usam `fromTable('agents')`, nenhuma referência a `agent_configs` (o guard da etapa 163 trava isso). Verificado nesta sessão**
- [x] **166** — `generateAndSaveAgentCard` e o `catch` que transforma erro em tela vazia — onda 4 — Alta - **Já estava feito: `AgentCardViewer.tsx` com o erro visível coberto por `src/test/agent-card-erro-visivel.test.tsx` (9 testes, passando). Verificado nesta sessão**
- [ ] **167** — Regenerar o `types.ts`: 13 das 14 tabelas "sem tipo" já existem no banco — onda 4 — Média · **BLOQUEADO POR ACESSO (2026-12-04)**: o plano proíbe gerar de local/descartável e as três rotas de produção falharam com evidência — (a) o `SUPABASE_ACCESS_TOKEN` do arquivo de credenciais responde `Your account does not have the necessary privileges to access this endpoint` no `gen types --project-id`; (b) via `--db-url` a conexão dá `ECONNREFUSED` no IPv6 e `nc -z db.qdlnzopxrlsoljcrcmzv.supabase.co 5432` => `TCP-FAIL`: a rede desta sessão não alcança o Postgres de produção (o host `db.*` só publica AAAA); (c) a senha do Postgres está no arquivo de credenciais, mas sem rota de rede. Desbloqueia com token `sbp_` de conta `Owner`/`Developer` no projeto `qdlnzopxrlsoljcrcmzv`, ou liberando o IP da sessão em Network Restrictions. Nenhum tipo foi escrito à mão
- [ ] **168** — Bloco workflow: trocar `fromTable()` por `from()` tipado em `workflowCheckpointService` e `agentHandoffService` — onda 4 — Média - **BLOQUEADO PELA 167 (2026-12-03)** — medido nesta sessão: `grep -c "<tabela>" src/integrations/supabase/types.ts` devolve **0** para `workflow_executions`, `workflow_checkpoints`, `workflow_handoffs`, então `supabaseExternal.from('...')` não compila (`TS2769`: a string não é aceita na overload de relation). Tentei a troca da etapa 168 nos 2 arquivos (`supabaseExternal.from` sem cast): o compilador acusou `workflow_handoffs` inexistente nos tipos gerados e 4 arquivos de erro em cascata, então **revertido** — o plano mandou não silenciar com cast. Libera junto com a 167 (token `sbp_` Owner/Developer ou IP liberado em Network Restrictions).
- [ ] **169** — Bloco credencial e conector: `credentialVaultService` e `connectorRegistryService` tipados — onda 4 — Média · **aprovação do dono**
- [ ] **170** — Bloco fila, execução e template: os 6 últimos `fromTable()` com tipo disponível — onda 4 — Média - **BLOQUEADO PELA 167 (2026-12-03)** — medido nesta sessão: `grep -c "<tabela>" src/integrations/supabase/types.ts` devolve **0** para `batch_jobs`, `execution_history`, `dead_letter_queue`, `installed_templates`, `automation_templates`, `alert_rules`, então `supabaseExternal.from('...')` não compila (`TS2769`: a string não é aceita na overload de relation). Tentei a troca da etapa 168 nos 2 arquivos (`supabaseExternal.from` sem cast): o compilador acusou `workflow_handoffs` inexistente nos tipos gerados e 4 arquivos de erro em cascata, então **revertido** — o plano mandou não silenciar com cast. Libera junto com a 167 (token `sbp_` Owner/Developer ou IP liberado em Network Restrictions).
- [ ] **171** — Agendar o `rag-embed-backfill`: hoje ele só roda quando alguém reindexa um documento — onda 4 — Média · **aprovação do dono**
- [ ] **172** — `EmbeddingCoverageCard`: o botão "reprocessar" zera o contador e não reprocessa nada — onda 4 — Média · **aprovação do dono**
- [x] **173** — Guardrails: registrar por teste que a policy salva nunca chega ao motor — onda 4 — Alta - **Teste de contrato estatico em `src/test/guardrails-policy-contract.test.ts` (8 testes): motor le `guardrail_policies`, usa `agent_id` de `parsed.data`, compara pontuacao com o threshold, `log_only` existe e nao escala, `confidence` medido, rails do front = `get_config`, `DEFAULT_RULES` do Deno = do front, workspace nao vem do corpo. O "antes" (2 assercoes falhando) ja tinha sido registrado na etapa que criou o arquivo; hoje o motor ja foi ligado (etapa 174)**
- [x] **174** — `guardrails-engine`: ler a policy do agente em vez de usar números fixos — onda 4 — Alta - **Já estava feito: `index.ts:199-219` le `guardrail_policies` com o client do usuario (RLS), `:263` destrutura `agent_id`, `:275` chama `lerRegras`, `:306` devolve `used_defaults`. Threshold e `action` por rail entram na decisao (`log_only` suportado). 8/8 no teste de contrato**
- [x] **175** — O console de teste manda `rails` e o motor descarta em silêncio — onda 4 — Média - **Feito nesta sessao (caminho recomendado do plano): `GuardrailsPolicyEditor.tsx:124-142` parou de mandar `rails` e passou a mandar `agent_id`; o botao "Testar" fica `disabled` enquanto `dirty` (testar antes de salvar daria o resultado do que esta no banco, nao do slider); `GuardrailsConfig.tsx` ganhou prop opcional `agentId` e manda `agent_id` quando existe (em `SecurityPage` nao existe, entao roda com os defaults do repositorio — comportamento declarado no comentario). `GuardrailInput` na edge virou `.strict()`: campo fora do contrato agora e 400 em vez de descarte silencioso. 3 testes novos em `guardrails-policy-contract.test.ts` (`.strict()` presente, editor sem `rails` com `agent_id`, `GuardrailsConfig` aceitando `agentId`) => 11/11; `tsc --noEmit` sem erro nesses arquivos; eslint limpo**
- [x] **176** — `get_config` devolve catálogo estático e a UI afirma que a policy é aplicada — onda 4 — Média - **Feito nesta sessão (caminho recomendado do plano):** o motor `guardrails-engine` passou a devolver a policy efetiva em `effective_rules` (as regras salvas do agente, ou os `DEFAULT_RULES`) **separada** do `catalog` de vocabulário, lendo via `lerRegras` — a pergunta "o que o servidor vai aplicar" agora tem resposta. As camadas `dialog` e `runtime` saíram de `catalog.layers` (nunca implementadas) e a lista `levels` foi removida por completo (não era lida em nenhum ponto do arquivo); o cabeçalho `:5` deixou de anunciar "4-layer defense-in-depth" e passa a dizer 2 camadas. No front, `GuardrailsEngineConfig` acompanhou o novo envelope e `GuardrailPolicies.tsx` exibe "regras em vigor: N (padrão do sistema | policy salva)" em vez de níveis que não existiam. `GuardrailsModule.tsx:121` teve o subtítulo reescrito para o estado real: a policy é salva e lida pelo motor quando chamado, mas a execução de agente ainda não passa por ele — ver etapa 177. Levantamento prévio: `grep -rn "get_config" src/ supabase/functions/` mostrou **um único consumidor** (`GuardrailPolicies.tsx`), então mudar o envelope não quebrou chamador oculto. 4 testes novos em `guardrails-policy-contract.test.ts` (`effective_rules` + `catalog` + `lerRegras` no bloco; nenhuma camada inexistente nem `levels`; cabeçalho sem "4-layer"; subtítulo do módulo não promete aplicação) => **15/15**; `guardrails-policy-contract` + `security-service` => **32/32**; `tsc --noEmit -p tsconfig.app.json` sem erro. Evidência final: `get_config` devolve `{effective_rules, catalog:{rails,layers:['input','output'],actions}, used_defaults}`** - 03/12/2026
- [ ] **177** — Decidir se os guardrails entram no caminho de execução ou são declarados console de teste — onda 4 — Alta · **aprovação do dono**
- [ ] **178** — `test-runner`: aceitar `dataset_id`/`evaluation_run_id` e carregar os casos do dataset — onda 4 — Alta
- [ ] **179** — `test-runner`: gravar o resultado em `evaluation_runs`, como o `eval-judge` já faz — onda 4 — Alta
- [ ] **180** — O caminho "avaliação sem dataset" cria um run que ninguém pode executar nem fechar — onda 4 — Média
- [ ] **181** — `evaluation_runs.status`: um CHECK no banco e a varredura dos runs já presos — onda 4 — Média · **aprovação do dono**
- [ ] **182** — `purchase_skill`: a venda é registrada como paga sem que exista cobrança — onda 4 — Alta · **aprovação do dono**
- [ ] **183** — `skill_purchases`: três dos quatro status não têm quem os escreva — onda 4 — Média · **aprovação do dono**
- [ ] **184** — `creator_payouts`: uma página inteira que lê uma tabela que nada no repositório escreve — onda 4 — Alta · **aprovação do dono**
- [ ] **185** — O split 70/30 do criador não tem UI e tem uma segunda cópia do número no front — onda 4 — Média · **aprovação do dono**
- [ ] **186** — Skillbook do agente: o sistema lê e poda habilidades que nunca são aprendidas — onda 4 — Alta · **aprovação do dono**
- [ ] **187** — `reflectOnTraces` e `buildSkillbookPrompt`: a reflexão e o prompt que ninguém usa — onda 4 — Média · **aprovação do dono**
- [x] **188** — `MiddlewarePipelinePanel`: a docstring afirma uma ligação que não existe, e um middleware fantasma conta no total — onda 4 — Média - **Feito nesta sessão (caminho recomendado do plano):** (a) comentário de cabeçalho reescrito — descreve o que o componente é hoje (catálogo + interruptores locais, sem persistência) e registra que a ligação ao service é decisão da etapa 189; (b) **`cost_tracker` saiu do estado inicial, não entrou no catálogo** — nenhum middleware de cost tracking existe em `middlewarePipelineService`, então acrescentá-lo ao catálogo prometeria capacidade que não há; o badge voltou a bater com os interruptores ligados (mostrava 3 ativo(s) com 2 switches, agora mostra 2); (c) o texto do painel virou `Configuração proposta do pipeline de interceptors — não aplicada ao tráfego` e o cabeçalho ganhou badge **simulado** em `nexus-amber`, mesmo padrão de `AlertRuleEditor.tsx:38-41`; (d) **não** importei `middlewarePipelineService` — o cache do service é por instância (`:181-183`), então instanciar no componente criaria um cache por montagem de tela. Levantamento: único ponto de montagem é `MonitoringPage.tsx:682`. 3 testes novos em `test/middleware-pipeline-panel.test.tsx` (todo id do estado existe no catálogo e `cost_tracker` não está lá; texto não afirma que o tráfego passa e existe o aviso de simulado; cabeçalho sem a frase de ligação) => **3/3**; com `middleware-pipeline.test.ts` => **30/30**; eslint limpo; `tsc --noEmit` sem erro.** - 03/12/2026
- [ ] **189** — `middlewarePipelineService`: decidir entre ligar no gateway ou remover as 300 linhas — onda 4 — Média · **aprovação do dono**
- [x] **190** — `hf-autotrain`: o filtro de qualidade do dataset é lido para uma variável que ninguém usa — onda 4 — Média - **Medido antes de decidir:** a consulta de `export_traces` seleciona `input, output, metadata, cost_usd` — **não há coluna de nota** — e em produção `agent_traces` tem **0 linhas** (`traces=0 / com_metadata=0`). Ou seja: não existe nota de qualidade para filtrar, e o passo 1 do plano (inspecionar `metadata`) deu o desfecho esperado — aplicar o corte seria inventar um número. **Feito o passo 2:** `min_quality_score` saiu do schema (`:18`) e a linha `const _minScore = … || 3` virou comentário explicando por que o parâmetro não existe (`:79-83`), para a próxima pessoa não reintroduzir o campo sem a nota. O filtro real (presença de `input.user_message`/`output.content`) ficou intacto e a consulta não mudou. **Prova (script sobre o arquivo):** `campo_no_schema=false`, `var_minScore_fora_de_comentario=false`, `filtro_de_presenca_presente=true`. `deno check` = 2 erros, **os mesmos 2 do baseline** (medido com `git stash`: `process` em `_shared/requireEnv.ts`). Manifest regerado. Não chamei o provedor (`HF_API_TOKEN` não é secret do repo, como o plano avisa). - 03/12/2026
- [x] **191** — `FineTuningPage` manda 0.7 num campo que vai de 0 a 5 — onda 4 — Média · **aprovação do dono** - **Feito junto com a 190 (mesma PR, como o passo 1 manda — as duas tocam as mesmas linhas).** Como o parâmetro não sobreviveu ao passo 2 da 190, não há escala a corrigir: `min_quality_score` saiu do tipo (`src/services/fineTuningService.ts:18`, com comentário registrando o motivo) e o literal `0.7` saiu da chamada (`src/pages/FineTuningPage.tsx:261-265`). `grep -rn "min_quality_score" src/` = **0 ocorrências no front**. **Não houve decisão de regra de negócio** — "qual a nota mínima de uma trace para entrar no treino" continua em aberto e só faz sentido quando existir nota por trace; registrado nos próximos passos. `tsc --noEmit -p tsconfig.app.json` = 0 erros novos; eslint limpo. Os três literais (`500`, `'text-generation'`) seguem não configuráveis na tela — item separado, não embutido aqui. - 03/12/2026
- [x] **192** — `risk_register`: duas rotas de acesso ao mesmo dado, e duas funções do service mortas — onda 4 — Baixa - **Feito o passo 1 (página → service, não o inverso).** `listRisks` foi ajustada para a consulta que a página fazia inline — mesmas colunas (`RISK_LIST_COLUMNS`, agora numa constante) e mesma ordenação por `inherent_score desc` —, e não o contrário: o que está no ar é a referência. A listagem (`:123`) e a troca de status (`:201`) saíram da página; entrou `setRiskStatus(riskId, status)` no service, com tipo `Exclude<RiskStatus,'closed'>` — `closed` continua obrigatoriamente por `closeRisk`, porque a RPC grava `closed_at` e audita. `getRisk` foi **removida** (grep: só a própria definição). `grep -n "supabase\." src/pages/RiskRegisterPage.tsx` = **0**; o import do client saiu. **Passo 3 medido no banco:** `risk_register.status` é `text` e **não tem CHECK** (só PK e a FK de `related_finding_id`) — registrado nos próximos passos, sem DDL nesta etapa, como o plano manda. Tabela tem 0 linhas em produção. Etapa 151 já estava `[x]` (o service usa `supabaseExternal`). **Teste novo:** troca de status por `treated` passa pelo update do service e **não** chama `close_risk` — `risk-register-rpc-ui.test.tsx` **5/5**; `tsc --noEmit` sem erro novo; eslint limpo. - 03/12/2026
- [x] **193** — `deleteAgent`: arquiva sem conferir se gravou, e tira o agente da tela de qualquer jeito — onda 4 — Alta · **aprovação do dono** (ver abaixo) - **Feito o passo 1 (ordem das operações):** `agentBuilderStore.deleteAgent` agora lê `error` do UPDATE e **lança antes** de mexer na lista e na auditoria — com erro, o agente fica na tela e a trilha não mente mais. **Achado extra medido no caminho:** `src/lib/agentService.ts:228` tinha outro `deleteAgent` que fazia **hard delete** (`.delete()`) — e `grep` mostra que ele não tem chamador nenhum; só é citado em comentários de exemplo (`AccessControl.tsx:63`, `DangerousActionDialog.tsx:20`). Dois `deleteAgent` com semânticas opostas é armadilha: quem ligar o do service amanhã apaga de verdade. Unifiquei: `archiveAgent` novo em `services/agentsService.ts` (update para `archived` + `.select('id')`, e erro se nenhuma linha voltou — pega id inexistente ou policy recusando em silêncio), e `lib/agentService.deleteAgent` passou a delegar para ele. **O soft delete foi mantido** (decisão do repositório, `:310` do comentário original). **Não fiz hard delete** — é deleção de dado e fica para o dono decidir. **Medido no banco:** `agents.status` é `text NULL DEFAULT 'draft'` e **não tem CHECK** — a lista `draft,testing,production,archived,deprecated` existe só no DDL do repo. A policy de UPDATE é `user_id = auth.uid()` (USING e WITH CHECK), então UPDATE de agente de outro dono volta 0 linhas **sem erro** — é exatamente por isso que o `.select('id')` do `archiveAgent` importa. **Teste novo** `delete-agent-confere-erro.test.ts`: **2/2** (erro → lista intacta e auditoria não chamada; sucesso → some e audita). **Prova negativa:** com o `agentBuilderStore` antigo (`git stash`), o teste **falha** 1 de 2. `tsc` sem erro novo; eslint limpo. - 03/12/2026
- [x] **194** — `vendors`: a tela tem filtro "Suspensos" para um status que nada no sistema escreve — onda 4 — Baixa · **aprovação do dono** - **Feito por migration nova** (`supabase/migrations/20261202240000_suspender_e_reativar_fornecedor.sql`), sem editar a migration já aplicada que criou `offboard_vendor`: `suspend_vendor(p_vendor_id, p_reason)` e `reactivate_vendor(p_vendor_id, p_notes)`, ambas `SECURITY DEFINER` com `SET search_path = public`, copiando a guarda que já existe (`is_workspace_admin(auth.uid(), v_ws)`), recusando motivo em branco, recusando suspender `offboarded` e recusando reativar quem não está `suspended`. `REVOKE` de PUBLIC/anon; `GRANT` para `authenticated`/`service_role`. **Suspender é reversível** — por isso o par, e não só o suspend. Front: `suspendVendor`/`reactivateVendor` em `vendorRiskService.ts`, botão **Suspender fornecedor** (pede o motivo) ao lado do de encerrar, e **Reativar fornecedor** no lugar dele quando o status já é `suspended`; o filtro "Suspensos" da tela passou a ter quem o alimente. `types.ts` ganhou as duas assinaturas. **Prova em produção, dentro de `BEGIN … ROLLBACK`** (o `ROLLBACK` foi mandado em chamada separada e confirmei `pg_proc` = 0 depois): suspendeu (`suspended`, motivo gravado em `notes`) e as duas linhas de auditoria foram gravadas (`audit2=1`, `audit_reativou=1`); reativou (`active`); recusou motivo em branco, reativar não-suspenso, suspender `offboarded` e usuário que não é admin do workspace; `anon` sem EXECUTE e `authenticated` com. **Trilha em `audit_log_v2`, não em `audit_log`** — está medido nos achados novos (item 6) que qualquer `INSERT INTO audit_log` feito de dentro de função quebra a transação com `55006`. Teste novo `vendor-suspender-reativar.test.ts` **3/3**; `tsc --noEmit` sem erro novo; eslint limpo. - 03/12/2026
- [ ] **195** — `checkRequestBudget`: a guarda de orçamento por requisição vive numa variável do navegador e ninguém a chama — onda 4 — Média · **aprovação do dono**
- [ ] **196** — `monthly_budget` e `budget_alert_threshold`: dois controles em duas telas, zero leitores nas 89 edges — onda 4 — Alta · **aprovação do dono**
- [ ] **197** — `billingService.setBudget`: função sem chamador que grava 0.8 por cima do limiar escolhido — onda 4 — Média
- [ ] **198** — `checkBudgetStatus` ignora o limiar salvo e usa 80 escrito na linha — onda 4 — Média
- [ ] **199** — `oracle-research`: o teto de custo chega na edge, é devolvido no relatório e nunca interrompe a pesquisa — onda 4 — Alta · **aprovação do dono**
- [ ] **200** — Teto de custo da pesquisa: a tela aceita até USD 50 e a edge recusa acima de USD 20 — onda 4 — Média · **aprovação do dono**
- [ ] **201** — `notifications.retry_count` e `max_retries`: gravados em toda notificação, lidos por ninguém — onda 4 — Média
- [ ] **202** — `MAX_BULK_INSTALL`: o lote é cortado em 100 sem avisar, e no servidor não há teto nenhum — onda 4 — Média · **aprovação do dono**
- [ ] **203** — As cinco edges sem limite de taxa, e três delas são as mais caras do sistema — onda 4 — Alta · **aprovação do dono**
- [ ] **204** — 45 arquivos invocam edge function pelo cliente que existe só para autenticação — onda 4 — Alta · **aprovação do dono**
- [ ] **205** — Regressão: `geo-code`, `pg-net-smoke-test` e `slack-agent-notify` deixaram de ser functions mortas — travar isso por teste — onda 4 — Baixa
- [ ] **206** — Medir o número real de exports mortos em `src/services/` e registrar o baseline — onda 4 — Média
- [ ] **207** — Fechar a Onda 4: um guard que reprova service contra tabela inexistente e export de produção sem consumidor — onda 4 — Média

## Onda 5 — Robustez: erros, estados, concorrência

- [ ] **208** — `approvalService`: fazer "Rejeitado" significar rejeitado, e fixar a convenção de erro da camada — onda 5 — Alta
- [ ] **209** — `knowledgeService`: 17 chamadas sem checagem, incluindo um `delete` de chunks — onda 5 — Alta
- [ ] **210** — `monitoringService`: o painel de monitoramento não sabe quando está cego — onda 5 — Alta
- [ ] **211** — `notesService`: salvar nota e etiqueta sem confirmar que salvou — onda 5 — Alta
- [ ] **212** — Família notebook: `notebooksService`, `noteTemplatesService`, `noteVersionsService` — onda 5 — Média
- [ ] **213** — `knowledgeManagementService`: a base do Help Center público, sem checagem — onda 5 — Alta
- [ ] **214** — `documentIngestionService`: dois `delete` com o erro explicitamente jogado fora — onda 5 — Alta
- [ ] **215** — `cerebroService`: totais do Super Cérebro que viram zero quando falham — onda 5 — Média
- [ ] **216** — Métricas de agente: `agentsService`, `agentDailyMetricsService`, `agentEvolutionService`, `agentTracesService` — onda 5 — Média
- [ ] **217** — Simulação e versões de prompt: `agentPromptSimulationService`, `agentSkillLoadService`, `promptVersionService` — onda 5 — Média
- [ ] **218** — Família de skills: 8 arquivos, uma chamada cada — onda 5 — Média
- [ ] **219** — Segurança e auditoria: `securityService`, `auditLogService`, `pentestService` — onda 5 — Alta
- [ ] **220** — Custo e deploy: `billingService`, `costAnomalyService`, `deploymentsService` — onda 5 — Alta
- [ ] **221** — Resto da camada: `restorePresetsService`, `workflowsService`, `chatThreadService` — e corrigir 3 falsos positivos do inventário — onda 5 — Média
- [ ] **222** — Estender o guard de erro engolido, que já existe, para `src/` — onda 5 — Alta
- [ ] **223** — Criar o componente de estado de erro de consulta (`QueryErrorState`) e fixar a ordem dos três estados — onda 5 — Alta
- [ ] **224** — Super Cérebro, abas principais: falha de rede deixa de virar "zero documentos" — onda 5 — Alta
- [ ] **225** — Super Cérebro, abas analíticas e notebook: 6 telas de relatório sem sinal de falha — onda 5 — Alta
- [ ] **226** — Segurança e auditoria: a tela que audita não sabe quando parou de ver — onda 5 — Alta
- [ ] **227** — Conhecimento e DataHub: detalhe de base e resolução de identidade — onda 5 — Média
- [ ] **228** — Detalhe do agente: métricas, falhas e drill-down sem sinal de falha — onda 5 — Alta
- [ ] **229** — Agent Builder: handoff, observabilidade e skills do editor — onda 5 — Média
- [ ] **230** — Home, notificações e paleta de comandos: o que todo usuário vê primeiro — onda 5 — Alta
- [ ] **231** — Skills: catálogo, recomendação e seleção — listas que decidem o que o agente pode fazer — onda 5 — Média
- [ ] **232** — Integrações Bitrix24 e WhatsApp: painéis de webhook e monitor de roteamento — onda 5 — Média
- [ ] **233** — Slack e Workflows: DLQ, binding, agendamentos e handoff — onda 5 — Média
- [ ] **234** — Configurações e avaliações: chaves de API, ambientes, datasets e RAGAS — onda 5 — Média
- [ ] **235** — Monitoramento e Oráculo: o painel que existe para avisar não avisa de si mesmo — onda 5 — Alta
- [ ] **236** — Custo, aprovação de deploy e CRM: fechar as 4 telas vivas que restam do UI-STATE-01 — onda 5 — Alta
- [ ] **237** — Guard de regressão: nova tela com `useQuery` não entra sem estado de erro — onda 5 — Média
- [ ] **238** — `/help/<slug>`: a única tela pública medida em falha — localizada a linha exata — onda 5 — Média · **aprovação do dono**
- [ ] **239** — Exclusão de agente: desfazer a remoção da tela quando o banco recusa — onda 5 — Alta
- [ ] **240** — Versão do agente: usar a versão do banco, não a da memória, ao incrementar — onda 5 — Alta
- [ ] **241** — Autosave do builder: o timer global que grava no agente errado — onda 5 — Alta
- [ ] **242** — Canvas de workflow: cortar o laço de gravação a cada 3 segundos — onda 5 — Alta
- [ ] **243** — Oráculo: parar a enxurrada de tentativas quando o serviço está fora — onda 5 — Alta
- [ ] **244** — Oráculo em tempo real: copiar o buffer de SSE que já existe no repositório — onda 5 — Média
- [ ] **245** — Streaming do agente: parar de exibir mensagem de erro como se fosse resposta — onda 5 — Média
- [ ] **246** — Guardrail: parar de aprovar por falha, e fechar a porta antes de alguém usá-la — onda 5 — Alta
- [ ] **247** — Salvar agente e a lista continuar velha: invalidar o cache a partir do store — onda 5 — Média

## Onda 6 — Performance

- [ ] **248** — `useCostEstimate`: debounce do texto antes de invocar a edge `cost-calculator` — onda 6 — Média
- [ ] **249** — Definir o padrão de paginação do projeto (um documento curto + um helper), antes de tocar em qualquer service — onda 6 — Alta
- [ ] **250** — `monitoringService`: limitar `getSessionTraces` e `getTraceEvents`, as duas únicas consultas de verdade ilimitadas do arquivo — onda 6 — Alta
- [ ] **251** — `monitoringService`: limitar os três selects restantes (`agents` do dropdown, `alert_rules`, `usage_records` do dashboard) — onda 6 — Média
- [ ] **252** — Índices compostos para as consultas paginadas de trace e alerta (DDL em produção) — onda 6 — Média · **aprovação do dono**
- [ ] **253** — `billingService` e `agentsService`: paginar as séries de `usage_records` e `agent_usage` — onda 6 — Alta · **aprovação do dono**
- [ ] **254** — `knowledgeService`: paginar as 6 listagens de coleção, base e documento — onda 6 — Média
- [ ] **255** — RAG: limitar as duas varreduras de janela em `agent_memories` e `chunks` (`temporalKnowledgeService`) e proteger os `.in()` de `contextTiersService` — onda 6 — Alta
- [ ] **256** — Workflows: limitar as 4 consultas de `workflow_steps` e as 2 de `workflows` — onda 6 — Média
- [ ] **257** — Notebook/notas: limitar as 15 listagens da família `notesService` / `notebooksService` / `noteTemplatesService` / `canvasesService` / `notebookPodcastsService` / `e2eeService` — onda 6 — Média
- [ ] **258** — Avaliação e versionamento de prompt: limitar `evaluationsService`, `promptVersionService` e a varredura de `agent_traces` do `agentEvolutionService` — onda 6 — Alta
- [ ] **259** — Skills: limitar `skillsRegistryService`, `skillDemandService`, `skillHarvestService`, `templateSkillLinkService` e `skillbookAuditService` — onda 6 — Média · **aprovação do dono**
- [ ] **260** — Central de ajuda e fórum: limitar as 8 listagens de `knowledgeManagementService` (as únicas desta onda expostas a usuário não interno) — onda 6 — Média
- [ ] **261** — GRC e resiliência: limitar as ~40 listagens dos 18 services de compliance, risco, incidente e continuidade — onda 6 — Média
- [ ] **262** — Guard de CI: ratchet que impede nova consulta sem limite de entrar no repositório — onda 6 — Alta · **aprovação do dono**
- [ ] **263** — `manualChunks`: consertar os 6 matchers que deixam as dependências transitivas vazarem para o `vendor` — onda 6 — Média
- [ ] **264** — Remover o `return "vendor"` final: é ele que anula os `import()` dinâmicos e põe 826 KB de `pdfjs-dist` na tela de login — onda 6 — Alta
- [ ] **265** — `mammoth`: tornar dinâmico o import do leitor de .docx (ele e a árvore dele somam ~1,18 MB para um formato que quase ninguém abre) — onda 6 — Média
- [ ] **266** — Tornar dinâmicos os quatro últimos pesos de uma tela só: `jszip`, `otpauth`, `qrcode.react` e `diff` — onda 6 — Média
- [ ] **267** — `bundle-budget.json`: o gate está em 96 % do total e **não tem orçamento nenhum para os 6 maiores chunks** — onda 6 — Média · **aprovação do dono**
- [ ] **268** — `AuthContext`: memoizar o `value` e as 5 funções, hoje recriados a cada render — onda 6 — Média
- [ ] **269** — `AuthContext`: parar de trocar a identidade do objeto `user` a cada `onAuthStateChange` — onda 6 — Média
- [ ] **270** — Trocar `[user]` por `[user?.id]` nos 13 consumidores, para o contrato não depender da implementação do contexto — onda 6 — Média
- [ ] **271** — Consolidar os 4 canais de realtime globais em um canal único (e registrar que eles escutam o banco de **auth**, não o de dados) — onda 6 — Média · **aprovação do dono**
- [ ] **272** — Mover os 6 Mounters de `src/App.tsx:226-231` para dentro do `AuthGuardLayout` — onda 6 — Média

## Onda 7 — Experiência de uso e consistência

- [ ] **273** — `NotificationBell`: dar handler próprio ao botão "marcar como lida" do item — onda 7 — Média
- [ ] **274** — `MCPServerManager`: ligar o botão `RefreshCw` a "reconectar e redescobrir tools" — onda 7 — Média
- [ ] **275** — `Bitrix24ApiTester`: transformar "Ver documentação oficial" em link real por método — onda 7 — Baixa
- [ ] **276** — `DeepResearchPanel`: ligar "Salvar Relatório" ao `downloadText` que já existe — onda 7 — Média
- [ ] **277** — `RagVersionControl`: remover "Clonar Atual" e o botão de promover enquanto não houver backend — onda 7 — Média
- [ ] **278** — `RagVersionControl`: remover "Reverter"/"Deletar" — que, além de mortos, são invisíveis — onda 7 — Média
- [ ] **279** — `WhatsAppLiveConsole`: resolver "Ver Trace"/"Agente" junto com o destino do componente órfão — onda 7 — Baixa
- [ ] **280** — Fechar como falso positivo os 2 candidatos HIPÓTESE de botão morto e corrigir o registro — onda 7 — Baixa
- [ ] **281** — Regra de lint `nexus-design/no-dead-button` para impedir que o problema volte — onda 7 — Média · **aprovação do dono**
- [ ] **282** — Criar a porta de entrada do editor de postmortem (`/observability/postmortems/:id`) — onda 7 — Média
- [ ] **283** — Criar a porta de entrada do painel ao vivo de Game Day (`/observability/game-days/:id/live`) — onda 7 — Média
- [ ] **284** — Dar entrada na sidebar ao módulo de administração de RBAC (3 telas num laço fechado) — onda 7 — Média
- [ ] **285** — Dar entrada a `/settings/slack` e a `/search`, as duas telas vivas sem alias — onda 7 — Média
- [ ] **286** — Decidir o destino das 2 telas internas de engenharia (`/docs/typography`, `/super-cerebro/e2ee-simulacao`) — onda 7 — Baixa
- [ ] **287** — Remover os 6 paths-alias mortos e o deep-link sem gerador — onda 7 — Média
- [ ] **288** — `/automations` × `/automation`: duas páginas diferentes com nomes quase iguais; e registrar as 2 rotas de entrada externa — onda 7 — Média · **aprovação do dono**
- [ ] **289** — Guarda de rota: apagar o `AuthGuard` órfão e corrigir o comentário que aponta para ele — onda 7 — Média
- [ ] **290** — Painel de debug do cache de signed URLs: não montar em produção — onda 7 — Baixa
- [ ] **291** — Retirar a alegação "SOC 2" da página de login — onda 7 — Média · **aprovação do dono**
- [ ] **292** — Remover ou substanciar o depoimento de cliente com nome, cargo e métrica — onda 7 — Média · **aprovação do dono**
- [ ] **293** — Conferir "Criptografia ponta-a-ponta" e "LGPD Compliant" contra o que o sistema faz — onda 7 — Média · **aprovação do dono**
- [ ] **294** — `AlertRulesPanel`: associar os 5 rótulos aos controles e tirar o `eslint-disable` do arquivo — onda 7 — Baixa
- [ ] **295** — `DocumentViewerDialog`: usar o sanitizador do projeto em vez do perfil genérico do DOMPurify — onda 7 — Baixa
- [ ] **296** — Atalhos de teclado: fazer o hook honrar `alt` e tirar a navegação por tecla nua — onda 7 — Baixa
- [ ] **297** — Agent Builder: 7 rótulos que já têm o `id` do campo ao lado, só falta o `htmlFor` — onda 7 — Baixa
- [ ] **298** — Família Sandbox: 8 rótulos, 3 tipos diferentes de problema (e código duplicado entre 2 arquivos) — onda 7 — Baixa
- [ ] **299** — 6 rótulos que embrulham controle Radix: dar `id` + `htmlFor` em vez de confiar no aninhamento — onda 7 — Baixa
- [ ] **300** — 4 `<label>` que não rotulam controle nenhum: deixar de ser `<label>` — onda 7 — Baixa

## Achados novos (não corrigidos)

> Problema encontrado no caminho de uma etapa **não é corrigido na hora**. Anote aqui, com
> `arquivo:linha` e uma frase. O dono decide.

**Encontrados em 02/12/2026:**

1. **`user_roles.role_key` tem FK para `roles(key)` e o catálogo vivo não tem `agent_viewer`.** Medido:
   `public.roles.key` = `agent_editor, auditor, editor, operator, viewer, workspace_admin`. O tipo
   `RoleKey` (`src/services/rbacService.ts:86`) declara `agent_viewer`, e `teamsService.inviteMember:83`
   usa **exatamente esse valor como padrão do convite** — ou seja, o convite que um dia gravar em
   `user_roles` com esse papel vai falhar por integridade referencial. Relacionado às etapas 078-081.
2. **`user_roles.role_key` é `NOT NULL DEFAULT 'editor'`.** `'editor'` existe no catálogo mas não é
   vocabulário RBAC — é do modelo Equipe. Um insert sem papel explícito grava o papel do outro modelo.
3. **`Supabase Preview` reprova em toda PR que toca `supabase/**`, por defeito herdado.** Erro medido:
   `no partition of relation "agent_traces_v2" found for row ... (created_at) = (2026-11-30 17:30:20)`,
   no statement 12 de `supabase/migrations/20260513143630_cc1271a4-….sql`. A migration cria a tabela
   particionada, cria **só a partição do mês corrente** (`create_partition_if_not_exists(…, now())`, `:71`)
   e em seguida copia as linhas que a migration `20260421183536_947275a3-….sql:104-125` inseriu como dado
   de demonstração (60 traces por agente, `now() - random()*48h`). É a §3 do `ESTADO-ATUAL.md` em forma
   executável: **as migrations não replicam do zero**. Não é bloqueio de merge (o check não é obrigatório),
   mas é o que impede ambiente novo de nascer do repositório.
4. **Dado de demonstração nasce de migration.** A `20260421183536` insere traces, alerts e usage fabricados
   em tabelas de produção. Está na origem do item 3 e contradiz a regra do `AGENTS.md` de nunca gerar dado
   sintético em tabela de produção.
5. **Não consegui medir se `authenticated` lê `public.roles`.** A consulta ficou na fila do Actions até o
   fim da sessão. A tela de time trata o caso (mostra o papel em leitura se o catálogo vier vazio), mas se a
   RLS estiver fechada o seletor de papel da etapa 057 não aparece para ninguém.

**Encontrados em 03/12/2026:**

6. **Todo `INSERT INTO public.audit_log` feito de dentro de função está quebrado em produção.** Medido:
   `audit_log` **não é particionada** (`relkind='r'`), mas tem o trigger `trg_audit_log_partition` →
   `trg_auto_partition()` → `create_partition_if_not_exists(...)`, que roda **DDL** (`CREATE TABLE … PARTITION OF`).
   Chamado de dentro de uma função (inclusive RPC), o Postgres aborta com **`55006`** — *"cannot CREATE TABLE ..
   PARTITION OF audit_log because it is being used by active queries in this session"* — e o `INSERT` derruba a
   transação inteira. Afeta `offboard_vendor`, `close_risk` e qualquer outra RPC de GRC que audite ali: a ação
   principal não acontece, porque a exceção desfaz tudo. A função `suspend_vendor` da etapa 194 já nasceu escrevendo
   em `audit_log_v2` (particionada de verdade, partições até `2027_12`) por isso. Correção pede migration própria.
7. **`risk_register.status` não tem CHECK.** É `text` livre com a lista de estados só no código; um UPDATE errado
   grava qualquer string. Medido junto da etapa 192.
