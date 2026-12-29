cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git add -A
git commit -q -F - <<'MSG'
feat(ia): registro de consumo que falha derruba a chamada

Etapa 023. As escritas de consumo (usage_records, carteira de creditos,
agent_usage) logavam a falha e seguiam: o provedor cobrava, o gasto nao
entrava na carteira nem na trilha, e ninguem ficava sabendo. O dono foi
explicito — se o registro falhar, a chamada falha.

- recordUsage passa a devolver a lista de falhas.
- no caminho HTTP a resposta vira 500 `audit_failed`, com o gasto que ficou
  sem trilha no corpo, para o dinheiro nao sumir.
- em streaming, onde os eventos ja foram entregues, avisa no log em vez de
  apagar o que o cliente leu.

Verificado: suite 534/534 arquivos e 4992 testes verdes; tsc limpo;
deno check limpo; 4 testes novos.

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>
MSG
git push -q -u origin HEAD:refs/heads/copilot/feat-hibernated-config-3001 2>&1 | tail -3
git log --oneline -1