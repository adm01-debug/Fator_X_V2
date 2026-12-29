cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git add -A
git commit -q -F - <<'MSG'
feat(ia): cache, idempotencia e barreira de segredo na porta de modelo

O portao de modelo era o unico ponto que cobra do provedor e nao tinha
memoria: pedido reenviado por retry virava duas cobrancas, e pergunta
repetida pagava de novo.

- etapas 032/056: resposta guardada em idempotency_keys por usuario
  (chave do chamador) ou por workspace (hash do conteudo). Cache pulado
  em streaming, temperatura acima de 0.3 e conversa com historico.
- etapa 031: so segredo (senha, chave, JWT, cartao) e barrado antes do
  provedor. CPF, CNPJ, telefone e e-mail passam REAIS, como o dono
  decidiu (D21/D242). A mascara do dado do cliente virou opcao por
  agente via `mascarar_pii` (D115).
- etapa 027: coberto por teste — teto por pessoa na tabela
  compartilhada, excesso com 429 e mensagem clara.

Verificado: suite 531/531 arquivos e 4977 testes verdes; tsc limpo;
deno check limpo; 13 testes novos (6 de cache, 7 de segredo/limite);
208/208 nos arquivos de gateway e guardrails.

Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>
MSG
git push -u origin HEAD:refs/heads/copilot/feat-hibernated-config-3001 2>&1 | tail -5
git log --oneline -1