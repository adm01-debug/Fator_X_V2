# Auditoria de funcionalidades planejadas × código real — resumo

> **Retrato histórico — 2026-11-28, HEAD `f58e5b0`.** Os status desta auditoria foram medidos antes da
> execução do plano `docs/qa/04-PLANO.md`. O estado atual de cada etapa está em
> `docs/qa/05-PROGRESSO.md` (317 etapas marcadas, só a 002 — rotação de credencial — segue aberta por
> depender do dono). Não reimplemente o que aparece como NÃO FEITA aqui sem conferir o código: boa parte
> foi fechada depois desta medição.


**Data:** 2026-11-28 · **Base:** `main` `f58e5b0` · **Método:** leitura estática do código (somente leitura).

Foram extraídas dos documentos do repositório todas as funcionalidades, módulos e funções prometidas ou
planejadas. Cada uma foi conferida no código atual pela cadeia completa: rota → tela → service/hook → edge
invocada → tabela/RPC em migration → sem mock, `Math.random`, `setTimeout` fingindo resposta, TODO ou
sucesso falso → contagem prometida bate.

O banco de produção (`qdlnzopxrlsoljcrcmzv`) **não foi consultado**. A única prova de produção usada é a de
`docs/banco/estado-verificado.md` (2026-11-27). "IMPLEMENTADO" aqui significa **o fio de código está ligado**,
não "em uso em produção".

## Placar

| #   | Domínio                              | Não implementado | Parcial | Implementado |            Total | Detalhe                                                                |
| --- | ------------------------------------ | ---------------: | ------: | -----------: | ---------------: | ---------------------------------------------------------------------- |
| 01  | Construção de agentes e Skills       |               22 |      69 |           31 |      122 (+3 NV) | [01-agentes-skills.md](01-agentes-skills.md)                           |
| 02  | Inteligência & Modelos               |               20 |      50 |           16 |       86 (+5 NV) | [02-inteligencia-modelos.md](02-inteligencia-modelos.md)               |
| 03  | Memória & Conhecimento               |               17 |      34 |           14 |               65 | [03-memoria-conhecimento.md](03-memoria-conhecimento.md)               |
| 04  | Dados & Integrações                  |               19 |      24 |           19 |               62 | [04-dados-integracoes.md](04-dados-integracoes.md)                     |
| 05  | Workflows, Automação e Avaliação     |               19 |      27 |           12 |               58 | [05-workflows-automacao-eval.md](05-workflows-automacao-eval.md)       |
| 06  | Observabilidade & Resiliência        |               11 |      30 |           18 |               59 | [06-observabilidade-resiliencia.md](06-observabilidade-resiliencia.md) |
| 07  | Segurança, Governança & Compliance   |               13 |      31 |           20 |               64 | [07-seguranca-compliance.md](07-seguranca-compliance.md)               |
| 08  | Deploy, Plataforma e backlogs gerais |               15 |      32 |           40 |       87 (+3 NV) | [08-deploy-plataforma-backlogs.md](08-deploy-plataforma-backlogs.md)   |
|     | **Total de funcionalidades**         |          **136** | **297** |      **170** | **603** (+11 NV) |                                                                        |

NV = não verificável daqui (env do Vercel, runtime Deno, cron em produção). Há sobreposição pequena entre
domínios (ex.: Credential Vault, A/B de prompts e sandbox aparecem em mais de um), por isso o total é
aproximado.

**Leitura de negócio:** de cada 10 funcionalidades que os documentos prometem, ~2 não existem, ~5 existem pela
metade ou são encenação, e ~3 estão com o fio ligado.

### Plano de correção `docs/qa/04-PLANO.md` — [09-plano-qa.md](09-plano-qa.md)

- O plano diz "300 etapas", mas só tem **62 etapas (todas da Onda 1) + 10 de backlog**. As ondas 2+ não foram escritas.
- Das 72: **3 feitas** (003, 046, 053), **2 parciais** (018, 028), **63 não feitas**, 4 só verificáveis no painel.
- Pendências de `docs/pendencias/_*.md` (32): 14 feitas, 7 parciais, 6 não feitas, 4 não verificáveis, **1 regressão**
  (`workspace_secrets.key_value` voltou em texto claro em `supabase/migrations/20261121110000_restore_workspace_secrets_key_value.sql:13`, contra a RN-4).

## Os achados mais graves (todos com evidência no arquivo do domínio)

### Segurança — vazamento real possível

1. `lgpd-manager` aceita qualquer `target_user_id` (`supabase/functions/lgpd-manager/index.ts:52`) e só confere dono/admin no `delete_data` (`:111-127`): qualquer usuário logado exporta, anonimiza ou muda consentimento de outra pessoa (07).
2. Credential Vault cifra com chave derivada de texto fixo dentro do JS público (`src/services/credentialVaultService.ts:31-43`): quem abre o site decifra o cofre (05, 07).
3. `datahub-mcp-server` `run_query` aceita qualquer tabela com `service_role` (`supabase/functions/datahub-mcp-server/index.ts:214-229`), inclusive `workspace_secrets` em texto claro (04).
4. Deploy das edges ainda com `--no-verify-jwt` (`scripts/deploy-edge-functions.sh:23`); `rag-embed-backfill`, `cost-calculator`, `a2a-server` sem autenticação real (09).
5. 2FA só no cadastro: o login nunca pede o código; bloqueio por tentativas morto no servidor (07).
6. `memory-manager` apaga memória de qualquer workspace por id; `kb-analyze-gaps` lê `oracle_history` de todos os tenants (03).

### Funcionalidades centrais que não funcionam

7. **Workflows:** o canvas salva 5 nós fixos com arestas `source/target`; o motor espera `from/to` (`supabase/functions/workflow-engine-v2/index.ts:24-28`) → executa 0 nós e marca "completed"; fallback finge execução no LLM (05).
8. **Agendamento/fila:** nenhum `pg_cron` nem workflow chama `cron-executor`, `queue-worker` ou `synthetic-runner`; `cron-executor` marca sucesso sem executar alvo `workflow`/`agent` (05).
9. **Chat com agente ignora o Builder:** prompt, versão ativa e skills não chegam ao `llm-gateway` (`src/pages/ChatWithAgentPage.tsx:272`); agentes não consultam memória nem base de conhecimento (01, 03).
10. **Oráculo:** o peer review monta as respostas (`supabase/functions/oracle-council/index.ts:271`) mas nunca as envia ao revisor; sem chave própria, todo modelo vira DeepSeek enquanto a tela mostra "GPT-4o/Claude/Gemini" (02).
11. **Alertas:** detectores gravam `security_alerts` sem `workspace_id` (somem do painel) e com severidade `warning`/`info`, que o CHECK recusa (`supabase/migrations/20260522143137_*.sql:26`); o disparo para Slack nunca acontece; SLO e cards de WAL/rollback revogados de `authenticated` (`supabase/migrations/20260905140000_security_hotfix_validation.sql:38`) (06).
12. **Integrações:** Bitrix24 OAuth nunca conecta; webhooks de Bitrix24 e WhatsApp só gravam `routed` e nada responde; Email/Calendar triggers falham no CHECK (04).
13. **Deploy:** o botão de implantar espera 2 s e mostra sucesso sem gravar nada (`src/components/deployments/DeploymentWizard.tsx:28-36`); só 3 dos 9 canais publicam (Widget, REST, Slack) (08).

### Telas que fingem dado (no menu)

`/ab-test`, `/simulation`, `/debugger`, `/knowledge-graph`, Canary, Mobile SDK, Multi-Tenancy, Disaster Recovery,
Cost Optimizer, Enterprise SSO/SCIM, Data Residency, Computer Use, Code Interpreter (LLM "imagina" a saída),
simulador de guardrails, Replay/Fork ("mock-runner"). Além disso, `src/pages/PromptExperimentsPage.tsx:282-300`
**grava** 50 runs `Math.random` em tabela de produção.

### Fora do plano, visto no caminho

- `supabase/functions/product-mockup/index.ts:5` importa `jsonResponse` e `:23` redeclara; `:24` usa `jsonHeaders` inexistente → a edge não carrega.

## Documentos desatualizados encontrados

| Documento                                                         | Diz                                                                   | Realidade (evidência)                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`, `docs/agentes/deploy.md:56`                          | edges não sobem no merge                                              | `.github/workflows/edge-deploy.yml:9-15` faz deploy a cada push em `main` (sucesso do job não verificado)        |
| `docs/agentes/integracoes.md:42-45`                               | BYO-key "sempre vazia", trigger do WhatsApp no projeto errado         | `key_value` recriada (`20261121110000_*.sql:13`); URL corrigida (`20261120162913_fix_exfil_trigger_urls.sql:77`) |
| `docs/pendencias/int-001..004`, `tbl-002`, `tbl-003`, `exfil-001` | "pendente"                                                            | fechadas no código (ver 04, 06, 07, 09); `int-005` segue aberta                                                  |
| `docs/qa/04-PLANO.md`                                             | 300 etapas                                                            | 62 + 10 de backlog                                                                                               |
| `docs/qa/05-PROGRESSO.md`                                         | todas `[ ]`                                                           | 003, 046, 053 feitas                                                                                             |
| `RELATORIO-FINAL-50-ETAPAS.md` etapa 9                            | chaves de API com bcrypt                                              | SHA-256                                                                                                          |
| `CHANGELOG.md`                                                    | cobertura mínima 80%                                                  | `vitest.config.ts` em 41%                                                                                        |
| `FUNCIONALIDADES-DO-SISTEMA.md`                                   | "5.800+ MCP", "340+ tabelas / 920K+ registros", 7 widgets, 14 ataques | sem base no código; 5 widgets; 13 ataques                                                                        |

## Correção feita na consolidação

A frente 03 afirmou que `workspace_secrets.key_value` estava dropada. Está errado: a coluna foi recriada em
`supabase/migrations/20261121110000_restore_workspace_secrets_key_value.sql:13`. Os itens P24, P26 e P27 de
[03-memoria-conhecimento.md](03-memoria-conhecimento.md) foram corrigidos. O problema real que sobra é outro: o
embedding em `rag-ingest` só roda se o workspace tiver `openai_api_key` cadastrada, sem fallback, e o documento
fica "indexed" mesmo assim.

Achados conferidos por amostragem direta no código durante a consolidação: 1, 2, 3, 7, 10, 11 (CHECK e
REVOKE), deploy por workflow e `product-mockup`.

## O que esta auditoria não cobre

- Estado de produção: linhas, `cron.job`, secrets, PITR, env do Vercel.
- Execução: nenhum teste, edge ou tela foi rodado; tudo é leitura do código.
- Itens só "sugeridos e nunca decididos" ficaram fora da contagem (a lista está em `docs/auditoria-estado-2026-08/11-intencoes-planejado-sugerido.md` §1.C).
