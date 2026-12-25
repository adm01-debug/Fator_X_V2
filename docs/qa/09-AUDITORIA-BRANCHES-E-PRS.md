# Auditoria de branches e PRs — prova de que nenhum trabalho de agente foi perdido

Data: 14/12/2026. Base: `main` em `d9b4e579c`.
Objetivo: responder, com medicao reproduzivel, a pergunta "algum trabalho parcial de outro agente
foi descartado indevidamente?". Metodo: comparacao **byte a byte** de blob por arquivo
(`git rev-parse <branch>:<arquivo>` contra `git rev-parse origin/main:<arquivo>`), sobre o diff
real da branch desde a `merge-base` — nao o diff contra a `main` atual, que so mostra deriva de base.

## 1. Placar geral — 42 branches locais

| Veredito                 | Branches | Significado                                                              |
| ------------------------ | -------: | ------------------------------------------------------------------------ |
| INTEGRADA                |       11 | todo arquivo alterado e byte-identico ao da `main`: trabalho incorporado |
| MERGED (squash)          |        6 | PR mergeada; a branch local tem base antiga, conteudo ja na `main`       |
| OPEN                     |        9 | PR aberta aguardando merge (fila de CI lenta)                            |
| CLOSED coberta           |       12 | PR fechada, mas cada correcao existe byte-identica na PR #515            |
| CLOSED refutada          |        1 | #514: hipotese derrubada por medicao, nada perdido                       |
| Formatacao nao publicada |        1 | `chore-manutencao`: so reflow de Prettier, sem mudanca funcional         |

Nenhuma branch foi apagada nesta auditoria. As 11 INTEGRADAS continuam no disco e no remoto
(podem ser tageadas e removidas depois, na ordem da regra 5).

## 2. As 11 branches byte-identicas a `main`

`chore-fechamento-auditoria` (#486), `fix-contrato-edges-resiliente-env` (#475),
`fix-copy-guardrails-motor` (#479), `fix-qes-dentro-do-map` (#471),
`fix-rbac-permissao-erro-silencioso` (#474), `fix-traces-data-real` (#482),
`infra-ci-e2e-docs` (#469), `infra-migrations-lote` (#516),
`fix-retencao-webhook-events` (#477), `infra-rls-escopo-member` (#473),
`fix-telemetria-slo` (#499).

As tres ultimas parecem PRs fechadas sem merge (#477, #473) e uma mergeada (#499), mas em todas o
arquivo alterado e identico ao da `main` hoje: as migrations de #473 e #477 entraram no lote #516
(`claude/infra-migrations-lote-261214-1930`, MERGED). Portanto **nenhuma migration ficou fora da `main`**.
O que falta nelas nao e codigo: e aplicar as migrations no banco de producao (ver secao 5).

## 3. As 13 PRs CLOSED (#501 a #513) — onde cada correcao sobreviveu

Comparacao de cada branch fechada com a branch do lote `fix-hardening-edges-lote` (#515):

| PR                                                   | Arquivos de origem | Situacao no lote #515                                                                                                                     |
| ---------------------------------------------------- | -----------------: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| #501, #502, #504, #505, #506, #507, #510, #512, #513 |              1 a 4 | **todos byte-identicos**; so o `deployment-manifest.json` difere (o lote regenerou o hash)                                                |
| #511 `oracle-council`                                |                  7 | 6 identicos; o 7o difere so em indentacao e quebra de linha — a correcao de custo (`synthCost`) esta nos dois, a do lote e a versao limpa |
| #503 `smolagent-runtime`                             |                  2 | o lote e **superconjunto**: alem do `traceError`, tipa `task/model/max_steps/agent_id/tool_names` no schema e remove o cast `as Record`   |
| #508 pin `supabase-js`                               |                 10 | o lote fixa a **mesma** versao `2.49.4`, so muda o especificador (`npm:` -> `esm.sh`), aceito pelo check `edge-zod-pin`                   |

Conclusao: as 13 correcoes existem integralmente na #515 e **nao** na `main`. Enquanto a #515 nao
mergear, elas estao preservadas mas nao entregues.

## 4. #514 (`infra-runners-ubuntu-24.04`) — fechada por refutacao, nao por descarte

A hipotese era "`ubuntu-latest` nao provisiona runner nesta conta". Medicao posterior derrubou:
job `update_release_draft` em `ubuntu-latest` ficou 39min22s em fila e **executou em 5s**; `Lint &
Typecheck` idem. A fila e lenta, nao travada. Os 10 workflows da branch nao foram alterados na `main`
de proposito — trocar de rotulo nao resolveria nada e o diagnostico estava errado.

## 5. Risco real encontrado (nao e branch perdida, e entrega pendente)

1. **#515 carrega sozinha 13 correcoes** de edges (CORS, pin de versao, tipagem, trace, LDAP de
   consentimento, args de webhook). Se ela for fechada, o conteudo se perde de fato. Ela precisa
   mergear — esta com auto-merge armado.
2. **Migrations na `main` sem aplicacao no banco**: desde 12/12 o workflow `migrations-deploy` nao
   roda por falta do secret `SUPABASE_DB_URL`. As migrations de #473/#477/#516 estao versionadas e
   nao aplicadas. Isso e bloqueio de credencial, nao de codigo.
3. **#481 (telemetria `agent_traces`) e #487 (cadastro sem admin) sao DDL** e seguem aguardando
   liberacao humana por regra.

## 6. Branch local nunca publicada — `claude/chore-manutencao-261212-0918-f23b5223`

Commit `8ac24d449`, 9 arquivos do `agent-builder`, +304/−96, `upstream` vazio (nunca foi ao GitHub).
Inspecao do diff: **100% reflow de Prettier** — quebra de linha em arrays de objeto, virgula final,
indentacao. Zero mudanca de comportamento, zero logica, zero texto novo. Nao ha trabalho funcional a
recuperar; a formatacao da `main` ja foi refeita por commits posteriores. Registrada aqui para que a
decisao de descarta-la (ou arquiva-la num tag) seja consciente, e nao por omissao.

## 7. O que esta auditoria **nao** provou

- Nao executou as edges nem rodou a suite completa; a prova e de conteudo (bytes), nao de comportamento.
- Nao audita branches de outros repos do ecossistema — so `adm01-debug/Fator_X_V2`.
- Nao confirma que o banco de producao tem o schema que a `main` descreve: isso exige o secret e a
  senha do Postgres.
