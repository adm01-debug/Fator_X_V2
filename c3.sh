cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git add -A
git -c user.name="Copilot App" -c user.email="223556219+Copilot@users.noreply.github.com" commit -q -F - <<'MSG'
fix(edges,servicos): fecha as suites abertas apos o resgate da orfa

- rate limit global (sharedRateLimitResponse) em audio-transcribe,
  doc-parse, doc-ocr, text-to-speech, image-analysis e
  agent-workflow-runner; antes so havia o contador por isolate
- alertRulesService: RLS negando sem cache agora lanca em vez de
  aparecer como "nenhuma regra"
- deploymentsService: erro na consulta de canais propaga
- webhook-receiver: adota a versao da orfa (status "received" +
  dispatched:false); nao marca "processed" sem disparar o alvo
- AgentOrchestrationPage: falha anterior da fila de gravacao fica
  visivel no console em vez de sumir
MSG
git log --oneline -1
git status --short | head -3