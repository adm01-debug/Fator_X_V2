# ⚡ Nexus Agents Studio

> **Plataforma Operacional de Inteligência Artificial** para criação, treinamento, deploy e gestão de agentes IA de alto desempenho.

**O que nos diferencia:** Nenhum concorrente (Dify, n8n, CrewAI, StackAI, Vellum) combina TODOS estes recursos em uma plataforma única:

- 🔮 **Oráculo** — Multi-LLM Council Engine (conselho de múltiplas IAs deliberando)
- 🧠 **Super Cérebro** — Enterprise Memory Layer com Knowledge Graph temporal
- 🗄️ **DataHub** — Cross-database intelligence (4 conexões Supabase externas)
- ⚡ **Agent Builder** — 15 tabs de configuração profunda com score de prontidão
- 🔀 **Workflow Canvas** — Editor visual drag-and-drop com 12 tipos de nó
- 🌐 **MCP + A2A** — Cliente MCP com cadastro de servidores próprios e servidor A2A

## Stack

```
React 18 + TypeScript + Tailwind CSS + Shadcn/UI + Supabase + Zustand
```

## Arquitetura

```
├── src/
│   ├── components/        # UI components (agent-builder, rbac, workflows, super-cerebro)
│   ├── services/          # ~170 services de domínio (agents, workflows, oracle, cerebro, ...)
│   ├── stores/            # stores Zustand
│   ├── hooks/             # Custom hooks (useRBAC, useBillingData, useTracesData, useI18n)
│   ├── lib/mcp/           # MCP Client + Registry
│   ├── i18n/              # Internationalization (pt-BR, en-US)
│   └── pages/             # ~140 páginas
├── supabase/
│   ├── functions/         # ~90 Edge Functions + _shared modules
│   │   ├── _shared/       # rate-limiter, cors, auth, validation
│   │   ├── llm-gateway/   # Multi-provider LLM gateway
│   │   ├── smolagent-runtime/  # Autonomous ReAct agent
│   │   ├── oracle-council/    # Multi-LLM deliberation
│   │   ├── oracle-research/   # Deep Research iterativo
│   │   ├── datahub-mcp-server/ # DataHub exposed as MCP server
│   │   ├── a2a-server/       # Agent-to-Agent Protocol
│   │   ├── guardrails-engine/ # 4-layer defense-in-depth
│   │   └── ...
│   └── migrations/        # migrations SQL versionadas
└── .github/workflows/     # CI/CD (lint → typecheck → test → build)
```

## Segurança

- 🔒 CORS por lista de origens em `_shared/cors.ts` (`widget-proxy` aceita qualquer origem, por ser widget embarcável)
- 🛡️ Rate limiting com presets em `_shared/rate-limiter.ts`
- 👥 RBAC com 5 papéis no código (RBAC de tela é UX; a autorização real é RLS + edge)
- 🔐 Guardrails 4 camadas (prompt injection, PII, toxicidade, vazamento de secrets)
- 🔑 API keys com hash SHA-256

## Quick Start

```bash
git clone https://github.com/adm01-debug/Fator_X_V2.git
cd Fator_X_V2
npm install
npm run dev
```

## Licença

Proprietário — Promo Brindes © 2026

---

## 📋 Auditoria e Conformidade

O sistema passa por auditorias regulares de qualidade e segurança (Meta 10/10).
- [📄 Relatório de Auditoria (Markdown)](docs/AUDITORIA_NEXUS_10-10.md)
- [📕 Relatório de Auditoria (PDF)](docs/AUDITORIA_NEXUS_10-10.pdf)

*Desenvolvido por Pink e Cerébro — Promo Brindes*
*Powered by Claude Code + Lovable*
