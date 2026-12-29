cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git checkout ad690f3e7 -- .impeccable/hook.cache.json
git add -A
git commit -q -m "feat(fold): resgata 72 arquivos de conteudo real da orfa ad690f3e7

Telas (experimentos, traces, tools, CRM, slack, workflows), servicos
(teams, cost, guardrails, health, oracle) e edges (rate-limiter, crm-enrich,
rag-embed-v2, health-check) com implementacoes que o HEAD nunca teve.
Inclui edgeFunctionNames.ts (scheduleTarget passou a importa-lo) e os campos
tier/expires_at de MemoryEntry.

Verificado: npx tsc -p tsconfig.app.json sem erros.

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>"
git log --oneline -1