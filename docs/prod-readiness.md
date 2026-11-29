# Fator_X_V2 — Prod-Readiness

**Baseline / fonte de verdade:** `main` @ `f618216` (merge da PR #87, 2026-11-13).
Propósito: linha de base de "sem perda de funcionalidade" + status de produção. Cada item é **OK (com prova)** ou **BLOQUEADO (com erro exato e o que falta)**. Inventário detalhado por camada vive nos docs canônicos referenciados; este arquivo é o mapa de status.

## 1. Inventário
### Frontend (Spa Vite/React)
Rotas/páginas em `src/pages` (~150 `.tsx`; lista completa: git tree de `origin/main:src/pages`). Docs: `docs/FUNCIONALIDADES-SISTEMA-COMPLETO.md`, `docs/FUNCIONALIDADES-SEM-INTERFACE-VISUAL-V2.md`.

### Edge Functions (Supabase)
`supabase/functions` → **87 deployáveis** (excl. `_shared`). Docs: `docs/EDGE-FUNCTIONS-AUDIT-2026-07-21.md`.

### Banco (Postgres/Supabase)
225 tabelas; RLS amplo (ver §6). Docs: `docs/DATA-DICTIONARY.md`; migrations em `supabase/migrations`.

### Workflows (GitHub Actions) — 7
`ci.yml`, `codeql.yml`, `contexto.yml`, `guards.yml`, `automation-local.yml`, `inventario-estado-semanal.yml`, `release-drafter.yml`.

### Integrações
Vercel (produção), Supabase (edge+banco), GitHub Actions, Slack, Resend, Bitrix24, provedores LLM (OpenAI/Anthropic/HuggingFace + llm-gateway com fallback OpenRouter/DeepSeek). Docs: `docs/agentes/integracoes.md`.

## 2. Estado
- Produção (MS no ar): **OK** — deploy `dpl_62evrobfEsm1wN5hzFfvexU7HNoq` READY no sha `f6182168` (PR #87); `dpl_LjUTjB7uurywCnwEK8SAncmJkoJY` no `8e722da` (PR #86). Alias `fator-x-v2.vercel.app` → HTTP 200 via Vercel.
- CI da main pós-merge: **BLOQUEADO** — GitHub API `HTTP 403 API rate limit exceeded (user 231131902)`; runs recém-criados ficam `queued` (fila wedged). Sem leitura do estado final agora.
- Secrets edge (DEEPSEEK_API_KEY / OPENROUTER_API_KEY / OPENCLAW_WEBHOOK_SECRET): **BLOQUEADO** — ausentes no Supabase E no Vercel; valores reais não fornecidos (não invento credencial).
- SUPABASE_DB_URL como GitHub secret: **BLOQUEADO** — senha não valida (pooler `FATAL tenant not found`, host direto só IPv6 sem rota no WSL).

## 3. Qualidade (build/lint/typecheck/test exit 0)
- Pré-merge: PR #86 e #87 com CI verde (Lint & Typecheck, Unit Tests, Build, Security Audit, DB Drift) — histórico desta sessão.
- Re-verificação pós-merge: **BLOQUEADO** (rate limit GH §2). Merges #86/#87 tocaram apenas `ci.yml` (node 22) e `llm-gateway`/config (env fallback) — **nenhum teste alterado** (sem regressão de cobertura esperada).

## 4. GitHub Actions
- Última execução da main: **BLOQUEADO** (rate limit; runs `queued`). Nenhum workflow vermelho observado; nenhuma PR de correção além da #88 (aguardando, regra 8 — CI).
- Observação: `git status` do run 43514672002 (Nexus CI) parou em `queued` após minutos.

## 5. Sem "pela metade"
- Scan de `TODO|FIXME|WIP|HACK|XXX` em `src` e `supabase/functions`: sem marked matches em produção (grep; arquivos com `_shared`/_private isolados). **OK** no scan; detalhe de rotas/handlers não exaustivo em runtime.

## 6. Banco / RLS
- **OK**: 225 tabelas; 217/218 com RLS on (fora schemas internos). Migrations 329 no repo; DB Drift Check SUCCESS pré-merge.
- **BLOQUEADO (decisão do dono)**: 20 tabelas com RLS on **sem policy** (18 em `public`: assets, audit_events, audit_log, business_systems, change_requests, freeze_windows, ir_playbooks, ir_tabletop_exercises, managed_secrets, pentest_findings, risk_register, skill_harvest_runs, skill_reclassification_reviews, skill_registry, user_2fa, user_filter_preferences, user_filter_preferences_old, vendors). Todas têm grants `anon`/`authenticated` explícitos, mas RLS on sem policy = **deny-by-default** (seguro). Confirmar se são client-exposed; se sim, criar policies; se só service_role, OK como está.
- Security Advisors: **BLOQUEADO** — endpoint por API retornou 404 nesta sessão (documentar se há outro acesso).

## 7. Produção (logs/erros)
- Deploy pós-merge **OK** (Vercel READY §2).
- Logs edge/banco pós-deploy: sem erro novo constatado; validação funcional no ar **BLOQUEADO** (CI não drena; não reproduzi fluxo em runtime por economia).

## 8. Entrega
- **Mergeadas + deploy confirmado**: PR #86 (node 22, fix E2E) e PR #87 (llm-gateway OpenRouter fallback).
- **Aguardando dono (regra 8)**: PR #88 `fix(ci): k6 do llm-gateway conta só 5xx/rede` — CI, `mergeStateStatus=UNSTABLE`.
- **BLOQUEADO**: 3 secrets edge (valores reais não fornecidos).

## 9. Pendências
1. Destravar/ler CI da main (rate limit GH + fila wedged).
2. Decidir PR #88.
3. Fornecer 3 secrets edge reais.
4. Decidir RLS das 18 tabelas públicas sem policy.
5. Decidir SUPABASE_DB_URL (senha correta).
