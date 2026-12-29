cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git add -A
git -c user.name="Copilot" -c user.email="223556219+Copilot@users.noreply.github.com" commit -q -m "fix(garimpo): mescla a orfa com as melhorias da branch e fecha a suite inteira

- guardrails-engine: mantida a versao da orfa (toxicity compartilhado, log_only
  auditado) e restaurada a pontuacao de injecao em fracao, que e o contrato dos
  DEFAULT_RULES; a escala aditiva fazia um 'jailbreak' citado bloquear
- ForensicSnapshotsPage: JanelaAviso recebia os elos encadeados em vez das linhas
  carregadas, entao a janela nunca avisava nem deixava carregar mais
- ConferirCadeiaForense: texto 'Integra: N' num unico no, para leitor de tela
  e teste enxergarem a frase inteira
- DashboardPage, AgentAlertsPage, PublicForumPage: adotada a versao da orfa, que
  tem QueryErrorState, refetch e os estados de carregando/vazio
- testes: mocks de client e o thenable do builder tipados

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>"
git log --oneline -1
git push -q origin HEAD 2>&1 | tail -3
git status --short | head -5