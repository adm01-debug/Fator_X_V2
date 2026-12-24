# Passagem — Fator_X_V2 (02/12/2026)

Contexto para começar um Project NOVO do Copilot neste sistema. Os chats antigos foram auditados e arquivados;
nada deles se perdeu (detalhe em `~/projetos/_docs/copilot-chats/Fator_X_V2/`).

## Regras

- Siga `~/REGRAS-DOS-AGENTES.md` (onde trabalhar, zero perda, Git, banco) e o `AGENTS.md` deste repositório.
- Clone oficial: `~/projetos/Fator_X_V2` (não trabalhe nele). Trabalho = worktree em `~/projetos/_worktrees/Fator_X_V2/<nome>` a partir de `origin/main`.

## Estado agora

- `main`: 23e84030c 02/12 18:56 fix(storage): upload deixa de pedir upsert, que o bucket não permite (#329)
- PRs abertos: 42
  - #277 chore(deps)(deps): bump react-router-dom from 7.18.6 to 7.18.7 in the react group — `dependabot/npm_and_yarn/react-ea8bbc1231` — aberto 2026-11-30
  - #278 chore(deps)(deps): bump @sentry/react from 11.15.0 to 11.19.0 in the sentry group — `dependabot/npm_and_yarn/sentry-fb8d197d46` — aberto 2026-11-30
  - #279 chore(deps-dev)(deps-dev): bump typescript-eslint from 8.73.0 to 8.74.0 in the dev-depende — `dependabot/npm_and_yarn/dev-dependencies-c52451c5ab` — aberto 2026-11-30
  - #280 chore(deps)(deps): bump pdfjs-dist from 6.2.108 to 6.5.438 — `dependabot/npm_and_yarn/pdfjs-dist-6.5.438` — aberto 2026-11-30
  - #281 chore(deps)(deps): bump vaul from 0.9.9 to 1.1.2 — `dependabot/npm_and_yarn/vaul-1.1.2` — aberto 2026-11-30
  - #304 fix(seguranca): identidade e orçamento nas 4 edges de IA restantes (etapas 023/030/031/033 — `claude/fix-identidade-orcamento-edges-ia-261202-1420` — aberto 2026-12-02
  - #305 fix(seguranca): a2a-server para de inventar credencial para executar tarefa (etapas 011/03 — `claude/fix-a2a-server-credencial-261202-1440` — aberto 2026-12-02
  - #307 fix(banco): migrations voltam a replicar do zero — destrava o Supabase Preview — `claude/fix-replay-migrations-particao-261202-1630` — aberto 2026-12-02
  - #308 fix(seguranca): fecha o cruzamento entre inquilinos em 3 edges (etapas 074/075/076) — `claude/fix-cruzamento-inquilino-edges-261202-1600` — aberto 2026-12-02
  - #310 fix(seguranca): kb-analyze-gaps valida a base e roteia o LLM pelo gateway (etapas 029/040) — `claude/fix-kb-analyze-gaps-escopo-gateway-261202-1245` — aberto 2026-12-02
  - #311 fix(custo): quick-agent-test roteia pelo gateway e fecha a lista de modelos (etapa 042) — `claude/fix-quick-agent-test-gateway-261202-1255` — aberto 2026-12-02
  - #312 fix(seguranca): skill-classify-llm resolve o workspace e recusa por orçamento (etapas 025/ — `claude/fix-skill-classify-orcamento-261202-1305` — aberto 2026-12-02
  - #313 chore(ci): cria o gate de dependências que separa runtime de dev (etapa 056) (rascunho) — `claude/chore-gate-dependencias-261202-1320` — aberto 2026-12-02
  - #315 fix(seguranca): cron-executor exige identidade e valida o destino (etapas 008/038) — `claude/fix-cron-executor-identidade-261202-1400` — aberto 2026-12-02
  - #318 fix(seguranca): slack-dlq-retry limita o usuário à fila do próprio workspace (etapa 017) (rascunho) — `claude/fix-slack-dlq-escopo-usuario-261202-1435` — aberto 2026-12-02
  - #323 fix(seguranca): embedder para de usar a chave paga de um cliente sorteado — `claude/fix-rag-embed-inquilino-261202-1400` — aberto 2026-12-02
  - #324 fix(seguranca): modo desenvolvimento deixa de poder abrir CORS em produção (rascunho) — `claude/fix-cors-dev-em-producao-261202-1410` — aberto 2026-12-02
  - #325 fix(seguranca): limite de corpo passa a contar bytes e a recusar content-length inválido — `claude/fix-limite-corpo-medido-261202-1420` — aberto 2026-12-02
  - #326 fix(seguranca): bitrix24-webhook autentica antes de consultar o banco (rascunho) — `claude/fix-bitrix-assinatura-antes-261202-1430` — aberto 2026-12-02
  - #327 fix(avaliacao): gravação de avaliação para de falhar em silêncio e confere o workspace — `claude/fix-eval-engine-inquilino-261202-1445` — aberto 2026-12-02
  - #328 fix(rag): rerank para de sortear o workspace que paga a conta (rascunho) — `claude/fix-rerank-workspace-determinista-261202-1455` — aberto 2026-12-02
  - #332 chore(pendencias): Int-003 já estava resolvida; fecha a metade que faltava da Int-005 (rascunho) — `claude/chore-pendencias-int003-int005-261202-1600` — aberto 2026-12-02
  - #335 feat(rbac): as 8 rotas de alto risco passam a exigir permissão (rascunho) — `claude/fix-rbac-rotas-alto-risco-261202-1600` — aberto 2026-12-02
  - #336 feat(rbac): separar as 25 rotas de settings.api_keys em três grupos (rascunho) — `claude/fix-rbac-api-keys-tres-grupos-261202-1615` — aberto 2026-12-02
  - #337 docs(qa): varredura de segredos no histórico completo do Git (etapa 005) (rascunho) — `claude/chore-varredura-segredos-261202-1630` — aberto 2026-12-02
  - #338 fix(rbac): um só resolvedor de workspace no front, e determinístico (rascunho) — `claude/fix-workspace-resolvedor-unico-261202-1650` — aberto 2026-12-02
  - #339 feat(conhecimento): a aba Busca passa a buscar de verdade (rascunho) — `claude/fix-busca-vetorial-real-261202-1705` — aberto 2026-12-02
  - #340 fix(agent-builder): o "% Prob. Hit" da memória era sorteado a cada render (rascunho) — `claude/fix-memoria-prob-hit-sorteada-261202-1720` — aberto 2026-12-02
  - #341 fix(agent-builder): o resumo da versão do prompt para de se dizer feito por IA (rascunho) — `claude/fix-prompt-resumo-falsa-ia-261202-1735` — aberto 2026-12-02
  - #342 feat(conhecimento): o painel de logs de ingestão passa a ler eventos reais (rascunho) — `claude/fix-logs-ingestao-reais-261202-1750` — aberto 2026-12-02
  - #343 feat(guardrails): o motor passa a ler a policy do agente, em vez de números fixos (rascunho) — `claude/fix-guardrails-le-policy-261202-1810` — aberto 2026-12-02
  - #344 fix(a2a): o Registro Global A2A listava zero agentes por filtrar status inexistente (rascunho) — `claude/fix-registro-a2a-status-261202-1830` — aberto 2026-12-02
  - #345 fix(a2a): o diálogo Agent Card abria vazio quando a geração falhava (rascunho) — `claude/fix-agent-card-erro-visivel-261202-1850` — aberto 2026-12-02
  - #346 fix(slack): salvar configuração de Slack para de duplicar linha e de falhar com 42P10 (rascunho) — `claude/fix-slack-upsert-sem-unique-261202-1910` — aberto 2026-12-02
  - #347 fix(multi-inquilino): os três pontos que resolviam workspace sem olhar o usuário (rascunho) — `claude/fix-workspace-sem-filtro-usuario-261202-1930` — aberto 2026-12-02
  - #348 chore(adr): revoga o ADR-004, que autorizava service contra tabela inexistente (rascunho) — `claude/chore-revogar-adr-004-261202-1950` — aberto 2026-12-02
  - #349 test(arquitetura): guard que barra edge function sem chamador — `claude/chore-guard-edge-sem-chamador-261202-2010` — aberto 2026-12-02
  - #350 fix(approvals): fila de aprovação crítica deixa de falhar em silêncio (etapa 208) (rascunho) — `claude/fix-fila-aprovacao-erro-engolido-261202-1835` — aberto 2026-12-02
  - #351 fix(notes): etiqueta de nota e rede de links deixam de ser gravadas no escuro (etapa 211) (rascunho) — `claude/fix-notes-service-erro-engolido-261202-1845` — aberto 2026-12-02
  - #352 fix(notebook): família notebook deixa de descartar o erro do banco (etapa 212) (rascunho) — `claude/fix-familia-notebook-erro-engolido-261202-1855` — aberto 2026-12-02
  - … +2
- Workflows quebrados na `main`: nenhuma issue [falha-main] aberta

## O que ficou dos chats antigos

- 2 chats auditados (0.22 GB). Branches e PRs deles: todos com destino conhecido no GitHub (entregues, abertos, ou fechados com motivo registrado).
- Tarefas abertas herdadas: 7 de segurança + 24 outras — NÃO VERIFICADAS (podem já estar feitas). Lista completa: `~/projetos/_docs/passagem/Fator_X_V2-BACKLOG-HERDADO.md`.

### Segurança herdada (verificar primeiro)

- Tornar edge contract test resiliente a secrets ausentes — quick-agent-test valida env após Zod; contrato pula com warning quando edge retorna [ENV-MISSING]; espelhar padrão VITE_SUPABASE_URL do ci.yml
- Tornar edge-contract_test resiliente a env ausente — Skip+warn quando edge responde 5xx por [ENV-MISSING]/secret_not_configured, espelhando padrão VITE_SUPABASE_URL do ci.yml; manter estrito quando env configurada
- Documentar intenção RLS das 18 tabelas sem policy — service_role-only vs client-exposed
- Configurar secrets de edge — DEEPSEEK_API_KEY/OPENROUTER_API_KEY/OPENCLAW_WEBHOOK_SECRET - valores reais nunca fornecidos; bloqueado ate usuario enviar
- Atualizar edge-deploy secrets — apply OPENROUTER_API_KEY, HERMES_API_KEY, HERMES_BASE_URL, OPENCLAW_WEBHOOK_SECRET; remover DEEPSEEK/LOVABLE
- Criar branch, commit e PR — claude/chore-llm-openrouter-hermes-261121-HHMM; regra 8 (secrets/workflow) = PR aberta aguardando dono
- Removendo edges mortas apply-fixes e seed-fix-rls — Ambas chamam rpc exec que nao existe no banco; script legado com CREATE POLICY USING(true) para authenticated = alavanca de bypass de RLS

## Primeira mensagem sugerida

```
Leia ~/projetos/_docs/passagem/Fator_X_V2.md. Antes de qualquer mudança: confira os PRs abertos e as falhas da main listadas,
depois verifique no código atual os itens de segurança herdados (feito / pendente / obsoleto, com evidência arquivo:linha).
Trabalhe só em worktree, um PR por tarefa, e feche cada resposta com 3 próximos passos.
```

## Verificação da segurança herdada (02/12, com prova)
4 FEITOS, 1 obsoleto. Pendentes: 2 tabelas com RLS sem policy (security_config, user_filter_preferences_old — fechadas, só documentar); faltam os secrets HERMES_API_KEY, HERMES_BASE_URL, OPENCLAW_WEBHOOK_SECRET (webhook OpenClaw devolve 500). Não verificado: edges apply-fixes/seed-fix-rls publicadas.
