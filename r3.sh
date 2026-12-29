cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git add -A
git commit -q -m "fix(llm-gateway): trava degradada barra a chamada em vez de liberar sem guardrail

Etapa 030 do Plano de IA (D-030): quando o guardrails deixa de responder,
o gateway respondia 200 servindo o pedido sem filtro. Agora recusa 503
guardrails_unavailable e so libera com GUARDRAILS_FAIL_OPEN=true ou
modo diagnostico explicito no corpo. A barreira fica antes do
callWithFallback para nao gastar chamada paga sem protecao.

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>"
git push -q -u origin HEAD:refs/heads/copilot/feat-hibernated-config-3001 2>&1 | tail -3
git log --oneline -1