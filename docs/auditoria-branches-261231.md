# Auditoria de branches — 31/12/2026

Branch padrão: `main` (única protegida), em `1df43fbbe713c7cae0ecd3fc65d3ea42f57b952a` durante as provas.
Inventário: 120 branches além da `main`, contando 1 que outro agente criou no meio da auditoria.

| Veredito | Quantidade |
| --- | --- |
| EXCLUÍDA | 57 |
| MANTIDA | 27 |
| ATIVA (commit há menos de 24h) | 36 |

Restaurar uma excluída: criar a branch de novo apontando para o SHA completo da tabela.

## Como foi provado

- **P1** — `git rev-list --count main..B` = 0. Nenhuma branch caiu aqui.
- **P2** — `git merge-tree --write-tree main B` devolve a mesma árvore da `main`: mesclar não acrescentaria nada.
- **HIST** — todo arquivo que sobrou é idêntico a uma versão que já existiu na `main` no mesmo caminho e foi substituída depois.
- **LINHA** — as linhas que só a branch tinha foram conferidas uma a uma contra a `main`; equivalente ou substituto citado.
- Migration no resíduo: conferida em `supabase_migrations.schema_migrations` de produção, só leitura. Edge function: conferida por `OPTIONS` no gateway.
- Antes de excluir: SHA remoto igual ao analisado, idade mínima 32h, sem PR aberta, não protegida.

Nome, título de PR e status "merged" não foram usados como prova.

## EXCLUÍDAS (57)

### P2: mesclar não mudaria um byte (12)

| Branch | SHA da ponta |
| --- | --- |
| `claude/chore-limite-processos-vitest-261227-1328` | `5d29c5d31672001955f3c79280ce77cb6be08251` |
| `claude/chore-move-documentos-261227-1455` | `df48d3a5f7bb0648f5b2f2624086c8362dc2f7e5` |
| `claude/feat-prompts-templates-0301-0100` | `b6e56116f854386c938082e7e9a7881f5f702cc0` |
| `claude/fix-contexto-banco-indisponivel-261223-0800` | `4fe142002691eb827fcd4578a19fe751fcbdafd1` |
| `claude/fix-crons-quebrados-261224-2200` | `45cdad205fae9391b07a0c3c6867bbc6a1e5c249` |
| `claude/fix-itens-docs-onda2-261227-1811` | `4665f6264f75c330e89b6b872a4a7360e3099a3d` |
| `claude/fix-itens-livres-261227-1719` | `cb998cbbeecb4053f768f78701e6f51ca1c98a45` |
| `claude/fix-tipos-carteira-261229-1108` | `ed23ca1286696a278eaa586d4b617c8af28b5b6f` |
| `claude/infra-vercel-sem-previa-261226-1840` | `34dd4f9ecbd5300841224904741958471118633f` |
| `copilot/chore-baseline-regras-removidas-301205` | `1f3334ef3de1319d09e26e7f4f83f46f7adf4207` |
| `copilot/chore-sonda-regras-soltas-30300330` | `73e794309a47447957b5f692eb98814e48b3f581` |
| `copilot/infra-prune-guarda-main-231223-2305` | `63915fc12114584e79ea4c436d399ebb53dde99c` |

### Resíduo 100% incorporado ou obsoleto (43)

| Branch | SHA da ponta | Prova |
| --- | --- | --- |
| `claude/feat-creditos-ia-261223-1545` | `d192ae3358c9f1c7fe9fced9731d4d09a369d032` | Substituída por `97505e662`: `llm-gateway/carteira.ts:69` e `:122`, usados em `llm-gateway/index.ts:625` e `:1332`; rotas `App.tsx:1063` e `:1073`. Migration `20261215234500` aplicada |
| `claude/feat-garimpo-lote1-261226-1545` | `c1112379033ac30ee41761650b5ea81c4c03848f` | Contida no commit `17efebc71`; `docs/garimpo/INVENTARIO.md` removido de propósito em `5ae32406b`; painel em `src/components/slo/SloToolFailuresPanel.tsx:8` |
| `claude/fix-busca-audio-codigo-261227-1800` | `8a379d72e8e5d5bb1560ee3b6dc9a77f465921f3` | Conteúdo em `aa76e08d8`; só difere o hash do manifesto gerado |
| `claude/fix-crm-policy-idempotente-0301-0010` | `98081e23c65867264a596644837634ca3b7a6fc1` | Migration idêntica na `main`; `docs/AUDITORIA-BRANCHES-2026-12-23.md` tem versão mais nova (`dd191c128`) |
| `claude/fix-edge-chaves-webhook-261226-1610` | `80fd2bf16e57154227c066a7ec6b7291762743cf` | LINHA: 0 linhas inéditas |
| `claude/fix-manifest-614-261223-0945` | `a513c968e650701e381b3fe76efdca8c3489d300` | HIST |
| `claude/fix-prune-snapshot-0301-0000` | `50d1ce408588f47414fa1a4447ec5b38fa0c061d` | Conteúdo em `2017b554a`; as 2 linhas restantes evoluíram em `scripts/db-drift-check.mjs:140` e `:212` |
| `claude/fix-publicacao-funcoes-aposentadas-261227-1255` | `80f69977141c9ad3e6208e255a75740345d42145` | HIST; conteúdo em `aa76e08d8` |
| `claude/fix-recupera-rpcs-orfas-0301-0700` | `f6d6f6ffd1ce4f7937da54a3e0bddc77ad518ea8` | Na `main` como `20261224090200` e `20261224090300`, aplicadas em produção |
| `copilot/feat-monitor-eventos-crm-261231` | `a5c211547f0584adf2fc70683ce730a2caecca0b` | Equivalente em `RoutingEventsMonitor.tsx:84-145` |
| `copilot/feat-porta-unica-agentes-241224-1030` | `a2c2a1b5ddbf64627c96442c27fdef085af19fdd` | Rota `/portal/agente` em `App.tsx:1081`, menu em `AppSidebar.tsx:111`; `agent-invoke` mais novo em `415bb0759` |
| `copilot/fix-painel-eventos-erro-261231` | `552a9e86ca6e665bf5e03a62ef23fbb6e9536ee0` | `Bitrix24WebhookPanel.tsx` removido de propósito em `dd191c128` |
| `copilot/fix-policies-parametros-ia-30300200` | `355156a07a5b2fe95f9621aa12cdbae1aa6cc229` | Mesmos comandos em `659ea99e7`; só comentários diferem; nenhuma policy restou em `ia_parametro` em produção |
| `copilot/infra-resgata-migrations-drift-231223-2320` | `fcece1ea086edd031a6ec832c915a29b7db1fda5` | LINHA: 0 linhas faltando; migrations aplicadas |
| `resgate/20261223/auditfix-untracked-344b780` | `344b780de584a050189c4d120a4d6254cf7ac3a4` | Só `deno.lock` gerado, ignorado em `.gitignore:59` |
| `resgate/20261223/auditfix-untracked-4a37ec5` | `4a37ec5b368ac8f6ec114eb0707f2702d6a9576b` | Idem |
| `resgate/20261223/fatorx-refs-heads-pr63-ed15292` | `ed1529291257bb995a394bdafd62fb0a0aff0054` | Versão já alcançada em `package.json:88` |
| `resgate/20261223/fatorx-refs-heads-pr65-9c35537` | `9c35537277b12ff94112aa1adc5cdd7a334489f6` | `main` mais nova em `package.json:101` |
| `resgate/20261223/fatorx-refs-heads-pr72-97406b0` | `97406b0d58cc5435129c069c0507755f35539ac2` | `main` mais nova em `package.json:152-173` |
| `resgate/20261223/fxbare2-refs-heads-pr72-1cdb39d` | `1cdb39dec869cc53672427c755dadd8ab2cf252f` | Idem |
| `resgate/20261223/fxbare3-refs-heads-pr72-1cdb39d` | `1cdb39dec869cc53672427c755dadd8ab2cf252f` | Idem |
| `resgate/20261223/invbare.git-refs-heads-pr72-1cdb39d` | `1cdb39dec869cc53672427c755dadd8ab2cf252f` | Idem |
| `resgate/20261223/fx2-refs-stash-da54318` | `da5431813722d6fcc26b19ed8f9a1baef5384c8b` | Idem |
| `resgate/20261223/wt-pr72-alteracoes-e718376` | `e7183763e0859697e2e661bed830bc808ccac7a8` | Idem |
| `resgate/20261223/fixmig-refs-heads-copilot-chore-conta-crm-261231-6b7c579` | `6b7c5792e706db2d9cb8ce7bf1e4738603395e94` | Diagnóstico temporário; resultado em `docs/qa/12-HEADS-ARQUIVADOS-AUDITORIA.md`; tela em `MigracaoCrmLegado.tsx:10` |
| `resgate/20261223/fixmig-refs-heads-copilot-chore-diag-arquitetura-261231-381d297` | `381d2975bea4d748f153f804625ebbb47cd51704` | Idem |
| `resgate/20261223/fx2-untracked-91c63ac` | `91c63ac22e91a8c85ed5b83aefb1892999c2f6ec` | Cópia exata do `ci.yml` de `8e722da77` e um workflow que só imprimia "probe ok" |
| `resgate/20261223/fxbare2-refs-heads-claude-probe-contexto-191126-1940-0199b7d` | `0199b7df173aad22df24c00466893f109d840628` | LINHA: 0 linhas inéditas; `contexto.yml` mais novo na `main` |
| `resgate/20261223/fxbare3-refs-heads-claude-probe-contexto-191126-1940-0199b7d` | `0199b7df173aad22df24c00466893f109d840628` | Idem |
| `resgate/20261223/invbare.git-refs-heads-claude-probe-contexto-191126-1940-0199b7d` | `0199b7df173aad22df24c00466893f109d840628` | Idem |
| `resgate/20261223/fxbare2-refs-heads-claude-probe-depreview-191126-1940-6584467` | `6584467e244151e925a4a56182a46d3363213a96` | Sonda temporária e versão antiga de `dependency-review.yml` |
| `resgate/20261223/fxbare3-refs-heads-claude-probe-depreview-191126-1940-6584467` | `6584467e244151e925a4a56182a46d3363213a96` | Idem |
| `resgate/20261223/invbare.git-refs-heads-claude-probe-depreview-191126-1940-6584467` | `6584467e244151e925a4a56182a46d3363213a96` | Idem |
| `resgate/20261223/fxbare2-refs-heads-contexto-5c808cd` | `5c808cd474a4f2cc0ef9338dc53e870c22653e22` | 27 commits só do robô; todos os arquivos existem mais novos em `contexto` |
| `resgate/20261223/fxbare3-refs-heads-contexto-5c808cd` | `5c808cd474a4f2cc0ef9338dc53e870c22653e22` | Idem |
| `resgate/20261223/invbare.git-refs-heads-contexto-9c4e00a` | `9c4e00a9d5d5ce6b15576d04c0d67fca014eb3d5` | Ancestral de `5c808cd` |
| `resgate/20261223/fxbare2-refs-heads-master-5d4896d` | `5d4896d2ffcfaf7092c4c5e3b5e2a4845a781f19` | HIST: 1023 de 1023 arquivos |
| `resgate/20261223/fxbare3-refs-heads-master-5d4896d` | `5d4896d2ffcfaf7092c4c5e3b5e2a4845a781f19` | Idem |
| `resgate/20261223/invbare.git-refs-heads-master-5d4896d` | `5d4896d2ffcfaf7092c4c5e3b5e2a4845a781f19` | Idem |
| `resgate/20261223/invbare.git-refs-heads-pr6-9868cf2` | `9868cf2aef266e66892b3e789e928e9544ce3dba` | `webhook-receiver` reescrito: repetição barrada em `index.ts:193-222`; limite de 10 MB em `_shared/validation.ts:12`; `_shared/idempotency.ts:33` |
| `resgate/20261223/lote-orfao-NAO-COMMITADO-bb5ddc8` | `bb5ddc8b4df20fdcf91204d61950416177894713` | Resgatada em `dd191c128`; `CredentialVaultPanel.tsx:131-168`, `CanaryDeploymentsPage.tsx:269-308` |
| `resgate/20261223/lote-orfao-untracked-17f6cff` | `17f6cff98987d7fbddc1b8771024d2a13aa09ef6` | Resgatada em `dd191c128`; `contratoEdge.ts:113-122` |
| `resgate/20261223/migracoes-NAO-COMMITADO-6e5ddf4` | `6e5ddf402800627f8400389ada6cbf7d4f920eba` | Resgatada em `dd191c128`; `ComplianceFrameworks.tsx:54-55` |

### Tinham uma correção pendente, trazida pela PR #764 (2)

| Branch | SHA da ponta | Prova |
| --- | --- | --- |
| `resgate/20261223/fixmig-refs-heads-claude-feat-prompts-templates-0301-0100-8b8136c` | `8b8136c05ab8ac8466d7abfdc58754bb26376620` | A consulta de permissões por coluna de `scripts/supabase_snapshot/snapshot.py` entrou pela #764; o resto do arquivo é mais novo na `main` (`2017b554a`) |
| `resgate/20261223/fixmig-stash-1--894eb47` | `894eb47b24b983e49e4ba8b7ad0f584015afa416` | Idem; a parte do `psql` está em `scripts/db-drift-check.mjs:120-145` |

## MANTIDAS (27)

| Branch | SHA | O que falta na `main` |
| --- | --- | --- |
| `claude/ci-alertas-lint-inventario-261227-1748` | `ba8673d68` | Regra de CI e lint; assunto da PR aberta #749 |
| `claude/feat-agenda-cadencias-261227-1655` | `4dd78c84a` | Agendamento que liga envio automático (`20261228500600`), não aplicado; assunto das #733 e #751 |
| `claude/feat-garimpo-v1-261227-1510` | `f4e746339` | Gravador forense (`_shared/forensicSnapshot.ts`, `ConferirCadeiaForense.tsx`); contido nas PRs abertas #753 e #755 |
| `claude/feat-garimpo-modelos-261227-1525` | `5b7fa4198` | Grande, cerca de 997 arquivos com resíduo |
| `claude/fix-garimpo-lote2-soma-261227-1409` | `e40472749` | Grande; contida em `garimpo-modelos` |
| `claude/fix-garimpo-lote2-261227-1211` | `c88831ce9` | Grande; contida em `garimpo-lote2-soma` |
| `claude/fix-fold-582-conflito-ci-261223-1100` | `607d8796c` | Grande: 92 arquivos, 941 linhas inéditas |
| `claude/fix-itens-docs-261227-1410` | `ad690f3e7` | Grande: 259 arquivos, 4032 linhas inéditas |
| `claude/fix-pos-revisao-db-261227-1345` | `f22fa23e7` | Grande: 81 arquivos, 1536 linhas inéditas |
| `claude/fix-quebrados-funcoes-261227-1639` | `b78474e2e` | 1 linha em `src/test/edge-grava-coluna-que-existe.test.ts:13`; já está na PR aberta #755 |
| `claude/fix-recupera-edges-agent-invoke-0301-0400` | `c6e8ea4c9` | `scripts/edge-deploy/legacy-functions.json` com as funções do Bitrix24; decisão de infra |
| `resgate/20261223/fold607b-NAO-COMMITADO-c98adb6` | `c98adb6da` | Mesmo arquivo e mesma decisão |
| `copilot/infra-restaura-crm-bitrix-sync-231223-2310` | `c23d18f2e` | `orphan_allowlist` lida em `check-remote-deploy.mjs:51`; mesma decisão |
| `copilot/infra-aposenta-bitrix-fatorx-261224-0000` | `6edf50d3e` | Remoção total do Bitrix24, 36 arquivos; fora de escopo |
| `copilot/feat-hibernated-config-3001` | `79a61a5aa` | Contida na PR aberta #755 |
| `copilot/feat-onda2-design-261225-2100` | `fd65ba7e2` | PR aberta #656, grande |
| `copilot/feat-onda3-design-261225-2130` | `68a86ab17` | PR aberta #657, grande |
| `copilot/feat-onda4-design-261226-1930` | `36a76a0c3` | PR aberta #659, grande |
| `resgate/20261223/fixmig-refs-stash-3f9b599` | `3f9b59965` | 4 testes e a ação `crm_action` do motor de workflow; rodados na `main`: 17 de 18 falham, porque a funcionalidade não existe lá |
| `resgate/20261223/fxbare2-refs-heads-pr19-resolved-b9b20cb` | `b9b20cbf6` | Acessibilidade e tipagem: 221 arquivos, 1021 linhas inéditas |
| `resgate/20261223/fxbare3-refs-heads-pr19-resolved-b9b20cb` | `b9b20cbf6` | Cópia, mesmo SHA |
| `resgate/20261223/invbare.git-refs-heads-pr19-resolved-b9b20cb` | `b9b20cbf6` | Cópia, mesmo SHA |
| `resgate/20261223/wt-pr19-alteracoes-12cb114` | `12cb11409` | Mesmo trabalho, 1 commit à frente |
| `automation/inventario-estado` | `ed9bdb1f5` | Robô: branch fixa de `inventario-estado-semanal.yml:101` |
| `dependabot/npm_and_yarn/dev-dependencies-37304acab1` | `a722eea63` | Robô, PR #696 |
| `dependabot/npm_and_yarn/radix-11e2de15d2` | `2df4c1635` | Robô, PR #695 |
| `dependabot/npm_and_yarn/supabase-988e27ef25` | `2b0a5e3c5` | Robô, PR #693; também ativa |

## ATIVAS (36): não tocadas

SHA às 11h50 UTC; podem ter avançado depois.

| Branch | SHA | PR aberta |
| --- | --- | --- |
| `automation/graphify` | `60ee49ba2` | #754 |
| `claude/feat-concorrentes-monitorados-261230-0940` | `26f236dee` | |
| `contexto` | `4cc080789` | |
| `copilot/chore-conferencia-igual-main-301230-1544` | `d51c15069` | |
| `copilot/chore-divide-706-301230-2200` | `fa37492bd` | |
| `copilot/chore-fecha-conflito-706-301230-1830` | `d98f69d72` | |
| `copilot/chore-garimpo-inventario-ent-311230-0300` | `5b1741203` | |
| `copilot/feat-cadastro-segundo-fator-311230-0300` | `167ccdf02` | |
| `copilot/feat-ci-e-ia-fila-311231-0300` | `314df51cf` | #753 |
| `copilot/feat-concorrentes-ligados-301230-2200` | `ea7a8dda2` | |
| `copilot/feat-cota-e-saude-ia-311231-0215` | `d997c9d7d` | #750 |
| `copilot/feat-crm-mcp-datahub-311201-0600` | `1da6fa661` | #745 |
| `copilot/feat-descontinuacao-contrato-0301` | `df47fd443` | #706 |
| `copilot/feat-e101-barrar-segredo-no-gateway-311230-2230` | `d89aa953e` | |
| `copilot/feat-fatia1-tela-311101-0500` | `2b3cbe25c` | |
| `copilot/feat-fatia2-grupoA-311101-0700` | `f918e9b52` | #757 |
| `copilot/feat-fatia2-grupoB-311101-0730` | `7118a4017` | #758 |
| `copilot/feat-fatia3-login-2fa-311101-1200` | `00cd5b8f1` | #762 |
| `copilot/feat-garimpo-cadencias-cron-301230-1745` | `48b1b213e` | |
| `copilot/feat-hibernacao-e-wizard-311101-0400` | `8c9883337` | #755 |
| `copilot/feat-lote1-seguranca-e-ia-311231-0245` | `a93e60312` | #752 |
| `copilot/feat-mfa-admin-sem-banco-311231-0400` | `4c2ab6de2` | |
| `copilot/feat-radar-e-lotes-311231-0225` | `020f9f36a` | #751 |
| `copilot/feat-radar-fontes-lista-311201-0930` | `9b8ed1b02` | |
| `copilot/feat-republica-756-311231-1130` | `b1939ae4f` | #763 |
| `copilot/feat-segredo-garimpo-e-ci-311231-0205` | `cf6305800` | #749 |
| `copilot/fix-755-eslint-110101-1000` | `dccf7ce2e` | |
| `copilot/fix-banco-lote3-sem-repeat-733-311231-0000` | `3f4263d4c` | |
| `copilot/fix-fatia1-guards-311101-0900` | `9a4359392` | |
| `copilot/fix-pausa-expurgo-login-261230-1455` | `38464c203` | #729 |
| `copilot/fix-preco-teto-ia-301207` | `2766c0912` | |
| `copilot/fix-rls-carteira-self-301230-1710` | `ad1a485cb` | |
| `copilot/fix-volta-sem-visitante-311230-0500` | `c6efe4f75` | |
| `copilot/infra-banco-lote1-301230-2200` | `c1c43dca8` | #733 |
| `copilot/infra-banco-lote3-301230-2200` | `d1a471caf` | |
| `copilot/infra-cron-cadencia-sozinho-301230-2300` | `fda34d65b` | |

## Criadas nesta auditoria

| Branch | PR | Para quê |
| --- | --- | --- |
| `claude/fix-snapshot-grants-timeout-261231-0847` | #764 | Traz a correção pendente das duas branches de resgate |
| `claude/chore-auditoria-branches-261231-0855` | a deste arquivo | Este relatório |

As duas são apagadas no merge.

## Achados fora de escopo

1. A publicação das edge functions fica vermelha: `bitrix24-api`, `bitrix24-oauth` e `bitrix24-webhook` saíram do repositório mas seguem no ar, e `edge-deploy.yml` falha no passo "Deploy real confere com o manifesto" (runs 52819409963, 52759414761 e 52548408639). As 90 funções do repositório são publicadas normalmente.
2. O retrato diário do banco saía sem a seção de permissões, por tempo esgotado. Tratado na #764.
3. As branches `pr19` guardam o mesmo trabalho em quatro lugares, e as três de `garimpo` estão contidas umas nas outras: decidido o destino de uma, as demais saem juntas.
