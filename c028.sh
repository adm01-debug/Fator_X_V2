cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git add -A
git commit -q -m "feat(llm-gateway): plano de contingencia com reserva local (etapa 028)

Quando todos os provedores falham a porta nao cai em cima de quem chamou:
entrega a reserva local, deterministica, sem chamar modelo e com custo zero,
marcada com reserva=true e provider=reserva_local para o chamador saber que
aquilo nao veio do provedor. Cobre provedor fora do ar, nenhum configurado,
credito esgotado e trava degradada. Desliga so com LLM_RESERVE_DISABLED=true.

Ensaio em deno test (6 casos, sem rede e sem gasto).

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>"
git push -q origin HEAD:refs/heads/copilot/feat-hibernated-config-3001 2>&1 | tail -3
git log --oneline -1