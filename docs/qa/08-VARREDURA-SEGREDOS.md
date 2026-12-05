# 08 — Varredura de segredos no histórico completo do Git

**Etapa 005 do `docs/qa/04-PLANO.md`** (achados SEC-01, AUDIT-GAP-01). Executada em 02/12/2026.
Nenhum valor de credencial aparece neste documento — só **local, tipo e forma**, como a etapa manda.

## Veredito

**Nenhuma credencial de privilégio foi commitada na história deste repositório.** Varri **15.354 blobs**,
que é todo objeto de todo commit alcançável neste clone (7.394 commits, do primeiro de 2025-01-01 ao
`74161a0a` de 2026-12-02), com 14 famílias de formato de provedor e uma segunda passada por entropia.

| O que se procurou                                                                      | Achados                                                                 |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `service_role` do Supabase                                                             | **0**                                                                   |
| PAT do GitHub, token do Slack, chave da OpenAI/Anthropic/AWS/Google/Stripe/HuggingFace | **0**                                                                   |
| chave privada (RSA/EC/OpenSSH/PGP)                                                     | **0**                                                                   |
| URL de Postgres com senha                                                              | **0**                                                                   |
| JWT `role: anon` do Supabase                                                           | **13 blobs** (chave pública por desenho)                                |
| segredo de formato próprio, por entropia                                               | **1 real** (o `x-access-key` da `migrate-helper`) + 6 fixtures de teste |

## O `.env` commitado — o que de fato continha

`.env` esteve versionado de **2026-03-30** (`1a9bb208`) a **2026-07-25**, quando `67feed40`
("chore(security): remove committed .env and rotate keys") o removeu. O repositório é público desde
2026-05-11, então houve uma janela de exposição real de ~2,5 meses, e os blobs seguem na história para
sempre (remoção de arquivo não apaga história).

**O que havia nele: só chave `anon`.** Claims extraídas sem decifrar nem imprimir o token:

| projeto (ref)          | role   | expira     | onde                                                  |
| ---------------------- | ------ | ---------- | ----------------------------------------------------- |
| `fqdohnmgmtaycfwsioik` | `anon` | 2036-05-11 | 7 blobs (`.env`, migrations, `edge-contract_test.ts`) |
| `tdprnylgyrogbbhgdoik` | `anon` | 2036-04-05 | 3 blobs                                               |
| `tifbqkyumdxzmxyyoqlu` | `anon` | 2036-03-30 | 3 blobs                                               |
| `qdlnzopxrlsoljcrcmzv` | `anon` | 2036-07-23 | 1 blob                                                |

Três desses projetos são de bancos abandonados; só `qdlnzopxrlsoljcrcmzv` é o oficial
(`supabase/config.toml:1`). A chave `anon` é pública por desenho — vai no bundle do front, e `VITE_*` é
público (`AGENTS.md`). **Não é vazamento e não exige rotação.** O que a protege é a RLS, não o sigilo da
chave.

## O único segredo de verdade: o `x-access-key` da `migrate-helper`

A segunda passada (entropia) achou, em **3 versões** de `supabase/functions/migrate-helper/index.ts`, um
literal de **48 caracteres** atribuído a `access_key`. É o segredo da etapa 001: o header que fazia a
function devolver a `SUPABASE_SERVICE_ROLE_KEY` e a `SUPABASE_DB_URL` de `qdlnzopxrlsoljcrcmzv`.

**Estado hoje, medido em 02/12:**

- diretório `supabase/functions/migrate-helper` **não existe** no repositório;
- `supabase/config.toml` **não menciona** a function;
- `GET /functions/v1/migrate-helper` → **404, `reachable: false`** (medido pelo MCP do projeto).

Isso fecha as etapas **001** e **003**. Sobra referência só em dois lugares, nenhum ativo:
`.github/workflows/edge-prune.yml:18` (valor padrão do campo de entrada da própria ferramenta de poda) e
`inventario/estado/edges.json` (retrato de 2026-11-09, histórico).

**A etapa 002 continua necessária, e é sua.** O caminho de exposição não era o repositório conter a
`service_role`: era a `migrate-helper` **entregá-la** a quem mandasse o header, e o header estava legível no
arquivo, em repositório público. Qualquer pessoa que tenha feito isso entre 2026-05-11 e a remoção tem a
chave. Nada no histórico diz se aconteceu — o log de requisição desse período não está acessível daqui.
Rotação da `service_role` e da senha do banco é o que fecha, e é decisão de produção.

## Os 6 achados de entropia que não são segredo

Contexto mostrado com o valor substituído por `<REDIGIDO:len=N>`:

| arquivo                                                      | linha                                                                       |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `src/tests/nexus-complete-test-suite.test.ts`                | `const secret = '<REDIGIDO:len=18>';`                                       |
| `supabase/functions/test-runner/contract_test.ts`            | `token: "<REDIGIDO:len=22>",`                                               |
| `supabase/functions/test-runner/versioning_contract_test.ts` | `token: "<REDIGIDO:len=30>", // v1-only legacy field`                       |
| `src/tests/mega-test-suite.test.ts`                          | `const e = await encryptData({ api_key: '<REDIGIDO:len=29>' });`            |
| `src/tests/automation-services.test.ts`                      | `password` de 24 caracteres, em 5 versões do arquivo                        |
| `docs/qa/04-PLANO.md`                                        | falso positivo: é uma referência de linha em crase dentro da prosa do plano |

Todos em arquivo de teste, usados como entrada de teste. O de `webhook-headers.test.ts` que a primeira
passada marcou como `bearer-longo` é um JWT **truncado** de 44 caracteres (só o cabeçalho
`{"alg":"HS256",…`), sem payload nem assinatura — fixture, não token.

## Como foi feito, e o que esta varredura NÃO cobre

O plano pede `gitleaks` ou `trufflehog`. **Nenhum dos dois está instalado neste container, e baixar e
executar binário da internet foi recusado pelo classificador de permissão** — recusa correta. O caminho
alternativo usa só as ferramentas do próprio git:

1. `git cat-file --batch-all-objects --batch` → lê **todo** objeto do clone, inclusive blob de commit que
   depois apagou o arquivo. 15.354 blobs, pulando binário e arquivo acima de 4 MB.
2. Primeira passada: 14 regex de formato de provedor, com filtro de placeholder (`REPLACE_ME`, `<...>`,
   `your_key`, `example`).
3. Segunda passada: literal de 16+ caracteres atribuído a nome suspeito (`access_key`, `api_key`, `secret`,
   `token`, `password`, …) com entropia de Shannon ≥ 3,6 e 10+ caracteres distintos. **Esta passada foi
   validada contra o caso conhecido:** ela acha o `x-access-key` da `migrate-helper`, que a varredura por
   formato de provedor não pegaria.

**Limites, declarados:**

- **Formato desconhecido e baixa entropia escapam.** Um segredo curto, ou uma senha com cara de palavra, não
  é achado por nenhuma das duas passadas — nem pelo `gitleaks`, que também trabalha por formato e entropia.
- **Só o que está neste clone.** São 128 refs locais contra 46 branches no remoto, então a cobertura de
  branch é folgada; mas objeto alcançável apenas por ref apagada ou por `refs/pull/*` não foi baixado. Na
  `main` não há force-push (`allow_force_pushes: false`), o que limita esse buraco.
- **O caminho barato do plano não estava disponível:** `secret_scanning` depende da etapa 004 (sua decisão) e
  a API `/secret-scanning/alerts` é bloqueada pelo proxy desta sessão
  (`403 "Access to this GitHub API path is not permitted through this proxy"`). Quando a etapa 004 for
  feita, o GitHub varre sozinho e vale conferir o resultado contra este documento.
- **Não reescrevi histórico**, como a etapa manda: em repositório público `filter-repo` não apaga nada de
  verdade (forks, cache, archive da API guardam cópia) e a `main` exige histórico linear.

## O que isto muda

- Etapas **001** e **003**: fechadas, com medição de hoje.
- Etapa **005**: executada; o ponto cego de auditoria do histórico está fechado dentro dos limites acima.
- Etapa **002** (rotação da `service_role` e da senha do banco): **continua aberta e é sua** — o motivo não
  é o repositório, é a janela em que a `migrate-helper` entregava a chave.
- Etapa **004** (visibilidade do repositório e proteção de segredo): sua decisão; ligar o secret scanning dá
  uma segunda opinião automática e permanente sobre o que este documento mediu uma vez.
