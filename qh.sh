cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
npx tsc -p tsconfig.app.json --noEmit 2>&1 | tail -5
git add -A
git commit -q -F - <<'MSG'
feat(ia): teto de tempo por tipo de chamada na porta de modelo

Etapa 037. Havia um 60 s fixo para toda chamada: texto travado segurava o
usuario 60 s sem aviso e imagem legitima podia estourar. O teto agora vem do
tipo — texto 45 s, voz 60 s, imagem 90 s — e o chamador so encolhe, nunca
estica. Erro final sem provedor na cadeia passa a dizer isso, em vez de
"Todos os 0 provedores falharam".

Verificado: 4 testes novos verdes; deno check limpo; tsc limpo.

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>
MSG
git push -q -u origin HEAD:refs/heads/copilot/feat-hibernated-config-3001 2>&1 | tail -3
git log --oneline -1