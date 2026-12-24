# Backlog Priorizado (verificado em 2026-11-20)

> Regra de prioridade: impacto no negócio → risco → custo. Cada item vira 1 branch/1 PR (exceto agrupamentos sinalizados). Itens de DDL/CI/infra seguem a regra 8 (PR aberta + chamar dono, sem merge).
> Unidades de trabalho detalhadas: `docs/pendencias/` (arquivos `<ID>-<slug>.md`).

## Estado verificado em 2026-12-13

Reauditoria item a item contra o codigo e as migrations na `main` (`4011072176`). Nenhum item abaixo
depende de agente anterior: todos foram remediados por migrations ou por commits posteriores, exceto os
dois marcados como **aberto** e o que precisa do dono.

| Item | Estado | Evidencia |
|---|---|---|
| Exfil-001 / Exfil-002 (P0) | **fechado** | `20261120162913_fix_exfil_trigger_urls.sql` recria `internal.dispatch_security_alert_to_slack()` (`:6`) e `public.trg_openclaw_whatsapp_autoreply()` (`:55`) com a URL do projeto e reagenda `slack-dlq-retry` (`:102-104`). As 3 ocorrencias restantes de `fqdohnmgmt...` sao texto historico de 20260722* — nao reexecutam. Os 3 triggers `trg_slack_*_updated` so chamam `update_updated_at_column()`. |
| Int-001 (P1) | **fechado** | `llm-gateway/index.ts:601`, `bitrix24-oauth/index.ts:184,198`, `bitrix24-api/index.ts:17`, `crm-bitrix-sync/index.ts:74` leem `encrypted_value`; os comentarios citam o proprio INT-001. |
| Int-002 (P1) | **fechado** | `supabase/config.toml:21` tem `[functions.bitrix24-webhook]`. |
| Int-003 (P1) | **fechado** | `notification-sender/index.ts:214` (Resend), `:243` (Evolution) e `:274` (Slack) fazem HTTP real com `withRetry` + `fetchWithTimeout` e devolvem `success:false` com erro. O `success:true` de `:139` (canal nao suportado) e inalcancavel: `:15` declara `z.enum(['email','whatsapp','slack','in_app','webhook'])` e os 5 `case` de `:123-137` cobrem o enum inteiro. |
| Int-004 (P1) | **fechado** | `src/services/whatsappOutboundService.ts` nao chama mais `api.twilio.com` nem `graph.facebook.com`. |
| Int-005 (P1) | **fechado** | `.env.example:49-58` documenta os 4 segredos Bitrix reais (`CLIENT_ID`, `CLIENT_SECRET`, `DOMAIN`, `APP_TOKEN`) e explica que `BITRIX24_WEBHOOK_TOKEN` nao e lida por nenhuma linha. |
| Tbl-001 / Tbl-002 (P2) | **fechado, confirmado em producao (2026-12-23)** | `to_regclass('public.webhook_events')` = `webhook_events` e `to_regclass('public.game_day_events')` = `game_day_events` no projeto `qdlnzopxrlsoljcrcmzv`. A ressalva anterior era a credencial morta, nao a tabela. |
| Tbl-003 (P2) | **fechado, confirmado em producao (2026-12-23)** | As 12 RPCs existem em `pg_proc` (`nspname='public'`): `get_masked_secrets`, `get_synthetic_summary`, `register_risk`, `review_risk`, `register_vendor`, `assess_vendor`, `check_budget`, `enforce_budget`, `start_game_day`, `record_game_day_event`, `complete_game_day`, `detect_cost_anomalies`. Mesma ressalva resolvida. |
| Zod + CORS nas 5 edges (P3) | **fechado** | `bitrix24-webhook` (13 refs CORS, 1 Zod), `notification-sender` (8/1), `rag-ingest` (`handleCorsPreflight` + Zod), `cerebro-brain` (`handleCorsPreflight:89` + `parseBody:112`), `graph-execute` (10/1). |
| `is_published` no forum (P3) | **fechado** | `20261126130000_forum_safe_views_is_published.sql`; o servico le `forum_threads_safe` (`knowledgeManagementService.ts:328`). |
| `workspace_id` em `agent_memories_v2` (P3) | **fechado** | `20260724000005_rls_knowledge_graph.sql:100-112` adiciona a coluna e o indice `idx_agent_memories_v2_workspace`. |
| Indice em `agents(updated_at)` (P3) | **fechado** | `20260331215314_...sql:26-27` cria `idx_agents_updated_at` (`updated_at DESC`); `idx_agents_user_updated` cobre o filtro por usuario. |
| Retencao 90d `agent_traces`/`webhook_events` (P4) | **corrigido em PR #477** | `20261129002000_agendar_retencao_traces.sql` cobre so as particoes de `agent_traces`; `webhook_events` (row-level) nao tinha rotina e `internal.purge_telemetry` nunca era agendada. `20261213100000_retencao_webhook_events.sql` adiciona o expurgo de 90d e agenda `purge-telemetry-daily`. |
| `model_pricing` com vigencia (P4) | **fechado** | `20261202000000_pricing_com_vigencia.sql`. |
| CSP por cabecalho (P4) | **fechado** | `vercel.json:16`. |
| Portabilidade LGPD (P4) | **fechado** | `src/components/lgpd/PrivacyRightsPanel.tsx` chama `exportMyData()` e baixa JSON; usado em `LGPDGovernancePage`. |
| Guardrails fail-open (P4) | **corrigido em PR #480** | `llm-gateway/index.ts` ganhou `reportDegradedGuardrail`/`degradedGuardrails`: os 4 pontos que pulavam o modelo calados (injection ML, PII ML, agentic, output toxicity) registram 1 `console.warn` por guardrail e o `degraded` volta na resposta como `guardrails_degraded`, junto de `guardrails_triggered`. A aplicacao da policy por workspace (`checkWorkspaceGuardrailPolicies`, `:281-317`) ja acontecia e grava trace `guardrail_block`. |
| View `edge_function_slo` + dashboard (P4) | **aplicado em producao (verificado 2026-12-23)** | `public.edge_invocations` tem as 11 colunas da migration `20261213120000_telemetria_ferramentas_e_edges.sql` (nenhuma faltando) e **18.952 linhas** coletadas; `public.edge_function_slo` expoe `function_name, invocacoes, falhas, taxa_erro_pct, p50_ms, p95_ms, p99_ms, ultima_invocacao`; `get_tool_failure_summary` existe. Falta apenas o merge da #582 (codigo + migration no repo), nao a aplicacao no banco. |
| 525 warnings de `any` (P4) | **fechado para `any`; resta divida generica de lint (181)** | Medido em 2026-12-23: `implicit-any-ratchet` = **0** (nenhum `any` implicito) e `no-explicit-any` = 0 no relatorio do ESLint sobre 1.763 arquivos. O numero "525" era de outro repo/medicao. O `lint-ratchet` estava com baseline **206** e o codigo em **181**: 25 correcoes feitas por agentes anteriores nunca baixaram o registro. Baseline atualizado para 181. O `typecheck-ratchet` estava em **14** com o codigo em **0** — os 14 erros de tipo ja tinham sido corrigidos; baseline zerado. |
| Exfil/anonymous key + branches `master`/`contexto` | **regra 8, aguarda o dono** | Delecao de branch e decisao do dono. |
| Rotacao de `service_role`/senha do banco | **regra 8, aguarda o dono** | Item 002 do `docs/qa/05-PROGRESSO.md`; e o mesmo bloqueio da senha morta que impede o `SUPABASE_DB_URL`. |

### Corrigido nesta passagem

- `.env.example:43` documentava `TWILIO_AUTH_TOKEN`, mas a unica leitura e `WHATSAPP_TWILIO_AUTH_TOKEN`
  (`whatsapp-webhook/index.ts:279`). Quem configurava pelo exemplo deixava a validacao de assinatura do
  Twilio com token vazio — `validateSignature` devolve `false` sem token (`:281`), entao o webhook Twilio
  rejeitava todo payload. Nome alinhado ao codigo.

## P0 — Exfiltração de dados / bug crítico em produção
1. **Exfil-001: migrations apontam para Supabase alheio** — `20260722112903_...sql:132`, `20260721155600_...sql:65`, `20260722115149_...sql:4` hardcodam `https://fqdohnmgmtaycfwsioik.supabase.co/functions/v1/*` (slack-alert-dispatcher, whatsapp-router). Alertas/WhatsApp do sistema postam para infra de terceiro. Corrigir para URL do projeto real. ⚠️ Regra 8 (DDL/migration) — PR + chamar dono.
2. **Exfil-002: JWT anon de projeto terceiro hardcoded** — `20260722112903_...sql:133` grava anon_key de `fqdohnmgmt...` em tabela. Corrigir na mesma migration do item 1 (uma PR).

## P1 — Integrações quebradas (fio cortado)
3. **Int-001: `workspace_secrets.key_value` lido por 6 pontos** — migration `20260405225419` removeu a coluna; código não migrou: `llm-gateway/index.ts:518,549,570` (BYO-key OpenAI/Anthropic/Google/OpenRouter sempre vazia), `bitrix24-oauth/index.ts:74,78`, `bitrix24-api/index.ts:20`, `crm-bitrix-sync/index.ts:76` (tudo `throw`/vazio). Requer camada de decrypt de `encrypted_value` **primeiro** (RN-5).
4. **Int-002: `bitrix24-webhook` fora do `config.toml`** — não há `[functions.bitrix24-webhook] verify_jwt = false` (config.toml só lista 6 edges); Bitrix não emite JWT → 401. ⚠️ Infra/config.
5. **Int-003: `notification-sender` mente** — `sendEmail/sendWhatsApp/sendSlack/sendWebhook` retornam `{success:true}` sem entregar (`:209,240,267`); `:124` marca como entregue. Notificação já nasce mentida.
6. **Int-004: credenciais de WhatsApp/Twilio no browser** — `whatsappOutboundService.ts:70-77,116...` faz fetch direto do cliente para `api.twilio.com`/`graph.facebook.com`. Hoje "protegido" só porque a leitura está quebrada (RN-3/RN-8) — reescrever como edge.
7. **Int-005: `.env.example` documenta segredo errado** — documenta `BITRIX24_WEBHOOK_TOKEN`, var que nenhuma linha lê; os 4 secrets Bitrix reais estão ausentes do example (RN-6).

## P2 — Tabelas/RPCs ausentes que quebram features na UI
8. **Tbl-001: `webhook_events` não existe no banco** — `webhookTriggerService.ts:215,230` quebra (`webhook_events` está em migrations mas não aplicou no prod — verificado `to_regclass`=NULL). Migrations que citam a tabela: `20260521103753`, `20260721153331`.
9. **Tbl-002: `game_day_events` não existe no banco** — `gameDayService.ts:129` quebra todo o ciclo de vida do exercício Game Day (tabela criada em `20260418104142` mas ausente no prod; scorecards/days existem).
10. **Tbl-003: RPCs GRC ausentes** — `get_masked_secrets` (`settingsService.ts:41` — quebra a listagem de segredos), `get_synthetic_summary` (`syntheticService.ts:91` — painel uptime), `register_risk`/`review_risk`, `register_vendor`/`assess_vendor`, `check_budget`/`enforce_budget`, `start_game_day`/`record_game_day_event`/`complete_game_day`, `detect_cost_anomalies` — banco tem 41 RPCs, esses não estão entre eles.

## P3 — Melhorias do Roadmap (Sprint +1)
11. **Zod+CORS em 30 edges** (começar por `bitrix24-webhook`, `notification-sender`, `rag-ingest`, `cerebro-brain`, `graph-execute`).
12. **Filtro `is_published` no fórum** (S5).
13. **Denormalizar `workspace_id` em `agent_memories_v2`** (D2).
14. **Índice `idx_agents_updated_at_desc`** (D1).

## P4 — Backlog técnico
15. Retenção 90d em `agent_traces`/`webhook_events` (D3).
16. `model_pricing` com `effective_from/to`.
17. View `edge_function_slo` + dashboard.
18. Reintroduzir CSP via header HTTP.
19. Eliminar 525 warnings `any`.
20. Portabilidade LGPD (export ZIP).
21. Guardrails fail-open (sem `HF_API_TOKEN` executa sem guardrail e nao avisa) ? **corrigido em PR #480**: `reportDegradedGuardrail` emite `console.warn` com `guardrail`/`env` e a resposta do `llm-gateway` passa a trazer `guardrails_degraded`, entao o cliente e o log veem o modo degradado em vez de silencio.

## Regra 8 (PR aberta + chamar dono, sem merge)
- Exfil-001/002 (migration), Int-002 (config.toml/infra), Tbl-001/002/003 (DDL banco prod).
- **Corrigido em 2026-12-13:** a branch `master` nao existe mais no remoto. A branch `contexto` **não** e relíquia e **não** deve ser apagada: e a prova gerada pelo workflow `.github/workflows/contexto.yml` ("Contexto para agentes de IA (10 min)"), que publica `docs/contexto/{codigo,supabase,regras}` nela e diz explicitamente "nunca abra PR dela" (`contexto.yml:21-25`). O HEAD atual e de 2026-12-12 (`0000a8a23`, "2 fonte(s) regerada(s) @ main 4011072"), com 2.395 arquivos de artefato que não existem na `main`. Apagar a branch quebra o pipeline de contexto dos agentes. A afirmação antiga de "0 diff" era sobre `master`, não sobre `contexto`.
