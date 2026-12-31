# Guardas de CI que dependem de `.github/workflows` — aguardando o dono

Estes três scripts vieram da entrega #753 e **não podem rodar sem a mudança de fluxo do GitHub**
(que é da fatia 4, decisão do dono). Ficam preservados aqui, sem rodar no CI, até o dono aceitar
a fatia 4.

| Arquivo | O que exige do fluxo | Situação hoje |
|---|---|---|
| `check-eslint-protegidas.mjs` + `.unit.mjs` | que `ci.yml` chame `node scripts/ci/check-eslint-protegidas.mjs` | o `ci.yml` atual não chama nenhum step com esse comando (nem existe o job) |
| `ci-workflow.unit.mjs` | que `notify-failure`/`resolve-ci-failure` esperem **todos** os jobs e que o job `lighthouse` se chame `Lighthouse CI` | o `ci.yml` atual tem `load-test`/`openapi-sync` fora do `needs` e o job `lighthouse` sem esse `name:` |

Os testes rodavam dentro de `Testes dos próprios guards`, e por isso reprovavam a fatia 1 mesmo
ela não tocando em fluxo nenhum. Movidos para cá em 01/01/2027.

Para religar: o dono aprova a fatia 4 (mudança em `.github/workflows`), estes arquivos voltam para
`scripts/ci/` e os testes voltam a rodar no gate.
